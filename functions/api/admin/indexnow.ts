import { isAuthenticated, json, type Env } from '../_auth';
import { listPublishedGuides } from '../_guideRender';

const INDEXNOW_KEY = 'a7f3c91e4b82d065f1e9a4c28b7d305e';

export const onRequestPost = async ({ request, env }: { request: Request; env: Env & { ASSETS?: any } }) => {
  const ok = await isAuthenticated(request, env);
  if (!ok) return json({ error: 'Unauthorized' }, 401);

  try {
    const origin = new URL(request.url).origin;
    const host = new URL(request.url).hostname;
    const body = (await request.clone().json().catch(() => null)) as { urls?: unknown } | null;
    const requestedUrls = Array.isArray(body?.urls)
      ? Array.from(
          new Set(
            body.urls
              .map((u) => String(u || '').trim())
              .filter((u) => u.startsWith(origin + '/') || u === origin)
          )
        )
      : [];

    let urls: string[] = [];
    let mode: 'incremental' | 'full' = 'full';

    if (requestedUrls.length > 0) {
      urls = requestedUrls;
      mode = 'incremental';
    } else {
      const sitemapUrl = `${origin}/sitemap-0.xml`;
      const assets = env.ASSETS;
      const smRes = assets ? await assets.fetch(new Request(sitemapUrl)) : await fetch(sitemapUrl);
      if (!smRes.ok) {
        return json({ ok: false, error: `Failed to fetch sitemap (${smRes.status})` }, 502);
      }
      const xml = await smRes.text();
      const re = /<loc>([^<]+)<\/loc>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(xml)) !== null) {
        urls.push(m[1].trim());
      }
      const dynGuides = await listPublishedGuides(env.DB);
      for (const dg of dynGuides) {
        const u = `${origin}/guides/${dg.slug}/`;
        if (!urls.includes(u)) urls.push(u);
      }
    }

    if (urls.length === 0) {
      return json({ ok: false, error: 'No valid URLs to push' }, 400);
    }

    const payload = {
      host,
      key: INDEXNOW_KEY,
      keyLocation: `${origin}/${INDEXNOW_KEY}.txt`,
      urlList: urls.slice(0, 10000),
    };

    const pushRes = await fetch('https://www.bing.com/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });

    const pushedAt = new Date().toISOString();
    const okPush = pushRes.status === 200 || pushRes.status === 202;

    if (okPush && env.DB) {
      await env.DB.prepare(
        "INSERT INTO settings (key, value, updated_at) VALUES ('indexnow_last_push', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=datetime('now')"
      )
        .bind(`${pushedAt} (${urls.length} URLs · ${mode}, HTTP ${pushRes.status})`)
        .run();
    }

    return json({
      ok: okPush,
      status: pushRes.status,
      mode,
      pushed: urls.length,
      count: urls.length,
      pushedAt,
      detail: okPush ? 'Submitted to IndexNow (Bing / Yandex / DuckDuckGo / ChatGPT Search)' : await pushRes.text(),
    });
  } catch (e: any) {
    return json({ ok: false, error: String(e?.message || e) }, 500);
  }
};
