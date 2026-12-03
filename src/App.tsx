import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { MailIcon as Mail, MapPinIcon as MapPin, PhoneIcon as Phone } from './components/StoreIcons';
import type {
  CustomerUser,
  DeliverySettings,
  InitialAdminDashboardData,
  PackageItem,
  PaymentMethod,
  ProductInfo,
  TestimonialItem,
  WebsiteSettings,
} from './types';
import { extractUtmParams, initConsentTracking, trackStoreEvent, type UtmParams } from './lib/analytics';
import { apiUrl, appPath, stripBasePath } from './lib/api';
import { getInitialBootstrap, getStaticFallbackBootstrap } from './lib/bootstrap';
import { useLanguage } from './lib/i18n';
import { Header } from './components/Header';
import { StorefrontView } from './components/StorefrontView';
import type { AdminProfile } from './components/admin/AdminAuthGate';
import { OfflineIndicator } from './components/OfflineIndicator';
import { normalizeWhatsAppDigits, WhatsAppChatButton } from './components/WhatsAppChatButton';

function lazyWithRetry<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await loader();
    } catch (firstErr) {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      try {
        return await loader();
      } catch {
        throw firstErr;
      }
    }
  });
}

class AdminErrorBoundary extends Component<
  { children: ReactNode; onBackStorefront: () => void },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown) {
    const msg = error instanceof Error ? error.message : 'Hitilafu ya kufungua ukurasa.';
    return { hasError: true, message: msg };
  }

  componentDidCatch(error: unknown) {
    console.error('Admin route render/load error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-md px-4 py-12">
          <div className="rounded-xl border border-red-200 bg-white p-6 shadow-sm space-y-4 text-center">
            <h2 className="text-lg font-semibold text-stone-900">
              Imeshindwa kufungua Dashboard ya Msimamizi
            </h2>
            <p className="text-xs sm:text-sm text-stone-600">
              Huenda kulikuwa na tatizo la mtandao au faili za muda za kivinjari zimepitwa na wakati. Bonyeza kuboresha ukurasa upya.
            </p>
            {this.state.message ? (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-[11px] text-red-800 break-words">
                {this.state.message}
              </p>
            ) : null}
            <div className="flex flex-col sm:flex-row gap-2 justify-center pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-[#14532D] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
              >
                Fungua Upya (Refresh)
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, message: '' });
                  this.props.onBackStorefront();
                }}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-xs sm:text-sm font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Rudi Dukani
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const AdminAuthGate = lazyWithRetry(() =>
  import('./components/admin/AdminAuthGate').then((m) => ({ default: m.AdminAuthGate }))
);
const AdminDashboard = lazyWithRetry(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const CheckoutFlow = lazyWithRetry(() =>
  import('./components/CheckoutFlow').then((m) => ({ default: m.CheckoutFlow }))
);
const OrderTracker = lazyWithRetry(() =>
  import('./components/OrderTracker').then((m) => ({ default: m.OrderTracker }))
);
const CustomerAuthModal = lazyWithRetry(() =>
  import('./components/CustomerAuthModal').then((m) => ({ default: m.CustomerAuthModal }))
);

if (typeof window !== 'undefined' && stripBasePath(window.location.pathname).startsWith('/admin')) {
  import('./components/admin/AdminAuthGate').catch(() => {});
}

export default function App() {
  const { tr, translateDynamic } = useLanguage();
  const initialData = getInitialBootstrap();
  const needsLiveHydration = !initialData?.website || !initialData?.delivery;
  const fallbackData = needsLiveHydration ? getStaticFallbackBootstrap() : null;
  const [route, setRoute] = useState<string>(
    () => stripBasePath(window.location.pathname) + window.location.search
  );
  const [website, setWebsite] = useState<WebsiteSettings>(
    () => (initialData?.website || fallbackData?.website)!
  );
  const [delivery, setDelivery] = useState<DeliverySettings>(
    () => (initialData?.delivery || fallbackData?.delivery)!
  );
  const [product, setProduct] = useState<ProductInfo | null>(
    () => initialData?.product || fallbackData?.product || null
  );
  const [products, setProducts] = useState<ProductInfo[]>(
    () =>
      initialData?.products ||
      (initialData?.product ? [initialData.product] : fallbackData?.products || [])
  );
  const [packages, setPackages] = useState<PackageItem[]>(
    () => initialData?.packages || fallbackData?.packages || []
  );
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(
    () => initialData?.paymentMethods || []
  );
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>(
    () => initialData?.testimonials || []
  );
  const [selectedPackage, setSelectedPackage] = useState<PackageItem | null>(null);

  // Admin & Customer sessions kept strictly in React memory (never localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState('');
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [initialAdminDashboard, setInitialAdminDashboard] =
    useState<InitialAdminDashboardData | null>(null);
  const [customerToken, setCustomerToken] = useState('');
  const [customerUser, setCustomerUser] = useState<CustomerUser | null>(null);

  const [utmParams, setUtmParams] = useState<UtmParams>(() => extractUtmParams());
  const [analyticsConsent, setAnalyticsConsent] = useState<'pending' | 'granted' | 'denied'>('pending');
  const recordedCampaignRef = useRef<string>('');

  const fetchBootstrap = useCallback(async () => {
    try {
      const res = await fetch(apiUrl('/api/public/bootstrap'));
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        const data = await res.json();
        setWebsite(data.website);
        setDelivery(data.delivery);
        setProduct(data.product);
        setProducts(data.products || (data.product ? [data.product] : []));
        setPackages(data.packages || []);
        setPaymentMethods(data.paymentMethods || []);
        setTestimonials(data.testimonials || []);
        return;
      }
    } catch {
      // Backend unreachable (e.g. static GitHub Pages / preview without API server)
    }

    setWebsite((prev) => prev || getStaticFallbackBootstrap().website!);
    setDelivery((prev) => prev || getStaticFallbackBootstrap().delivery!);
    setProduct((prev) => prev || getStaticFallbackBootstrap().product);
    setProducts((prev) => (prev.length > 0 ? prev : getStaticFallbackBootstrap().products));
    setPackages((prev) => (prev.length > 0 ? prev : getStaticFallbackBootstrap().packages));
  }, []);

  useEffect(() => {
    if (needsLiveHydration) {
      fetchBootstrap();
    }
  }, [fetchBootstrap, needsLiveHydration]);

  const prefetchAdmin = useCallback(() => {
    import('./components/admin/AdminAuthGate').catch(() => {});
  }, []);

  // Preload AdminAuthGate only when navigating to /admin (not on customer storefront visits)
  useEffect(() => {
    if (route.startsWith('/admin')) {
      prefetchAdmin();
    }
  }, [route, prefetchAdmin]);

  // Listen to browser back/forward navigation
  useEffect(() => {
    const onPop = () => {
      setRoute(stripBasePath(window.location.pathname) + window.location.search);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Resolve /soko/:code or ?ref=:code direct ad links into marketplace landing + UTM attribution
  useEffect(() => {
    const parsed = new URL(route, window.location.origin);
    const sokoMatch = parsed.pathname.match(/^\/soko\/([a-z0-9-]+)\/?$/i);
    const refCode = sokoMatch ? sokoMatch[1] : parsed.searchParams.get('ref') || '';

    if (refCode && recordedCampaignRef.current !== refCode) {
      recordedCampaignRef.current = refCode;
      fetch(apiUrl('/api/public/campaign-hit'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: refCode }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          setUtmParams((prev) => ({
            ...prev,
            utmSource: prev.utmSource || data.utmSource || refCode,
            utmMedium: prev.utmMedium || data.utmMedium || 'ad_link',
            utmCampaign: prev.utmCampaign || data.utmCampaign || '',
          }));
          const dest = data.targetPath || '/';
          if (sokoMatch) {
            window.history.replaceState({}, '', appPath(dest));
            setRoute(dest);
          }
        })
        .catch(() => {});
    } else if (parsed.pathname === '/soko' || parsed.pathname === '/soko/') {
      window.history.replaceState({}, '', appPath('/'));
      setRoute('/');
    }
  }, [route]);

  // Apply dynamic branding colors from Admin settings
  useEffect(() => {
    if (!website) return;
    document.documentElement.style.setProperty('--brand-primary', website.primary_color || '#14532D');
    document.documentElement.style.setProperty('--brand-accent', website.accent_color || '#B45309');
    document.documentElement.style.setProperty('--brand-surface', website.surface_color || '#FAF8F5');
    document.title = `${website.business_name} — ${translateDynamic(website.tagline)}`;
  }, [website, translateDynamic]);

  // Initialize consent-gated Meta Pixel / GA4 only if configured AND granted
  useEffect(() => {
    if (analyticsConsent === 'granted' && website) {
      initConsentTracking(true, website.meta_pixel_id, website.ga_measurement_id);
    }
  }, [analyticsConsent, website]);

  const navigate = (pathWithQuery: string) => {
    const [pathPart, hashPart] = pathWithQuery.split('#');
    const targetUrl = pathPart || '/';
    window.history.pushState({}, '', appPath(pathWithQuery));
    setRoute(targetUrl);
    if (hashPart) {
      setTimeout(() => {
        const el = document.getElementById(hashPart);
        if (el) el.scrollIntoView({ behavior: 'smooth' });
      }, 90);
    } else {
      window.scrollTo(0, 0);
    }
  };

  const handleSelectPackage = (pkg: PackageItem) => {
    setSelectedPackage(pkg);
    trackStoreEvent(analyticsConsent === 'granted', 'AddToCart', {
      content_name: pkg.name,
      value: pkg.price_tzs,
      currency: 'TZS',
    });
    navigate('/checkout');
  };

  const handleHeaderCta = () => {
    if (route.startsWith('/checkout') && selectedPackage) return;
    if (route.startsWith('/package/')) {
      const slugMatch = route.match(/^\/package\/([a-z0-9-]+)\/?/i);
      const matched = slugMatch ? packages.find((p) => p.slug === slugMatch[1].toLowerCase()) : null;
      if (matched) {
        handleSelectPackage(matched);
        return;
      }
    }
    if (route !== '/') {
      navigate('/#packages');
      return;
    }
    const el = document.getElementById('packages');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  };

  const handleCustomerLogout = async () => {
    if (customerToken) {
      await fetch(apiUrl('/api/auth/customer/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
      }).catch(() => {});
    }
    setCustomerToken('');
    setCustomerUser(null);
  };

  const parsedUrl = new URL(route, window.location.origin);
  const pathname = parsedUrl.pathname;
  const searchParams = parsedUrl.searchParams;

  const pkgSlugMatch = pathname.match(/^\/package\/([a-z0-9-]+)\/?$/i);
  const highlightedSlug = pkgSlugMatch ? pkgSlugMatch[1].toLowerCase() : null;

  const isCheckout = pathname.startsWith('/checkout') && selectedPackage !== null;
  const isTrack = pathname.startsWith('/track');
  const isAdmin = pathname.startsWith('/admin');
  const isPrivatePortal = pathname.startsWith('/jisajili') || pathname.startsWith('/account');

  const showConsentBanner =
    analyticsConsent === 'pending' &&
    Boolean(website.meta_pixel_id || website.ga_measurement_id);

  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: website.surface_color || '#FAF8F5' }}
    >
      <OfflineIndicator />
      <Header
        website={website}
        activeRoute={pathname}
        onNavigate={navigate}
        onCtaClick={handleHeaderCta}
        onPrefetchAdmin={prefetchAdmin}
      />

      <div className="flex-1">
        {isAdmin ? (
          <AdminErrorBoundary onBackStorefront={() => navigate('/')}>
            {!adminToken || !adminProfile ? (
              <Suspense
                fallback={
                  <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-stone-500">
                    Inafungua sehemu ya Msimamizi...
                  </div>
                }
              >
                <AdminAuthGate
                  onAuthenticated={(token, profile, initialDashboard) => {
                    setInitialAdminDashboard(initialDashboard || null);
                    setAdminToken(token);
                    setAdminProfile(profile);
                  }}
                  onBackStorefront={() => navigate('/')}
                />
              </Suspense>
            ) : (
              <Suspense
                fallback={
                  <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-stone-500">
                    Inafungua Dashboard...
                  </div>
                }
              >
                <AdminDashboard
                  initialOrderParam={searchParams.get('order') || undefined}
                  externalToken={adminToken}
                  externalAdmin={adminProfile}
                  initialDashboard={initialAdminDashboard}
                  onExternalLogout={() => {
                    setAdminToken('');
                    setAdminProfile(null);
                    setInitialAdminDashboard(null);
                  }}
                  onGlobalRefresh={fetchBootstrap}
                  onBackStorefront={() => navigate('/')}
                />
              </Suspense>
            )}
          </AdminErrorBoundary>
        ) : isTrack ? (
          <Suspense
            fallback={
              <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-stone-500">
                {tr('Inafungua ukurasa wa kufuatilia oda...', 'Opening order tracker...')}
              </div>
            }
          >
            <OrderTracker
              website={website}
              paymentMethods={paymentMethods}
              initialOrderNumber={searchParams.get('order') || ''}
              initialToken={searchParams.get('token') || ''}
              onBackHome={() => navigate('/')}
            />
          </Suspense>
        ) : isCheckout && selectedPackage ? (
          <Suspense
            fallback={
              <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-stone-500">
                {tr('Inafungua fomu ya kuagiza...', 'Opening checkout form...')}
              </div>
            }
          >
            <CheckoutFlow
              website={website}
              delivery={delivery}
              selectedPackage={selectedPackage}
              paymentMethods={paymentMethods}
              utmParams={utmParams}
              analyticsConsented={analyticsConsent === 'granted'}
              customerUser={customerUser}
              onChangePackage={() => navigate('/#packages')}
              onOpenTracker={(ord, tok) =>
                navigate(`/track?order=${encodeURIComponent(ord)}&token=${encodeURIComponent(tok)}`)
              }
            />
          </Suspense>
        ) : (
          <StorefrontView
            website={website}
            product={product}
            products={products}
            packages={packages}
            testimonials={testimonials}
            highlightedSlug={highlightedSlug}
            onSelectPackage={handleSelectPackage}
            onNavigate={navigate}
          />
        )}
      </div>

      {/* Private Registration / Ad-Link Portal (accessible only via direct URL /jisajili or /account) */}
      {isPrivatePortal ? (
        <Suspense fallback={null}>
          <CustomerAuthModal
            open={isPrivatePortal}
            website={website}
            packages={packages}
            customerToken={customerToken}
            customerUser={customerUser}
            onClose={() => navigate('/')}
            onAuthenticated={(token, user) => {
              setCustomerToken(token);
              setCustomerUser(user);
            }}
            onLogout={handleCustomerLogout}
          />
        </Suspense>
      ) : null}

      {/* Clean Footer: Mawasiliano, Email & Location (sehemu msimamizi anapatikana) */}
      {!isAdmin ? (
        <footer className="border-t border-stone-200 bg-white mt-auto">
          <div className="mx-auto max-w-6xl px-3.5 py-7 sm:px-6 lg:px-8 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-xs sm:text-sm text-stone-700">
              {/* Mawasiliano */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5 text-emerald-800 shrink-0" />
                  <span>{tr('Mawasiliano', 'Contact')}</span>
                </p>
                {website.contact_phone ? (
                  <p className="font-mono-num font-semibold text-stone-900 break-words">
                    {website.contact_phone}
                  </p>
                ) : null}
                {normalizeWhatsAppDigits(website.whatsapp_chat_phone || website.contact_phone) ? (
                  <a
                    href={`https://wa.me/${normalizeWhatsAppDigits(
                      website.whatsapp_chat_phone || website.contact_phone
                    )}?text=${encodeURIComponent(
                      tr(
                        `Habari ${website.business_name}, nahitaji msaada kuhusu bidhaa.`,
                        `Hello ${website.business_name}, I need assistance regarding your products.`
                      )
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-xs font-semibold text-emerald-800 hover:underline"
                  >
                    {tr('WhatsApp: Wasiliana na Msimamizi', 'WhatsApp: Contact Admin')}
                  </a>
                ) : null}
              </div>

              {/* Email */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-emerald-800 shrink-0" />
                  <span>Email</span>
                </p>
                {website.contact_email ? (
                  <a
                    href={`mailto:${website.contact_email}`}
                    className="block font-medium text-stone-900 hover:underline break-all"
                  >
                    {website.contact_email}
                  </a>
                ) : (
                  <p className="text-stone-500">-</p>
                )}
              </div>

              {/* Location — sehemu msimamizi anapatikana */}
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-emerald-800 shrink-0" />
                  <span>Location</span>
                </p>
                <p className="font-medium text-stone-900">
                  {website.business_location?.trim() || 'Dar es Salaam, Tanzania'}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-stone-100 text-xs text-stone-500">
              <span>© {new Date().getFullYear()} {website.business_name}</span>
            </div>
          </div>
        </footer>
      ) : null}

      {!isAdmin ? (
        <WhatsAppChatButton
          whatsappPhone={website.whatsapp_chat_phone || website.contact_phone}
          businessName={website.business_name}
        />
      ) : null}

      {/* Slim Consent Bar (Only shown when Pixel/GA configured) */}
      {showConsentBanner ? (
        <div className="fixed bottom-0 inset-x-0 z-50 border-t border-stone-200 bg-white/95 backdrop-blur-sm px-4 py-2.5">
          <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3 text-xs text-stone-700">
            <span>
              {tr(
                'Tunatumia vidakuzi vya kipimo kuboresha huduma iwapo utaridhia.',
                'We use analytics cookies to improve our service if you consent.'
              )}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setAnalyticsConsent('denied')}
                className="rounded-md border border-stone-300 px-3 py-1.5 font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                {tr('Kataa', 'Decline')}
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsConsent('granted')}
                className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                {tr('Kubali', 'Accept')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

