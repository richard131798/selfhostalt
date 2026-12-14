import { getCachedOverview, isAuthenticated, json, setCachedOverview, type Env } from '../_auth';
import { loadAffiliates } from '../_affiliates';
import { loadPaymentProviders } from '../_payments';

let shOverviewMigrated = false;

function isSelfOrInternalRef(rawRef: string, ownHost: string): boolean {
  const r = String(rawRef || '').trim().toLowerCase();
  if (!r) return false;
  const normOwn = String(ownHost || '').toLowerCase().replace(/^www\./, '');
  const isInternalHost = (h: string) => {
    const nh = h.toLowerCase().replace(/^www\./, '');
    return (Boolean(normOwn) && nh === normOwn) || nh === 'admin.local' || nh === 'localhost' || nh === '127.0.0.1';
  };
  const strippedPrefix = r.replace(/^(backlink|social):(?:www\.)?/, '');
  if (strippedPrefix !== r) {
    const hostPart = strippedPrefix.split(/[|/#?\s]/)[0];
    if (isInternalHost(hostPart)) return true;
  }
  const urlMatch = r.match(/https?:\/\/[^\s|]+/);
  if (urlMatch) {
    try {
      const u = new URL(urlMatch[0]);
      if (isInternalHost(u.hostname)) return true;
    } catch {}
  }
  try {
    if (/^[a-z0-9.-]+(?::\d+)?(\/|$)/.test(r)) {
      const u = new URL('https://' + r);
      if (isInternalHost(u.hostname)) return true;
    }
  } catch {}
  return false;
}

function classifyChannel(rawRef: string): string {
  const r = String(rawRef || '').trim().toLowerCase();
  if (!r) return 'direct';
  if (r.startsWith('seo:')) return 'seo';
  const head = r.split('|')[0];
  if (/(chatgpt\.com|chatgpt|perplexity\.ai|perplexity|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|google\.|bing\.com|duckduckgo\.com|yahoo\.com|yandex\.|baidu\.com|search\.brave\.com|ecosia\.org|kagi\.com)/.test(head)) return 'seo';
  if (r.startsWith('blog:')) return 'blog';
  if (r.startsWith('video:')) return 'video';
  if (r.startsWith('backlink:')) return 'backlink';
  if (r.startsWith('social:')) return 'social';
  if (/(dev\.to|hashnode\.com|medium\.com|wordpress\.com|substack\.com|write\.as|telegra\.ph|gist\.github\.com|buttondown\.|quora\.com)/.test(r)) return 'blog';
  if (/(youtube\.com|youtu\.be|tiktok\.com|instagram\.com)/.test(r)) return 'video';
  if (/(pinterest\.|bsky\.app|pixelfed\.|mastodon|t\.me|telegram|twitter\.com|x\.com|reddit\.com|flipboard\.com|flickr\.com|gumroad\.com|slideshare\.net|issuu\.com|lemmy\.|misskey\.|discord\.|tumblr\.com|behance\.net|dribbble\.com|wakelet\.com|facebook\.com|linkedin\.com)/.test(r)) return 'social';
  return 'backlink';
}

function sqlCutoff(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }

  const db = context.env.DB;
  if (!db) return json({ ok: false, error: 'DB binding missing' }, 500);

  const reqUrl = new URL(context.request.url);
  const ownHost = reqUrl.hostname.toLowerCase().replace(/^www\./, '');
  const daysParam = reqUrl.searchParams.get('days') || 'all';
  const fresh = reqUrl.searchParams.get('fresh') === '1';
  const daysNum = daysParam === '7' ? 7 : daysParam === '30' ? 30 : 0;
  const cacheKey = daysNum ? String(daysNum) : 'all';

  if (!fresh) {
    const cached = getCachedOverview(cacheKey, 45_000);
    if (cached) return json(cached);
  }

  if (!shOverviewMigrated) {
    try { await db.prepare("ALTER TABLE events ADD COLUMN sid TEXT DEFAULT ''").run(); } catch {}
    try { await db.prepare("ALTER TABLE submissions ADD COLUMN referrer TEXT DEFAULT ''").run(); } catch {}
    shOverviewMigrated = true;
  }

  const cutoffPeriod = daysNum > 0 ? sqlCutoff(daysNum) : '';
  const cutoff2d = sqlCutoff(2);
  const cutoff7d = sqlCutoff(7);
  const cutoff30d = sqlCutoff(30);

  // Single-pass D1 read (1 scan of events instead of 11 separate full-table scans -> ~91% lower D1 rows_read)
  const [eventsRes, settingsRes, subsRes, affiliatesList, paymentProviders] = await Promise.all([
    db.prepare(`
      SELECT id, type, path, partner, referrer, country, sid, created_at
      FROM events
      WHERE created_at >= datetime('now', '-365 days')
      ORDER BY id DESC
      LIMIT 25000
    `).all(),
    db.prepare('SELECT key, value, updated_at FROM settings').all(),
    db.prepare('SELECT * FROM submissions ORDER BY id DESC LIMIT 500').all(),
    loadAffiliates(db),
    loadPaymentProviders(db),
  ]);

  const rows = (eventsRes.results || []) as any[];
  const allSubs = (subsRes.results || []) as any[];

  let totalPv = 0, highIntentPv = 0, totalAffClicks = 0, verifiedAffClicks = 0, pv7d = 0, aff7d = 0;
  const uniqPv = new Set<string>();
  const uniqHi = new Set<string>();
  const uniqAff = new Set<string>();

  const dailyMap = new Map<string, { day: string; pv: number; clicks: number }>();
  const hourlyMap = new Map<string, { hour: string; pv: number; clicks: number }>();
  const pageMap = new Map<string, number>();
  const affMap = new Map<string, number>();
  const emptySearchMap = new Map<string, number>();
  const notFoundMap = new Map<string, number>();
  const feedbackItems: Array<{ path: string; detail: string; created_at: string }> = [];
  const recentEvents: any[] = [];

  const chMap: Record<string, { channel: string; pv: number; mid: number; previews: number; checkouts: number; orders: number; revenueUsd: number }> = {
    seo: { channel: 'seo', pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 },
    backlink: { channel: 'backlink', pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 },
    blog: { channel: 'blog', pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 },
    social: { channel: 'social', pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 },
    video: { channel: 'video', pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 },
    direct: { channel: 'direct', pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 },
  };
  const refMap: Record<string, { ref: string; channel: string; pv: number; mid: number; previews: number; checkouts: number; orders: number; revenueUsd: number }> = {};

  for (const ev of rows) {
    const type = String(ev.type || '');
    const p = String(ev.path || '');
    const partner = String(ev.partner || '');
    const rawRefOrig = String(ev.referrer || '').trim();
    const rawR = isSelfOrInternalRef(rawRefOrig, ownHost) ? '' : rawRefOrig;
    const country = String(ev.country || '');
    const sid = String(ev.sid || '');
    const createdAt = String(ev.created_at || '');
    const isHi = p.startsWith('/alternatives/') || p.startsWith('/compare/') || p.startsWith('/tools/');

    if (createdAt >= cutoff7d) {
      if (type === 'pageview') pv7d++;
      else if (type === 'affiliate_click') aff7d++;
    }

    const day = createdAt.slice(0, 10);
    if (day) {
      let d = dailyMap.get(day);
      if (!d) { d = { day, pv: 0, clicks: 0 }; dailyMap.set(day, d); }
      if (type === 'pageview') d.pv++;
      else if (type === 'affiliate_click') d.clicks++;
    }
    if (createdAt >= cutoff2d) {
      const hour = createdAt.slice(0, 13);
      if (hour) {
        let h = hourlyMap.get(hour);
        if (!h) { h = { hour, pv: 0, clicks: 0 }; hourlyMap.set(hour, h); }
        if (type === 'pageview') h.pv++;
        else if (type === 'affiliate_click') h.clicks++;
      }
    }

    if (createdAt >= cutoff30d) {
      if (type === 'search_empty' && partner) emptySearchMap.set(partner, (emptySearchMap.get(partner) || 0) + 1);
      else if (type === 'not_found' && p && p !== '/404' && p !== '/404/') notFoundMap.set(p, (notFoundMap.get(p) || 0) + 1);
      else if (type === 'feedback' && partner && feedbackItems.length < 20) feedbackItems.push({ path: p, detail: partner, created_at: createdAt });
    }

    if (cutoffPeriod && createdAt < cutoffPeriod) continue;

    if (type === 'pageview') {
      totalPv++;
      if (sid) uniqPv.add(sid);
      if (isHi) { highIntentPv++; if (sid) uniqHi.add(sid); }
      if (p) pageMap.set(p, (pageMap.get(p) || 0) + 1);
    } else if (type === 'affiliate_click') {
      totalAffClicks++;
      if (sid) {
        verifiedAffClicks++;
        uniqAff.add(sid);
      }
      if (partner) affMap.set(partner, (affMap.get(partner) || 0) + 1);
    }

    if (recentEvents.length < 60 && (
      type === 'affiliate_click' || type === 'checkout_click' ||
      (type === 'pageview' && (p.startsWith('/alternatives/') || p.startsWith('/compare/') || p.startsWith('/submit')))
    )) {
      recentEvents.push({ id: ev.id, type, path: p, meta: partner, referrer: rawR, country, created_at: createdAt });
    }

    const ch = classifyChannel(rawR);
    if (type === 'pageview') { chMap[ch].pv++; if (isHi) chMap[ch].mid++; }
    else if (type === 'affiliate_click') chMap[ch].previews++;
    else if (type === 'checkout_click') chMap[ch].checkouts++;

    if (rawR) {
      const refKey = rawR.split('|')[0].slice(0, 64);
      if (refKey) {
        if (!refMap[refKey]) refMap[refKey] = { ref: refKey, channel: ch, pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 };
        if (type === 'pageview') { refMap[refKey].pv++; if (isHi) refMap[refKey].mid++; }
        else if (type === 'affiliate_click') refMap[refKey].previews++;
        else if (type === 'checkout_click') refMap[refKey].checkouts++;
      }
    }
  }

  const periodSubs = cutoffPeriod ? allSubs.filter((s) => String(s.created_at || '') >= cutoffPeriod) : allSubs;
  const periodPaidSubs = periodSubs.filter((s) => s.status === 'paid' || s.status === 'approved');
  for (const s of periodPaidSubs) {
    const rawRefOrig = String(s.referrer || '').trim();
    const rawR = isSelfOrInternalRef(rawRefOrig, ownHost) ? '' : rawRefOrig;
    const amt = Number(s.amount_usd || 0);
    const ch = classifyChannel(rawR);
    chMap[ch].orders += 1;
    chMap[ch].revenueUsd = Math.round((chMap[ch].revenueUsd + amt) * 100) / 100;
    if (rawR) {
      const refKey = rawR.split('|')[0].slice(0, 64);
      if (refKey) {
        if (!refMap[refKey]) refMap[refKey] = { ref: refKey, channel: ch, pv: 0, mid: 0, previews: 0, checkouts: 0, orders: 0, revenueUsd: 0 };
        refMap[refKey].orders += 1;
        refMap[refKey].revenueUsd = Math.round((refMap[refKey].revenueUsd + amt) * 100) / 100;
      }
    }
  }

  const channelBreakdown = Object.values(chMap);
  const sortRefs = (a: any, b: any) => (b.orders - a.orders) || (b.checkouts - a.checkouts) || (b.previews - a.previews) || (b.pv - a.pv);
  const allRefs = Object.values(refMap);
  const trackedRefs = allRefs.filter((r) => r.ref.includes('#')).sort(sortRefs).slice(0, 200);
  const otherRefs = allRefs.filter((r) => !r.ref.includes('#')).sort(sortRefs).slice(0, 20);
  const refBreakdown = [...trackedRefs, ...otherRefs];

  const settings: Record<string, string> = {};
  for (const row of (settingsRes.results || []) as any[]) {
    settings[row.key] = row.value;
  }

  const submissions = allSubs.slice(0, 100);
  const paidSubs = submissions.filter((s) => s.status === 'paid' || s.status === 'approved');
  const paidRevenue = paidSubs.reduce((acc, s) => acc + Number(s.amount_usd || 0), 0);

  const payload = {
    ok: true,
    days: cacheKey,
    kpis: {
      totalPv,
      pv7d,
      totalAffClicks,
      verifiedAffClicks,
      uniqueAffSessions: uniqAff.size,
      aff7d,
      totalSubmissions: daysNum ? periodSubs.length : submissions.length,
      paidRevenueUsd: paidRevenue,
    },
    funnel: {
      pageviews: totalPv,
      highIntentPv,
      affiliateClicks: totalAffClicks,
      submissions: daysNum ? periodSubs.length : submissions.length,
      paidOrders: daysNum ? periodPaidSubs.length : paidSubs.length,
      uniqueSessions: {
        pageviews: uniqPv.size,
        highIntentPv: uniqHi.size,
        affiliateClicks: uniqAff.size,
      },
    },
    recentEvents,
    channelBreakdown,
    refBreakdown,
    daily: Array.from(dailyMap.values()).sort((a, b) => a.day.localeCompare(b.day)),
    hourly: Array.from(hourlyMap.values()).sort((a, b) => a.hour.localeCompare(b.hour)),
    topPages: Array.from(pageMap.entries()).map(([path, views]) => ({ path, views })).sort((a, b) => b.views - a.views).slice(0, 12),
    emptySearches: Array.from(emptySearchMap.entries()).map(([query, cnt]) => ({ query, cnt })).sort((a, b) => b.cnt - a.cnt).slice(0, 15),
    notFoundPages: Array.from(notFoundMap.entries()).filter(([, cnt]) => cnt >= 2).map(([path, cnt]) => ({ path, cnt })).sort((a, b) => b.cnt - a.cnt).slice(0, 12),
    feedbackItems,
    affiliates: Array.from(affMap.entries()).map(([partner, clicks]) => ({ partner, clicks })).sort((a, b) => b.clicks - a.clicks),
    affiliatesList,
    paymentProviders,
    settings,
    submissions,
    resendSecretBound: Boolean(context.env.RESEND_API_KEY),
  };

  setCachedOverview(cacheKey, payload);
  return json(payload);
};
