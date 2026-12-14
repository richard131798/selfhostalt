import { json, type Env } from './_auth';

const BOT_UA_RE =
  /bot|crawl|spider|slurp|curl|wget|python|httpx|axios|go-http|java\/|node-fetch|undici|headless|phantom|playwright|puppeteer|selenium|lighthouse|pingdom|uptime|checker|scraper|bytespider|gptbot|claudebot|anthropic|ahrefs|semrush|mj12|dotbot|petalbot|yandex|baiduspider|sogou|facebookexternalhit|twitterbot|bingpreview|applebot|duckduckbot|amazonbot|meta-externalagent|ccbot/i;

const SCANNER_PATH_RE =
  /\.(php|env|git|asp|aspx|jsp|cgi|sql|bak|zip|tar|gz|yml|yaml|xml|ini|log|map|js|css|ico|png|jpg|webp|woff2?)$|\/(wp-admin|wp-content|wp-includes|xmlrpc|phpmyadmin|vendor|node_modules|\.well-known\/security)/i;
const feedbackBuckets = new Map<string, number[]>();
let sidMigrated = false;

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const ua = context.request.headers.get('User-Agent') || '';
    const origin = context.request.headers.get('Origin') || context.request.headers.get('Referer') || '';
    if (!ua || BOT_UA_RE.test(ua) || !/^https:\/\/(www\.)?selfhostalt\.com(\/|$)/i.test(origin)) {
      return json({ ok: true });
    }

    const body = (await context.request.json().catch(() => ({}))) as Record<string, string>;
    const type = (body.type || body.event || 'pageview').slice(0, 32);
    const path = (body.path || '/').slice(0, 200);
    if (type === 'not_found') {
      if (SCANNER_PATH_RE.test(path) || !/^\/[a-z0-9][a-z0-9/_-]{1,80}$/i.test(path)) {
        return json({ ok: true });
      }
    }
    let partner = String(body.partner || body.meta || '').slice(0, 120);
    if (type === 'feedback') {
      const ip = context.request.headers.get('CF-Connecting-IP') || 'anon';
      const now = Date.now();
      const hits = (feedbackBuckets.get(ip) || []).filter((ts) => now - ts < 900_000);
      if (hits.length >= 3) return json({ ok: false, error: 'Rate limit reached' }, 429);
      const cleaned = partner.replace(/<[^>]*>/g, '').replace(/[\r\n\t]+/g, ' ').trim();
      if (!cleaned) return json({ ok: false, error: 'Empty feedback' }, 400);
      if (/https?:\/\/|www\./i.test(cleaned)) return json({ ok: false, error: 'Links are not allowed' }, 400);
      hits.push(now);
      feedbackBuckets.set(ip, hits);
      partner = cleaned.slice(0, 120);
    } else {
      partner = partner.slice(0, 64);
    }
    const rawReferrer = String(body.referrer || '').slice(0, 200);
    const referrer = /(^|[|/:\s])(mfos\.top|localhost|127\.0\.0\.1)(\b|[:/]|$)/i.test(rawReferrer) ? '' : rawReferrer;
    const country = context.request.headers.get('CF-IPCountry') || '';

    const sid = String(body.sid || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 24);
    if (context.env.DB && !path.startsWith('/admin')) {
      if (!sidMigrated) {
        try { await context.env.DB.prepare("ALTER TABLE events ADD COLUMN sid TEXT DEFAULT ''").run(); } catch {}
        sidMigrated = true;
      }
      try {
        await context.env.DB.prepare(
          'INSERT INTO events (type, path, partner, referrer, country, sid) VALUES (?, ?, ?, ?, ?, ?)'
        )
          .bind(type, path, partner, referrer, country, sid)
          .run();
      } catch {
        await context.env.DB.prepare(
          'INSERT INTO events (type, path, partner, referrer, country) VALUES (?, ?, ?, ?, ?)'
        )
          .bind(type, path, partner, referrer, country)
          .run();
      }
    }
    return json({ ok: true });
  } catch {
    return json({ ok: false }, 200);
  }
};
