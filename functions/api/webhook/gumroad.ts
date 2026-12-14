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

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    if (!context.env.DB) {
      return json({ ok: false, error: 'Database not configured.' }, 500);
    }

    const contentType = (context.request.headers.get('content-type') || '').toLowerCase();
    let payload: Record<string, string> = {};
    if (contentType.includes('application/json')) {
      const parsed = (await context.request.json()) as Record<string, any>;
      for (const [k, v] of Object.entries(parsed || {})) payload[k] = String(v ?? '');
    } else {
      const text = await context.request.text();
      const params = new URLSearchParams(text);
      for (const [k, v] of params.entries()) payload[k] = v;
    }

    const providers = await loadPaymentProviders(context.env.DB);
    const gumroad = providers.find((p) => p.id === 'gumroad');
    const expectedSecret = (gumroad?.secretKey || '').trim();

    if (!expectedSecret) {
      return json({ ok: false, error: 'Gumroad seller_id / secret not configured in /admin.' }, 403);
    }

    const incomingSellerId = (payload.seller_id || '').trim();
    const urlToken = (new URL(context.request.url).searchParams.get('token') || '').trim();
    const validSeller = incomingSellerId && timingSafeEqual(incomingSellerId, expectedSecret);
    const validToken = urlToken && timingSafeEqual(urlToken, expectedSecret);

    if (!validSeller && !validToken) {
      return json({ ok: false, error: 'Invalid Gumroad seller_id or token.' }, 401);
    }

    // Gumroad "Send test ping to URL" sends test=true
    if (payload.test === 'true') {
      return json({ ok: true, test: true, message: 'Gumroad ping verified.' });
    }

    const email = (payload.email || '').trim().toLowerCase();
    const saleId = (payload.sale_id || '').trim().slice(0, 64);
    const isRefunded = payload.refunded === 'true' || payload.disputed === 'true';
    const rawPrice = Number(payload.price || 0);
    const amountUsd = rawPrice >= 1000 ? Math.round(rawPrice / 100) : rawPrice > 0 ? Math.round(rawPrice) : 99;

    if (isRefunded && email) {
      const existing = await context.env.DB.prepare(
        "SELECT id FROM submissions WHERE LOWER(contact_email) = ? AND status = 'paid' ORDER BY id DESC LIMIT 1"
      )
        .bind(email)
        .first<{ id: number }>();

      if (existing?.id) {
        await context.env.DB.prepare("UPDATE submissions SET status = 'refunded' WHERE id = ?")
          .bind(existing.id)
          .run();
        return json({ ok: true, action: 'refunded', submission_id: existing.id, sale_id: saleId });
      }
      return json({ ok: true, ignored: true, reason: 'no_matching_paid_order' });
    }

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
        return json({ ok: true, action: 'updated', submission_id: existing.id, sale_id: saleId });
      }
    }

    const productName = (payload.product_name || 'Gumroad Featured Order').slice(0, 80);
    const inserted = await context.env.DB.prepare(
      'INSERT INTO submissions (tool_name, website_url, source_url, category, description, contact_email, plan, amount_usd, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
      .bind(
        `${productName}${saleId ? ` (#${saleId})` : ''}`.slice(0, 100),
        'https://gumroad.com',
        '',
        'Featured Order',
        `Auto-recorded via Gumroad Ping${saleId ? ` · Sale ${saleId}` : ''}`,
        email || 'unknown@buyer',
        'featured',
        amountUsd,
        'paid'
      )
      .run();

    return json({ ok: true, action: 'created', submission_id: inserted.meta?.last_row_id, sale_id: saleId });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || 'Gumroad webhook failed.' }, 500);
  }
};
