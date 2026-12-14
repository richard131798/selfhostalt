import type { Env } from './_auth';

export interface DynamicGuideRow {
  slug: string;
  title: string;
  seo_title: string;
  description: string;
  category: string;
  read_time: string;
  intro: string;
  sections_json: string;
  comparison_table_json: string;
  step_checklist_json: string;
  copyable_box_json: string;
  faqs_json: string;
  cta_label: string;
  cta_href: string;
  cover_image?: string;
  cover_alt?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

const THEME = {
  name: 'SelfHostAlt',
  domain: 'selfhostalt.com',
  url: 'https://selfhostalt.com',
  bg: '#090D16',
  cardBg: '#111827',
  cardSoft: '#0F241D',
  border: '#1F2937',
  ink: '#F8FAFC',
  muted: '#94A3B8',
  accent: '#10B981',
  accentDark: '#059669',
  defaultCtaLabel: 'Browse 1,268+ Self-Hosted Apps →',
  defaultCtaHref: '/categories/',
  defaultCtaPitch:
    'Compare open-source alternatives by license, RAM footprint, and Docker Compose readiness — then bundle your full stack in one click.',
  navLinks: [
    ['Categories', '/categories/'],
    ['Guides', '/guides/'],
    ['Submit App', '/submit/'],
  ],
};

export async function ensureGuidesTable(db: Env['DB']) {
  if (!db) return;
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS published_guides (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      seo_title TEXT DEFAULT '',
      description TEXT DEFAULT '',
      category TEXT DEFAULT 'Guide',
      read_time TEXT DEFAULT '5 min read',
      intro TEXT DEFAULT '',
      sections_json TEXT DEFAULT '[]',
      comparison_table_json TEXT DEFAULT '',
      step_checklist_json TEXT DEFAULT '[]',
      copyable_box_json TEXT DEFAULT '',
      faqs_json TEXT DEFAULT '[]',
      cta_label TEXT DEFAULT '',
      cta_href TEXT DEFAULT '/categories/',
      cover_image TEXT DEFAULT '',
      cover_alt TEXT DEFAULT '',
      status TEXT DEFAULT 'draft',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
  try { await db.prepare("ALTER TABLE published_guides ADD COLUMN cover_image TEXT DEFAULT ''").run(); } catch {}
  try { await db.prepare("ALTER TABLE published_guides ADD COLUMN cover_alt TEXT DEFAULT ''").run(); } catch {}
}

function esc(v: unknown): string {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

function safeJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeImgUrl(u: unknown): string {
  const s = String(u || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (/^https:\/\//i.test(s)) return s;
  return '';
}

function safeLinkUrl(u: unknown): string {
  const s = String(u || '').trim();
  if (!s) return '';
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

function absImgUrl(u: string): string {
  if (!u) return `${THEME.url}/og-cover.png`;
  return u.startsWith('/') ? `${THEME.url}${u}` : u;
}

function renderRichText(text: string): string {
  const raw = String(text || '');
  if (!raw) return '';
  const tokens = raw.split(/(\[[^\]]+\]\([^)\s]+\)|\*\*[^*\n]+\*\*|`[^`\n]+`)/g);
  return tokens
    .map((tok) => {
      const lm = tok.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (lm) {
        const href = safeLinkUrl(lm[2]);
        if (!href) return esc(lm[1]);
        const isInternal = href.startsWith('/') || href.toLowerCase().startsWith(THEME.url.toLowerCase());
        return isInternal
          ? `<a class="inl" href="${esc(href)}">${esc(lm[1])}</a>`
          : `<a class="inl" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(lm[1])}</a>`;
      }
      const bm = tok.match(/^\*\*([^*\n]+)\*\*$/);
      if (bm) return `<strong>${esc(bm[1])}</strong>`;
      const cm = tok.match(/^`([^`\n]+)`$/);
      if (cm) return `<code class="ic">${esc(cm[1])}</code>`;
      return esc(tok);
    })
    .join('');
}

function renderInlineBlock(text: string): string {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const parts = raw.split(/(!\[[^\]]*\]\([^)]+\))/g);
  return parts
    .map((part) => {
      const m = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
      if (m) {
        const url = safeImgUrl(m[2]);
        if (!url) return '';
        const alt = m[1].trim() || 'Article illustration';
        return `<figure class="inline-fig"><img src="${esc(url)}" alt="${esc(alt)}" loading="lazy" decoding="async" />${m[1].trim() ? `<figcaption>${esc(m[1].trim())}</figcaption>` : ''}</figure>`;
      }
      const t = part.trim();
      return t ? `<p class="p">${renderRichText(t)}</p>` : '';
    })
    .join('');
}

export async function getDynamicGuide(db: Env['DB'], slug: string, includeDraft = false): Promise<DynamicGuideRow | null> {
  if (!db || !/^[a-z0-9][a-z0-9-]{2,80}$/.test(slug)) return null;
  try {
    const sql = includeDraft
      ? 'SELECT * FROM published_guides WHERE slug = ? LIMIT 1'
      : "SELECT * FROM published_guides WHERE slug = ? AND status = 'published' LIMIT 1";
    return (await db.prepare(sql).bind(slug).first<DynamicGuideRow>()) || null;
  } catch {
    return null;
  }
}

export async function listPublishedGuides(
  db: Env['DB']
): Promise<Pick<DynamicGuideRow, 'slug' | 'title' | 'description' | 'category' | 'read_time' | 'cover_image' | 'cover_alt' | 'updated_at'>[]> {
  if (!db) return [];
  try {
    const res = await db
      .prepare(
        "SELECT slug, title, description, category, read_time, cover_image, cover_alt, updated_at FROM published_guides WHERE status = 'published' ORDER BY updated_at DESC LIMIT 100"
      )
      .all<Pick<DynamicGuideRow, 'slug' | 'title' | 'description' | 'category' | 'read_time' | 'cover_image' | 'cover_alt' | 'updated_at'>>();
    return res.results || [];
  } catch {
    return [];
  }
}

const ATTR_SCRIPT = `  <script>
    (function () {
      try {
        var REF_MAP = {
          d: 'blog:devto', h: 'blog:hashnode', w: 'blog:wordpress', m: 'blog:medium', r: 'blog:telegraph', c: 'blog:github_gist',
          p: 'social:pinterest', f: 'social:facebook', t: 'social:tumblr', s: 'social:mastodon', g: 'social:gumroad', u: 'social:bluesky', x: 'social:x',
          y: 'video:youtube', k: 'video:tiktok', i: 'video:instagram', v: 'video:pinterest', b: 'backlink:dir',
          devto: 'blog:devto', hn: 'blog:hashnode', hashnode: 'blog:hashnode', wp: 'blog:wordpress', wordpress: 'blog:wordpress', md: 'blog:medium', medium: 'blog:medium', blog: 'blog:other',
          pin: 'social:pinterest', fb: 'social:facebook', facebook: 'social:facebook', pinterest: 'social:pinterest', tb: 'social:tumblr', tumblr: 'social:tumblr', mstd: 'social:mastodon', mastodon: 'social:mastodon', tg: 'social:gumroad', telegram: 'social:telegram', social: 'social:other',
          yt: 'video:youtube', youtube: 'video:youtube', tt: 'video:tiktok', tiktok: 'video:tiktok', ig: 'video:instagram', instagram: 'video:instagram', pinv: 'video:pinterest', video: 'video:other',
          backlink: 'backlink:dir'
        };
        var u = new URL(location.href);
        var rawRefParam = (u.searchParams.get('r') || u.searchParams.get('ref') || u.searchParams.get('utm_source') || '').toLowerCase().trim();
        var extRef = '';
        if (document.referrer) {
          try {
            var ru = new URL(document.referrer);
            if (ru.hostname.toLowerCase().replace(/^www\\./, '') !== location.hostname.toLowerCase().replace(/^www\\./, '')) {
              extRef = document.referrer.slice(0, 140);
            }
          } catch (e) {}
        }
        var attr = '';
        if (rawRefParam) {
          var m = rawRefParam.match(/^([a-z])(\\d+)$/) || rawRefParam.match(/^([a-z0-9_]+?)(?:-([a-z0-9]+))?$/);
          var baseKey = m ? m[1] : rawRefParam;
          var postTag = m && m[2] ? ('#' + m[2]) : '';
          var mapped = REF_MAP[baseKey] || ('social:' + baseKey.slice(0, 20));
          attr = mapped + postTag + (extRef ? ('|' + extRef) : '');
          try { localStorage.setItem('mf_attr', attr.slice(0, 195)); localStorage.setItem('mf_attr_exp', String(Date.now() + 14 * 86400000)); } catch (e) {}
          try { sessionStorage.setItem('mf_attr', attr.slice(0, 195)); } catch (e) {}
          u.searchParams.delete('r'); u.searchParams.delete('ref'); u.searchParams.delete('utm_source'); u.searchParams.delete('utm_medium'); u.searchParams.delete('utm_campaign');
          history.replaceState(null, '', u.pathname + (u.search ? u.search : '') + (u.hash || ''));
        } else {
          try { var exp = Number(localStorage.getItem('mf_attr_exp') || 0); if (exp && Date.now() < exp) attr = localStorage.getItem('mf_attr') || ''; } catch (e) {}
          if (!attr) { try { attr = sessionStorage.getItem('mf_attr') || ''; } catch (e) {} }
          if (!attr && extRef) {
            try {
              var rh = new URL(extRef).hostname.toLowerCase().replace(/^www\\./, '');
              if (/(google\\.|bing\\.com|duckduckgo\\.com|yahoo\\.com|yandex\\.|baidu\\.com|chatgpt\\.com|perplexity\\.ai|claude\\.ai)/.test(rh)) attr = 'seo:' + rh + '|落地:' + location.pathname;
              else if (/(dev\\.to|hashnode\\.com|medium\\.com|wordpress\\.com|substack\\.com)/.test(rh)) attr = 'blog:' + rh + '|' + extRef;
              else if (/(youtube\\.com|youtu\\.be|tiktok\\.com|instagram\\.com)/.test(rh)) attr = 'video:' + rh + '|' + extRef;
              else if (/(pinterest\\.|tumblr\\.com|mastodon|t\\.me|telegram|twitter\\.com|x\\.com|reddit\\.com|facebook\\.com|linkedin\\.com)/.test(rh)) attr = 'social:' + rh + '|' + extRef;
              else attr = 'backlink:' + rh + '|' + extRef;
              try { localStorage.setItem('mf_attr', attr.slice(0, 195)); localStorage.setItem('mf_attr_exp', String(Date.now() + 14 * 86400000)); } catch (e) {}
              try { sessionStorage.setItem('mf_attr', attr.slice(0, 195)); } catch (e) {}
            } catch (e) {}
          }
        }
        window.__mfAttr = attr;
        if (!location.pathname.startsWith('/admin')) {
          var isAdm = false; try { isAdm = localStorage.getItem('mf_is_admin') === '1'; } catch (e) {}
          var sid = ''; try { sid = sessionStorage.getItem('mf_sid') || ''; if (!sid) { sid = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('mf_sid', sid); } } catch (e) {}
          if (!isAdm) fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ type: 'pageview', path: location.pathname, referrer: attr || extRef || '', sid: sid }) }).catch(function () {});
        }
      } catch (e) {}
    })();
  </script>`;

export function renderDynamicGuideHtml(row: DynamicGuideRow, related: Pick<DynamicGuideRow, 'slug' | 'title'>[] = []): string {
  const sections = safeJson<{ heading: string; body?: string; paragraphs?: string[]; bullets?: string[]; image?: string | { url?: string; alt?: string; caption?: string } }[]>(row.sections_json, []);
  const table = safeJson<{ caption?: string; headers: string[]; rows: string[][] } | null>(row.comparison_table_json, null);
  const checklist = safeJson<string[]>(row.step_checklist_json, []);
  const copyBox = safeJson<{ label: string; content: string } | null>(row.copyable_box_json, null);
  const faqs = safeJson<{ q: string; a: string }[]>(row.faqs_json, []);
  const canonical = `${THEME.url}/guides/${row.slug}/`;
  const pageTitle = row.seo_title || `${row.title} | ${THEME.name}`;
  const isDraft = row.status !== 'published';
  const rawCtaHref = row.cta_href && row.cta_href.startsWith('/') ? row.cta_href : THEME.defaultCtaHref;
  const ctaHref = /^\/editor\/?$/i.test(rawCtaHref) ? THEME.defaultCtaHref : rawCtaHref;
  const ctaLabel =
    row.cta_label && !/open free editor/i.test(row.cta_label) ? row.cta_label : THEME.defaultCtaLabel;
  const coverUrl = safeImgUrl(row.cover_image);
  const coverAlt = String(row.cover_alt || row.title || '').trim();
  const ogImageUrl = absImgUrl(coverUrl);

  const ldGraph: any[] = [
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: THEME.url },
        { '@type': 'ListItem', position: 2, name: 'Guides', item: `${THEME.url}/guides/` },
        { '@type': 'ListItem', position: 3, name: row.title, item: canonical },
      ],
    },
    {
      '@type': 'TechArticle',
      headline: row.title,
      description: row.description,
      image: ogImageUrl,
      datePublished: (row.created_at || '').slice(0, 10) || undefined,
      dateModified: (row.updated_at || '').slice(0, 10) || undefined,
      mainEntityOfPage: canonical,
      publisher: { '@type': 'Organization', name: THEME.name, url: THEME.url },
    },
  ];
  if (faqs.length > 0) {
    ldGraph.push({
      '@type': 'FAQPage',
      mainEntity: faqs.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }

  const highlights = (checklist.length ? checklist : sections.map((s) => s.heading)).slice(0, 3);
  const heroVisualHtml = coverUrl
    ? `<figure class="hero-fig"><img src="${esc(coverUrl)}" alt="${esc(coverAlt)}" loading="eager" decoding="async" />${row.cover_alt ? `<figcaption>${esc(row.cover_alt)}</figcaption>` : ''}</figure>`
    : `<div class="visual-brief"><div class="vb-top"><span>${esc(row.category || 'Self-Hosting Guide')} · AT A GLANCE</span><span>${esc(THEME.domain)}</span></div><div class="vb-grid">${highlights.map((h, i) => `<div class="vb-item"><div class="vb-num">0${i + 1}</div><div class="vb-txt">${esc(h)}</div></div>`).join('')}</div></div>`;

  const sectionsHtml = sections
    .map((sec) => {
      const paras = Array.isArray(sec.paragraphs) && sec.paragraphs.length ? sec.paragraphs : sec.body ? sec.body.split(/\n{2,}/) : [];
      const pHtml = paras.map((p) => renderInlineBlock(p)).join('');
      let secImgHtml = '';
      if (sec.image) {
        const imgObj = typeof sec.image === 'string' ? { url: sec.image, alt: sec.heading, caption: '' } : sec.image;
        const sUrl = safeImgUrl(imgObj?.url);
        if (sUrl) {
          secImgHtml = `<figure class="inline-fig"><img src="${esc(sUrl)}" alt="${esc(imgObj?.alt || sec.heading)}" loading="lazy" decoding="async" />${imgObj?.caption ? `<figcaption>${esc(imgObj.caption)}</figcaption>` : ''}</figure>`;
        }
      }
      const bHtml =
        Array.isArray(sec.bullets) && sec.bullets.length
          ? `<ul class="ul">${sec.bullets.map((b) => `<li>${renderRichText(b)}</li>`).join('')}</ul>`
          : '';
      return `<section class="sec"><h2>${esc(sec.heading)}</h2>${secImgHtml}${pHtml}${bHtml}</section>`;
    })
    .join('');

  const tableHtml =
    table && Array.isArray(table.headers) && Array.isArray(table.rows) && table.rows.length
      ? `<section class="card" style="overflow-x:auto">${table.caption ? `<h2 style="margin-top:0">${esc(table.caption)}</h2>` : ''}<table class="tbl"><thead><tr>${table.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${table.rows.map((r) => `<tr>${r.map((c) => `<td>${renderRichText(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`
      : '';

  const checklistHtml = checklist.length
    ? `<section class="card soft"><h2 style="margin-top:0">Deployment Checklist</h2><ul class="chk">${checklist.map((c) => `<li><span>✓</span><span>${renderRichText(c)}</span></li>`).join('')}</ul></section>`
    : '';

  const copyHtml =
    copyBox && copyBox.content
      ? `<section class="card soft"><div class="copy-hd"><strong>${esc(copyBox.label || 'Docker / Config Snippet')}</strong><button type="button" class="copy-btn" onclick="navigator.clipboard.writeText(this.parentElement.nextElementSibling.textContent);this.textContent='✓ Copied';">Copy Snippet</button></div><pre class="pre">${esc(copyBox.content)}</pre></section>`
      : '';

  const faqHtml = faqs.length
    ? `<section class="card"><h2 style="margin-top:0">Frequently Asked Questions</h2>${faqs.map((f) => `<div class="faq"><h3>${esc(f.q)}</h3><p class="p">${renderRichText(f.a)}</p></div>`).join('')}</section>`
    : '';

  const relHtml = related.length
    ? `<section class="card"><div class="kicker">More Self-Hosting Guides</div><div class="rel">${related.slice(0, 6).map((r) => `<a href="/guides/${esc(r.slug)}/">${esc(r.title)} →</a>`).join('')}</div></section>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(pageTitle)}</title>
  <meta name="description" content="${esc(row.description)}" />
  ${isDraft ? '<meta name="robots" content="noindex, nofollow" />' : '<meta name="robots" content="index, follow" />'}
  <link rel="canonical" href="${esc(canonical)}" />
  <meta property="og:title" content="${esc(pageTitle)}" />
  <meta property="og:description" content="${esc(row.description)}" />
  <meta property="og:url" content="${esc(canonical)}" />
  <meta property="og:type" content="article" />
  <meta property="og:image" content="${esc(ogImageUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:image" content="${esc(ogImageUrl)}" />
  <script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ldGraph })}</script>
  <style>
    *{box-sizing:border-box}
    body{margin:0;background:${THEME.bg};color:${THEME.ink};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.68;-webkit-font-smoothing:antialiased}
    a{color:inherit}
    .hdr{position:sticky;top:0;z-index:20;background:rgba(9,13,22,.92);backdrop-filter:blur(10px);border-bottom:1px solid ${THEME.border}}
    .hdr-in{max-width:1040px;margin:0 auto;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}
    .brand{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:800;font-size:15px;text-decoration:none;color:${THEME.ink};letter-spacing:-.02em}
    .brand span{color:${THEME.accent}}
    .nav{display:flex;align-items:center;gap:16px;flex-wrap:wrap;font-size:13px;font-weight:600;color:${THEME.muted}}
    .nav a{text-decoration:none}.nav a:hover{color:${THEME.ink}}
    .nav .btn-sm{background:${THEME.accent};color:#052E16;padding:7px 14px;border-radius:9px;font-weight:700}
    .wrap{max-width:840px;margin:0 auto;padding:34px 20px 68px}
    .draft-bar{background:#451A03;border:1px solid #D97706;color:#FDE68A;padding:10px 14px;border-radius:10px;font-size:12px;font-weight:700;margin-bottom:20px}
    .crumb{font-size:12px;color:${THEME.muted};margin-bottom:16px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    .crumb a{text-decoration:none}.crumb a:hover{text-decoration:underline;color:${THEME.accent}}
    .badge{display:inline-block;background:${THEME.cardSoft};color:${THEME.accent};border:1px solid #065F46;border-radius:999px;padding:3px 12px;font-size:11.5px;font-weight:700;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    h1{font-size:clamp(28px,4.5vw,38px);line-height:1.18;margin:14px 0;font-weight:800;letter-spacing:-.025em;color:#fff}
    h2{font-size:20px;line-height:1.3;margin:0 0 10px;font-weight:700;color:#fff}
    h3{font-size:15px;margin:0 0 6px;font-weight:700;color:#E2E8F0}
    .intro{font-size:16px;color:${THEME.muted};margin:0 0 24px}
    .hero-fig{margin:0 0 22px;border-radius:16px;overflow:hidden;border:1px solid ${THEME.border};background:${THEME.cardBg}}
    .hero-fig img{display:block;width:100%;max-height:420px;object-fit:cover}
    .hero-fig figcaption,.inline-fig figcaption{padding:10px 14px;font-size:12px;color:${THEME.muted};background:#0B1220;border-top:1px solid ${THEME.border}}
    .inline-fig{margin:16px 0;border-radius:12px;overflow:hidden;border:1px solid ${THEME.border};background:#0B1220}
    .inline-fig img{display:block;width:100%;max-height:460px;object-fit:contain;background:#090D16}
    .visual-brief{margin:0 0 22px;border-radius:16px;border:1px solid #065F46;background:linear-gradient(135deg,${THEME.cardSoft} 0%,${THEME.cardBg} 100%);padding:18px 20px}
    .vb-top{display:flex;justify-content:space-between;gap:12px;font-size:11px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:${THEME.accent};margin-bottom:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    .vb-grid{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
    .vb-item{background:#0B1220;border:1px solid ${THEME.border};border-radius:11px;padding:12px}
    .vb-num{font-size:11px;font-weight:800;color:${THEME.accent};font-family:ui-monospace,monospace}
    .vb-txt{font-size:13px;font-weight:600;color:#E2E8F0;margin-top:4px;line-height:1.4}
    .card{background:${THEME.cardBg};border:1px solid ${THEME.border};border-radius:16px;padding:24px;margin-top:20px}
    .card.soft{background:${THEME.cardSoft};border-color:#065F46}
    .sec{margin-bottom:24px}.sec:last-child{margin-bottom:0}
    .p{font-size:14.5px;color:#CBD5E1;margin:8px 0 0}
    .inl{color:${THEME.accent};font-weight:600;text-decoration:underline;text-underline-offset:3px}
    .inl:hover{opacity:.85}
    .ic{background:#0B1220;color:#A7F3D0;border:1px solid ${THEME.border};border-radius:5px;padding:1px 5px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.9em}
    .ul{margin:10px 0 0;padding-left:20px;font-size:14.5px;color:#CBD5E1}.ul li{margin:6px 0}
    .tbl{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
    .tbl th,.tbl td{text-align:left;padding:10px 12px;border-bottom:1px solid ${THEME.border};color:#E2E8F0}
    .tbl th{font-weight:700;background:#0B1220;color:${THEME.accent};font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
    .chk{list-style:none;padding:0;margin:10px 0 0}.chk li{display:flex;gap:8px;margin:8px 0;font-size:14px;color:#E2E8F0}
    .chk li span:first-child{color:${THEME.accent};font-weight:800}
    .copy-hd{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:${THEME.accent};font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    .copy-btn{background:${THEME.accent};color:#052E16;border:0;border-radius:7px;padding:5px 11px;font-size:11px;font-weight:800;cursor:pointer}
    .pre{white-space:pre-wrap;background:#090D16;color:#A7F3D0;border:1px solid #065F46;border-radius:10px;padding:14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;margin:0;overflow-x:auto}
    .cta{background:linear-gradient(135deg,#064E3B,#0F172A);border:1px solid #065F46;color:#fff;border-radius:16px;padding:26px;margin-top:22px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
    .cta p{margin:6px 0 0;font-size:13.5px;color:#CBD5E1;max-width:480px}
    .cta a{background:${THEME.accent};color:#052E16;text-decoration:none;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:800;white-space:nowrap}
    .faq{padding:12px 0;border-bottom:1px solid ${THEME.border}}.faq:last-child{border-bottom:0;padding-bottom:0}
    .kicker{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:${THEME.accent};margin-bottom:10px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
    .rel{display:flex;flex-wrap:wrap;gap:8px}
    .rel a{font-size:12.5px;font-weight:600;text-decoration:none;border:1px solid ${THEME.border};background:#0B1220;padding:7px 12px;border-radius:9px;color:#E2E8F0}
    .rel a:hover{border-color:${THEME.accent};color:${THEME.accent}}
    .ftr{border-top:1px solid ${THEME.border};background:#070A12;padding:24px 20px;font-size:12px;color:${THEME.muted};text-align:center}
    .ftr a{margin:0 8px;text-decoration:none}.ftr a:hover{color:#fff}
  </style>
</head>
<body>
  <header class="hdr">
    <div class="hdr-in">
      <a class="brand" href="/"><span>$&gt;</span> ${esc(THEME.name)}</a>
      <nav class="nav">
        ${THEME.navLinks.map(([lbl, href]) => `<a href="${esc(href)}">${esc(lbl)}</a>`).join('')}
        <a class="btn-sm" href="/">Explore Directory →</a>
      </nav>
    </div>
  </header>
  <main class="wrap">
    ${isDraft ? '<div class="draft-bar">⚠️ DRAFT PREVIEW (Admin Only · noindex) — Publish via POST/PATCH /api/admin/guides with status="published" to make live.</div>' : ''}
    <nav class="crumb"><a href="/">~</a> / <a href="/guides/">guides</a> / <span>${esc(row.category || 'guide')}</span></nav>
    <span class="badge">${esc(row.category || 'Open-Source Guide')} · ${esc(row.read_time || '5 min read')}</span>
    <h1>${esc(row.title)}</h1>
    <p class="intro">${renderRichText(row.intro || row.description)}</p>
    ${heroVisualHtml}
    <div class="card">${sectionsHtml}</div>
    ${tableHtml}
    ${checklistHtml}
    ${copyHtml}
    <div class="cta">
      <div>
        <h2 style="color:#fff;margin:0">Build Your Self-Hosted Stack</h2>
        <p>${esc(THEME.defaultCtaPitch)}</p>
      </div>
      <a href="${esc(ctaHref)}">${esc(ctaLabel)}</a>
    </div>
    ${faqHtml}
    ${relHtml}
  </main>
  <footer class="ftr">
    <span>© ${new Date().getFullYear()} ${esc(THEME.name)}</span>
    <a href="/about/">About</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a><a href="/refund/">Refund</a>
  </footer>
${ATTR_SCRIPT}
</body>
</html>`;
}

export async function appendDynamicGuidesToSitemap(staticXml: string, db: Env['DB']): Promise<string> {
  const rows = await listPublishedGuides(db);
  if (!rows.length) return staticXml;
  const additions = rows
    .map((r) => `${THEME.url}/guides/${r.slug}/`)
    .filter((u) => !staticXml.includes(`<loc>${u}</loc>`))
    .map((u) => `<url><loc>${u}</loc></url>`)
    .join('');
  if (!additions) return staticXml;
  return staticXml.replace('</urlset>', `${additions}</urlset>`);
}

export async function renderGuidesIndexFallback(db: Env['DB']): Promise<string> {
  const dynamic = await listPublishedGuides(db);
  const cards = dynamic.length
    ? dynamic
        .map((g) => {
          const cUrl = safeImgUrl(g.cover_image);
          const imgHtml = cUrl ? `<img src="${esc(cUrl)}" alt="${esc(g.cover_alt || g.title)}" loading="lazy" style="display:block;width:100%;height:156px;object-fit:cover;border-bottom:1px solid ${THEME.border}" />` : '';
          return `<a class="card" style="display:block;overflow:hidden;padding:0;text-decoration:none;margin-top:0" href="/guides/${esc(g.slug)}/">${imgHtml}<div style="padding:20px"><span class="badge">${esc(g.category || 'Guide')} · ${esc(g.read_time || '5 min read')}</span><h2 style="margin-top:10px;font-size:18px;color:#fff">${esc(g.title)}</h2><p class="p">${esc(g.description)}</p></div></a>`;
        })
        .join('')
    : `<div class="card" style="grid-column:1/-1"><h2 style="margin:0;color:#fff">Self-Hosting Field Guides</h2><p class="p">Practical Docker Compose benchmarks, VPS sizing guides, and open-source migration playbooks are published here. Browse the <a href="/categories/" style="color:${THEME.accent}">full 1,268+ app directory</a> anytime.</p></div>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Self-Hosting Guides &amp; Playbooks | ${esc(THEME.name)}</title>
<meta name="description" content="Practical self-hosting benchmarks, Docker Compose stacks, and SaaS migration playbooks from ${esc(THEME.name)}." />
<link rel="canonical" href="${esc(THEME.url)}/guides/" />
<style>
*{box-sizing:border-box}body{margin:0;background:${THEME.bg};color:${THEME.ink};font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.6}
.hdr{background:rgba(9,13,22,.92);border-bottom:1px solid ${THEME.border}}.hdr-in{max-width:1040px;margin:0 auto;padding:14px 20px;display:flex;justify-content:space-between;align-items:center}
.brand{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:800;text-decoration:none;color:#fff}.brand span{color:${THEME.accent}}
.wrap{max-width:960px;margin:0 auto;padding:36px 20px 64px}
.grid{display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));margin-top:24px}
.card{background:${THEME.cardBg};border:1px solid ${THEME.border};border-radius:16px;padding:20px;color:${THEME.ink}}
.badge{display:inline-block;background:${THEME.cardSoft};color:${THEME.accent};border:1px solid #065F46;border-radius:999px;padding:2px 10px;font-size:11px;font-weight:700;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.p{font-size:13.5px;color:${THEME.muted};margin:6px 0 0}
</style></head><body>
<header class="hdr"><div class="hdr-in"><a class="brand" href="/"><span>$&gt;</span> ${esc(THEME.name)}</a><a href="/categories/" style="background:${THEME.accent};color:#052E16;text-decoration:none;padding:8px 14px;border-radius:9px;font-size:13px;font-weight:800">Browse Apps →</a></div></header>
<main class="wrap"><h1 style="margin:0;font-size:32px;color:#fff">${esc(THEME.name)} Guides</h1><p class="p">Docker Compose walkthroughs, VPS sizing comparisons, and open-source SaaS migration playbooks.</p><div class="grid">${cards}</div></main>
${ATTR_SCRIPT}
</body></html>`;
}
