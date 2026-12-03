import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  X,
  XCircle,
} from 'lucide-react';
import type { CustomerNotificationResult, OrderRecord } from '../../types';
import {
  formatDateTime,
  formatTzs,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../../lib/format';
import { apiUrl } from '../../lib/api';
import { CurrencyInput } from '../CurrencyInput';

interface OrderDetailDrawerProps {
  orderIdOrNumber: string | number;
  authToken: string;
  onClose: () => void;
  onUpdated: () => void;
}

interface EvidenceRecord {
  id: number;
  payer_name: string;
  payer_phone: string;
  transaction_reference: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  status: string;
  submitted_at: string;
}

interface HistoryRecord {
  id: number;
  action: string;
  previous_payment_status: string;
  new_payment_status: string;
  previous_order_status: string;
  new_order_status: string;
  admin_name: string;
  notes: string;
  created_at: string;
}

interface NotificationRecord {
  id: number;
  recipient_type: string;
  channel: string;
  event_type: string;
  delivery_status: string;
  provider_response: string;
  created_at: string;
}

function AuthenticatedEvidenceImage({
  evidenceId,
  authToken,
}: {
  evidenceId: number;
  authToken: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string>('');
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    let currentUrl = '';
    fetch(apiUrl(`/api/admin/evidence/${evidenceId}/file`), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => {
        if (!res.ok) throw new Error('Failed');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        currentUrl = URL.createObjectURL(blob);
        setBlobUrl(currentUrl);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [evidenceId, authToken]);

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-700">
        Imeshindwa kupakia picha ya ushahidi.
      </div>
    );
  }
  if (!blobUrl) {
    return <div className="h-44 rounded-lg bg-slate-100 animate-pulse" />;
  }
  return (
    <img
      src={blobUrl}
      alt="Ushahidi wa malipo"
      className="max-h-80 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain"
    />
  );
}

export function OrderDetailDrawer({
  orderIdOrNumber,
  authToken,
  onClose,
  onUpdated,
}: OrderDetailDrawerProps) {
  const [loading, setLoading] = useState(true);
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [evidence, setEvidence] = useState<EvidenceRecord[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  const [reasonText, setReasonText] = useState('');
  const [newStatus, setNewStatus] = useState('');
  const [deliveryFeeInput, setDeliveryFeeInput] = useState('');
  const [statusNotes, setStatusNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [notifyResult, setNotifyResult] = useState<CustomerNotificationResult | null>(null);

  const loadDetail = async () => {
    setLoading(true);
    try {
      const res = await fetch(apiUrl(`/api/admin/orders/${encodeURIComponent(String(orderIdOrNumber))}`), {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = await res.json();
      if (res.ok) {
        setOrder(data.order);
        setEvidence(data.evidence || []);
        setHistory(data.history || []);
        setNotifications(data.notifications || []);
        setNewStatus(data.order.order_status);
        setDeliveryFeeInput(
          data.order.delivery_fee_tzs !== null && data.order.delivery_fee_tzs !== undefined
            ? String(data.order.delivery_fee_tzs)
            : ''
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [orderIdOrNumber, authToken]);

  const handleVerifyAction = async (action: 'APPROVE' | 'REJECT' | 'REQUEST_INFO') => {
    if (!order) return;
    if ((action === 'REJECT' || action === 'REQUEST_INFO') && reasonText.trim().length < 3) {
      setFeedback('Tafadhali andika sababu au maelezo yanayohitajika.');
      return;
    }
    setBusy(true);
    setFeedback('');
    setNotifyResult(null);
    try {
      const res = await fetch(apiUrl(`/api/admin/orders/${order.id}/verify`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ action, reason: reasonText.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Imeshindwa kuhakiki malipo.');
      } else {
        setFeedback(`Uhakiki umekamilika: ${data.paymentStatus}`);
        if (data.notifyResult) {
          setNotifyResult(data.notifyResult);
        }
        setReasonText('');
        await loadDetail();
        onUpdated();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateOrderStatus = async () => {
    if (!order) return;
    setBusy(true);
    setFeedback('');
    setNotifyResult(null);
    try {
      const res = await fetch(apiUrl(`/api/admin/orders/${order.id}/status`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orderStatus: newStatus,
          deliveryFeeTzs: deliveryFeeInput === '' ? undefined : Number(deliveryFeeInput),
          notes: statusNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback(data.error || 'Imeshindwa kusasisha hali ya oda.');
      } else {
        setFeedback('Hali ya oda na gharama zimesasishwa.');
        if (data.notifyResult) {
          setNotifyResult(data.notifyResult);
        }
        setStatusNotes('');
        await loadDetail();
        onUpdated();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-white border-l border-slate-200 shadow-xl flex flex-col">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4">
          <div>
            <p className="text-xs text-slate-500">Uhakiki na Usimamizi wa Oda</p>
            <h2 className="text-lg font-semibold font-mono-num text-slate-900">
              {order ? order.order_number : 'Inapakia...'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading || !order ? (
          <div className="p-6 text-sm text-slate-500">Inapakia maelezo ya oda...</div>
        ) : (
          <div className="p-6 space-y-6">
            {feedback ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 space-y-2.5">
                <p className="font-semibold">{feedback}</p>
                {notifyResult ? (
                  <div className="space-y-2 border-t border-emerald-200/80 pt-2 text-xs">
                    <p className="font-medium text-emerald-950">{notifyResult.detail}</p>
                    <p className="rounded bg-white/80 border border-emerald-200 px-3 py-2 text-slate-700 whitespace-pre-wrap">
                      {notifyResult.messageBody}
                    </p>
                    {!notifyResult.whatsappDelivered && notifyResult.whatsappUrl ? (
                      <a
                        href={notifyResult.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                      >
                        <span>Tuma Ujumbe wa WhatsApp kwa Mteja (+{notifyResult.whatsappPhone})</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Status badges */}
            <div className="flex flex-wrap gap-2">
              <span
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                  PAYMENT_STATUS_META[order.payment_status]?.tone || ''
                }`}
              >
                Malipo: {PAYMENT_STATUS_META[order.payment_status]?.label || order.payment_status}
              </span>
              <span
                className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                  ORDER_STATUS_META[order.order_status]?.tone || ''
                }`}
              >
                Oda: {ORDER_STATUS_META[order.order_status]?.label || order.order_status}
              </span>
            </div>

            {/* Customer & Delivery Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-500">Mteja</p>
                <p className="font-semibold text-slate-900">{order.customer_name}</p>
                <p className="font-mono-num text-slate-700">Simu: {order.customer_phone}</p>
                <p className="font-mono-num text-emerald-900 font-medium">
                  WhatsApp: {order.customer_whatsapp_phone || order.customer_phone}
                </p>
                {order.customer_alt_phone ? (
                  <p className="font-mono-num text-slate-500">Alt: {order.customer_alt_phone}</p>
                ) : null}
                {order.customer_email ? (
                  <p className="text-slate-600">{order.customer_email}</p>
                ) : null}
              </div>

              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-500">Usafirishaji / Pickup</p>
                <p className="font-semibold text-slate-900">
                  {order.fulfillment_method === 'pickup' ? 'Pickup' : 'Delivery'}
                </p>
                <p className="text-slate-700">
                  {order.location_scope === 'tanzania'
                    ? `${order.region_name}, ${order.district_name} — ${order.specific_location}`
                    : `${order.country_name}, ${order.city} — ${order.specific_location}`}
                </p>
                {order.transport_company_name ? (
                  <p className="text-slate-600">Usafiri: {order.transport_company_name}</p>
                ) : null}
                {order.fulfillment_method === 'pickup' ? (
                  <p className="text-slate-600">
                    Mchukuaji ({order.pickup_collector_type}): {order.collector_name} ({order.collector_phone})
                  </p>
                ) : null}
              </div>
            </div>

            {/* Financials */}
            <div className="rounded-xl border border-slate-200 p-4 text-sm space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-600">Kifurushi: {order.package_name}</span>
                <span className="font-mono-num font-semibold">{formatTzs(order.package_price_tzs)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Gharama ya Usafiri</span>
                <span className="font-mono-num">
                  {order.delivery_fee_pending ? 'Pending confirmation' : formatTzs(order.delivery_fee_tzs)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 font-semibold">
                <span>Jumla Inayotarajiwa</span>
                <span className="font-mono-num text-emerald-900">{formatTzs(order.total_payable_tzs)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Njia ya Malipo: {order.payment_method_name || 'Haijachaguliwa'}</span>
                <span>Chanzo: {order.utm_source || 'Direct'}</span>
              </div>
            </div>

            {/* Payment Evidence & Verification Actions */}
            <div className="rounded-xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Ushahidi wa Malipo ({evidence.length})
              </h3>

              {evidence.length === 0 ? (
                <p className="text-xs text-slate-500">Mteja bado hajapakia screenshot ya malipo.</p>
              ) : (
                <div className="space-y-4">
                  {evidence.map((ev) => (
                    <div key={ev.id} className="space-y-3 rounded-lg border border-slate-200 p-3">
                      <div className="flex flex-wrap justify-between gap-2 text-xs">
                        <div>
                          <span className="font-semibold text-slate-900">{ev.payer_name}</span>
                          <span className="text-slate-600 ml-2 font-mono-num">{ev.payer_phone}</span>
                          {ev.transaction_reference ? (
                            <span className="ml-2 font-mono-num text-slate-800">
                              Ref: {ev.transaction_reference}
                            </span>
                          ) : null}
                        </div>
                        <span className="font-semibold text-slate-700">{ev.status}</span>
                      </div>
                      <AuthenticatedEvidenceImage evidenceId={ev.id} authToken={authToken} />
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-3 pt-2 border-t border-slate-200">
                <label className="block text-xs font-medium text-slate-700">
                  Sababu / Maelezo ya Ziada (Inahitajika ukikataa au ukiomba maelezo zaidi)
                </label>
                <input
                  type="text"
                  value={reasonText}
                  onChange={(e) => setReasonText(e.target.value)}
                  placeholder="Andika sababu au ujumbe kwa mteja..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyAction('APPROVE')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>APPROVE PAYMENT</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyAction('REJECT')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>REJECT PAYMENT</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleVerifyAction('REQUEST_INFO')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#D97706] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    <HelpCircle className="h-4 w-4" />
                    <span>REQUEST MORE INFO</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Order Fulfilment & Delivery Fee Confirmation */}
            <div className="rounded-xl border border-slate-200 p-5 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900">
                Sasisha Hali ya Oda & Gharama ya Usafiri
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Hali ya Oda (Order Status)
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="NEW">NEW</option>
                    <option value="CONFIRMED">CONFIRMED</option>
                    <option value="PROCESSING">PROCESSING</option>
                    <option value="READY_FOR_PICKUP">READY_FOR_PICKUP</option>
                    <option value="OUT_FOR_DELIVERY">OUT_FOR_DELIVERY</option>
                    <option value="DELIVERED">DELIVERED</option>
                    <option value="CANCELLED">CANCELLED</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Gharama ya Usafiri (TZS)
                  </label>
                  <CurrencyInput
                    ariaLabel="Gharama ya Usafiri"
                    allowEmpty
                    value={deliveryFeeInput === '' ? '' : Number(deliveryFeeInput)}
                    onChange={(val) => setDeliveryFeeInput(val === '' ? '' : String(val))}
                    placeholder="Weka gharama ikithibitishwa"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Maelezo (Notes)
                  </label>
                  <input
                    type="text"
                    value={statusNotes}
                    onChange={(e) => setStatusNotes(e.target.value)}
                    placeholder="Mfano: Namba ya basi au tracking ya parcel"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleUpdateOrderStatus}
                className="rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                Hifadhi Mabadiliko ya Oda
              </button>
            </div>

            {/* Audit History */}
            <div className="rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Historia Kamili ya Oda na Malipo (Audit Log)
              </h3>
              <div className="space-y-2 text-xs">
                {history.map((h) => (
                  <div key={h.id} className="border-b border-slate-100 pb-2 last:border-b-0">
                    <div className="flex justify-between font-medium text-slate-900">
                      <span>{h.action}</span>
                      <span className="font-mono-num text-slate-400">{formatDateTime(h.created_at)}</span>
                    </div>
                    <p className="text-slate-600 mt-0.5">
                      {h.notes} {h.admin_name ? `(Na: ${h.admin_name})` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Notification History */}
            <div className="rounded-xl border border-slate-200 p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Historia ya Taarifa (WhatsApp / SMS / Email)
              </h3>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">Hakuna taarifa zilizorekodiwa bado.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {notifications.map((n) => (
                    <div key={n.id} className="border-b border-slate-100 pb-2 last:border-b-0">
                      <div className="flex justify-between font-medium text-slate-800">
                        <span>
                          [{n.recipient_type}] {n.channel} · {n.event_type}
                        </span>
                        <span className="font-mono-num">{n.delivery_status}</span>
                      </div>
                      <p className="text-slate-500 mt-0.5 truncate">{n.provider_response}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
