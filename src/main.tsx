import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {LanguageProvider} from './lib/i18n.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <App />
  </LanguageProvider>
);

if (typeof window !== 'undefined') {
  if (import.meta.env.PROD) {
    const startSw = () => {
      window.setTimeout(() => {
        import('virtual:pwa-register')
          .then(({registerSW}) => {
            registerSW({immediate: true});
          })
          .catch(() => {});
      }, 1200);
    };
    if (document.readyState === 'complete') {
      startSw();
    } else {
      window.addEventListener('load', startSw, {once: true});
    }
  } else if ('serviceWorker' in navigator) {
    // Remove any previously registered service worker (dev-sw or stale prod sw.js) so dev chunks load cleanly
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((reg) => reg.unregister().catch(() => false))))
      .catch(() => {});
    if ('caches' in window) {
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k).catch(() => false))))
        .catch(() => {});
    }
  }
}
