import type { Env } from './_auth';
import { DEFAULT_AFFILIATES, loadAffiliates } from './_affiliates';

const BOT_UA_RE =
  /bot|crawl|spider|slurp|curl|wget|python|httpx|axios|go-http|java\/|node-fetch|undici|headless|phantom|playwright|puppeteer|selenium|lighthouse|pingdom|uptime|checker|scraper|bytespider|gptbot|claudebot|anthropic|ahrefs|semrush|mj12|dotbot|petalbot|yandex|baiduspider|sogou|facebookexternalhit|twitterbot|bingpreview|applebot|duckduckbot|amazonbot|meta-externalagent|ccbot/i;

let goSidMigrated = false;

function isLikelyHumanClick(request: Request, sid: string): boolean {
  if (request.method !== 'GET') return false;
  // Require JS-injected session ID so non-JS crawlers/link-checkers cannot pollute D1 events
  if (!sid || sid.length < 6) return false;
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || ua.length < 20 || BOT_UA_RE.test(ua)) return false;

  const purpose = (request.headers.get('Purpose') || request.headers.get('Sec-Purpose') || '').toLowerCase();
  if (purpose.includes('prefetch') || purpose.includes('preview')) return false;

  const referer = request.headers.get('Referer') || '';
  if (!/^https:\/\/(www\.)?selfhostalt\.com(\/|$)/i.test(referer)) return false;

  const fetchMode = request.headers.get('Sec-Fetch-Mode');
  if (fetchMode && fetchMode !== 'navigate') return false;

  return true;
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const url = new URL(context.request.url);
  const partner = (url.searchParams.get('p') || url.searchParams.get('partner') || 'hostinger')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '');
  const from = (url.searchParams.get('from') || '/').slice(0, 200);
  const attr = (url.searchParams.get('attr') || '').slice(0, 200);
  const sid = (url.searchParams.get('sid') || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
  const isAdmin = url.searchParams.get('adm') === '1';
  const country = context.request.headers.get('CF-IPCountry') || '';

  const fallbackMatch = DEFAULT_AFFILIATES.find((a) => a.slug === partner) || DEFAULT_AFFILIATES[0];
  let target = fallbackMatch.url;

  try {
    const list = await loadAffiliates(context.env.DB);
    const found =
      list.find((a) => a.slug === partner) ||
      DEFAULT_AFFILIATES.find((a) => a.slug === partner) ||
      list.find((a) => a.enabled) ||
      DEFAULT_AFFILIATES[0];
    if (found?.url && /^https?:\/\//i.test(found.url)) {
      target = found.url;
    }
    if (!isAdmin && context.env.DB && isLikelyHumanClick(context.request, sid)) {
      if (!goSidMigrated) {
        try { await context.env.DB.prepare("ALTER TABLE events ADD COLUMN sid TEXT DEFAULT ''").run(); } catch {}
        goSidMigrated = true;
      }
      try {
        const existing = await context.env.DB.prepare(
          "SELECT 1 FROM events WHERE type = 'affiliate_click' AND sid = ? AND partner = ? AND created_at >= datetime('now', '-10 minutes') LIMIT 1"
        )
          .bind(sid, partner)
          .first();
        if (!existing) {
          await context.env.DB.prepare(
            'INSERT INTO events (type, path, partner, referrer, country, sid) VALUES (?, ?, ?, ?, ?, ?)'
          )
            .bind('affiliate_click', from, partner, attr, country, sid)
            .run();
        }
      } catch {
        await context.env.DB.prepare(
          'INSERT INTO events (type, path, partner, referrer, country) VALUES (?, ?, ?, ?, ?)'
        )
          .bind('affiliate_click', from, partner, attr, country)
          .run();
      }
    }
  } catch {
    // Redirect even if logging fails
  }

  return Response.redirect(target, 302);
};
