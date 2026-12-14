import { json, type Env } from '../_auth';
import { loadPaymentProviders } from '../_payments';

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function decodeWebhookSecret(secret: string): Uint8Array {
  const raw = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  try {
    const bin = atob(raw);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return new TextEncoder().encode(secret);
  }
}

async function verifyStandardWebhookSignature(
  rawBody: string,
  headers: Headers,
  secret: string
): Promise<boolean> {
  const webhookId = (headers.get('webhook-id') || '').trim();
  const webhookTimestamp = (headers.get('webhook-timestamp') || '').trim();
  const webhookSignature = (headers.get('webhook-signature') || '').trim();
  if (!webhookId || !webhookTimestamp || !webhookSignature) return false;

  const tsNum = Number(webhookTimestamp);
  if (!Number.isFinite(tsNum)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > 600) return false;

  const keyBytes = decodeWebhookSecret(secret);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const sigBuf = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(signedContent));
  const sigBytes = new Uint8Array(sigBuf);
  let bin = '';
  for (let i = 0; i < sigBytes.length; i++) bin += String.fromCharCode(sigBytes[i]);
  const expectedB64 = btoa(bin);

  const candidates = webhookSignature.split(/\s+/).filter(Boolean);
  for (const entry of candidates) {
    const [version, sig] = entry.split(',');
    if (version === 'v1' && sig && timingSafeEqual(sig, expectedB64)) {
      return true;
    }
  }
  return false;
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    if (!context.env.DB) {
      return json({ ok: false, error: 'Database not configured.' }, 500);
    }

    const rawBody = await context.request.text();
    const providers = await loadPaymentProviders(context.env.DB);
    const dodo = providers.find((p) => p.id === 'dodopayments');
    const webhookSecret = (dodo?.secretKey || '').trim();

    if (!webhookSecret) {
      return json({ ok: false, error: 'Dodo Payments webhook secret not configured in /admin.' }, 403);
    }

    const valid = await verifyStandardWebhookSignature(rawBody, context.request.headers, webhookSecret);
    if (!valid) {
      return json({ ok: false, error: 'Invalid Dodo webhook signature.' }, 401);
    }

    const payload = JSON.parse(rawBody) as { type?: string; data?: Record<string, any> };
    const eventType = String(payload.type || '').toLowerCase();
    const data = payload.data || {};
    const email = String(data.customer?.email || data.billing?.email || '').trim().toLowerCase();
    const orderId = String(data.payment_id || data.checkout_session_id || '').trim().slice(0, 64);
    const rawAmount = Number(data.total_amount ?? data.settlement_amount ?? 0);
    const amountUsd = rawAmount >= 1000 ? Math.round(rawAmount / 100) : rawAmount > 0 ? Math.round(rawAmount) : 99;

    if (eventType === 'payment.succeeded') {
      if (email) {
        const existing = await context.env.DB.prepare(
          "SELECT id FROM submissions WHERE LOWER(contact_email) = ? AND status = 'pending' ORDER BY id DESC LIMIT 1"
        )
          .bind(email)
          .first<{ id: number }>();

        if (existing?.id) {
          await context.env.DB.prepare(
            "UPDATE submissions SET status = 'paid', plan = 'featured', amount_usd = ? WHERE id = ?"
          )
            .bind(amountUsd, existing.id)
            .run();
          return json({ ok: true, action: 'updated', submission_id: existing.id, order_id: orderId });
        }
      }

      const itemTitle = String(
        data.product_cart?.[0]?.product_name || data.metadata?.tool_name || 'Dodo Featured Order'
      ).slice(0, 80);
      let subReferrer = String(data.metadata?.mf_attr || data.metadata?.referrer || '').trim().slice(0, 200);
      try {
        try { await context.env.DB.prepare("ALTER TABLE submissions ADD COLUMN referrer TEXT DEFAULT ''").run(); } catch {}
        if (!subReferrer) {
          const recentCk = await context.env.DB.prepare(
            "SELECT referrer FROM events WHERE type = 'checkout_click' AND referrer != '' AND created_at >= datetime('now', '-45 minutes') ORDER BY id DESC LIMIT 1"
          ).first<{ referrer?: string }>();
          if (recentCk?.referrer) subReferrer = String(recentCk.referrer).slice(0, 200);
        }
      } catch {}
      const inserted = await context.env.DB.prepare(
        'INSERT INTO submissions (tool_name, website_url, source_url, category, description, contact_email, plan, amount_usd, status, referrer) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(
          `${itemTitle}${orderId ? ` (#${orderId})` : ''}`.slice(0, 100),
          'https://dodopayments.com',
          '',
          'Featured Order',
          `Auto-recorded via Dodo Payments Webhook${orderId ? ` · Payment ${orderId}` : ''}`,
          email || 'unknown@buyer',
          'featured',
          amountUsd,
          'paid',
          subReferrer
        )
        .run();

      return json({ ok: true, action: 'created', submission_id: inserted.meta?.last_row_id, order_id: orderId });
    }

    if ((eventType === 'refund.succeeded' || eventType === 'dispute.opened') && email) {
      const existing = await context.env.DB.prepare(
        "SELECT id FROM submissions WHERE LOWER(contact_email) = ? AND status = 'paid' ORDER BY id DESC LIMIT 1"
      )
        .bind(email)
        .first<{ id: number }>();

      if (existing?.id) {
        await context.env.DB.prepare("UPDATE submissions SET status = 'refunded' WHERE id = ?")
          .bind(existing.id)
          .run();
        return json({ ok: true, action: 'refunded', submission_id: existing.id });
      }
    }

    return json({ ok: true, ignored: true, event: eventType || 'unknown' });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || 'Dodo webhook processing failed.' }, 500);
  }
};
