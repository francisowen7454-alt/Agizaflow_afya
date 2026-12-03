import { useEffect, useState } from 'react';
import {
  ArrowLeftIcon as ArrowLeft,
  ArrowRightIcon as ArrowRight,
  FilmIcon as Film,
  ImageIcon,
  LeafIcon as Leaf,
  PhoneIcon as Phone,
  Volume2Icon as Volume2,
} from './StoreIcons';
import type { PackageItem, ProductInfo, TestimonialItem, WebsiteSettings } from '../types';
import { mediaUrl } from '../lib/api';
import { formatTzs } from '../lib/format';
import { useLanguage } from '../lib/i18n';

interface StorefrontViewProps {
  website: WebsiteSettings;
  product: ProductInfo | null;
  products?: ProductInfo[];
  packages: PackageItem[];
  testimonials: TestimonialItem[];
  highlightedSlug?: string | null;
  onSelectPackage: (pkg: PackageItem) => void;
  onNavigate: (path: string) => void;
}

function ImageWithFallback({
  src,
  alt,
  className,
  priority = false,
}: {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const resolvedSrc = mediaUrl(src);

  if (!resolvedSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-stone-200 via-stone-100 to-emerald-50 text-stone-500 ${className || ''}`}
      >
        <Leaf className="h-9 w-9 text-emerald-800/60 mb-2" />
        <span className="text-xs font-medium px-4 text-center">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function StorefrontView({
  website,
  product,
  products,
  packages,
  testimonials,
  highlightedSlug,
  onSelectPackage,
  onNavigate,
}: StorefrontViewProps) {
  const [testimonialFilter, setTestimonialFilter] = useState<'all' | 'image' | 'video' | 'audio'>(
    'all'
  );
  const { tr, translateDynamic } = useLanguage();

  const productList = products && products.length > 0 ? products : product ? [product] : [];
  const primaryColor = website.primary_color || '#14532D';
  const accentColor = website.accent_color || '#B45309';

  const openedPackage = highlightedSlug
    ? packages.find((p) => p.slug === highlightedSlug) || null
    : null;

  const ctaLabel = translateDynamic(website.cta_label || 'NUNUA SASA');
  const heroHeadline = translateDynamic(website.hero_headline);

  // When a customer opens a specific package, render THAT package + its product details + Shuhuda inside it
  if (openedPackage) {
    const openedProduct =
      productList.find((p) => p.id === openedPackage.product_id) || productList[0] || null;
    const emergencyPhone = (openedPackage.emergency_phone || website.contact_phone || '').trim();
    const telHref = emergencyPhone.replace(/[^\d+]/g, '');

    const packageSpecificTestimonials = testimonials.filter(
      (t) =>
        t.package_name &&
        t.package_name.trim().toLowerCase() === openedPackage.name.trim().toLowerCase()
    );
    const generalTestimonials = testimonials.filter((t) => !t.package_name?.trim());
    const scopedTestimonials =
      packageSpecificTestimonials.length > 0
        ? [...packageSpecificTestimonials, ...generalTestimonials]
        : testimonials;

    const filteredTestimonials =
      testimonialFilter === 'all'
        ? scopedTestimonials
        : scopedTestimonials.filter((t) => t.media_type === testimonialFilter);

    return (
      <div className="bg-white">
        {/* Opened Package Details View */}
        <section className="border-b border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-3.5 py-6 sm:px-6 sm:py-10 lg:px-8 space-y-6">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-xs sm:text-sm font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span>{tr('Rudi Kwenye Vifurushi Vyote', 'Back to All Packages')}</span>
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
              <div className="lg:col-span-5 overflow-hidden rounded-xl border border-stone-200 bg-[#F2EFE9]">
                <ImageWithFallback
                  src={openedPackage.image_url}
                  alt={openedPackage.name}
                  priority
                  className="w-full aspect-[4/3] object-cover"
                />
              </div>

              <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                    {openedProduct ? translateDynamic(openedProduct.name) : website.business_name}
                  </p>
                  <h1 className="text-2xl sm:text-4xl font-semibold text-stone-900 font-display">
                    {openedPackage.name}
                  </h1>
                  {openedPackage.subtitle ? (
                    <p className="text-sm text-stone-600">{translateDynamic(openedPackage.subtitle)}</p>
                  ) : null}

                  <div className="flex flex-wrap items-baseline gap-3 pt-1">
                    <p
                      className="text-2xl sm:text-3xl font-semibold font-mono-num"
                      style={{ color: accentColor }}
                    >
                      {formatTzs(openedPackage.price_tzs)}
                    </p>
                    {openedPackage.dosage_duration ? (
                      <span className="text-xs sm:text-sm font-medium text-stone-600">
                        · {translateDynamic(openedPackage.dosage_duration)}
                      </span>
                    ) : null}
                  </div>
                </div>

                {openedProduct?.intended_use ? (
                  <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                      {tr('Matumizi ya Bidhaa', 'Product Usage')}
                    </p>
                    <p className="text-sm leading-relaxed text-stone-700 whitespace-pre-line">
                      {openedProduct.intended_use}
                    </p>
                  </div>
                ) : null}

                {openedPackage.details ? (
                  <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                      {tr(
                        'Namna Kifurushi Kinavyofanya Kazi & Maelezo',
                        'How This Package Works & Details'
                      )}
                    </p>
                    <p className="text-sm leading-relaxed text-stone-700 whitespace-pre-line">
                      {openedPackage.details}
                    </p>
                  </div>
                ) : null}

                {emergencyPhone && telHref ? (
                  <div className="rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-950">
                    <p className="font-semibold flex items-center gap-1.5 text-red-900">
                      <Phone className="h-3.5 w-3.5 text-red-700 shrink-0" />
                      <span>
                        {tr(
                          'Changamoto ni kubwa sana? Namba ya Dharura:',
                          'Severe condition or urgent case? Emergency Hotline:'
                        )}
                      </span>
                    </p>
                    <a
                      href={`tel:${telHref}`}
                      className="mt-1 inline-block font-mono-num text-sm font-bold text-red-800 hover:underline"
                    >
                      {emergencyPhone}
                    </a>
                  </div>
                ) : null}

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => onSelectPackage(openedPackage)}
                    style={{ backgroundColor: primaryColor }}
                    className="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-8 py-3.5 text-sm sm:text-base font-semibold tracking-wide text-white shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <span>
                      {tr('CHAGUA PACKAGE & AGIZA SASA', 'SELECT PACKAGE & ORDER NOW')}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Shuhuda Inside the Opened Package View */}
        <section id="shuhuda" className="bg-[#FAF8F5] py-10 sm:py-14">
          <div className="mx-auto max-w-6xl px-3.5 sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-7 sm:mb-9">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  {tr(`Ushuhuda wa ${openedPackage.name}`, `Testimonials for ${openedPackage.name}`)}
                </p>
                <h2 className="mt-1.5 text-2xl sm:text-3xl font-semibold text-stone-900 font-display">
                  {tr(
                    'Shuhuda za Wateja (Picha, Video & Sauti)',
                    'Customer Testimonials (Image, Video & Audio)'
                  )}
                </h2>
              </div>

              {scopedTestimonials.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-stone-200 bg-white p-1">
                  {[
                    { id: 'all', label: tr('Zote', 'All') },
                    { id: 'image', label: tr('Picha', 'Image') },
                    { id: 'video', label: tr('Video', 'Video') },
                    { id: 'audio', label: tr('Sauti', 'Audio') },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setTestimonialFilter(f.id as typeof testimonialFilter)}
                      className={`min-h-[36px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        testimonialFilter === f.id
                          ? 'bg-[#14532D] text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {filteredTestimonials.length === 0 ? (
              <div className="rounded-xl border border-stone-200 bg-white px-5 py-9 text-center text-sm text-stone-500">
                {scopedTestimonials.length === 0
                  ? tr(
                      'Bado hakuna shuhuda zilizoongezwa kwa kifurushi hiki kwa sasa.',
                      'No testimonials have been added for this package yet.'
                    )
                  : tr(
                      'Hakuna shuhuda katika kipengele hiki.',
                      'No testimonials available in this category.'
                    )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredTestimonials.map((item) => {
                  const safeSrc =
                    item.media_url.startsWith('/api/media/') ||
                    item.media_url.startsWith('/src/assets/') ||
                    item.media_url.startsWith('https://') ||
                    item.media_url.startsWith('http://')
                      ? mediaUrl(item.media_url)
                      : '';

                  return (
                    <article
                      key={item.id}
                      className="flex flex-col justify-between rounded-xl border border-stone-200 bg-white overflow-hidden"
                    >
                      <div className="bg-stone-100 border-b border-stone-100">
                        {item.media_type === 'image' && safeSrc ? (
                          <img
                            src={safeSrc}
                            alt={tr(`Ushuhuda wa ${item.author_name}`, `Testimonial by ${item.author_name}`)}
                            referrerPolicy="no-referrer"
                            className="h-56 w-full object-cover"
                          />
                        ) : item.media_type === 'video' && safeSrc ? (
                          <video
                            src={safeSrc}
                            controls
                            preload="metadata"
                            className="h-56 w-full bg-black object-contain"
                          />
                        ) : safeSrc ? (
                          <div className="p-5 bg-gradient-to-br from-emerald-50 to-stone-100 flex flex-col items-center justify-center gap-3 min-h-[160px]">
                            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#14532D] text-white">
                              <Volume2 className="h-6 w-6" />
                            </div>
                            <p className="text-xs font-medium text-stone-700">
                              {tr('Ushuhuda wa Sauti', 'Audio Testimonial')}
                            </p>
                            <audio src={safeSrc} controls preload="metadata" className="w-full" />
                          </div>
                        ) : null}
                      </div>

                      <div className="p-4 sm:p-5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                          <span className="inline-flex items-center gap-1 font-medium text-stone-700">
                            {item.media_type === 'image' ? (
                              <ImageIcon className="h-3.5 w-3.5" />
                            ) : item.media_type === 'video' ? (
                              <Film className="h-3.5 w-3.5" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5" />
                            )}
                            <span>
                              {item.media_type === 'image'
                                ? tr('Picha', 'Image')
                                : item.media_type === 'video'
                                  ? tr('Video', 'Video')
                                  : tr('Sauti', 'Audio')}
                            </span>
                          </span>
                          {item.package_name ? <span>{item.package_name}</span> : null}
                        </div>

                        {item.caption ? (
                          <p className="text-sm leading-relaxed text-stone-700">{item.caption}</p>
                        ) : null}

                        <div className="pt-2 border-t border-stone-100">
                          <p className="text-sm font-semibold text-stone-900">{item.author_name}</p>
                          {item.author_location ? (
                            <p className="text-xs text-stone-500">{item.author_location}</p>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  // FRONT VIEW (/): Transparent Background Photo + Products & Packages (EACH with its own NUNUA SASA / BUY NOW button)
  return (
    <section className="relative overflow-hidden border-b border-stone-200/80 min-h-[calc(100vh-140px)] flex flex-col justify-center">
      {/* Transparent Background Photo */}
      <div className="pointer-events-none absolute inset-0 z-0">
        {website.hero_image_url ? (
          <img
            src={mediaUrl(website.hero_image_url)}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            fetchPriority="low"
            className="h-full w-full object-cover opacity-20 sm:opacity-25"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-b from-[#FAF8F5]/80 via-[#FAF8F5]/70 to-[#FAF8F5]/95" />
      </div>

      <div className="relative z-10 mx-auto w-full max-w-6xl px-3.5 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div className="text-center max-w-2xl mx-auto space-y-2 mb-7 sm:mb-10">
          <p className="text-xs sm:text-sm font-semibold tracking-wider uppercase text-stone-600">
            {website.business_name}
          </p>
          <h1 className="text-2xl sm:text-4xl lg:text-5xl leading-[1.14] font-semibold tracking-tight text-stone-900 font-display text-balance">
            {heroHeadline}
          </h1>
        </div>

        {/* Products & Packages Cards — Each card has its own NUNUA SASA / BUY NOW button */}
        <div
          id="packages"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6"
        >
          {packages.map((pkg, idx) => {
            const pkgProduct = productList.find((p) => p.id === pkg.product_id) || productList[0];
            return (
              <article
                key={pkg.id}
                className="flex flex-col justify-between rounded-xl border border-stone-200/90 bg-white/90 backdrop-blur-sm shadow-sm overflow-hidden"
              >
                <div>
                  <div className="aspect-[4/3] w-full overflow-hidden bg-[#F2EFE9] border-b border-stone-100">
                    <ImageWithFallback
                      src={pkg.image_url}
                      alt={pkg.name}
                      priority={idx < 2}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="p-4 sm:p-5 space-y-1.5">
                    <p className="text-xs font-medium text-stone-600 truncate">
                      {pkgProduct ? translateDynamic(pkgProduct.name) : website.business_name}
                    </p>
                    <h2 className="text-lg sm:text-xl font-semibold text-stone-900 font-display">
                      {pkg.name}
                    </h2>
                    {pkg.subtitle ? (
                      <p className="text-xs text-stone-500">{translateDynamic(pkg.subtitle)}</p>
                    ) : null}
                    <p
                      className="pt-1 text-lg sm:text-xl font-semibold font-mono-num"
                      style={{ color: accentColor }}
                    >
                      {formatTzs(pkg.price_tzs)}
                    </p>
                  </div>
                </div>

                <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate(`/package/${pkg.slug}`)}
                    style={{ backgroundColor: primaryColor }}
                    className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-semibold tracking-wide text-white hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <span>{ctaLabel}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
