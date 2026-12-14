/**
 * First-party zero-footprint telemetry reverse proxy (`/api/m/*`).
 *
 * - Keeps the real PostHog Project API Key strictly in Cloudflare Worker Secrets (`POSTHOG_PROJECT_KEY`),
 *   NEVER exposing any shared key or third-party analytics domain in public HTML.
 * - Replaces each site's unique placeholder token (`pk_<hex>`) -> real key on ingress,
 *   and scrubs the real key back to the placeholder on egress (e.g. `/array/<token>/config.js`).
 * - Bypasses AdBlockers via first-party same-origin requests and preserves real visitor GeoIP via X-Forwarded-For.
 */

const PLACEHOLDER_RE = /\bpk_[a-f0-9]{16,32}\b/g;

async function readTextMaybeGzip(request: Request, isGzip: boolean): Promise<string> {
  if (!isGzip || !request.body || typeof DecompressionStream === 'undefined') {
    return request.text();
  }
  const ds = new DecompressionStream('gzip');
  const decompressed = request.body.pipeThrough(ds);
  return new Response(decompressed).text();
}

export async function handleTelemetryProxy(
  request: Request,
  env: { POSTHOG_PROJECT_KEY?: string; POSTHOG_API_HOST?: string }
): Promise<Response> {
  const realKey = String(env.POSTHOG_PROJECT_KEY || '').trim();
  if (!realKey) {
    return new Response(null, { status: 204 });
  }

  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  // Basic same-origin guard for write requests (prevents third-party quota abuse)
  if (method === 'POST') {
    const origin = request.headers.get('Origin') || '';
    if (origin && origin !== url.origin) {
      return new Response(null, { status: 403 });
    }
  }

  if (method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': url.origin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Max-Age': '86400',
      },
    });
  }

  const rawSubPath = url.pathname.replace(/^\/api\/m(?=\/|$)/, '') || '/';
  const foundPlaceholder = (rawSubPath.match(PLACEHOLDER_RE) || [])[0] || '';

  const apiHost = String(env.POSTHOG_API_HOST || 'https://us.i.posthog.com').trim().replace(/\/+$/, '');
  const assetsHost = apiHost.replace('.i.posthog.com', '-assets.i.posthog.com');
  const isAsset = rawSubPath.startsWith('/static/') || rawSubPath.startsWith('/array/');
  const upstreamBase = isAsset ? assetsHost : apiHost;

  const rewrittenSubPath = rawSubPath.replace(PLACEHOLDER_RE, realKey);
  const upstreamUrl = new URL(rewrittenSubPath + url.search, upstreamBase);

  // Replace placeholder in query params if present
  for (const [k, v] of Array.from(upstreamUrl.searchParams.entries())) {
    if (PLACEHOLDER_RE.test(v)) {
      upstreamUrl.searchParams.set(k, v.replace(PLACEHOLDER_RE, realKey));
    }
  }

  const outHeaders = new Headers();
  const ua = request.headers.get('User-Agent');
  if (ua) outHeaders.set('User-Agent', ua);
  const accept = request.headers.get('Accept');
  if (accept) outHeaders.set('Accept', accept);
  const acceptLang = request.headers.get('Accept-Language');
  if (acceptLang) outHeaders.set('Accept-Language', acceptLang);
  const clientIp = request.headers.get('CF-Connecting-IP');
  if (clientIp) outHeaders.set('X-Forwarded-For', clientIp);

  let outBody: string | undefined;
  let capturedPlaceholder = foundPlaceholder;

  if (method === 'POST') {
    const contentType = request.headers.get('Content-Type') || 'application/json';
    const contentEncoding = (request.headers.get('Content-Encoding') || '').toLowerCase();
    const compressionParam = (upstreamUrl.searchParams.get('compression') || '').toLowerCase();
    const isGzip = contentEncoding.includes('gzip') || compressionParam === 'gzip-js';

    let bodyText = await readTextMaybeGzip(request, isGzip);
    if (!capturedPlaceholder) {
      const m = bodyText.match(PLACEHOLDER_RE);
      if (m && m[0]) capturedPlaceholder = m[0];
    }

    if (compressionParam === 'base64' || contentType.includes('application/x-www-form-urlencoded')) {
      // Handle form-encoded `data=<base64|json>` payloads cleanly
      const params = new URLSearchParams(bodyText);
      const dataVal = params.get('data');
      if (dataVal) {
        let decoded = dataVal;
        let wasBase64 = false;
        try {
          const maybe = atob(dataVal);
          if (maybe.trim().startsWith('{') || maybe.trim().startsWith('[')) {
            decoded = maybe;
            wasBase64 = true;
          }
        } catch {}
        if (!capturedPlaceholder) {
          const m = decoded.match(PLACEHOLDER_RE);
          if (m && m[0]) capturedPlaceholder = m[0];
        }
        const replaced = decoded.replace(PLACEHOLDER_RE, realKey);
        params.set('data', wasBase64 ? btoa(replaced) : replaced);
        bodyText = params.toString();
      } else {
        bodyText = bodyText.replace(PLACEHOLDER_RE, realKey);
      }
      outHeaders.set('Content-Type', contentType);
    } else {
      bodyText = bodyText.replace(PLACEHOLDER_RE, realKey);
      if (isGzip) {
        upstreamUrl.searchParams.delete('compression');
        outHeaders.set('Content-Type', 'application/json');
      } else {
        outHeaders.set('Content-Type', contentType);
      }
    }
    outBody = bodyText;
  }

  const upstreamRes = await fetch(upstreamUrl.toString(), {
    method,
    headers: outHeaders,
    body: outBody,
  });

  const resHeaders = new Headers(upstreamRes.headers);
  resHeaders.delete('Set-Cookie');
  resHeaders.delete('Content-Encoding');
  resHeaders.delete('Content-Length');
  resHeaders.set('Access-Control-Allow-Origin', url.origin);
  if (rawSubPath.startsWith('/static/')) {
    resHeaders.set('Cache-Control', 'public, max-age=3600, s-maxage=86400');
  }

  const resContentType = (upstreamRes.headers.get('Content-Type') || '').toLowerCase();
  const shouldScrub =
    resContentType.includes('javascript') ||
    resContentType.includes('json') ||
    resContentType.includes('text');

  if (shouldScrub && method !== 'HEAD') {
    let text = await upstreamRes.text();
    if (text.includes(realKey)) {
      text = text.split(realKey).join(capturedPlaceholder || 'pk_00000000000000000000');
    }
    return new Response(text, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: resHeaders,
    });
  }

  return new Response(method === 'HEAD' ? null : upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: resHeaders,
  });
}
