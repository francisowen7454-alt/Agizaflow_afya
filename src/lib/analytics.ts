export interface UtmParams {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  utmTerm: string;
}

export function extractUtmParams(): UtmParams {
  const params = new URLSearchParams(window.location.search);
  return {
    utmSource: params.get('utm_source') || '',
    utmMedium: params.get('utm_medium') || '',
    utmCampaign: params.get('utm_campaign') || '',
    utmContent: params.get('utm_content') || '',
    utmTerm: params.get('utm_term') || '',
  };
}

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let initializedPixelId = '';
let initializedGaId = '';

export function initConsentTracking(
  consented: boolean,
  metaPixelId?: string,
  gaMeasurementId?: string
): void {
  if (!consented) return;

  const cleanPixel = (metaPixelId || '').trim();
  if (cleanPixel && /^\d{6,20}$/.test(cleanPixel) && initializedPixelId !== cleanPixel) {
    initializedPixelId = cleanPixel;
    if (!window.fbq) {
      const fbqFn: ((...args: unknown[]) => void) & {
        queue?: unknown[];
        loaded?: boolean;
        version?: string;
        push?: (...args: unknown[]) => void;
      } = function (...args: unknown[]) {
        fbqFn.queue?.push(args);
      };
      fbqFn.queue = [];
      fbqFn.loaded = true;
      fbqFn.version = '2.0';
      fbqFn.push = fbqFn;
      window.fbq = fbqFn;

      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(script);
    }
    window.fbq('init', cleanPixel);
    window.fbq('track', 'PageView');
  }

  const cleanGa = (gaMeasurementId || '').trim();
  if (cleanGa && /^G-[A-Z0-9]+$/i.test(cleanGa) && initializedGaId !== cleanGa) {
    initializedGaId = cleanGa;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(cleanGa)}`;
    document.head.appendChild(script);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function (...args: unknown[]) {
      window.dataLayer?.push(args);
    };
    window.gtag('js', new Date());
    window.gtag('config', cleanGa);
  }
}

export function trackStoreEvent(
  consented: boolean,
  eventName: string,
  payload?: Record<string, unknown>
): void {
  if (!consented) return;
  try {
    if (window.fbq) {
      window.fbq('track', eventName, payload || {});
    }
    if (window.gtag) {
      window.gtag('event', eventName, payload || {});
    }
  } catch {
    // Ignore third-party blocker failures gracefully
  }
}
