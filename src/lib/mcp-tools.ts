import type { McpToolDef } from '../../functions/api/_mcp';
import alternativesData from '../data/alternatives.json';
import appsData from '../data/apps.json';

interface AltEntry {
  name: string;
  slug: string;
  count?: number;
  appSlugs?: string[];
  estYearlySavingsUsd?: number;
  pitch?: string;
}

interface AppEntry {
  name: string;
  slug: string;
  homepage?: string;
  sourceUrl?: string;
  description?: string;
  category?: string;
  categorySlug?: string;
  license?: string;
  stars?: number;
  language?: string;
  hasDocker?: boolean;
}

const ALTS = (alternativesData as AltEntry[]) || [];
const APPS = (appsData as AppEntry[]) || [];
const APP_BY_SLUG = new Map<string, AppEntry>(APPS.map((a) => [a.slug, a]));

export const SITE_MCP_QUERIES: string[] = [
  'Find open-source self-hosted alternatives to Notion, Slack, or Google Analytics',
  'Search self-hosted open-source apps by keyword, category, or license (Docker ready)',
  'Compare SaaS annual cost savings when switching to self-hosted open-source software',
];

export const SITE_MCP_TOOLS: McpToolDef[] = [
  {
    name: 'search_opensource_alternatives',
    title: 'Find Self-Hosted Open-Source Alternatives to Commercial SaaS',
    description:
      'Look up curated self-hosted open-source alternatives for 93+ commercial SaaS products (e.g. Notion, Google Analytics, Slack, 1Password, Jira, Dropbox, Zapier, Shopify, Datadog) with estimated yearly savings, GitHub repositories, licenses, and canonical SelfHostAlt.com comparison pages. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        saas: {
          type: 'string',
          description: 'Commercial SaaS name or slug (e.g. "Notion", "Google Analytics", "Slack", "1Password"). Leave empty to list top SaaS categories.',
        },
        limit: {
          type: 'number',
          description: 'Maximum alternatives per SaaS to return (1-12, default 6).',
        },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: (args) => {
      const q = String(args?.saas || '').trim().toLowerCase();
      const limit = Math.max(1, Math.min(12, Number(args?.limit || 6)));
      if (!q) {
        return {
          totalSaasGuides: ALTS.length,
          totalIndexedApps: APPS.length,
          popularGuides: ALTS.slice(0, 20).map((a) => ({
            saas: a.name,
            alternativesCount: a.count || a.appSlugs?.length || 0,
            estYearlySavingsUsd: a.estYearlySavingsUsd || null,
            url: `https://selfhostalt.com/alternatives/${a.slug}-open-source-alternatives`,
          })),
        };
      }
      const matches = ALTS.map((a) => {
        const hay = `${a.name} ${a.slug} ${a.pitch || ''}`.toLowerCase();
        let score = 0;
        if (a.slug === q || a.name.toLowerCase() === q) score += 100;
        else if (a.name.toLowerCase().includes(q) || a.slug.includes(q)) score += 60;
        else if (hay.includes(q)) score += 25;
        return { a, score };
      })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);

      return {
        query: q,
        matchCount: matches.length,
        guides: matches.map(({ a }) => ({
          saas: a.name,
          estYearlySavingsUsd: a.estYearlySavingsUsd || null,
          pitch: a.pitch || '',
          guideUrl: `https://selfhostalt.com/alternatives/${a.slug}-open-source-alternatives`,
          alternatives: (a.appSlugs || [])
            .slice(0, limit)
            .map((slug) => {
              const app = APP_BY_SLUG.get(slug);
              return app
                ? {
                    name: app.name,
                    slug: app.slug,
                    license: app.license || '',
                    stars: app.stars || null,
                    description: (app.description || '').slice(0, 180),
                    sourceUrl: app.sourceUrl || '',
                    detailUrl: `https://selfhostalt.com/app/${app.slug}`,
                  }
                : { slug, detailUrl: `https://selfhostalt.com/app/${slug}` };
            }),
        })),
      };
    },
  },
  {
    name: 'search_selfhosted_apps',
    title: 'Search 1,268+ Self-Hosted Open-Source Apps',
    description:
      'Search the SelfHostAlt directory of 1,268+ self-hosted open-source apps by name, category, or capability (e.g. "photo backup", "immich", "analytics", "password manager", "n8n"). Returns license, GitHub URL, category, and SelfHostAlt.com detail page. Read-only.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'App name, slug, keyword, or category (e.g. "immich", "analytics", "crm", "docker").',
        },
        limit: {
          type: 'number',
          description: 'Maximum results (1-15, default 8).',
        },
      },
      required: ['query'],
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    handler: (args) => {
      const q = String(args?.query || '').trim().toLowerCase();
      const limit = Math.max(1, Math.min(15, Number(args?.limit || 8)));
      const toks = q.split(/\s+/).filter(Boolean);
      const scored = APPS.map((app) => {
        const nameL = (app.name || '').toLowerCase();
        const slugL = (app.slug || '').toLowerCase();
        const hay = `${nameL} ${slugL} ${app.category || ''} ${app.description || ''} ${app.license || ''}`.toLowerCase();
        let score = 0;
        if (slugL === q || nameL === q) score += 120;
        else if (nameL.includes(q) || slugL.includes(q)) score += 70;
        else if (hay.includes(q)) score += 35;
        else if (toks.length > 1) {
          const hits = toks.filter((t) => hay.includes(t)).length;
          if (hits === toks.length) score += 30;
          else if (hits > 0) score += hits * 10;
        }
        return { app, score };
      })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || (b.app.stars || 0) - (a.app.stars || 0))
        .slice(0, limit);

      return {
        query: q,
        totalMatches: scored.length,
        apps: scored.map(({ app }) => ({
          name: app.name,
          slug: app.slug,
          category: app.category || '',
          license: app.license || '',
          stars: app.stars || null,
          description: (app.description || '').slice(0, 200),
          homepage: app.homepage || '',
          sourceUrl: app.sourceUrl || '',
          detailUrl: `https://selfhostalt.com/app/${app.slug}`,
        })),
      };
    },
  },
];
