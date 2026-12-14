import appsRaw from '../data/apps.json';
import categoriesRaw from '../data/categories.json';
import alternativesRaw from '../data/alternatives.json';

export interface AppItem {
  name: string;
  slug: string;
  homepage: string;
  sourceUrl: string;
  demoUrl: string;
  description: string;
  category: string;
  categorySlug: string;
  license: string;
  stack: string;
  hasDocker: boolean;
  nonFreeDeps: boolean;
  replaces: string[];
  stars?: number;
  forks?: number;
  lastPush?: string;
  archived?: boolean;
  language?: string;
  topics?: string[];
}

export function formatStars(n?: number): string {
  if (!n || n <= 0) return '';
  if (n >= 100000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

export function getActivityStatus(lastPush?: string, archived?: boolean): { label: string; tone: 'emerald' | 'amber' | 'rose' } {
  if (archived) return { label: 'Archived', tone: 'rose' };
  if (!lastPush) return { label: 'Community', tone: 'amber' };
  const diffDays = (Date.now() - new Date(lastPush).getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays <= 180) return { label: 'Active', tone: 'emerald' };
  if (diffDays <= 540) return { label: 'Maintained', tone: 'amber' };
  return { label: 'Low Activity', tone: 'rose' };
}

export interface HostingProfile {
  minRam: string;
  minCpu: string;
  estVpsCost: string;
  deployMethod: string;
  difficulty: 'Beginner-Friendly' | 'Intermediate' | 'Advanced';
}

export function getHostingProfile(app: AppItem): HostingProfile {
  const s = `${app.stack} ${app.language || ''} ${app.category} ${app.name}`.toLowerCase();
  const isHeavy = /(ai|llm|ollama|video|media|photo|immich|nextcloud|gitlab|java|jvm|elasticsearch|kafka|mail|email|erp|matrix|kubernetes)/.test(s);
  const isLight = /(^|\/|\s)(go|golang|rust|c\+\+|c|zig|static|html|sqlite)(\/|\s|$)/.test(s);

  const minRam = isHeavy ? '4 GB+ RAM' : isLight ? '512 MB – 1 GB RAM' : '1 – 2 GB RAM';
  const minCpu = isHeavy ? '2 – 4 vCPU' : isLight ? '1 vCPU' : '1 – 2 vCPU';
  const estVpsCost = isHeavy ? '$6 – $12/mo VPS' : '$4 – $6/mo VPS';
  const deployMethod = app.hasDocker ? 'Docker / Docker Compose (Recommended)' : 'Native Linux Binary / Systemd Service';
  const difficulty: HostingProfile['difficulty'] = isHeavy
    ? 'Intermediate'
    : app.hasDocker && isLight
      ? 'Beginner-Friendly'
      : app.hasDocker
        ? 'Beginner-Friendly'
        : 'Intermediate';

  return { minRam, minCpu, estVpsCost, deployMethod, difficulty };
}

export function getLicenseSummary(license: string): { short: string; commercialOk: string } {
  const l = (license || '').toUpperCase();
  if (l.includes('MIT') || l.includes('BSD') || l.includes('ISC') || l.includes('UNLICENSE') || l.includes('CC0')) {
    return {
      short: 'Permissive open-source license with minimal restrictions.',
      commercialOk: 'Yes — free for personal, internal company, and commercial use with attribution.',
    };
  }
  if (l.includes('APACHE')) {
    return {
      short: 'Permissive enterprise-friendly license with explicit patent grant.',
      commercialOk: 'Yes — widely approved for commercial and enterprise self-hosting.',
    };
  }
  if (l.includes('AGPL')) {
    return {
      short: 'Strong network copyleft license requiring source disclosure if you modify and offer it as a hosted service.',
      commercialOk: 'Yes for internal team self-hosting; modified SaaS redistribution requires sharing changes.',
    };
  }
  if (l.includes('GPL') || l.includes('LGPL') || l.includes('MPL')) {
    return {
      short: 'Copyleft open-source license keeping derivative works open.',
      commercialOk: 'Yes — free to self-host commercially for your team without per-seat fees.',
    };
  }
  return {
    short: `Distributed under the ${license || 'open-source'} license.`,
    commercialOk: 'Review the upstream repository LICENSE file before commercial redistribution.',
  };
}

export function getAppFaqs(app: AppItem): { q: string; a: string }[] {
  const host = getHostingProfile(app);
  const lic = getLicenseSummary(app.license);
  const starNote = app.stars ? ` It has ${app.stars.toLocaleString()} GitHub stars${app.lastPush ? ` and was last updated on ${app.lastPush}` : ''}.` : '';
  return [
    {
      q: `Is ${app.name} free to self-host for commercial use?`,
      a: `${app.name} is released under the ${app.license} license. ${lic.commercialOk}${starNote}`,
    },
    {
      q: `What VPS specifications do I need to self-host ${app.name}?`,
      a: `Based on its ${app.stack} runtime and ${app.category} workload, we recommend at least ${host.minRam} and ${host.minCpu} (typically ${host.estVpsCost}).`,
    },
    {
      q: `Does ${app.name} support Docker deployment?`,
      a: app.hasDocker
        ? `Yes — ${app.name} supports ${host.deployMethod}, making it ${host.difficulty.toLowerCase()} to spin up on any Linux VPS.`
        : `${app.name} is primarily deployed as a ${host.deployMethod}. Check the official repository for installation scripts or community Docker images.`,
    },
  ];
}

export function getTopPicks(list: AppItem[]) {
  const mostPopular = list[0] || null;
  const bestDocker =
    list.find((a) => a.hasDocker && a.slug !== mostPopular?.slug) ||
    list.find((a) => a.hasDocker) ||
    mostPopular;
  const activePool = list.filter((a) => a.lastPush && !a.archived);
  const sortedByPush = [...activePool].sort((a, b) => (b.lastPush || '').localeCompare(a.lastPush || ''));
  const mostActive =
    sortedByPush.find((a) => a.slug !== mostPopular?.slug && a.slug !== bestDocker?.slug) ||
    sortedByPush[0] ||
    mostPopular;
  return { mostPopular, bestDocker, mostActive };
}

const GH_OWNER_RE = /https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\//i;

export function getAppLogoUrl(app: AppItem): string {
  for (const field of [app.sourceUrl, app.homepage]) {
    const m = (field || '').match(GH_OWNER_RE);
    if (m && m[1] && !['topics', 'orgs', 'sponsors', 'marketplace'].includes(m[1].toLowerCase())) {
      return `https://avatars.githubusercontent.com/${m[1]}?s=64`;
    }
  }
  try {
    const host = new URL(app.homepage).hostname;
    if (host) return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`;
  } catch {
    // ignore
  }
  return '';
}

export interface ComparePair {
  slug: string;
  a: AppItem;
  b: AppItem;
  sharedSaaS: string[];
}

export function getComparePairs(limit = 120): ComparePair[] {
  const seen = new Set<string>();
  const pairs: ComparePair[] = [];

  for (const alt of alternatives) {
    const list = alt.appSlugs
      .map((s) => appBySlug.get(s))
      .filter((x): x is AppItem => Boolean(x))
      .slice(0, 3);

    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [first, second] = [list[i], list[j]].sort((x, y) => (y.stars || 0) - (x.stars || 0));
        const key = [first.slug, second.slug].sort().join('::');
        if (seen.has(key)) {
          const existing = pairs.find((p) => [p.a.slug, p.b.slug].sort().join('::') === key);
          if (existing && !existing.sharedSaaS.includes(alt.name)) existing.sharedSaaS.push(alt.name);
          continue;
        }
        seen.add(key);
        pairs.push({
          slug: `${first.slug}-vs-${second.slug}`,
          a: first,
          b: second,
          sharedSaaS: [alt.name],
        });
      }
    }
  }

  return pairs
    .sort((x, y) => ((y.a.stars || 0) + (y.b.stars || 0)) - ((x.a.stars || 0) + (x.b.stars || 0)))
    .slice(0, limit);
}

export interface CategoryItem {
  name: string;
  slug: string;
  count: number;
  description: string;
}

export interface AlternativeItem {
  name: string;
  slug: string;
  count: number;
  appSlugs: string[];
  estYearlySavingsUsd: number;
  pitch: string;
}

export const apps = appsRaw as AppItem[];
export const categories = categoriesRaw as CategoryItem[];
export const alternatives = alternativesRaw as AlternativeItem[];

export const appBySlug = new Map<string, AppItem>(apps.map((a) => [a.slug, a]));

export function getAppsByCategory(categorySlug: string): AppItem[] {
  return apps.filter((a) => a.categorySlug === categorySlug);
}

export function getRelatedApps(app: AppItem, limit = 6): AppItem[] {
  return apps
    .filter((a) => a.categorySlug === app.categorySlug && a.slug !== app.slug)
    .slice(0, limit);
}

export function getRelatedAlternatives(alt: AlternativeItem, limit = 8): AlternativeItem[] {
  const myApps = new Set(alt.appSlugs);
  const myCats = new Set(
    alt.appSlugs
      .map((s) => appBySlug.get(s)?.categorySlug)
      .filter((c): c is string => Boolean(c))
  );

  return alternatives
    .filter((other) => other.slug !== alt.slug)
    .map((other) => {
      let score = 0;
      for (const s of other.appSlugs) {
        if (myApps.has(s)) score += 3;
        const cat = appBySlug.get(s)?.categorySlug;
        if (cat && myCats.has(cat)) score += 1;
      }
      return { other, score };
    })
    .sort((a, b) => b.score - a.score || b.other.estYearlySavingsUsd - a.other.estYearlySavingsUsd)
    .slice(0, limit)
    .map((x) => x.other);
}
