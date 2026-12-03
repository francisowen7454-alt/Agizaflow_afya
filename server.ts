import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import express from 'express';
import type { Request, Response } from 'express';
import compression from 'compression';
import multer from 'multer';
import { db, EVIDENCE_DIR, initDatabase, MEDIA_DIR } from './server/db.ts';
import {
  type AuthenticatedRequest,
  type CustomerAuthenticatedRequest,
  createSessionForAdmin,
  createSessionForCustomer,
  hasAnyAdminUser,
  hashPassword,
  hashSessionToken,
  isEnvPasscodeConfigured,
  requireAdminAuth,
  requireCustomerAuth,
  revokeCustomerSessionToken,
  revokeSessionToken,
  verifyEnvPasscode,
  verifyPassword,
} from './server/auth.ts';
import { hashOtpCode, issueAndSendEmailVerificationCode } from './server/email.ts';
import {
  dispatchAdminWhatsAppNotification,
  dispatchCustomerNotification,
  getEffectiveAdminWhatsAppNumber,
} from './server/whatsapp.ts';
import {
  ensureVapidKeys,
  getAppSigningSecret,
  recordAndBroadcastAdminAlert,
  registerAdminSseClient,
} from './server/push.ts';

initDatabase();
ensureVapidKeys();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(
  compression({
    filter: (req, res) => {
      if (req.path.startsWith('/api/admin/events')) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);

app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

const configuredOrigins = new Set(
  [
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
    process.env.APP_URL || '',
  ]
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o && o !== 'MY_APP_URL')
);

// Baseline security headers & explicit-origin CORS (never wildcard on authenticated routes)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const reqOrigin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  if (reqOrigin && configuredOrigins.has(reqOrigin)) {
    res.setHeader('Access-Control-Allow-Origin', reqOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const uploadTestimonialMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function detectImageType(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: '.webp', mime: 'image/webp' };
  }
  // GIF: GIF87a / GIF89a
  const gifSig = buffer.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { ext: '.gif', mime: 'image/gif' };
  }
  // AVIF: ....ftypavif / ....ftypavis / compatible brand avif
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const ftypHeader = buffer.subarray(8, Math.min(buffer.length, 32)).toString('ascii');
    if (ftypHeader.includes('avif') || ftypHeader.includes('avis')) {
      return { ext: '.avif', mime: 'image/avif' };
    }
  }
  // BMP: BM
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return { ext: '.bmp', mime: 'image/bmp' };
  }
  // TIFF: II*\0 or MM\0*
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
    (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
  ) {
    return { ext: '.tiff', mime: 'image/tiff' };
  }
  return null;
}

function detectTestimonialMediaType(
  buffer: Buffer,
  hintedType?: string
): { mediaType: 'image' | 'video' | 'audio'; ext: string; mime: string } | null {
  const img = detectImageType(buffer);
  if (img) return { mediaType: 'image', ...img };
  if (buffer.length < 12) return null;

  // WebM / Matroska: 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { mediaType: 'video', ext: '.webm', mime: 'video/webm' };
  }

  // WAV: RIFF....WAVE
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return { mediaType: 'audio', ext: '.wav', mime: 'audio/wav' };
  }

  // OGG: OggS
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return { mediaType: 'audio', ext: '.ogg', mime: 'audio/ogg' };
  }

  // MP3: ID3 or MPEG sync word (FF FB / FF F3 / FF F2 / FF E3)
  if (
    buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return { mediaType: 'audio', ext: '.mp3', mime: 'audio/mpeg' };
  }

  // MP4 / MOV / M4A: ....ftyp
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand.startsWith('M4A') || hintedType === 'audio') {
      return { mediaType: 'audio', ext: '.m4a', mime: 'audio/mp4' };
    }
    if (brand.startsWith('qt')) {
      return { mediaType: 'video', ext: '.mov', mime: 'video/quicktime' };
    }
    return { mediaType: 'video', ext: '.mp4', mime: 'video/mp4' };
  }

  return null;
}

function sanitizeSafeMediaUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/src/assets/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

function slugifyText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function resolveSafePath(baseDir: string, filename: string): string | null {
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    return null;
  }
  const resolved = path.resolve(baseDir, filename);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function getAppBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') return envUrl.replace(/\/$/, '');
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function generateOrderNumber(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `AGZ-${y}${m}${d}-${rand}`;
}

function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 5) return '***';
  return `${clean.slice(0, 4)}****${clean.slice(-3)}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function signEvidenceId(evidenceId: number): string {
  return crypto
    .createHmac('sha256', getAppSigningSecret())
    .update(String(evidenceId))
    .digest('hex');
}

function verifyEvidenceSignature(evidenceId: number, sig: string): boolean {
  if (!sig || !/^[a-f0-9]{64}$/i.test(sig)) return false;
  const expected = signEvidenceId(evidenceId);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(sig, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// ============================================================
// PUBLIC & LOCATION ENDPOINTS
// ============================================================

let cachedPublicBootstrap: { data: ReturnType<typeof queryPublicBootstrapData>; expiresAt: number } | null = null;
let cachedAdminStatus: { data: { needsSetup: boolean; envConfigured: boolean; hasAdmin: boolean }; expiresAt: number } | null = null;
const CACHE_TTL_MS = 2000;

export function invalidateServerReadCache(): void {
  cachedPublicBootstrap = null;
  cachedAdminStatus = null;
}

function getAdminStatusSnapshot() {
  const now = Date.now();
  if (cachedAdminStatus && cachedAdminStatus.expiresAt > now) {
    return cachedAdminStatus.data;
  }
  const hasAdmin = hasAnyAdminUser();
  const envConfigured = isEnvPasscodeConfigured();
  const snapshot = {
    needsSetup: !hasAdmin && !envConfigured,
    envConfigured,
    hasAdmin,
  };
  cachedAdminStatus = { data: snapshot, expiresAt: now + CACHE_TTL_MS };
  return snapshot;
}

function queryPublicBootstrapData() {
  const websiteRaw = db.prepare('SELECT * FROM website_settings WHERE id = 1').get() as
    | Record<string, unknown>
    | undefined;
  const website = websiteRaw
    ? { ...websiteRaw, whatsapp_chat_phone: getEffectiveAdminWhatsAppNumber() }
    : websiteRaw;
  const delivery = db
    .prepare(
      `SELECT domestic_delivery_enabled, international_delivery_enabled, pickup_enabled,
              pickup_hub_label, pickup_instructions, default_fee_note
       FROM delivery_settings WHERE id = 1`
    )
    .get();
  const products = db.prepare('SELECT * FROM products WHERE archived = 0 ORDER BY id ASC').all();
  const product = products[0] || null;
  const packages = db
    .prepare('SELECT * FROM packages WHERE active = 1 AND archived = 0 ORDER BY sort_order ASC, id ASC')
    .all();
  const paymentMethods = db
    .prepare(
      `SELECT id, provider_name, method_type, account_number, account_holder_name,
              bank_name, bank_branch, instructions, reference_required
       FROM payment_methods WHERE active = 1 ORDER BY sort_order ASC, id ASC`
    )
    .all();
  const testimonials = db
    .prepare('SELECT * FROM testimonials WHERE active = 1 ORDER BY sort_order ASC, id DESC')
    .all();

  return {
    website,
    delivery,
    product,
    products,
    packages,
    paymentMethods,
    testimonials,
  };
}

function getPublicBootstrapData() {
  const now = Date.now();
  if (cachedPublicBootstrap && cachedPublicBootstrap.expiresAt > now) {
    return cachedPublicBootstrap.data;
  }
  const data = queryPublicBootstrapData();
  cachedPublicBootstrap = { data, expiresAt: now + CACHE_TTL_MS };
  return data;
}

app.get('/api/public/bootstrap', (_req, res) => {
  res.json(getPublicBootstrapData());
});

app.get('/api/public/evidence-image/:id', (req, res) => {
  const evidenceId = Number(req.params.id);
  const sig = String(req.query.sig || '').trim();
  if (!Number.isInteger(evidenceId) || evidenceId <= 0 || !verifyEvidenceSignature(evidenceId, sig)) {
    res.status(401).json({ error: 'Kiungo cha picha hakijahakikiwa au si sahihi.' });
    return;
  }

  const ev = db
    .prepare('SELECT file_name, mime_type FROM payment_evidence WHERE id = ?')
    .get(evidenceId) as { file_name: string; mime_type: string } | undefined;

  if (!ev) {
    res.status(404).json({ error: 'Picha haikupatikana.' });
    return;
  }

  const filePath = resolveSafePath(EVIDENCE_DIR, ev.file_name);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Faili la picha halikupatikana.' });
    return;
  }

  res.setHeader('Content-Type', ev.mime_type);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.sendFile(filePath);
});

app.post('/api/public/campaign-hit', (req, res) => {
  const slugCode = String(req.body?.code || '').trim().toLowerCase();
  if (!slugCode) {
    res.status(400).json({ error: 'Missing campaign code' });
    return;
  }
  const link = db
    .prepare('SELECT id, title, slug_code, target_path, utm_source, utm_medium, utm_campaign FROM campaign_links WHERE slug_code = ?')
    .get(slugCode) as
    | {
        id: number;
        title: string;
        slug_code: string;
        target_path: string;
        utm_source: string;
        utm_medium: string;
        utm_campaign: string;
      }
    | undefined;

  if (!link) {
    res.status(404).json({ error: 'Link ya tangazo haikupatikana' });
    return;
  }

  db.prepare('UPDATE campaign_links SET clicks_count = clicks_count + 1 WHERE id = ?').run(link.id);
  res.json({
    ok: true,
    targetPath: link.target_path || '/',
    utmSource: link.utm_source || link.slug_code,
    utmMedium: link.utm_medium || 'ad_link',
    utmCampaign: link.utm_campaign || link.title,
  });
});

app.get('/api/locations/tanzania', (_req, res) => {
  const regions = db.prepare('SELECT id, code, name, zone FROM regions ORDER BY name ASC').all() as Array<{
    id: number;
    code: string;
    name: string;
    zone: string;
  }>;
  const districts = db
    .prepare('SELECT id, region_id, name FROM districts ORDER BY name ASC')
    .all() as Array<{ id: number; region_id: number; name: string }>;

  const byRegion = new Map<number, string[]>();
  for (const d of districts) {
    const arr = byRegion.get(d.region_id) || [];
    arr.push(d.name);
    byRegion.set(d.region_id, arr);
  }

  res.json({
    regions: regions.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      zone: r.zone,
      districts: byRegion.get(r.id) || [],
    })),
  });
});

app.get('/api/locations/countries', (_req, res) => {
  const countries = db
    .prepare("SELECT iso_code, name, phone_code FROM countries WHERE enabled = 1 AND iso_code != 'TZ' ORDER BY name ASC")
    .all();
  res.json({ countries });
});

let geoModulePromise: Promise<typeof import('country-state-city')> | null = null;
function getGeoModule() {
  if (!geoModulePromise) {
    geoModulePromise = import('country-state-city');
  }
  return geoModulePromise;
}

app.get('/api/locations/states/:countryCode', async (req, res) => {
  const { State } = await getGeoModule();
  const code = String(req.params.countryCode || '').toUpperCase().slice(0, 3);
  const states = State.getStatesOfCountry(code).map((s) => ({
    isoCode: s.isoCode,
    name: s.name,
  }));
  res.json({ states });
});

app.get('/api/locations/cities/:countryCode/:stateCode', async (req, res) => {
  const { City } = await getGeoModule();
  const countryCode = String(req.params.countryCode || '').toUpperCase().slice(0, 3);
  const stateCode = String(req.params.stateCode || '');
  const cities =
    stateCode && stateCode !== 'NONE'
      ? City.getCitiesOfState(countryCode, stateCode).map((c) => c.name)
      : (City.getCitiesOfCountry(countryCode) || []).slice(0, 300).map((c) => c.name);
  res.json({ cities: Array.from(new Set(cities)) });
});

app.get('/api/public/transport-options', (req, res) => {
  const scope = req.query.scope === 'international' ? 'international' : 'domestic';
  const region = String(req.query.region || '').trim();
  const countryCode = String(req.query.countryCode || '').trim().toUpperCase();

  const providers = db
    .prepare(
      `SELECT id, name, provider_type, scope, coverage_json, contact_phone, contact_info,
              fee_type, fixed_fee_tzs, fee_notes
       FROM transport_companies
       WHERE enabled = 1 AND scope = ?
       ORDER BY name ASC`
    )
    .all(scope) as Array<{
    id: number;
    name: string;
    provider_type: string;
    scope: 'domestic' | 'international';
    coverage_json: string;
    contact_phone: string;
    contact_info: string;
    fee_type: 'fixed' | 'quote';
    fixed_fee_tzs: number | null;
    fee_notes: string;
  }>;

  const matching = providers.filter((p) => {
    let coverage: string[] = [];
    try {
      coverage = JSON.parse(p.coverage_json || '[]');
    } catch {
      coverage = [];
    }
    if (coverage.includes('ALL')) return true;
    if (scope === 'domestic' && region) {
      return coverage.some((c) => c.toLowerCase() === region.toLowerCase());
    }
    if (scope === 'international' && countryCode) {
      return coverage.some((c) => c.toUpperCase() === countryCode);
    }
    return false;
  });

  res.json({ providers: matching });
});

app.get('/api/media/:filename', (req, res) => {
  const filePath = resolveSafePath(MEDIA_DIR, String(req.params.filename || ''));
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Media not found' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(filePath, { dotfiles: 'deny' }, (err) => {
    if (err && !res.headersSent) {
      res.status(500).json({ error: 'Imeshindwa kufungua faili la media.' });
    }
  });
});

// ============================================================
// CUSTOMER ACCOUNTS, GOOGLE OAUTH, EMAIL OTP & AD LINKS
// ============================================================

function getBusinessName(): string {
  const row = db.prepare('SELECT business_name FROM website_settings WHERE id = 1').get() as
    | { business_name: string }
    | undefined;
  return row?.business_name || 'AgizaFlow Botanicals';
}

app.post('/api/auth/customer/register', async (req, res) => {
  try {
    const fullName = String(req.body?.fullName || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const phone = String(req.body?.phone || '').trim();
    const whatsappPhone = String(req.body?.whatsappPhone || phone).trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (fullName.length < 2 || !email.includes('@') || password.length < 6) {
      res.status(400).json({
        error: 'Jaza jina kamili, email sahihi na nenosiri lenye angalau herufi 6.',
      });
      return;
    }

    if (password !== confirmPassword) {
      res.status(400).json({
        error: 'Nenosiri na uhakiki wa nenosiri havifanani.',
      });
      return;
    }

    const existing = db
      .prepare('SELECT id, email_verified, auth_provider FROM user_accounts WHERE email = ?')
      .get(email) as { id: number; email_verified: number; auth_provider: string } | undefined;

    if (existing && existing.email_verified) {
      res.status(409).json({
        error: 'Email hii tayari imeshasajiliwa na kuthibitishwa. Tafadhali tumia sehemu ya Ingia (Login).',
      });
      return;
    }

    const passwordHash = hashPassword(password);
    let userId: number;
    if (existing) {
      userId = existing.id;
      db.prepare(
        `UPDATE user_accounts
         SET full_name = ?, phone = ?, whatsapp_phone = ?, password_hash = ?, auth_provider = 'email', updated_at = datetime('now')
         WHERE id = ?`
      ).run(fullName, phone, whatsappPhone, passwordHash, userId);
    } else {
      const insert = db
        .prepare(
          `INSERT INTO user_accounts (full_name, email, phone, whatsapp_phone, password_hash, auth_provider, email_verified)
           VALUES (?, ?, ?, ?, ?, 'email', 0)`
        )
        .run(fullName, email, phone, whatsappPhone, passwordHash);
      userId = Number(insert.lastInsertRowid);
    }

    const otpResult = await issueAndSendEmailVerificationCode({
      userId,
      email,
      fullName,
      businessName: getBusinessName(),
    });

    if (!otpResult.delivered) {
      res.status(422).json({
        error: otpResult.detail,
        emailConfigured: otpResult.provider !== 'not_configured',
      });
      return;
    }

    res.status(201).json({
      ok: true,
      pendingVerification: true,
      email,
      detail: otpResult.detail,
    });
  } catch (err) {
    console.error('Customer register error:', err);
    res.status(500).json({ error: 'Hitilafu ya mfumo wakati wa kujisajili.' });
  }
});

app.post('/api/auth/customer/login', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    const user = db
      .prepare('SELECT * FROM user_accounts WHERE email = ?')
      .get(email) as
      | {
          id: number;
          full_name: string;
          email: string;
          phone: string;
          whatsapp_phone: string;
          password_hash: string;
          auth_provider: 'email' | 'google';
          email_verified: number;
        }
      | undefined;

    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Email au nenosiri si sahihi.' });
      return;
    }

    if (!user.email_verified) {
      const otpResult = await issueAndSendEmailVerificationCode({
        userId: user.id,
        email: user.email,
        fullName: user.full_name,
        businessName: getBusinessName(),
      });
      if (!otpResult.delivered) {
        res.status(422).json({ error: otpResult.detail });
        return;
      }
      res.json({
        ok: true,
        pendingVerification: true,
        email: user.email,
        detail: otpResult.detail,
      });
      return;
    }

    const session = createSessionForCustomer(user.id);
    res.json({
      ok: true,
      token: session.token,
      expiresAt: session.expiresAt,
      user: {
        id: user.id,
        fullName: user.full_name,
        email: user.email,
        phone: user.phone,
        whatsappPhone: user.whatsapp_phone,
        authProvider: user.auth_provider,
        emailVerified: true,
      },
    });
  } catch (err) {
    console.error('Customer login error:', err);
    res.status(500).json({ error: 'Hitilafu ya mfumo wakati wa kuingia.' });
  }
});

app.post('/api/auth/customer/verify-email-code', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();

  if (!email || !/^\d{6}$/.test(code)) {
    res.status(400).json({ error: 'Weka email sahihi na code yenye tarakimu 6.' });
    return;
  }

  const user = db.prepare('SELECT * FROM user_accounts WHERE email = ?').get(email) as
    | {
        id: number;
        full_name: string;
        email: string;
        phone: string;
        whatsapp_phone: string;
        auth_provider: 'email' | 'google';
      }
    | undefined;

  if (!user) {
    res.status(404).json({ error: 'Akaunti haijapatikana.' });
    return;
  }

  const otp = db
    .prepare(
      `SELECT * FROM email_verification_codes
       WHERE user_id = ? AND email = ? AND consumed_at IS NULL
       ORDER BY id DESC LIMIT 1`
    )
    .get(user.id, email) as
    | { id: number; code_hash: string; attempts: number; expires_at: string }
    | undefined;

  if (!otp) {
    res.status(400).json({ error: 'Hakuna code inayotumika kwa sasa. Bonyeza Tuma Tena Code.' });
    return;
  }

  if (new Date(otp.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Code hii imeisha muda wake. Bonyeza Tuma Tena Code kupata mpya.' });
    return;
  }

  if (otp.attempts >= 5) {
    res.status(429).json({ error: 'Umejaribu mara nyingi kimakosa. Omba code mpya.' });
    return;
  }

  const candidateHash = hashOtpCode(email, code);
  const a = Buffer.from(candidateHash, 'hex');
  const b = Buffer.from(otp.code_hash, 'hex');
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);

  if (!valid) {
    db.prepare('UPDATE email_verification_codes SET attempts = attempts + 1 WHERE id = ?').run(otp.id);
    res.status(400).json({ error: 'Code uliyoingiza si sahihi. Hakiki email yako na ujaribu tena.' });
    return;
  }

  db.transaction(() => {
    db.prepare("UPDATE email_verification_codes SET consumed_at = datetime('now') WHERE id = ?").run(otp.id);
    db.prepare("UPDATE user_accounts SET email_verified = 1, updated_at = datetime('now') WHERE id = ?").run(user.id);
  })();

  const session = createSessionForCustomer(user.id);
  res.json({
    ok: true,
    token: session.token,
    expiresAt: session.expiresAt,
    user: {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      phone: user.phone,
      whatsappPhone: user.whatsapp_phone,
      authProvider: user.auth_provider,
      emailVerified: true,
    },
  });
});

app.post('/api/auth/customer/resend-code', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT id, full_name, email FROM user_accounts WHERE email = ?').get(email) as
    | { id: number; full_name: string; email: string }
    | undefined;

  if (!user) {
    res.status(404).json({ error: 'Akaunti yenye email hii haikupatikana.' });
    return;
  }

  const latest = db
    .prepare('SELECT created_at FROM email_verification_codes WHERE user_id = ? ORDER BY id DESC LIMIT 1')
    .get(user.id) as { created_at: string } | undefined;

  if (latest) {
    const createdMs = new Date(`${latest.created_at}Z`).getTime();
    if (!Number.isNaN(createdMs) && Date.now() - createdMs < 25000) {
      res.status(429).json({ error: 'Tafadhali subiri sekunde 25 kabla ya kuomba code nyingine.' });
      return;
    }
  }

  const otpResult = await issueAndSendEmailVerificationCode({
    userId: user.id,
    email: user.email,
    fullName: user.full_name,
    businessName: getBusinessName(),
  });

  if (!otpResult.delivered) {
    res.status(422).json({ error: otpResult.detail });
    return;
  }

  res.json({ ok: true, detail: otpResult.detail });
});

app.get('/api/auth/customer/me', requireCustomerAuth, (req: CustomerAuthenticatedRequest, res) => {
  res.json({ user: req.customerUser });
});

app.post('/api/auth/customer/logout', requireCustomerAuth, (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (token) revokeCustomerSessionToken(token);
  res.json({ ok: true });
});

app.get('/api/customer/campaign-links', requireCustomerAuth, (req: CustomerAuthenticatedRequest, res) => {
  const links = db
    .prepare('SELECT * FROM campaign_links WHERE user_id = ? ORDER BY id DESC')
    .all(req.customerUser!.id);
  res.json({ links });
});

app.post('/api/customer/campaign-links', requireCustomerAuth, (req: CustomerAuthenticatedRequest, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 100);
  const rawTarget = String(req.body?.targetPath || '/').trim();
  const targetPath = rawTarget.startsWith('/package/') ? rawTarget : '/';
  const utmSource = String(req.body?.utmSource || 'tangazo').trim().slice(0, 60);
  const utmMedium = String(req.body?.utmMedium || 'social').trim().slice(0, 60);
  const utmCampaign = String(req.body?.utmCampaign || title || 'soko').trim().slice(0, 80);

  if (title.length < 2) {
    res.status(400).json({ error: 'Andika jina la tangazo (angalau herufi 2).' });
    return;
  }

  const baseSlug = slugifyText(title).slice(0, 18) || 'soko';
  const slugCode = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

  const insert = db
    .prepare(
      `INSERT INTO campaign_links (user_id, title, slug_code, target_path, utm_source, utm_medium, utm_campaign)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.customerUser!.id, title, slugCode, targetPath, utmSource, utmMedium, utmCampaign);

  const created = db.prepare('SELECT * FROM campaign_links WHERE id = ?').get(Number(insert.lastInsertRowid));
  res.status(201).json({ link: created });
});

app.delete('/api/customer/campaign-links/:id', requireCustomerAuth, (req: CustomerAuthenticatedRequest, res) => {
  db.prepare('DELETE FROM campaign_links WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.customerUser!.id
  );
  res.json({ ok: true });
});

// ============================================================
// CUSTOMER ORDER CREATION, PAYMENT & EVIDENCE UPLOAD
// ============================================================

app.post('/api/public/orders', async (req, res) => {
  try {
    const body = req.body || {};
    const idempotencyKey = String(body.idempotencyKey || '').trim();
    if (!idempotencyKey || idempotencyKey.length < 8) {
      res.status(400).json({ error: 'Missing valid order submission reference.' });
      return;
    }

    // Prevent duplicate orders on double-click / retries
    const existingOrder = db
      .prepare('SELECT order_number, tracking_token FROM orders WHERE idempotency_key = ?')
      .get(idempotencyKey) as { order_number: string; tracking_token: string } | undefined;

    if (existingOrder) {
      const full = db.prepare('SELECT * FROM orders WHERE order_number = ?').get(existingOrder.order_number);
      res.status(200).json({ order: full, deduplicated: true });
      return;
    }

    const packageId = Number(body.packageId);
    const pkg = db
      .prepare('SELECT id, name, price_tzs, active FROM packages WHERE id = ?')
      .get(packageId) as { id: number; name: string; price_tzs: number; active: number } | undefined;

    if (!pkg || !pkg.active) {
      res.status(400).json({ error: 'Kifurushi kilichochaguliwa hakipo au hakipatikani kwa sasa.' });
      return;
    }

    const fullName = String(body.fullName || '').trim();
    const phone = String(body.phone || '').trim();
    const whatsappPhone = String(body.whatsappPhone || phone).trim();
    const altPhone = String(body.altPhone || '').trim();
    const email = String(body.email || '').trim();

    if (fullName.length < 2 || phone.length < 7) {
      res.status(400).json({ error: 'Tafadhali jaza jina kamili na namba ya simu sahihi.' });
      return;
    }
    if (whatsappPhone.length < 7) {
      res.status(400).json({ error: 'Tafadhali jaza namba sahihi ya WhatsApp.' });
      return;
    }

    const locationScope = body.locationScope === 'international' ? 'international' : 'tanzania';
    let countryCode = 'TZ';
    let countryName = 'Tanzania';
    let regionName = '';
    let districtName = '';
    let stateProvince = '';
    let city = '';
    let postalCode = '';
    const specificLocation = String(body.specificLocation || '').trim();

    if (locationScope === 'tanzania') {
      regionName = String(body.regionName || '').trim();
      districtName = String(body.districtName || '').trim();

      const validDistrict = db
        .prepare(
          `SELECT r.name as rname, d.name as dname
           FROM districts d
           JOIN regions r ON r.id = d.region_id
           WHERE r.name = ? AND d.name = ?`
        )
        .get(regionName, districtName) as { rname: string; dname: string } | undefined;

      if (!validDistrict) {
        res.status(400).json({ error: 'Tafadhali chagua Mkoa na Wilaya halali za Tanzania.' });
        return;
      }
      if (specificLocation.length < 2) {
        res.status(400).json({ error: 'Tafadhali eleza mahali husika pa kupelekewa mzigo.' });
        return;
      }
    } else {
      countryCode = String(body.countryCode || '').trim().toUpperCase();
      const countryRow = db
        .prepare('SELECT iso_code, name FROM countries WHERE iso_code = ? AND enabled = 1')
        .get(countryCode) as { iso_code: string; name: string } | undefined;
      if (!countryRow) {
        res.status(400).json({ error: 'Tafadhali chagua nchi inayokubaliwa na mfumo.' });
        return;
      }
      countryName = countryRow.name;
      stateProvince = String(body.stateProvince || '').trim();
      city = String(body.city || '').trim();
      postalCode = String(body.postalCode || '').trim();
      if (city.length < 2 || specificLocation.length < 2) {
        res.status(400).json({ error: 'Tafadhali jaza mji na anwani kamili ya kupokelea mzigo.' });
        return;
      }
    }

    const fulfillmentMethod = body.fulfillmentMethod === 'pickup' ? 'pickup' : 'delivery';
    const deliverySettings = db
      .prepare('SELECT * FROM delivery_settings WHERE id = 1')
      .get() as {
      domestic_delivery_enabled: number;
      international_delivery_enabled: number;
      pickup_enabled: number;
      pickup_hub_label: string;
    };

    if (fulfillmentMethod === 'pickup' && !deliverySettings.pickup_enabled) {
      res.status(400).json({ error: 'Huduma ya kuchukua mwenyewe (Pickup) haipatikani kwa sasa.' });
      return;
    }

    let transportCompanyId: number | null = null;
    let transportCompanyName = '';
    let pickupCollectorType: 'self' | 'other' | null = null;
    let collectorName = '';
    let collectorPhone = '';
    let pickupLocationChoice = '';

    // Server-side delivery fee calculation
    let deliveryFeeTzs: number | null = null;
    let deliveryFeePending = 1;

    if (fulfillmentMethod === 'delivery') {
      const requestedProviderId = body.transportCompanyId ? Number(body.transportCompanyId) : null;
      if (requestedProviderId) {
        const expectedScope = locationScope === 'international' ? 'international' : 'domestic';
        const provider = db
          .prepare('SELECT * FROM transport_companies WHERE id = ? AND enabled = 1 AND scope = ?')
          .get(requestedProviderId, expectedScope) as
          | {
              id: number;
              name: string;
              fee_type: 'fixed' | 'quote';
              fixed_fee_tzs: number | null;
            }
          | undefined;

        if (!provider) {
          res.status(400).json({ error: 'Kampuni ya usafirishaji uliyochagua haipatikani kwa eneo hili.' });
          return;
        }
        transportCompanyId = provider.id;
        transportCompanyName = provider.name;
        if (provider.fee_type === 'fixed' && provider.fixed_fee_tzs !== null) {
          deliveryFeeTzs = provider.fixed_fee_tzs;
          deliveryFeePending = 0;
        }
      } else {
        const customTransportName = String(body.customTransportName || '').trim().slice(0, 120);
        transportCompanyName = customTransportName
          ? `${customTransportName} (Chaguo la Mteja)`
          : 'Usafiri Utakaothibitishwa na Muuzaji (Seller-Coordinated)';
      }
    } else {
      deliveryFeeTzs = 0;
      deliveryFeePending = 0;
      pickupCollectorType = body.pickupCollectorType === 'other' ? 'other' : 'self';
      pickupLocationChoice = String(body.pickupLocationChoice || deliverySettings.pickup_hub_label).trim();
      if (pickupCollectorType === 'other') {
        collectorName = String(body.collectorName || '').trim();
        collectorPhone = String(body.collectorPhone || '').trim();
        if (collectorName.length < 2 || collectorPhone.length < 7) {
          res.status(400).json({ error: 'Tafadhali jaza jina na simu ya mtu atakayekuja kuchukua mzigo.' });
          return;
        }
      } else {
        collectorName = fullName;
        collectorPhone = phone;
      }
    }

    const totalPayableTzs = pkg.price_tzs + (deliveryFeeTzs || 0);
    const orderNumber = generateOrderNumber();
    const trackingToken = crypto.randomBytes(12).toString('hex');

    let paymentMethodId: number | null = null;
    let paymentMethodName = '';
    if (body.paymentMethodId) {
      const pm = db
        .prepare('SELECT id, provider_name FROM payment_methods WHERE id = ? AND active = 1')
        .get(Number(body.paymentMethodId)) as { id: number; provider_name: string } | undefined;
      if (pm) {
        paymentMethodId = pm.id;
        paymentMethodName = pm.provider_name;
      }
    }

    const utmSource = String(body.utmSource || '').slice(0, 120);
    const utmMedium = String(body.utmMedium || '').slice(0, 120);
    const utmCampaign = String(body.utmCampaign || '').slice(0, 120);
    const utmContent = String(body.utmContent || '').slice(0, 120);
    const utmTerm = String(body.utmTerm || '').slice(0, 120);
    const landingPackageSlug = String(body.landingPackageSlug || '').slice(0, 120);
    const consentAnalytics = body.consentAnalytics ? 1 : 0;

    let createdOrderId = 0;
    const tx = db.transaction(() => {
      const existingCustomer = db
        .prepare('SELECT id FROM customers WHERE phone = ? LIMIT 1')
        .get(phone) as { id: number } | undefined;

      let customerId: number;
      if (existingCustomer) {
        customerId = existingCustomer.id;
        db.prepare(
          "UPDATE customers SET full_name = ?, whatsapp_phone = ?, alt_phone = ?, email = ?, updated_at = datetime('now') WHERE id = ?"
        ).run(fullName, whatsappPhone, altPhone, email, customerId);
      } else {
        const custRes = db
          .prepare('INSERT INTO customers (full_name, phone, whatsapp_phone, alt_phone, email) VALUES (?, ?, ?, ?, ?)')
          .run(fullName, phone, whatsappPhone, altPhone, email);
        customerId = Number(custRes.lastInsertRowid);
      }

      const orderRes = db
        .prepare(
          `INSERT INTO orders (
            order_number, tracking_token, idempotency_key, customer_id,
            location_scope, country_code, country_name, region_name, district_name,
            state_province, city, postal_code, specific_location,
            fulfillment_method, transport_company_id, transport_company_name,
            pickup_collector_type, collector_name, collector_phone, pickup_location_choice,
            package_id, package_name, package_price_tzs, delivery_fee_tzs, delivery_fee_pending, total_payable_tzs,
            payment_status, order_status, payment_method_id, payment_method_name,
            utm_source, utm_medium, utm_campaign, utm_content, utm_term, landing_package_slug, consent_analytics
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'AWAITING_PAYMENT', 'NEW', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderNumber,
          trackingToken,
          idempotencyKey,
          customerId,
          locationScope,
          countryCode,
          countryName,
          regionName,
          districtName,
          stateProvince,
          city,
          postalCode,
          specificLocation,
          fulfillmentMethod,
          transportCompanyId,
          transportCompanyName,
          pickupCollectorType,
          collectorName,
          collectorPhone,
          pickupLocationChoice,
          pkg.id,
          pkg.name,
          pkg.price_tzs,
          deliveryFeeTzs,
          deliveryFeePending,
          totalPayableTzs,
          paymentMethodId,
          paymentMethodName,
          utmSource,
          utmMedium,
          utmCampaign,
          utmContent,
          utmTerm,
          landingPackageSlug,
          consentAnalytics
        );

      createdOrderId = Number(orderRes.lastInsertRowid);

      db.prepare(
        `INSERT INTO order_items (order_id, package_id, package_name, unit_price_tzs, quantity, line_total_tzs)
         VALUES (?, ?, ?, ?, 1, ?)`
      ).run(createdOrderId, pkg.id, pkg.name, pkg.price_tzs, pkg.price_tzs);

      db.prepare(
        `INSERT INTO payment_verification_history (
          order_id, action, previous_payment_status, new_payment_status, previous_order_status, new_order_status, notes
        ) VALUES (?, 'ORDER_CREATED', 'NONE', 'AWAITING_PAYMENT', 'NONE', 'NEW', 'Order created by customer')`
      ).run(createdOrderId);
    });
    tx();

    const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(createdOrderId);
    const appBaseUrl = getAppBaseUrl(req);
    const destinationSummary =
      locationScope === 'tanzania'
        ? `${regionName}, ${districtName} — ${specificLocation}`
        : `${countryName}${stateProvince ? `, ${stateProvince}` : ''}, ${city} — ${specificLocation}`;
    const transportSummary =
      fulfillmentMethod === 'delivery'
        ? `Usafirishaji (Delivery) kupitia: ${transportCompanyName}`
        : `Kuchukua Mwenyewe (Pickup): ${pickupLocationChoice} (${pickupCollectorType === 'other' ? `Mchukuaji: ${collectorName} ${collectorPhone}` : 'Mwenyewe'})`;
    const feeSummary =
      deliveryFeeTzs !== null
        ? `TZS ${deliveryFeeTzs.toLocaleString('en-US')}`
        : 'Itathibitishwa na muuzaji';
    const trackUrl = `${appBaseUrl}/track?order=${orderNumber}&token=${trackingToken}`;

    // Customer WhatsApp notification with full order & transport details immediately upon placing order
    const customerNotification = await dispatchCustomerNotification({
      orderId: createdOrderId,
      orderNumber,
      customerPhone: whatsappPhone || phone,
      customerEmail: email,
      eventType: 'ORDER_RECEIVED',
      messageBody: [
        `Habari ${fullName}, oda yako namba ${orderNumber} imepokelewa!`,
        `Kifurushi: ${pkg.name} (TZS ${pkg.price_tzs.toLocaleString('en-US')})`,
        `Njia ya Mzigo: ${transportSummary}`,
        `Eneo la Kupokelea: ${destinationSummary}`,
        `Gharama ya Usafiri: ${feeSummary}`,
        `Jumla ya Sasa: TZS ${totalPayableTzs.toLocaleString('en-US')}`,
        `Fuatilia mzigo wako hapa: ${trackUrl}`,
      ].join('\n'),
    });

    // Optional new order admin WhatsApp if configured
    const waConfig = db.prepare('SELECT notify_on_new_order FROM whatsapp_config WHERE id = 1').get() as
      | { notify_on_new_order: number }
      | undefined;

    let whatsappAdminNotice = null;
    if (waConfig?.notify_on_new_order) {
      whatsappAdminNotice = await dispatchAdminWhatsAppNotification(
        {
          orderId: createdOrderId,
          orderNumber,
          customerName: fullName,
          customerPhone: phone,
          customerEmail: email,
          packageName: pkg.name,
          packagePriceTzs: pkg.price_tzs,
          paymentMethodName: paymentMethodName || 'Not Selected Yet',
          fulfillmentMethod,
          destinationRegionOrCountry: locationScope === 'tanzania' ? regionName : countryName,
          districtOrCity: locationScope === 'tanzania' ? districtName : city,
          transportCompanyName,
          collectorSummary:
            fulfillmentMethod === 'pickup'
              ? `${pickupCollectorType === 'other' ? 'Third-party' : 'Self'}: ${collectorName} (${collectorPhone})`
              : undefined,
          paymentStatus: 'AWAITING_PAYMENT',
          appBaseUrl,
        },
        'NEW_ORDER_CREATED'
      );
    }

    try {
      await recordAndBroadcastAdminAlert({
        orderId: createdOrderId,
        orderNumber,
        eventType: 'NEW_ORDER',
        title: `Oda Mpya: ${orderNumber}`,
        body: `${fullName} (${whatsappPhone || phone}) ameagiza ${pkg.name} — TZS ${totalPayableTzs.toLocaleString('en-US')}`,
        url: `/admin?order=${encodeURIComponent(orderNumber)}`,
      });
    } catch (alertErr) {
      console.error('Admin new-order alert dispatch error:', alertErr);
    }

    res.status(201).json({
      order: createdOrder,
      whatsappAdminNotice,
      customerNotification,
    });
  } catch (err) {
    console.error('Order creation error:', err);
    res.status(500).json({ error: 'Hitilafu ya mfumo wakati wa kutengeneza oda.' });
  }
});

app.patch('/api/public/orders/:orderNumber/payment-method', (req, res) => {
  const orderNumber = String(req.params.orderNumber || '').trim();
  const trackingToken = String(req.body?.trackingToken || '').trim();
  const paymentMethodId = Number(req.body?.paymentMethodId);

  const order = db
    .prepare('SELECT id, tracking_token FROM orders WHERE order_number = ?')
    .get(orderNumber) as { id: number; tracking_token: string } | undefined;

  if (!order || order.tracking_token !== trackingToken) {
    res.status(401).json({ error: 'Ruhusa imekataliwa kwa oda hii.' });
    return;
  }

  const pm = db
    .prepare('SELECT id, provider_name FROM payment_methods WHERE id = ? AND active = 1')
    .get(paymentMethodId) as { id: number; provider_name: string } | undefined;

  if (!pm) {
    res.status(400).json({ error: 'Njia ya malipo haipatikani.' });
    return;
  }

  db.prepare(
    "UPDATE orders SET payment_method_id = ?, payment_method_name = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(pm.id, pm.provider_name, order.id);

  res.json({ ok: true, paymentMethodName: pm.provider_name });
});

app.post('/api/public/orders/:orderNumber/evidence', (req, res) => {
  uploadMemory.single('screenshot')(req, res, async (uploadErr) => {
    if (uploadErr) {
      if (uploadErr instanceof multer.MulterError && uploadErr.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'Picha ni kubwa sana. Ukubwa wa juu ni 20MB.' });
        return;
      }
      res.status(400).json({ error: uploadErr?.message || 'Imeshindwa kupokea picha ya ushahidi.' });
      return;
    }
    try {
    const orderNumber = String(req.params.orderNumber || '').trim();
    const trackingToken = String(req.body?.trackingToken || '').trim();
    const payerName = String(req.body?.payerName || '').trim();
    const payerPhone = String(req.body?.payerPhone || '').trim();
    const transactionReference = String(req.body?.transactionReference || '').trim();
    const paymentMethodId = req.body?.paymentMethodId ? Number(req.body.paymentMethodId) : null;

    const order = db
      .prepare(
        `SELECT o.*, c.full_name as customer_name, c.phone as customer_phone, c.whatsapp_phone as customer_whatsapp_phone, c.email as customer_email
         FROM orders o JOIN customers c ON c.id = o.customer_id
         WHERE o.order_number = ?`
      )
      .get(orderNumber) as
      | (Record<string, unknown> & {
          id: number;
          tracking_token: string;
          payment_status: string;
          order_status: string;
          customer_name: string;
          customer_phone: string;
          customer_whatsapp_phone: string;
          customer_email: string;
          package_name: string;
          package_price_tzs: number;
          payment_method_name: string;
          fulfillment_method: 'delivery' | 'pickup';
          location_scope: string;
          region_name: string;
          country_name: string;
          district_name: string;
          city: string;
          transport_company_name: string;
          pickup_collector_type: string | null;
          collector_name: string;
          collector_phone: string;
        })
      | undefined;

    if (!order || order.tracking_token !== trackingToken) {
      res.status(401).json({ error: 'Uthibitisho wa oda haukuweza kuhakikiwa.' });
      return;
    }

    if (order.payment_status === 'VERIFIED_PAID' || order.order_status === 'CANCELLED') {
      res.status(400).json({ error: 'Oda hii tayari imeshahakikiwa au imefutwa.' });
      return;
    }

    if (payerName.length < 2 || payerPhone.length < 7) {
      res.status(400).json({ error: 'Tafadhali jaza jina kamili la mlipaji na namba ya simu iliyotumika kulipa.' });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Tafadhali pakia picha (screenshot) ya ushahidi wa malipo.' });
      return;
    }

    const detected = detectImageType(req.file.buffer);
    if (!detected) {
      res.status(400).json({ error: 'Aina ya faili haikubaliki. Pakia picha ya JPG, PNG, WEBP, GIF au AVIF.' });
      return;
    }

    let methodName = order.payment_method_name;
    let methodId = paymentMethodId;
    if (paymentMethodId) {
      const pm = db
        .prepare('SELECT id, provider_name, reference_required FROM payment_methods WHERE id = ? AND active = 1')
        .get(paymentMethodId) as { id: number; provider_name: string; reference_required: number } | undefined;
      if (pm) {
        methodName = pm.provider_name;
        methodId = pm.id;
        if (pm.reference_required && transactionReference.length < 3) {
          res.status(400).json({ error: 'Tafadhali ingiza namba ya kumbukumbu ya muamala (Transaction Reference).' });
          return;
        }
      }
    }

    const safeFileName = `${order.order_number}_${crypto.randomBytes(8).toString('hex')}${detected.ext}`;
    const targetPath = resolveSafePath(EVIDENCE_DIR, safeFileName);
    if (!targetPath) {
      res.status(500).json({ error: 'Hitilafu ya uhifadhi wa faili.' });
      return;
    }

    fs.writeFileSync(targetPath, req.file.buffer);

    const prevPaymentStatus = order.payment_status;
    const prevOrderStatus = order.order_status;

    let insertedEvidenceId = 0;
    const tx = db.transaction(() => {
      const evidenceInsert = db
        .prepare(
          `INSERT INTO payment_evidence (
            order_id, payer_name, payer_phone, transaction_reference, file_name, original_filename, mime_type, file_size, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')`
        )
        .run(
          order.id,
          payerName,
          payerPhone,
          transactionReference,
          safeFileName,
          req.file!.originalname.slice(0, 120),
          detected.mime,
          req.file!.size
        );
      insertedEvidenceId = Number(evidenceInsert.lastInsertRowid);

      db.prepare(
        `UPDATE orders
         SET payment_status = 'AWAITING_VERIFICATION',
             payment_method_id = COALESCE(?, payment_method_id),
             payment_method_name = ?,
             rejection_reason = '',
             more_info_request = '',
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(methodId, methodName, order.id);

      db.prepare(
        `INSERT INTO payment_verification_history (
          order_id, action, previous_payment_status, new_payment_status, previous_order_status, new_order_status, notes
        ) VALUES (?, 'EVIDENCE_SUBMITTED', ?, 'AWAITING_VERIFICATION', ?, ?, ?)`
      ).run(
        order.id,
        prevPaymentStatus,
        prevOrderStatus,
        prevOrderStatus,
        `Payer: ${payerName} (${payerPhone})${transactionReference ? ` | Ref: ${transactionReference}` : ''}`
      );
    });
    tx();

    const appBaseUrl = getAppBaseUrl(req);
    const evidenceImageUrl = `${appBaseUrl}/api/public/evidence-image/${insertedEvidenceId}?sig=${signEvidenceId(
      insertedEvidenceId
    )}`;

    const whatsappResult = await dispatchAdminWhatsAppNotification(
      {
        orderId: order.id,
        orderNumber,
        customerName: order.customer_name,
        customerPhone: order.customer_phone,
        customerEmail: order.customer_email,
        packageName: order.package_name,
        packagePriceTzs: order.package_price_tzs,
        paymentMethodName: methodName || 'Unspecified',
        payerName,
        payerPhone,
        transactionReference,
        evidenceImageUrl,
        fulfillmentMethod: order.fulfillment_method,
        destinationRegionOrCountry:
          order.location_scope === 'tanzania' ? order.region_name : order.country_name,
        districtOrCity: order.location_scope === 'tanzania' ? order.district_name : order.city,
        transportCompanyName: order.transport_company_name,
        collectorSummary:
          order.fulfillment_method === 'pickup'
            ? `${order.pickup_collector_type === 'other' ? 'Third-party' : 'Self'}: ${order.collector_name} (${order.collector_phone})`
            : undefined,
        paymentStatus: 'AWAITING_VERIFICATION',
        appBaseUrl,
      },
      'PAYMENT_EVIDENCE_SUBMITTED'
    );

    const destLabel =
      order.location_scope === 'tanzania'
        ? `${order.region_name}, ${order.district_name}`
        : `${order.country_name}, ${order.city}`;
    const transportLabel =
      order.fulfillment_method === 'delivery'
        ? order.transport_company_name || 'Usafiri utathibitishwa na muuzaji'
        : `Pickup (${order.collector_name || order.customer_name})`;
    const trackUrl = `${appBaseUrl}/track?order=${orderNumber}&token=${order.tracking_token}`;

    const customerNotification = await dispatchCustomerNotification({
      orderId: order.id,
      orderNumber,
      customerPhone: order.customer_whatsapp_phone || order.customer_phone,
      customerEmail: order.customer_email,
      eventType: 'PAYMENT_EVIDENCE_RECEIVED',
      messageBody: [
        `Asante ${order.customer_name}! Ushahidi wa malipo ya oda namba ${orderNumber} umepokelewa (Status: AWAITING VERIFICATION).`,
        `Kifurushi: ${order.package_name}`,
        `Usafiri: ${transportLabel}`,
        `Eneo: ${destLabel}`,
        `Fuatilia hapa: ${trackUrl}`,
      ].join('\n'),
    });

    try {
      await recordAndBroadcastAdminAlert({
        orderId: order.id,
        orderNumber,
        eventType: 'PAYMENT_EVIDENCE',
        title: `Ushahidi wa Malipo: ${orderNumber}`,
        body: `${payerName} (${payerPhone}) ametuma risiti${
          transactionReference ? ` (Ref: ${transactionReference})` : ''
        } kwa oda ${orderNumber}`,
        url: `/admin?order=${encodeURIComponent(orderNumber)}`,
      });
    } catch (alertErr) {
      console.error('Admin evidence alert dispatch error:', alertErr);
    }

    res.status(201).json({
      ok: true,
      paymentStatus: 'AWAITING_VERIFICATION',
      evidenceImageUrl,
      whatsappResult,
      customerNotification,
    });
  } catch (err) {
    console.error('Evidence upload error:', err);
    res.status(500).json({ error: 'Imeshindwa kupakia ushahidi wa malipo. Jaribu tena.' });
  }
  });
});

app.get('/api/public/orders/track', (req, res) => {
  const orderNumber = String(req.query.orderNumber || '').trim();
  const token = String(req.query.token || '').trim();

  if (!orderNumber || !token) {
    res.status(400).json({ error: 'Weka Namba ya Oda na Namba ya Siri ya Ufuatiliaji (Tracking Token).' });
    return;
  }

  const order = db
    .prepare(
      `SELECT o.*, c.full_name as customer_name, c.phone as customer_phone
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE o.order_number = ? AND o.tracking_token = ?`
    )
    .get(orderNumber, token) as
    | (Record<string, unknown> & {
        id: number;
        order_number: string;
        customer_name: string;
        customer_phone: string;
        package_name: string;
        package_price_tzs: number;
        delivery_fee_tzs: number | null;
        delivery_fee_pending: number;
        total_payable_tzs: number;
        payment_status: string;
        order_status: string;
        payment_method_name: string;
        fulfillment_method: string;
        location_scope: string;
        country_name: string;
        region_name: string;
        district_name: string;
        city: string;
        transport_company_name: string;
        pickup_location_choice: string;
        rejection_reason: string;
        more_info_request: string;
        created_at: string;
        updated_at: string;
      })
    | undefined;

  if (!order) {
    res.status(404).json({ error: 'Oda haikupatikana au tracking token si sahihi.' });
    return;
  }

  const history = db
    .prepare(
      `SELECT action, new_payment_status, new_order_status, notes, created_at
       FROM payment_verification_history
       WHERE order_id = ?
       ORDER BY id ASC`
    )
    .all(order.id);

  // Reveal private pickup address ONLY when payment verified or ready for pickup
  let privatePickupAddress: string | undefined;
  if (
    order.fulfillment_method === 'pickup' &&
    (order.payment_status === 'VERIFIED_PAID' || order.order_status === 'READY_FOR_PICKUP')
  ) {
    const ds = db.prepare('SELECT private_pickup_address FROM delivery_settings WHERE id = 1').get() as {
      private_pickup_address: string;
    };
    privatePickupAddress = ds?.private_pickup_address || undefined;
  }

  res.json({
    order: {
      orderNumber: order.order_number,
      customerName: order.customer_name,
      maskedPhone: maskPhone(order.customer_phone),
      packageName: order.package_name,
      packagePriceTzs: order.package_price_tzs,
      deliveryFeeTzs: order.delivery_fee_tzs,
      deliveryFeePending: Boolean(order.delivery_fee_pending),
      totalPayableTzs: order.total_payable_tzs,
      paymentStatus: order.payment_status,
      orderStatus: order.order_status,
      paymentMethodName: order.payment_method_name,
      fulfillmentMethod: order.fulfillment_method,
      destinationSummary:
        order.location_scope === 'tanzania'
          ? `${order.region_name}, ${order.district_name}`
          : `${order.city}, ${order.country_name}`,
      transportCompanyName: order.transport_company_name,
      pickupLocationChoice: order.pickup_location_choice,
      privatePickupAddress,
      rejectionReason: order.rejection_reason,
      moreInfoRequest: order.more_info_request,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
    },
    history,
  });
});

// ============================================================
// ADMIN AUTHENTICATION
// ============================================================

app.get('/api/admin/auth/status', (_req, res) => {
  res.json(getAdminStatusSnapshot());
});

function getAdminNotificationsData() {
  const notifications = db
    .prepare('SELECT * FROM admin_notifications ORDER BY id DESC LIMIT 40')
    .all();
  const unreadRow = db
    .prepare('SELECT COUNT(*) as c FROM admin_notifications WHERE is_read = 0')
    .get() as { c: number };
  return { notifications, unreadCount: unreadRow?.c || 0 };
}

function getAdminOverviewData() {
  const counts = db
    .prepare(
      `SELECT
        COUNT(*) as totalOrders,
        SUM(CASE WHEN order_status = 'NEW' THEN 1 ELSE 0 END) as newOrders,
        SUM(CASE WHEN payment_status = 'AWAITING_PAYMENT' THEN 1 ELSE 0 END) as awaitingPayment,
        SUM(CASE WHEN payment_status = 'AWAITING_VERIFICATION' THEN 1 ELSE 0 END) as awaitingVerification,
        SUM(CASE WHEN payment_status = 'VERIFIED_PAID' THEN 1 ELSE 0 END) as approvedPayments,
        SUM(CASE WHEN payment_status = 'REJECTED' THEN 1 ELSE 0 END) as rejectedPayments,
        SUM(CASE WHEN order_status = 'PROCESSING' THEN 1 ELSE 0 END) as processingOrders,
        SUM(CASE WHEN order_status = 'DELIVERED' THEN 1 ELSE 0 END) as deliveredOrders,
        SUM(CASE WHEN order_status = 'CANCELLED' THEN 1 ELSE 0 END) as cancelledOrders,
        COALESCE(SUM(CASE WHEN payment_status = 'VERIFIED_PAID' AND order_status != 'CANCELLED' THEN total_payable_tzs ELSE 0 END), 0) as totalVerifiedSalesTzs
      FROM orders`
    )
    .get();

  const recentOrders = db
    .prepare(
      `SELECT o.id, o.order_number, o.package_name, o.total_payable_tzs, o.payment_status, o.order_status, o.created_at,
              c.full_name as customer_name, c.phone as customer_phone, c.whatsapp_phone as customer_whatsapp_phone
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       ORDER BY o.id DESC LIMIT 8`
    )
    .all();

  return { metrics: counts, recentOrders };
}

function getInitialAdminDashboardPayload() {
  const products = db.prepare('SELECT * FROM products WHERE archived = 0 ORDER BY id ASC').all();
  const product = products[0] || null;
  const packages = db
    .prepare('SELECT * FROM packages WHERE archived = 0 ORDER BY sort_order ASC, id ASC')
    .all();

  return {
    overview: getAdminOverviewData(),
    ...getAdminNotificationsData(),
    product,
    products,
    packages,
  };
}

app.post('/api/admin/auth/setup', (req, res) => {
  try {
    if (hasAnyAdminUser() || isEnvPasscodeConfigured()) {
      res.status(409).json({ error: 'Akaunti ya msimamizi tayari imeshaundwa.' });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim() || 'Business Owner';
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');

    if (!email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Weka barua pepe sahihi na nenosiri lenye angalau herufi 8.' });
      return;
    }

    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Nenosiri na uhakiki wa nenosiri havifanani.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const result = db
      .prepare("INSERT INTO admin_users (email, name, password_hash, role) VALUES (?, ?, ?, 'owner')")
      .run(email, name, passwordHash);

    const adminId = Number(result.lastInsertRowid);
    invalidateServerReadCache();
    const session = createSessionForAdmin(adminId);

    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      admin: { id: adminId, email, name, role: 'owner' },
      initialDashboard: getInitialAdminDashboardPayload(),
    });
  } catch (err) {
    console.error('Admin setup error:', err);
    res.status(500).json({ error: 'Hitilafu ya seva wakati wa kuunda akaunti ya msimamizi.' });
  }
});

app.post('/api/admin/auth/register', (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    const password = String(req.body?.password || '');
    const confirmPassword = String(req.body?.confirmPassword || '');
    const authCredential = String(req.body?.authCredential || '').trim();

    if (name.length < 2 || !email.includes('@') || password.length < 8) {
      res.status(400).json({ error: 'Weka jina kamili, email sahihi, na nenosiri la angalau herufi 8.' });
      return;
    }

    if (password !== confirmPassword) {
      res.status(400).json({ error: 'Nenosiri na uhakiki wa nenosiri havifanani.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM admin_users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'Barua pepe hii tayari imeshasajiliwa. Tafadhali ingia kupitia Login.' });
      return;
    }

    if (!authCredential) {
      res.status(401).json({ error: 'Weka Kodi ya Ruhusa ya Msimamizi au Nenosiri la Mmiliki ili kusajili akaunti mpya.' });
      return;
    }

    let authorizedRole = 'supervisor';
    let inviteRowId: number | null = null;

    // 1) Check single-use invite code issued by an existing Admin
    const codeHash = hashSessionToken(authCredential.toUpperCase());
    const invite = db
      .prepare(
        `SELECT id, role, expires_at, consumed_at
         FROM admin_invite_codes
         WHERE code_hash = ?`
      )
      .get(codeHash) as { id: number; role: string; expires_at: string; consumed_at: string | null } | undefined;

    let authorized = false;
    if (invite && !invite.consumed_at && new Date(invite.expires_at).getTime() >= Date.now()) {
      authorized = true;
      authorizedRole = invite.role || 'supervisor';
      inviteRowId = invite.id;
    }

    // 2) Or verify configured ADMIN_PASSCODE
    if (!authorized && isEnvPasscodeConfigured() && verifyEnvPasscode(authCredential)) {
      authorized = true;
    }

    // 3) Or verify against an existing Owner account password
    if (!authorized) {
      const owners = db
        .prepare("SELECT password_hash FROM admin_users WHERE role = 'owner'")
        .all() as Array<{ password_hash: string }>;
      for (const owner of owners) {
        if (verifyPassword(authCredential, owner.password_hash)) {
          authorized = true;
          break;
        }
      }
    }

    if (!authorized) {
      res.status(401).json({
        error: 'Kodi ya ruhusa au nenosiri la mmiliki si sahihi au limeisha muda wake.',
      });
      return;
    }

    const passwordHash = hashPassword(password);
    const result = db
      .prepare('INSERT INTO admin_users (email, name, password_hash, role) VALUES (?, ?, ?, ?)')
      .run(email, name, passwordHash, authorizedRole);

    const adminId = Number(result.lastInsertRowid);
    if (inviteRowId !== null) {
      db.prepare("UPDATE admin_invite_codes SET consumed_at = datetime('now'), used_by_admin_id = ? WHERE id = ?").run(
        adminId,
        inviteRowId
      );
    }

    invalidateServerReadCache();
    const session = createSessionForAdmin(adminId);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      admin: { id: adminId, email, name, role: authorizedRole },
      initialDashboard: getInitialAdminDashboardPayload(),
    });
  } catch (err) {
    console.error('Admin register error:', err);
    res.status(500).json({ error: 'Hitilafu ya seva wakati wa kusajili msimamizi.' });
  }
});

app.post('/api/admin/auth/login', (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!password) {
      res.status(400).json({ error: 'Password or passcode is required.' });
      return;
    }

    // Check ADMIN_PASSCODE override if configured
    if (isEnvPasscodeConfigured() && verifyEnvPasscode(password)) {
      let admin = db.prepare('SELECT * FROM admin_users ORDER BY id ASC LIMIT 1').get() as
        | { id: number; email: string; name: string; role: string }
        | undefined;

      if (!admin) {
        const placeholderHash = hashPassword(crypto.randomBytes(32).toString('hex'));
        const insert = db
          .prepare("INSERT INTO admin_users (email, name, password_hash, role) VALUES (?, ?, ?, 'owner')")
          .run(email || 'owner@agizaflow.local', 'Business Owner', placeholderHash);
        invalidateServerReadCache();
        admin = {
          id: Number(insert.lastInsertRowid),
          email: email || 'owner@agizaflow.local',
          name: 'Business Owner',
          role: 'owner',
        };
      }

      const session = createSessionForAdmin(admin.id);
      res.json({
        token: session.token,
        expiresAt: session.expiresAt,
        admin: { id: admin.id, email: admin.email, name: admin.name, role: admin.role },
        initialDashboard: getInitialAdminDashboardPayload(),
      });
      return;
    }

    const user = db
      .prepare('SELECT id, email, name, password_hash, role FROM admin_users WHERE email = ?')
      .get(email) as
      | { id: number; email: string; name: string; password_hash: string; role: string }
      | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Barua pepe au nenosiri si sahihi.' });
      return;
    }

    const session = createSessionForAdmin(user.id);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      admin: { id: user.id, email: user.email, name: user.name, role: user.role },
      initialDashboard: getInitialAdminDashboardPayload(),
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Hitilafu ya seva wakati wa kuingia.' });
  }
});

app.post('/api/admin/auth/logout', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (token) revokeSessionToken(token);
  res.json({ ok: true });
});

app.get('/api/admin/auth/me', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  res.json({ admin: req.admin });
});

// ============================================================
// ADMIN PUSH SUBSCRIPTIONS, NOTIFICATIONS & LIVE SSE EVENTS
// ============================================================

app.get('/api/admin/push/vapid-key', requireAdminAuth, (_req, res) => {
  const { publicKey } = ensureVapidKeys();
  res.json({ publicKey });
});

app.post('/api/admin/push/subscribe', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  const sub = req.body?.subscription || req.body || {};
  const endpoint = String(sub.endpoint || '').trim();
  const p256dh = String(sub.keys?.p256dh || '').trim();
  const auth = String(sub.keys?.auth || '').trim();
  if (!endpoint || !p256dh || !auth) {
    res.status(400).json({ error: 'Taarifa za subscription ya simu hazijakamilika.' });
    return;
  }

  const userAgent = String(req.headers['user-agent'] || '').slice(0, 240);
  db.prepare(
    `INSERT INTO admin_push_subscriptions (admin_id, endpoint, p256dh, auth, user_agent, last_used_at)
     VALUES (?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(endpoint) DO UPDATE SET
       admin_id = excluded.admin_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent,
       last_used_at = datetime('now')`
  ).run(req.admin!.id, endpoint, p256dh, auth, userAgent);

  res.json({ ok: true });
});

app.post('/api/admin/push/unsubscribe', requireAdminAuth, (req, res) => {
  const endpoint = String(req.body?.endpoint || '').trim();
  if (endpoint) {
    db.prepare('DELETE FROM admin_push_subscriptions WHERE endpoint = ?').run(endpoint);
  }
  res.json({ ok: true });
});

app.post('/api/admin/push/test', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  const result = await recordAndBroadcastAdminAlert({
    orderId: null,
    orderNumber: '',
    eventType: 'SYSTEM_TEST',
    title: 'Jaribio la Notification — AgizaFlow',
    body: `Notification ya oda mpya inafanya kazi vizuri (${req.admin!.name}).`,
    url: '/admin',
  });
  res.json({ ok: true, result });
});

app.get('/api/admin/notifications', requireAdminAuth, (_req, res) => {
  res.json(getAdminNotificationsData());
});

app.post('/api/admin/notifications/read', requireAdminAuth, (req, res) => {
  const id = req.body?.id ? Number(req.body.id) : null;
  if (id) {
    db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE id = ?').run(id);
  } else {
    db.prepare('UPDATE admin_notifications SET is_read = 1 WHERE is_read = 0').run();
  }
  res.json({ ok: true });
});

app.get('/api/admin/events', (req, res) => {
  const rawToken = String(req.query.token || '').trim();
  if (!rawToken) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.expires_at, u.id
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as { expires_at: string; id: number } | undefined;

  if (!row || new Date(row.expires_at).getTime() < Date.now()) {
    res.status(401).json({ error: 'Invalid or expired admin session' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  registerAdminSseClient(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
  });
});

// ============================================================
// PROTECTED ADMIN DASHBOARD ROUTES
// ============================================================

app.get('/api/admin/overview', requireAdminAuth, (_req, res) => {
  res.json(getAdminOverviewData());
});

app.get('/api/admin/bootstrap', requireAdminAuth, (_req, res) => {
  const products = db.prepare('SELECT * FROM products WHERE archived = 0 ORDER BY id ASC').all();
  const packages = db
    .prepare('SELECT * FROM packages WHERE archived = 0 ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({
    overview: getAdminOverviewData(),
    ...getAdminNotificationsData(),
    products,
    packages,
  });
});

app.get('/api/admin/orders', requireAdminAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  const packageId = req.query.packageId ? Number(req.query.packageId) : null;
  const paymentStatus = String(req.query.paymentStatus || '').trim();
  const orderStatus = String(req.query.orderStatus || '').trim();
  const region = String(req.query.region || '').trim();
  const fulfillmentMethod = String(req.query.fulfillmentMethod || '').trim();
  const dateFrom = String(req.query.dateFrom || '').trim();
  const dateTo = String(req.query.dateTo || '').trim();

  const where: string[] = ['1=1'];
  const params: unknown[] = [];

  if (q) {
    where.push('(o.order_number LIKE ? OR c.full_name LIKE ? OR c.phone LIKE ? OR c.whatsapp_phone LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  if (packageId) {
    where.push('o.package_id = ?');
    params.push(packageId);
  }
  if (paymentStatus) {
    where.push('o.payment_status = ?');
    params.push(paymentStatus);
  }
  if (orderStatus) {
    where.push('o.order_status = ?');
    params.push(orderStatus);
  }
  if (region) {
    where.push('(o.region_name LIKE ? OR o.country_name LIKE ?)');
    params.push(`%${region}%`, `%${region}%`);
  }
  if (fulfillmentMethod) {
    where.push('o.fulfillment_method = ?');
    params.push(fulfillmentMethod);
  }
  if (dateFrom) {
    where.push('date(o.created_at) >= date(?)');
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push('date(o.created_at) <= date(?)');
    params.push(dateTo);
  }

  const limit = Math.min(500, Math.max(20, Number(req.query.limit) || 250));
  const orders = db
    .prepare(
      `SELECT o.*, c.full_name as customer_name, c.phone as customer_phone, c.whatsapp_phone as customer_whatsapp_phone, c.alt_phone as customer_alt_phone, c.email as customer_email,
              (SELECT COUNT(*) FROM payment_evidence pe WHERE pe.order_id = o.id) as evidence_count
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE ${where.join(' AND ')}
       ORDER BY o.id DESC
       LIMIT ?`
    )
    .all(...params, limit);

  res.json({ orders });
});

app.get('/api/admin/orders/:id', requireAdminAuth, (req, res) => {
  const idParam = String(req.params.id || '');
  const isNumeric = /^\d+$/.test(idParam);
  const order = db
    .prepare(
      `SELECT o.*, c.full_name as customer_name, c.phone as customer_phone, c.whatsapp_phone as customer_whatsapp_phone, c.alt_phone as customer_alt_phone, c.email as customer_email
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE ${isNumeric ? 'o.id = ?' : 'o.order_number = ?'}`
    )
    .get(isNumeric ? Number(idParam) : idParam) as { id: number } | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }

  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  const evidence = db
    .prepare('SELECT * FROM payment_evidence WHERE order_id = ? ORDER BY id DESC')
    .all(order.id);
  const history = db
    .prepare('SELECT * FROM payment_verification_history WHERE order_id = ? ORDER BY id DESC')
    .all(order.id);
  const notifications = db
    .prepare('SELECT * FROM notification_history WHERE order_id = ? ORDER BY id DESC')
    .all(order.id);

  res.json({ order, items, evidence, history, notifications });
});

app.get('/api/admin/evidence/:evidenceId/file', requireAdminAuth, (req, res) => {
  const ev = db
    .prepare('SELECT file_name, mime_type FROM payment_evidence WHERE id = ?')
    .get(Number(req.params.evidenceId)) as { file_name: string; mime_type: string } | undefined;

  if (!ev) {
    res.status(404).json({ error: 'Evidence not found' });
    return;
  }

  const filePath = resolveSafePath(EVIDENCE_DIR, ev.file_name);
  if (!filePath || !fs.existsSync(filePath)) {
    res.status(404).json({ error: 'Evidence file missing' });
    return;
  }

  res.setHeader('Content-Type', ev.mime_type);
  res.setHeader('Content-Disposition', 'inline');
  res.sendFile(filePath);
});

app.post('/api/admin/orders/:id/verify', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const action = String(req.body?.action || '').toUpperCase();
  const reason = String(req.body?.reason || '').trim();

  const order = db
    .prepare(
      `SELECT o.*, c.full_name as customer_name, c.phone as customer_phone, c.whatsapp_phone as customer_whatsapp_phone, c.email as customer_email
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
    )
    .get(orderId) as
    | (Record<string, unknown> & {
        id: number;
        order_number: string;
        tracking_token: string;
        payment_status: string;
        order_status: string;
        customer_name: string;
        customer_phone: string;
        customer_whatsapp_phone: string;
        customer_email: string;
      })
    | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }

  if (!['APPROVE', 'REJECT', 'REQUEST_INFO'].includes(action)) {
    res.status(400).json({ error: 'Invalid verification action' });
    return;
  }

  if ((action === 'REJECT' || action === 'REQUEST_INFO') && reason.length < 3) {
    res.status(400).json({ error: 'Tafadhali andika sababu au maelezo yanayohitajika.' });
    return;
  }

  let newPaymentStatus = order.payment_status;
  let newOrderStatus = order.order_status;
  let historyAction = '';
  let customerEvent = '';
  let customerMsg = '';
  const appBaseUrl = getAppBaseUrl(req);
  const trackUrl = `${appBaseUrl}/track?order=${order.order_number}&token=${order.tracking_token}`;

  if (action === 'APPROVE') {
    newPaymentStatus = 'VERIFIED_PAID';
    if (order.order_status === 'NEW') {
      newOrderStatus = 'CONFIRMED';
    }
    historyAction = 'PAYMENT_APPROVED';
    customerEvent = 'PAYMENT_APPROVED';
    customerMsg = `Habari ${order.customer_name}, oda yako namba ${order.order_number} sasa IMETHIBITISHWA (Status: Imethibitishwa). Malipo yamehakikiwa na oda yako inaandaliwa. Fuatilia hapa: ${trackUrl}`;
  } else if (action === 'REJECT') {
    newPaymentStatus = 'REJECTED';
    historyAction = 'PAYMENT_REJECTED';
    customerEvent = 'PAYMENT_REJECTED';
    customerMsg = `Habari ${order.customer_name}, oda yako namba ${order.order_number} IMEKATALIWA (Status: Imekataliwa). Sababu: ${reason}. Tafadhali pakia tena ushahidi sahihi hapa: ${trackUrl}`;
  } else {
    newPaymentStatus = 'AWAITING_VERIFICATION';
    historyAction = 'MORE_INFO_REQUESTED';
    customerEvent = 'MORE_INFO_REQUIRED';
    customerMsg = `Habari ${order.customer_name}, tunahitaji taarifa za ziada kuhusu malipo ya oda ${order.order_number}: ${reason}. Sasisha kupitia: ${trackUrl}`;
  }

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE orders
       SET payment_status = ?,
           order_status = ?,
           rejection_reason = CASE WHEN ? = 'REJECT' THEN ? ELSE '' END,
           more_info_request = CASE WHEN ? = 'REQUEST_INFO' THEN ? ELSE '' END,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(newPaymentStatus, newOrderStatus, action, reason, action, reason, orderId);

    if (action === 'APPROVE') {
      db.prepare("UPDATE payment_evidence SET status = 'APPROVED' WHERE order_id = ? AND status = 'PENDING'").run(orderId);
    } else if (action === 'REJECT') {
      db.prepare("UPDATE payment_evidence SET status = 'REJECTED' WHERE order_id = ? AND status = 'PENDING'").run(orderId);
    } else {
      db.prepare("UPDATE payment_evidence SET status = 'MORE_INFO_REQUESTED' WHERE order_id = ? AND status = 'PENDING'").run(orderId);
    }

    db.prepare(
      `INSERT INTO payment_verification_history (
        order_id, action, previous_payment_status, new_payment_status, previous_order_status, new_order_status,
        admin_id, admin_name, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      orderId,
      historyAction,
      order.payment_status,
      newPaymentStatus,
      order.order_status,
      newOrderStatus,
      req.admin!.id,
      req.admin!.name,
      reason || 'Payment verified and approved by admin'
    );
  });
  tx();

  const notifyResult = await dispatchCustomerNotification({
    orderId,
    orderNumber: order.order_number,
    customerPhone: order.customer_whatsapp_phone || order.customer_phone,
    customerEmail: order.customer_email,
    eventType: customerEvent,
    messageBody: customerMsg,
  });

  res.json({ ok: true, paymentStatus: newPaymentStatus, orderStatus: newOrderStatus, notifyResult });
});

app.patch('/api/admin/orders/:id/status', requireAdminAuth, async (req: AuthenticatedRequest, res) => {
  const orderId = Number(req.params.id);
  const newOrderStatus = String(req.body?.orderStatus || '').toUpperCase();
  const notes = String(req.body?.notes || '').trim();
  const hasDeliveryFee = req.body?.deliveryFeeTzs !== undefined && req.body?.deliveryFeeTzs !== null && req.body?.deliveryFeeTzs !== '';
  const deliveryFeeTzs = hasDeliveryFee ? Math.max(0, Math.round(Number(req.body.deliveryFeeTzs))) : null;

  const allowedStatuses = [
    'NEW',
    'CONFIRMED',
    'PROCESSING',
    'READY_FOR_PICKUP',
    'OUT_FOR_DELIVERY',
    'DELIVERED',
    'CANCELLED',
  ];

  if (!allowedStatuses.includes(newOrderStatus)) {
    res.status(400).json({ error: 'Invalid order status' });
    return;
  }

  const order = db
    .prepare(
      `SELECT o.*, c.full_name as customer_name, c.phone as customer_phone, c.whatsapp_phone as customer_whatsapp_phone, c.email as customer_email
       FROM orders o JOIN customers c ON c.id = o.customer_id WHERE o.id = ?`
    )
    .get(orderId) as
    | (Record<string, unknown> & {
        id: number;
        order_number: string;
        tracking_token: string;
        package_price_tzs: number;
        delivery_fee_tzs: number | null;
        delivery_fee_pending: number;
        payment_status: string;
        order_status: string;
        customer_name: string;
        customer_phone: string;
        customer_whatsapp_phone: string;
        customer_email: string;
      })
    | undefined;

  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }

  const finalFee = deliveryFeeTzs !== null ? deliveryFeeTzs : order.delivery_fee_tzs;
  const finalPending = deliveryFeeTzs !== null ? 0 : order.delivery_fee_pending;
  const finalTotal = order.package_price_tzs + (finalFee || 0);

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE orders
       SET order_status = ?,
           delivery_fee_tzs = ?,
           delivery_fee_pending = ?,
           total_payable_tzs = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(newOrderStatus, finalFee, finalPending, finalTotal, orderId);

    db.prepare(
      `INSERT INTO payment_verification_history (
        order_id, action, previous_payment_status, new_payment_status, previous_order_status, new_order_status,
        admin_id, admin_name, notes
      ) VALUES (?, 'ORDER_STATUS_UPDATED', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      orderId,
      order.payment_status,
      order.payment_status,
      order.order_status,
      newOrderStatus,
      req.admin!.id,
      req.admin!.name,
      notes || `Order status updated to ${newOrderStatus}`
    );
  });
  tx();

  const appBaseUrl = getAppBaseUrl(req);
  const trackUrl = `${appBaseUrl}/track?order=${order.order_number}&token=${order.tracking_token}`;
  const statusMessages: Record<string, string> = {
    CONFIRMED: `Habari ${order.customer_name}, oda yako namba ${order.order_number} IMETHIBITISHWA (Status: Imethibitishwa). Fuatilia hapa: ${trackUrl}`,
    PROCESSING: `Habari ${order.customer_name}, oda yako namba ${order.order_number} sasa inaandaliwa (Processing). Fuatilia: ${trackUrl}`,
    READY_FOR_PICKUP: `Habari ${order.customer_name}, kifurushi cha oda namba ${order.order_number} kipo tayari kuchukuliwa (Ready for Pickup). Angalia maelezo hapa: ${trackUrl}`,
    OUT_FOR_DELIVERY: `Habari ${order.customer_name}, oda yako namba ${order.order_number} imeshatumwa na ipo njiani (Out for Delivery). Fuatilia: ${trackUrl}`,
    DELIVERED: `Asante ${order.customer_name}! Oda yako namba ${order.order_number} imekamilika na kuwasilishwa (Delivered).`,
    CANCELLED: `Habari ${order.customer_name}, oda yako namba ${order.order_number} IMEKATALIWA / IMESITISHWA (Status: Imekataliwa). ${notes}`,
  };

  let notifyResult = null;
  if (statusMessages[newOrderStatus]) {
    notifyResult = await dispatchCustomerNotification({
      orderId,
      orderNumber: order.order_number,
      customerPhone: order.customer_whatsapp_phone || order.customer_phone,
      customerEmail: order.customer_email,
      eventType: `ORDER_${newOrderStatus}`,
      messageBody: statusMessages[newOrderStatus],
    });
  }

  res.json({ ok: true, orderStatus: newOrderStatus, totalPayableTzs: finalTotal, notifyResult });
});

app.get('/api/admin/customers', requireAdminAuth, (_req, res) => {
  const customers = db
    .prepare(
      `SELECT c.*,
              COUNT(o.id) as order_count,
              COALESCE(SUM(CASE WHEN o.payment_status = 'VERIFIED_PAID' THEN o.total_payable_tzs ELSE 0 END), 0) as verified_spend_tzs,
              MAX(o.created_at) as last_order_at
       FROM customers c
       LEFT JOIN orders o ON o.customer_id = c.id
       GROUP BY c.id
       ORDER BY c.id DESC`
    )
    .all();
  res.json({ customers });
});

app.get('/api/admin/products', requireAdminAuth, (_req, res) => {
  const products = db.prepare('SELECT * FROM products WHERE archived = 0 ORDER BY id ASC').all();
  const product = products[0] || null;
  const packages = db
    .prepare('SELECT * FROM packages WHERE archived = 0 ORDER BY sort_order ASC, id ASC')
    .all();
  res.json({ product, products, packages });
});

app.put('/api/admin/products', requireAdminAuth, (req, res) => {
  const product = req.body?.product;
  const productsList = Array.isArray(req.body?.products)
    ? req.body.products
    : product
      ? [product]
      : [];
  const packages = req.body?.packages;

  const tx = db.transaction(() => {
    const updateProd = db.prepare(
      `UPDATE products SET
        name = ?,
        intended_use = ?,
        updated_at = datetime('now')
       WHERE id = ? AND archived = 0`
    );

    for (const prod of productsList) {
      if (!prod?.id) continue;
      updateProd.run(
        String(prod.name || '').trim(),
        String(prod.intended_use || '').trim(),
        Number(prod.id)
      );
    }

    if (Array.isArray(packages)) {
      const updatePkg = db.prepare(
        `UPDATE packages SET
          product_id = COALESCE(?, product_id),
          name = ?, subtitle = ?, price_tzs = ?, image_url = ?, details = ?, dosage_duration = ?, emergency_phone = ?, active = ?, updated_at = datetime('now')
         WHERE id = ? AND archived = 0`
      );
      for (const p of packages) {
        updatePkg.run(
          p.product_id ? Number(p.product_id) : null,
          String(p.name || ''),
          String(p.subtitle || ''),
          Math.max(0, Math.round(Number(p.price_tzs || 0))),
          String(p.image_url || ''),
          String(p.details || ''),
          String(p.dosage_duration || ''),
          String(p.emergency_phone || '').trim(),
          p.active ? 1 : 0,
          Number(p.id)
        );
      }
    }
  });
  tx();

  res.json({ ok: true });
});

app.post('/api/admin/products/item', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (name.length < 2) {
    res.status(400).json({ error: 'Jina la bidhaa lazima liwe na angalau herufi 2.' });
    return;
  }

  const insert = db
    .prepare(
      `INSERT INTO products (
        name, description, ingredients, manufacturer_details, intended_use, instructions, warnings, regulatory_info, archived
      ) VALUES (?, '', '', '', ?, '', '', '', 0)`
    )
    .run(name, String(b.intended_use || '').trim());

  const created = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(insert.lastInsertRowid));
  res.status(201).json({ product: created });
});

app.delete('/api/admin/products/item/:id', requireAdminAuth, (req, res) => {
  const productId = Number(req.params.id);
  const activePkgs = db
    .prepare('SELECT COUNT(*) as c FROM packages WHERE product_id = ? AND archived = 0')
    .get(productId) as { c: number };

  if (activePkgs.c > 0) {
    res.status(400).json({
      error: `Bidhaa hii bado inatumiwa na vifurushi ${activePkgs.c}. Futa au hamisha vifurushi vyake kwanza.`,
    });
    return;
  }

  const anyPkgs = db
    .prepare('SELECT COUNT(*) as c FROM packages WHERE product_id = ?')
    .get(productId) as { c: number };

  if (anyPkgs.c > 0) {
    db.prepare('UPDATE products SET archived = 1 WHERE id = ?').run(productId);
  } else {
    db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  }
  res.json({ ok: true });
});

app.post('/api/admin/packages', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (name.length < 2) {
    res.status(400).json({ error: 'Jina la kifurushi lazima liwe na angalau herufi 2.' });
    return;
  }

  let productId = Number(b.product_id || 0);
  if (!productId) {
    const firstProd = db.prepare('SELECT id FROM products WHERE archived = 0 ORDER BY id ASC LIMIT 1').get() as
      | { id: number }
      | undefined;
    if (!firstProd) {
      res.status(400).json({ error: 'Tafadhali tengeneza bidhaa (Product) kwanza.' });
      return;
    }
    productId = firstProd.id;
  }

  const rawCode = String(b.code || name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 20);
  const uniqueSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  const codeExists = db.prepare('SELECT id FROM packages WHERE code = ?').get(rawCode);
  const finalCode = codeExists || !rawCode ? `${rawCode || 'PKG'}_${uniqueSuffix}` : rawCode;

  const rawSlug = slugifyText(String(b.slug || name)) || `package-${uniqueSuffix.toLowerCase()}`;
  const slugExists = db.prepare('SELECT id FROM packages WHERE slug = ?').get(rawSlug);
  const finalSlug = slugExists ? `${rawSlug}-${uniqueSuffix.toLowerCase()}` : rawSlug;

  const maxSort = db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM packages').get() as { m: number };
  const imageUrl = sanitizeSafeMediaUrl(String(b.image_url || '')) || '/src/assets/images/package_full_set_1795548956814.jpg';

  const insert = db
    .prepare(
      `INSERT INTO packages (
        product_id, code, slug, name, subtitle, price_tzs, image_url, details, dosage_duration, emergency_phone, active, sort_order, archived
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      productId,
      finalCode,
      finalSlug,
      name,
      String(b.subtitle || '').trim(),
      Math.max(0, Math.round(Number(b.price_tzs || 0))),
      imageUrl,
      String(b.details || '').trim(),
      String(b.dosage_duration || '').trim(),
      String(b.emergency_phone || '').trim(),
      b.active === false ? 0 : 1,
      maxSort.m + 1
    );

  const created = db.prepare('SELECT * FROM packages WHERE id = ?').get(Number(insert.lastInsertRowid));
  res.status(201).json({ pkg: created });
});

app.delete('/api/admin/packages/:id', requireAdminAuth, (req, res) => {
  const pkgId = Number(req.params.id);
  const orderRefs = db
    .prepare('SELECT COUNT(*) as c FROM orders WHERE package_id = ?')
    .get(pkgId) as { c: number };

  if (orderRefs.c > 0) {
    db.prepare('UPDATE packages SET active = 0, archived = 1 WHERE id = ?').run(pkgId);
    res.json({
      ok: true,
      archived: true,
      message: 'Kifurushi kimeondolewa dukani (kimehifadhiwa kwenye kumbukumbu za oda za zamani).',
    });
    return;
  }

  db.prepare('DELETE FROM packages WHERE id = ?').run(pkgId);
  res.json({ ok: true, archived: false });
});

function saveAdminMediaBuffer(
  buffer: Buffer,
  options?: { packageId?: number; websiteField?: string }
): { url?: string; persisted?: boolean; status?: number; error?: string } {
  const detected = detectImageType(buffer);
  if (!detected) {
    return {
      status: 400,
      error: 'Aina ya picha haikubaliki. Tumia JPG, PNG, WEBP, GIF au AVIF.',
    };
  }
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const filename = `brand_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${detected.ext}`;
  const target = resolveSafePath(MEDIA_DIR, filename);
  if (!target) {
    return { status: 500, error: 'Invalid target path' };
  }
  fs.writeFileSync(target, buffer);
  const url = `/api/media/${filename}`;

  let persisted = false;
  const packageId = Number(options?.packageId || 0);
  if (Number.isInteger(packageId) && packageId > 0) {
    const info = db
      .prepare("UPDATE packages SET image_url = ?, updated_at = datetime('now') WHERE id = ? AND archived = 0")
      .run(url, packageId);
    persisted = info.changes > 0;
  } else if (options?.websiteField === 'hero_image_url' || options?.websiteField === 'logo_url') {
    const col = options.websiteField === 'hero_image_url' ? 'hero_image_url' : 'logo_url';
    const info = db
      .prepare(`UPDATE website_settings SET ${col} = ?, updated_at = datetime('now') WHERE id = 1`)
      .run(url);
    persisted = info.changes > 0;
  }

  return { url, persisted };
}

app.post('/api/admin/media/upload', requireAdminAuth, (req, res) => {
  uploadMemory.single('file')(req, res, (err) => {
    try {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Picha ni kubwa sana. Ukubwa wa juu ni 20MB.' });
          return;
        }
        res.status(400).json({ error: err?.message || 'Imeshindwa kupokea faili la picha.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Hakuna faili la picha lililochaguliwa.' });
        return;
      }
      const packageId = Number(req.body?.packageId || req.query?.packageId || 0);
      const websiteField = String(req.body?.websiteField || req.query?.websiteField || '');
      const result = saveAdminMediaBuffer(req.file.buffer, {
        packageId: packageId > 0 ? packageId : undefined,
        websiteField: websiteField || undefined,
      });
      if (result.error || !result.url) {
        res.status(result.status || 400).json({ error: result.error || 'Imeshindwa kuhifadhi picha.' });
        return;
      }
      res.json({ url: result.url, persisted: Boolean(result.persisted) });
    } catch (saveErr) {
      console.error('Admin media upload error:', saveErr);
      res.status(500).json({ error: 'Hitilafu ya server wakati wa kuhifadhi picha.' });
    }
  });
});

app.post(
  '/api/admin/media/upload-json',
  requireAdminAuth,
  express.json({ limit: '15mb' }),
  (req, res) => {
    try {
      const dataUrl = String(req.body?.dataUrl || '');
      const match = dataUrl.match(/^data:image\/[a-z0-9.+-]+;base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) {
        res.status(400).json({ error: 'Data ya picha si sahihi.' });
        return;
      }
      const buffer = Buffer.from(match[1], 'base64');
      if (buffer.length === 0 || buffer.length > 20 * 1024 * 1024) {
        res.status(400).json({ error: 'Ukubwa wa picha haukubaliki.' });
        return;
      }
      const packageId = Number(req.body?.packageId || 0);
      const websiteField = String(req.body?.websiteField || '');
      const result = saveAdminMediaBuffer(buffer, {
        packageId: packageId > 0 ? packageId : undefined,
        websiteField: websiteField || undefined,
      });
      if (result.error || !result.url) {
        res.status(result.status || 400).json({ error: result.error || 'Imeshindwa kuhifadhi picha.' });
        return;
      }
      res.json({ url: result.url, persisted: Boolean(result.persisted) });
    } catch (saveErr) {
      console.error('Admin JSON media upload error:', saveErr);
      res.status(500).json({ error: 'Hitilafu ya server wakati wa kuhifadhi picha.' });
    }
  }
);

// ============================================================
// ADMIN TESTIMONIALS (SHUHUDA: PICHA, VIDEO, SAUTI)
// ============================================================

app.get('/api/admin/testimonials', requireAdminAuth, (_req, res) => {
  const testimonials = db
    .prepare('SELECT * FROM testimonials ORDER BY sort_order ASC, id DESC')
    .all();
  res.json({ testimonials });
});

app.post('/api/admin/testimonials/upload', requireAdminAuth, (req, res) => {
  uploadTestimonialMemory.single('file')(req, res, (err) => {
    try {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(400).json({ error: 'Faili ni kubwa sana. Ukubwa wa juu ni 25MB.' });
          return;
        }
        res.status(400).json({ error: err?.message || 'Imeshindwa kupokea faili la ushuhuda.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Hakuna faili lililopakiwa.' });
        return;
      }
      const hintedType = String(req.body?.mediaType || '').toLowerCase();
      const detected = detectTestimonialMediaType(req.file.buffer, hintedType);
      if (!detected) {
        res.status(400).json({
          error: 'Aina ya faili haikubaliki. Pakia picha (JPG/PNG/WEBP/GIF/AVIF), video (MP4/WEBM/MOV) au sauti (MP3/WAV/OGG/M4A).',
        });
        return;
      }
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
      const filename = `shuhuda_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${detected.ext}`;
      const target = resolveSafePath(MEDIA_DIR, filename);
      if (!target) {
        res.status(500).json({ error: 'Invalid target path' });
        return;
      }
      fs.writeFileSync(target, req.file.buffer);
      res.json({ url: `/api/media/${filename}`, mediaType: detected.mediaType });
    } catch (saveErr) {
      console.error('Testimonial media upload error:', saveErr);
      res.status(500).json({ error: 'Hitilafu ya server wakati wa kuhifadhi faili la ushuhuda.' });
    }
  });
});

app.post('/api/admin/testimonials', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  const authorName = String(b.author_name || '').trim();
  const mediaType = ['image', 'video', 'audio'].includes(b.media_type) ? b.media_type : null;
  const safeUrl = sanitizeSafeMediaUrl(String(b.media_url || ''));

  if (authorName.length < 2 || !mediaType || !safeUrl) {
    res.status(400).json({
      error: 'Jaza jina la mteja, chagua aina (picha/video/sauti) na weka faili au kiungo halali.',
    });
    return;
  }

  const insert = db
    .prepare(
      `INSERT INTO testimonials (
        author_name, author_location, package_name, media_type, media_url, caption, active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      authorName,
      String(b.author_location || '').trim(),
      String(b.package_name || '').trim(),
      mediaType,
      safeUrl,
      String(b.caption || '').trim(),
      b.active === false ? 0 : 1,
      Number(b.sort_order || 0)
    );

  const created = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(Number(insert.lastInsertRowid));
  res.status(201).json({ testimonial: created });
});

app.put('/api/admin/testimonials/:id', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  const safeUrl = sanitizeSafeMediaUrl(String(b.media_url || ''));
  if (!safeUrl) {
    res.status(400).json({ error: 'Kiungo cha media si sahihi.' });
    return;
  }
  db.prepare(
    `UPDATE testimonials SET
      author_name = ?, author_location = ?, package_name = ?, media_type = ?,
      media_url = ?, caption = ?, active = ?
     WHERE id = ?`
  ).run(
    String(b.author_name || '').trim(),
    String(b.author_location || '').trim(),
    String(b.package_name || '').trim(),
    ['image', 'video', 'audio'].includes(b.media_type) ? b.media_type : 'image',
    safeUrl,
    String(b.caption || '').trim(),
    b.active ? 1 : 0,
    Number(req.params.id)
  );
  res.json({ ok: true });
});

app.delete('/api/admin/testimonials/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM testimonials WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ============================================================
// ADMIN CAMPAIGN / AD LINKS
// ============================================================

app.get('/api/admin/campaign-links', requireAdminAuth, (_req, res) => {
  const links = db
    .prepare(
      `SELECT cl.*, ua.full_name as creator_name, ua.email as creator_email
       FROM campaign_links cl
       LEFT JOIN user_accounts ua ON ua.id = cl.user_id
       ORDER BY cl.id DESC`
    )
    .all();
  res.json({ links });
});

app.post('/api/admin/campaign-links', requireAdminAuth, (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 100);
  const rawTarget = String(req.body?.targetPath || '/').trim();
  const targetPath = rawTarget.startsWith('/package/') ? rawTarget : '/';
  const utmSource = String(req.body?.utmSource || 'tangazo').trim().slice(0, 60);
  const utmMedium = String(req.body?.utmMedium || 'social').trim().slice(0, 60);
  const utmCampaign = String(req.body?.utmCampaign || title || 'soko').trim().slice(0, 80);

  if (title.length < 2) {
    res.status(400).json({ error: 'Andika jina la tangazo (angalau herufi 2).' });
    return;
  }

  const baseSlug = slugifyText(title).slice(0, 18) || 'soko';
  const slugCode = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;

  const insert = db
    .prepare(
      `INSERT INTO campaign_links (user_id, title, slug_code, target_path, utm_source, utm_medium, utm_campaign)
       VALUES (NULL, ?, ?, ?, ?, ?, ?)`
    )
    .run(title, slugCode, targetPath, utmSource, utmMedium, utmCampaign);

  const created = db.prepare('SELECT * FROM campaign_links WHERE id = ?').get(Number(insert.lastInsertRowid));
  res.status(201).json({ link: created });
});

app.delete('/api/admin/campaign-links/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM campaign_links WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.get('/api/admin/transport', requireAdminAuth, (_req, res) => {
  const companies = db.prepare('SELECT * FROM transport_companies ORDER BY scope ASC, name ASC').all();
  res.json({ companies });
});

app.post('/api/admin/transport', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  const coverageJson = JSON.stringify(Array.isArray(b.coverage) ? b.coverage : ['ALL']);
  const resInsert = db
    .prepare(
      `INSERT INTO transport_companies (
        name, provider_type, scope, coverage_json, contact_phone, contact_info, fee_type, fixed_fee_tzs, fee_notes, enabled
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.name || '').trim(),
      String(b.provider_type || 'courier'),
      b.scope === 'international' ? 'international' : 'domestic',
      coverageJson,
      String(b.contact_phone || ''),
      String(b.contact_info || ''),
      b.fee_type === 'fixed' ? 'fixed' : 'quote',
      b.fee_type === 'fixed' && b.fixed_fee_tzs !== '' && b.fixed_fee_tzs !== null
        ? Math.max(0, Math.round(Number(b.fixed_fee_tzs)))
        : null,
      String(b.fee_notes || ''),
      b.enabled === false ? 0 : 1
    );
  res.status(201).json({ id: Number(resInsert.lastInsertRowid) });
});

app.put('/api/admin/transport/:id', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  const coverageJson = JSON.stringify(Array.isArray(b.coverage) ? b.coverage : ['ALL']);
  db.prepare(
    `UPDATE transport_companies SET
      name = ?, provider_type = ?, scope = ?, coverage_json = ?, contact_phone = ?, contact_info = ?,
      fee_type = ?, fixed_fee_tzs = ?, fee_notes = ?, enabled = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.name || '').trim(),
    String(b.provider_type || 'courier'),
    b.scope === 'international' ? 'international' : 'domestic',
    coverageJson,
    String(b.contact_phone || ''),
    String(b.contact_info || ''),
    b.fee_type === 'fixed' ? 'fixed' : 'quote',
    b.fee_type === 'fixed' && b.fixed_fee_tzs !== '' && b.fixed_fee_tzs !== null
      ? Math.max(0, Math.round(Number(b.fixed_fee_tzs)))
      : null,
    String(b.fee_notes || ''),
    b.enabled ? 1 : 0,
    Number(req.params.id)
  );
  res.json({ ok: true });
});

app.delete('/api/admin/transport/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM transport_companies WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.get('/api/admin/delivery-settings', requireAdminAuth, (_req, res) => {
  const settings = db.prepare('SELECT * FROM delivery_settings WHERE id = 1').get();
  res.json({ settings });
});

app.put('/api/admin/delivery-settings', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  db.prepare(
    `UPDATE delivery_settings SET
      domestic_delivery_enabled = ?, international_delivery_enabled = ?, pickup_enabled = ?,
      pickup_hub_label = ?, pickup_instructions = ?, private_pickup_address = ?, default_fee_note = ?,
      updated_at = datetime('now')
     WHERE id = 1`
  ).run(
    b.domestic_delivery_enabled ? 1 : 0,
    b.international_delivery_enabled ? 1 : 0,
    b.pickup_enabled ? 1 : 0,
    String(b.pickup_hub_label || ''),
    String(b.pickup_instructions || ''),
    String(b.private_pickup_address || ''),
    String(b.default_fee_note || 'Delivery charges will be confirmed by the seller.')
  );
  res.json({ ok: true });
});

app.get('/api/admin/payment-methods', requireAdminAuth, (_req, res) => {
  const methods = db.prepare('SELECT * FROM payment_methods ORDER BY sort_order ASC, id ASC').all();
  res.json({ methods });
});

app.post('/api/admin/payment-methods', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  const result = db
    .prepare(
      `INSERT INTO payment_methods (
        provider_name, method_type, account_number, account_holder_name, bank_name, bank_branch,
        instructions, reference_required, active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      String(b.provider_name || '').trim(),
      ['mobile_money', 'bank', 'other'].includes(b.method_type) ? b.method_type : 'mobile_money',
      String(b.account_number || '').trim(),
      String(b.account_holder_name || '').trim(),
      String(b.bank_name || '').trim(),
      String(b.bank_branch || '').trim(),
      String(b.instructions || '').trim(),
      b.reference_required ? 1 : 0,
      b.active ? 1 : 0,
      Number(b.sort_order || 10)
    );
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

app.put('/api/admin/payment-methods/:id', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  db.prepare(
    `UPDATE payment_methods SET
      provider_name = ?, method_type = ?, account_number = ?, account_holder_name = ?,
      bank_name = ?, bank_branch = ?, instructions = ?, reference_required = ?, active = ?,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    String(b.provider_name || '').trim(),
    ['mobile_money', 'bank', 'other'].includes(b.method_type) ? b.method_type : 'mobile_money',
    String(b.account_number || '').trim(),
    String(b.account_holder_name || '').trim(),
    String(b.bank_name || '').trim(),
    String(b.bank_branch || '').trim(),
    String(b.instructions || '').trim(),
    b.reference_required ? 1 : 0,
    b.active ? 1 : 0,
    Number(req.params.id)
  );
  res.json({ ok: true });
});

app.delete('/api/admin/payment-methods/:id', requireAdminAuth, (req, res) => {
  db.prepare('DELETE FROM payment_methods WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

app.get('/api/admin/whatsapp-settings', requireAdminAuth, (_req, res) => {
  const config = db.prepare('SELECT * FROM whatsapp_config WHERE id = 1').get();
  const notifications = db.prepare('SELECT * FROM notification_history ORDER BY id DESC LIMIT 50').all();
  res.json({
    config,
    cloudApiTokenConfigured: Boolean((process.env.WHATSAPP_CLOUD_API_TOKEN || '').trim()),
    envPhoneNumberIdConfigured: Boolean((process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim()),
    notifications,
  });
});

app.put('/api/admin/whatsapp-settings', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  db.prepare(
    `UPDATE whatsapp_config SET
      admin_whatsapp_number = ?, api_mode = ?, phone_number_id = ?, business_account_id = ?,
      template_name = ?, notify_on_new_order = ?, notify_on_payment_evidence = ?, notify_customer_updates = ?,
      updated_at = datetime('now')
     WHERE id = 1`
  ).run(
    String(b.admin_whatsapp_number || '').trim(),
    b.api_mode === 'cloud_api' ? 'cloud_api' : 'click_to_chat',
    String(b.phone_number_id || '').trim(),
    String(b.business_account_id || '').trim(),
    String(b.template_name || '').trim(),
    b.notify_on_new_order ? 1 : 0,
    b.notify_on_payment_evidence ? 1 : 0,
    b.notify_customer_updates ? 1 : 0
  );
  res.json({ ok: true });
});

app.get('/api/admin/website-settings', requireAdminAuth, (_req, res) => {
  const settings = db.prepare('SELECT * FROM website_settings WHERE id = 1').get() as
    | Record<string, unknown>
    | undefined;
  const waCfg = db.prepare('SELECT admin_whatsapp_number FROM whatsapp_config WHERE id = 1').get() as
    | { admin_whatsapp_number: string }
    | undefined;
  res.json({
    settings: settings
      ? { ...settings, admin_whatsapp_number: waCfg?.admin_whatsapp_number || '' }
      : settings,
  });
});

app.put('/api/admin/website-settings', requireAdminAuth, (req, res) => {
  const b = req.body || {};
  db.prepare(
    `UPDATE website_settings SET
      business_name = ?, tagline = ?, logo_url = ?, hero_image_url = ?, hero_headline = ?, hero_subheadline = ?,
      cta_label = ?, primary_color = ?, accent_color = ?, surface_color = ?,
      contact_phone = ?, contact_email = ?, business_location = ?, support_hours = ?, meta_pixel_id = ?, ga_measurement_id = ?,
      privacy_notice = ?, compliance_disclaimer = ?, updated_at = datetime('now')
     WHERE id = 1`
  ).run(
    String(b.business_name || 'AgizaFlow Botanicals'),
    String(b.tagline || ''),
    String(b.logo_url || ''),
    String(b.hero_image_url || ''),
    String(b.hero_headline || ''),
    String(b.hero_subheadline || ''),
    String(b.cta_label || 'NUNUA SASA'),
    String(b.primary_color || '#14532D'),
    String(b.accent_color || '#B45309'),
    String(b.surface_color || '#FAF8F5'),
    String(b.contact_phone || ''),
    String(b.contact_email || ''),
    String(b.business_location || ''),
    String(b.support_hours || ''),
    String(b.meta_pixel_id || ''),
    String(b.ga_measurement_id || ''),
    String(b.privacy_notice || ''),
    String(b.compliance_disclaimer || '')
  );
  if (b.admin_whatsapp_number !== undefined) {
    db.prepare(
      "UPDATE whatsapp_config SET admin_whatsapp_number = ?, updated_at = datetime('now') WHERE id = 1"
    ).run(String(b.admin_whatsapp_number || '').trim());
  }
  res.json({ ok: true });
});

app.get('/api/admin/reports', requireAdminAuth, (_req, res) => {
  const byPackage = db
    .prepare(
      `SELECT package_name,
              COUNT(*) as total_orders,
              SUM(CASE WHEN payment_status = 'VERIFIED_PAID' THEN 1 ELSE 0 END) as verified_orders,
              COALESCE(SUM(CASE WHEN payment_status = 'VERIFIED_PAID' AND order_status != 'CANCELLED' THEN total_payable_tzs ELSE 0 END), 0) as verified_revenue_tzs
       FROM orders GROUP BY package_name ORDER BY verified_revenue_tzs DESC`
    )
    .all();

  const byPaymentMethod = db
    .prepare(
      `SELECT COALESCE(NULLIF(payment_method_name, ''), 'Haijachaguliwa') as method_name,
              COUNT(*) as total_orders,
              COALESCE(SUM(CASE WHEN payment_status = 'VERIFIED_PAID' AND order_status != 'CANCELLED' THEN total_payable_tzs ELSE 0 END), 0) as verified_revenue_tzs
       FROM orders GROUP BY method_name ORDER BY total_orders DESC`
    )
    .all();

  const byRegion = db
    .prepare(
      `SELECT CASE WHEN location_scope = 'tanzania' THEN region_name ELSE country_name END as destination,
              location_scope,
              COUNT(*) as total_orders,
              COALESCE(SUM(CASE WHEN payment_status = 'VERIFIED_PAID' AND order_status != 'CANCELLED' THEN total_payable_tzs ELSE 0 END), 0) as verified_revenue_tzs
       FROM orders GROUP BY destination, location_scope ORDER BY total_orders DESC LIMIT 20`
    )
    .all();

  const byUtmSource = db
    .prepare(
      `SELECT COALESCE(NULLIF(utm_source, ''), 'Direct / Organic') as utm_source,
              COALESCE(NULLIF(utm_campaign, ''), '-') as utm_campaign,
              COUNT(*) as total_orders,
              SUM(CASE WHEN payment_status = 'VERIFIED_PAID' THEN 1 ELSE 0 END) as verified_orders,
              COALESCE(SUM(CASE WHEN payment_status = 'VERIFIED_PAID' AND order_status != 'CANCELLED' THEN total_payable_tzs ELSE 0 END), 0) as verified_revenue_tzs
       FROM orders GROUP BY utm_source, utm_campaign ORDER BY total_orders DESC`
    )
    .all();

  res.json({ byPackage, byPaymentMethod, byRegion, byUtmSource });
});

app.post('/api/admin/account/password', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');
  if (newPassword.length < 8) {
    res.status(400).json({ error: 'Nenosiri jipya lazima liwe na angalau herufi 8.' });
    return;
  }
  if (confirmPassword && newPassword !== confirmPassword) {
    res.status(400).json({ error: 'Nenosiri jipya na uhakiki wake havifanani.' });
    return;
  }

  const user = db.prepare('SELECT id, password_hash FROM admin_users WHERE id = ?').get(req.admin!.id) as
    | { id: number; password_hash: string }
    | undefined;

  if (!user || (!isEnvPasscodeConfigured() && !verifyPassword(currentPassword, user.password_hash))) {
    res.status(401).json({ error: 'Nenosiri la sasa si sahihi.' });
    return;
  }

  db.prepare('UPDATE admin_users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
  res.json({ ok: true });
});

app.get('/api/admin/team', requireAdminAuth, (_req, res) => {
  const members = db
    .prepare('SELECT id, email, name, role, created_at, last_login_at FROM admin_users ORDER BY id ASC')
    .all();
  res.json({ members });
});

app.post('/api/admin/team/invite', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  const role = req.body?.role === 'owner' ? 'owner' : 'supervisor';
  const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const codeHash = hashSessionToken(rawCode);
  const expiresAt = new Date(Date.now() + 24 * 3600 * 1000).toISOString();

  db.prepare('DELETE FROM admin_invite_codes WHERE expires_at < ? OR consumed_at IS NOT NULL').run(
    new Date().toISOString()
  );
  db.prepare(
    `INSERT INTO admin_invite_codes (code_hash, role, created_by_admin_id, expires_at)
     VALUES (?, ?, ?, ?)`
  ).run(codeHash, role, req.admin!.id, expiresAt);

  res.status(201).json({ inviteCode: rawCode, role, expiresAt });
});

app.delete('/api/admin/team/:id', requireAdminAuth, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.admin!.id) {
    res.status(400).json({ error: 'Huwezi kufuta akaunti yako mwenyewe uliyoingia nayo.' });
    return;
  }
  db.prepare('DELETE FROM admin_users WHERE id = ?').run(targetId);
  res.json({ ok: true });
});

// ============================================================
// HTML SERVING WITH DYNAMIC OPEN GRAPH METADATA FOR SOCIAL ADS
// ============================================================

function injectDynamicOpenGraph(html: string, req: Request): string {
  const website = db.prepare('SELECT * FROM website_settings WHERE id = 1').get() as {
    business_name: string;
    tagline: string;
    hero_image_url: string;
  };
  const baseUrl = getAppBaseUrl(req);
  const pkgMatch = req.path.match(/^\/package\/([a-z0-9-]+)\/?$/i);
  const sokoMatch = req.path.match(/^\/soko\/([a-z0-9-]+)\/?$/i);

  let title = `${website.business_name} — ${website.tagline}`;
  let description = 'Agiza vifurushi vyetu halisi vya asili kwa changamoto za kisukari na shinikizo la damu (pressure).';
  let imageUrl = website.hero_image_url;

  if (pkgMatch || sokoMatch) {
    let targetSlug = pkgMatch ? pkgMatch[1].toLowerCase() : '';
    if (sokoMatch) {
      const camp = db.prepare('SELECT target_path, title FROM campaign_links WHERE slug_code = ?').get(sokoMatch[1].toLowerCase()) as
        | { target_path: string; title: string }
        | undefined;
      if (camp?.target_path) {
        const m = camp.target_path.match(/^\/package\/([a-z0-9-]+)/i);
        if (m) targetSlug = m[1].toLowerCase();
      }
    }
    if (targetSlug) {
      const pkg = db.prepare('SELECT * FROM packages WHERE slug = ? AND active = 1 AND archived = 0').get(targetSlug) as
        | { name: string; subtitle: string; price_tzs: number; details: string; image_url: string }
        | undefined;
      if (pkg) {
        title = `${pkg.name} (TZS ${pkg.price_tzs.toLocaleString('en-US')}) — ${website.business_name}`;
        description = `${pkg.subtitle}. ${pkg.details}`;
        imageUrl = pkg.image_url;
      }
    }
  }

  const safeImg = String(imageUrl || '');
  const absImage = safeImg.startsWith('http') ? safeImg : `${baseUrl}${safeImg.startsWith('/') ? '' : '/'}${safeImg}`;
  const ogUrl = `${baseUrl}${req.originalUrl}`;

  const bootstrapData = getPublicBootstrapData();
  const bootstrapPayload = {
    ...bootstrapData,
    adminStatus: getAdminStatusSnapshot(),
  };
  const safeBootstrapJson = JSON.stringify(bootstrapPayload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

  const isDev = process.env.NODE_ENV !== 'production';
  const devPreloadLinks = isDev
    ? (req.path.startsWith('/admin')
        ? [
            '/src/main.tsx',
            '/src/App.tsx',
            '/src/components/Header.tsx',
            '/src/components/StoreIcons.tsx',
            '/src/components/OfflineIndicator.tsx',
            '/src/components/WhatsAppChatButton.tsx',
            '/src/components/admin/AdminAuthGate.tsx',
            '/src/components/PWAInstallButton.tsx',
            '/src/lib/lucideShim.tsx',
            '/src/lib/api.ts',
            '/src/lib/i18n.tsx',
            '/src/lib/bootstrap.ts',
            '/src/lib/analytics.ts',
          ]
        : [
            '/src/main.tsx',
            '/src/App.tsx',
            '/src/components/Header.tsx',
            '/src/components/StorefrontView.tsx',
            '/src/components/StoreIcons.tsx',
            '/src/components/OfflineIndicator.tsx',
            '/src/components/WhatsAppChatButton.tsx',
            '/src/lib/api.ts',
            '/src/lib/i18n.tsx',
            '/src/lib/bootstrap.ts',
            '/src/lib/analytics.ts',
            '/src/lib/format.ts',
          ]
      )
        .map((href) => `<link rel="modulepreload" href="${href}" />`)
        .join('\n    ')
    : '';

  return html
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
    .replace(
      /<meta name="description" content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeHtml(description)}" />`
    )
    .replace(
      /<meta property="og:title" content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapeHtml(title)}" />`
    )
    .replace(
      /<meta property="og:description" content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapeHtml(description)}" />`
    )
    .replace(
      /<meta property="og:image" content="[^"]*"\s*\/?>/i,
      `<meta property="og:image" content="${escapeHtml(absImage)}" />`
    )
    .replace(
      /<\/head>/i,
      `<meta property="og:url" content="${escapeHtml(ogUrl)}" />\n    ${devPreloadLinks}\n    <script id="agizaflow-bootstrap" type="application/json">${safeBootstrapJson}</script>\n  </head>`
    );
}

async function startServer() {
  const distIndexPath = path.resolve(process.cwd(), 'dist', 'index.html');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(distIndexPath));
  const httpServer = http.createServer(app);
  let devViteServer: { warmupRequest?: (url: string) => Promise<void> } | null = null;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    devViteServer = vite;

    let cachedDevBaseHtml: { html: string; mtimeMs: number } | null = null;
    const getTransformedDevHtml = async (reqUrl: string): Promise<string> => {
      const indexHtmlPath = path.resolve(process.cwd(), 'index.html');
      const mtimeMs = fs.statSync(indexHtmlPath).mtimeMs;
      if (cachedDevBaseHtml && cachedDevBaseHtml.mtimeMs === mtimeMs) {
        return cachedDevBaseHtml.html;
      }
      const rawHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
      const transformed = await vite.transformIndexHtml(reqUrl, rawHtml);
      cachedDevBaseHtml = { html: transformed, mtimeMs };
      return transformed;
    };

    app.get(['/', '/soko', '/soko/:code', '/package/:slug', '/checkout', '/track', '/admin', '/jisajili', '/account'], async (req, res, next) => {
      try {
        const transformed = await getTransformedDevHtml(req.originalUrl);
        res
          .status(200)
          .set({
            'Content-Type': 'text/html',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          })
          .send(injectDynamicOpenGraph(transformed, req));
      } catch (e) {
        next(e);
      }
    });

    app.get('/manifest.webmanifest', (_req, res) => {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({
        id: '/',
        name: 'AgizaFlow Botanicals',
        short_name: 'AgizaFlow',
        description: 'Mfumo wa mauzo ya vifurushi na usimamizi wa oda wa AgizaFlow Botanicals.',
        theme_color: '#14532D',
        background_color: '#FAF8F5',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      });
    });

    app.use(
      '/src/assets/images',
      express.static(path.resolve(process.cwd(), 'src/assets/images'), {
        maxAge: '30d',
      })
    );

    app.use((req, res, next) => {
      if (/^\/(pwa-.*\.png|apple-touch-icon\.png|icon\.svg)$/.test(req.path)) {
        res.setHeader('Cache-Control', 'public, max-age=604800');
      }
      next();
    });

    app.use(vite.middlewares);

    app.get('*', async (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      try {
        const transformed = await getTransformedDevHtml(req.originalUrl);
        res
          .status(200)
          .set({
            'Content-Type': 'text/html',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          })
          .send(injectDynamicOpenGraph(transformed, req));
      } catch (e) {
        next(e);
      }
    });
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexFile = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexFile)) {
      console.log('Production build output not found; running Vite build automatically...');
      const { build } = await import('vite');
      await build();
    }
    let cachedProdHtml: string | null = null;
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '365d',
        immutable: true,
      })
    );
    app.use(
      '/src/assets/images',
      express.static(path.join(distDir, 'src/assets/images'), {
        maxAge: '30d',
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '7d',
        setHeaders: (res, filePath) => {
          if (/(^|\/)(sw\.js|workbox-.*\.js|manifest\.webmanifest)$/.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      if (!cachedProdHtml) {
        if (!fs.existsSync(indexFile)) {
          res.status(404).send('Build output not found. Run npm run build.');
          return;
        }
        cachedProdHtml = fs.readFileSync(indexFile, 'utf-8');
      }
      res
        .status(200)
        .set({
          'Content-Type': 'text/html',
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        })
        .send(injectDynamicOpenGraph(cachedProdHtml, req));
    });
  }

  // Return JSON 404 and JSON errors for all /api/* routes instead of HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Njia ya API haikupatikana.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', err);
    if (res.headersSent) return;
    const rawStatus = (err as { status?: number })?.status || 500;
    const status = rawStatus === 403 ? 401 : rawStatus === 503 ? 500 : rawStatus;
    const msg = err instanceof Error ? err.message : 'Hitilafu ya ndani ya server.';
    res.status(status).json({ error: msg });
  });

  httpServer.requestTimeout = 120000;
  httpServer.keepAliveTimeout = 65000;

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AgizaFlow server running on http://0.0.0.0:${PORT}`);
    if (devViteServer?.warmupRequest) {
      const warmupTargets = [
        '/src/main.tsx',
        '/src/App.tsx',
        '/src/index.css',
        '/src/components/StorefrontView.tsx',
        '/src/components/admin/AdminAuthGate.tsx',
        '/src/components/AdminDashboard.tsx',
      ];
      for (const target of warmupTargets) {
        devViteServer.warmupRequest(target).catch(() => {});
      }
    }
  });
}

startServer();
