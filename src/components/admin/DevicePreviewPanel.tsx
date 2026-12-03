import { useState } from 'react';
import { Columns3, Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import type { PackageItem } from '../../types';

type ViewportPreset =
  | 'all-phones'
  | 'all-devices'
  | 'phone-xs'
  | 'phone-sm'
  | 'phone-md'
  | 'phone-lg'
  | 'tablet'
  | 'desktop';

const VIEWPORT_SPECS = [
  {
    id: 'phone-xs' as const,
    category: 'phone' as const,
    label: 'Simu Ndogo (Tecno / iPhone SE)',
    shortLabel: '320px',
    width: 320,
    height: 568,
    scale: 0.86,
    summary:
      'Skrini ndogo kabisa (320px): Jina la duka linajikunja bila kukatwa, kadi za vifurushi na kitufe chake cha NUNUA SASA hazivuki ukingo, na footer inapangika wima.',
  },
  {
    id: 'phone-sm' as const,
    category: 'phone' as const,
    label: 'Simu ya Kawaida (Samsung / Infinix)',
    shortLabel: '360px',
    width: 360,
    height: 700,
    scale: 0.82,
    summary:
      'Simu nyingi za Android Tanzania (360px): Kila kifurushi kina button yake ya NUNUA SASA, na mteja akigusa anafunguliwa maelezo na shuhuda za kifurushi hicho.',
  },
  {
    id: 'phone-md' as const,
    category: 'phone' as const,
    label: 'iPhone / Simu ya Wastani',
    shortLabel: '375px',
    width: 375,
    height: 680,
    scale: 0.8,
    summary:
      'iPhone (375px): Safu 1 ya vifurushi juu ya picha angavu (transparent background), WhatsApp chat chini kulia, na menyu ya mistari 3.',
  },
  {
    id: 'phone-lg' as const,
    category: 'phone' as const,
    label: 'Simu Kubwa (Pro Max / Ultra)',
    shortLabel: '412px',
    width: 412,
    height: 760,
    scale: 0.74,
    summary:
      'Simu pana (412px): Nafasi kubwa ya picha na usomaji wa shuhuda za picha, video na sauti ndani ya kifurushi husika.',
  },
  {
    id: 'tablet' as const,
    category: 'tablet' as const,
    label: 'Tablet (iPad / Tab)',
    shortLabel: '768px',
    width: 768,
    height: 760,
    scale: 0.62,
    summary:
      'Kadi za vifurushi, shuhuda, na fomu za kuagiza zinajigawa kwenye safu 2 (2-columns), huku vitufe vyote vikibaki vikubwa kwa mguso wa kidole.',
  },
  {
    id: 'desktop' as const,
    category: 'desktop' as const,
    label: 'Kompyuta / Laptop',
    shortLabel: '1280px',
    width: 1280,
    height: 760,
    scale: 0.56,
    summary:
      'Menyu kamili inaonekana juu kwa mstari mmoja, vifurushi vinaonyeshwa safu 3 kwa upana kamili, na kila kifurushi kinafungua maelezo na shuhuda zake.',
  },
];

export function DevicePreviewPanel({ packages = [] }: { packages?: PackageItem[] }) {
  const [preset, setPreset] = useState<ViewportPreset>('all-phones');
  const [previewPath, setPreviewPath] = useState('/');
  const [reloadKey, setReloadKey] = useState(0);

  const activeSpecs =
    preset === 'all-phones'
      ? VIEWPORT_SPECS.filter((s) => s.category === 'phone')
      : preset === 'all-devices'
        ? VIEWPORT_SPECS
        : VIEWPORT_SPECS.filter((s) => s.id === preset);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Mwonekano wa Jukwaa Kwenye Simu za Aina Zote &amp; Vifaa Vingine
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Jaribu moja kwa moja (click ndani ya kioo cha simu) jinsi vifurushi, button ya NUNUA SASA, shuhuda ndani ya kifurushi, na footer zinavyofanya kazi kuanzia simu ndogo (320px) hadi kubwa (412px).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Onyesha Upya</span>
        </button>
      </div>

      {/* Controls: Phone & Device Selector + Route Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all-phones', label: 'Simu Zote (320–412px)', icon: Smartphone },
            { id: 'all-devices', label: 'Vifaa Vyote', icon: Columns3 },
            { id: 'phone-xs', label: '320px', icon: Smartphone },
            { id: 'phone-sm', label: '360px', icon: Smartphone },
            { id: 'phone-md', label: '375px', icon: Smartphone },
            { id: 'phone-lg', label: '412px', icon: Smartphone },
            { id: 'tablet', label: 'Tablet (768px)', icon: Tablet },
            { id: 'desktop', label: 'Kompyuta (1280px)', icon: Monitor },
          ].map((btn) => {
            const Icon = btn.icon;
            const active = preset === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => setPreset(btn.id as ViewportPreset)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#14532D] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 font-medium">Ukurasa:</span>
          <select
            value={previewPath}
            onChange={(e) => setPreviewPath(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="/">Mbele: Vifurushi (Kila moja na NUNUA SASA)</option>
            {packages.map((p) => (
              <option key={p.id} value={`/package/${p.slug}`}>
                Ndani ya {p.name} (Maelezo &amp; Shuhuda)
              </option>
            ))}
            <option value="/track">Fuatilia Oda</option>
            <option value="/admin">Admin Dashboard (Mwonekano wa Simu)</option>
          </select>
        </div>
      </div>

      {/* Responsive Behavior Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {activeSpecs.map((spec) => (
          <div
            key={spec.id}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900">{spec.label}</p>
              <span className="text-[11px] font-mono-num text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 shrink-0">
                {spec.width}px
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">{spec.summary}</p>
          </div>
        ))}
      </div>

      {/* Live Interactive Device Frames */}
      <div className="overflow-x-auto pb-4">
        <div
          className={`flex gap-6 ${
            activeSpecs.length > 1 ? 'min-w-max items-start' : 'justify-center'
          }`}
        >
          {activeSpecs.map((spec) => {
            const effectiveScale =
              activeSpecs.length > 1
                ? spec.scale
                : spec.id === 'desktop'
                  ? 0.72
                  : spec.id === 'tablet'
                    ? 0.85
                    : 1;
            const frameWidth = Math.round(spec.width * effectiveScale);
            const frameHeight = Math.round(spec.height * effectiveScale);

            return (
              <div
                key={`${spec.id}-${reloadKey}`}
                className="rounded-2xl border border-slate-300 bg-slate-900 p-3 shadow-lg shrink-0"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-300 mb-2.5 px-1">
                  <span className="font-semibold truncate">{spec.label}</span>
                  <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                    {spec.width} × {spec.height}px
                  </span>
                </div>

                <div
                  className="overflow-hidden rounded-xl bg-white border border-slate-700"
                  style={{ width: `${frameWidth}px`, height: `${frameHeight}px` }}
                >
                  <iframe
                    title={`Preview ${spec.label}`}
                    src={previewPath}
                    style={{
                      width: `${spec.width}px`,
                      height: `${spec.height}px`,
                      transform: `scale(${effectiveScale})`,
                      transformOrigin: 'top left',
                    }}
                    className="border-0 bg-[#FAF8F5]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
