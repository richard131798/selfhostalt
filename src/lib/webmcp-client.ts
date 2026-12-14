/**
 * Progressive-enhancement WebMCP client bridge (W3C WebML CG draft).
 * Prefers `document.modelContext`, falls back to legacy `navigator.modelContext`.
 * Discovers read-only tools from `/mcp/server-card` and executes them through
 * the same `/mcp` JSON-RPC endpoint so browser agents and remote MCP clients
 * share one single source of truth with zero duplicated business logic.
 */
export async function registerSiteWebMcp(): Promise<void> {
  if (typeof window === 'undefined') return;
  const mc: any = (document as any).modelContext ?? (navigator as any).modelContext;
  if (!mc || typeof mc.registerTool !== 'function') return;
  if ((window as any).__mfWebMcpRegistered) return;
  (window as any).__mfWebMcpRegistered = true;

  try {
    const res = await fetch('/mcp/server-card', { headers: { Accept: 'application/json' } });
    if (!res.ok) return;
    const card: any = await res.json();
    const tools: any[] = Array.isArray(card?.tools) ? card.tools : [];
    const controller = new AbortController();

    for (const tool of tools) {
      if (!tool?.name || !tool?.description) continue;
      await mc.registerTool(
        {
          name: tool.name,
          title: tool.title || tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema || { type: 'object', properties: {} },
          annotations: { readOnlyHint: true, ...(tool.annotations || {}) },
          async execute(input: Record<string, unknown>) {
            const rpc = await fetch('/mcp', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
              body: JSON.stringify({
                jsonrpc: '2.0',
                id: Date.now(),
                method: 'tools/call',
                params: { name: tool.name, arguments: input || {} },
              }),
            });
            const data: any = await rpc.json();
            if (data?.result?.content) return data.result;
            return { content: [{ type: 'text', text: JSON.stringify(data?.error || data) }] };
          },
        },
        { signal: controller.signal }
      );
    }
  } catch {
    // Silent progressive enhancement: ignore unsupported/aborted contexts
  }
}
