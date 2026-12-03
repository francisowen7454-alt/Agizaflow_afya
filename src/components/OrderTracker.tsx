import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, PackageCheck, Search, Upload, X } from 'lucide-react';
import type { PaymentMethod, WebsiteSettings } from '../types';
import {
  formatDateTime,
  formatTzs,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../lib/format';
import { useLanguage } from '../lib/i18n';
import { apiFetchJson, apiUrl } from '../lib/api';
import { ImageFileButton } from './ImageFileButton';
import { prepareImageFileForUpload } from '../lib/uploadImage';

interface OrderTrackerProps {
  website: WebsiteSettings;
  paymentMethods: PaymentMethod[];
  initialOrderNumber?: string;
  initialToken?: string;
  onBackHome: () => void;
}

interface TrackedOrder {
  orderNumber: string;
  customerName: string;
  maskedPhone: string;
  packageName: string;
  packagePriceTzs: number;
  deliveryFeeTzs: number | null;
  deliveryFeePending: boolean;
  totalPayableTzs: number;
  paymentStatus: string;
  orderStatus: string;
  paymentMethodName: string;
  fulfillmentMethod: string;
  destinationSummary: string;
  transportCompanyName: string;
  pickupLocationChoice: string;
  privatePickupAddress?: string;
  rejectionReason: string;
  moreInfoRequest: string;
  createdAt: string;
  updatedAt: string;
}

interface TrackHistoryItem {
  action: string;
  new_payment_status: string;
  new_order_status: string;
  notes: string;
  created_at: string;
}

export function OrderTracker({
  website,
  paymentMethods,
  initialOrderNumber = '',
  initialToken = '',
  onBackHome,
}: OrderTrackerProps) {
  const { lang, tr } = useLanguage();
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [token, setToken] = useState(initialToken);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [history, setHistory] = useState<TrackHistoryItem[]>([]);

  // Evidence re-upload state when rejected or awaiting payment
  const [payerName, setPayerName] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [txRef, setTxRef] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState<number | ''>(
    paymentMethods[0]?.id || ''
  );
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');

  const fetchOrder = async (ord: string, tok: string) => {
    if (!ord.trim() || !tok.trim()) return;
    setLoading(true);
    setError('');
    try {
      const { res, data } = await apiFetchJson<{
        order?: TrackedOrder;
        history?: TrackHistoryItem[];
        error?: string;
      }>(
        `/api/public/orders/track?orderNumber=${encodeURIComponent(ord.trim())}&token=${encodeURIComponent(tok.trim())}`
      );
      if (!res.ok || !data.order) {
        setError(data.error || 'Oda haikupatikana.');
        setOrder(null);
        setHistory([]);
      } else {
        setOrder(data.order);
        setHistory(data.history || []);
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Imeshindwa kuwasiliana na seva. Jaribu tena.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber && initialToken) {
      fetchOrder(initialOrderNumber, initialToken);
    }
  }, [initialOrderNumber, initialToken]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    fetchOrder(orderNumber, token);
  };

  const handleFileChange = async (selected: File | null) => {
    setUploadError('');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!selected) {
      setFile(null);
      setPreviewUrl('');
      return;
    }
    try {
      const prepared = await prepareImageFileForUpload(selected);
      if (prepared.size > 20 * 1024 * 1024) {
        setUploadError('Ukubwa wa picha usizidi 20MB.');
        return;
      }
      setFile(prepared);
      setPreviewUrl(URL.createObjectURL(prepared));
    } catch {
      setUploadError('Imeshindwa kusoma picha uliyochagua. Jaribu picha nyingine.');
    }
  };

  const handleResubmitEvidence = (e: FormEvent) => {
    e.preventDefault();
    if (!order || !file) return;
    setUploading(true);
    setUploadError('');
    setUploadSuccess('');
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('trackingToken', token.trim());
    formData.append('payerName', payerName.trim());
    formData.append('payerPhone', payerPhone.trim());
    formData.append('transactionReference', txRef.trim());
    if (paymentMethodId) formData.append('paymentMethodId', String(paymentMethodId));
    formData.append('screenshot', file);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', apiUrl(`/api/public/orders/${encodeURIComponent(order.orderNumber)}/evidence`));
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        setUploadProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };
    xhr.onload = () => {
      setUploading(false);
      try {
        const resp = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          setUploadSuccess('Ushahidi mpya wa malipo umetumwa na unasubiri uhakiki wa msimamizi.');
          setFile(null);
          setPreviewUrl('');
          fetchOrder(order.orderNumber, token);
        } else {
          setUploadError(resp.error || 'Imeshindwa kutuma ushahidi.');
        }
      } catch {
        setUploadError('Hitilafu ya mtandao.');
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      setUploadError('Imeshindwa kupakia faili.');
    };
    xhr.send(formData);
  };

  const canResubmit =
    order &&
    (order.paymentStatus === 'AWAITING_PAYMENT' ||
      order.paymentStatus === 'REJECTED' ||
      Boolean(order.moreInfoRequest));

  const payMeta = order ? PAYMENT_STATUS_META[order.paymentStatus] : null;
  const ordMeta = order ? ORDER_STATUS_META[order.orderStatus] : null;

  return (
    <div className="mx-auto max-w-4xl px-3.5 py-8 sm:px-6 sm:py-10 lg:px-8 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-stone-900 font-display">
            {tr('Fuatilia Hali ya Oda Yako', 'Track Your Order Status')}
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            {tr(
              'Ingiza Namba ya Oda na Namba ya Siri ya Ufuatiliaji (Tracking Token) uliyopewa baada ya kuagiza.',
              'Enter your Order Number and secret Tracking Token received after placing your order.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="text-sm font-medium text-stone-600 hover:text-stone-900 underline underline-offset-4 cursor-pointer"
        >
          {tr('Rudi Nyumbani', 'Back Home')}
        </button>
      </div>

      <form
        onSubmit={handleSearch}
        className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end"
      >
        <div className="sm:col-span-5">
          <label className="block text-xs font-medium text-stone-700 mb-1.5">
            {tr('Namba ya Oda (Order Number)', 'Order Number')}
          </label>
          <input
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder={tr('Mfano: AGZ-20261124-A1B2C3', 'e.g. AGZ-20261124-A1B2C3')}
            className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
          />
        </div>
        <div className="sm:col-span-5">
          <label className="block text-xs font-medium text-stone-700 mb-1.5">
            {tr('Namba ya Siri ya Ufuatiliaji (Tracking Token)', 'Secret Tracking Token')}
          </label>
          <input
            type="text"
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={tr('Weka tracking token yako', 'Enter your tracking token')}
            className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
          />
        </div>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={loading}
            style={{ backgroundColor: website.primary_color || '#14532D' }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            <Search className="h-4 w-4" />
            <span>{loading ? tr('Inatafuta...', 'Searching...') : tr('Angalia', 'Check')}</span>
          </button>
        </div>
      </form>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      {order ? (
        <div className="space-y-6">
          {/* Status Summary */}
          <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-stone-200">
              <div>
                <p className="text-xs text-stone-500">{tr('Namba ya Oda', 'Order Number')}</p>
                <p className="text-xl font-semibold font-mono-num text-stone-900">
                  {order.orderNumber}
                </p>
                <p className="text-xs text-stone-500 mt-1">
                  {tr('Mteja', 'Customer')}: {order.customerName} ({order.maskedPhone}) · {formatDateTime(order.createdAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {payMeta ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold ${payMeta.tone}`}>
                    <Clock className="h-3.5 w-3.5" />
                    <span>{tr('Malipo', 'Payment')}: {lang === 'en' ? payMeta.label : payMeta.swahili}</span>
                  </span>
                ) : null}
                {ordMeta ? (
                  <span className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold ${ordMeta.tone}`}>
                    <PackageCheck className="h-3.5 w-3.5" />
                    <span>{tr('Oda', 'Order')}: {lang === 'en' ? ordMeta.label : ordMeta.swahili}</span>
                  </span>
                ) : null}
              </div>
            </div>

            {order.rejectionReason ? (
              <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                <p className="font-semibold">{tr('Sababu ya Kukataliwa Malipo:', 'Payment Rejection Reason:')}</p>
                <p className="mt-1">{order.rejectionReason}</p>
              </div>
            ) : null}

            {order.moreInfoRequest ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">{tr('Maelezo ya Ziada Yanahitajika:', 'Additional Information Needed:')}</p>
                <p className="mt-1">{order.moreInfoRequest}</p>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  {tr('Kifurushi na Malipo', 'Package & Payment')}
                </p>
                <div className="flex justify-between">
                  <span className="text-stone-600">{tr('Kifurushi', 'Package')}</span>
                  <span className="font-medium text-stone-900">{order.packageName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">{tr('Bei ya Kifurushi', 'Package Price')}</span>
                  <span className="font-mono-num text-stone-900">
                    {formatTzs(order.packagePriceTzs)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">{tr('Gharama ya Usafiri', 'Delivery Fee')}</span>
                  <span className="font-mono-num text-stone-900">
                    {order.deliveryFeePending
                      ? tr('Inasubiri uthibitisho', 'Pending confirmation')
                      : formatTzs(order.deliveryFeeTzs)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-stone-200 font-semibold">
                  <span>{tr('Jumla ya Kulipa', 'Total Payable')}</span>
                  <span className="font-mono-num text-stone-900">
                    {formatTzs(order.totalPayableTzs)}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                  {tr('Maelezo ya Uwasilishaji', 'Delivery Details')}
                </p>
                <div className="flex justify-between">
                  <span className="text-stone-600">{tr('Njia', 'Method')}</span>
                  <span className="font-medium text-stone-900">
                    {order.fulfillmentMethod === 'pickup'
                      ? tr('Kuchukua Mwenyewe (Pickup)', 'Self Pickup')
                      : tr('Usafirishaji (Delivery)', 'Delivery')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-stone-600">{tr('Eneo', 'Destination')}</span>
                  <span className="font-medium text-stone-900">{order.destinationSummary}</span>
                </div>
                {order.transportCompanyName ? (
                  <div className="flex justify-between">
                    <span className="text-stone-600">{tr('Kampuni ya Usafiri', 'Transport Provider')}</span>
                    <span className="font-medium text-stone-900">{order.transportCompanyName}</span>
                  </div>
                ) : null}
                {order.privatePickupAddress ? (
                  <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                    <p className="font-semibold">{tr('Anwani ya Kuchukulia Mzigo:', 'Pickup Address:')}</p>
                    <p className="mt-0.5">{order.privatePickupAddress}</p>
                  </div>
                ) : null}
              </div>
            </div>

            {/* History Timeline */}
            <div className="pt-5 border-t border-stone-200">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500 mb-3">
                {tr('Historia ya Oda na Malipo', 'Order & Payment History')}
              </p>
              <div className="space-y-2.5">
                {history.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs py-2 border-b border-stone-100 last:border-b-0"
                  >
                    <div>
                      <span className="font-semibold text-stone-800">{item.action}</span>
                      {item.notes ? <span className="text-stone-600 ml-2">— {item.notes}</span> : null}
                    </div>
                    <span className="font-mono-num text-stone-400">{formatDateTime(item.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Re-upload Payment Evidence when needed */}
          {canResubmit ? (
            <form
              onSubmit={handleResubmitEvidence}
              className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6 space-y-4"
            >
              <h2 className="text-lg font-semibold text-stone-900 font-display">
                {tr('Pakia Ushahidi wa Malipo', 'Upload Payment Proof')}
              </h2>

              {uploadSuccess ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{uploadSuccess}</span>
                </div>
              ) : null}
              {uploadError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  {uploadError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Njia ya Malipo Iliyotumika
                  </label>
                  <select
                    value={paymentMethodId}
                    onChange={(e) => setPaymentMethodId(Number(e.target.value))}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm bg-white"
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.provider_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Jina Kamili la Mlipaji
                  </label>
                  <input
                    type="text"
                    required
                    value={payerName}
                    onChange={(e) => setPayerName(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Namba ya Simu Iliyotumika Kulipa
                  </label>
                  <input
                    type="tel"
                    required
                    value={payerPhone}
                    onChange={(e) => setPayerPhone(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Kumbukumbu ya Muamala (Transaction ID)
                  </label>
                  <input
                    type="text"
                    value={txRef}
                    onChange={(e) => setTxRef(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3 py-2.5 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Picha ya Ushahidi wa Malipo (Screenshot)
                </label>
                {previewUrl ? (
                  <div className="relative inline-block rounded-lg border border-stone-200 overflow-hidden bg-stone-50 p-2">
                    <img
                      src={previewUrl}
                      alt="Hakiki picha"
                      className="max-h-56 rounded object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => handleFileChange(null)}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:text-red-900 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Ondoa Picha</span>
                    </button>
                  </div>
                ) : (
                  <ImageFileButton
                    onFileSelect={(picked) => handleFileChange(picked)}
                    className="w-full flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-stone-50 p-6 cursor-pointer hover:bg-stone-100/70"
                  >
                    <Upload className="h-6 w-6 text-stone-500 mb-2" />
                    <span className="text-sm font-medium text-stone-700">
                      Bofya kupakia screenshot ya malipo (hadi 20MB)
                    </span>
                  </ImageFileButton>
                )}
              </div>

              {uploading ? (
                <div className="w-full bg-stone-200 rounded-full h-2 overflow-hidden">
                  <div
                    className="h-full bg-emerald-800 transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              ) : null}

              <button
                type="submit"
                disabled={uploading || !file}
                style={{ backgroundColor: website.primary_color || '#14532D' }}
                className="rounded-lg px-6 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {uploading
                  ? tr(`Inapakia (${uploadProgress}%)...`, `Uploading (${uploadProgress}%)...`)
                  : tr('Tuma Ushahidi wa Malipo', 'Submit Payment Proof')}
              </button>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
