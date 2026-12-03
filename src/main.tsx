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
    // Remove any previously registered dev-sw that may intercept requests and slow dev loads
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => {
        for (const reg of regs) {
          if (reg.active?.scriptURL.includes('dev-sw')) {
            reg.unregister().catch(() => {});
          }
        }
      })
      .catch(() => {});
  }
}
