import type { APIRoute } from 'astro';
import dockerComposeRaw from '../data/docker_compose.json';

const dockerComposeMap = dockerComposeRaw as Record<string, { file: string; content: string; sourceUrl: string }>;

/**
 * Extracts primary service block(s) from an official docker-compose YAML for clean merging.
 */
function extractServicesBlock(raw: string): string {
  const lines = String(raw || '').replace(/\r/g, '').split('\n');
  const startIdx = lines.findIndex((l) => /^services\s*:\s*$/.test(l.trim()));
  if (startIdx === -1) return '';
  const out: string[] = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^[a-zA-Z0-9_-]+\s*:/.test(line) && !/^\s/.test(line)) break;
    if (line.trim().startsWith('# ... (see full file')) break;
    out.push(line);
  }
  return out.join('\n').trimEnd();
}

export const GET: APIRoute = () => {
  const compact: Record<string, { services: string; sourceUrl: string }> = {};
  for (const [slug, entry] of Object.entries(dockerComposeMap)) {
    const services = extractServicesBlock(entry.content);
    if (services) {
      compact[slug] = {
        services,
        sourceUrl: entry.sourceUrl || '',
      };
    }
  }
  return new Response(JSON.stringify(compact), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
};
