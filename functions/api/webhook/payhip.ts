import {json, type Env, invalidateOverviewCache } from '../_auth';
import { loadPaymentProviders } from '../_payments';

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    if (!context.env.DB) {
      return json({ ok: false, error: 'Database not configured.' }, 500);
    }

    const body = (await context.request.json()) as Record<string, any>;
    const providers = await loadPaymentProviders(context.env.DB);
    const payhip = providers.find((p) => p.id === 'payhip');
    const apiKey = (payhip?.secretKey || '').trim();

    if (!apiKey) {
      return json({ ok: false, error: 'Payhip API key not configured in /admin.' }, 403);
    }

    const incomingSig = String(body.signature || '').trim().toLowerCase();
    const expectedSig = await sha256Hex(apiKey);
    if (!incomingSig || !timingSafeEqual(incomingSig, expectedSig)) {
      return json({ ok: false, error: 'Invalid webhook signature.' }, 401);
    }

    const eventType = String(body.type || body.event || '').toLowerCase();
    const email = String(body.email || '').trim().toLowerCase();
    const orderId = String(body.id || '').trim().slice(0, 64);
    const rawPrice = Number(body.price || 0);
    const amountUsd = rawPrice >= 1000 ? Math.round(rawPrice / 100) : rawPrice > 0 ? Math.round(rawPrice) : 99;

    if (eventType === 'paid') {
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

      // Direct checkout without prior /submit form — record so no paid order is ever lost
      const itemTitle = String(body.items?.[0]?.product_name || 'Payhip Featured Order').slice(0, 80);
      const inserted = await context.env.DB.prepare(
        'INSERT INTO submissions (tool_name, website_url, source_url, category, description, contact_email, plan, amount_usd, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(
          `${itemTitle}${orderId ? ` (#${orderId})` : ''}`.slice(0, 100),
          'https://payhip.com',
          '',
          'Featured Order',
          `Auto-recorded via Payhip Webhook${orderId ? ` · Order ${orderId}` : ''}`,
          email || 'unknown@buyer',
          'featured',
          amountUsd,
          'paid'
        )
        .run();

      return json({ ok: true, action: 'created', submission_id: inserted.meta?.last_row_id, order_id: orderId });
    }

    if (eventType === 'refunded' && email) {
      const existing = await context.env.DB.prepare(
        "SELECT id FROM submissions WHERE LOWER(contact_email) = ? AND status = 'paid' ORDER BY id DESC LIMIT 1"
      )
        .bind(email)
        .first<{ id: number }>();

      if (existing?.id) {
        await context.env.DB.prepare("UPDATE submissions SET status = 'refunded' WHERE id = ?")
          .bind(existing.id)
          .run();
        invalidateOverviewCache();
      return json({ ok: true, action: 'refunded', submission_id: existing.id });
      }
    }

    return json({ ok: true, ignored: true, event: eventType || 'unknown' });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || 'Webhook processing failed.' }, 500);
  }
};
