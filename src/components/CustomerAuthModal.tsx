import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  LogOut,
  MailCheck,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { CampaignLinkItem, CustomerUser, PackageItem, WebsiteSettings } from '../types';
import { apiFetchJson, apiUrl } from '../lib/api';

interface CustomerAuthModalProps {
  open: boolean;
  website: WebsiteSettings;
  packages: PackageItem[];
  customerToken: string;
  customerUser: CustomerUser | null;
  onClose: () => void;
  onAuthenticated: (token: string, user: CustomerUser) => void;
  onLogout: () => void;
}

export function CustomerAuthModal({
  open,
  website,
  packages,
  customerToken,
  customerUser,
  onClose,
  onAuthenticated,
  onLogout,
}: CustomerAuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'verify'>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loginEmailUnlocked, setLoginEmailUnlocked] = useState(false);
  const [loginPassUnlocked, setLoginPassUnlocked] = useState(false);
  const [hasTypedLoginPassword, setHasTypedLoginPassword] = useState(false);
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Shareable ad/market links state (for signed-in user)
  const [links, setLinks] = useState<CampaignLinkItem[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [targetPath, setTargetPath] = useState('/');
  const [utmSource, setUtmSource] = useState('facebook');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const primaryColor = website.primary_color || '#14532D';

  const loadLinks = async (token = customerToken) => {
    if (!token) return;
    setLoadingLinks(true);
    try {
      const { res, data } = await apiFetchJson<{ links?: CampaignLinkItem[] }>(
        '/api/customer/campaign-links',
        { headers: { Authorization: `Bearer ${token}` } },
        { retries: 1 }
      );
      if (res.ok) {
        setLinks(data.links || []);
      }
    } catch {
      // Ignore transient link fetch failures
    } finally {
      setLoadingLinks(false);
    }
  };

  useEffect(() => {
    if (open && customerToken && customerUser) {
      loadLinks(customerToken);
    }
  }, [open, customerToken, customerUser]);

  if (!open) return null;

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (password.length < 6) {
      setError('Nenosiri lazima liwe na angalau herufi 6.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Nenosiri na uhakiki wa nenosiri havifanani.');
      return;
    }
    setBusy(true);
    try {
      const { res, data } = await apiFetchJson<{
        email?: string;
        detail?: string;
        error?: string;
      }>('/api/auth/customer/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          email,
          phone,
          whatsappPhone: phone,
          password,
          confirmPassword,
        }),
      });
      if (!res.ok) {
        setError(data.error || 'Imeshindwa kusajili akaunti.');
        return;
      }
      setOtpEmail(data.email || email.trim().toLowerCase());
      setOtpCode('');
      setMode('verify');
      setInfo(data.detail || 'Code ya tarakimu 6 imetumwa kwenye email yako.');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Hitilafu ya mtandao.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!hasTypedLoginPassword) {
      setError('Tafadhali andika nenosiri lako kwa mkono ili uweze kuingia.');
      return;
    }
    setBusy(true);
    try {
      const { res, data } = await apiFetchJson<{
        pendingVerification?: boolean;
        email?: string;
        detail?: string;
        token?: string;
        user?: CustomerUser;
        error?: string;
      }>('/api/auth/customer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        setError(data.error || 'Email au nenosiri si sahihi.');
        return;
      }
      if (data.pendingVerification) {
        setOtpEmail(data.email || email.trim().toLowerCase());
        setOtpCode('');
        setMode('verify');
        setInfo(data.detail || 'Code imetumwa kwenye email yako.');
        return;
      }
      if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Hitilafu ya mtandao.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const { res, data } = await apiFetchJson<{
        token?: string;
        user?: CustomerUser;
        error?: string;
      }>('/api/auth/customer/verify-email-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: otpEmail, code: otpCode }),
      });
      if (!res.ok) {
        setError(data.error || 'Code si sahihi.');
        return;
      }
      if (data.token && data.user) {
        onAuthenticated(data.token, data.user);
        setOtpCode('');
        setInfo('Akaunti yako imethibitishwa kikamilifu!');
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Hitilafu ya mtandao.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const { res, data } = await apiFetchJson<{ detail?: string; error?: string }>(
        '/api/auth/customer/resend-code',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: otpEmail }),
        }
      );
      if (!res.ok) {
        setError(data.error || 'Imeshindwa kutuma tena code.');
        return;
      }
      setInfo(data.detail || 'Code mpya imetumwa kwenye email yako.');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Hitilafu ya mtandao.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLink = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const { res, data } = await apiFetchJson<{ error?: string }>('/api/customer/campaign-links', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${customerToken}`,
        },
        body: JSON.stringify({
          title: linkTitle,
          targetPath,
          utmSource,
          utmMedium: 'ad_link',
          utmCampaign: linkTitle,
        }),
      });
      if (!res.ok) {
        setError(data.error || 'Imeshindwa kutengeneza link.');
        return;
      }
      setLinkTitle('');
      setInfo('Link yako ya tangazo imetengenezwa! Nakili na uweke kwenye tangazo lako.');
      loadLinks();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Hitilafu ya mtandao.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyLink = async (link: CampaignLinkItem) => {
    const fullUrl = `${window.location.origin}/soko/${link.slug_code}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setInfo(fullUrl);
    }
  };

  const handleDeleteLink = async (id: number) => {
    await fetch(apiUrl(`/api/customer/campaign-links/${id}`), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${customerToken}` },
    }).catch(() => {});
    loadLinks();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl border border-stone-200 bg-white shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4 bg-[#FAF8F5]">
          <div>
            <h2 className="text-lg font-semibold text-stone-900 font-display">
              {customerUser ? 'Akaunti Yako & Link ya Tangazo' : 'Jisajili au Ingia'}
            </h2>
            <p className="text-xs text-stone-600">
              {customerUser
                ? 'Tengeneza na nakili link yako ya tangazo kuingiza wateja moja kwa moja sokoni.'
                : 'Jisajili na hakiki nenosiri lako, kisha thibitisha code ya email.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Funga"
            className="rounded-lg border border-stone-200 bg-white p-2 text-stone-600 hover:bg-stone-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800">
              {error}
            </div>
          ) : null}

          {info ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm text-emerald-900">
              {info}
            </div>
          ) : null}

          {customerUser && customerToken ? (
            <div className="space-y-6">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#14532D] text-white">
                    <UserCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-stone-900">{customerUser.fullName}</p>
                    <p className="text-xs text-stone-600">{customerUser.email}</p>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 mt-0.5">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>
                        Imethibitishwa ({customerUser.authProvider === 'google' ? 'Google + Email OTP' : 'Email OTP'})
                      </span>
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Ondoka</span>
                </button>
              </div>

              <form onSubmit={handleCreateLink} className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                  <Link2 className="h-4 w-4 text-[#14532D]" />
                  <span>Tengeneza Link ya Tangazo (Direct Market Link)</span>
                </div>
                <p className="text-xs text-stone-600">
                  Bandika link hii kwenye tangazo lako la Facebook, Instagram, TikTok au WhatsApp ili wateja wakigusa waingie moja kwa moja sokoni.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Jina la Tangazo *</label>
                    <input
                      type="text"
                      required
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      placeholder="Mfano: Tangazo la Instagram"
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Chanzo cha Tangazo</label>
                    <select
                      value={utmSource}
                      onChange={(e) => setUtmSource(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="facebook">Facebook Ad</option>
                      <option value="instagram">Instagram Ad</option>
                      <option value="tiktok">TikTok Ad</option>
                      <option value="whatsapp">WhatsApp Status</option>
                      <option value="youtube">YouTube</option>
                      <option value="tangazo">Tangazo Lingine</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">
                    Mahali Link Inapopeleka Mteja
                  </label>
                  <select
                    value={targetPath}
                    onChange={(e) => setTargetPath(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="/">Soko Kuu (Vifurushi Vyote)</option>
                    {packages.map((p) => (
                      <option key={p.id} value={`/package/${p.slug}`}>
                        Moja kwa moja: {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  style={{ backgroundColor: primaryColor }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{busy ? 'Inatengeneza...' : 'Tengeneza Link ya Soko'}</span>
                </button>
              </form>

              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-stone-900">Link Zako za Matangazo</h3>
                {loadingLinks ? (
                  <p className="text-xs text-stone-500">Inapakia link zako...</p>
                ) : links.length === 0 ? (
                  <p className="text-xs text-stone-500 rounded-lg border border-stone-200 p-4 text-center">
                    Bado hujatengeneza link ya tangazo. Tumia fomu hapo juu kupata link yako ya moja kwa moja kwenda sokoni.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {links.map((link) => {
                      const shareUrl = `${window.location.origin}/soko/${link.slug_code}`;
                      return (
                        <div
                          key={link.id}
                          className="rounded-xl border border-stone-200 bg-white p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-stone-900">
                              {link.title}{' '}
                              <span className="text-stone-500 font-normal">
                                ({link.utm_source} · {link.clicks_count} waliogusa)
                              </span>
                            </p>
                            <p className="text-xs font-mono-num text-emerald-900 truncate mt-0.5">{shareUrl}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleCopyLink(link)}
                              className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-100 cursor-pointer"
                            >
                              {copiedId === link.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-700" />
                                  <span className="text-emerald-700">Imenakiliwa</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>Nakili Link</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLink(link.id)}
                              className="rounded-lg border border-red-200 p-1.5 text-red-700 hover:bg-red-50 cursor-pointer"
                              title="Futa link"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : mode === 'verify' ? (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 flex items-start gap-3">
                <MailCheck className="h-5 w-5 text-[#14532D] shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-stone-700 space-y-1">
                  <p className="font-semibold text-stone-900">Uthibitisho wa Usalama wa Akaunti (Email Code)</p>
                  <p>
                    Ingiza code yenye tarakimu 6 iliyotumwa kwenye email{' '}
                    <span className="font-semibold text-stone-900">{otpEmail}</span>.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Code ya Tarakimu 6 *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Mfano: 482910"
                  className="w-full rounded-lg border border-stone-300 px-4 py-3 text-center text-2xl font-mono-num tracking-[0.4em] font-semibold"
                />
              </div>

              <button
                type="submit"
                disabled={busy || otpCode.length !== 6}
                style={{ backgroundColor: primaryColor }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                <KeyRound className="h-4 w-4" />
                <span>{busy ? 'Inathibitisha...' : 'Thibitisha Code & Ingia'}</span>
              </button>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResendOtp}
                  className="font-semibold text-emerald-800 hover:underline cursor-pointer"
                >
                  Tuma Tena Code Kwenye Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className="text-stone-600 hover:underline cursor-pointer"
                >
                  Badilisha Email
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex gap-1 rounded-lg bg-stone-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setPassword('');
                    setConfirmPassword('');
                    setError('');
                    setInfo('');
                  }}
                  className={`flex-1 rounded-md py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                    mode === 'register' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                  }`}
                >
                  Jisajili (Akaunti Mpya)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setPassword('');
                    setHasTypedLoginPassword(false);
                    setLoginPassUnlocked(false);
                    setError('');
                    setInfo('');
                  }}
                  className={`flex-1 rounded-md py-2 text-xs sm:text-sm font-semibold cursor-pointer ${
                    mode === 'login' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600'
                  }`}
                >
                  Ingia (Login)
                </button>
              </div>

              {mode === 'register' ? (
                <form onSubmit={handleRegister} autoComplete="off" className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Jina Kamili *</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Jina lako kamili"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Email (Kwa Code ya Usalama) *</label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="jina@example.com"
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Namba ya Simu / WhatsApp</label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="07XXXXXXXX"
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-mono-num"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Nenosiri (Angalau herufi 6) *</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-stone-700 mb-1">Hakiki Nenosiri *</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    style={{ backgroundColor: primaryColor }}
                    className="w-full rounded-lg px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Inatuma Code Kwenye Email...' : 'Jisajili & Pata Code ya Email'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleLogin} autoComplete="off" className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      name="portal_login_email"
                      autoComplete="off"
                      readOnly={!loginEmailUnlocked}
                      onFocus={() => setLoginEmailUnlocked(true)}
                      onMouseDown={() => setLoginEmailUnlocked(true)}
                      onTouchStart={() => setLoginEmailUnlocked(true)}
                      value={email}
                      onChange={(e) => {
                        if (!loginEmailUnlocked) return;
                        setEmail(e.target.value);
                      }}
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Andika Nenosiri Lako *</label>
                    <input
                      type="password"
                      required
                      name="portal_manual_password"
                      autoComplete="new-password"
                      readOnly={!loginPassUnlocked}
                      onFocus={() => setLoginPassUnlocked(true)}
                      onMouseDown={() => setLoginPassUnlocked(true)}
                      onTouchStart={() => setLoginPassUnlocked(true)}
                      value={password}
                      onChange={(e) => {
                        if (!loginPassUnlocked) {
                          setPassword('');
                          setHasTypedLoginPassword(false);
                          return;
                        }
                        setPassword(e.target.value);
                        setHasTypedLoginPassword(e.target.value.length > 0);
                      }}
                      placeholder="Andika nenosiri kwa mkono"
                      className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    style={{ backgroundColor: primaryColor }}
                    className="w-full rounded-lg px-5 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Inaingia...' : 'Ingia Kwenye Akaunti'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
