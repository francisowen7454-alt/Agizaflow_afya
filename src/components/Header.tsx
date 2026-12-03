import { useState } from 'react';
import { GlobeIcon as Globe, MenuIcon as Menu, XIcon as X } from './StoreIcons';
import type { WebsiteSettings } from '../types';
import { appPath, mediaUrl } from '../lib/api';
import { useLanguage } from '../lib/i18n';

interface HeaderProps {
  website: WebsiteSettings;
  activeRoute: string;
  onNavigate: (path: string) => void;
  onCtaClick: () => void;
  onPrefetchAdmin?: () => void;
}

export function Header({
  website,
  activeRoute,
  onNavigate,
  onCtaClick,
  onPrefetchAdmin,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { lang, setLang, tr, translateDynamic } = useLanguage();

  const handleNav = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  const ctaLabel = translateDynamic(website.cta_label || 'NUNUA SASA');

  return (
    <header className="sticky top-0 z-40 border-b border-stone-200/80 bg-[#FAF8F5]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-6 px-3 py-3 sm:px-6 sm:py-3.5 lg:px-8">
        {/* Zone 1: Single-line Brand wordmark (tap by Admin/Msimamizi opens /admin gate) */}
        <a
          href={appPath('/')}
          onMouseEnter={() => onPrefetchAdmin?.()}
          onTouchStart={() => onPrefetchAdmin?.()}
          onClick={(e) => {
            e.preventDefault();
            handleNav('/admin');
          }}
          className="flex min-w-0 items-center gap-2 whitespace-nowrap text-sm sm:text-lg font-semibold tracking-tight text-stone-900 font-display"
        >
          {website.logo_url ? (
            <img
              src={mediaUrl(website.logo_url)}
              alt={website.business_name}
              referrerPolicy="no-referrer"
              className="h-7 w-7 sm:h-8 sm:w-8 shrink-0 rounded-md object-cover border border-stone-200"
            />
          ) : null}
          <span className="truncate max-w-[108px] sm:max-w-none">{website.business_name}</span>
        </a>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-stone-600">
          <a
            href={appPath('/')}
            onClick={(e) => {
              e.preventDefault();
              handleNav('/');
            }}
            className={`whitespace-nowrap shrink-0 py-1 hover:text-stone-900 hover:underline underline-offset-4 transition-colors ${
              activeRoute === '/' ? 'text-stone-900 underline' : ''
            }`}
          >
            {tr('Vifurushi & Bidhaa', 'Packages & Products')}
          </a>
          <a
            href={appPath('/track')}
            onClick={(e) => {
              e.preventDefault();
              handleNav('/track');
            }}
            className={`whitespace-nowrap shrink-0 py-1 hover:text-stone-900 hover:underline underline-offset-4 transition-colors ${
              activeRoute.startsWith('/track') ? 'text-stone-900 underline' : ''
            }`}
          >
            {tr('Fuatilia Oda', 'Track Order')}
          </a>
        </nav>

        {/* Zone 3: Language Switcher + Primary CTA + Mobile menu toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div
            role="group"
            aria-label={tr('Badili Lugha', 'Switch Language')}
            className="inline-flex items-center rounded-lg border border-stone-300 bg-white p-0.5 shrink-0"
          >
            <Globe className="hidden sm:block h-3.5 w-3.5 text-stone-500 ml-1.5 mr-1 shrink-0" />
            <button
              type="button"
              onClick={() => setLang('sw')}
              aria-pressed={lang === 'sw'}
              className={`rounded-md px-2 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                lang === 'sw'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              SW
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              aria-pressed={lang === 'en'}
              className={`rounded-md px-2 py-1.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                lang === 'en'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onCtaClick();
            }}
            style={{ backgroundColor: website.primary_color || '#14532D' }}
            className="whitespace-nowrap shrink-0 rounded-lg px-2.5 sm:px-5 py-2 sm:py-2.5 text-[11px] sm:text-sm font-semibold tracking-wide text-white shadow-sm hover:opacity-90 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 cursor-pointer"
          >
            {ctaLabel}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={
              mobileOpen
                ? tr('Funga menyu', 'Close menu')
                : tr('Fungua menyu', 'Open menu')
            }
            className="lg:hidden inline-flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 shrink-0"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile navigation panel */}
      {mobileOpen ? (
        <div className="lg:hidden border-t border-stone-200 bg-white px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            {tr('Vifurushi & Bidhaa', 'Packages & Products')}
          </button>
          <button
            type="button"
            onClick={() => handleNav('/track')}
            className="block w-full text-left rounded-lg px-3 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
          >
            {tr('Fuatilia Oda', 'Track Order')}
          </button>
        </div>
      ) : null}
    </header>
  );
}
