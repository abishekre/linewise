// Small network probes for the toolbox: cloud-region latency, DNS-over-HTTPS lookups, service reachability.

export interface Region {
  id: string;
  city: string;
  area: string;
  url: string;
}

// AWS DynamoDB exposes a CORS-enabled /ping in every region; game servers and SaaS sit in these same regions.
const aws = (id: string, city: string, area: string): Region => ({ id, city, area, url: `https://dynamodb.${id}.amazonaws.com/ping` });

export const REGIONS: Region[] = [
  aws('ap-south-1', 'Mumbai', 'India'),
  aws('ap-south-2', 'Hyderabad', 'India'),
  aws('ap-southeast-1', 'Singapore', 'Asia'),
  aws('me-central-1', 'UAE', 'Middle East'),
  aws('ap-northeast-1', 'Tokyo', 'Asia'),
  aws('ap-southeast-2', 'Sydney', 'Oceania'),
  aws('eu-central-1', 'Frankfurt', 'Europe'),
  aws('eu-west-2', 'London', 'Europe'),
  aws('us-east-1', 'Virginia', 'US East'),
  aws('us-west-2', 'Oregon', 'US West'),
  aws('sa-east-1', 'São Paulo', 'South America'),
  aws('af-south-1', 'Cape Town', 'Africa'),
];

/** Wall-clock RTT of a tiny HTTPS request. First request pays for DNS+TCP+TLS, so we warm up and take the best of the rest. */
export async function pingUrl(url: string, n = 4): Promise<{ min: number; median: number } | null> {
  const times: number[] = [];
  try {
    await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      await fetch(`${url}${url.includes('?') ? '&' : '?'}r=${Math.random()}`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      times.push(performance.now() - t0);
    }
  } catch {
    if (!times.length) return null;
  }
  times.sort((a, b) => a - b);
  return { min: times[0], median: times[Math.floor(times.length / 2)] };
}

export interface DnsAnswer {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

export const DNS_TYPES: Record<string, number> = { A: 1, AAAA: 28, CNAME: 5, MX: 15, TXT: 16, NS: 2 };

export async function dohLookup(name: string, type: string, resolver: 'cloudflare' | 'google') {
  const base = resolver === 'cloudflare' ? 'https://cloudflare-dns.com/dns-query' : 'https://dns.google/resolve';
  const t0 = performance.now();
  const r = await fetch(`${base}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  return { ms: performance.now() - t0, status: j.Status as number, answers: (j.Answer ?? []) as DnsAnswer[] };
}

/** "Is it me or them?": opaque no-cors requests tell us only whether the site answered, and how fast. */
export const SERVICES = [
  { id: 'google', label: 'Google', url: 'https://www.google.com/favicon.ico' },
  { id: 'youtube', label: 'YouTube', url: 'https://www.youtube.com/favicon.ico' },
  { id: 'whatsapp', label: 'WhatsApp', url: 'https://web.whatsapp.com/favicon.ico' },
  { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/favicon.ico' },
  { id: 'netflix', label: 'Netflix', url: 'https://www.netflix.com/favicon.ico' },
  { id: 'hotstar', label: 'JioHotstar', url: 'https://www.hotstar.com/favicon.ico' },
  { id: 'steam', label: 'Steam', url: 'https://store.steampowered.com/favicon.ico' },
  { id: 'discord', label: 'Discord', url: 'https://discord.com/favicon.ico' },
  { id: 'github', label: 'GitHub', url: 'https://github.com/favicon.ico' },
  { id: 'office', label: 'Microsoft 365', url: 'https://www.office.com/favicon.ico' },
];

export async function reach(url: string): Promise<number | null> {
  const t0 = performance.now();
  try {
    await fetch(`${url}?r=${Math.random()}`, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(6000) });
    return performance.now() - t0;
  } catch {
    return null;
  }
}
