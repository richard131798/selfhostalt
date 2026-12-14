import { json, isAuthenticated, type Env } from '../_auth';
import { invalidateOverviewCache, invalidateMiddlewareSettingsCache } from '../_auth';

const ALLOWED_KEYS = new Set([
  'featured_price_usd',
  'active_payment_provider',
  'payment_providers_json',
  'stripe_feature_url',
  'stripe_webhook_secret',
  'waffo_checkout_url',
  'waffo_api_key',
  'pancake_checkout_url',
  'pancake_api_key',
  'mor_checkout_url',
  'mor_webhook_secret',
  'contact_email',
  'affiliates_json',
  'gsc_verification',
  'bing_verification',
  'head_custom_html',
  'native_ad_html',
  'adsterra_ad_html',
  'ads_enabled',
  'ads_lazy_load',
  'ads_exclude_paths',
  'ads_head_html',
  'ads_txt',
    'dist_channels_json',
    'ai_style_json',
  'ad_slot_top',
  'ad_slot_in_article',
  'ad_slot_bottom',
  'ad_slot_sidebar',
  'cross_promo_json',
  'backlinks_done_json',
  'smart_ads_enabled',
  'resend_from',
  'resend_domain_id',
  'resend_api_key_override',
]);

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  const db = context.env.DB;
  if (!db) return json({ ok: false, error: 'DB binding missing' }, 500);

  const body = (await context.request.json().catch(() => ({}))) as Record<string, unknown>;
  let updated = 0;

  for (const [k, v] of Object.entries(body)) {
    if (!ALLOWED_KEYS.has(k)) continue;
    const strVal =
      (k === 'affiliates_json' || k === 'cross_promo_json' || k === 'backlinks_done_json') && typeof v !== 'string'
        ? JSON.stringify(v)
        : String(v ?? '').trim();
    await db
      .prepare(
        'INSERT INTO settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP'
      )
      .bind(k, strVal)
      .run();
    updated++;
  }

  invalidateOverviewCache();
  invalidateMiddlewareSettingsCache();
  return json({ ok: true, updated });
};
