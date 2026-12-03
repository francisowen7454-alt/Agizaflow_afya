import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

export interface AdminUserRecord {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  role: string;
  created_at: string;
  last_login_at: string | null;
}

export interface AuthenticatedRequest extends Request {
  admin?: {
    id: number;
    email: string;
    name: string;
    role: string;
  };
}

const SESSION_TTL_HOURS = 12;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function verifyEnvPasscode(candidate: string): boolean {
  const configured = (process.env.ADMIN_PASSCODE || '').trim();
  if (!configured) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(configured);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean((process.env.ADMIN_PASSCODE || '').trim());
}

export function hasAnyAdminUser(): boolean {
  const row = db.prepare('SELECT COUNT(*) as c FROM admin_users').get() as { c: number };
  return row.c > 0;
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSessionForAdmin(adminId: number): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();

  db.prepare('DELETE FROM admin_sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO admin_sessions (token_hash, admin_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    adminId,
    expiresAt
  );
  db.prepare("UPDATE admin_users SET last_login_at = datetime('now') WHERE id = ?").run(adminId);

  return { token, expiresAt };
}

export function revokeSessionToken(token: string): void {
  const tokenHash = hashSessionToken(token);
  db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
}

export function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const rawToken = match[1].trim();
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.expires_at, u.id, u.email, u.name, u.role
       FROM admin_sessions s
       JOIN admin_users u ON u.id = s.admin_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | { expires_at: string; id: number; email: string; name: string; role: string }
    | undefined;

  if (!row) {
    res.status(401).json({ error: 'Invalid or expired admin session' });
    return;
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(tokenHash);
    res.status(401).json({ error: 'Admin session expired' });
    return;
  }

  req.admin = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
  next();
}

export interface CustomerAuthenticatedRequest extends Request {
  customerUser?: {
    id: number;
    fullName: string;
    email: string;
    phone: string;
    whatsappPhone: string;
    authProvider: 'email' | 'google';
    emailVerified: boolean;
  };
}

const CUSTOMER_SESSION_TTL_DAYS = 14;

export function createSessionForCustomer(userId: number): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const expiresAt = new Date(Date.now() + CUSTOMER_SESSION_TTL_DAYS * 24 * 3600 * 1000).toISOString();

  db.prepare('DELETE FROM user_sessions WHERE expires_at < ?').run(new Date().toISOString());
  db.prepare('INSERT INTO user_sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    tokenHash,
    userId,
    expiresAt
  );

  return { token, expiresAt };
}

export function revokeCustomerSessionToken(token: string): void {
  const tokenHash = hashSessionToken(token);
  db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
}

export function requireCustomerAuth(
  req: CustomerAuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    res.status(401).json({ error: 'Tafadhali ingia kwenye akaunti yako kwanza.' });
    return;
  }

  const rawToken = match[1].trim();
  const tokenHash = hashSessionToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.expires_at, u.id, u.full_name, u.email, u.phone, u.whatsapp_phone, u.auth_provider, u.email_verified
       FROM user_sessions s
       JOIN user_accounts u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        expires_at: string;
        id: number;
        full_name: string;
        email: string;
        phone: string;
        whatsapp_phone: string;
        auth_provider: 'email' | 'google';
        email_verified: number;
      }
    | undefined;

  if (!row) {
    res.status(401).json({ error: 'Kikao chako kimeisha au si sahihi. Tafadhali ingia tena.' });
    return;
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM user_sessions WHERE token_hash = ?').run(tokenHash);
    res.status(401).json({ error: 'Kikao chako kimeisha. Tafadhali ingia tena.' });
    return;
  }

  if (!row.email_verified) {
    res.status(401).json({ error: 'Tafadhali thibitisha code ya email yako kwanza.' });
    return;
  }

  req.customerUser = {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    whatsappPhone: row.whatsapp_phone,
    authProvider: row.auth_provider,
    emailVerified: Boolean(row.email_verified),
  };
  next();
}

