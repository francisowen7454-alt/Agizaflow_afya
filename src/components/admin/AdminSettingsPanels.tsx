import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Film, Image as ImageIcon, Plus, Trash2, Upload, Volume2 } from 'lucide-react';
import type {
  CountryOption,
  DeliverySettings,
  PackageItem,
  PaymentMethod,
  TanzaniaRegion,
  TestimonialItem,
  TransportCompany,
  WebsiteSettings,
} from '../../types';
import { formatDateTime, formatTzs } from '../../lib/format';
import { CurrencyInput } from '../CurrencyInput';
import { ImageFileButton } from '../ImageFileButton';
import { apiUrl, mediaUrl as resolveMediaUrl } from '../../lib/api';
import { prepareImageFileForUpload, uploadAdminImage } from '../../lib/uploadImage';

interface PanelProps {
  authToken: string;
  onGlobalRefresh: () => void;
}

// ============================================================
// 5. CUSTOMERS
// ============================================================
export function CustomersPanel({ authToken }: { authToken: string }) {
  const [customers, setCustomers] = useState<
    Array<{
      id: number;
      full_name: string;
      phone: string;
      whatsapp_phone?: string;
      alt_phone: string;
      email: string;
      order_count: number;
      verified_spend_tzs: number;
      last_order_at: string;
    }>
  >([]);
  const [q, setQ] = useState('');

  useEffect(() => {
    fetch(apiUrl('/api/admin/customers'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setCustomers(d.customers || []));
  }, [authToken]);

  const filtered = customers.filter(
    (c) =>
      c.full_name.toLowerCase().includes(q.toLowerCase()) ||
      c.phone.includes(q) ||
      (c.whatsapp_phone || '').includes(q) ||
      c.email.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Wateja (Customers)</h2>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tafuta jina au simu..."
          className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm w-full sm:w-64"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Jina</th>
              <th className="px-4 py-3 font-semibold">Simu</th>
              <th className="px-4 py-3 font-semibold">WhatsApp</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold text-right">Oda</th>
              <th className="px-4 py-3 font-semibold text-right">Manunuzi Yaliyohakikiwa</th>
              <th className="px-4 py-3 font-semibold">Oda ya Mwisho</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                  Hakuna wateja waliopatikana bado.
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{c.full_name}</td>
                  <td className="px-4 py-3 font-mono-num text-slate-700">{c.phone}</td>
                  <td className="px-4 py-3 font-mono-num text-emerald-900">
                    {c.whatsapp_phone || c.phone}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{c.email || '-'}</td>
                  <td className="px-4 py-3 font-mono-num text-right">{c.order_count}</td>
                  <td className="px-4 py-3 font-mono-num text-right font-semibold text-emerald-900">
                    {formatTzs(c.verified_spend_tzs)}
                  </td>
                  <td className="px-4 py-3 font-mono-num text-xs text-slate-500">
                    {formatDateTime(c.last_order_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================
// 6. TRANSPORT COMPANIES
// ============================================================
export function TransportCompaniesPanel({ authToken }: { authToken: string }) {
  const [companies, setCompanies] = useState<TransportCompany[]>([]);
  const [regions, setRegions] = useState<TanzaniaRegion[]>([]);
  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [msg, setMsg] = useState('');

  // Form for adding new transport company
  const [name, setName] = useState('');
  const [providerType, setProviderType] = useState('Registered Bus Company');
  const [scope, setScope] = useState<'domestic' | 'international'>('domestic');
  const [coverageAll, setCoverageAll] = useState(true);
  const [selectedAreas, setSelectedAreas] = useState<string[]>([]);
  const [contactPhone, setContactPhone] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [feeType, setFeeType] = useState<'fixed' | 'quote'>('quote');
  const [fixedFeeTzs, setFixedFeeTzs] = useState('');
  const [feeNotes, setFeeNotes] = useState('');

  const loadAll = () => {
    fetch(apiUrl('/api/admin/transport'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setCompanies(d.companies || []));
  };

  useEffect(() => {
    loadAll();
    fetch(apiUrl('/api/locations/tanzania'))
      .then((r) => r.json())
      .then((d) => setRegions(d.regions || []));
    fetch(apiUrl('/api/locations/countries'))
      .then((r) => r.json())
      .then((d) => setCountries(d.countries || []));
  }, [authToken]);

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    const coverage = coverageAll ? ['ALL'] : selectedAreas.length > 0 ? selectedAreas : ['ALL'];
    const res = await fetch(apiUrl('/api/admin/transport'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        name,
        provider_type: providerType,
        scope,
        coverage,
        contact_phone: contactPhone,
        contact_info: contactInfo,
        fee_type: feeType,
        fixed_fee_tzs: feeType === 'fixed' ? Number(fixedFeeTzs || 0) : null,
        fee_notes: feeNotes,
        enabled: true,
      }),
    });
    if (res.ok) {
      setName('');
      setContactPhone('');
      setContactInfo('');
      setFixedFeeTzs('');
      setFeeNotes('');
      setSelectedAreas([]);
      setCoverageAll(true);
      setMsg('Kampuni ya usafirishaji imeongezwa.');
      loadAll();
    }
  };

  const toggleEnabled = async (c: TransportCompany) => {
    let coverage: string[] = ['ALL'];
    try {
      coverage = JSON.parse(c.coverage_json);
    } catch {
      coverage = ['ALL'];
    }
    await fetch(apiUrl(`/api/admin/transport/${c.id}`), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ ...c, coverage, enabled: !c.enabled }),
    });
    loadAll();
  };

  const handleDelete = async (id: number) => {
    await fetch(apiUrl(`/api/admin/transport/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Kampuni za Usafirishaji (Transport Companies)</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Ongeza mabasi, courier, parcel au kampuni za kimataifa na uchague mikoa/nchi zinazohudumiwa.
        </p>
      </div>

      {msg ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {msg}
        </div>
      ) : null}

      <form
        onSubmit={handleAdd}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <h3 className="text-sm font-semibold text-slate-900">Ongeza Kampuni Mpya</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Jina la Kampuni *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mfano: Kampuni ya Usafiri ABC"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Wigo (Scope)</label>
            <select
              value={scope}
              onChange={(e) => {
                setScope(e.target.value as 'domestic' | 'international');
                setSelectedAreas([]);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="domestic">Ndani ya Tanzania (Domestic)</option>
              <option value="international">Nje ya Nchi (International)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Aina ya Huduma</label>
            <select
              value={providerType}
              onChange={(e) => setProviderType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              {scope === 'domestic' ? (
                <>
                  <option value="Registered Bus Company">Registered Bus Company</option>
                  <option value="Courier Company">Courier Company</option>
                  <option value="Parcel Delivery">Parcel Delivery</option>
                  <option value="Other Authorized Transport">Other Authorized Transport</option>
                </>
              ) : (
                <>
                  <option value="International Courier">International Courier</option>
                  <option value="Freight Provider">Freight Provider</option>
                  <option value="Other International Service">Other International Service</option>
                </>
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Simu ya Mawasiliano</label>
            <input
              type="text"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Aina ya Gharama</label>
            <select
              value={feeType}
              onChange={(e) => setFeeType(e.target.value as 'fixed' | 'quote')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="quote">Inathibitishwa na Muuzaji (Quote)</option>
              <option value="fixed">Gharama Maalum (Fixed TZS)</option>
            </select>
          </div>
          {feeType === 'fixed' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gharama (TZS)</label>
              <CurrencyInput
                ariaLabel="Gharama ya usafirishaji"
                allowEmpty
                required
                value={fixedFeeTzs === '' ? '' : Number(fixedFeeTzs)}
                onChange={(val) => setFixedFeeTzs(val === '' ? '' : String(val))}
                placeholder="10,000"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Maelezo ya Gharama</label>
              <input
                type="text"
                value={feeNotes}
                onChange={(e) => setFeeNotes(e.target.value)}
                placeholder="Mfano: Inategemea umbali wa mkoa"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={coverageAll}
              onChange={(e) => setCoverageAll(e.target.checked)}
            />
            <span>
              {scope === 'domestic'
                ? 'Inahudumia Mikoa Yote ya Tanzania (ALL)'
                : 'Inahudumia Nchi Zote za Kimataifa (ALL)'}
            </span>
          </label>

          {!coverageAll ? (
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {scope === 'domestic'
                ? regions.map((r) => (
                    <label key={r.code} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedAreas.includes(r.name)}
                        onChange={(e) =>
                          setSelectedAreas((prev) =>
                            e.target.checked ? [...prev, r.name] : prev.filter((x) => x !== r.name)
                          )
                        }
                      />
                      <span>{r.name}</span>
                    </label>
                  ))
                : countries.map((c) => (
                    <label key={c.iso_code} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedAreas.includes(c.iso_code)}
                        onChange={(e) =>
                          setSelectedAreas((prev) =>
                            e.target.checked
                              ? [...prev, c.iso_code]
                              : prev.filter((x) => x !== c.iso_code)
                          )
                        }
                      />
                      <span>{c.name}</span>
                    </label>
                  ))}
            </div>
          ) : null}
        </div>

        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Ongeza Kampuni</span>
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Kampuni</th>
              <th className="px-4 py-3 font-semibold">Wigo</th>
              <th className="px-4 py-3 font-semibold">Maeneo</th>
              <th className="px-4 py-3 font-semibold">Gharama</th>
              <th className="px-4 py-3 font-semibold">Hali</th>
              <th className="px-4 py-3 font-semibold text-right">Hatua</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {companies.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Hakuna kampuni za usafirishaji zilizoongezwa bado.
                </td>
              </tr>
            ) : (
              companies.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{c.name}</p>
                    <p className="text-xs text-slate-500">{c.provider_type}</p>
                  </td>
                  <td className="px-4 py-3 text-xs uppercase font-medium text-slate-700">{c.scope}</td>
                  <td className="px-4 py-3 text-xs text-slate-600 max-w-xs truncate">
                    {c.coverage_json}
                  </td>
                  <td className="px-4 py-3 font-mono-num text-xs">
                    {c.fee_type === 'fixed' ? formatTzs(c.fixed_fee_tzs) : 'Quote (Muuzaji)'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleEnabled(c)}
                      className={`rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                        c.enabled ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {c.enabled ? 'Active' : 'Disabled'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      className="inline-flex items-center gap-1 text-xs text-red-700 hover:text-red-900 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Futa</span>
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================
// 7. DELIVERY SETTINGS
// ============================================================
export function DeliverySettingsPanel({ authToken, onGlobalRefresh }: PanelProps) {
  const [settings, setSettings] = useState<DeliverySettings | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    fetch(apiUrl('/api/admin/delivery-settings'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setSettings(d.settings));
  }, [authToken]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaved(false);
    const res = await fetch(apiUrl('/api/admin/delivery-settings'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setSaved(true);
      onGlobalRefresh();
    }
  };

  if (!settings) return <p className="text-sm text-slate-500">Inapakia...</p>;

  return (
    <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 max-w-3xl">
      <h2 className="text-lg font-semibold text-slate-900">Mipangilio ya Usafirishaji na Pickup</h2>
      {saved ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          Mipangilio ya usafirishaji imehifadhiwa.
        </div>
      ) : null}

      <div className="space-y-2.5 text-sm">
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings.domestic_delivery_enabled)}
            onChange={(e) =>
              setSettings({ ...settings, domestic_delivery_enabled: e.target.checked ? 1 : 0 })
            }
          />
          <span>Ruhusu usafirishaji ndani ya Tanzania</span>
        </label>
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings.international_delivery_enabled)}
            onChange={(e) =>
              setSettings({ ...settings, international_delivery_enabled: e.target.checked ? 1 : 0 })
            }
          />
          <span>Ruhusu usafirishaji wa kimataifa (Outside Tanzania)</span>
        </label>
        <label className="flex items-center gap-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(settings.pickup_enabled)}
            onChange={(e) => setSettings({ ...settings, pickup_enabled: e.target.checked ? 1 : 0 })}
          />
          <span>Ruhusu wateja kuchukua wenyewe (Pickup)</span>
        </label>
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Jina la Eneo la Jumla la Pickup (Huonekana hadharani bila kufichua anwani binafsi)
        </label>
        <input
          type="text"
          value={settings.pickup_hub_label}
          onChange={(e) => setSettings({ ...settings, pickup_hub_label: e.target.value })}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Maelekezo ya Pickup (Public Instructions)
        </label>
        <textarea
          rows={3}
          value={settings.pickup_instructions}
          onChange={(e) => setSettings({ ...settings, pickup_instructions: e.target.value })}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Anwani Halisi ya Siri ya Pickup (Hutumwa TU baada ya malipo kuthibitishwa)
        </label>
        <input
          type="text"
          value={settings.private_pickup_address || ''}
          onChange={(e) => setSettings({ ...settings, private_pickup_address: e.target.value })}
          placeholder="Mfano: Jengo la X, Ghorofa ya 2, Mtaa wa Y"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-slate-700 mb-1">
          Ujumbe wa Gharama ya Usafiri Isiyopangwa
        </label>
        <input
          type="text"
          value={settings.default_fee_note}
          onChange={(e) => setSettings({ ...settings, default_fee_note: e.target.value })}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </div>

      <button
        type="submit"
        className="rounded-lg bg-[#14532D] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
      >
        Hifadhi Mipangilio
      </button>
    </form>
  );
}

// ============================================================
// 8. PAYMENT SETTINGS
// ============================================================
export function PaymentSettingsPanel({ authToken, onGlobalRefresh }: PanelProps) {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [newMethod, setNewMethod] = useState({
    provider_name: '',
    method_type: 'mobile_money' as 'mobile_money' | 'bank' | 'other',
    account_number: '',
    account_holder_name: '',
    bank_name: '',
    bank_branch: '',
    instructions: '',
    reference_required: true,
    active: true,
  });
  const [msg, setMsg] = useState('');

  const loadMethods = () => {
    fetch(apiUrl('/api/admin/payment-methods'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setMethods(d.methods || []));
  };

  useEffect(() => {
    loadMethods();
  }, [authToken]);

  const handleSaveMethod = async (m: PaymentMethod) => {
    setMsg('');
    const res = await fetch(apiUrl(`/api/admin/payment-methods/${m.id}`), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(m),
    });
    if (res.ok) {
      setMsg(`Njia ya malipo (${m.provider_name}) imehifadhiwa.`);
      onGlobalRefresh();
    }
  };

  const handleAddMethod = async (e: FormEvent) => {
    e.preventDefault();
    const res = await fetch(apiUrl('/api/admin/payment-methods'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(newMethod),
    });
    if (res.ok) {
      setNewMethod({
        provider_name: '',
        method_type: 'mobile_money',
        account_number: '',
        account_holder_name: '',
        bank_name: '',
        bank_branch: '',
        instructions: '',
        reference_required: true,
        active: true,
      });
      loadMethods();
      onGlobalRefresh();
    }
  };

  const handleDelete = async (id: number) => {
    await fetch(apiUrl(`/api/admin/payment-methods/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    loadMethods();
    onGlobalRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Mipangilio ya Malipo (Payment Settings)</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Weka namba halisi za M-Pesa, Airtel Money, Mixx by Yas, HaloPesa au Akaunti ya Benki. Namba hizi hazijawekwa kwa siri kwenye code ya mbele.
        </p>
      </div>

      {msg ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {msg}
        </div>
      ) : null}

      <div className="space-y-4">
        {methods.map((m, idx) => (
          <div key={m.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{m.provider_name}</h3>
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(m.active)}
                    onChange={(e) => {
                      const next = [...methods];
                      next[idx] = { ...m, active: e.target.checked ? 1 : 0 };
                      setMethods(next);
                    }}
                  />
                  <span>Active</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleDelete(m.id)}
                  className="text-xs text-red-700 hover:text-red-900 cursor-pointer"
                >
                  Futa
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
              <div>
                <label className="block text-xs text-slate-600 mb-1">Namba ya Malipo / Akaunti</label>
                <input
                  type="text"
                  value={m.account_number}
                  onChange={(e) => {
                    const next = [...methods];
                    next[idx] = { ...m, account_number: e.target.value };
                    setMethods(next);
                  }}
                  placeholder="Weka namba halisi ya kupokea malipo"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-600 mb-1">Jina la Akaunti (Account Holder)</label>
                <input
                  type="text"
                  value={m.account_holder_name}
                  onChange={(e) => {
                    const next = [...methods];
                    next[idx] = { ...m, account_holder_name: e.target.value };
                    setMethods(next);
                  }}
                  placeholder="Jina linalotokea kwenye malipo"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {m.method_type === 'bank' ? (
                <div>
                  <label className="block text-xs text-slate-600 mb-1">Jina la Benki & Tawi</label>
                  <input
                    type="text"
                    value={m.bank_name}
                    onChange={(e) => {
                      const next = [...methods];
                      next[idx] = { ...m, bank_name: e.target.value };
                      setMethods(next);
                    }}
                    placeholder="Mfano: CRDB Bank"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ) : null}
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs text-slate-600 mb-1">Maelekezo kwa Mteja</label>
                <input
                  type="text"
                  value={m.instructions}
                  onChange={(e) => {
                    const next = [...methods];
                    next[idx] = { ...m, instructions: e.target.value };
                    setMethods(next);
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(m.reference_required)}
                  onChange={(e) => {
                    const next = [...methods];
                    next[idx] = { ...m, reference_required: e.target.checked ? 1 : 0 };
                    setMethods(next);
                  }}
                />
                <span>Lazimisha Transaction Reference wakati wa kupakia ushahidi</span>
              </label>
              <button
                type="button"
                onClick={() => handleSaveMethod(m)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                Hifadhi
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Add new payment method */}
      <form onSubmit={handleAddMethod} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Ongeza Njia Mpya ya Malipo</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Jina la njia (mf. Tigo Pesa / Lipa Namba)"
            value={newMethod.provider_name}
            onChange={(e) => setNewMethod({ ...newMethod, provider_name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={newMethod.method_type}
            onChange={(e) =>
              setNewMethod({
                ...newMethod,
                method_type: e.target.value as 'mobile_money' | 'bank' | 'other',
              })
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
          >
            <option value="mobile_money">Mobile Money</option>
            <option value="bank">Bank Transfer</option>
            <option value="other">Other</option>
          </select>
          <input
            type="text"
            placeholder="Namba / Akaunti"
            value={newMethod.account_number}
            onChange={(e) => setNewMethod({ ...newMethod, account_number: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Ongeza Njia</span>
        </button>
      </form>
    </div>
  );
}

// ============================================================
// 9. TESTIMONIALS (SHUHUDA: PICHA, VIDEO, SAUTI)
// ============================================================
export function TestimonialsPanel({ authToken, onGlobalRefresh }: PanelProps) {
  const [items, setItems] = useState<TestimonialItem[]>([]);
  const [packages, setPackages] = useState<PackageItem[]>([]);
  const [authorName, setAuthorName] = useState('');
  const [authorLocation, setAuthorLocation] = useState('');
  const [packageName, setPackageName] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video' | 'audio'>('image');
  const [mediaUrl, setMediaUrl] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadAll = () => {
    fetch(apiUrl('/api/admin/testimonials'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setItems(d.testimonials || []));

    fetch(apiUrl('/api/admin/products'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setPackages(d.packages || []));
  };

  useEffect(() => {
    loadAll();
  }, [authToken]);

  const handleUploadMedia = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    setErr('');
    setMsg('');
    try {
      const preparedFile =
        mediaType === 'image' ? await prepareImageFileForUpload(file) : file;
      const form = new FormData();
      form.append('mediaType', mediaType);
      form.append('file', preparedFile, preparedFile.name || file.name);
      const res = await fetch(apiUrl('/api/admin/testimonials/upload'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
        body: form,
      });
      const text = await res.text();
      let data: { url?: string; mediaType?: 'image' | 'video' | 'audio'; error?: string } = {};
      try {
        data = JSON.parse(text);
      } catch {
        data = { error: 'Majibu ya server hayakuwa sahihi.' };
      }
      if (!res.ok) {
        setErr(data.error || 'Imeshindwa kupakia faili.');
        return;
      }
      if (data.url) setMediaUrl(data.url);
      if (data.mediaType) setMediaType(data.mediaType);
      setMsg('Faili la ushuhuda limepakiwa. Bonyeza Ongeza Ushuhuda kuhifadhi.');
    } catch {
      setErr('Hitilafu ya mtandao wakati wa kupakia faili.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErr('');
    const res = await fetch(apiUrl('/api/admin/testimonials'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        author_name: authorName,
        author_location: authorLocation,
        package_name: packageName,
        media_type: mediaType,
        media_url: mediaUrl,
        caption,
        active: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErr(data.error || 'Imeshindwa kuhifadhi ushuhuda.');
      return;
    }
    setAuthorName('');
    setAuthorLocation('');
    setPackageName('');
    setMediaUrl('');
    setCaption('');
    setMsg('Ushuhuda mpya umeongezwa na unaonekana dukani.');
    loadAll();
    onGlobalRefresh();
  };

  const handleToggleActive = async (item: TestimonialItem) => {
    await fetch(apiUrl(`/api/admin/testimonials/${item.id}`), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ ...item, active: !item.active }),
    });
    loadAll();
    onGlobalRefresh();
  };

  const handleDelete = async (id: number) => {
    await fetch(apiUrl(`/api/admin/testimonials/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    setMsg('Ushuhuda umefutwa.');
    loadAll();
    onGlobalRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">
          Usimamizi wa Shuhuda (Picha, Video &amp; Sauti)
        </h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Ongeza au punguza shuhuda halisi za wateja (Picha, Video au Sauti). Zitaonekana moja kwa moja kwenye sehemu ya Shuhuda dukani.
        </p>
      </div>

      {err ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {err}
        </div>
      ) : null}
      {msg ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {msg}
        </div>
      ) : null}

      <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900">Ongeza Ushuhuda Mpya</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Jina la Mteja *</label>
            <input
              type="text"
              required
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Mfano: Mteja kutoka Mwanza"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mahali (Mkoa/Nchi)</label>
            <input
              type="text"
              value={authorLocation}
              onChange={(e) => setAuthorLocation(e.target.value)}
              placeholder="Mfano: Dar es Salaam"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Kifurushi Alichotumia</label>
            <select
              value={packageName}
              onChange={(e) => setPackageName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">-- Hiari --</option>
              {packages.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Aina ya Ushuhuda *</label>
            <select
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as 'image' | 'video' | 'audio')}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="image">Picha (Image)</option>
              <option value="video">Video</option>
              <option value="audio">Sauti (Audio)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Pakia Faili ({mediaType === 'image' ? 'JPG/PNG/WEBP' : mediaType === 'video' ? 'MP4/WEBM/MOV' : 'MP3/WAV/OGG/M4A'}) au Weka URL *
            </label>
            <input
              type="text"
              required
              value={mediaUrl}
              onChange={(e) => setMediaUrl(e.target.value)}
              placeholder="URL ya picha/video/sauti au pakia faili hapa chini"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
            />
            <ImageFileButton
              disabled={uploading}
              accept={
                mediaType === 'image'
                  ? 'image/*'
                  : mediaType === 'video'
                    ? 'video/*'
                    : 'audio/*'
              }
              onFileSelect={(file) => handleUploadMedia(file)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-medium hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{uploading ? 'Inapakia...' : 'Pakia Kutoka Kwenye Kifaa (Max 25MB)'}</span>
            </ImageFileButton>
            {mediaUrl && mediaType === 'image' ? (
              <img
                src={mediaUrl}
                alt="Hakiki picha ya ushuhuda"
                referrerPolicy="no-referrer"
                className="mt-2 h-28 w-44 rounded-lg object-cover border border-slate-200 bg-slate-50"
              />
            ) : null}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Maelezo Mafupi (Caption)</label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Ujumbe au maelezo mafupi ya ushuhuda..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-5 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Ongeza Ushuhuda</span>
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.length === 0 ? (
          <div className="md:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Hakuna shuhuda zilizoongezwa bado. Tumia fomu hapo juu kupakia picha, video au sauti.
          </div>
        ) : (
          items.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="bg-slate-100 border-b border-slate-200">
                  {item.media_type === 'image' ? (
                    <img
                      src={resolveMediaUrl(item.media_url)}
                      alt={item.author_name}
                      referrerPolicy="no-referrer"
                      className="h-44 w-full object-cover"
                    />
                  ) : item.media_type === 'video' ? (
                    <video
                      src={resolveMediaUrl(item.media_url)}
                      controls
                      preload="metadata"
                      className="h-44 w-full bg-black object-contain"
                    />
                  ) : (
                    <div className="p-4 bg-emerald-50/50 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                        <Volume2 className="h-4 w-4" />
                        <span>Faili la Sauti</span>
                      </div>
                      <audio src={resolveMediaUrl(item.media_url)} controls preload="metadata" className="w-full" />
                    </div>
                  )}
                </div>
                <div className="p-4 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      {item.media_type === 'image' ? (
                        <ImageIcon className="h-3.5 w-3.5" />
                      ) : item.media_type === 'video' ? (
                        <Film className="h-3.5 w-3.5" />
                      ) : (
                        <Volume2 className="h-3.5 w-3.5" />
                      )}
                      <span>{item.media_type.toUpperCase()}</span>
                    </span>
                    <span>{item.package_name || '-'}</span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{item.author_name}</p>
                  {item.author_location ? (
                    <p className="text-xs text-slate-500">{item.author_location}</p>
                  ) : null}
                  {item.caption ? <p className="text-xs text-slate-700 pt-1">{item.caption}</p> : null}
                </div>
              </div>

              <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => handleToggleActive(item)}
                  className={`rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    item.active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {item.active ? 'Inaonekana Dukani' : 'Imefichwa'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Punguza / Futa</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ============================================================
// 10. WEBSITE BRANDING & 12. GENERAL SETTINGS
// ============================================================
export function WebsiteSettingsPanel({
  authToken,
  mode,
  onGlobalRefresh,
}: PanelProps & { mode: 'branding' | 'general' }) {
  const [settings, setSettings] = useState<WebsiteSettings | null>(null);
  const [saved, setSaved] = useState(false);
  const [uploadingField, setUploadingField] = useState<'hero_image_url' | 'logo_url' | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  // Team / Msimamizi management
  const [teamMembers, setTeamMembers] = useState<
    Array<{ id: number; email: string; name: string; role: string; created_at: string; last_login_at: string | null }>
  >([]);
  const [generatedInvite, setGeneratedInvite] = useState<{ inviteCode: string; expiresAt: string } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [teamMsg, setTeamMsg] = useState('');

  const loadTeam = () => {
    fetch(apiUrl('/api/admin/team'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.members) setTeamMembers(d.members);
      });
  };

  useEffect(() => {
    fetch(apiUrl('/api/admin/website-settings'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setSettings(d.settings));
    if (mode === 'general') {
      loadTeam();
    }
  }, [authToken, mode]);

  const handleUploadImage = async (field: 'hero_image_url' | 'logo_url', file: File | null) => {
    if (!file || !settings) return;
    setUploadError('');
    setUploadSuccess('');
    setSaved(false);
    setUploadingField(field);
    try {
      const { url: uploadedUrl, persisted } = await uploadAdminImage(authToken, file, {
        websiteField: field,
      });
      const nextSettings = { ...settings, [field]: uploadedUrl };
      setSettings((prev) => (prev ? { ...prev, [field]: uploadedUrl } : nextSettings));

      if (!persisted) {
        const saveRes = await fetch(apiUrl('/api/admin/website-settings'), {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(nextSettings),
        });
        if (!saveRes.ok) {
          setUploadError('Picha imepakiwa lakini imeshindwa kuhifadhiwa. Bonyeza Hifadhi Mipangilio chini.');
          return;
        }
      }

      setUploadSuccess(
        field === 'hero_image_url'
          ? 'Picha ya Hero Background imebadilishwa na kuhifadhiwa!'
          : 'Nembo (Logo) imebadilishwa na kuhifadhiwa!'
      );
      onGlobalRefresh();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Imeshindwa kupakia picha.');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSaved(false);
    const res = await fetch(apiUrl('/api/admin/website-settings'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(settings),
    });
    if (res.ok) {
      setSaved(true);
      onGlobalRefresh();
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg('');
    if (newPassword !== confirmNewPassword) {
      setPwMsg('Nenosiri jipya na uhakiki wake havifanani.');
      return;
    }
    const res = await fetch(apiUrl('/api/admin/account/password'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        currentPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setPwMsg('Nenosiri limebadilishwa kikamilifu.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } else {
      setPwMsg(data.error || 'Imeshindwa kubadilisha nenosiri.');
    }
  };

  const handleGenerateInvite = async () => {
    setTeamMsg('');
    setCopiedInvite(false);
    const res = await fetch(apiUrl('/api/admin/team/invite'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ role: 'supervisor' }),
    });
    const data = await res.json();
    if (res.ok && data.inviteCode) {
      setGeneratedInvite({ inviteCode: data.inviteCode, expiresAt: data.expiresAt });
    } else {
      setTeamMsg(data.error || 'Imeshindwa kutengeneza kodi ya mwaliko.');
    }
  };

  const handleRemoveTeamMember = async (id: number) => {
    setTeamMsg('');
    const res = await fetch(apiUrl(`/api/admin/team/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      setTeamMsg(data.error || 'Imeshindwa kuondoa msimamizi.');
      return;
    }
    loadTeam();
  };

  if (!settings) return <p className="text-sm text-slate-500">Inapakia...</p>;

  return (
    <div className="space-y-6 max-w-3xl">
      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <h2 className="text-lg font-semibold text-slate-900">
          {mode === 'branding'
            ? 'Muonekano na Chapa (Website Branding)'
            : 'Mipangilio ya Jumla, Matangazo & Faragha (General Settings)'}
        </h2>

        {saved ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
            Mabadiliko yamehifadhiwa na kuonekana kwenye tovuti.
          </div>
        ) : null}
        {uploadError ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
            {uploadError}
          </div>
        ) : null}
        {uploadSuccess ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
            {uploadSuccess}
          </div>
        ) : null}

        {mode === 'branding' ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jina la Biashara / Tovuti</label>
                <input
                  type="text"
                  value={settings.business_name}
                  onChange={(e) => setSettings({ ...settings, business_name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kauli Mbiu (Tagline)</label>
                <input
                  type="text"
                  value={settings.tagline}
                  onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Kichwa Kikuu (Hero Headline)</label>
              <input
                type="text"
                value={settings.hero_headline}
                onChange={(e) => setSettings({ ...settings, hero_headline: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Maelezo Mafupi ya Hero</label>
              <textarea
                rows={3}
                value={settings.hero_subheadline}
                onChange={(e) => setSettings({ ...settings, hero_subheadline: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kitufe cha CTA</label>
                <input
                  type="text"
                  value={settings.cta_label}
                  onChange={(e) => setSettings({ ...settings, cta_label: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Rangi Kuu (Primary)</label>
                <input
                  type="color"
                  value={settings.primary_color}
                  onChange={(e) => setSettings({ ...settings, primary_color: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 p-1 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Rangi ya Lafudhi (Accent)</label>
                <input
                  type="color"
                  value={settings.accent_color}
                  onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 p-1 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Rangi ya Mandhari</label>
                <input
                  type="color"
                  value={settings.surface_color}
                  onChange={(e) => setSettings({ ...settings, surface_color: e.target.value })}
                  className="h-10 w-full rounded-lg border border-slate-300 p-1 bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">Picha ya Hero Background</label>
                {settings.hero_image_url ? (
                  <img
                    src={resolveMediaUrl(settings.hero_image_url)}
                    alt="Hero Background"
                    referrerPolicy="no-referrer"
                    className="h-28 w-full rounded-lg object-cover border border-slate-200 bg-slate-50"
                  />
                ) : null}
                <input
                  type="text"
                  value={settings.hero_image_url}
                  onChange={(e) => setSettings({ ...settings, hero_image_url: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
                />
                <ImageFileButton
                  disabled={uploadingField !== null}
                  onFileSelect={(file) => handleUploadImage('hero_image_url', file)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingField === 'hero_image_url' ? 'Inapakia picha...' : 'Pakia Picha Mpya'}</span>
                </ImageFileButton>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700">Nembo (Logo URL)</label>
                {settings.logo_url ? (
                  <img
                    src={resolveMediaUrl(settings.logo_url)}
                    alt="Logo"
                    referrerPolicy="no-referrer"
                    className="h-28 w-full rounded-lg object-contain border border-slate-200 bg-slate-50 p-2"
                  />
                ) : null}
                <input
                  type="text"
                  value={settings.logo_url}
                  onChange={(e) => setSettings({ ...settings, logo_url: e.target.value })}
                  placeholder="Hiari"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
                />
                <ImageFileButton
                  disabled={uploadingField !== null}
                  onFileSelect={(file) => handleUploadImage('logo_url', file)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploadingField === 'logo_url' ? 'Inapakia...' : 'Pakia Logo'}</span>
                </ImageFileButton>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Simu ya Biashara</label>
                <input
                  type="text"
                  value={settings.contact_phone}
                  onChange={(e) => setSettings({ ...settings, contact_phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Namba ya WhatsApp ya Msimamizi (Chat &amp; Risiti za Malipo)
                </label>
                <input
                  type="text"
                  value={settings.admin_whatsapp_number || ''}
                  onChange={(e) => setSettings({ ...settings, admin_whatsapp_number: e.target.value })}
                  placeholder="Mfano: +255712345678"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Wateja watachat moja kwa moja na namba hii WhatsApp, na picha + namba ya muamala zitatumwa hapa.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Barua Pepe ya Huduma (Email)</label>
                <input
                  type="email"
                  value={settings.contact_email}
                  onChange={(e) => setSettings({ ...settings, contact_email: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Mahali Anapopatikana Msimamizi (Admin Location — Huonekana Kwenye Footer)
                </label>
                <input
                  type="text"
                  value={settings.business_location || ''}
                  onChange={(e) => setSettings({ ...settings, business_location: e.target.value })}
                  placeholder="Mfano: Kariakoo, Mtaa wa Aggrey, Dar es Salaam"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Saa za Kazi</label>
                <input
                  type="text"
                  value={settings.support_hours}
                  onChange={(e) => setSettings({ ...settings, support_hours: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Meta Pixel ID (Facebook / Instagram Ads — tarakimu pekee)
                </label>
                <input
                  type="text"
                  value={settings.meta_pixel_id}
                  onChange={(e) => setSettings({ ...settings, meta_pixel_id: e.target.value })}
                  placeholder="Mfano: 123456789012345"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Google Analytics Measurement ID (G-XXXX)
                </label>
                <input
                  type="text"
                  value={settings.ga_measurement_id}
                  onChange={(e) => setSettings({ ...settings, ga_measurement_id: e.target.value })}
                  placeholder="Mfano: G-XXXXXXXXXX"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ilani ya Faragha (Privacy Notice)</label>
              <textarea
                rows={2}
                value={settings.privacy_notice}
                onChange={(e) => setSettings({ ...settings, privacy_notice: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tahadhari ya Kisheria ya Bidhaa za Afya (Health Product Compliance Disclaimer)
              </label>
              <textarea
                rows={2}
                value={settings.compliance_disclaimer}
                onChange={(e) => setSettings({ ...settings, compliance_disclaimer: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          className="rounded-lg bg-[#14532D] px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
        >
          Hifadhi Mipangilio
        </button>
      </form>

      {mode === 'general' ? (
        <>
          <form onSubmit={handleChangePassword} autoComplete="off" className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Badilisha Nenosiri la Admin</h3>
            {pwMsg ? <p className="text-xs font-medium text-slate-800">{pwMsg}</p> : null}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <input
                type="password"
                required
                autoComplete="new-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Nenosiri la sasa"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Nenosiri jipya (herufi 8+)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Hakiki nenosiri jipya"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Sasisha Nenosiri
            </button>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Wasimamizi wa Dashboard (Admins &amp; Supervisors)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Tengeneza kodi ya matumizi ya mara moja ili msimamizi mpya ajisajili kwa kugusa jina la duka juu.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateInvite}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tengeneza Kodi ya Msimamizi</span>
              </button>
            </div>

            {teamMsg ? <p className="text-xs font-medium text-red-700">{teamMsg}</p> : null}

            {generatedInvite ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-emerald-900 font-medium">
                    Kodi ya Usajili wa Msimamizi (Inadumu saa 24, matumizi 1):
                  </p>
                  <p className="text-lg font-mono-num font-semibold text-emerald-950 tracking-wider mt-0.5">
                    {generatedInvite.inviteCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(generatedInvite.inviteCode);
                      setCopiedInvite(true);
                    } catch {
                      setCopiedInvite(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 cursor-pointer"
                >
                  {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedInvite ? 'Imenakiliwa' : 'Nakili Kodi'}</span>
                </button>
              </div>
            ) : null}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5">Jina</th>
                    <th className="px-3.5 py-2.5">Email</th>
                    <th className="px-3.5 py-2.5">Wadhifa</th>
                    <th className="px-3.5 py-2.5 text-right">Hatua</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teamMembers.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3.5 py-2.5 font-medium text-slate-900">{m.name}</td>
                      <td className="px-3.5 py-2.5 text-slate-600">{m.email}</td>
                      <td className="px-3.5 py-2.5 uppercase text-[11px] font-semibold text-slate-700">{m.role}</td>
                      <td className="px-3.5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveTeamMember(m.id)}
                          className="rounded border border-red-200 px-2 py-1 text-red-700 hover:bg-red-50 cursor-pointer"
                          title="Ondoa msimamizi"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

// ============================================================
// 11. REPORTS
// ============================================================
export function ReportsPanel({ authToken }: { authToken: string }) {
  const [reports, setReports] = useState<{
    byPackage: Array<{ package_name: string; total_orders: number; verified_orders: number; verified_revenue_tzs: number }>;
    byPaymentMethod: Array<{ method_name: string; total_orders: number; verified_revenue_tzs: number }>;
    byRegion: Array<{ destination: string; location_scope: string; total_orders: number; verified_revenue_tzs: number }>;
    byUtmSource: Array<{ utm_source: string; utm_campaign: string; total_orders: number; verified_orders: number; verified_revenue_tzs: number }>;
  } | null>(null);

  useEffect(() => {
    fetch(apiUrl('/api/admin/reports'), {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => r.json())
      .then((d) => setReports(d));
  }, [authToken]);

  if (!reports) return <p className="text-sm text-slate-500">Inapakia ripoti...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Ripoti za Mauzo Yaliyohakikiwa (Verified Sales Reports)</h2>
        <p className="text-xs text-slate-600 mt-0.5">
          Mapato yanayoonyeshwa hapa ni oda zenye malipo yaliyoidhinishwa (VERIFIED_PAID) pekee.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
            Mauzo kwa Kifurushi
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Kifurushi</th>
                <th className="px-4 py-2.5 text-right">Oda Zote</th>
                <th className="px-4 py-2.5 text-right">Zilizolipiwa</th>
                <th className="px-4 py-2.5 text-right">Mapato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.byPackage.map((r) => (
                <tr key={r.package_name}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{r.package_name}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num">{r.total_orders}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num">{r.verified_orders}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-emerald-900">
                    {formatTzs(r.verified_revenue_tzs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
            Vyanzo vya Matangazo (UTM / Social Attribution)
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Chanzo (utm_source)</th>
                <th className="px-4 py-2.5">Kampeni</th>
                <th className="px-4 py-2.5 text-right">Oda</th>
                <th className="px-4 py-2.5 text-right">Mapato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.byUtmSource.map((r, i) => (
                <tr key={i}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{r.utm_source}</td>
                  <td className="px-4 py-2.5 text-slate-600">{r.utm_campaign}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num">{r.total_orders}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-emerald-900">
                    {formatTzs(r.verified_revenue_tzs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
            Njia za Malipo
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Njia</th>
                <th className="px-4 py-2.5 text-right">Oda</th>
                <th className="px-4 py-2.5 text-right">Mapato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.byPaymentMethod.map((r) => (
                <tr key={r.method_name}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">{r.method_name}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num">{r.total_orders}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-emerald-900">
                    {formatTzs(r.verified_revenue_tzs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
            Mikoa & Nchi (Top Destinations)
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Eneo</th>
                <th className="px-4 py-2.5 text-right">Oda</th>
                <th className="px-4 py-2.5 text-right">Mapato</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.byRegion.map((r, i) => (
                <tr key={i}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {r.destination} ({r.location_scope})
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono-num">{r.total_orders}</td>
                  <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-emerald-900">
                    {formatTzs(r.verified_revenue_tzs)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
