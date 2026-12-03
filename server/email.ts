import crypto from 'crypto';
import { db } from './db.ts';

export interface OtpDispatchResult {
  delivered: boolean;
  provider: 'resend' | 'webhook' | 'not_configured';
  detail: string;
}

const OTP_TTL_MINUTES = 10;

export function hashOtpCode(email: string, code: string): string {
  return crypto
    .createHash('sha256')
    .update(`${email.trim().toLowerCase()}:${code.trim()}`)
    .digest('hex');
}

export async function issueAndSendEmailVerificationCode(params: {
  userId: number;
  email: string;
  fullName: string;
  businessName: string;
}): Promise<OtpDispatchResult> {
  const cleanEmail = params.email.trim().toLowerCase();
  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = hashOtpCode(cleanEmail, code);
  const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();

  // Invalidate any previous unconsumed OTPs for this user
  db.prepare(
    "UPDATE email_verification_codes SET consumed_at = datetime('now') WHERE user_id = ? AND consumed_at IS NULL"
  ).run(params.userId);

  db.prepare(
    `INSERT INTO email_verification_codes (user_id, email, code_hash, attempts, expires_at)
     VALUES (?, ?, ?, 0, ?)`
  ).run(params.userId, cleanEmail, codeHash, expiresAt);

  const subject = `Namba ya Uthibitisho (Verification Code) — ${params.businessName}`;
  const textBody = [
    `Habari ${params.fullName || 'Mteja'},`,
    '',
    `Tumia namba hii ya uthibitisho (Verification Code) kukamilisha usajili na kuimarisha usalama wa akaunti yako ya ${params.businessName}:`,
    '',
    `CODE YAKO: ${code}`,
    '',
    `Code hii itaisha muda wake baada ya dakika ${OTP_TTL_MINUTES}. Usimpe mtu yeyote code hii.`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 12px;color:#14532D;">${params.businessName}</h2>
      <p style="color:#374151;font-size:14px;line-height:1.5;">
        Habari <strong>${params.fullName || 'Mteja'}</strong>,<br/>
        Ingiza code hii hapa chini kuthibitisha email yako na kulinda akaunti yako:
      </p>
      <div style="margin:20px 0;padding:16px;background:#FAF8F5;border:1px solid #d6d3d1;border-radius:8px;text-align:center;font-size:28px;font-weight:700;letter-spacing:6px;color:#14532D;">
        ${code}
      </div>
      <p style="color:#6b7280;font-size:12px;">Code hii inadumu kwa dakika ${OTP_TTL_MINUTES} pekee.</p>
    </div>
  `;

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const emailFrom = (process.env.EMAIL_FROM || '').trim() || 'onboarding@resend.dev';
  if (resendKey) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: emailFrom,
          to: [cleanEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });
      if (response.ok) {
        return {
          delivered: true,
          provider: 'resend',
          detail: `Code ya tarakimu 6 imetumwa kwenye email yako (${cleanEmail}).`,
        };
      }
      const errText = await response.text();
      return {
        delivered: false,
        provider: 'resend',
        detail: `Imeshindwa kutuma email kupitia Resend (HTTP ${response.status}): ${errText.slice(0, 140)}`,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: 'resend',
        detail: `Hitilafu ya mtandao kutuma email: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const webhookUrl = (process.env.EMAIL_WEBHOOK_URL || '').trim();
  if (webhookUrl) {
    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: cleanEmail,
          subject,
          text: textBody,
          html: htmlBody,
          purpose: 'email_verification_code',
        }),
      });
      if (response.ok) {
        return {
          delivered: true,
          provider: 'webhook',
          detail: `Code ya tarakimu 6 imetumwa kwenye email yako (${cleanEmail}).`,
        };
      }
      return {
        delivered: false,
        provider: 'webhook',
        detail: `Huduma ya email imerudisha hitilafu (HTTP ${response.status}).`,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: 'webhook',
        detail: `Hitilafu ya kutuma email: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  return {
    delivered: false,
    provider: 'not_configured',
    detail:
      'Huduma ya kutuma email (RESEND_API_KEY au EMAIL_WEBHOOK_URL) haijasanidiwa kwenye Secrets za seva. Tafadhali weka RESEND_API_KEY au EMAIL_WEBHOOK_URL ili code ya uthibitisho itumwe.',
  };
}
