import type { Env } from './_auth';

export interface AffiliateRecord {
  slug: string;
  name: string;
  badge: string;
  price: string;
  specs: string;
  highlight: string;
  url: string;
  placement: 'deploy_box' | 'hero_banner' | 'both';
  is_primary?: boolean;
  enabled: boolean;
}

export const DEFAULT_AFFILIATES: AffiliateRecord[] = [
  {
    slug: 'vultr',
    name: 'Vultr NVMe Cloud',
    badge: '$300 Free Credit · 1-Click Docker',
    price: 'From $5/mo',
    specs: '32 Regions · High-Frequency NVMe',
    highlight: 'Claim $300 free testing credit + low-latency NVMe cloud deployment across 32 global data centers with instant 1-click Docker.',
    url: 'https://www.vultr.com/?ref=9942231-9J',
    placement: 'both',
    is_primary: true,
    enabled: true,
  },
  {
    slug: 'hostinger',
    name: 'Hostinger KVM VPS',
    badge: 'Best Value Docker VPS · 1-Click Templates',
    price: 'From $4.99/mo',
    specs: '2 vCPU · 8 GB RAM · 100 GB NVMe',
    highlight: 'High-value KVM NVMe VPS with 1-click Docker & self-hosted app templates included.',
    url: 'https://www.hostinger.com/vps-hosting',
    placement: 'deploy_box',
    is_primary: false,
    enabled: true,
  },
  {
    slug: 'digitalocean',
    name: 'DigitalOcean',
    badge: '$200 Free Credit · 1-Click Docker',
    price: '$6/mo',
    specs: '1–2 vCPU · 1–4 GB RAM · SSD',
    highlight: 'Clean developer UX with 1-click Marketplace Docker droplets & $200 starter credit.',
    url: 'https://m.do.co/c/823cc033b636',
    placement: 'deploy_box',
    is_primary: false,
    enabled: true,
  },
  {
    slug: 'elestio',
    name: 'Elestio Managed',
    badge: 'Zero-DevOps · Auto SSL & Backups',
    price: 'From $16/mo',
    specs: 'Managed Docker · 350+ Open-Source Apps',
    highlight: 'Fully managed open-source hosting with automated updates, SSL, and encrypted backups.',
    url: 'https://elest.io/',
    placement: 'deploy_box',
    is_primary: false,
    enabled: true,
  },
  {
    slug: 'racknerd',
    name: 'RackNerd Budget VPS',
    badge: 'Ultra-Low-Cost Homelab KVM VPS',
    price: 'From $10.96/yr',
    specs: '1–2 vCPU · 1–2 GB RAM · SSD KVM',
    highlight: 'Budget-friendly annual KVM VPS deals for lightweight homelab & Docker stacks.',
    url: 'https://www.racknerd.com/',
    placement: 'deploy_box',
    is_primary: false,
    enabled: true,
  },
  {
    slug: 'cloudways',
    name: 'Cloudways',
    badge: 'Managed Cloud Hosting · Multi-Provider',
    price: 'From $11/mo',
    specs: 'Managed Cloud · Auto Backups & SSL',
    highlight: 'Managed cloud hosting on DigitalOcean, Vultr, and AWS with zero server admin overhead.',
    url: 'https://www.cloudways.com/',
    placement: 'deploy_box',
    is_primary: false,
    enabled: true,
  },
  {
    slug: 'hetzner',
    name: 'Hetzner Cloud',
    badge: 'EU/US Cloud VPS · Legacy Fallback',
    price: '€3.79/mo',
    specs: '2 vCPU · 4 GB RAM · 40 GB NVMe',
    highlight: 'EU/US cloud VPS fallback for legacy links.',
    url: 'https://www.hetzner.com/cloud/',
    placement: 'deploy_box',
    is_primary: false,
    enabled: false,
  },
  {
    slug: 'railway',
    name: 'Railway',
    badge: 'Instant Docker · Legacy Fallback',
    price: '$5/mo',
    specs: 'Zero-SSH · Instant Docker & Auto SSL',
    highlight: 'Instant Docker fallback for legacy links.',
    url: 'https://railway.com/',
    placement: 'deploy_box',
    is_primary: false,
    enabled: false,
  },
];

export async function loadAffiliates(db: any): Promise<AffiliateRecord[]> {
  try {
    if (db) {
      const row = await db.prepare("SELECT value FROM settings WHERE key = 'affiliates_json'").first();
      if (row?.value) {
        const parsed = JSON.parse(row.value);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Preserve all /admin/ D1 overrides while guaranteeing every default developer VPS slug resolves cleanly
          const existingSlugs = new Set(parsed.map((a: any) => String(a?.slug || '').toLowerCase()));
          const merged: AffiliateRecord[] = [...parsed];
          for (const def of DEFAULT_AFFILIATES) {
            if (!existingSlugs.has(def.slug)) merged.push(def);
          }
          return merged;
        }
      }
      // Backward compatibility: merge legacy aff_*_url keys into defaults
      const { results } = await db
        .prepare(
          "SELECT key, value FROM settings WHERE key IN ('aff_hetzner_url', 'aff_digitalocean_url', 'aff_vultr_url', 'aff_railway_url')"
        )
        .all();
      const map: Record<string, string> = {};
      for (const r of results || []) map[r.key] = r.value;
      return DEFAULT_AFFILIATES.map((a) => ({
        ...a,
        url: map[`aff_${a.slug}_url`] || a.url,
      }));
    }
  } catch {
    // fallback
  }
  return DEFAULT_AFFILIATES;
}
