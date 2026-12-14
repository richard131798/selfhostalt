import { isAuthenticated, json, type Env } from '../_auth';
import { ensureGuidesTable } from '../_guideRender';

const SITE_URL = 'https://selfhostalt.com';
const BLOG_BASE = '/guides';
const SAFE_STRIP_RE = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const BANNED_BRAND_RE = /Wedding|Seating Chart|Funeral|Obituary|Contractor Estimate|Lease Agreement|Cottage Food|PantryLabel/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,80}$/;
const STOP_WORDS = new Set(['how','to','the','a','an','for','and','or','of','in','on','with','your','guide','tips','free','best','2025','2026','2027']);

function cleanVal(v: any): any {
  if (typeof v === 'string') return v.replace(SAFE_STRIP_RE, '').trim();
  if (Array.isArray(v)) return v.map(cleanVal);
  if (v && typeof v === 'object') {
    const out: Record<string, any> = {};
    for (const [k, val] of Object.entries(v)) out[k] = cleanVal(val);
    return out;
  }
  return v;
}

function tokenize(text: string): Set<string> {
  return new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOP_WORDS.has(w))
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union ? inter / union : 0;
}

function countWords(payload: any): number {
  const parts: string[] = [payload.title || '', payload.description || '', payload.intro || ''];
  for (const sec of payload.sections || []) {
    parts.push(sec.heading || '', sec.body || '');
    if (Array.isArray(sec.paragraphs)) parts.push(...sec.paragraphs);
    if (Array.isArray(sec.bullets)) parts.push(...sec.bullets);
  }
  if (payload.comparisonTable?.rows) {
    for (const r of payload.comparisonTable.rows) if (Array.isArray(r)) parts.push(...r);
  }
  if (Array.isArray(payload.stepChecklist)) parts.push(...payload.stepChecklist);
  if (payload.copyableBox?.content) parts.push(payload.copyableBox.content);
  for (const f of payload.faqs || []) parts.push(f.q || '', f.a || '');
  return parts.join(' ').replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!context.env.DB) return json({ ok: true, basePath: BLOG_BASE, guides: [] });
  await ensureGuidesTable(context.env.DB);

  const reqUrl = new URL(context.request.url);
  const singleSlug = String(reqUrl.searchParams.get('slug') || '').trim().toLowerCase();
  if (singleSlug) {
    if (!SLUG_RE.test(singleSlug)) return json({ ok: false, error: 'Invalid slug' }, 400);
    const row = await context.env.DB
      .prepare('SELECT * FROM published_guides WHERE slug = ? LIMIT 1')
      .bind(singleSlug)
      .first<any>();
    if (!row) return json({ ok: false, error: 'Guide not found' }, 404);
    return json({
      ok: true,
      basePath: BLOG_BASE,
      guide: {
        slug: row.slug,
        title: row.title || '',
        seoTitle: row.seo_title || '',
        description: row.description || '',
        category: row.category || 'Self-Hosting',
        readTime: row.read_time || '5 min read',
        intro: row.intro || '',
        sections: safeParseJson<any[]>(row.sections_json, []),
        comparisonTable: safeParseJson<any>(row.comparison_table_json, null),
        stepChecklist: safeParseJson<string[]>(row.step_checklist_json, []),
        copyableBox: safeParseJson<any>(row.copyable_box_json, null),
        faqs: safeParseJson<any[]>(row.faqs_json, []),
        ctaLabel: row.cta_label || '',
        ctaHref: row.cta_href || '/categories/',
        coverImage: row.cover_image || '',
        coverAlt: row.cover_alt || '',
        status: row.status || 'draft',
        url: `${SITE_URL}${BLOG_BASE}/${row.slug}/`,
        createdAt: row.created_at || '',
        updatedAt: row.updated_at || '',
      },
    });
  }

  const res = await context.env.DB
    .prepare('SELECT slug, title, category, status, read_time, cover_image, created_at, updated_at FROM published_guides ORDER BY updated_at DESC LIMIT 200')
    .all();
  return json({ ok: true, basePath: BLOG_BASE, guides: res.results || [] });
};

export const onRequestPost = async (context: { request: Request; env: Env & { ASSETS?: { fetch(r: Request): Promise<Response> } } }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!context.env.DB) return json({ ok: false, error: 'D1 not bound' }, 500);
  await ensureGuidesTable(context.env.DB);

  const raw = await context.request.json().catch(() => null);
  if (!raw || typeof raw !== 'object') return json({ ok: false, error: 'Invalid JSON body' }, 400);
  const body = cleanVal(raw);
  const force = Boolean(body.force);

  const slug = String(body.slug || '').toLowerCase();
  if (!SLUG_RE.test(slug)) {
    return json({ ok: false, error: 'Invalid slug (must be 3-81 lowercase kebab-case chars)' }, 400);
  }
  const title = String(body.title || '');
  if (title.length < 10) return json({ ok: false, error: 'Title must be at least 10 characters' }, 400);
  const sections = Array.isArray(body.sections) ? body.sections.filter((x: any) => x && x.heading) : [];
  if (!sections.length) return json({ ok: false, error: 'At least 1 section with heading is required' }, 400);

  const status = body.status === 'published' ? 'published' : 'draft';
  const wordCount = countWords({ ...body, sections });
  if (status === 'published' && wordCount < 260) {
    return json({ ok: false, error: `Published guide must be >= 260 words (got ${wordCount}w). Save as draft or expand content.` }, 400);
  }

  const allText = JSON.stringify({ title, intro: body.intro, description: body.description, sections, faqs: body.faqs });
  if (BANNED_BRAND_RE.test(allText)) {
    return json({ ok: false, error: 'Cross-site brand term detected in guide content. Check copy before publishing.' }, 400);
  }


  let similarityWarning = '';
  try {
    const existing = await context.env.DB
      .prepare('SELECT slug, title FROM published_guides WHERE slug != ? LIMIT 200')
      .bind(slug)
      .all<{ slug: string; title: string }>();
    const newTokens = tokenize(`${title} ${slug.replace(/-/g, ' ')}`);
    let bestScore = 0;
    let bestRow: { slug: string; title: string } | null = null;
    for (const row of existing.results || []) {
      const score = jaccard(newTokens, tokenize(`${row.title} ${row.slug.replace(/-/g, ' ')}`));
      if (score > bestScore) {
        bestScore = score;
        bestRow = row;
      }
    }
    if (bestRow && bestScore >= 0.6 && !force) {
      return json({
        ok: false,
        error: `Keyword cannibalization blocked: overlaps ${Math.round(bestScore * 100)}% with existing ${BLOG_BASE}/${bestRow.slug}/ ("${bestRow.title}"). Update that slug or pass force:true.`,
        duplicateSlug: bestRow.slug,
        similarity: Number(bestScore.toFixed(2)),
      }, 409);
    }
    if (bestRow && bestScore >= 0.45) {
      similarityWarning = `Moderate overlap (${Math.round(bestScore * 100)}%) with ${BLOG_BASE}/${bestRow.slug}/`;
    }
  } catch {}

  const rawCtaHref = typeof body.ctaHref === 'string' && body.ctaHref.startsWith('/') ? body.ctaHref.slice(0, 140) : '/categories/';
  const ctaHref = /^\/editor\/?$/i.test(rawCtaHref) ? '/categories/' : rawCtaHref;
  const rawCtaLabel = String(body.ctaLabel || '').slice(0, 80);
  const ctaLabel = !rawCtaLabel || /open free editor/i.test(rawCtaLabel) ? 'Browse 1,268+ Self-Hosted Apps →' : rawCtaLabel;
  const rawCover = String(body.coverImage || '').trim();
  const coverImage = (rawCover.startsWith('/') && !rawCover.startsWith('//')) || /^https:\/\//i.test(rawCover) ? rawCover.slice(0, 400) : '';
  const coverAlt = String(body.coverAlt || '').slice(0, 180);

  await context.env.DB.prepare(`
    INSERT INTO published_guides (
      slug, title, seo_title, description, category, read_time, intro,
      sections_json, comparison_table_json, step_checklist_json, copyable_box_json, faqs_json,
      cta_label, cta_href, cover_image, cover_alt, status, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(slug) DO UPDATE SET
      title = excluded.title,
      seo_title = excluded.seo_title,
      description = excluded.description,
      category = excluded.category,
      read_time = excluded.read_time,
      intro = excluded.intro,
      sections_json = excluded.sections_json,
      comparison_table_json = excluded.comparison_table_json,
      step_checklist_json = excluded.step_checklist_json,
      copyable_box_json = excluded.copyable_box_json,
      faqs_json = excluded.faqs_json,
      cta_label = excluded.cta_label,
      cta_href = excluded.cta_href,
      cover_image = excluded.cover_image,
      cover_alt = excluded.cover_alt,
      status = excluded.status,
      updated_at = CURRENT_TIMESTAMP
  `).bind(
    slug,
    title.slice(0, 180),
    String(body.seoTitle || '').slice(0, 180),
    String(body.description || body.summary || '').slice(0, 320),
    String(body.category || 'Self-Hosting').slice(0, 40),
    String(body.readTime || '5 min read').slice(0, 30),
    String(body.intro || body.summary || '').slice(0, 600),
    JSON.stringify(sections),
    body.comparisonTable ? JSON.stringify(body.comparisonTable) : '',
    Array.isArray(body.stepChecklist) ? JSON.stringify(body.stepChecklist.slice(0, 20)) : '[]',
    body.copyableBox ? JSON.stringify(body.copyableBox) : '',
    Array.isArray(body.faqs) ? JSON.stringify(body.faqs.slice(0, 12)) : '[]',
    ctaLabel,
    ctaHref,
    coverImage,
    coverAlt,
    status
  ).run();

  return json({
    ok: true,
    slug,
    status,
    basePath: BLOG_BASE,
    wordCount,
    coverImage,
    warning: similarityWarning || undefined,
    url: `${SITE_URL}${BLOG_BASE}/${slug}/`,
  });
};

export const onRequestPatch = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!context.env.DB) return json({ ok: false, error: 'D1 not bound' }, 500);
  await ensureGuidesTable(context.env.DB);
  const body = (await context.request.json().catch(() => ({}))) as any;
  const slug = String(body?.slug || '').trim().toLowerCase();
  const status = body?.status === 'published' ? 'published' : 'draft';
  if (!SLUG_RE.test(slug)) return json({ ok: false, error: 'Valid slug required' }, 400);
  const row = await context.env.DB.prepare('SELECT * FROM published_guides WHERE slug = ? LIMIT 1').bind(slug).first<any>();
  if (!row) return json({ ok: false, error: 'Guide not found' }, 404);
  if (status === 'published') {
    const wc = countWords({
      title: row.title,
      description: row.description,
      intro: row.intro,
      sections: JSON.parse(row.sections_json || '[]'),
      comparisonTable: row.comparison_table_json ? JSON.parse(row.comparison_table_json) : null,
      stepChecklist: JSON.parse(row.step_checklist_json || '[]'),
      copyableBox: row.copyable_box_json ? JSON.parse(row.copyable_box_json) : null,
      faqs: JSON.parse(row.faqs_json || '[]'),
    });
    if (wc < 260) return json({ ok: false, error: `Cannot publish thin guide (${wc}w < 260w)` }, 400);
  }
  await context.env.DB.prepare('UPDATE published_guides SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE slug = ?').bind(status, slug).run();
  return json({ ok: true, slug, status, url: `${SITE_URL}${BLOG_BASE}/${slug}/` });
};

export const onRequestDelete = async (context: { request: Request; env: Env }) => {
  if (!(await isAuthenticated(context.request, context.env))) {
    return json({ ok: false, error: 'Unauthorized' }, 401);
  }
  if (!context.env.DB) return json({ ok: false, error: 'D1 not bound' }, 500);
  await ensureGuidesTable(context.env.DB);
  const url = new URL(context.request.url);
  let slug = String(url.searchParams.get('slug') || '').trim().toLowerCase();
  if (!slug) {
    const body = (await context.request.json().catch(() => ({}))) as any;
    slug = String(body?.slug || '').trim().toLowerCase();
  }
  if (!SLUG_RE.test(slug)) return json({ ok: false, error: 'Valid slug required' }, 400);
  await context.env.DB.prepare('DELETE FROM published_guides WHERE slug = ?').bind(slug).run();
  return json({ ok: true, deleted: slug });
};
