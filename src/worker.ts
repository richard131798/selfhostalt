import { isAuthenticated, type Env as BaseEnv } from '../functions/api/_auth';
import {
  getDynamicGuide,
  listPublishedGuides,
  renderDynamicGuideHtml,
  appendDynamicGuidesToSitemap,
  renderGuidesIndexFallback,
} from '../functions/api/_guideRender';
import {
  onRequestGet as guidesGet,
  onRequestPost as guidesPost,
  onRequestPatch as guidesPatch,
  onRequestDelete as guidesDelete,
} from '../functions/api/admin/guides';
import { onRequestGet as configGet } from '../functions/api/config';
import { onRequestGet as goGet } from '../functions/api/go';
import { onRequestPost as trackPost } from '../functions/api/track';
import { handleTelemetryProxy } from '../functions/api/_telemetryProxy';
import { onRequestPost as submitPost } from '../functions/api/submit';
import { onRequestPost as loginPost, onRequestDelete as loginDelete } from '../functions/api/admin/login';
import { onRequestGet as overviewGet } from '../functions/api/admin/overview';
import { onRequestPost as settingsPost } from '../functions/api/admin/settings';
import { onRequestPatch as subsPatch, onRequestDelete as subsDelete } from '../functions/api/admin/submissions';
import { onRequestPost as indexnowPost } from '../functions/api/admin/indexnow';
import { onRequestPost as testEmailPost } from '../functions/api/admin/test-email';
import { onRequestPost as payhipWebhookPost } from '../functions/api/webhook/payhip';
import { onRequestPost as gumroadWebhookPost } from '../functions/api/webhook/gumroad';
import { onRequestPost as pancakeWebhookPost } from '../functions/api/webhook/pancake';
import { onRequestPost as dodoWebhookPost } from '../functions/api/webhook/dodopayments';
import { onRequest as htmlMiddleware } from '../functions/_middleware';
import { handleAiCatalog, handleMcpRequest, handleMcpServerCard } from '../functions/api/_mcp';
import { SITE } from './config/site';
import { SITE_MCP_QUERIES, SITE_MCP_TOOLS } from './lib/mcp-tools';

export interface WorkerEnv extends BaseEnv {
  ASSETS: { fetch(req: Request | string): Promise<Response> };
}

function withSecurityHeaders(res: Response, pathname = ''): Response {
  const headers = new Headers(res.headers);
  headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  headers.set('X-Frame-Options', 'SAMEORIGIN');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (pathname.startsWith('/pins/')) headers.set('Access-Control-Allow-Origin', '*');
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

const rateBuckets = new Map<string, number[]>();
function isRateLimited(request: Request, bucket: string, max: number, windowMs: number): boolean {
  const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= max) {
    rateBuckets.set(key, list);
    return true;
  }
  list.push(now);
  rateBuckets.set(key, list);
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) {
      if (!v.length || now - v[v.length - 1] > 900000) rateBuckets.delete(k);
    }
  }
  return false;
}

function tooManyRequests(): Response {
  return new Response(JSON.stringify({ ok: false, error: 'Too many requests. Please wait a minute and try again.' }), {
    status: 429,
    headers: { 'Content-Type': 'application/json', 'Retry-After': '60' },
  });
}

function withCache(res: Response, cacheControl: string): Response {
  const headers = new Headers(res.headers);
  headers.set('Cache-Control', cacheControl);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: any): Promise<Response> {
    const url = new URL(request.url);
    if (url.hostname === 'www.selfhostalt.com') {
      return Response.redirect(`https://selfhostalt.com${url.pathname}${url.search}`, 301);
    }
    const path = url.pathname;
    const method = request.method.toUpperCase();
    if (path === '/contact/' && (method === 'GET' || method === 'HEAD')) {
      return Response.redirect(`https://selfhostalt.com/contact${url.search}`, 301);
    }
    const fnCtx: any = { request, env, waitUntil: ctx?.waitUntil?.bind(ctx) };

    // Read-only Agentic Discovery & Streamable HTTP MCP endpoints (ARD 1.0 + SEP-2127 + MCP 2025-03-26)
    if (path === '/.well-known/ai-catalog.json' && (method === 'GET' || method === 'HEAD' || method === 'OPTIONS')) {
      if (method === 'OPTIONS') return handleMcpRequest(request, env, SITE, SITE_MCP_TOOLS);
      const res = handleAiCatalog(SITE, SITE_MCP_QUERIES);
      return method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }
    if (path === '/mcp/server-card' && (method === 'GET' || method === 'HEAD' || method === 'OPTIONS')) {
      if (method === 'OPTIONS') return handleMcpRequest(request, env, SITE, SITE_MCP_TOOLS);
      const res = handleMcpServerCard(SITE, SITE_MCP_TOOLS);
      return method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
    }
    if (path === '/mcp' || path === '/mcp/') {
      if (method === 'POST' && isRateLimited(request, 'mcp', 30, 60_000)) return tooManyRequests();
      return handleMcpRequest(request, env, SITE, SITE_MCP_TOOLS);
    }

    // API Routes
    if (path === '/ads.txt' && method === 'GET' && env.DB) {
      try {
        const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'ads_txt'").first<{ value: string }>();
        const body = (row?.value || '').trim();
        if (body) {
          return new Response(body + '\n', {
            status: 200,
            headers: {
              'Content-Type': 'text/plain; charset=utf-8',
              'Cache-Control': 'public, max-age=600',
            },
          });
        }
      } catch {}
    }
    if (path === '/api/config' && method === 'GET') {
      const res = await configGet(fnCtx);
      return withCache(res, 'public, max-age=60, s-maxage=300');
    }
    if (path === '/api/go' && (method === 'GET' || method === 'HEAD')) return goGet(fnCtx);
    if (path.startsWith('/api/m/')) return handleTelemetryProxy(request, env);
    if (path === '/api/track' && method === 'POST') {
      if (isRateLimited(request, 'track', 60, 60_000)) return tooManyRequests();
      return trackPost(fnCtx);
    }
    if (path === '/api/submit' && method === 'POST') {
      if (isRateLimited(request, 'submit', 10, 900_000)) return tooManyRequests();
      return submitPost(fnCtx);
    }
    if (path === '/api/admin/login' && method === 'POST') {
      if (isRateLimited(request, 'admin_login', 10, 300_000)) return tooManyRequests();
      return loginPost(fnCtx);
    }
    if (path === '/api/admin/login' && method === 'DELETE') return loginDelete(fnCtx);
    if (path === '/api/admin/overview' && method === 'GET') return overviewGet(fnCtx);
    if (path === '/api/admin/settings' && method === 'POST') return settingsPost(fnCtx);
    if (path === '/api/admin/submissions' && method === 'PATCH') return subsPatch(fnCtx);
    if (path === '/api/admin/submissions' && method === 'DELETE') return subsDelete(fnCtx);
    if (path === '/api/admin/indexnow' && method === 'POST') return indexnowPost(fnCtx);
    if (path === '/api/admin/test-email' && method === 'POST') return testEmailPost(fnCtx);
    if (path === '/api/admin/guides' && method === 'GET') return guidesGet(fnCtx);
    if (path === '/api/admin/guides' && method === 'POST') return guidesPost(fnCtx);
    if (path === '/api/admin/guides' && method === 'PATCH') return guidesPatch(fnCtx);
    if (path === '/api/admin/guides' && method === 'DELETE') return guidesDelete(fnCtx);
    if (path === '/api/webhook/payhip' && method === 'POST') return payhipWebhookPost(fnCtx);
    if (path === '/api/webhook/gumroad' && method === 'POST') return gumroadWebhookPost(fnCtx);
    if (path === '/api/webhook/pancake' && method === 'POST') return pancakeWebhookPost(fnCtx);
    if (path === '/api/webhook/dodopayments' && method === 'POST') return dodoWebhookPost(fnCtx);

    if (path === '/sitemap-0.xml' && (method === 'GET' || method === 'HEAD') && env.DB) {
      const staticSm = await env.ASSETS.fetch(request);
      if (staticSm.ok) {
        const merged = await appendDynamicGuidesToSitemap(await staticSm.text(), env.DB);
        return new Response(merged, {
          status: 200,
          headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
        });
      }
    }

    if ((path === '/guides' || path === '/guides/') && (method === 'GET' || method === 'HEAD') && env.DB) {
      const baseHtml = await renderGuidesIndexFallback(env.DB);
      const wrapped = await htmlMiddleware({
        request,
        env,
        next: async () =>
          new Response(baseHtml, {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=1800' },
          }),
      });
      return withSecurityHeaders(wrapped, path);
    }

    const guideMatch = (method === 'GET' || method === 'HEAD') && env.DB ? path.match(/^\/guides\/([a-z0-9][a-z0-9-]{2,80})\/?$/) : null;
    if (guideMatch) {
      const isAdmin = await isAuthenticated(request, env);
      const row = await getDynamicGuide(env.DB, guideMatch[1], isAdmin);
      if (row) {
        const related = (await listPublishedGuides(env.DB)).filter((g) => g.slug !== row.slug);
        const html = renderDynamicGuideHtml(row, related);
        const cache = row.status === 'published' ? 'public, max-age=300, s-maxage=3600' : 'no-store';
        const wrapped = await htmlMiddleware({
          request,
          env,
          next: async () =>
            new Response(html, {
              status: 200,
              headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache },
            }),
        });
        return withSecurityHeaders(wrapped, path);
      }
    }

    // Static assets + HTMLRewriter Edge Middleware (GSC / Bing / Custom Head)
    const assetResponse = await htmlMiddleware({
      request,
      env,
      next: () => env.ASSETS.fetch(request),
    });

    return withSecurityHeaders(assetResponse, path);
  },
};
