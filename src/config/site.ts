export interface VpsAffiliateItem {
  slug: string;
  name: string;
  badge: string;
  price: string;
  specs: string;
  highlight: string;
  url: string;
  href: string;
  enabled: boolean;
  is_primary?: boolean;
}

export const VPS_AFFILIATES: VpsAffiliateItem[] = [
  {
    slug: 'vultr',
    name: 'Vultr NVMe Cloud',
    badge: '$300 Free Credit · 1-Click Docker',
    price: 'From $5/mo',
    specs: '32 Regions · High-Frequency NVMe',
    highlight: 'Claim $300 free testing credit + low-latency NVMe cloud deployment across 32 global data centers with instant 1-click Docker.',
    url: 'https://www.vultr.com/?ref=9942231-9J',
    href: 'https://www.vultr.com/?ref=9942231-9J',
    enabled: true,
    is_primary: true,
  },
  {
    slug: 'hostinger',
    name: 'Hostinger KVM VPS',
    badge: 'Best Value Docker VPS · 1-Click Templates',
    price: 'From $4.99/mo',
    specs: '2 vCPU · 8 GB RAM · 100 GB NVMe',
    highlight: 'High-value KVM NVMe VPS with 1-click Docker & self-hosted app templates included.',
    url: 'https://www.hostinger.com/vps-hosting',
    href: 'https://www.hostinger.com/vps-hosting',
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
    href: 'https://m.do.co/c/823cc033b636',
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
    href: 'https://elest.io/',
    enabled: true,
  },
];

export const SITE = {
  name: 'SelfHostAlt',
  tagline: 'Open-Source Alternatives & Self-Hosted Software Directory',
  description:
    'Discover 1,268+ vetted open-source, self-hosted alternatives to expensive SaaS tools. Compare licenses, Docker support, and deploy on your own VPS in minutes.',
  url: 'https://selfhostalt.com',
  email: 'hello@selfhostalt.com',
  contactEmail: 'hello@selfhostalt.com',
  featuredPriceUsd: 99,
  stripeFeatureUrl: '',
  defaultAffiliates: VPS_AFFILIATES,
};
