// One place that turns pasted command output into saved results, so the Wi-Fi doctor, the
// device list, the one-shot helper and "paste anywhere" all behave the same.

import { parseWifi, wifiBlocker, WIFI_COMMANDS } from './parsers/wifi';
import { parseArp, ARP_COMMANDS } from './parsers/arp';
import { guessDevice, vendorOf } from './oui';
import { app, save } from './store.svelte';

export type Os = 'windows' | 'macos' | 'linux';

const WIFI_MARK = '### LINEWISE WIFI';
const ARP_MARK = '### LINEWISE DEVICES';

/**
 * One read-only command per OS that collects Wi-Fi details *and* the device list, and puts the
 * result straight on the clipboard. The user pastes once.
 */
export const ONE_SHOT: Record<Os, string> = {
  windows: `& { '${WIFI_MARK}'; ${WIFI_COMMANDS.windows}; '${ARP_MARK}'; ${ARP_COMMANDS.windows} } | Out-String | Set-Clipboard; 'Copied. Now paste it into Linewise.'`,
  macos: `{ echo '${WIFI_MARK}'; ${WIFI_COMMANDS.macos}; echo '${ARP_MARK}'; ${ARP_COMMANDS.macos}; } | pbcopy; echo 'Copied. Now paste it into Linewise.'`,
  linux: `{ echo '${WIFI_MARK}'; ${WIFI_COMMANDS.linux}; echo '${ARP_MARK}'; ${ARP_COMMANDS.linux}; } > /tmp/linewise.txt; (wl-copy < /tmp/linewise.txt || xclip -selection clipboard < /tmp/linewise.txt) 2>/dev/null && echo 'Copied. Now paste it into Linewise.' || cat /tmp/linewise.txt`,
};

export interface Detected {
  wifi?: string;
  arp?: string;
}

const MAC = /([0-9a-f]{2}[-:]){5}[0-9a-f]{2}/i;
const looksWifi = (t: string) => /\bSSID\b|BSSID|Signal|SPAirPort|PHY Mode|IN-USE|location permission|wlan|\d{4} MHz|Mbit\/s/i.test(t);
const looksArp = (t: string) => MAC.test(t) && (/Interface:|dynamic|static|lladdr|\bat\b.*\bon\b|REACHABLE|STALE/i.test(t));

/** Work out what was pasted: the one-shot bundle, Wi-Fi details, a device list, or nothing we know. */
export function detectPaste(text: string): Detected {
  const t = text.replace(/\r\n/g, '\n');
  const wi = t.indexOf(WIFI_MARK);
  const ai = t.indexOf(ARP_MARK);
  if (wi >= 0 || ai >= 0) {
    const out: Detected = {};
    if (wi >= 0) out.wifi = t.slice(wi + WIFI_MARK.length, ai > wi ? ai : undefined).trim();
    if (ai >= 0) out.arp = t.slice(ai + ARP_MARK.length, wi > ai ? wi : undefined).trim();
    return out;
  }
  // Wi-Fi scans contain BSSIDs (which look like MACs), so test for Wi-Fi first.
  if (looksWifi(t)) return { wifi: t };
  if (looksArp(t)) return { arp: t };
  return {};
}

export type WifiOutcome = { ok: true } | { ok: false; blocker: string | null };

export function ingestWifi(text: string): WifiOutcome {
  const blocker = wifiBlocker(text);
  if (blocker) return { ok: false, blocker };
  const s = parseWifi(text);
  if (!s.link && !s.neighbors.length) return { ok: false, blocker: null };
  app.wifi = s;
  app.wifiAt = Date.now();
  save();
  return { ok: true };
}

export async function ingestArp(text: string): Promise<{ ok: boolean; subnet?: string; count: number }> {
  const r = parseArp(text);
  if (!r.devices.length) return { ok: false, count: 0 };
  for (const d of r.devices) {
    d.vendor = d.randomized ? undefined : ((await vendorOf(d.mac)) ?? undefined);
    d.kind = d.isGateway ? 'network' : guessDevice(d.vendor ?? null, d.randomized).kind;
  }
  if (r.self) r.devices.unshift({ ip: r.self, mac: '', randomized: false, name: 'This computer', kind: 'laptop' });
  app.lan = r.devices;
  app.lanAt = Date.now();
  save();
  return { ok: true, subnet: r.subnet ?? undefined, count: r.devices.length };
}

/** Handle any paste: returns a short human summary of what was understood, or null. */
export async function ingestAny(text: string): Promise<{ summary: string; go: string } | null> {
  const d = detectPaste(text);
  const done: string[] = [];
  let go = '';
  if (d.wifi) {
    const w = ingestWifi(d.wifi);
    if (w.ok) {
      done.push('Wi-Fi details');
      go = '#/home/wifi';
    } else if (w.blocker) return { summary: w.blocker, go: '#/home/wifi' };
  }
  if (d.arp) {
    const a = await ingestArp(d.arp);
    if (a.ok) {
      done.push(`${a.count} devices`);
      go ||= '#/home/devices';
    }
  }
  return done.length ? { summary: `Read ${done.join(' and ')}.`, go } : null;
}

/** Read the clipboard where the browser allows it (needs a click; Firefox may refuse). */
export async function readClipboard(): Promise<string | null> {
  try {
    return (await navigator.clipboard.readText()) || null;
  } catch {
    return null;
  }
}
