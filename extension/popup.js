import { CATALOG, matchHost } from './catalog.js';

const fmtStars = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k ★` : `${n} ★`);
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderHit(hit) {
  const url = `https://selfhostalt.com/alternatives/${hit.slug}-open-source-alternatives?utm_source=chrome_ext&utm_medium=badge`;
  const appLinks = (hit.topApps || []).map((a) => `
    <a class="app" href="https://selfhostalt.com/app/${esc(a.slug)}?utm_source=chrome_ext&utm_medium=popup_app" target="_blank" rel="noopener">
      <strong>${esc(a.name)}</strong>
      <span class="app-meta">${fmtStars(a.stars)} · ${esc(a.license)}</span>
    </a>
  `).join('');
  return `
    <div class="card">
      <div class="title">${hit.count} Open-Source Alternatives to ${esc(hit.name)}</div>
      <div class="pitch">${esc(hit.pitch)}</div>
      ${hit.savings > 0 ? `<div class="savings">Est. Savings: ~$${hit.savings.toLocaleString()}/yr self-hosted</div>` : ''}
      <div class="apps">${appLinks}</div>
      <a class="cta" href="${url}" target="_blank" rel="noopener">Compare All ${hit.count} + Docker Compose →</a>
    </div>
  `;
}

function renderDirectory(query = '') {
  const q = query.trim().toLowerCase();
  const list = Object.values(CATALOG)
    .filter((item) => !q || item.name.toLowerCase().includes(q) || item.slug.includes(q))
    .slice(0, 6);
  const rows = list.map((item) => `
    <a class="app" href="https://selfhostalt.com/alternatives/${esc(item.slug)}-open-source-alternatives?utm_source=chrome_ext&utm_medium=search" target="_blank" rel="noopener">
      <strong>${esc(item.name)}</strong>
      <span class="app-meta">${item.count} alts →</span>
    </a>
  `).join('');
  return `
    <div class="card">
      <div class="title">Find Open-Source SaaS Alternatives</div>
      <div class="pitch">Visit any commercial SaaS site (DocuSign, Notion, Jira, Sentry...) for instant matches, or search below:</div>
      <input id="ext-search" class="search" type="search" placeholder="Search SaaS (e.g. DocuSign, Jira, Buffer)..." value="${esc(query)}" />
      <div class="apps" id="ext-results">${rows || '<div class="pitch">No match found. Try another SaaS name.</div>'}</div>
    </div>
  `;
}

async function init() {
  const root = document.getElementById('content');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const hit = matchHost(tab?.url || '');
  if (hit) {
    root.innerHTML = renderHit(hit);
    return;
  }
  root.innerHTML = renderDirectory('');
  const bindSearch = () => {
    const inp = document.getElementById('ext-search');
    if (!inp) return;
    inp.focus();
    inp.addEventListener('input', () => {
      const val = inp.value;
      const list = Object.values(CATALOG)
        .filter((item) => !val.trim() || item.name.toLowerCase().includes(val.trim().toLowerCase()) || item.slug.includes(val.trim().toLowerCase()))
        .slice(0, 6);
      document.getElementById('ext-results').innerHTML = list.map((item) => `
        <a class="app" href="https://selfhostalt.com/alternatives/${esc(item.slug)}-open-source-alternatives?utm_source=chrome_ext&utm_medium=search" target="_blank" rel="noopener">
          <strong>${esc(item.name)}</strong>
          <span class="app-meta">${item.count} alts →</span>
        </a>
      `).join('') || '<div class="pitch">No match found.</div>';
    });
  };
  bindSearch();
}

init();
