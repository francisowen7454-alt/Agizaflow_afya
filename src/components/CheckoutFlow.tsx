import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  MapPin,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  Truck,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  CountryOption,
  CustomerNotificationResult,
  CustomerUser,
  DeliverySettings,
  OrderRecord,
  PackageItem,
  PaymentMethod,
  TanzaniaRegion,
  TransportCompany,
  WebsiteSettings,
  WhatsAppDispatchResult,
} from '../types';
import { formatTzs } from '../lib/format';
import { apiFetchJson, apiUrl, mediaUrl } from '../lib/api';
import { trackStoreEvent, type UtmParams } from '../lib/analytics';
import { useLanguage } from '../lib/i18n';
import { normalizeWhatsAppDigits } from './WhatsAppChatButton';
import { ImageFileButton } from './ImageFileButton';
import { prepareImageFileForUpload } from '../lib/uploadImage';

interface CheckoutFlowProps {
  website: WebsiteSettings;
  delivery: DeliverySettings;
  selectedPackage: PackageItem;
  paymentMethods: PaymentMethod[];
  utmParams: UtmParams;
  analyticsConsented: boolean;
  customerUser?: CustomerUser | null;
  onChangePackage: () => void;
  onOpenTracker: (orderNumber: string, token: string) => void;
}

type CheckoutStep = 'info' | 'transport' | 'summary' | 'payment' | 'upload' | 'confirmed';

export function CheckoutFlow({
  website,
  delivery,
  selectedPackage,
  paymentMethods,
  utmParams,
  analyticsConsented,
  customerUser,
  onChangePackage,
  onOpenTracker,
}: CheckoutFlowProps) {
  const { tr } = useLanguage();
  const [step, setStep] = useState<CheckoutStep>('info');
  const [idempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  // Step 1: Customer & Location
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappSameAsPhone, setWhatsappSameAsPhone] = useState(true);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [email, setEmail] = useState('');

  const [locationScope, setLocationScope] = useState<'tanzania' | 'international'>('tanzania');
  const [tzRegions, setTzRegions] = useState<TanzaniaRegion[]>([]);
  const [regionName, setRegionName] = useState('');
  const [districtName, setDistrictName] = useState('');

  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [countryCode, setCountryCode] = useState('');
  const [states, setStates] = useState<Array<{ isoCode: string; name: string }>>([]);
  const [stateCode, setStateCode] = useState('');
  const [stateProvince, setStateProvince] = useState('');
  const [cities, setCities] = useState<string[]>([]);
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [specificLocation, setSpecificLocation] = useState('');

  // Step 2: Fulfillment & Transport
  const [fulfillmentMethod, setFulfillmentMethod] = useState<'delivery' | 'pickup'>('delivery');
  const [transportProviders, setTransportProviders] = useState<TransportCompany[]>([]);
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [selectedTransportId, setSelectedTransportId] = useState<number | ''>('');
  const [transportQuery, setTransportQuery] = useState('');
  const [transportTypeFilter, setTransportTypeFilter] = useState<'all' | 'bus' | 'courier'>('all');
  const [useCustomTransport, setUseCustomTransport] = useState(false);
  const [customTransportName, setCustomTransportName] = useState('');
  const [pickupCollectorType, setPickupCollectorType] = useState<'self' | 'other'>('self');
  const [collectorName, setCollectorName] = useState('');
  const [collectorPhone, setCollectorPhone] = useState('');
  const [pickupLocationChoice, setPickupLocationChoice] = useState(
    delivery.pickup_hub_label || 'Kituo Kikuu cha Kuchukulia Mizigo'
  );

  // Step 3: Summary & Order Creation
  const [confirmedSummary, setConfirmedSummary] = useState(false);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);
  const [customerOrderNotification, setCustomerOrderNotification] =
    useState<CustomerNotificationResult | null>(null);

  // Step 4: Payment Selection
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState<number | ''>(
    paymentMethods[0]?.id || ''
  );

  // Step 5: Evidence Upload
  const [payerName, setPayerName] = useState('');
  const [payerPhone, setPayerPhone] = useState('');
  const [transactionReference, setTransactionReference] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [whatsappResult, setWhatsappResult] = useState<WhatsAppDispatchResult | null>(null);
  const [copiedTracking, setCopiedTracking] = useState(false);

  const primaryColor = website.primary_color || '#14532D';

  useEffect(() => {
    if (!customerUser) return;
    if (!fullName && customerUser.fullName) setFullName(customerUser.fullName);
    if (!email && customerUser.email) setEmail(customerUser.email);
    if (!phone && customerUser.phone) setPhone(customerUser.phone);
    if (!whatsappPhone && (customerUser.whatsappPhone || customerUser.phone)) {
      setWhatsappPhone(customerUser.whatsappPhone || customerUser.phone);
    }
  }, [customerUser]);

  useEffect(() => {
    fetch(apiUrl('/api/locations/tanzania'))
      .then((r) => r.json())
      .then((d) => setTzRegions(d.regions || []))
      .catch(() => {});

    fetch(apiUrl('/api/locations/countries'))
      .then((r) => r.json())
      .then((d) => setCountries(d.countries || []))
      .catch(() => {});
  }, []);

  // Load states when international country changes
  useEffect(() => {
    if (locationScope !== 'international' || !countryCode) {
      setStates([]);
      setCities([]);
      return;
    }
    setStateCode('');
    setStateProvince('');
    setCity('');
    fetch(apiUrl(`/api/locations/states/${encodeURIComponent(countryCode)}`))
      .then((r) => r.json())
      .then((d) => {
        const list = d.states || [];
        setStates(list);
        if (list.length === 0) {
          fetch(apiUrl(`/api/locations/cities/${encodeURIComponent(countryCode)}/NONE`))
            .then((cr) => cr.json())
            .then((cd) => setCities(cd.cities || []))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [locationScope, countryCode]);

  // Load cities when state changes
  useEffect(() => {
    if (locationScope !== 'international' || !countryCode || !stateCode) return;
    setCity('');
    fetch(apiUrl(`/api/locations/cities/${encodeURIComponent(countryCode)}/${encodeURIComponent(stateCode)}`))
      .then((r) => r.json())
      .then((d) => setCities(d.cities || []))
      .catch(() => {});
  }, [locationScope, countryCode, stateCode]);

  // Load transport providers matching destination when entering step 2
  useEffect(() => {
    if (step !== 'transport') return;
    setLoadingProviders(true);
    const params = new URLSearchParams({
      scope: locationScope,
      region: regionName,
      countryCode,
    });
    fetch(apiUrl(`/api/public/transport-options?${params.toString()}`))
      .then((r) => r.json())
      .then((d) => {
        const list: TransportCompany[] = d.providers || [];
        setTransportProviders(list);
        if (list.length > 0 && !list.some((p) => p.id === selectedTransportId)) {
          setSelectedTransportId(list[0].id);
        } else if (list.length === 0) {
          setSelectedTransportId('');
        }
      })
      .catch(() => setTransportProviders([]))
      .finally(() => setLoadingProviders(false));
  }, [step, locationScope, regionName, countryCode]);

  const currentRegionObj = useMemo(
    () => tzRegions.find((r) => r.name === regionName) || null,
    [tzRegions, regionName]
  );

  const selectedCountryName = useMemo(
    () => countries.find((c) => c.iso_code === countryCode)?.name || countryCode,
    [countries, countryCode]
  );

  const selectedProvider = useMemo(
    () => (useCustomTransport ? null : transportProviders.find((p) => p.id === selectedTransportId) || null),
    [transportProviders, selectedTransportId, useCustomTransport]
  );

  const filteredTransportProviders = useMemo(() => {
    return transportProviders.filter((prov) => {
      const typeLower = prov.provider_type.toLowerCase();
      if (transportTypeFilter === 'bus' && !typeLower.includes('bus')) return false;
      if (transportTypeFilter === 'courier' && typeLower.includes('bus')) return false;
      if (transportQuery.trim()) {
        const q = transportQuery.trim().toLowerCase();
        return (
          prov.name.toLowerCase().includes(q) ||
          prov.provider_type.toLowerCase().includes(q) ||
          prov.fee_notes.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [transportProviders, transportTypeFilter, transportQuery]);

  const selectedPaymentMethod = useMemo(
    () => paymentMethods.find((pm) => pm.id === selectedPaymentMethodId) || paymentMethods[0] || null,
    [paymentMethods, selectedPaymentMethodId]
  );

  const estimatedDeliveryFee = useMemo(() => {
    if (fulfillmentMethod === 'pickup') return 0;
    if (selectedProvider && selectedProvider.fee_type === 'fixed' && selectedProvider.fixed_fee_tzs !== null) {
      return selectedProvider.fixed_fee_tzs;
    }
    return null;
  }, [fulfillmentMethod, selectedProvider]);

  const estimatedTotal = selectedPackage.price_tzs + (estimatedDeliveryFee || 0);

  const handleStep1Submit = (e: FormEvent) => {
    e.preventDefault();
    setOrderError('');
    const effectiveWhatsapp = (whatsappSameAsPhone ? phone : whatsappPhone).trim();
    if (fullName.trim().length < 2 || phone.trim().length < 7) {
      setOrderError('Tafadhali jaza jina kamili na namba ya simu ya kawaida.');
      return;
    }
    if (effectiveWhatsapp.length < 7) {
      setOrderError('Tafadhali jaza namba sahihi ya WhatsApp kwa ajili ya kupokea taarifa za oda.');
      return;
    }
    if (locationScope === 'tanzania' && (!regionName || !districtName || specificLocation.trim().length < 2)) {
      setOrderError('Tafadhali chagua Mkoa, Wilaya, na eneo husika la kupokelea mzigo.');
      return;
    }
    if (locationScope === 'international' && (!countryCode || !city.trim() || specificLocation.trim().length < 2)) {
      setOrderError('Tafadhali chagua nchi, mji, na anwani kamili ya kupokelea mzigo.');
      return;
    }
    if (!payerName) setPayerName(fullName.trim());
    if (!payerPhone) setPayerPhone(phone.trim());
    setStep('transport');
  };

  const handleStep2Submit = (e: FormEvent) => {
    e.preventDefault();
    setOrderError('');
    if (fulfillmentMethod === 'delivery' && useCustomTransport && customTransportName.trim().length < 2) {
      setOrderError('Tafadhali andika jina la kampuni ya basi au usafiri unaoupendelea.');
      return;
    }
    if (fulfillmentMethod === 'pickup' && pickupCollectorType === 'other') {
      if (collectorName.trim().length < 2 || collectorPhone.trim().length < 7) {
        setOrderError('Tafadhali jaza jina kamili na simu ya mtu atakayechukua mzigo.');
        return;
      }
    }
    setStep('summary');
  };

  const handleCreateOrder = async () => {
    if (!confirmedSummary) {
      setOrderError('Tafadhali thibitisha kuwa taarifa za oda ni sahihi kabla ya kuendelea.');
      return;
    }
    setCreatingOrder(true);
    setOrderError('');
    try {
      const { res, data } = await apiFetchJson<{
        order?: OrderRecord;
        customerNotification?: CustomerNotificationResult;
        error?: string;
      }>('/api/public/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotencyKey,
          packageId: selectedPackage.id,
          fullName: fullName.trim(),
          phone: phone.trim(),
          whatsappPhone: (whatsappSameAsPhone ? phone : whatsappPhone).trim(),
          altPhone: altPhone.trim(),
          email: email.trim(),
          locationScope,
          regionName,
          districtName,
          countryCode,
          stateProvince: stateProvince.trim(),
          city: city.trim(),
          postalCode: postalCode.trim(),
          specificLocation: specificLocation.trim(),
          fulfillmentMethod,
          transportCompanyId: useCustomTransport ? null : (selectedTransportId || null),
          customTransportName: useCustomTransport ? customTransportName.trim() : '',
          pickupCollectorType: fulfillmentMethod === 'pickup' ? pickupCollectorType : null,
          collectorName: collectorName.trim(),
          collectorPhone: collectorPhone.trim(),
          pickupLocationChoice: pickupLocationChoice.trim(),
          paymentMethodId: selectedPaymentMethod?.id || null,
          utmSource: utmParams.utmSource,
          utmMedium: utmParams.utmMedium,
          utmCampaign: utmParams.utmCampaign,
          utmContent: utmParams.utmContent,
          utmTerm: utmParams.utmTerm,
          landingPackageSlug: selectedPackage.slug,
          consentAnalytics: analyticsConsented,
        }),
      });
      if (!res.ok || !data.order) {
        setOrderError(data.error || 'Imeshindwa kuhifadhi oda.');
        return;
      }
      setCreatedOrder(data.order);
      setCustomerOrderNotification(data.customerNotification || null);
      trackStoreEvent(analyticsConsented, 'InitiateCheckout', {
        content_name: selectedPackage.name,
        value: data.order.total_payable_tzs,
        currency: 'TZS',
      });
      setStep('payment');
    } catch (err) {
      setOrderError(err instanceof Error && err.message ? err.message : 'Hitilafu ya mtandao. Jaribu tena.');
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleProceedToUpload = async () => {
    if (createdOrder && selectedPaymentMethod) {
      await fetch(apiUrl(`/api/public/orders/${encodeURIComponent(createdOrder.order_number)}/payment-method`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackingToken: createdOrder.tracking_token,
          paymentMethodId: selectedPaymentMethod.id,
        }),
      }).catch(() => {});
    }
    setStep('upload');
  };

  const handleFileSelect = async (file: File | null) => {
    setUploadError('');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (!file) {
      setEvidenceFile(null);
      setPreviewUrl('');
      return;
    }
    try {
      const prepared = await prepareImageFileForUpload(file);
      if (prepared.size > 20 * 1024 * 1024) {
        setUploadError('Faili ni kubwa sana. Ukubwa wa juu ni 20MB.');
        return;
      }
      setEvidenceFile(prepared);
      setPreviewUrl(URL.createObjectURL(prepared));
    } catch {
      setUploadError('Imeshindwa kusoma picha uliyochagua. Jaribu picha nyingine.');
    }
  };

  const handleSubmitEvidence = (e: FormEvent) => {
    e.preventDefault();
    if (!createdOrder) return;
    if (!evidenceFile) {
      setUploadError('Tafadhali pakia picha (screenshot) ya muamala wa malipo.');
      return;
    }
    if (selectedPaymentMethod?.reference_required && transactionReference.trim().length < 3) {
      setUploadError('Tafadhali ingiza kumbukumbu ya muamala (Transaction Reference).');
      return;
    }

    setUploading(true);
    setUploadError('');
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('trackingToken', createdOrder.tracking_token);
    formData.append('payerName', payerName.trim());
    formData.append('payerPhone', payerPhone.trim());
    formData.append('transactionReference', transactionReference.trim());
    if (selectedPaymentMethod) {
      formData.append('paymentMethodId', String(selectedPaymentMethod.id));
    }
    formData.append('screenshot', evidenceFile);

    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      apiUrl(`/api/public/orders/${encodeURIComponent(createdOrder.order_number)}/evidence`)
    );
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
          const waRes = resp.whatsappResult || null;
          setWhatsappResult(
            waRes
              ? { ...waRes, evidenceImageUrl: waRes.evidenceImageUrl || resp.evidenceImageUrl }
              : null
          );
          if (resp.customerNotification) {
            setCustomerOrderNotification(resp.customerNotification);
          }
          trackStoreEvent(analyticsConsented, 'Purchase', {
            content_name: createdOrder.package_name,
            value: createdOrder.total_payable_tzs,
            currency: 'TZS',
            status: 'AWAITING_VERIFICATION',
          });
          setStep('confirmed');
        } else {
          setUploadError(resp.error || 'Imeshindwa kutuma ushahidi wa malipo.');
        }
      } catch {
        setUploadError('Hitilafu ya seva wakati wa kupakia picha.');
      }
    };
    xhr.onerror = () => {
      setUploading(false);
      setUploadError('Mtandao umeshindwa kupakia picha. Jaribu tena.');
    };
    xhr.send(formData);
  };

  const stepsMeta: Array<{ key: CheckoutStep; label: string }> = [
    { key: 'info', label: tr('1. Taarifa & Eneo', '1. Info & Location') },
    { key: 'transport', label: tr('2. Usafiri / Pickup', '2. Delivery / Pickup') },
    { key: 'summary', label: tr('3. Muhtasari', '3. Summary') },
    { key: 'payment', label: tr('4. Malipo', '4. Payment') },
    { key: 'upload', label: tr('5. Ushahidi', '5. Proof') },
  ];

  const destinationText =
    locationScope === 'tanzania'
      ? `${regionName}, ${districtName} — ${specificLocation}`
      : `${selectedCountryName}${stateProvince ? `, ${stateProvince}` : ''}, ${city} — ${specificLocation}${
          postalCode ? ` (${postalCode})` : ''
        }`;

  return (
    <div className="mx-auto max-w-5xl px-3.5 py-7 sm:px-6 sm:py-8 lg:px-8 space-y-6">
      {/* Top Selected Package Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-stone-200 bg-white px-4 sm:px-5 py-4">
        <div className="flex items-center gap-4">
          <img
            src={mediaUrl(selectedPackage.image_url)}
            alt={selectedPackage.name}
            referrerPolicy="no-referrer"
            className="h-14 w-16 rounded-lg object-cover border border-stone-200 bg-stone-100"
          />
          <div>
            <p className="text-xs text-stone-500">
              {tr('Kifurushi Ulichochagua', 'Selected Package')}
            </p>
            <p className="text-base font-semibold text-stone-900 font-display">
              {selectedPackage.name}
            </p>
            <p className="text-sm font-semibold font-mono-num" style={{ color: primaryColor }}>
              {formatTzs(selectedPackage.price_tzs)}
            </p>
          </div>
        </div>
        {step !== 'payment' && step !== 'upload' && step !== 'confirmed' ? (
          <button
            type="button"
            onClick={onChangePackage}
            className="text-xs sm:text-sm font-medium text-stone-600 hover:text-stone-900 underline underline-offset-4 cursor-pointer"
          >
            {tr('Badilisha Kifurushi', 'Change Package')}
          </button>
        ) : null}
      </div>

      {/* Stepper */}
      {step !== 'confirmed' ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white p-2">
          {stepsMeta.map((s) => {
            const active = s.key === step;
            return (
              <div
                key={s.key}
                className={`flex-1 min-w-[110px] text-center rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                  active ? 'text-white' : 'text-stone-500 bg-stone-50'
                }`}
                style={active ? { backgroundColor: primaryColor } : undefined}
              >
                {s.label}
              </div>
            );
          })}
        </div>
      ) : null}

      {orderError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-3.5 text-sm text-red-800">
          {orderError}
        </div>
      ) : null}

      {/* STEP 1: CUSTOMER INFO & DELIVERY LOCATION */}
      {step === 'info' ? (
        <form
          onSubmit={handleStep1Submit}
          className="rounded-xl border border-stone-200 bg-white p-5 sm:p-8 space-y-8"
        >
          <div className="space-y-4">
            <h2 className="text-xl font-semibold text-stone-900 font-display">
              {tr('Taarifa za Mteja', 'Customer Information')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  {tr('Jina Kamili (Full Name) *', 'Full Name *')}
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={tr('Andika jina lako kamili', 'Enter your full name')}
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Namba ya Simu ya Kawaida (Mobile Phone) *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Mfano: +255 7XX XXX XXX"
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
                />
              </div>
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-medium text-stone-700">
                    Namba ya WhatsApp (Direct Updates) *
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={whatsappSameAsPhone}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setWhatsappSameAsPhone(checked);
                        if (checked) setWhatsappPhone(phone);
                      }}
                    />
                    <span>Sawa na namba ya kawaida</span>
                  </label>
                </div>
                <input
                  type="tel"
                  required
                  value={whatsappSameAsPhone ? phone : whatsappPhone}
                  onChange={(e) => {
                    setWhatsappSameAsPhone(false);
                    setWhatsappPhone(e.target.value);
                  }}
                  placeholder="Mfano: +255 7XX XXX XXX"
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
                />
                <p className="text-[11px] text-stone-500 mt-1">
                  Utapokea ujumbe wa WhatsApp moja kwa moja oda ikithibitishwa au kukataliwa.
                </p>
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Namba Mbadala ya Simu (Hiari / Optional)
                </label>
                <input
                  type="tel"
                  value={altPhone}
                  onChange={(e) => setAltPhone(e.target.value)}
                  placeholder="Namba ya akiba (kama ipo)"
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Barua Pepe (Email — Hiari / Optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jina@mfano.com"
                  className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-800/30"
                />
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-stone-200 space-y-5">
            <h2 className="text-xl font-semibold text-stone-900 font-display">
              Eneo la Kupokelea Mzigo (Delivery Location)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setLocationScope('tanzania')}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                  locationScope === 'tanzania'
                    ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                    : 'border-stone-200 hover:bg-stone-50'
                }`}
              >
                <MapPin className="h-5 w-5 text-emerald-800 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-stone-900">A. Ndani ya Tanzania</p>
                  <p className="text-xs text-stone-500">Mikoa yote 31 ya Bara na Zanzibar</p>
                </div>
              </button>

              {delivery.international_delivery_enabled ? (
                <button
                  type="button"
                  onClick={() => setLocationScope('international')}
                  className={`flex items-center gap-3 rounded-xl border p-4 text-left transition-colors cursor-pointer ${
                    locationScope === 'international'
                      ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                      : 'border-stone-200 hover:bg-stone-50'
                  }`}
                >
                  <Truck className="h-5 w-5 text-amber-800 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold text-stone-900">B. Nje ya Tanzania</p>
                    <p className="text-xs text-stone-500">Afrika Mashariki na Kimataifa</p>
                  </div>
                </button>
              ) : null}
            </div>

            {locationScope === 'tanzania' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Mkoa (Region) *
                  </label>
                  <select
                    required
                    value={regionName}
                    onChange={(e) => {
                      setRegionName(e.target.value);
                      setDistrictName('');
                    }}
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm bg-white"
                  >
                    <option value="">-- Chagua Mkoa --</option>
                    {tzRegions.map((r) => (
                      <option key={r.code} value={r.name}>
                        {r.name} ({r.zone})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Wilaya (District) *
                  </label>
                  <select
                    required
                    disabled={!currentRegionObj}
                    value={districtName}
                    onChange={(e) => setDistrictName(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm bg-white disabled:bg-stone-100"
                  >
                    <option value="">
                      {currentRegionObj ? '-- Chagua Wilaya --' : '-- Chagua Mkoa kwanza --'}
                    </option>
                    {(currentRegionObj?.districts || []).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Eneo Husika / Kituo Maarufu (Specific Delivery Location / Landmark) *
                  </label>
                  <input
                    type="text"
                    required
                    value={specificLocation}
                    onChange={(e) => setSpecificLocation(e.target.value)}
                    placeholder="Mfano: Mtaa, Kata, au jengo maarufu karibu nawe"
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Nchi (Country) *
                  </label>
                  <select
                    required
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm bg-white"
                  >
                    <option value="">-- Chagua Nchi --</option>
                    {countries.map((c) => (
                      <option key={c.iso_code} value={c.iso_code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Jimbo / Mkoa (State / Province)
                  </label>
                  {states.length > 0 ? (
                    <select
                      value={stateCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        setStateCode(code);
                        const found = states.find((s) => s.isoCode === code);
                        setStateProvince(found?.name || '');
                      }}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm bg-white"
                    >
                      <option value="">-- Chagua State / Province --</option>
                      {states.map((s) => (
                        <option key={s.isoCode} value={s.isoCode}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={stateProvince}
                      onChange={(e) => setStateProvince(e.target.value)}
                      placeholder="State / Province (ikiwa ipo)"
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Mji (City) *
                  </label>
                  {cities.length > 0 ? (
                    <>
                      <input
                        list="international-cities-list"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="Chagua au andika mji"
                        className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                      />
                      <datalist id="international-cities-list">
                        {cities.map((c) => (
                          <option key={c} value={c} />
                        ))}
                      </datalist>
                    </>
                  ) : (
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Andika jina la mji"
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Postal Code (Kama inatumika)
                  </label>
                  <input
                    type="text"
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    placeholder="Mfano: 00100"
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-stone-700 mb-1.5">
                    Anwani Kamili ya Kupokelea (Specific Delivery Address) *
                  </label>
                  <input
                    type="text"
                    required
                    value={specificLocation}
                    onChange={(e) => setSpecificLocation(e.target.value)}
                    placeholder="Street address, building, apartment, landmark"
                    className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex justify-end pt-4 border-t border-stone-200">
            <button
              type="submit"
              style={{ backgroundColor: primaryColor }}
              className="inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
            >
              <span>{tr('Endelea: Chagua Usafiri', 'Continue: Delivery Method')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      ) : null}

      {/* STEP 2: TRANSPORT & DELIVERY OR PICKUP */}
      {step === 'transport' ? (
        <form
          onSubmit={handleStep2Submit}
          className="rounded-xl border border-stone-200 bg-white p-5 sm:p-8 space-y-6"
        >
          <h2 className="text-xl font-semibold text-stone-900 font-display">
            {tr('Chagua Njia ya Kupokea Kifurushi', 'Choose Delivery or Pickup Method')}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setFulfillmentMethod('delivery')}
              className={`flex items-start gap-3.5 rounded-xl border p-5 text-left transition-colors cursor-pointer ${
                fulfillmentMethod === 'delivery'
                  ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                  : 'border-stone-200 hover:bg-stone-50'
              }`}
            >
              <Truck className="h-5 w-5 text-emerald-800 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-stone-900">
                  CHAGUO A: USAFIRISHAJI (DELIVERY)
                </p>
                <p className="text-xs text-stone-600 mt-1">
                  Kutumiwa kupitia basi, courier au kampuni ya usafirishaji inayofika eneo lako.
                </p>
              </div>
            </button>

            {delivery.pickup_enabled ? (
              <button
                type="button"
                onClick={() => setFulfillmentMethod('pickup')}
                className={`flex items-start gap-3.5 rounded-xl border p-5 text-left transition-colors cursor-pointer ${
                  fulfillmentMethod === 'pickup'
                    ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900'
                    : 'border-stone-200 hover:bg-stone-50'
                }`}
              >
                <UserCheck className="h-5 w-5 text-amber-800 mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-stone-900">
                    CHAGUO B: KUCHUKUA MWENYEWE (PICKUP)
                  </p>
                  <p className="text-xs text-stone-600 mt-1">
                    Chukua mzigo wako mwenyewe au mtume mwakilishi wako kwenye kituo kilichopangwa.
                  </p>
                </div>
              </button>
            ) : null}
          </div>

          {fulfillmentMethod === 'delivery' ? (
            <div className="space-y-4 pt-4 border-t border-stone-200">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-stone-900">
                  Chagua Kampuni ya Basi au Usafirishaji wa Mizigo ({locationScope === 'tanzania' ? regionName : selectedCountryName})
                </h3>
                <span className="text-xs text-stone-500 font-mono-num">
                  {filteredTransportProviders.length} zinapatikana
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={transportQuery}
                    onChange={(e) => setTransportQuery(e.target.value)}
                    placeholder="Tafuta kampuni ya basi au courier (mf. Abood, Shabiby, EMS, DHL...)"
                    className="w-full rounded-lg border border-stone-300 pl-9 pr-3 py-2 text-xs sm:text-sm"
                  />
                </div>
                <div className="flex gap-1.5">
                  {[
                    { id: 'all', label: 'Zote' },
                    { id: 'bus', label: 'Mabasi' },
                    { id: 'courier', label: 'Courier & Mizigo' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTransportTypeFilter(tab.id as 'all' | 'bus' | 'courier')}
                      className={`rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer transition-colors ${
                        transportTypeFilter === tab.id
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {loadingProviders ? (
                <p className="text-sm text-stone-500">Inapakia kampuni za usafirishaji...</p>
              ) : (
                <div className="space-y-3">
                  {filteredTransportProviders.length > 0 ? (
                    <div className="max-h-80 overflow-y-auto pr-1 space-y-2.5">
                      {filteredTransportProviders.map((prov) => (
                        <label
                          key={prov.id}
                          className={`flex items-start justify-between gap-4 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                            !useCustomTransport && selectedTransportId === prov.id
                              ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900/20'
                              : 'border-stone-200 hover:bg-stone-50'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <input
                              type="radio"
                              name="transportProvider"
                              checked={!useCustomTransport && selectedTransportId === prov.id}
                              onChange={() => {
                                setUseCustomTransport(false);
                                setSelectedTransportId(prov.id);
                              }}
                              className="mt-1"
                            />
                            <div>
                              <p className="text-sm font-semibold text-stone-900">{prov.name}</p>
                              <p className="text-xs text-stone-500 mt-0.5">
                                {prov.provider_type}
                                {prov.contact_info || prov.contact_phone
                                  ? ` · ${prov.contact_info || prov.contact_phone}`
                                  : ''}
                              </p>
                              {prov.fee_notes ? (
                                <p className="text-xs text-stone-600 mt-1">{prov.fee_notes}</p>
                              ) : null}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {prov.fee_type === 'fixed' && prov.fixed_fee_tzs !== null ? (
                              <span className="text-sm font-semibold font-mono-num text-stone-900">
                                {formatTzs(prov.fixed_fee_tzs)}
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-amber-800">
                                Delivery charges will be confirmed by the seller.
                              </span>
                            )}
                          </div>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 text-xs text-stone-600">
                      Hakuna kampuni inayolingana na utafutaji wako. Unaweza kuchagua kuandika jina la basi/kampuni nyingine hapo chini.
                    </div>
                  )}

                  {/* Custom transport option */}
                  <div
                    className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                      useCustomTransport ? 'border-stone-900 bg-stone-50' : 'border-stone-200'
                    }`}
                  >
                    <label className="flex items-center gap-3 cursor-pointer">
                      <input
                        type="radio"
                        name="transportProvider"
                        checked={useCustomTransport}
                        onChange={() => {
                          setUseCustomTransport(true);
                          setSelectedTransportId('');
                        }}
                      />
                      <span className="text-sm font-semibold text-stone-900">
                        Basi / Kampuni Nyingine (Andika Jina la Usafiri Unayopendelea)
                      </span>
                    </label>
                    {useCustomTransport ? (
                      <div className="pl-7 space-y-1.5">
                        <input
                          type="text"
                          required
                          value={customTransportName}
                          onChange={(e) => setCustomTransportName(e.target.value)}
                          placeholder="Mfano: Basi la Mkoani / Ofisi ya Parcel ya eneo lako"
                          className="w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-sm"
                        />
                        <p className="text-xs text-amber-800">
                          {delivery.default_fee_note || 'Delivery charges will be confirmed by the seller.'}
                        </p>
                      </div>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-5 pt-4 border-t border-stone-200">
              <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 text-xs sm:text-sm text-stone-700 space-y-1">
                <p className="font-semibold text-stone-900">Maelekezo ya Kuchukua Mzigo (Pickup Instructions)</p>
                <p>{delivery.pickup_instructions}</p>
              </div>

              <div>
                <p className="text-sm font-semibold text-stone-900 mb-3">
                  Who will collect the package? (Nani atachukua mzigo?)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={`flex items-center gap-3 rounded-xl border p-4 cursor-pointer ${
                      pickupCollectorType === 'self'
                        ? 'border-stone-900 bg-stone-50'
                        : 'border-stone-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="collectorType"
                      checked={pickupCollectorType === 'self'}
                      onChange={() => setPickupCollectorType('self')}
                    />
                    <span className="text-sm font-medium text-stone-900">
                      I WILL COLLECT MY PACKAGE (Nitachukua mwenyewe)
                    </span>
                  </label>

                  <label
                    className={`flex items-center gap-3 rounded-xl border p-4 cursor-pointer ${
                      pickupCollectorType === 'other'
                        ? 'border-stone-900 bg-stone-50'
                        : 'border-stone-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="collectorType"
                      checked={pickupCollectorType === 'other'}
                      onChange={() => setPickupCollectorType('other')}
                    />
                    <span className="text-sm font-medium text-stone-900">
                      SOMEONE ELSE WILL COLLECT MY PACKAGE (Mtu mwingine atachukua)
                    </span>
                  </label>
                </div>
              </div>

              {pickupCollectorType === 'self' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Jina Kamili la Mteja
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Namba ya Simu ya Mteja
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Kituo cha Kuchukulia (Designated Collection Point)
                    </label>
                    <input
                      type="text"
                      required
                      value={pickupLocationChoice}
                      onChange={(e) => setPickupLocationChoice(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Jina Kamili la Mchukuaji (Collector&apos;s Full Name) *
                    </label>
                    <input
                      type="text"
                      required
                      value={collectorName}
                      onChange={(e) => setCollectorName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Simu ya Mchukuaji (Collector&apos;s Phone) *
                    </label>
                    <input
                      type="tel"
                      required
                      value={collectorPhone}
                      onChange={(e) => setCollectorPhone(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Jina la Mteja (Customer&apos;s Name)
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Simu ya Mteja (Customer&apos;s Phone)
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-stone-700 mb-1">
                      Kituo cha Kuchukulia (Pickup Location)
                    </label>
                    <input
                      type="text"
                      required
                      value={pickupLocationChoice}
                      onChange={(e) => setPickupLocationChoice(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between pt-4 border-t border-stone-200">
            <button
              type="button"
              onClick={() => setStep('info')}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{tr('Rudi Nyuma', 'Back')}</span>
            </button>

            <button
              type="submit"
              style={{ backgroundColor: primaryColor }}
              className="inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
            >
              <span>{tr('Endelea: Muhtasari wa Oda', 'Continue: Order Summary')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </form>
      ) : null}

      {/* STEP 3: ORDER SUMMARY */}
      {step === 'summary' ? (
        <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-8 space-y-6">
          <div>
            <h2 className="text-xl font-semibold text-stone-900 font-display">
              {tr('Muhtasari wa Oda (Order Summary)', 'Order Summary')}
            </h2>
            <p className="text-sm text-stone-600 mt-1">
              {tr(
                'Kagua taarifa zako kwa umakini kabla ya kutengeneza oda rasmi.',
                'Review your details carefully before confirming your order.'
              )}
            </p>
          </div>

          <div className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-[#FAF8F5] px-4 sm:px-5">
            <div className="py-3.5 flex justify-between text-sm">
              <span className="text-stone-600">{tr('Namba ya Oda', 'Order Number')}</span>
              <span className="font-mono-num text-stone-700">
                {tr('Itazalishwa kiotomatiki', 'Auto-generated')}
              </span>
            </div>
            <div className="py-3.5 flex justify-between gap-4 text-sm">
              <span className="text-stone-600">{tr('Mteja & Mawasiliano', 'Customer & Contact')}</span>
              <span className="font-semibold text-stone-900 text-right">
                {fullName} · {tr('Simu', 'Phone')}: <span className="font-mono-num">{phone}</span> · WhatsApp:{' '}
                <span className="font-mono-num">{whatsappSameAsPhone ? phone : whatsappPhone}</span>
              </span>
            </div>
            <div className="py-3.5 flex justify-between text-sm">
              <span className="text-stone-600">{tr('Kifurushi Kilichochaguliwa', 'Selected Package')}</span>
              <span className="font-semibold text-stone-900">{selectedPackage.name}</span>
            </div>
            <div className="py-3.5 flex justify-between text-sm">
              <span className="text-stone-600">{tr('Bei ya Kifurushi', 'Package Price')}</span>
              <span className="font-semibold font-mono-num text-stone-900">
                {formatTzs(selectedPackage.price_tzs)}
              </span>
            </div>
            <div className="py-3.5 flex justify-between gap-4 text-sm">
              <span className="text-stone-600 shrink-0">{tr('Mahali (Destination)', 'Destination')}</span>
              <span className="font-medium text-stone-900 text-right">{destinationText}</span>
            </div>
            <div className="py-3.5 flex justify-between text-sm">
              <span className="text-stone-600">{tr('Njia ya Kupokea', 'Fulfillment Method')}</span>
              <span className="font-medium text-stone-900">
                {fulfillmentMethod === 'delivery'
                  ? tr('Usafirishaji (Delivery)', 'Delivery')
                  : tr('Kuchukua Mwenyewe (Pickup)', 'Self Pickup')}
              </span>
            </div>
            {fulfillmentMethod === 'delivery' ? (
              <div className="py-3.5 flex justify-between gap-4 text-sm">
                <span className="text-stone-600">{tr('Kampuni ya Usafiri / Basi', 'Transport / Bus Company')}</span>
                <span className="font-medium text-stone-900 text-right">
                  {useCustomTransport
                    ? customTransportName
                    : selectedProvider
                    ? selectedProvider.name
                    : tr('Itathibitishwa na Muuzaji', 'To be confirmed by seller')}
                </span>
              </div>
            ) : (
              <div className="py-3.5 flex justify-between text-sm">
                <span className="text-stone-600">{tr('Mchukuaji (Collector)', 'Collector')}</span>
                <span className="font-medium text-stone-900">
                  {pickupCollectorType === 'other'
                    ? `${collectorName} (${collectorPhone})`
                    : `${fullName} (${tr('Mwenyewe', 'Self')})`}
                </span>
              </div>
            )}
            <div className="py-3.5 flex justify-between text-sm">
              <span className="text-stone-600">{tr('Gharama ya Usafiri', 'Delivery Fee')}</span>
              <span className="font-mono-num font-medium text-stone-900">
                {estimatedDeliveryFee === null
                  ? tr('Inasubiri uthibitisho wa muuzaji', 'Pending confirmation')
                  : formatTzs(estimatedDeliveryFee)}
              </span>
            </div>
            <div className="py-4 flex justify-between items-center text-base font-semibold">
              <span className="text-stone-900">{tr('JUMLA YA KULIPA', 'TOTAL PAYABLE')}</span>
              <div className="text-right">
                <span className="text-lg font-mono-num" style={{ color: primaryColor }}>
                  {formatTzs(estimatedTotal)}
                </span>
                {estimatedDeliveryFee === null ? (
                  <p className="text-xs font-normal text-amber-800">
                    {tr(
                      '+ gharama ya usafiri itakayothibitishwa na muuzaji',
                      '+ delivery fee to be confirmed by seller'
                    )}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-stone-200 p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedSummary}
              onChange={(e) => setConfirmedSummary(e.target.checked)}
              className="mt-1"
            />
            <span className="text-sm text-stone-700">
              {tr(
                'Nimekagua muhtasari wa oda yangu na kuthibitisha kuwa taarifa zote ni sahihi.',
                'I have reviewed my order summary and confirm all details are accurate.'
              )}
            </span>
          </label>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-stone-200">
            <button
              type="button"
              onClick={() => setStep('transport')}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{tr('Rudi Nyuma', 'Back')}</span>
            </button>

            <button
              type="button"
              disabled={creatingOrder || !confirmedSummary}
              onClick={handleCreateOrder}
              style={{ backgroundColor: primaryColor }}
              className="inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <span>
                {creatingOrder
                  ? tr('Inatengeneza Oda...', 'Creating Order...')
                  : tr('Thibitisha Oda & Endelea Kulipa', 'Confirm Order & Proceed to Pay')}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* STEP 4: PAYMENT INSTRUCTIONS */}
      {step === 'payment' && createdOrder ? (
        <div className="rounded-xl border border-stone-200 bg-white p-5 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-stone-200">
            <div>
              <p className="text-xs text-stone-500">{tr('Oda Yako Imeundwa', 'Your Order Is Created')}</p>
              <h2 className="text-2xl font-semibold text-stone-900 font-display">
                {tr('Namba ya Oda:', 'Order Number:')}{' '}
                <span className="font-mono-num">{createdOrder.order_number}</span>
              </h2>
              <p className="text-xs text-stone-600 mt-1">
                {tr('Usafiri:', 'Transport:')}{' '}
                <span className="font-semibold">{createdOrder.transport_company_name || 'Pickup'}</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-stone-500">{tr('Kiasi cha Kulipa', 'Amount to Pay')}</p>
              <p className="text-2xl font-semibold font-mono-num" style={{ color: primaryColor }}>
                {formatTzs(createdOrder.total_payable_tzs)}
              </p>
            </div>
          </div>

          {customerOrderNotification ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <MessageSquare className="h-4 w-4 text-emerald-800 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-emerald-950 space-y-1 flex-1">
                  <p className="font-semibold">
                    {customerOrderNotification.whatsappDelivered
                      ? `Taarifa za mzigo wako zimetumwa moja kwa moja kwenda WhatsApp (+${customerOrderNotification.whatsappPhone}).`
                      : `Muhtasari wa taarifa za mzigo wako umeandaliwa kwa namba ya WhatsApp (+${customerOrderNotification.whatsappPhone}).`}
                  </p>
                  <p className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs text-stone-700 whitespace-pre-wrap">
                    {customerOrderNotification.messageBody}
                  </p>
                  {!customerOrderNotification.whatsappDelivered && customerOrderNotification.whatsappUrl ? (
                    <a
                      href={customerOrderNotification.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 mt-1"
                    >
                      <span>Fungua / Hifadhi Taarifa za Mzigo Kwenye WhatsApp Yako</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

          <div className="space-y-3">
            <p className="text-sm font-semibold text-stone-900">
              Chagua Njia ya Malipo (Payment Method):
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
              {paymentMethods.map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setSelectedPaymentMethodId(pm.id)}
                  className={`rounded-lg border px-3 py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    selectedPaymentMethod?.id === pm.id
                      ? 'text-white border-transparent'
                      : 'bg-white text-stone-800 border-stone-300 hover:bg-stone-50'
                  }`}
                  style={
                    selectedPaymentMethod?.id === pm.id
                      ? { backgroundColor: primaryColor }
                      : undefined
                  }
                >
                  {pm.provider_name}
                </button>
              ))}
            </div>
          </div>

          {selectedPaymentMethod ? (
            <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-6 space-y-4">
              <div className="flex items-center gap-2 text-base font-semibold text-stone-900">
                <Building2 className="h-5 w-5 text-emerald-800" />
                <span>Maelekezo ya Malipo — {selectedPaymentMethod.provider_name}</span>
              </div>

              {!selectedPaymentMethod.account_number ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 flex items-start gap-2.5">
                  <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Namba ya malipo kwa njia hii haipatikani kwa sasa.</p>
                    <p className="text-xs mt-1">
                      Tafadhali chagua njia nyingine ya malipo au wasiliana nasi kwa msaada wa haraka.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="rounded-lg border border-stone-200 bg-white p-4">
                    <p className="text-xs text-stone-500">Namba ya Malipo / Akaunti</p>
                    <p className="text-lg font-semibold font-mono-num text-stone-900 mt-0.5">
                      {selectedPaymentMethod.account_number}
                    </p>
                  </div>
                  <div className="rounded-lg border border-stone-200 bg-white p-4">
                    <p className="text-xs text-stone-500">Jina la Mpaji / Akaunti (Recipient Name)</p>
                    <p className="text-base font-semibold text-stone-900 mt-0.5">
                      {selectedPaymentMethod.account_holder_name || website.business_name}
                    </p>
                  </div>
                  {selectedPaymentMethod.bank_name ? (
                    <div className="rounded-lg border border-stone-200 bg-white p-4 sm:col-span-2">
                      <p className="text-xs text-stone-500">Jina la Benki & Tawi</p>
                      <p className="text-sm font-semibold text-stone-900 mt-0.5">
                        {selectedPaymentMethod.bank_name}
                        {selectedPaymentMethod.bank_branch ? ` — ${selectedPaymentMethod.bank_branch}` : ''}
                      </p>
                    </div>
                  ) : null}
                </div>
              )}

              <div className="text-sm text-stone-700 leading-relaxed">
                <p className="font-semibold text-stone-900 mb-1">Hatua za Kulipa:</p>
                <p className="whitespace-pre-line">{selectedPaymentMethod.instructions}</p>
                <p className="mt-2 text-xs text-stone-500">
                  Tumia Namba ya Oda <span className="font-mono-num font-semibold">{createdOrder.order_number}</span> kama kumbukumbu (reference) inapohitajika.
                </p>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <p className="text-xs text-stone-500 max-w-md">
              Baada ya kukamilisha malipo, bonyeza kitufe cha &quot;NA NIMEKWISHA LIPA&quot; ili kupakia picha ya muamala (screenshot) kwa uhakiki.
            </p>
            <button
              type="button"
              onClick={handleProceedToUpload}
              style={{ backgroundColor: primaryColor }}
              className="inline-flex items-center gap-2 rounded-lg px-7 py-4 text-sm font-semibold tracking-wide text-white shadow-sm hover:opacity-90 cursor-pointer"
            >
              <span>NA NIMEKWISHA LIPA</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* STEP 5: PAYMENT SCREENSHOT UPLOAD */}
      {step === 'upload' && createdOrder ? (
        <form
          onSubmit={handleSubmitEvidence}
          className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200">
            <div>
              <h2 className="text-xl font-semibold text-stone-900 font-display">
                Pakia Ushahidi wa Malipo
              </h2>
              <p className="text-sm text-stone-600 mt-0.5">
                Oda: <span className="font-mono-num font-semibold">{createdOrder.order_number}</span> · Kiasi:{' '}
                <span className="font-mono-num font-semibold">{formatTzs(createdOrder.total_payable_tzs)}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep('payment')}
              className="text-xs font-medium text-stone-600 hover:text-stone-900 underline underline-offset-4 cursor-pointer"
            >
              Angalia Tena Namba za Malipo
            </button>
          </div>

          {uploadError ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
              {uploadError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Jina Kamili la Mlipaji (Payer&apos;s Full Name) *
              </label>
              <input
                type="text"
                required
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Namba ya Simu Iliyotumika Kulipa *
              </label>
              <input
                type="tel"
                required
                value={payerPhone}
                onChange={(e) => setPayerPhone(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-stone-700 mb-1.5">
                Namba ya Kumbukumbu ya Muamala (Transaction Reference{' '}
                {selectedPaymentMethod?.reference_required ? '*' : '— Hiari'})
              </label>
              <input
                type="text"
                required={Boolean(selectedPaymentMethod?.reference_required)}
                value={transactionReference}
                onChange={(e) => setTransactionReference(e.target.value)}
                placeholder="Mfano: 8KJ92LMN12"
                className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-2">
              Picha ya Ushahidi wa Malipo (Payment Screenshot) *
            </label>

            {previewUrl ? (
              <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 space-y-3">
                <img
                  src={previewUrl}
                  alt="Ushahidi wa malipo"
                  className="max-h-72 rounded-lg border border-stone-200 object-contain mx-auto bg-white"
                />
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <ImageFileButton
                    onFileSelect={(file) => handleFileSelect(file)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Badilisha Picha</span>
                  </ImageFileButton>
                  <button
                    type="button"
                    onClick={() => handleFileSelect(null)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Ondoa Picha</span>
                  </button>
                </div>
              </div>
            ) : (
              <ImageFileButton
                onFileSelect={(file) => handleFileSelect(file)}
                className="w-full flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-[#FAF8F5] p-8 cursor-pointer hover:bg-stone-100/70 transition-colors"
              >
                <Upload className="h-7 w-7 text-stone-500 mb-2" />
                <span className="text-sm font-medium text-stone-800">
                  Bofya hapa kuchagua screenshot ya muamala
                </span>
                <span className="text-xs text-stone-500 mt-1">
                  Picha yoyote ya muamala (JPG, PNG, WEBP, GIF — hadi 20MB)
                </span>
              </ImageFileButton>
            )}
          </div>

          {uploading ? (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-stone-600">
                <span>Inapakia ushahidi kwa usalama...</span>
                <span className="font-mono-num">{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-stone-200 overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{ width: `${uploadProgress}%`, backgroundColor: primaryColor }}
                />
              </div>
            </div>
          ) : null}

          <div className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-3 text-xs text-stone-600">
            Kumbuka: Picha ya muamala ni ushahidi wa awali. Oda yako itawekwa katika hali ya{' '}
            <span className="font-semibold text-stone-900">AWAITING VERIFICATION</span> hadi msimamizi athibitishe malipo.
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {normalizeWhatsAppDigits(website.whatsapp_chat_phone || website.contact_phone) ? (
              <a
                href={`https://wa.me/${normalizeWhatsAppDigits(
                  website.whatsapp_chat_phone || website.contact_phone
                )}?text=${encodeURIComponent(
                  `Habari, naomba msaada kuhusu malipo ya oda ${createdOrder.order_number}.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Chat na Msimamizi WhatsApp</span>
              </a>
            ) : (
              <span />
            )}

            <button
              type="submit"
              disabled={uploading || !evidenceFile}
              style={{ backgroundColor: primaryColor }}
              className="inline-flex items-center gap-2 rounded-lg px-7 py-3.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <span>{uploading ? 'Inatuma...' : 'Wasilisha Ushahidi wa Malipo'}</span>
              <CheckCircle2 className="h-4 w-4" />
            </button>
          </div>
        </form>
      ) : null}

      {/* STEP 6: ORDER CONFIRMATION */}
      {step === 'confirmed' && createdOrder ? (
        <div className="rounded-xl border border-stone-200 bg-white p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="rounded-full bg-emerald-100 p-3 text-emerald-800 shrink-0">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                Ushahidi Umepokelewa
              </p>
              <h2 className="text-2xl font-semibold text-stone-900 font-display mt-1">
                Oda Yako Ipo Kwenye Uhakiki wa Malipo
              </h2>
              <p className="text-sm text-stone-600 mt-1">
                Hali ya sasa: <span className="font-semibold text-sky-900">AWAITING VERIFICATION</span>. Msimamizi atakagua muamala wako na kukujulisha mara tu ukithibitishwa.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-stone-200 bg-[#FAF8F5] p-5 text-sm">
            <div>
              <p className="text-xs text-stone-500">Namba ya Oda (Order Number)</p>
              <p className="text-base font-semibold font-mono-num text-stone-900 mt-0.5">
                {createdOrder.order_number}
              </p>
            </div>
            <div>
              <p className="text-xs text-stone-500">Namba ya Siri ya Ufuatiliaji (Tracking Token)</p>
              <p className="text-base font-semibold font-mono-num text-stone-900 mt-0.5 break-all">
                {createdOrder.tracking_token}
              </p>
            </div>
          </div>

          {/* Customer WhatsApp parcel summary */}
          {customerOrderNotification ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-5 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900">
                Taarifa za Mzigo Kwenye WhatsApp Yako (+{customerOrderNotification.whatsappPhone})
              </p>
              <p className="text-xs sm:text-sm text-emerald-950">
                {customerOrderNotification.whatsappDelivered
                  ? 'Ujumbe wenye taarifa za mzigo na usafiri wako umetumwa moja kwa moja kwenye namba yako ya WhatsApp.'
                  : customerOrderNotification.detail}
              </p>
              <p className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs text-stone-700 whitespace-pre-wrap">
                {customerOrderNotification.messageBody}
              </p>
              {!customerOrderNotification.whatsappDelivered && customerOrderNotification.whatsappUrl ? (
                <a
                  href={customerOrderNotification.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  <span>Fungua Taarifa za Mzigo Kwenye WhatsApp</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : null}
            </div>
          ) : null}

          {/* Direct WhatsApp Forwarding (Screenshot + Transaction Reference) */}
          {whatsappResult ? (
            <div className="rounded-xl border border-emerald-200 bg-stone-50 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-700">
                  Picha ya Muamala &amp; Namba ya Muamala Kwenda WhatsApp ya Msimamizi
                </p>
                {whatsappResult.adminPhone ? (
                  <span className="text-xs font-mono-num text-stone-500">
                    +{whatsappResult.adminPhone}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col sm:flex-row gap-4 items-start rounded-lg border border-stone-200 bg-white p-3.5">
                {previewUrl || whatsappResult.evidenceImageUrl ? (
                  <img
                    src={previewUrl || whatsappResult.evidenceImageUrl}
                    alt="Picha ya Muamala"
                    className="h-24 w-24 rounded-lg object-cover border border-stone-200 shrink-0"
                  />
                ) : null}
                <div className="text-xs sm:text-sm space-y-1">
                  <p className="text-stone-700">
                    Mlipaji: <span className="font-semibold text-stone-900">{payerName}</span> ({payerPhone})
                  </p>
                  <p className="text-stone-700">
                    Namba ya Muamala:{' '}
                    <span className="font-mono-num font-semibold text-stone-900">
                      {transactionReference || 'Haijawekwa'}
                    </span>
                  </p>
                  {whatsappResult.evidenceImageUrl ? (
                    <a
                      href={whatsappResult.evidenceImageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline pt-0.5"
                    >
                      <span>Fungua Picha ya Muamala</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
              </div>

              {whatsappResult.mode === 'whatsapp_cloud_api' && whatsappResult.delivered ? (
                <p className="text-sm text-emerald-800 font-medium">
                  {whatsappResult.detail}
                </p>
              ) : (
                <p className="text-sm text-stone-700">{whatsappResult.detail}</p>
              )}

              <div className="flex flex-wrap items-center gap-3">
                {whatsappResult.clickToChatUrl ? (
                  <a
                    href={whatsappResult.clickToChatUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#15803D] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#166534]"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Tuma Picha &amp; Namba ya Muamala WhatsApp ya Msimamizi</span>
                    <ExternalLink className="h-4 w-4" />
                  </a>
                ) : null}

                {evidenceFile &&
                typeof navigator !== 'undefined' &&
                'canShare' in navigator &&
                navigator.canShare({ files: [evidenceFile] }) ? (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.share({
                          files: [evidenceFile],
                          title: `Ushahidi wa Malipo — ${createdOrder.order_number}`,
                          text: `Oda: ${createdOrder.order_number}\nNamba ya Muamala: ${
                            transactionReference || 'N/A'
                          }\nMlipaji: ${payerName} (${payerPhone})`,
                        });
                      } catch {
                        // User cancelled share sheet
                      }
                    }}
                    className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-stone-800 hover:bg-stone-100 cursor-pointer"
                  >
                    <Share2 className="h-4 w-4" />
                    <span>Tuma Faili la Picha Moja kwa Moja</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                onOpenTracker(createdOrder.order_number, createdOrder.tracking_token)
              }
              style={{ backgroundColor: primaryColor }}
              className="inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
            >
              <span>Fuatilia Oda Sasa</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/track?order=${createdOrder.order_number}&token=${createdOrder.tracking_token}`;
                await navigator.clipboard.writeText(url).catch(() => {});
                setCopiedTracking(true);
                setTimeout(() => setCopiedTracking(false), 2000);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-5 py-3 text-sm font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
            >
              {copiedTracking ? <Check className="h-4 w-4 text-emerald-700" /> : <Copy className="h-4 w-4" />}
              <span>{copiedTracking ? 'Kiungo Kimenakiliwa' : 'Nakili Kiungo cha Ufuatiliaji'}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
