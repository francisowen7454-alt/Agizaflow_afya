import { db } from './db.ts';

export interface OrderNotificationPayload {
  orderId: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  packageName: string;
  packagePriceTzs: number;
  paymentMethodName: string;
  payerName?: string;
  payerPhone?: string;
  transactionReference?: string;
  evidenceImageUrl?: string;
  fulfillmentMethod: 'delivery' | 'pickup';
  destinationRegionOrCountry: string;
  districtOrCity: string;
  transportCompanyName?: string;
  collectorSummary?: string;
  paymentStatus: string;
  appBaseUrl: string;
}

export interface WhatsAppDispatchResult {
  mode: 'whatsapp_cloud_api' | 'whatsapp_click_to_chat' | 'not_configured';
  delivered: boolean;
  adminPhone?: string;
  evidenceImageUrl?: string;
  clickToChatUrl?: string;
  messagePreview: string;
  detail: string;
}

export function sanitizePhoneE164(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits.slice(1);
  if (digits.startsWith('0') && digits.length >= 10) {
    return `255${digits.slice(1)}`;
  }
  return digits;
}

export function getEffectiveAdminWhatsAppNumber(): string {
  const wa = db.prepare('SELECT admin_whatsapp_number FROM whatsapp_config WHERE id = 1').get() as
    | { admin_whatsapp_number: string }
    | undefined;
  const fromWa = sanitizePhoneE164(wa?.admin_whatsapp_number || '');
  if (fromWa) return fromWa;

  const site = db.prepare('SELECT contact_phone FROM website_settings WHERE id = 1').get() as
    | { contact_phone: string }
    | undefined;
  return sanitizePhoneE164(site?.contact_phone || '');
}

export function buildAdminOrderWhatsAppMessage(payload: OrderNotificationPayload): string {
  const adminLink = `${payload.appBaseUrl.replace(/\/$/, '')}/admin?order=${encodeURIComponent(payload.orderNumber)}`;
  const lines = [
    `*ODA MPYA / UTHIBITISHO WA MALIPO — AGIZAFLOW*`,
    `Namba ya Oda: ${payload.orderNumber}`,
    `Mteja: ${payload.customerName}`,
    `Simu ya Mteja: ${payload.customerPhone}`,
    `Kifurushi: ${payload.packageName}`,
    `Bei ya Kifurushi: TZS ${payload.packagePriceTzs.toLocaleString('en-US')}`,
    `Njia ya Malipo: ${payload.paymentMethodName || 'Bado haijachaguliwa'}`,
    `Jina la Mlipaji: ${payload.payerName || 'Inasubiri'}`,
    ...(payload.payerPhone ? [`Simu Iliyolipa: ${payload.payerPhone}`] : []),
    `Namba ya Muamala (Transaction Ref): ${payload.transactionReference || 'N/A'}`,
    ...(payload.evidenceImageUrl ? [`Picha ya Muamala (Screenshot): ${payload.evidenceImageUrl}`] : []),
    `Njia ya Mzigo: ${payload.fulfillmentMethod === 'delivery' ? 'Usafirishaji (Delivery)' : 'Kuchukua (Pickup)'}`,
    `Mkoa / Nchi: ${payload.destinationRegionOrCountry}`,
    `Wilaya / Mji: ${payload.districtOrCity}`,
    `Usafiri: ${payload.transportCompanyName || (payload.fulfillmentMethod === 'pickup' ? 'Customer Pickup' : 'Seller Confirmation Pending')}`,
  ];

  if (payload.collectorSummary) {
    lines.push(`Taarifa za Mchukuaji: ${payload.collectorSummary}`);
  }

  lines.push(`Hali ya Malipo: ${payload.paymentStatus}`);
  lines.push(`Kagua Oda (Admin): ${adminLink}`);

  return lines.join('\n');
}

export async function dispatchAdminWhatsAppNotification(
  payload: OrderNotificationPayload,
  eventType: string
): Promise<WhatsAppDispatchResult> {
  const config = db.prepare('SELECT * FROM whatsapp_config WHERE id = 1').get() as
    | {
        admin_whatsapp_number: string;
        api_mode: 'cloud_api' | 'click_to_chat';
        phone_number_id: string;
      }
    | undefined;

  const message = buildAdminOrderWhatsAppMessage(payload);
  const adminPhone = getEffectiveAdminWhatsAppNumber();
  const apiToken = (process.env.WHATSAPP_CLOUD_API_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || config?.phone_number_id || '').trim();

  if (!adminPhone) {
    db.prepare(
      `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
       VALUES (?, 'admin', 'whatsapp_not_configured', '', ?, ?, 'not_configured', 'Admin WhatsApp number not configured')`
    ).run(payload.orderId, eventType, message);

    return {
      mode: 'not_configured',
      delivered: false,
      evidenceImageUrl: payload.evidenceImageUrl,
      messagePreview: message,
      detail: 'Namba ya WhatsApp ya msimamizi haijawekwa bado kwenye General Settings.',
    };
  }

  const clickToChatUrl = `https://wa.me/${adminPhone}?text=${encodeURIComponent(message)}`;

  if (config?.api_mode === 'cloud_api' && apiToken && phoneNumberId) {
    try {
      const canSendImage =
        Boolean(payload.evidenceImageUrl) &&
        payload.evidenceImageUrl!.startsWith('https://') &&
        !payload.evidenceImageUrl!.includes('localhost') &&
        !payload.evidenceImageUrl!.includes('127.0.0.1');

      const requestPayload = canSendImage
        ? {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: adminPhone,
            type: 'image',
            image: {
              link: payload.evidenceImageUrl,
              caption: message.slice(0, 1024),
            },
          }
        : {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: adminPhone,
            type: 'text',
            text: {
              preview_url: true,
              body: message,
            },
          };

      let response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestPayload),
      });

      // Fallback to text message if Meta Cloud API couldn't fetch the image URL
      if (!response.ok && canSendImage) {
        response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: adminPhone,
            type: 'text',
            text: { preview_url: true, body: message },
          }),
        });
      }

      const bodyText = await response.text();
      if (response.ok) {
        db.prepare(
          `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
           VALUES (?, 'admin', 'whatsapp_cloud_api', ?, ?, ?, 'sent', ?)`
        ).run(payload.orderId, adminPhone, eventType, message, bodyText);

        return {
          mode: 'whatsapp_cloud_api',
          delivered: true,
          adminPhone,
          evidenceImageUrl: payload.evidenceImageUrl,
          clickToChatUrl,
          messagePreview: message,
          detail: 'Picha ya muamala na namba ya muamala zimetumwa moja kwa moja WhatsApp ya msimamizi.',
        };
      }

      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'admin', 'whatsapp_cloud_api', ?, ?, ?, 'failed', ?)`
      ).run(payload.orderId, adminPhone, eventType, message, `HTTP ${response.status}: ${bodyText}`);

      return {
        mode: 'whatsapp_click_to_chat',
        delivered: false,
        adminPhone,
        evidenceImageUrl: payload.evidenceImageUrl,
        clickToChatUrl,
        messagePreview: message,
        detail: `WhatsApp Cloud API returned HTTP ${response.status}. Bofya kitufe chini kutuma picha na namba ya muamala moja kwa moja WhatsApp ya msimamizi.`,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'admin', 'whatsapp_cloud_api', ?, ?, ?, 'failed', ?)`
      ).run(payload.orderId, adminPhone, eventType, message, errMsg);

      return {
        mode: 'whatsapp_click_to_chat',
        delivered: false,
        adminPhone,
        evidenceImageUrl: payload.evidenceImageUrl,
        clickToChatUrl,
        messagePreview: message,
        detail: `Bofya kitufe chini kutuma picha na namba ya muamala moja kwa moja WhatsApp ya msimamizi.`,
      };
    }
  }

  // Click-to-chat fallback
  db.prepare(
    `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
     VALUES (?, 'admin', 'whatsapp_click_to_chat', ?, ?, ?, 'fallback_manual', 'Prefilled WhatsApp message with transaction ref and evidence image link created')`
  ).run(payload.orderId, adminPhone, eventType, message);

  return {
    mode: 'whatsapp_click_to_chat',
    delivered: false,
    adminPhone,
    evidenceImageUrl: payload.evidenceImageUrl,
    clickToChatUrl,
    messagePreview: message,
    detail: 'Bofya kitufe hapa chini kutuma picha na namba ya muamala moja kwa moja kwenye WhatsApp ya msimamizi.',
  };
}

export interface CustomerNotificationDispatchResult {
  whatsappMode: 'whatsapp_cloud_api' | 'whatsapp_click_to_chat' | 'disabled' | 'no_phone';
  whatsappDelivered: boolean;
  whatsappPhone: string;
  whatsappUrl?: string;
  messageBody: string;
  detail: string;
  results: Array<{ channel: string; status: string; detail: string }>;
}

export async function dispatchCustomerNotification(params: {
  orderId: number;
  orderNumber: string;
  customerPhone: string;
  customerEmail?: string;
  eventType: string;
  messageBody: string;
}): Promise<CustomerNotificationDispatchResult> {
  const config = db.prepare('SELECT * FROM whatsapp_config WHERE id = 1').get() as
    | { api_mode: string; phone_number_id: string; notify_customer_updates: number }
    | undefined;

  const results: Array<{ channel: string; status: string; detail: string }> = [];
  const custPhone = sanitizePhoneE164(params.customerPhone);
  const whatsappUrl = custPhone
    ? `https://wa.me/${custPhone}?text=${encodeURIComponent(params.messageBody)}`
    : undefined;

  if (!config || !config.notify_customer_updates) {
    return {
      whatsappMode: 'disabled',
      whatsappDelivered: false,
      whatsappPhone: custPhone,
      whatsappUrl,
      messageBody: params.messageBody,
      detail: 'Arifa kwa wateja zimezimwa kwenye WhatsApp Settings.',
      results: [{ channel: 'system', status: 'skipped', detail: 'Customer notifications disabled' }],
    };
  }

  if (!custPhone) {
    return {
      whatsappMode: 'no_phone',
      whatsappDelivered: false,
      whatsappPhone: '',
      messageBody: params.messageBody,
      detail: 'Mteja hana namba sahihi ya WhatsApp/simu.',
      results: [{ channel: 'whatsapp', status: 'skipped', detail: 'No valid phone number' }],
    };
  }

  const apiToken = (process.env.WHATSAPP_CLOUD_API_TOKEN || '').trim();
  const phoneNumberId = (process.env.WHATSAPP_PHONE_NUMBER_ID || config.phone_number_id || '').trim();

  let whatsappMode: CustomerNotificationDispatchResult['whatsappMode'] = 'whatsapp_click_to_chat';
  let whatsappDelivered = false;
  let detail = `WhatsApp Cloud API haijaunganishwa bado. Tumia link ya moja kwa moja kumtumia mteja (+${custPhone}).`;

  if (apiToken && phoneNumberId) {
    try {
      const response = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: custPhone,
          type: 'text',
          text: { body: params.messageBody },
        }),
      });
      const text = await response.text();
      const status = response.ok ? 'sent' : 'failed';
      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'customer', 'whatsapp_cloud_api', ?, ?, ?, ?, ?)`
      ).run(params.orderId, custPhone, params.eventType, params.messageBody, status, text);
      results.push({ channel: 'whatsapp_cloud_api', status, detail: response.ok ? 'Delivered via WhatsApp API' : text });
      if (response.ok) {
        whatsappMode = 'whatsapp_cloud_api';
        whatsappDelivered = true;
        detail = `Ujumbe wa WhatsApp umetumwa moja kwa moja (Cloud API) kwenda +${custPhone}.`;
      } else {
        detail = `WhatsApp Cloud API imeshindwa (HTTP ${response.status}). Tumia link ya Click-to-Chat kwenda +${custPhone}.`;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'customer', 'whatsapp_cloud_api', ?, ?, ?, 'failed', ?)`
      ).run(params.orderId, custPhone, params.eventType, params.messageBody, msg);
      results.push({ channel: 'whatsapp_cloud_api', status: 'failed', detail: msg });
      detail = `Hitilafu ya mtandao wa WhatsApp API (${msg}). Tumia link ya Click-to-Chat kwenda +${custPhone}.`;
    }
  } else {
    db.prepare(
      `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
       VALUES (?, 'customer', 'whatsapp_click_to_chat', ?, ?, ?, 'fallback_manual', 'Manual customer WhatsApp link generated')`
    ).run(params.orderId, custPhone, params.eventType, params.messageBody);
    results.push({ channel: 'whatsapp_click_to_chat', status: 'fallback_manual', detail: 'Click-to-chat link generated' });
  }

  // Optional SMS webhook
  const smsWebhook = (process.env.SMS_WEBHOOK_URL || '').trim();
  if (smsWebhook && custPhone) {
    try {
      const res = await fetch(smsWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: `+${custPhone}`, message: params.messageBody, orderNumber: params.orderNumber }),
      });
      const text = await res.text();
      const status = res.ok ? 'sent' : 'failed';
      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'customer', 'sms', ?, ?, ?, ?, ?)`
      ).run(params.orderId, custPhone, params.eventType, params.messageBody, status, text);
      results.push({ channel: 'sms', status, detail: res.ok ? 'SMS webhook delivered' : text });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'customer', 'sms', ?, ?, ?, 'failed', ?)`
      ).run(params.orderId, custPhone, params.eventType, params.messageBody, msg);
      results.push({ channel: 'sms', status: 'failed', detail: msg });
    }
  }

  // Optional Email webhook
  const emailWebhook = (process.env.EMAIL_WEBHOOK_URL || '').trim();
  if (emailWebhook && params.customerEmail) {
    try {
      const res = await fetch(emailWebhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: params.customerEmail,
          subject: `Taarifa ya Oda ${params.orderNumber}`,
          text: params.messageBody,
        }),
      });
      const text = await res.text();
      const status = res.ok ? 'sent' : 'failed';
      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'customer', 'email', ?, ?, ?, ?, ?)`
      ).run(params.orderId, params.customerEmail, params.eventType, params.messageBody, status, text);
      results.push({ channel: 'email', status, detail: res.ok ? 'Email webhook delivered' : text });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      db.prepare(
        `INSERT INTO notification_history (order_id, recipient_type, channel, recipient_contact, event_type, message_body, delivery_status, provider_response)
         VALUES (?, 'customer', 'email', ?, ?, ?, 'failed', ?)`
      ).run(params.orderId, params.customerEmail, params.eventType, params.messageBody, msg);
      results.push({ channel: 'email', status: 'failed', detail: msg });
    }
  }

  return {
    whatsappMode,
    whatsappDelivered,
    whatsappPhone: custPhone,
    whatsappUrl,
    messageBody: params.messageBody,
    detail,
    results,
  };
}
