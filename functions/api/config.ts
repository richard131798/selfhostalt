import { json, type Env } from './_auth';
import { getCachedPublicConfig, setCachedPublicConfig } from './_auth';
import { loadAffiliates } from './_affiliates';
import { loadPaymentProviders } from './_payments';

export const onRequestGet = async (context: { env: Env }) => {
  const cached = getCachedPublicConfig(60_000);
  if (cached) return json(cached, 200, { 'Cache-Control': 'public, max-age=60' });
  const defaults = {
    featured_price_usd: '99',
    active_payment_provider: 'stripe',
    stripe_feature_url: '',
    waffo_checkout_url: '',
    pancake_checkout_url: '',
    mor_checkout_url: '',
    contact_email: 'hello@selfhostalt.com',
    native_ad_html: '',
    adsterra_ad_html: '',
    smart_ads_enabled: '1',
  };

  let config: Record<string, string> = { ...defaults };
  let crossPromo: unknown[] = [];
  const affiliates = (await loadAffiliates(context.env.DB)).filter((a) => a.enabled);
  const paymentProviders = (await loadPaymentProviders(context.env.DB))
    .filter((p) => p.enabled && p.checkoutUrl && !p.checkoutUrl.includes('your-featured-listing-link'))
    .map((p) => ({
      id: p.id,
      name: p.name,
      badge: p.badge,
      is_primary: Boolean(p.is_primary),
    }));

  try {
    if (context.env.DB) {
      const { results } = await context.env.DB.prepare(
        "SELECT key, value FROM settings WHERE key IN ('featured_price_usd', 'active_payment_provider', 'stripe_feature_url', 'waffo_checkout_url', 'pancake_checkout_url', 'mor_checkout_url', 'contact_email', 'native_ad_html', 'adsterra_ad_html', 'cross_promo_json', 'smart_ads_enabled')"
      ).all();
      for (const r of results || []) {
        if (r.key === 'cross_promo_json' && r.value) {
          try { crossPromo = JSON.parse(r.value); } catch {}
        } else if (r.key && r.value !== undefined) {
          const val = String(r.value);
          // Never expose legacy personal Gumroad checkout links in public config
          config[r.key] = /vetjackson\.gumroad\.com/i.test(val) ? '' : val;
        }
      }
    }
  } catch {
    // ignore
  }

  const payload = { ok: true, config, affiliates, crossPromo, paymentProviders };
  setCachedPublicConfig(payload);
  return json(payload, 200, { 'Cache-Control': 'public, max-age=60' });
};
