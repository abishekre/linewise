import type { ConnKind, NetMeta } from '../types';

const withTimeout = (ms: number) => AbortSignal.timeout?.(ms);

/** Cloudflare trace: IP, nearest data centre, HTTP version, TLS, and whether WARP (Cloudflare's VPN) is on. */
export async function cfTrace(): Promise<Partial<NetMeta>> {
  const r = await fetch('https://speed.cloudflare.com/cdn-cgi/trace', { cache: 'no-store', signal: withTimeout(6000) });
  const t = await r.text();
  const kv = Object.fromEntries(t.trim().split('\n').map((l) => l.split('=') as [string, string]));
  return { ip: kv.ip, colo: kv.colo, country: kv.loc, http: kv.http, tls: kv.tls, warp: kv.warp === 'on' || kv.warp === 'plus' };
}

/** ISP / ASN / city. ipinfo's free tier allows unauthenticated lookups with CORS. */
export async function ipInfo(): Promise<Partial<NetMeta>> {
  const r = await fetch('https://ipinfo.io/json', { cache: 'no-store', signal: withTimeout(6000) });
  const j = await r.json();
  const org: string = j.org ?? '';
  const asn = org.match(/^AS\d+/)?.[0];
  const isp = cleanIsp(org.replace(/^AS\d+\s*/, ''));
  return { ip: j.ip, isp, asn, city: j.city, region: j.region, country: j.country, hostname: j.hostname, timezoneMismatch: j.timezone ? tzOffset(j.timezone) !== tzOffset(Intl.DateTimeFormat().resolvedOptions().timeZone) : undefined };
}

/** IPv6 works only if an IPv6-only host answers. */
export async function ipv6(): Promise<string | null> {
  try {
    const r = await fetch('https://api6.ipify.org?format=json', { cache: 'no-store', signal: withTimeout(4000) });
    return (await r.json()).ip ?? null;
  } catch {
    return null;
  }
}

export async function gatherMeta(): Promise<NetMeta> {
  const [a, b, v6] = await Promise.allSettled([cfTrace(), ipInfo(), ipv6()]);
  return {
    ...(a.status === 'fulfilled' ? a.value : {}),
    ...(b.status === 'fulfilled' ? b.value : {}),
    ipv6: v6.status === 'fulfilled' ? v6.value : null,
  };
}

export function cleanIsp(s: string) {
  return s
    .replace(/\b(private|pvt|limited|ltd|llp|inc|corporation|corp)\b\.?/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[,.\s]+$/, '')
    .trim();
}

/** Network Information API (Chromium / Android). Elsewhere we ask the user. */
export function netInfo(): { kind: ConnKind; effective?: string; downlink?: number; rtt?: number; saveData?: boolean; supported: boolean } {
  const c = (navigator as any).connection;
  if (!c) return { kind: 'unknown', supported: false };
  const t: string | undefined = c.type;
  const kind: ConnKind = t === 'wifi' ? 'wifi' : t === 'cellular' ? 'cellular' : t === 'ethernet' ? 'ethernet' : 'unknown';
  return { kind, effective: c.effectiveType, downlink: c.downlink, rtt: c.rtt, saveData: !!c.saveData, supported: true };
}

export function deviceInfo() {
  const n = navigator as any;
  const ua: string = navigator.userAgent;
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS / iPadOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS X/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'Unknown';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return {
    os,
    browser,
    cores: navigator.hardwareConcurrency,
    memory: n.deviceMemory as number | undefined,
    screen: `${screen.width}×${screen.height} @${devicePixelRatio}x`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    language: navigator.language,
    touch: navigator.maxTouchPoints > 0,
  };
}

export const guessOs = (): 'windows' | 'macos' | 'linux' | 'android' | 'ios' => {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Mac OS X/i.test(ua)) return 'macos';
  return 'linux';
};

/** Current UTC offset of a zone in minutes. Compares offsets, because zones have aliases
 *  (Chrome on Windows reports "Asia/Calcutta" where ipinfo says "Asia/Kolkata"). */
export function tzOffset(tz: string): number | null {
  try {
    const d = new Date();
    d.setSeconds(0, 0);
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d);
    const g = (t: string) => Number(parts.find((x) => x.type === t)?.value);
    const asUtc = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'));
    return Math.round((asUtc - d.getTime()) / 60000);
  } catch {
    return null;
  }
}
