import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const extDir = path.join(root, 'extension');
const iconsDir = path.join(extDir, 'icons');
const outZipDir = path.join(root, 'dist-extension');
fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(outZipDir, { recursive: true });

const alts = JSON.parse(fs.readFileSync(path.join(root, 'src/data/alternatives.json'), 'utf8'));
const apps = JSON.parse(fs.readFileSync(path.join(root, 'src/data/apps.json'), 'utf8'));
const appMap = new Map(apps.map((a) => [a.slug, a]));

// Verified commercial SaaS hostname -> SelfHostAlt alternative slug
const DOMAIN_TO_SLUG = {
  'analytics.google.com': 'google-analytics',
  'notion.so': 'notion',
  'notion.site': 'notion',
  'slack.com': 'slack',
  'zapier.com': 'zapier',
  'dropbox.com': 'dropbox',
  'drive.google.com': 'google-drive',
  'atlassian.com': 'jira',
  'jira.com': 'jira',
  'trello.com': 'trello',
  'airtable.com': 'airtable',
  'mailchimp.com': 'mailchimp',
  'calendly.com': 'calendly',
  'salesforce.com': 'salesforce',
  'hubspot.com': 'hubspot',
  'zendesk.com': 'zendesk',
  'intercom.com': 'intercom',
  'buffer.com': 'buffer',
  'hootsuite.com': 'hootsuite',
  'mixpanel.com': 'mixpanel',
  'amplitude.com': 'amplitude',
  '1password.com': '1password',
  'lastpass.com': 'lastpass',
  'zoom.us': 'zoom',
  'zoom.com': 'zoom',
  'github.com': 'github',
  'typeform.com': 'typeform',
  'docs.google.com': 'google-forms',
  'shopify.com': 'shopify',
  'photos.google.com': 'google-photos',
  'spotify.com': 'spotify',
  'netflix.com': 'netflix',
  'getpocket.com': 'pocket',
  'evernote.com': 'evernote',
  'docusign.com': 'docusign',
  'docusign.net': 'docusign',
  'figma.com': 'figma',
  'bitly.com': 'bitly',
  'sentry.io': 'sentry',
  'quickbooks.intuit.com': 'quickbooks',
  'freshbooks.com': 'freshbooks',
  'chatgpt.com': 'chatgpt',
  'openai.com': 'chatgpt',
  'linear.app': 'linear',
  'asana.com': 'asana',
  'monday.com': 'monday-com',
  'clickup.com': 'clickup',
  'basecamp.com': 'basecamp',
  'substack.com': 'substack',
  'medium.com': 'medium',
  'wordpress.com': 'wordpress-com',
  'contentful.com': 'contentful',
  'sanity.io': 'sanity',
  'firebase.google.com': 'firebase',
  'retool.com': 'retool',
  'tableau.com': 'tableau',
  'powerbi.microsoft.com': 'power-bi',
  'looker.com': 'looker',
  'pagerduty.com': 'pagerduty',
  'pingdom.com': 'pingdom',
  'launchdarkly.com': 'launchdarkly',
  'postman.com': 'postman',
  'wetransfer.com': 'wetransfer',
  'pastebin.com': 'pastebin',
  'feedly.com': 'feedly',
  'goodreads.com': 'goodreads',
  'audible.com': 'audible',
  'ynab.com': 'mint-ynab',
  'splitwise.com': 'splitwise',
  'todoist.com': 'todoist',
  'toggl.com': 'toggl',
  'clockify.me': 'clockify',
  'linktr.ee': 'linktree',
  'disqus.com': 'disqus',
  'discord.com': 'discord',
  'circle.so': 'reddit-circle',
  'x.com': 'twitter-x',
  'twitter.com': 'twitter-x',
  'youtube.com': 'youtube',
  'twitch.tv': 'twitch',
  'imgur.com': 'imgur',
  'web.archive.org': 'wayback-machine',
  'sendgrid.com': 'sendgrid',
  'doodle.com': 'doodle',
  'miro.com': 'miro',
  'overleaf.com': 'overleaf',
  'docuware.com': 'paperless-docuware',
  'plex.tv': 'plex',
  'sonos.com': 'sonos-roon',
  'strava.com': 'strava',
  'ngrok.com': 'cloudflare-tunnel-ngrok',
  'kajabi.com': 'kajabi-teachable',
  'teachable.com': 'kajabi-teachable',
  'eventbrite.com': 'eventbrite',
};

const catalogBySlug = {};
for (const a of alts) {
  const topApps = (a.appSlugs || [])
    .slice(0, 3)
    .map((s) => appMap.get(s))
    .filter(Boolean)
    .map((app) => ({
      slug: app.slug,
      name: app.name,
      stars: Number(app.stars || 0),
      license: app.license || 'Open Source',
    }));
  catalogBySlug[a.slug] = {
    slug: a.slug,
    name: a.name,
    count: Number(a.count || topApps.length),
    savings: Number(a.estYearlySavingsUsd || 0),
    pitch: a.pitch || '',
    topApps,
  };
}

// 1. manifest.json (MV3, minimal permissions: tabs only — zero <all_urls>)
const manifest = {
  manifest_version: 3,
  name: 'SelfHostAlt — Open-Source SaaS Alternative Finder',
  short_name: 'SelfHostAlt',
  version: '1.0.0',
  description:
    'Spot open-source, self-hosted alternatives with Docker Compose guides whenever you visit commercial SaaS websites. 100% local & zero tracking.',
  permissions: ['tabs'],
  action: {
    default_title: 'SelfHostAlt — Open-Source Alternatives',
    default_popup: 'popup.html',
    default_icon: {
      '16': 'icons/icon16.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
  },
  icons: {
    '16': 'icons/icon16.png',
    '48': 'icons/icon48.png',
    '128': 'icons/icon128.png',
  },
  background: {
    service_worker: 'background.js',
    type: 'module',
  },
};
fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// 2. catalog.js
const catalogJs = `// Auto-generated from SelfHostAlt catalog (${Object.keys(DOMAIN_TO_SLUG).length} SaaS domains -> ${Object.keys(catalogBySlug).length} open-source hubs)
export const DOMAIN_TO_SLUG = ${JSON.stringify(DOMAIN_TO_SLUG, null, 2)};

export const CATALOG = ${JSON.stringify(catalogBySlug, null, 2)};

export function matchHost(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    const host = u.hostname.toLowerCase().replace(/^www\\./, '');
    if (DOMAIN_TO_SLUG[host]) return CATALOG[DOMAIN_TO_SLUG[host]] || null;
    const parts = host.split('.');
    for (let i = 1; i < parts.length - 1; i++) {
      const parent = parts.slice(i).join('.');
      if (DOMAIN_TO_SLUG[parent]) return CATALOG[DOMAIN_TO_SLUG[parent]] || null;
    }
    return null;
  } catch {
    return null;
  }
}
`;
fs.writeFileSync(path.join(extDir, 'catalog.js'), catalogJs);

// 3. background.js
const backgroundJs = `import { matchHost } from './catalog.js';

function updateBadge(tabId, url) {
  const hit = matchHost(url);
  if (hit) {
    chrome.action.setBadgeText({ tabId, text: String(hit.count) });
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#059669' });
    chrome.action.setTitle({
      tabId,
      title: \`SelfHostAlt: \${hit.count} open-source alternatives to \${hit.name}\`,
    });
  } else {
    chrome.action.setBadgeText({ tabId, text: '' });
    chrome.action.setTitle({ tabId, title: 'SelfHostAlt — Open-Source Alternatives' });
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    updateBadge(tabId, changeInfo.url || tab.url || '');
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    updateBadge(tabId, tab.url || '');
  } catch {}
});
`;
fs.writeFileSync(path.join(extDir, 'background.js'), backgroundJs);

// 4. popup.html
const popupHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>SelfHostAlt</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        width: 340px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #0f172a;
        color: #f8fafc;
        padding: 14px;
      }
      .top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
      .brand { font-weight: 800; font-size: 14px; letter-spacing: -0.02em; color: #f8fafc; text-decoration: none; }
      .brand span { color: #10b981; }
      .pill { font-size: 10px; font-weight: 700; color: #34d399; background: rgba(16,185,129,0.14); border: 1px solid rgba(16,185,129,0.35); border-radius: 999px; padding: 2px 8px; }
      .card { background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 12px; }
      .title { font-size: 15px; font-weight: 800; line-height: 1.3; }
      .pitch { font-size: 12px; color: #94a3b8; margin-top: 4px; line-height: 1.45; }
      .savings { display: inline-block; margin-top: 8px; font-size: 11px; font-weight: 700; color: #a7f3d0; background: rgba(16,185,129,0.18); padding: 3px 8px; border-radius: 6px; }
      .apps { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
      .app { display: flex; align-items: center; justify-content: space-between; background: #0f172a; border: 1px solid #334155; border-radius: 8px; padding: 8px 10px; text-decoration: none; color: #f8fafc; font-size: 12px; transition: border-color .15s; }
      .app:hover { border-color: #10b981; }
      .app-meta { font-size: 10px; color: #94a3b8; font-family: ui-monospace, SFMono-Regular, monospace; }
      .cta { display: block; margin-top: 12px; text-align: center; background: #10b981; color: #052e16; font-weight: 800; font-size: 12px; padding: 9px 12px; border-radius: 9px; text-decoration: none; }
      .cta:hover { background: #34d399; }
      .search { width: 100%; background: #0f172a; border: 1px solid #334155; color: #f8fafc; border-radius: 8px; padding: 8px 10px; font-size: 12px; outline: none; margin-top: 8px; }
      .search:focus { border-color: #10b981; }
      .foot { margin-top: 10px; font-size: 10px; color: #64748b; display: flex; justify-content: space-between; }
      .foot a { color: #94a3b8; text-decoration: none; }
      .foot a:hover { color: #f8fafc; }
    </style>
  </head>
  <body>
    <div class="top">
      <a class="brand" href="https://selfhostalt.com/?utm_source=chrome_ext&utm_medium=popup" target="_blank" rel="noopener">SelfHost<span>Alt</span></a>
      <span class="pill">100% Local · 0 Tracking</span>
    </div>
    <div id="content"></div>
    <div class="foot">
      <span>93 SaaS · Docker Ready</span>
      <a href="https://selfhostalt.com/alternatives?utm_source=chrome_ext&utm_medium=footer" target="_blank" rel="noopener">Browse All ↗</a>
    </div>
    <script type="module" src="popup.js"></script>
  </body>
</html>
`;
fs.writeFileSync(path.join(extDir, 'popup.html'), popupHtml);

// 5. popup.js
const popupJs = `import { CATALOG, matchHost } from './catalog.js';

const fmtStars = (n) => (n >= 1000 ? \`\${(n / 1000).toFixed(1)}k ★\` : \`\${n} ★\`);
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderHit(hit) {
  const url = \`https://selfhostalt.com/alternatives/\${hit.slug}-open-source-alternatives?utm_source=chrome_ext&utm_medium=badge\`;
  const appLinks = (hit.topApps || []).map((a) => \`
    <a class="app" href="https://selfhostalt.com/app/\${esc(a.slug)}?utm_source=chrome_ext&utm_medium=popup_app" target="_blank" rel="noopener">
      <strong>\${esc(a.name)}</strong>
      <span class="app-meta">\${fmtStars(a.stars)} · \${esc(a.license)}</span>
    </a>
  \`).join('');
  return \`
    <div class="card">
      <div class="title">\${hit.count} Open-Source Alternatives to \${esc(hit.name)}</div>
      <div class="pitch">\${esc(hit.pitch)}</div>
      \${hit.savings > 0 ? \`<div class="savings">Est. Savings: ~$\${hit.savings.toLocaleString()}/yr self-hosted</div>\` : ''}
      <div class="apps">\${appLinks}</div>
      <a class="cta" href="\${url}" target="_blank" rel="noopener">Compare All \${hit.count} + Docker Compose →</a>
    </div>
  \`;
}

function renderDirectory(query = '') {
  const q = query.trim().toLowerCase();
  const list = Object.values(CATALOG)
    .filter((item) => !q || item.name.toLowerCase().includes(q) || item.slug.includes(q))
    .slice(0, 6);
  const rows = list.map((item) => \`
    <a class="app" href="https://selfhostalt.com/alternatives/\${esc(item.slug)}-open-source-alternatives?utm_source=chrome_ext&utm_medium=search" target="_blank" rel="noopener">
      <strong>\${esc(item.name)}</strong>
      <span class="app-meta">\${item.count} alts →</span>
    </a>
  \`).join('');
  return \`
    <div class="card">
      <div class="title">Find Open-Source SaaS Alternatives</div>
      <div class="pitch">Visit any commercial SaaS site (DocuSign, Notion, Jira, Sentry...) for instant matches, or search below:</div>
      <input id="ext-search" class="search" type="search" placeholder="Search SaaS (e.g. DocuSign, Jira, Buffer)..." value="\${esc(query)}" />
      <div class="apps" id="ext-results">\${rows || '<div class="pitch">No match found. Try another SaaS name.</div>'}</div>
    </div>
  \`;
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
      document.getElementById('ext-results').innerHTML = list.map((item) => \`
        <a class="app" href="https://selfhostalt.com/alternatives/\${esc(item.slug)}-open-source-alternatives?utm_source=chrome_ext&utm_medium=search" target="_blank" rel="noopener">
          <strong>\${esc(item.name)}</strong>
          <span class="app-meta">\${item.count} alts →</span>
        </a>
      \`).join('') || '<div class="pitch">No match found.</div>';
    });
  };
  bindSearch();
}

init();
`;
fs.writeFileSync(path.join(extDir, 'popup.js'), popupJs);

// 6. Generate crisp minimal PNG icons (pure Node zlib — emerald rounded badge on dark slate)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function makeIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const r = size * 0.22;
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs(x - (size - 1) / 2) - (size / 2 - r));
      const dy = Math.max(0, Math.abs(y - (size - 1) / 2) - (size / 2 - r));
      const inside = dx * dx + dy * dy <= r * r;
      const nx = x / size;
      const ny = y / size;
      // Terminal prompt ">_" style geometric mark in emerald
      const isArrow =
        Math.abs(ny - 0.5 - (nx - 0.24) * 0.85) < 0.08 && nx >= 0.22 && nx <= 0.48 && ny >= 0.26 && ny <= 0.52 ||
        Math.abs(ny - 0.5 + (nx - 0.24) * 0.85) < 0.08 && nx >= 0.22 && nx <= 0.48 && ny >= 0.48 && ny <= 0.74;
      const isBar = nx >= 0.54 && nx <= 0.78 && ny >= 0.62 && ny <= 0.72;
      const off = rowStart + 1 + x * 4;
      if (!inside) {
        raw[off] = 0; raw[off + 1] = 0; raw[off + 2] = 0; raw[off + 3] = 0;
      } else if (isArrow || isBar) {
        raw[off] = 16; raw[off + 1] = 185; raw[off + 2] = 129; raw[off + 3] = 255; // #10b981
      } else {
        raw[off] = 15; raw[off + 1] = 23; raw[off + 2] = 42; raw[off + 3] = 255; // #0f172a
      }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const sz of [16, 48, 128]) {
  fs.writeFileSync(path.join(iconsDir, `icon${sz}.png`), makeIconPng(sz));
}

// 7. README.md
const readme = `# SelfHostAlt Chrome / Edge Extension (MV3)

Automatically highlights self-hosted, open-source alternatives with Docker Compose guides whenever you visit any of **${Object.keys(DOMAIN_TO_SLUG).length} commercial SaaS websites** (DocuSign, Notion, Jira, Sentry, Buffer, LaunchDarkly, 1Password, Miro, Eventbrite, and more).

## Privacy-First Design
- **Minimal Permissions**: Uses only \`tabs\` to read the active tab hostname locally. Zero \`<all_urls>\` host permissions, zero content scripts injected into web pages, zero remote tracking or analytics.
- **100% Offline Matching**: All ${Object.keys(catalogBySlug).length} SaaS catalogs are bundled directly inside \`catalog.js\`.

## Test Locally in Chrome / Edge / Brave
1. Open \`chrome://extensions\`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select this \`extension/\` folder
4. Visit \`https://docusign.com\` or \`https://notion.so\` — an emerald badge appears with the exact count of open-source alternatives.

## Chrome Web Store / Edge Add-ons Upload
Run \`node scripts/build-extension.mjs\` to regenerate the catalog and package \`dist-extension/selfhostalt-chrome-extension-v1.0.0.zip\`.
`;
fs.writeFileSync(path.join(extDir, 'README.md'), readme);

// 8. Package zip
const zipPath = path.join(outZipDir, 'selfhostalt-chrome-extension-v1.0.0.zip');
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
execSync(`cd "${extDir}" && zip -r "${zipPath}" manifest.json background.js catalog.js popup.html popup.js icons/`, { stdio: 'inherit' });
console.log(`Built SelfHostAlt Chrome MV3 extension (${Object.keys(DOMAIN_TO_SLUG).length} domains -> ${Object.keys(catalogBySlug).length} hubs) -> ${zipPath}`);
