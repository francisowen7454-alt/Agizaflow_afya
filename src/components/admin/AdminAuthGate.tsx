import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, UserPlus } from 'lucide-react';
import type { InitialAdminDashboardData } from '../../types';
import { apiFetchJson } from '../../lib/api';
import { getInitialBootstrap } from '../../lib/bootstrap';
import { PWAInstallButton } from '../PWAInstallButton';

export interface AdminProfile {
  id: number;
  email: string;
  name: string;
  role: string;
}

interface AdminAuthGateProps {
  onAuthenticated: (
    token: string,
    admin: AdminProfile,
    initialDashboard?: InitialAdminDashboardData
  ) => void;
  onBackStorefront: () => void;
}

export function AdminAuthGate({ onAuthenticated, onBackStorefront }: AdminAuthGateProps) {
  const initialAdminStatus = getInitialBootstrap()?.adminStatus;
  const [needsSetup, setNeedsSetup] = useState(Boolean(initialAdminStatus?.needsSetup));
  const [envConfigured, setEnvConfigured] = useState(Boolean(initialAdminStatus?.envConfigured));
  const [mode, setMode] = useState<'login' | 'register'>(
    initialAdminStatus?.needsSetup ? 'register' : 'login'
  );

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authCredential, setAuthCredential] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Enforce manual typing even if browser/Google saved credentials
  const [emailUnlocked, setEmailUnlocked] = useState(false);
  const [passUnlocked, setPassUnlocked] = useState(false);
  const [hasTypedPassword, setHasTypedPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Prefetch AdminDashboard softly after login gate paints so it doesn't compete with initial render
    const prefetchTimer = window.setTimeout(() => {
      import('../AdminDashboard').catch(() => {});
    }, 180);

    if (!initialAdminStatus) {
      apiFetchJson<{ needsSetup?: boolean; envConfigured?: boolean }>(
        '/api/admin/auth/status',
        undefined,
        { retries: 0, timeoutMs: 5000 }
      )
        .then(({ res, data }) => {
          if (!res.ok) return;
          const setup = Boolean(data.needsSetup);
          setNeedsSetup(setup);
          setEnvConfigured(Boolean(data.envConfigured));
          if (setup) setMode('register');
        })
        .catch((err) => {
          if (err && typeof err === 'object' && 'isBackendUnavailable' in err && err.isBackendUnavailable && err instanceof Error) {
            setError(err.message);
          }
        });
    }

    return () => window.clearTimeout(prefetchTimer);
  }, []);

  const resetInputs = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setAuthCredential('');
    setHasTypedPassword(false);
    setPassUnlocked(false);
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'login' && !hasTypedPassword) {
      setError('Tafadhali andika nenosiri lako mwenyewe kwa mkono ili uweze kuingia.');
      return;
    }

    if (mode === 'register') {
      if (password.length < 8) {
        setError('Nenosiri lazima liwe na angalau herufi 8.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Nenosiri na uhakiki wa nenosiri havifanani. Hakikisha yote mawili ni sawa.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === 'register'
          ? needsSetup
            ? '/api/admin/auth/setup'
            : '/api/admin/auth/register'
          : '/api/admin/auth/login';

      const payload =
        mode === 'register'
          ? {
              name: name.trim(),
              email: email.trim(),
              password,
              confirmPassword,
              authCredential: authCredential.trim(),
            }
          : {
              email: email.trim(),
              password,
            };

      const { res, data } = await apiFetchJson<{
        token?: string;
        admin?: AdminProfile;
        initialDashboard?: InitialAdminDashboardData;
        error?: string;
      }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok || !data.token || !data.admin) {
        setError(data.error || 'Imeshindwa kuthibitisha.');
        return;
      }
      onAuthenticated(data.token, data.admin, data.initialDashboard);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Hitilafu ya mtandao.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-14">
      <div className="rounded-xl border border-stone-200 bg-white p-6 sm:p-7 space-y-6 shadow-sm">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200">
              {mode === 'register' ? (
                needsSetup ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <UserPlus className="h-5 w-5" />
                )
              ) : (
                <Lock className="h-5 w-5" />
              )}
            </div>
            <PWAInstallButton compact />
          </div>
          <h1 className="text-2xl font-semibold text-stone-900 font-display">
            {mode === 'register'
              ? needsSetup
                ? 'Sajili Akaunti ya Kwanza ya Msimamizi'
                : 'Sajili Msimamizi Mpya'
              : 'Ingia Dashboard ya Msimamizi'}
          </h1>
          <p className="text-xs sm:text-sm text-stone-600">
            {mode === 'register'
              ? needsSetup
                ? 'Unda akaunti ya mmiliki wa biashara na hakiki nenosiri lako ili kusimamia duka.'
                : 'Jaza taarifa za msimamizi mpya, hakiki nenosiri, na weka Kodi ya Ruhusa kutoka kwa Mmiliki.'
              : envConfigured
                ? 'Andika barua pepe yako (au tumia passcode) na uandike nenosiri kwa mkono kila unapoingia.'
                : 'Andika barua pepe yako na uandike nenosiri lako kwa mkono ili kuingia kwenye dashboard.'}
          </p>
        </div>

        {!needsSetup ? (
          <div className="space-y-2.5">
            <div className="flex gap-1 rounded-lg bg-stone-100 p-1">
              <button
                type="button"
                onClick={() => resetInputs('login')}
                className={`flex-1 rounded-md py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Ingia Dashboard
              </button>
              <button
                type="button"
                onClick={() => resetInputs('register')}
                className={`flex-1 rounded-md py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  mode === 'register' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                }`}
              >
                Jisajili (Msimamizi)
              </button>
            </div>
            {mode === 'register' ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[11px] text-amber-950 space-y-1.5">
                <p>
                  Akaunti ya Mmiliki tayari ipo. Ili kuongeza msimamizi mpya hapa, weka <span className="font-semibold">Kodi ya Mwaliko</span> (kutoka Dashboard → General Settings) au <span className="font-semibold">nenosiri la Mmiliki</span> (au <code className="font-mono">ADMIN_PASSCODE</code> ya Secrets).
                </p>
                <p>
                  Kama tayari una akaunti,{' '}
                  <button
                    type="button"
                    onClick={() => resetInputs('login')}
                    className="font-semibold underline underline-offset-2 text-emerald-900 hover:text-emerald-700 cursor-pointer"
                  >
                    bonyeza hapa kwenda Ingia Dashboard →
                  </button>
                </p>
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800">
            {error}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
          {mode === 'register' ? (
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Jina Kamili la Msimamizi *
              </label>
              <input
                type="text"
                required
                name="admin_reg_fullname"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mfano: Juma Hassan"
                className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Barua Pepe (Email) {envConfigured && mode === 'login' ? '(Hiari kama unatumia Passcode)' : '*'}
            </label>
            <input
              type="email"
              required={mode === 'register' || !envConfigured}
              name="admin_manual_email_field"
              autoComplete="off"
              readOnly={mode === 'login' && !emailUnlocked}
              onFocus={() => setEmailUnlocked(true)}
              onMouseDown={() => setEmailUnlocked(true)}
              onTouchStart={() => setEmailUnlocked(true)}
              value={email}
              onChange={(e) => {
                if (mode === 'login' && !emailUnlocked) return;
                setEmail(e.target.value);
              }}
              placeholder="admin@biashara.co.tz"
              className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
            />
          </div>

          {mode === 'register' && !needsSetup ? (
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Kodi ya Ruhusa ya Msimamizi / Nenosiri la Mmiliki *
              </label>
              <input
                type="password"
                required
                name="admin_invite_credential"
                autoComplete="new-password"
                value={authCredential}
                onChange={(e) => setAuthCredential(e.target.value)}
                placeholder="Weka kodi ya mwaliko au nenosiri la mmiliki"
                className="w-full rounded-lg border border-stone-300 px-3.5 py-2.5 text-sm"
              />
              <p className="text-[11px] text-stone-500 mt-1">
                Kodi hii hutolewa na Msimamizi Mkuu ndani ya Dashboard → General Settings.
              </p>
            </div>
          ) : null}

          <div>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              {mode === 'register'
                ? 'Nenosiri (angalau herufi 8) *'
                : envConfigured
                  ? 'Andika Nenosiri au Admin Passcode *'
                  : 'Andika Nenosiri Lako *'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={mode === 'register' ? 8 : 1}
                name="admin_manual_secret_entry"
                autoComplete="new-password"
                data-lpignore="true"
                data-form-type="other"
                readOnly={mode === 'login' && !passUnlocked}
                onFocus={() => setPassUnlocked(true)}
                onMouseDown={() => setPassUnlocked(true)}
                onTouchStart={() => setPassUnlocked(true)}
                value={password}
                onChange={(e) => {
                  if (mode === 'login' && !passUnlocked) {
                    setPassword('');
                    setHasTypedPassword(false);
                    return;
                  }
                  setPassword(e.target.value);
                  setHasTypedPassword(e.target.value.length > 0);
                }}
                placeholder="Andika nenosiri kwa mkono"
                className="w-full rounded-lg border border-stone-300 pl-3.5 pr-10 py-2.5 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ficha nenosiri' : 'Onyesha nenosiri'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-800 cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {mode === 'login' ? (
              <p className="text-[11px] text-stone-500 mt-1">
                Kwa usalama wa akaunti, nenosiri halijazwi moja kwa moja na Google — andika nenosiri lako kila unapoingia.
              </p>
            ) : null}
          </div>

          {mode === 'register' ? (
            <div>
              <label className="block text-xs font-medium text-stone-700 mb-1">
                Hakiki Nenosiri (Andika Tena Nenosiri) *
              </label>
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                name="admin_confirm_secret_entry"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Rudia kuandika nenosiri"
                className={`w-full rounded-lg border px-3.5 py-2.5 text-sm ${
                  confirmPassword && confirmPassword !== password
                    ? 'border-red-400 bg-red-50/40'
                    : 'border-stone-300'
                }`}
              />
              {confirmPassword && confirmPassword !== password ? (
                <p className="text-[11px] text-red-700 mt-1">Nenosiri halifanani.</p>
              ) : null}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#14532D] px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Inachakata...'
              : mode === 'register'
                ? 'Sajili & Fungua Dashboard'
                : 'Ingia Dashboard'}
          </button>
        </form>

        <div className="pt-3 border-t border-stone-200 text-center">
          <button
            type="button"
            onClick={onBackStorefront}
            className="text-xs font-medium text-stone-600 hover:text-stone-900 underline underline-offset-4 cursor-pointer"
          >
            Rudi Kwenye Duka (Storefront)
          </button>
        </div>
      </div>
    </div>
  );
}
