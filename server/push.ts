import crypto from 'crypto';
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';
import type { Response } from 'express';
import { db } from './db.ts';

interface AdminAlertInput {
  orderId?: number | null;
  orderNumber?: string;
  eventType: string;
  title: string;
  body: string;
  url?: string;
}

const sseClients = new Set<Response>();

export function registerAdminSseClient(res: Response): void {
  sseClients.add(res);
  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function getAppSigningSecret(): string {
  const existing = db
    .prepare("SELECT value FROM app_secrets WHERE key = 'evidence_hmac_secret'")
    .get() as { value: string } | undefined;
  if (existing?.value) return existing.value;

  const generated = crypto.randomBytes(32).toString('hex');
  db.prepare(
    "INSERT OR IGNORE INTO app_secrets (key, value) VALUES ('evidence_hmac_secret', ?)"
  ).run(generated);
  return generated;
}

export function ensureVapidKeys(): { publicKey: string; privateKey: string; subject: string } {
  const envPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:admin@agizaflow.local').trim();

  if (envPublic && envPrivate) {
    setVapidDetails(subject, envPublic, envPrivate);
    return { publicKey: envPublic, privateKey: envPrivate, subject };
  }

  const row = db
    .prepare('SELECT public_key, private_key, subject FROM push_vapid_keys WHERE id = 1')
    .get() as { public_key: string; private_key: string; subject: string } | undefined;

  if (row?.public_key && row?.private_key) {
    setVapidDetails(row.subject || subject, row.public_key, row.private_key);
    return { publicKey: row.public_key, privateKey: row.private_key, subject: row.subject || subject };
  }

  const keys = generateVAPIDKeys();
  db.prepare(
    `INSERT OR REPLACE INTO push_vapid_keys (id, public_key, private_key, subject)
     VALUES (1, ?, ?, ?)`
  ).run(keys.publicKey, keys.privateKey, subject);

  setVapidDetails(subject, keys.publicKey, keys.privateKey);
  return { publicKey: keys.publicKey, privateKey: keys.privateKey, subject };
}

export async function dispatchAdminWebPush(payload: {
  title: string;
  body: string;
  url: string;
  tag: string;
}): Promise<{ sent: number; failed: number }> {
  ensureVapidKeys();
  const subs = db
    .prepare('SELECT id, endpoint, p256dh, auth FROM admin_push_subscriptions')
    .all() as Array<{ id: number; endpoint: string; p256dh: string; auth: string }>;

  if (subs.length === 0) return { sent: 0, failed: 0 };

  let sent = 0;
  let failed = 0;
  const serialized = JSON.stringify(payload);

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          serialized,
          { TTL: 86400 }
        );
        sent++;
        db.prepare(
          "UPDATE admin_push_subscriptions SET last_used_at = datetime('now') WHERE id = ?"
        ).run(sub.id);
      } catch (err: unknown) {
        failed++;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          db.prepare('DELETE FROM admin_push_subscriptions WHERE id = ?').run(sub.id);
        }
      }
    })
  );

  return { sent, failed };
}

export async function recordAndBroadcastAdminAlert(input: AdminAlertInput): Promise<{
  id: number;
  pushResult: { sent: number; failed: number };
}> {
  const targetUrl = input.url || (input.orderNumber ? `/admin?order=${encodeURIComponent(input.orderNumber)}` : '/admin');

  const insert = db
    .prepare(
      `INSERT INTO admin_notifications (order_id, order_number, event_type, title, body, url, is_read)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      input.orderId || null,
      input.orderNumber || '',
      input.eventType,
      input.title,
      input.body,
      targetUrl
    );

  const notificationId = Number(insert.lastInsertRowid);
  const record = db
    .prepare('SELECT * FROM admin_notifications WHERE id = ?')
    .get(notificationId);

  const ssePayload = `event: admin_alert\ndata: ${JSON.stringify(record)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(ssePayload);
    } catch {
      sseClients.delete(client);
    }
  }

  const pushResult = await dispatchAdminWebPush({
    title: input.title,
    body: input.body,
    url: targetUrl,
    tag: input.orderNumber ? `order-${input.orderNumber}` : `alert-${notificationId}`,
  });

  return { id: notificationId, pushResult };
}
