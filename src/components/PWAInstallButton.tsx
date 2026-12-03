import { useState } from 'react';
import { Check, Copy, Download, Link2, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [justInstalledModal, setJustInstalledModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const systemBoostUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/` : '';

  const handleCopyBoostLink = async () => {
    if (!systemBoostUrl) return;
    try {
      await navigator.clipboard.writeText(systemBoostUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleInstallClick = async () => {
    const accepted = await install();
    if (accepted) {
      setJustInstalledModal(true);
    }
  };

  if (isInstalled && !justInstalledModal) {
    return (
      <button
        type="button"
        onClick={handleCopyBoostLink}
        className={`inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'
        }`}
      >
        {copiedLink ? (
          <>
            <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
            <span>Link Imenakiliwa!</span>
          </>
        ) : (
          <>
            <Link2 className="h-3.5 w-3.5 shrink-0" />
            <span>Nakili Link ya Tangazo</span>
          </>
        )}
      </button>
    );
  }

  return (
    <>
      {isInstallable ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`inline-flex items-center gap-2 rounded-lg bg-[#14532D] font-semibold text-white shadow-sm hover:opacity-90 transition-opacity cursor-pointer ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-xs sm:text-sm'
          }`}
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>Pakua App Kwenye Simu</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer ${
            compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'
          }`}
        >
          <Smartphone className="h-4 w-4 shrink-0 text-[#14532D]" />
          <span>{isIOS ? 'Weka Kwenye iPhone' : 'Pakua App Kwenye Simu'}</span>
        </button>
      )}

      {showGuide || justInstalledModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-semibold text-slate-900">
                {justInstalledModal
                  ? 'App Imepakuliwa Kwenye Simu!'
                  : isIOS
                    ? 'Weka App Kwenye iPhone / iPad'
                    : 'Pakua Mfumo Kwenye Simu (PWA)'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowGuide(false);
                  setJustInstalledModal(false);
                }}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!justInstalledModal ? (
              isIOS ? (
                <ol className="text-xs sm:text-sm text-slate-600 space-y-2 list-decimal pl-4">
                  <li>
                    Bonyeza alama ya <strong>Share</strong> (mshale kwenda juu) chini ya Safari.
                  </li>
                  <li>
                    Shuka chini kisha chagua <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    Bonyeza <strong>Add</strong> — app itaonekana kwenye skrini ya simu yako.
                  </li>
                </ol>
              ) : (
                <ol className="text-xs sm:text-sm text-slate-600 space-y-2 list-decimal pl-4">
                  <li>
                    Fungua menyu ya kivinjari chako (alama ya nukta tatu <strong>⋮</strong> juu kulia kwenye Chrome/Edge).
                  </li>
                  <li>
                    Chagua <strong>Install app</strong> au <strong>Add to Home screen</strong>.
                  </li>
                  <li>
                    Baada ya kuweka, fungua app moja kwa moja kutoka kwenye skrini ya simu na uwashe Notification.
                  </li>
                </ol>
              )
            ) : (
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Mfumo sasa unapatikana moja kwa moja kwenye skrini ya simu yako na utapokea taarifa za oda mpya.
              </p>
            )}

            {/* Post-Download Boost Ad Link Box */}
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-emerald-950">
                Kiungo cha Mfumo kwa Tangazo (Boost Ad Link)
              </p>
              <p className="text-[11px] text-emerald-900 leading-relaxed">
                Baada ya kudownload, nakili link hii na uiweke chini wakati wa kuboost tangazo lako (Facebook / Instagram / TikTok / WhatsApp):
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={systemBoostUrl}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 text-xs font-mono-num text-slate-800"
                />
                <button
                  type="button"
                  onClick={handleCopyBoostLink}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#14532D] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? 'Imenakiliwa' : 'Nakili'}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setShowGuide(false);
                setJustInstalledModal(false);
              }}
              className="w-full rounded-lg bg-[#14532D] py-2.5 text-xs font-semibold text-white hover:opacity-90 cursor-pointer"
            >
              Nimemaliza
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
