import type { Env } from './_auth';
import { listPublishedGuides } from './_guideRender';

export interface McpToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

export interface McpToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  annotations?: McpToolAnnotations;
  handler: (args: Record<string, unknown>, env: Env) => Promise<unknown> | unknown;
}

export interface McpSiteMeta {
  slug?: string;
  name: string;
  domain?: string;
  url: string;
  tagline: string;
  description: string;
  primaryCtaHref?: string;
  blogBasePath?: string;
}

function normalizeSite(site: McpSiteMeta) {
  let domain = (site.domain || '').trim();
  if (!domain && site.url) {
    try { domain = new URL(site.url).hostname.replace(/^www\./i, ''); } catch {}
  }
  const slug = (site.slug || domain.split('.')[0] || site.name || 'site')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  const url = (site.url || (domain ? `https://${domain}` : '')).replace(/\/+$/, '');
  return { ...site, domain, slug, url };
}

const PROTOCOL_VERSION = '2025-03-26';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
};

function jsonRes(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function buildDefaultTools(rawSite: McpSiteMeta): McpToolDef[] {
  const site = normalizeSite(rawSite);
  const toolUrl = new URL(site.primaryCtaHref || '/', site.url).toString();
  const blogBase = (site.blogBasePath || '/guides').replace(/\/+$/, '');
  return [
    {
      name: 'get_site_overview',
      title: `${site.name} Overview & Reference Guides`,
      description: `Return structured overview, primary interactive browser tool URL, and published reference guides for ${site.name} (${site.domain}). Read-only.`,
      inputSchema: {
        type: 'object',
        properties: {
          includeGuides: {
            type: 'boolean',
            description: 'Include latest published guides from the site (default true).',
          },
        },
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      handler: async (args, env) => {
        const includeGuides = args?.includeGuides !== false;
        let guides: Array<{ title: string; url: string; summary: string }> = [];
        if (includeGuides && env?.DB) {
          try {
            const rows = await listPublishedGuides(env.DB);
            guides = rows.slice(0, 12).map((g) => ({
              title: g.title,
              url: `${site.url}${blogBase}/${g.slug}/`,
              summary: (g.description || '').slice(0, 200),
            }));
          } catch {}
        }
        return {
          name: site.name,
          domain: site.domain,
          url: site.url,
          tagline: site.tagline,
          description: site.description,
          primaryToolUrl: toolUrl,
          llmsTxtUrl: `${site.url}/llms.txt`,
          guides,
        };
      },
    },
  ];
}

function resolveTools(site: McpSiteMeta, extraTools: McpToolDef[] = []): McpToolDef[] {
  const seen = new Set<string>();
  const out: McpToolDef[] = [];
  for (const t of [...extraTools, ...buildDefaultTools(site)]) {
    if (!t?.name || seen.has(t.name)) continue;
    seen.add(t.name);
    out.push({
      ...t,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
        ...(t.annotations || {}),
      },
    });
  }
  return out;
}

export function handleAiCatalog(
  rawSite: McpSiteMeta,
  representativeQueries: string[] = []
): Response {
  const site = normalizeSite(rawSite);
  const queries = representativeQueries.filter(Boolean).slice(0, 5);
  const fallbackQueries = [
    `What free tools and reference data does ${site.name} provide?`,
    `Look up structured reference data on ${site.domain}`,
  ];
  return jsonRes(
    {
      specVersion: '1.0',
      entries: [
        {
          identifier: `urn:air:${site.domain}:${site.slug}-mcp`,
          displayName: `${site.name} Read-Only MCP Server`,
          type: 'application/mcp-server-card+json',
          url: `${site.url}/mcp/server-card`,
          representativeQueries: queries.length >= 2 ? queries : fallbackQueries,
        },
      ],
    },
    200,
    { 'Cache-Control': 'public, max-age=3600' }
  );
}

export function handleMcpServerCard(
  rawSite: McpSiteMeta,
  extraTools: McpToolDef[] = []
): Response {
  const site = normalizeSite(rawSite);
  const tools = resolveTools(site, extraTools);
  return jsonRes(
    {
      schemaVersion: '1.0',
      name: `${site.slug}-mcp`,
      displayName: `${site.name} MCP Server`,
      version: '1.0.0',
      description: site.description,
      homepage: site.url,
      protocolVersion: PROTOCOL_VERSION,
      transport: 'streamable-http',
      endpoint: `${site.url}/mcp`,
      authentication: { type: 'none', readOnly: true },
      tools: tools.map((t) => ({
        name: t.name,
        title: t.title,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
      })),
    },
    200,
    {
      'Content-Type': 'application/mcp-server-card+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    }
  );
}

export async function handleMcpRequest(
  request: Request,
  env: Env,
  rawSite: McpSiteMeta,
  extraTools: McpToolDef[] = []
): Promise<Response> {
  const site = normalizeSite(rawSite);
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  const tools = resolveTools(site, extraTools);

  if (method === 'GET' || method === 'HEAD') {
    const res = jsonRes(
      {
        ok: true,
        protocol: 'mcp-streamable-http',
        protocolVersion: PROTOCOL_VERSION,
        server: { name: `${site.slug}-mcp`, displayName: site.name, version: '1.0.0' },
        endpoint: `${site.url}/mcp`,
        serverCard: `${site.url}/mcp/server-card`,
        catalog: `${site.url}/.well-known/ai-catalog.json`,
        readOnly: true,
        tools: tools.map((t) => t.name),
      },
      200,
      { 'Cache-Control': 'public, max-age=600' }
    );
    return method === 'HEAD' ? new Response(null, { status: res.status, headers: res.headers }) : res;
  }

  if (method !== 'POST') {
    return jsonRes({ ok: false, error: 'Method not allowed. Use POST for MCP JSON-RPC.' }, 405, {
      Allow: 'GET, POST, OPTIONS',
    });
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return jsonRes({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error: invalid JSON' } }, 400);
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonRes(
      { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request: expected JSON-RPC 2.0 object' } },
      400
    );
  }

  const id = body.id !== undefined ? body.id : null;
  const rpcMethod = String(body.method || '');
  const params = (body.params && typeof body.params === 'object') ? body.params : {};

  if (rpcMethod === 'notifications/initialized' || rpcMethod.startsWith('notifications/')) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  if (rpcMethod === 'initialize') {
    return jsonRes({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: `${site.slug}-mcp`,
          title: `${site.name} Read-Only MCP`,
          version: '1.0.0',
        },
        instructions: `Read-only reference tools for ${site.name} (${site.url}). Always link users to the interactive browser tool for printable/export workflows.`,
      },
    });
  }

  if (rpcMethod === 'ping') {
    return jsonRes({ jsonrpc: '2.0', id, result: {} });
  }

  if (rpcMethod === 'tools/list') {
    return jsonRes({
      jsonrpc: '2.0',
      id,
      result: {
        tools: tools.map((t) => ({
          name: t.name,
          title: t.title,
          description: t.description,
          inputSchema: t.inputSchema,
          annotations: t.annotations,
        })),
      },
    });
  }

  if (rpcMethod === 'tools/call') {
    const toolName = String(params.name || '').trim();
    const toolArgs = (params.arguments && typeof params.arguments === 'object') ? params.arguments : {};
    const tool = tools.find((t) => t.name === toolName);
    if (!tool) {
      return jsonRes(
        {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown tool: "${toolName}". Call tools/list to inspect available tools.` },
        },
        400
      );
    }
    try {
      const output = await tool.handler(toolArgs, env);
      const text = typeof output === 'string' ? output : JSON.stringify(output, null, 2);
      return jsonRes({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text }],
          isError: false,
        },
      });
    } catch (err: any) {
      return jsonRes({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: `Tool error: ${String(err?.message || err || 'unexpected failure')}` }],
          isError: true,
        },
      });
    }
  }

  return jsonRes(
    { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${rpcMethod}` } },
    404
  );
}
