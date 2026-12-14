import {json, type Env, invalidateOverviewCache } from '../_auth';
import { loadPaymentProviders } from '../_payments';

const EXPECTED_STORE_ID = 'STO_680GyG6pQhXhCbqly8ORBc';
const SIGNATURE_TOLERANCE_MS = 45 * 60 * 1000;

// Waffo Pancake platform-level Production Webhook RSA Public Key (SPKI PEM)
const WAFFO_PROD_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54
iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNX
iRJz6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJ
dwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5
ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo0
9OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1U
dwIDAQAB
-----END PUBLIC KEY-----`;

function parseSignatureHeader(header: string): Record<string, string> {
  const parts: Record<string, string> = {};
  for (const pair of header.split(',')) {
    const [key, ...rest] = pair.split('=');
    if (key && rest.length > 0) {
      parts[key.trim()] = rest.join('=').trim();
    }
  }
  return parts;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function pemToSpkiBytes(pem: string): Uint8Array {
  const stripped = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  return base64ToUint8Array(stripped);
}

async function verifyWaffoSignature(
  rawBody: string,
  signatureHeader: string,
  publicKeyPem: string
): Promise<{ valid: boolean; reason?: string }> {
  const { t, v1 } = parseSignatureHeader(signatureHeader);
  if (!t || !v1) {
    return { valid: false, reason: 'Malformed X-Waffo-Signature header.' };
  }

  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > SIGNATURE_TOLERANCE_MS) {
    return { valid: false, reason: 'Webhook timestamp outside 45-minute tolerance.' };
  }

  try {
    const key = await crypto.subtle.importKey(
      'spki',
      pemToSpkiBytes(publicKeyPem),
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = base64ToUint8Array(v1);
    const payloadBytes = new TextEncoder().encode(`${t}.${rawBody}`);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sigBytes, payloadBytes);
    return ok ? { valid: true } : { valid: false, reason: 'Invalid RSA-SHA256 signature.' };
  } catch (err: any) {
    return { valid: false, reason: err?.message || 'Signature verification error.' };
  }
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    if (!context.env.DB) {
      return json({ ok: false, error: 'Database not configured.' }, 500);
    }

    const rawBody = await context.request.text();
    const sigHeader = (
      context.request.headers.get('X-Waffo-Signature') ||
      context.request.headers.get('x-waffo-signature') ||
      ''
    ).trim();

    if (!sigHeader) {
      return json({ ok: false, error: 'Missing X-Waffo-Signature header.' }, 401);
    }

    // Allow overriding PEM from D1 payment provider config; fallback to Waffo Production Public Key
    const providers = await loadPaymentProviders(context.env.DB);
    const pancake = providers.find((p) => p.id === 'pancake');
    const configuredKey = (pancake?.secretKey || '').trim();
    const publicKeyPem = configuredKey.includes('BEGIN PUBLIC KEY') ? configuredKey : WAFFO_PROD_PUBLIC_KEY_PEM;

    const verifyResult = await verifyWaffoSignature(rawBody, sigHeader, publicKeyPem);
    if (!verifyResult.valid) {
      return json({ ok: false, error: verifyResult.reason || 'Invalid Waffo signature.' }, 401);
    }

    const body = JSON.parse(rawBody || '{}') as Record<string, any>;
    const storeId = String(body.storeId || '').trim();
    if (storeId && storeId !== EXPECTED_STORE_ID) {
      return json({ ok: false, error: 'Store ID mismatch.' }, 403);
    }

    const mode = String(body.mode || 'prod').toLowerCase();
    const eventType = String(body.eventType || '').toLowerCase();
    const data = (body.data || {}) as Record<string, any>;
    const email = String(data.buyerEmail || '').trim().toLowerCase();
    const orderId = String(data.orderId || body.eventId || body.id || '').trim().slice(0, 64);
    const productName = String(data.productName || 'Waffo Pancake Featured Order').slice(0, 80);

    // Support both new structured listPrice object and chargedAmount / legacy amount
    const rawAmount =
      (typeof data.listPrice === 'object' && data.listPrice !== null
        ? data.listPrice.subtotal ?? data.listPrice.total
        : data.listPrice) ??
      data.chargedAmount ??
      data.amount ??
      0;
    const parsedAmount = Number(rawAmount);
    const amountUsd = Number.isFinite(parsedAmount) && parsedAmount > 0 ? Math.round(parsedAmount) : 99;

    // Acknowledge test-mode webhook deliveries cleanly without polluting prod orders
    if (mode === 'test') {
      return json({ ok: true, mode: 'test', eventType, orderId, message: 'Test webhook verified.' });
    }

    if (eventType === 'order.completed') {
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

      const inserted = await context.env.DB.prepare(
        'INSERT INTO submissions (tool_name, website_url, source_url, category, description, contact_email, plan, amount_usd, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(
          `${productName}${orderId ? ` (#${orderId})` : ''}`.slice(0, 100),
          'https://pancake.waffo.ai',
          '',
          'Featured Order',
          `Auto-recorded via Waffo Pancake Webhook (RSA-SHA256 verified)${orderId ? ` · Order ${orderId}` : ''}`,
          email || 'unknown@buyer',
          'featured',
          amountUsd,
          'paid'
        )
        .run();

      return json({ ok: true, action: 'created', submission_id: inserted.meta?.last_row_id, order_id: orderId });
    }

    if (eventType === 'refund.succeeded' && email) {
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
      return json({ ok: true, action: 'refunded', submission_id: existing.id, order_id: orderId });
      }
    }

    return json({ ok: true, ignored: true, eventType: eventType || 'unknown' });
  } catch (e: any) {
    return json({ ok: false, error: e?.message || 'Waffo Pancake webhook failed.' }, 500);
  }
};
