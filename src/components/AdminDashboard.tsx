import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BarChart3,
  Bell,
  BellRing,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  Link2,
  LogOut,
  MapPin,
  Package,
  Palette,
  Plus,
  Settings,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminNotificationItem,
  CustomerNotificationResult,
  InitialAdminDashboardData,
  OrderRecord,
  PackageItem,
  ProductInfo,
} from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { CurrencyInput } from './CurrencyInput';
import { ImageFileButton } from './ImageFileButton';
import { apiUrl, mediaUrl } from '../lib/api';
import { uploadAdminImage } from '../lib/uploadImage';
import {
  formatDateTime,
  formatTzs,
  ORDER_STATUS_META,
  PAYMENT_STATUS_META,
} from '../lib/format';
import type { AdminProfile } from './admin/AdminAuthGate';

const AdminAuthGate = lazy(() =>
  import('./admin/AdminAuthGate').then((m) => ({ default: m.AdminAuthGate }))
);
const OrderDetailDrawer = lazy(() =>
  import('./admin/OrderDetailDrawer').then((m) => ({ default: m.OrderDetailDrawer }))
);
const CustomersPanel = lazy(() =>
  import('./admin/AdminSettingsPanels').then((m) => ({ default: m.CustomersPanel }))
);
const DeliverySettingsPanel = lazy(() =>
  import('./admin/AdminSettingsPanels').then((m) => ({ default: m.DeliverySettingsPanel }))
);
const PaymentSettingsPanel = lazy(() =>
  import('./admin/AdminSettingsPanels').then((m) => ({ default: m.PaymentSettingsPanel }))
);
const TestimonialsPanel = lazy(() =>
  import('./admin/AdminSettingsPanels').then((m) => ({ default: m.TestimonialsPanel }))
);
const TransportCompaniesPanel = lazy(() =>
  import('./admin/AdminSettingsPanels').then((m) => ({ default: m.TransportCompaniesPanel }))
);
const WebsiteSettingsPanel = lazy(() =>
  import('./admin/AdminSettingsPanels').then((m) => ({ default: m.WebsiteSettingsPanel }))
);
const ReportsPanel = lazy(() =>
  import('./admin/AdminSettingsPanels').then((m) => ({ default: m.ReportsPanel }))
);

type AdminSection =
  | 'overview'
  | 'products'
  | 'orders'
  | 'verification'
  | 'customers'
  | 'transport'
  | 'delivery'
  | 'payment'
  | 'testimonials'
  | 'branding'
  | 'reports'
  | 'general';

interface AdminDashboardProps {
  initialOrderParam?: string;
  externalToken?: string;
  externalAdmin?: AdminProfile | null;
  initialDashboard?: InitialAdminDashboardData | null;
  onExternalLogout?: () => void;
  onGlobalRefresh: () => void;
  onBackStorefront: () => void;
}

const NAV_ITEMS: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: '1. Overview', icon: LayoutDashboard },
  { id: 'products', label: '2. Products & Packages', icon: Package },
  { id: 'orders', label: '3. Orders', icon: ClipboardList },
  { id: 'verification', label: '4. Payment Verification', icon: ShieldCheck },
  { id: 'customers', label: '5. Customers', icon: Users },
  { id: 'transport', label: '6. Transport Companies', icon: Truck },
  { id: 'delivery', label: '7. Delivery Settings', icon: MapPin },
  { id: 'payment', label: '8. Payment Settings', icon: CreditCard },
  { id: 'testimonials', label: '9. Shuhuda (Media)', icon: Video },
  { id: 'branding', label: '10. Website Branding', icon: Palette },
  { id: 'reports', label: '11. Reports', icon: BarChart3 },
  { id: 'general', label: '12. General Settings', icon: Settings },
];

export function AdminDashboard({
  initialOrderParam,
  externalToken,
  externalAdmin,
  initialDashboard,
  onExternalLogout,
  onGlobalRefresh,
  onBackStorefront,
}: AdminDashboardProps) {
  // Keep Bearer token strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string>(externalToken || '');
  const [admin, setAdmin] = useState<AdminProfile | null>(externalAdmin || null);
  const [section, setSection] = useState<AdminSection>(
    initialOrderParam ? 'orders' : 'overview'
  );
  const [selectedOrderIdOrNum, setSelectedOrderIdOrNum] = useState<string | number | null>(
    initialOrderParam || null
  );

  useEffect(() => {
    if (externalToken && externalAdmin) {
      setAuthToken(externalToken);
      setAdmin(externalAdmin);
    }
  }, [externalToken, externalAdmin]);

  // Overview state (pre-populated immediately on login when available)
  const [overview, setOverview] = useState<{
    metrics: Record<string, number>;
    recentOrders: OrderRecord[];
  } | null>(initialDashboard?.overview || null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState('');
  const usedInitialOverviewRef = useRef(Boolean(initialDashboard?.overview));
  const usedInitialNotifRef = useRef(Boolean(initialDashboard?.notifications));

  // Orders & Filters state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [filterQ, setFilterQ] = useState('');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('');
  const [filterOrderStatus, setFilterOrderStatus] = useState('');
  const [filterMethod, setFilterMethod] = useState('');
  const [filterRegion, setFilterRegion] = useState('');
  const [filterPackageId, setFilterPackageId] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');

  // Products & Packages state (pre-populated from login/setup payload when available)
  const initialProdList =
    initialDashboard?.products ||
    (initialDashboard?.product ? [initialDashboard.product] : []);
  const [products, setProducts] = useState<ProductInfo[]>(initialProdList);
  const [packages, setPackages] = useState<PackageItem[]>(initialDashboard?.packages || []);
  const [productSaved, setProductSaved] = useState(false);
  const [catalogMsg, setCatalogMsg] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [uploadingImageTarget, setUploadingImageTarget] = useState<number | 'new' | null>(null);
  const [pkgImageFeedback, setPkgImageFeedback] = useState<
    Record<number, { ok?: string; err?: string }>
  >({});

  // Add new package form
  const [newPkgName, setNewPkgName] = useState('');
  const [newPkgProductId, setNewPkgProductId] = useState<number | ''>(
    initialProdList[0]?.id || ''
  );
  const [newPkgSubtitle, setNewPkgSubtitle] = useState('');
  const [newPkgPriceTzs, setNewPkgPriceTzs] = useState('');
  const [newPkgDosage, setNewPkgDosage] = useState('');
  const [newPkgEmergencyPhone, setNewPkgEmergencyPhone] = useState('');
  const [newPkgDetails, setNewPkgDetails] = useState('');
  const [newPkgImageUrl, setNewPkgImageUrl] = useState('');

  // Add new product form
  const [newProdName, setNewProdName] = useState('');
  const [newProdIntendedUse, setNewProdIntendedUse] = useState('');

  // Quick Approve / Reject + WhatsApp Notification feedback state
  const [quickBusyOrderId, setQuickBusyOrderId] = useState<number | null>(null);
  const [quickActionError, setQuickActionError] = useState('');
  const [rejectTargetOrder, setRejectTargetOrder] = useState<OrderRecord | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [quickNotifyBanner, setQuickNotifyBanner] = useState<{
    orderNumber: string;
    actionLabel: string;
    notifyResult: CustomerNotificationResult;
  } | null>(null);

  // Boost Ad Link generator state
  const [boostTargetPath, setBoostTargetPath] = useState('/');
  const [boostChannel, setBoostChannel] = useState<'none' | 'facebook' | 'instagram' | 'tiktok' | 'whatsapp'>('none');
  const [copiedBoostUrl, setCopiedBoostUrl] = useState('');

  const buildBoostUrl = (path = boostTargetPath, channel = boostChannel) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const [basePath, hash] = path.split('#');
    const url = new URL(basePath || '/', origin || 'http://localhost:3000');
    if (channel !== 'none') {
      url.searchParams.set('utm_source', channel);
      url.searchParams.set('utm_medium', 'boost_ad');
    }
    const finalHref = origin
      ? `${url.origin}${url.pathname}${url.search}${hash ? `#${hash}` : ''}`
      : `${url.pathname}${url.search}${hash ? `#${hash}` : ''}`;
    return finalHref;
  };

  const handleCopyBoostAdUrl = async (urlToCopy: string) => {
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedBoostUrl(urlToCopy);
      setTimeout(() => setCopiedBoostUrl(''), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  // Admin Push Notifications & Real-Time SSE Alerts
  const [adminNotifications, setAdminNotifications] = useState<AdminNotificationItem[]>(
    initialDashboard?.notifications || []
  );
  const [unreadAlertsCount, setUnreadAlertsCount] = useState(
    Number(initialDashboard?.unreadCount || 0)
  );
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);
  const [liveToast, setLiveToast] = useState<{
    id: number;
    title: string;
    body: string;
    order_number?: string;
  } | null>(null);
  const [pushSupported] = useState(
    () =>
      typeof window !== 'undefined' &&
      'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window
  );
  const [pushPermission, setPushPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'default'
  );
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState('');

  const playAlertChime = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [660, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.08, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.26);
      });
    } catch {
      // Audio playback blocked before user gesture
    }
  };

  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  const loadNotifications = async (token = authToken) => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl('/api/admin/notifications'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setAdminNotifications(data.notifications || []);
        setUnreadAlertsCount(Number(data.unreadCount || 0));
      }
    } catch {
      // Ignore transient poll errors
    }
  };

  const handleEnablePush = async () => {
    if (!pushSupported || !authToken) return;
    setPushBusy(true);
    setPushStatusMsg('');
    try {
      const perm = await Notification.requestPermission();
      setPushPermission(perm);
      if (perm !== 'granted') {
        setPushStatusMsg('Ruhusa ya notification imekataliwa kwenye kivinjari/simu.');
        return;
      }

      const keyRes = await fetch(apiUrl('/api/admin/push/vapid-key'), {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!keyRes.ok) {
        setPushStatusMsg('Imeshindwa kupata ufunguo wa notification.');
        return;
      }
      const { publicKey } = await keyRes.json();
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const saveRes = await fetch(apiUrl('/api/admin/push/subscribe'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });

      if (saveRes.ok) {
        setPushSubscribed(true);
        setPushStatusMsg('Notification za simu zimewashwa! Utajulishwa kila oda mpya inapofanyika.');
      } else {
        setPushStatusMsg('Imeshindwa kuhifadhi subscription ya simu.');
      }
    } catch {
      setPushStatusMsg('Hakikisha umewasha ruhusa ya notification au tumia HTTPS / app iliyopakuliwa.');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    if (!authToken) return;
    await fetch(apiUrl('/api/admin/push/test'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${authToken}` },
    }).catch(() => {});
  };

  const handleMarkNotificationsRead = async (id?: number) => {
    if (!authToken) return;
    await fetch(apiUrl('/api/admin/notifications/read'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(id ? { id } : {}),
    }).catch(() => {});
    loadNotifications(authToken);
  };

  const loadOverview = async (token = authToken) => {
    if (!token) return;
    setOverviewLoading(true);
    setOverviewError('');
    try {
      const res = await fetch(apiUrl('/api/admin/overview'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (!res.ok) {
        setOverviewError('Imeshindwa kupakia muhtasari wa dashboard. Jaribu tena.');
        return;
      }
      setOverview(await res.json());
    } catch {
      setOverviewError('Hitilafu ya mtandao wakati wa kupakia muhtasari wa dashboard.');
    } finally {
      setOverviewLoading(false);
    }
  };

  const loadOrders = async (token = authToken, overridePaymentStatus?: string) => {
    if (!token) return;
    const params = new URLSearchParams();
    if (filterQ) params.set('q', filterQ);
    const ps = overridePaymentStatus !== undefined ? overridePaymentStatus : filterPaymentStatus;
    if (ps) params.set('paymentStatus', ps);
    if (filterOrderStatus) params.set('orderStatus', filterOrderStatus);
    if (filterMethod) params.set('fulfillmentMethod', filterMethod);
    if (filterRegion) params.set('region', filterRegion);
    if (filterPackageId) params.set('packageId', filterPackageId);
    if (filterDateFrom) params.set('dateFrom', filterDateFrom);

    try {
      const res = await fetch(apiUrl(`/api/admin/orders?${params.toString()}`), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
      }
    } catch {
      // Ignore transient network failures
    }
  };

  const loadProducts = async (token = authToken) => {
    if (!token) return;
    try {
      const res = await fetch(apiUrl('/api/admin/products'), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        handleLogout();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const prodList: ProductInfo[] = data.products || (data.product ? [data.product] : []);
        setProducts(prodList);
        setPackages(data.packages || []);
        if (prodList.length > 0 && !newPkgProductId) {
          setNewPkgProductId(prodList[0].id);
        }
      }
    } catch {
      // Ignore transient network failures
    }
  };

  useEffect(() => {
    if (!authToken) return;
    if (section === 'overview') {
      if (usedInitialOverviewRef.current && overview) {
        usedInitialOverviewRef.current = false;
      } else {
        usedInitialOverviewRef.current = false;
        loadOverview();
      }
    }
    if (section === 'orders') loadOrders();
    if (section === 'verification') loadOrders(authToken, 'AWAITING_VERIFICATION');
    if (section === 'products' && products.length === 0) loadProducts();
  }, [authToken, section]);

  useEffect(() => {
    if (!authToken) return;
    if (usedInitialNotifRef.current) {
      usedInitialNotifRef.current = false;
    } else {
      loadNotifications(authToken);
    }

    if (pushSupported && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => (reg ? reg.pushManager.getSubscription() : null))
        .then((sub) => setPushSubscribed(Boolean(sub)))
        .catch(() => {});
    }

    // Only preload products if missing (Overview already has initial metrics & recentOrders)
    if (products.length === 0) loadProducts(authToken);

    let evtSource: EventSource | null = null;
    const handleAlert = (event: MessageEvent) => {
      try {
        const alertItem = JSON.parse(event.data);
        setAdminNotifications((prev) => [alertItem, ...prev.slice(0, 39)]);
        setUnreadAlertsCount((prev) => prev + 1);
        setLiveToast({
          id: alertItem.id,
          title: alertItem.title,
          body: alertItem.body,
          order_number: alertItem.order_number,
        });
        playAlertChime();
        loadOverview(authToken);
        if (section === 'orders') loadOrders(authToken);
        if (section === 'verification') loadOrders(authToken, 'AWAITING_VERIFICATION');

        if (
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted' &&
          document.visibilityState === 'hidden'
        ) {
          new Notification(alertItem.title, {
            body: alertItem.body,
            icon: mediaUrl('/pwa-192x192.png'),
          });
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    try {
      if (typeof EventSource !== 'undefined') {
        evtSource = new EventSource(apiUrl(`/api/admin/events?token=${encodeURIComponent(authToken)}`));
        evtSource.addEventListener('admin_alert', handleAlert as EventListener);
        evtSource.onerror = () => {
          // Let browser reconnect or close cleanly without breaking UI
        };
      }
    } catch {
      evtSource = null;
    }

    return () => {
      if (evtSource) {
        evtSource.removeEventListener('admin_alert', handleAlert as EventListener);
        evtSource.close();
      }
    };
  }, [authToken]);

  useEffect(() => {
    if (!authToken || section !== 'orders') return;
    loadOrders();
  }, [filterQ, filterPaymentStatus, filterOrderStatus, filterMethod, filterRegion, filterPackageId, filterDateFrom]);

  const handleLogout = async () => {
    if (authToken) {
      await fetch(apiUrl('/api/admin/auth/logout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken('');
    setAdmin(null);
    onExternalLogout?.();
  };

  const handleSaveProducts = async (e: FormEvent) => {
    e.preventDefault();
    setProductSaved(false);
    setCatalogError('');
    setCatalogMsg('');
    const res = await fetch(apiUrl('/api/admin/products'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ products, packages }),
    });
    if (res.ok) {
      setProductSaved(true);
      onGlobalRefresh();
    } else {
      setCatalogError('Imeshindwa kuhifadhi mabadiliko.');
    }
  };

  const handleAddPackage = async (e: FormEvent) => {
    e.preventDefault();
    setCatalogError('');
    setCatalogMsg('');
    const res = await fetch(apiUrl('/api/admin/packages'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        product_id: newPkgProductId || products[0]?.id,
        name: newPkgName,
        subtitle: newPkgSubtitle,
        price_tzs: Number(newPkgPriceTzs || 0),
        dosage_duration: newPkgDosage,
        emergency_phone: newPkgEmergencyPhone,
        details: newPkgDetails,
        image_url: newPkgImageUrl,
        active: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCatalogError(data.error || 'Imeshindwa kuongeza kifurushi.');
      return;
    }
    setNewPkgName('');
    setNewPkgSubtitle('');
    setNewPkgPriceTzs('');
    setNewPkgDosage('');
    setNewPkgEmergencyPhone('');
    setNewPkgDetails('');
    setNewPkgImageUrl('');
    setCatalogMsg('Kifurushi kipya kimeongezwa kikamilifu.');
    await loadProducts();
    onGlobalRefresh();
  };

  const handleDeletePackage = async (pkgId: number) => {
    setCatalogError('');
    setCatalogMsg('');
    const res = await fetch(apiUrl(`/api/admin/packages/${pkgId}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      setCatalogError(data.error || 'Imeshindwa kufuta kifurushi.');
      return;
    }
    setCatalogMsg(data.message || 'Kifurushi kimeondolewa.');
    await loadProducts();
    onGlobalRefresh();
  };

  const handleAddProduct = async (e: FormEvent) => {
    e.preventDefault();
    setCatalogError('');
    setCatalogMsg('');
    const res = await fetch(apiUrl('/api/admin/products/item'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        name: newProdName,
        intended_use: newProdIntendedUse,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setCatalogError(data.error || 'Imeshindwa kuongeza bidhaa.');
      return;
    }
    setNewProdName('');
    setNewProdIntendedUse('');
    setCatalogMsg('Bidhaa mpya imeongezwa.');
    await loadProducts();
    onGlobalRefresh();
  };

  const handleDeleteProduct = async (productId: number) => {
    setCatalogError('');
    setCatalogMsg('');
    const res = await fetch(apiUrl(`/api/admin/products/item/${productId}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      setCatalogError(data.error || 'Imeshindwa kufuta bidhaa.');
      return;
    }
    setCatalogMsg('Bidhaa imeondolewa.');
    await loadProducts();
    onGlobalRefresh();
  };

  const handleUploadPackageImage = async (pkgIndex: number | 'new', file: File | null) => {
    if (!file) return;
    setCatalogError('');
    setCatalogMsg('');
    setProductSaved(false);
    setUploadingImageTarget(pkgIndex);
    const targetPkgId = pkgIndex !== 'new' ? packages[pkgIndex]?.id : undefined;
    const targetPkgName = pkgIndex !== 'new' ? packages[pkgIndex]?.name : undefined;
    if (targetPkgId !== undefined) {
      setPkgImageFeedback((prev) => ({ ...prev, [targetPkgId]: {} }));
    }
    try {
      const { url: uploadedUrl, persisted } = await uploadAdminImage(
        authToken,
        file,
        targetPkgId ? { packageId: targetPkgId } : undefined
      );
      if (pkgIndex === 'new') {
        setNewPkgImageUrl(uploadedUrl);
        setCatalogMsg('Picha ya kifurushi kipya imepakiwa.');
      } else {
        let updatedPackages: PackageItem[] = [];
        setPackages((prev) => {
          updatedPackages = prev.map((item, idx) =>
            item.id === targetPkgId || idx === pkgIndex
              ? { ...item, image_url: uploadedUrl }
              : item
          );
          return updatedPackages;
        });

        if (!persisted) {
          const saveRes = await fetch(apiUrl('/api/admin/products'), {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ products, packages: updatedPackages }),
          });

          if (!saveRes.ok) {
            const errMsg = 'Picha imepakiwa lakini imeshindwa kuhifadhiwa. Bonyeza kitufe cha Hifadhi chini.';
            setCatalogError(errMsg);
            if (targetPkgId !== undefined) {
              setPkgImageFeedback((prev) => ({ ...prev, [targetPkgId]: { err: errMsg } }));
            }
            return;
          }
        }

        const okMsg = `Picha mpya ya ${targetPkgName || 'kifurushi'} imepakiwa na kuhifadhiwa dukani!`;
        setCatalogMsg(okMsg);
        if (targetPkgId !== undefined) {
          setPkgImageFeedback((prev) => ({
            ...prev,
            [targetPkgId]: { ok: 'Picha imebadilishwa na kuhifadhiwa!' },
          }));
        }
        onGlobalRefresh();
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Imeshindwa kubadilisha picha.';
      setCatalogError(errMsg);
      if (targetPkgId !== undefined) {
        setPkgImageFeedback((prev) => ({ ...prev, [targetPkgId]: { err: errMsg } }));
      }
    } finally {
      setUploadingImageTarget(null);
    }
  };

  const handleQuickVerify = async (
    order: OrderRecord,
    action: 'APPROVE' | 'REJECT',
    reason = ''
  ) => {
    setQuickActionError('');
    if (action === 'REJECT' && reason.trim().length < 3) {
      setQuickActionError('Tafadhali andika sababu ya kukataa oda hii (angalau herufi 3).');
      return;
    }
    setQuickBusyOrderId(order.id);
    try {
      const res = await fetch(apiUrl(`/api/admin/orders/${order.id}/verify`), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          action,
          reason:
            action === 'APPROVE'
              ? 'Payment verified and order approved by admin'
              : reason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setQuickActionError(data.error || 'Imeshindwa kusasisha status ya oda.');
        return;
      }
      if (data.notifyResult) {
        setQuickNotifyBanner({
          orderNumber: order.order_number,
          actionLabel: action === 'APPROVE' ? 'Imethibitishwa' : 'Imekataliwa',
          notifyResult: data.notifyResult,
        });
      }
      setRejectTargetOrder(null);
      setRejectReasonInput('');
      await Promise.all([
        loadOverview(),
        section === 'verification'
          ? loadOrders(authToken, 'AWAITING_VERIFICATION')
          : loadOrders(),
      ]);
    } catch {
      setQuickActionError('Hitilafu ya mtandao wakati wa kusasisha status ya oda.');
    } finally {
      setQuickBusyOrderId(null);
    }
  };

  if (!authToken || !admin) {
    return (
      <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Inapakia...</div>}>
        <AdminAuthGate
          onAuthenticated={(token, profile, dash) => {
            if (dash?.overview) {
              setOverview(dash.overview);
              usedInitialOverviewRef.current = true;
            }
            if (dash?.notifications) {
              setAdminNotifications(dash.notifications);
              setUnreadAlertsCount(Number(dash.unreadCount || 0));
              usedInitialNotifRef.current = true;
            }
            const dashProducts = dash?.products || (dash?.product ? [dash.product] : []);
            if (dashProducts.length > 0) {
              setProducts(dashProducts);
              setNewPkgProductId((prev) => prev || dashProducts[0].id);
            }
            if (dash?.packages) {
              setPackages(dash.packages);
            }
            setAuthToken(token);
            setAdmin(profile);
          }}
          onBackStorefront={onBackStorefront}
        />
      </Suspense>
    );
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === section);

  return (
    <div className="min-h-[calc(100vh-65px)] bg-[#F8FAFC] text-slate-900">
      <div className="mx-auto max-w-[1440px] flex flex-col lg:flex-row">
        {/* Sidebar */}
        <aside className="lg:w-[260px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white p-4">
          <div className="mb-4 pb-3 border-b border-slate-100 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-slate-900">{admin.name}</p>
              <p className="text-xs text-slate-500 truncate max-w-[170px]">{admin.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Ondoka (Logout)"
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              const prefetchTab = () => {
                if (
                  item.id === 'customers' ||
                  item.id === 'transport' ||
                  item.id === 'delivery' ||
                  item.id === 'payment' ||
                  item.id === 'testimonials' ||
                  item.id === 'branding' ||
                  item.id === 'reports' ||
                  item.id === 'general'
                ) {
                  import('./admin/AdminSettingsPanels').catch(() => {});
                }
              };
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={prefetchTab}
                  onFocus={prefetchTab}
                  onTouchStart={prefetchTab}
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#14532D] text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Top Breadcrumb Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <p className="text-xs text-slate-500">Admin Dashboard / {activeNav?.label}</p>
              <h1 className="text-xl sm:text-2xl font-semibold text-slate-900 font-display mt-0.5">
                {activeNav?.label}
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2 relative">
              <PWAInstallButton compact />

              {pushSupported ? (
                <button
                  type="button"
                  disabled={pushBusy}
                  onClick={pushSubscribed ? handleTestPush : handleEnablePush}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold border transition-colors cursor-pointer ${
                    pushSubscribed
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                      : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  <BellRing className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {pushBusy
                      ? 'Inawasha...'
                      : pushSubscribed
                        ? 'Jaribu Notification'
                        : pushPermission === 'denied'
                          ? 'Notification Imezimwa'
                          : 'Washa Notification za Simu'}
                  </span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => {
                  const next = !showAlertsDrawer;
                  setShowAlertsDrawer(next);
                  if (next && unreadAlertsCount > 0) {
                    handleMarkNotificationsRead();
                  }
                }}
                aria-label="Arifa za Oda"
                className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                <span className="hidden sm:inline">Arifa</span>
                {unreadAlertsCount > 0 ? (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">
                    {unreadAlertsCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={onBackStorefront}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Tazama Duka (Storefront)
              </button>
            </div>
          </div>

          {pushStatusMsg ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-3">
              <span>{pushStatusMsg}</span>
              <button
                type="button"
                onClick={() => setPushStatusMsg('')}
                className="text-emerald-800 hover:text-emerald-950 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {liveToast ? (
            <div className="rounded-xl border border-emerald-400 bg-emerald-900 text-white px-4 py-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-3 shadow-md">
              <div className="flex items-start gap-2.5">
                <BellRing className="h-5 w-5 text-emerald-300 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{liveToast.title}</p>
                  <p className="text-xs text-emerald-100 mt-0.5">{liveToast.body}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {liveToast.order_number ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedOrderIdOrNum(liveToast.order_number!);
                      setLiveToast(null);
                    }}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-emerald-950 hover:bg-emerald-50 cursor-pointer"
                  >
                    Fungua Oda
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setLiveToast(null)}
                  className="text-emerald-200 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ) : null}

          {showAlertsDrawer ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h2 className="text-sm font-semibold text-slate-900">Arifa za Oda &amp; Malipo</h2>
                <button
                  type="button"
                  onClick={() => setShowAlertsDrawer(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Funga
                </button>
              </div>
              {adminNotifications.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">Hakuna arifa zozote bado.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {adminNotifications.map((n) => (
                    <div
                      key={n.id}
                      className="py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-slate-900">{n.title}</p>
                        <p className="text-slate-600">{n.body}</p>
                        <p className="text-[11px] text-slate-400">{formatDateTime(n.created_at)}</p>
                      </div>
                      {n.order_number ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrderIdOrNum(n.order_number);
                            setShowAlertsDrawer(false);
                          }}
                          className="shrink-0 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer"
                        >
                          Kagua
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {quickActionError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800 flex items-center justify-between gap-3">
              <span>{quickActionError}</span>
              <button
                type="button"
                onClick={() => setQuickActionError('')}
                className="text-red-700 hover:text-red-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {quickNotifyBanner ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-xs sm:text-sm text-emerald-950 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    Oda {quickNotifyBanner.orderNumber} — {quickNotifyBanner.actionLabel}
                  </p>
                  <p className="text-emerald-900 mt-0.5">{quickNotifyBanner.notifyResult.detail}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickNotifyBanner(null)}
                  className="text-emerald-800 hover:text-emerald-950 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs text-slate-700 whitespace-pre-wrap">
                {quickNotifyBanner.notifyResult.messageBody}
              </p>
              {!quickNotifyBanner.notifyResult.whatsappDelivered &&
              quickNotifyBanner.notifyResult.whatsappUrl ? (
                <a
                  href={quickNotifyBanner.notifyResult.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  <span>
                    Fungua WhatsApp Kutuma Moja kwa Moja (+{quickNotifyBanner.notifyResult.whatsappPhone})
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ) : null}
            </div>
          ) : null}

          {/* 1. OVERVIEW */}
          {section === 'overview' && !overview ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
              {overviewError ? (
                <>
                  <p className="text-sm font-medium text-red-700">{overviewError}</p>
                  <button
                    type="button"
                    onClick={() => loadOverview()}
                    className="rounded-lg bg-[#14532D] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                  >
                    Jaribu Tena
                  </button>
                </>
              ) : (
                <p className="text-sm text-slate-500">
                  {overviewLoading ? 'Inapakia takwimu za dashboard...' : 'Inaandaa muhtasari wa dashboard...'}
                </p>
              )}
            </div>
          ) : null}
          {section === 'overview' && overview ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                {[
                  { label: 'Total Orders', value: overview.metrics.totalOrders || 0 },
                  { label: 'New Orders', value: overview.metrics.newOrders || 0 },
                  { label: 'Awaiting Payment', value: overview.metrics.awaitingPayment || 0 },
                  { label: 'Awaiting Verification', value: overview.metrics.awaitingVerification || 0 },
                  { label: 'Approved Payments', value: overview.metrics.approvedPayments || 0 },
                  { label: 'Rejected Payments', value: overview.metrics.rejectedPayments || 0 },
                  { label: 'Processing Orders', value: overview.metrics.processingOrders || 0 },
                  { label: 'Delivered Orders', value: overview.metrics.deliveredOrders || 0 },
                  { label: 'Cancelled Orders', value: overview.metrics.cancelledOrders || 0 },
                  {
                    label: 'Total Verified Sales',
                    value: formatTzs(overview.metrics.totalVerifiedSalesTzs || 0),
                    highlight: true,
                  },
                ].map((m) => (
                  <div
                    key={m.label}
                    className={`rounded-xl border p-4 bg-white ${
                      m.highlight ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'
                    }`}
                  >
                    <p className="text-xs text-slate-500">{m.label}</p>
                    <p
                      className={`mt-1.5 text-lg sm:text-xl font-semibold font-mono-num ${
                        m.highlight ? 'text-emerald-900' : 'text-slate-900'
                      }`}
                    >
                      {m.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Kiungo cha Mfumo kwa Ajili ya Kuboost Tangazo (Boost Ad Link) */}
              <div className="rounded-xl border border-emerald-200 bg-white p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
                      <Link2 className="h-4 w-4 text-[#14532D] shrink-0" />
                      <span>Kiungo cha Tangazo Wakati wa Kuboost (Boost Ad Link)</span>
                    </h2>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Baada ya kudownload mfumo kwenye simu, nakili link hii na uiweke chini wakati wa kuboost tangazo lako ili wateja waingie moja kwa moja kwenye vifurushi.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Ukurasa wa Kufunguka (Landing Page)
                    </label>
                    <select
                      value={boostTargetPath}
                      onChange={(e) => setBoostTargetPath(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
                    >
                      <option value="/">Soko Kuu — Vifurushi &amp; Bidhaa (/)</option>
                      <option value="/#details">Maelezo ya Bidhaa &amp; Shuhuda (/#details)</option>
                      {packages.map((p) => (
                        <option key={p.id} value={`/package/${p.slug}`}>
                          Kifurushi: {p.name} (/package/{p.slug})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mtandao wa Tangazo (Hiari)
                    </label>
                    <select
                      value={boostChannel}
                      onChange={(e) =>
                        setBoostChannel(e.target.value as typeof boostChannel)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm"
                    >
                      <option value="none">Kiungo Safi (Bila UTM)</option>
                      <option value="facebook">Facebook Boost Ad</option>
                      <option value="instagram">Instagram Boost Ad</option>
                      <option value="tiktok">TikTok Boost Ad</option>
                      <option value="whatsapp">WhatsApp Status / Broadcast</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-1">
                    <input
                      type="text"
                      readOnly
                      value={buildBoostUrl()}
                      onFocus={(e) => e.currentTarget.select()}
                      className="w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-mono-num text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyBoostAdUrl(buildBoostUrl())}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#14532D] px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                    >
                      {copiedBoostUrl === buildBoostUrl() ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Imenakiliwa!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Nakili Link</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                <div className="border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-slate-900">Oda za Hivi Karibuni</h2>
                  <button
                    type="button"
                    onClick={() => setSection('orders')}
                    className="text-xs font-medium text-emerald-800 hover:underline cursor-pointer"
                  >
                    Tazama Zote
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Order #</th>
                        <th className="px-4 py-3">Mteja</th>
                        <th className="px-4 py-3">Kifurushi</th>
                        <th className="px-4 py-3 text-right">Kiasi</th>
                        <th className="px-4 py-3">Malipo</th>
                        <th className="px-4 py-3">Hali ya Oda</th>
                        <th className="px-4 py-3 text-right">Hatua</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {overview.recentOrders.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                            Bado hakuna oda zilizoingizwa.
                          </td>
                        </tr>
                      ) : (
                        overview.recentOrders.map((o) => (
                          <tr key={o.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 font-mono-num font-medium">{o.order_number}</td>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">{o.customer_name}</p>
                              <p className="text-xs font-mono-num text-slate-500">
                                {o.customer_whatsapp_phone || o.customer_phone}
                              </p>
                            </td>
                            <td className="px-4 py-3">{o.package_name}</td>
                            <td className="px-4 py-3 text-right font-mono-num">
                              {formatTzs(o.total_payable_tzs)}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium">
                              {PAYMENT_STATUS_META[o.payment_status]?.label || o.payment_status}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium">
                              {ORDER_STATUS_META[o.order_status]?.label || o.order_status}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {o.payment_status !== 'VERIFIED_PAID' ? (
                                  <button
                                    type="button"
                                    disabled={quickBusyOrderId === o.id}
                                    onClick={() => handleQuickVerify(o, 'APPROVE')}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#16A34A] px-2 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                  >
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>Approve</span>
                                  </button>
                                ) : null}
                                {o.payment_status !== 'REJECTED' ? (
                                  <button
                                    type="button"
                                    disabled={quickBusyOrderId === o.id}
                                    onClick={() => {
                                      setRejectTargetOrder(o);
                                      setRejectReasonInput(o.rejection_reason || '');
                                      setQuickActionError('');
                                    }}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                  >
                                    <XCircle className="h-3 w-3" />
                                    <span>Reject</span>
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrderIdOrNum(o.id)}
                                  className="text-xs font-semibold text-emerald-800 hover:underline cursor-pointer ml-1"
                                >
                                  Fungua
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}

          {/* 2. PRODUCTS & PACKAGES */}
          {section === 'products' ? (
            <div className="space-y-8">
              {catalogError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
                  {catalogError}
                </div>
              ) : null}
              {catalogMsg ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
                  {catalogMsg}
                </div>
              ) : null}

              <form onSubmit={handleSaveProducts} className="space-y-6">
                {productSaved ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Bei za vifurushi na taarifa za bidhaa zimehifadhiwa.</span>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                  {packages.map((pkg, idx) => (
                    <div key={pkg.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-num font-semibold text-slate-500 truncate">
                          {pkg.code} · /{pkg.slug}
                        </span>
                        <div className="flex items-center gap-3 shrink-0">
                          <label className="inline-flex items-center gap-1 text-xs cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(pkg.active)}
                              onChange={(e) => {
                                const next = [...packages];
                                next[idx] = { ...pkg, active: e.target.checked ? 1 : 0 };
                                setPackages(next);
                              }}
                            />
                            <span>Active</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => handleDeletePackage(pkg.id)}
                            title="Punguza / Futa Kifurushi"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:text-red-900 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Futa</span>
                          </button>
                        </div>
                      </div>

                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const dropped = e.dataTransfer.files?.[0] || null;
                          if (dropped && uploadingImageTarget === null) {
                            handleUploadPackageImage(idx, dropped);
                          }
                        }}
                        className="relative h-36 w-full rounded-lg overflow-hidden border border-slate-200 bg-slate-50"
                      >
                        {pkg.image_url ? (
                          <img
                            src={mediaUrl(pkg.image_url)}
                            alt={pkg.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-xs text-slate-400">
                            Hakuna picha
                          </div>
                        )}
                        {uploadingImageTarget === idx ? (
                          <div className="absolute inset-0 bg-slate-900/55 flex items-center justify-center text-xs font-semibold text-white">
                            Inapakia picha mpya...
                          </div>
                        ) : null}
                      </div>

                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Jina la Kifurushi</label>
                        <input
                          type="text"
                          value={pkg.name}
                          onChange={(e) => {
                            const next = [...packages];
                            next[idx] = { ...pkg, name: e.target.value };
                            setPackages(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Bei (TZS)</label>
                        <CurrencyInput
                          ariaLabel={`Bei ya ${pkg.name}`}
                          value={pkg.price_tzs}
                          placeholder="0"
                          onChange={(val) => {
                            const next = [...packages];
                            next[idx] = { ...pkg, price_tzs: val === '' ? 0 : val };
                            setPackages(next);
                          }}
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Muda / Dozi</label>
                        <input
                          type="text"
                          value={pkg.dosage_duration}
                          onChange={(e) => {
                            const next = [...packages];
                            next[idx] = { ...pkg, dosage_duration: e.target.value };
                            setPackages(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs text-slate-600 mb-1">
                          Maelezo &amp; Namna Inavyofanya Kazi
                        </label>
                        <textarea
                          rows={2}
                          value={pkg.details}
                          onChange={(e) => {
                            const next = [...packages];
                            next[idx] = { ...pkg, details: e.target.value };
                            setPackages(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-red-700 mb-1">
                          Namba ya Dharura (Ikiwa changamoto ni kubwa sana)
                        </label>
                        <input
                          type="tel"
                          value={pkg.emergency_phone || ''}
                          onChange={(e) => {
                            const next = [...packages];
                            next[idx] = { ...pkg, emergency_phone: e.target.value };
                            setPackages(next);
                          }}
                          placeholder="Mfano: +255 7XX XXX XXX"
                          className="w-full rounded-lg border border-red-200 bg-red-50/40 px-3 py-2 text-sm font-mono-num"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <ImageFileButton
                          disabled={uploadingImageTarget !== null}
                          onFileSelect={(file) => handleUploadPackageImage(idx, file)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>
                            {uploadingImageTarget === idx ? 'Inapakia picha...' : 'Pakia Picha Mpya'}
                          </span>
                        </ImageFileButton>

                        <button
                          type="button"
                          onClick={() => handleCopyBoostAdUrl(buildBoostUrl(`/package/${pkg.slug}`, 'none'))}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                        >
                          {copiedBoostUrl === buildBoostUrl(`/package/${pkg.slug}`, 'none') ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-700" />
                              <span>Link Imenakiliwa</span>
                            </>
                          ) : (
                            <>
                              <Link2 className="h-3.5 w-3.5" />
                              <span>Nakili Link ya Tangazo</span>
                            </>
                          )}
                        </button>
                      </div>
                      {pkgImageFeedback[pkg.id]?.err ? (
                        <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md px-2.5 py-1.5">
                          {pkgImageFeedback[pkg.id].err}
                        </p>
                      ) : pkgImageFeedback[pkg.id]?.ok ? (
                        <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-2.5 py-1.5">
                          {pkgImageFeedback[pkg.id].ok}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>

                {products.map((prod, pIdx) => (
                  <div key={prod.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-slate-900">
                        Taarifa za Bidhaa #{pIdx + 1}: {prod.name}
                      </h2>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(prod.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Punguza / Futa Bidhaa</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">Jina la Bidhaa</label>
                        <input
                          type="text"
                          value={prod.name}
                          onChange={(e) => {
                            const next = [...products];
                            next[pIdx] = { ...prod, name: e.target.value };
                            setProducts(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          Matumizi ya Bidhaa &amp; Namna Inavyofanya Kazi
                        </label>
                        <textarea
                          rows={3}
                          value={prod.intended_use}
                          onChange={(e) => {
                            const next = [...products];
                            next[pIdx] = { ...prod, intended_use: e.target.value };
                            setProducts(next);
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                ))}

                <button
                  type="submit"
                  className="rounded-lg bg-[#14532D] px-6 py-3 text-sm font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  Hifadhi Mabadiliko ya Vifurushi na Bidhaa Zote
                </button>
              </form>

              {/* Add New Package Form */}
              <form onSubmit={handleAddPackage} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="text-base font-semibold text-slate-900">Ongeza Kifurushi Kipya (Add Package)</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Jina la Kifurushi *</label>
                    <input
                      type="text"
                      required
                      value={newPkgName}
                      onChange={(e) => setNewPkgName(e.target.value)}
                      placeholder="Mfano: EXTRA PACKAGE"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bei (TZS) *</label>
                    <CurrencyInput
                      ariaLabel="Bei ya kifurushi kipya"
                      allowEmpty
                      required
                      value={newPkgPriceTzs === '' ? '' : Number(newPkgPriceTzs)}
                      onChange={(val) => setNewPkgPriceTzs(val === '' ? '' : String(val))}
                      placeholder="150,000"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Bidhaa Husika</label>
                    <select
                      value={newPkgProductId}
                      onChange={(e) => setNewPkgProductId(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Kichwa Kidogo (Subtitle)</label>
                    <input
                      type="text"
                      value={newPkgSubtitle}
                      onChange={(e) => setNewPkgSubtitle(e.target.value)}
                      placeholder="Mfano: Dozi ya Wiki 2"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Muda / Dozi</label>
                    <input
                      type="text"
                      value={newPkgDosage}
                      onChange={(e) => setNewPkgDosage(e.target.value)}
                      placeholder="Mfano: Siku 14"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-red-700 mb-1">
                      Namba ya Dharura (Changamoto Kubwa)
                    </label>
                    <input
                      type="tel"
                      value={newPkgEmergencyPhone}
                      onChange={(e) => setNewPkgEmergencyPhone(e.target.value)}
                      placeholder="Mfano: +255 7XX XXX XXX"
                      className="w-full rounded-lg border border-red-200 bg-red-50/40 px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-3">
                    <label className="block text-xs font-medium text-slate-700">Picha ya Kifurushi</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newPkgImageUrl}
                        onChange={(e) => setNewPkgImageUrl(e.target.value)}
                        placeholder="URL au pakia picha"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono-num"
                      />
                      <ImageFileButton
                        disabled={uploadingImageTarget !== null}
                        onFileSelect={(file) => handleUploadPackageImage('new', file)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium shrink-0 hover:bg-slate-100 disabled:opacity-60 cursor-pointer"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploadingImageTarget === 'new' ? 'Inapakia...' : 'Pakia'}</span>
                      </ImageFileButton>
                    </div>
                    {newPkgImageUrl ? (
                      <img
                        src={newPkgImageUrl}
                        alt="Hakiki picha ya kifurushi kipya"
                        referrerPolicy="no-referrer"
                        className="mt-2 h-24 w-36 rounded-lg object-cover border border-slate-200 bg-slate-50"
                      />
                    ) : null}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Maelezo ya Kifurushi</label>
                  <textarea
                    rows={2}
                    value={newPkgDetails}
                    onChange={(e) => setNewPkgDetails(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Ongeza Kifurushi</span>
                </button>
              </form>

              {/* Add New Product Form */}
              <form onSubmit={handleAddProduct} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                <h3 className="text-base font-semibold text-slate-900">Ongeza Bidhaa Mpya (Add Product)</h3>
                <div className="grid grid-cols-1 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Jina la Bidhaa *</label>
                    <input
                      type="text"
                      required
                      value={newProdName}
                      onChange={(e) => setNewProdName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Matumizi</label>
                    <textarea
                      rows={3}
                      value={newProdIntendedUse}
                      onChange={(e) => setNewProdIntendedUse(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Ongeza Bidhaa</span>
                </button>
              </form>
            </div>
          ) : null}

          {/* 3. ORDERS & 4. PAYMENT VERIFICATION */}
          {section === 'orders' || section === 'verification' ? (
            <div className="space-y-4">
              {section === 'orders' ? (
                <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <input
                    type="search"
                    value={filterQ}
                    onChange={(e) => setFilterQ(e.target.value)}
                    placeholder="Order #, jina au simu..."
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                  />
                  <select
                    value={filterPackageId}
                    onChange={(e) => setFilterPackageId(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                  >
                    <option value="">Vifurushi Vyote</option>
                    {packages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={filterPaymentStatus}
                    onChange={(e) => setFilterPaymentStatus(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                  >
                    <option value="">Hali Zote za Malipo</option>
                    <option value="AWAITING_PAYMENT">Awaiting Payment</option>
                    <option value="AWAITING_VERIFICATION">Awaiting Verification</option>
                    <option value="VERIFIED_PAID">Verified / Paid</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                  <select
                    value={filterOrderStatus}
                    onChange={(e) => setFilterOrderStatus(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                  >
                    <option value="">Hali Zote za Oda</option>
                    <option value="NEW">New</option>
                    <option value="CONFIRMED">Confirmed</option>
                    <option value="PROCESSING">Processing</option>
                    <option value="READY_FOR_PICKUP">Ready for Pickup</option>
                    <option value="OUT_FOR_DELIVERY">Out for Delivery</option>
                    <option value="DELIVERED">Delivered</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                  <select
                    value={filterMethod}
                    onChange={(e) => setFilterMethod(e.target.value)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm bg-white"
                  >
                    <option value="">Delivery & Pickup</option>
                    <option value="delivery">Delivery</option>
                    <option value="pickup">Pickup</option>
                  </select>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={filterRegion}
                      onChange={(e) => setFilterRegion(e.target.value)}
                      placeholder="Mkoa/Nchi"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs sm:text-sm"
                    />
                    <input
                      type="date"
                      value={filterDateFrom}
                      onChange={(e) => setFilterDateFrom(e.target.value)}
                      className="rounded-lg border border-slate-300 px-2 py-2 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs sm:text-sm text-sky-900">
                  Foleni ya Uhakiki: Oda zilizoonyeshwa hapa zimepakia ushahidi wa malipo na zinasubiri idhini yako (AWAITING VERIFICATION).
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Order #</th>
                      <th className="px-4 py-3">Mteja</th>
                      <th className="px-4 py-3">Kifurushi</th>
                      <th className="px-4 py-3">Eneo / Njia</th>
                      <th className="px-4 py-3 text-right">Jumla</th>
                      <th className="px-4 py-3">Malipo</th>
                      <th className="px-4 py-3">Oda</th>
                      <th className="px-4 py-3">Tarehe</th>
                      <th className="px-4 py-3 text-right">Hatua</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-8 text-center text-slate-500">
                          {section === 'verification'
                            ? 'Hakuna malipo yanayosubiri uhakiki kwa sasa.'
                            : 'Hakuna oda zinazolingana na vichujio vyako.'}
                        </td>
                      </tr>
                    ) : (
                      orders.map((o) => (
                        <tr key={o.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-mono-num font-semibold text-slate-900">
                            {o.order_number}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{o.customer_name}</p>
                            <p className="text-xs font-mono-num text-slate-500">{o.customer_phone}</p>
                            {o.customer_whatsapp_phone && o.customer_whatsapp_phone !== o.customer_phone ? (
                              <p className="text-[11px] font-mono-num text-emerald-800">
                                WA: {o.customer_whatsapp_phone}
                              </p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">{o.package_name}</td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {o.location_scope === 'tanzania' ? o.region_name : o.country_name} ·{' '}
                            {o.fulfillment_method}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num font-semibold">
                            {formatTzs(o.total_payable_tzs)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${
                                PAYMENT_STATUS_META[o.payment_status]?.tone || ''
                              }`}
                            >
                              {PAYMENT_STATUS_META[o.payment_status]?.label || o.payment_status}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block rounded border px-2 py-0.5 text-xs font-medium ${
                                ORDER_STATUS_META[o.order_status]?.tone || ''
                              }`}
                            >
                              {ORDER_STATUS_META[o.order_status]?.label || o.order_status}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-mono-num text-xs text-slate-500">
                            {formatDateTime(o.created_at)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {o.payment_status !== 'VERIFIED_PAID' ? (
                                <button
                                  type="button"
                                  disabled={quickBusyOrderId === o.id}
                                  onClick={() => handleQuickVerify(o, 'APPROVE')}
                                  title="Approve na tuma WhatsApp kwa mteja"
                                  className="inline-flex items-center gap-1 rounded-md bg-[#16A34A] px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  <span>Approve</span>
                                </button>
                              ) : null}
                              {o.payment_status !== 'REJECTED' ? (
                                <button
                                  type="button"
                                  disabled={quickBusyOrderId === o.id}
                                  onClick={() => {
                                    setRejectTargetOrder(o);
                                    setRejectReasonInput(o.rejection_reason || '');
                                    setQuickActionError('');
                                  }}
                                  title="Reject na tuma WhatsApp kwa mteja"
                                  className="inline-flex items-center gap-1 rounded-md bg-[#DC2626] px-2.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Reject</span>
                                </button>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => setSelectedOrderIdOrNum(o.id)}
                                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                              >
                                Kagua
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          {['customers', 'transport', 'delivery', 'payment', 'testimonials', 'branding', 'reports', 'general'].includes(section) ? (
            <Suspense
              fallback={
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                  Inafungua mipangilio...
                </div>
              }
            >
              {section === 'customers' ? <CustomersPanel authToken={authToken} /> : null}
              {section === 'transport' ? <TransportCompaniesPanel authToken={authToken} /> : null}
              {section === 'delivery' ? (
                <DeliverySettingsPanel authToken={authToken} onGlobalRefresh={onGlobalRefresh} />
              ) : null}
              {section === 'payment' ? (
                <PaymentSettingsPanel authToken={authToken} onGlobalRefresh={onGlobalRefresh} />
              ) : null}
              {section === 'testimonials' ? (
                <TestimonialsPanel authToken={authToken} onGlobalRefresh={onGlobalRefresh} />
              ) : null}
              {section === 'branding' ? (
                <WebsiteSettingsPanel
                  authToken={authToken}
                  mode="branding"
                  onGlobalRefresh={onGlobalRefresh}
                />
              ) : null}
              {section === 'reports' ? <ReportsPanel authToken={authToken} /> : null}
              {section === 'general' ? (
                <WebsiteSettingsPanel
                  authToken={authToken}
                  mode="general"
                  onGlobalRefresh={onGlobalRefresh}
                />
              ) : null}
            </Suspense>
          ) : null}
        </main>
      </div>

      {rejectTargetOrder ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Kataa Oda {rejectTargetOrder.order_number}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  Mteja ({rejectTargetOrder.customer_name}) atapokea ujumbe wa WhatsApp kwenye{' '}
                  <span className="font-mono-num font-semibold">
                    {rejectTargetOrder.customer_whatsapp_phone || rejectTargetOrder.customer_phone}
                  </span>
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRejectTargetOrder(null)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Sababu ya Kukataa Malipo / Oda *
              </label>
              <textarea
                rows={3}
                value={rejectReasonInput}
                onChange={(e) => setRejectReasonInput(e.target.value)}
                placeholder="Mfano: Kumbukumbu ya muamala haijaonekana au kiasi hakitoshi..."
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTargetOrder(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Ghairi
              </button>
              <button
                type="button"
                disabled={quickBusyOrderId === rejectTargetOrder.id}
                onClick={() => handleQuickVerify(rejectTargetOrder, 'REJECT', rejectReasonInput)}
                className="rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {quickBusyOrderId === rejectTargetOrder.id
                  ? 'Inatuma...'
                  : 'Kataa Oda & Tuma WhatsApp'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {selectedOrderIdOrNum !== null ? (
        <Suspense fallback={null}>
          <OrderDetailDrawer
            orderIdOrNumber={selectedOrderIdOrNum}
            authToken={authToken}
            onClose={() => setSelectedOrderIdOrNum(null)}
            onUpdated={() => {
              loadOverview();
              if (section === 'verification') {
                loadOrders(authToken, 'AWAITING_VERIFICATION');
              } else {
                loadOrders();
              }
            }}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
