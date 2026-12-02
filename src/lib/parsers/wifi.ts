// Parses what the OS says about Wi-Fi. Browsers can't read this, so the user pastes command output.
// Supported: Windows `netsh wlan show interfaces` and `netsh wlan show networks mode=bssid`,
// macOS `system_profiler SPAirPortDataType`, Linux `nmcli -t -f IN-USE,SSID,BSSID,CHAN,FREQ,RATE,SIGNAL,SECURITY dev wifi list`.

export type Band = '2.4' | '5' | '6';

export interface WifiLink {
  ssid?: string;
  bssid?: string;
  band?: Band;
  channel?: number;
  width?: number; // MHz
  standard?: string; // e.g. "Wi-Fi 6 (802.11ax)"
  rssi?: number; // dBm
  noise?: number;
  signalPct?: number;
  rxRate?: number; // Mbps (PHY link rate)
  txRate?: number;
  security?: string;
}

export interface WifiNeighbor {
  ssid: string;
  bssid?: string;
  channel: number;
  band: Band;
  rssi?: number;
}

export interface WifiScan {
  os: 'windows' | 'macos' | 'linux' | 'unknown';
  link: WifiLink | null;
  neighbors: WifiNeighbor[];
}

/** Channel numbers alone can't distinguish 6 GHz (it reuses 1–233), so parsers prefer an explicit band field. */
export const bandOf = (ch: number): Band => (ch <= 14 ? '2.4' : '5');
/** Windows reports signal as %, roughly linear from -100 dBm (0 %) to -50 dBm (100 %). */
export const pctToDbm = (p: number) => Math.round(p / 2 - 100);
export const dbmToPct = (d: number) => Math.max(0, Math.min(100, 2 * (d + 100)));

const STANDARDS: Record<string, string> = {
  be: 'Wi-Fi 7 (802.11be)',
  ax: 'Wi-Fi 6 (802.11ax)',
  ac: 'Wi-Fi 5 (802.11ac)',
  n: 'Wi-Fi 4 (802.11n)',
  g: '802.11g (legacy)',
  b: '802.11b (legacy)',
  a: '802.11a (legacy)',
};
function standard(s?: string) {
  if (!s) return undefined;
  const m = s.toLowerCase().match(/802\.11\s*([a-z]+)/);
  if (!m) return s.trim();
  const letters = m[1];
  for (const k of ['be', 'ax', 'ac', 'n', 'g', 'b', 'a']) if (letters.includes(k)) return STANDARDS[k];
  return s.trim();
}

function kv(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([^:]+?)\s+:\s?(.*)$/);
    if (m) out.push([m[1].trim().toLowerCase(), m[2].trim()]);
  }
  return out;
}

export function detectOs(text: string): WifiScan['os'] {
  if (/There (is|are) \d+ interfaces? on the system|Radio type|BSSID \d+\s*:/i.test(text)) return 'windows';
  if (/Current Network Information:|PHY Mode:|Signal \/ Noise:/i.test(text)) return 'macos';
  if (/^[ *]?:/m.test(text) && /\\:/.test(text)) return 'linux';
  return 'unknown';
}

/** Known OS refusals we can explain instead of showing "couldn't parse". */
export function wifiBlocker(text: string): string | null {
  if (/location permission|ms-settings:privacy-location/i.test(text))
    return 'Windows 11 hides Wi-Fi details unless Location is on. Open Settings → Privacy & security → Location, turn on "Location services" and "Let desktop apps access your location", run the command again, then turn it back off if you like.';
  if (/requires elevation/i.test(text) && !/Receive rate/i.test(text))
    return 'Windows refused the request. Turning on Location services (Settings → Privacy & security → Location) usually fixes this without needing admin rights.';
  if (/not found|command not found|is not recognized/i.test(text)) return "That command isn't available on this system. Check that you picked the right operating system.";
  if (/There is no wireless interface|Wi-?Fi power.*off|Wireless is turned off/i.test(text)) return 'Wi-Fi seems to be off or this computer has no Wi-Fi adapter (are you on a cable?).';
  return null;
}

export function parseWifi(text: string): WifiScan {
  const os = detectOs(text);
  if (os === 'windows') return parseNetsh(text);
  if (os === 'macos') return parseMac(text);
  if (os === 'linux') return parseNmcli(text);
  return { os, link: null, neighbors: [] };
}

// ---------------- Windows ----------------
function parseNetsh(text: string): WifiScan {
  const neighbors: WifiNeighbor[] = [];
  let link: WifiLink | null = null;

  // `show interfaces` block (only the part before any `show networks` output, whose keys look the same)
  const ifText = text.split(/^SSID \d+\s*:/m)[0];
  if (/^\s*State\s*:/im.test(ifText) || /Receive rate/i.test(ifText)) {
    const l: WifiLink = {};
    for (const [k, v] of kv(ifText)) {
      if (k === 'ssid' && !l.ssid) l.ssid = v;
      else if (k === 'ap bssid' || (k === 'bssid' && !l.bssid)) l.bssid = v.toLowerCase();
      else if (k === 'radio type') l.standard = standard(v);
      else if (k === 'authentication') l.security = v;
      else if (k === 'band') l.band = v.startsWith('2') ? '2.4' : v.startsWith('6') ? '6' : '5';
      else if (k === 'channel') l.channel = parseInt(v, 10);
      else if (k === 'receive rate (mbps)') l.rxRate = parseFloat(v);
      else if (k === 'transmit rate (mbps)') l.txRate = parseFloat(v);
      else if (k === 'signal') {
        l.signalPct = parseInt(v, 10);
        l.rssi = pctToDbm(l.signalPct);
      } else if (k === 'rssi') l.rssi = parseInt(v, 10); // newer builds print it directly
    }
    if (l.channel && !l.band) l.band = bandOf(l.channel);
    if (l.ssid || l.bssid) link = l;
  }

  // `show networks mode=bssid` blocks
  const ssidBlocks = text.split(/^SSID \d+\s*:/m).slice(1);
  for (const block of ssidBlocks) {
    const ssid = block.split(/\r?\n/)[0].trim() || '(hidden)';
    const bss = block.split(/^\s*BSSID \d+\s*:/m).slice(1);
    for (const b of bss) {
      const bssid = b.split(/\r?\n/)[0].trim().toLowerCase();
      let channel = 0;
      let rssi: number | undefined;
      let band: Band | undefined;
      for (const [k, v] of kv(b)) {
        if (k === 'channel') channel = parseInt(v, 10);
        else if (k === 'signal') rssi = pctToDbm(parseInt(v, 10));
        else if (k === 'band') band = v.startsWith('2') ? '2.4' : v.startsWith('6') ? '6' : '5';
      }
      if (channel) neighbors.push({ ssid, bssid, channel, band: band ?? bandOf(channel), rssi });
    }
  }
  return { os: 'windows', link, neighbors };
}

// ---------------- macOS ----------------
function parseMac(text: string): WifiScan {
  const lines = text.split(/\r?\n/);
  let link: WifiLink | null = null;
  const neighbors: WifiNeighbor[] = [];
  let mode: 'none' | 'current' | 'other' = 'none';
  let cur: (WifiLink & { ssid: string }) | null = null;
  let curIndent = 0;

  const flush = () => {
    if (!cur) return;
    if (mode === 'current' && !link) link = cur;
    else if (mode === 'other' && cur.channel) neighbors.push({ ssid: cur.ssid, channel: cur.channel, band: cur.band ?? bandOf(cur.channel), rssi: cur.rssi });
    cur = null;
  };

  for (const raw of lines) {
    const indent = raw.length - raw.trimStart().length;
    const line = raw.trim();
    if (!line) continue;
    if (/^Current Network Information:/i.test(line)) { flush(); mode = 'current'; curIndent = indent; continue; }
    if (/^Other Local Wi-Fi Networks:/i.test(line)) { flush(); mode = 'other'; curIndent = indent; continue; }
    if (mode === 'none') continue;
    if (indent <= curIndent && !/^(Current|Other)/.test(line)) { flush(); mode = 'none'; continue; }
    const kvm = line.match(/^([^:]+):\s*(.*)$/);
    if (kvm && kvm[2] === '' ) { flush(); cur = { ssid: kvm[1] }; continue; }
    if (!cur || !kvm) continue;
    const k = kvm[1].toLowerCase();
    const v = kvm[2];
    if (k === 'phy mode') cur.standard = standard(v);
    else if (k === 'channel') {
      const m = v.match(/(\d+)\s*\((\d(?:\.\d)?)\s*GHz(?:,\s*(\d+)MHz)?/i);
      cur.channel = parseInt(v, 10);
      if (m) { cur.band = m[2].startsWith('2') ? '2.4' : m[2].startsWith('6') ? '6' : '5'; if (m[3]) cur.width = parseInt(m[3], 10); }
    } else if (k === 'signal / noise') {
      const m = v.match(/(-?\d+)\s*dBm\s*\/\s*(-?\d+)/);
      if (m) { cur.rssi = parseInt(m[1], 10); cur.noise = parseInt(m[2], 10); cur.signalPct = dbmToPct(cur.rssi); }
    } else if (k === 'transmit rate') cur.txRate = parseFloat(v);
    else if (k === 'security') cur.security = v;
  }
  flush();
  return { os: 'macos', link, neighbors };
}

// ---------------- Linux (nmcli terse) ----------------
function parseNmcli(text: string): WifiScan {
  let link: WifiLink | null = null;
  const neighbors: WifiNeighbor[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes(':')) continue;
    // Split on unescaped colons; BSSIDs are printed as AA\:BB\:...
    const f = line.split(/(?<!\\):/).map((s) => s.replace(/\\:/g, ':'));
    if (f.length < 7) continue;
    const [inUse, ssid, bssid, chan, freq, rate, signal, security] = f;
    const channel = parseInt(chan, 10);
    if (!channel) continue;
    const mhz = parseInt(freq, 10);
    const band: Band = mhz && mhz < 3000 ? '2.4' : mhz > 5925 ? '6' : '5';
    const pct = parseInt(signal, 10);
    const rssi = Number.isFinite(pct) ? pctToDbm(pct) : undefined;
    if (inUse.trim() === '*') link = { ssid, bssid: bssid.toLowerCase(), channel, band, rxRate: parseFloat(rate), signalPct: pct, rssi, security };
    else neighbors.push({ ssid: ssid || '(hidden)', bssid: bssid.toLowerCase(), channel, band, rssi });
  }
  return { os: 'linux', link, neighbors };
}

// ---------------- interpretation ----------------

export function signalQuality(rssi?: number): { label: string; level: 'great' | 'good' | 'ok' | 'poor' | 'bad'; text: string } {
  if (rssi == null) return { label: 'Unknown', level: 'ok', text: 'Signal not reported.' };
  if (rssi >= -55) return { label: 'Excellent', level: 'great', text: 'Strong signal. Wi-Fi is not your bottleneck here.' };
  if (rssi >= -65) return { label: 'Good', level: 'good', text: 'Solid for streaming and calls.' };
  if (rssi >= -72) return { label: 'Fair', level: 'ok', text: 'Usable, but speed drops and latency gets spiky. Move closer or remove obstacles.' };
  if (rssi >= -80) return { label: 'Weak', level: 'poor', text: 'Expect slow speeds and dropouts. Consider a mesh node or moving the router.' };
  return { label: 'Very weak', level: 'bad', text: 'At the edge of coverage. Calls and games will suffer.' };
}

export interface ChannelAdvice {
  band: Band;
  current?: number;
  currentLoad: number;
  best: number;
  bestLoad: number;
  loads: { channel: number; load: number; count: number }[];
  text: string;
}

/**
 * Weighted congestion per channel. In 2.4 GHz, channels 5 apart don't overlap, so only 1/6/11 are sane;
 * neighbours on nearby channels still count, weighted by distance and by how loud they are.
 */
export function channelAdvice(scan: WifiScan): ChannelAdvice[] {
  const out: ChannelAdvice[] = [];
  const ownBssid = scan.link?.bssid?.slice(0, 14);
  const others = scan.neighbors.filter((n) => !(ownBssid && n.bssid?.startsWith(ownBssid)) && n.ssid !== scan.link?.ssid);
  const weight = (rssi?: number) => (rssi == null ? 1 : rssi > -60 ? 1.5 : rssi > -75 ? 1 : 0.5);

  const n24 = others.filter((n) => n.band === '2.4');
  if (n24.length || scan.link?.band === '2.4') {
    const loads = [1, 6, 11].map((c) => {
      let load = 0;
      let count = 0;
      for (const n of n24) {
        const d = Math.abs(n.channel - c);
        if (d < 5) { load += weight(n.rssi) * (1 - d / 5); if (d === 0) count++; }
      }
      return { channel: c, load: +load.toFixed(2), count };
    });
    const best = [...loads].sort((a, b) => a.load - b.load)[0];
    const cur = scan.link?.band === '2.4' ? scan.link.channel : undefined;
    const curLoad = cur ? n24.reduce((s, n) => s + (Math.abs(n.channel - cur) < 5 ? weight(n.rssi) * (1 - Math.abs(n.channel - cur) / 5) : 0), 0) : 0;
    let text = `Least crowded 2.4 GHz channel: ${best.channel}.`;
    if (cur && ![1, 6, 11].includes(cur)) text = `You're on channel ${cur}, which overlaps two clean channels. Switch to ${best.channel}.`;
    else if (cur && cur !== best.channel && curLoad > best.load + 1) text = `Channel ${cur} is shared with ~${Math.round(curLoad)} nearby networks. Channel ${best.channel} is quieter.`;
    else if (cur) text = `Channel ${cur} is a good choice here.`;
    out.push({ band: '2.4', current: cur, currentLoad: +curLoad.toFixed(2), best: best.channel, bestLoad: best.load, loads, text });
  }

  const n5 = others.filter((n) => n.band === '5');
  if (n5.length || scan.link?.band === '5') {
    const candidates = [36, 40, 44, 48, 149, 153, 157, 161];
    const loads = candidates.map((c) => {
      const near = n5.filter((n) => Math.abs(n.channel - c) < 8);
      return { channel: c, load: +near.reduce((s, n) => s + weight(n.rssi) * (n.channel === c ? 1 : 0.5), 0).toFixed(2), count: near.filter((n) => n.channel === c).length };
    });
    const best = [...loads].sort((a, b) => a.load - b.load)[0];
    const cur = scan.link?.band === '5' ? scan.link.channel : undefined;
    const curLoad = cur ? n5.filter((n) => Math.abs(n.channel - cur) < 8).length : 0;
    const text = !cur
      ? `If you use 5 GHz, channel ${best.channel} is the quietest nearby.`
      : curLoad <= 1
        ? `5 GHz channel ${cur} is clear. Nothing to change.`
        : `${curLoad} networks share your 5 GHz channel area. Channel ${best.channel} is quieter.`;
    out.push({ band: '5', current: cur, currentLoad: curLoad, best: best.channel, bestLoad: best.load, loads, text });
  }
  return out;
}

/** Copy-paste commands per OS. Kept read-only: nothing here changes the user's system. */
export const WIFI_COMMANDS = {
  windows: 'netsh wlan show interfaces; netsh wlan show networks mode=bssid',
  macos: 'system_profiler SPAirPortDataType',
  linux: 'nmcli -t -f IN-USE,SSID,BSSID,CHAN,FREQ,RATE,SIGNAL,SECURITY dev wifi list',
};
