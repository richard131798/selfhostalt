export interface Env {
  DB: any;
  ADMIN_PASSWORD?: string;
  SESSION_SECRET?: string;
  RESEND_API_KEY?: string;
}

const COOKIE_NAME = 'sh_admin_session';

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

async function signValue(payload: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function createSessionCookie(secret: string): Promise<string> {
  const exp = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
  const payload = `admin.${exp}`;
  const sig = await signValue(payload, secret);
  return `${COOKIE_NAME}=${payload}.${sig}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800`;
}

export function clearSessionCookie(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

export async function isAuthenticated(request: Request, env: Env): Promise<boolean> {
  const cookieHeader = request.headers.get('Cookie') || '';
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([^;]+)`));
  if (!match) return false;
  const parts = match[1].split('.');
  if (parts.length !== 3) return false;
  const [role, expStr, sig] = parts;
  if (role !== 'admin') return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const secret = env.SESSION_SECRET || 'fallback_dev_secret';
  const expected = await signValue(`${role}.${expStr}`, secret);
  return sig === expected;
}

// Isolate-level short-lived D1 read caches (prevents D1 rows_read storms; cleared on admin writes)
const _overviewCache = new Map<string, { ts: number; body: unknown }>();
let _mwSettingsCache: { ts: number; map: Record<string, string> } | null = null;
let _pubConfigCache: { ts: number; body: unknown } | null = null;

export function getCachedOverview(key: string, ttlMs = 45_000): unknown | null {
  const hit = _overviewCache.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) return hit.body;
  return null;
}
export function setCachedOverview(key: string, body: unknown): void {
  _overviewCache.set(key, { ts: Date.now(), body });
}
export function invalidateOverviewCache(): void {
  _overviewCache.clear();
}
export function invalidateMiddlewareSettingsCache(): void {
  _mwSettingsCache = null;
  _pubConfigCache = null;
}
export function getCachedPublicConfig(ttlMs = 60_000): unknown | null {
  if (_pubConfigCache && Date.now() - _pubConfigCache.ts < ttlMs) return _pubConfigCache.body;
  return null;
}
export function setCachedPublicConfig(body: unknown): void {
  _pubConfigCache = { ts: Date.now(), body };
}
export async function getCachedMiddlewareSettings(db: any, ttlMs = 60_000): Promise<Record<string, string>> {
  if (_mwSettingsCache && Date.now() - _mwSettingsCache.ts < ttlMs) return _mwSettingsCache.map;
  const { results } = await db.prepare(
    "SELECT key, value FROM settings WHERE key IN ('gsc_verification','bing_verification','head_custom_html','ads_enabled','ads_lazy_load','ads_exclude_paths','ads_head_html','ad_slot_top','ad_slot_in_article','ad_slot_bottom','ad_slot_sidebar')"
  ).all();
  const map: Record<string, string> = {};
  for (const r of (results || []) as Array<{ key: string; value: string }>) {
    map[r.key] = (r.value || '').trim();
  }
  _mwSettingsCache = { ts: Date.now(), map };
  return map;
}
