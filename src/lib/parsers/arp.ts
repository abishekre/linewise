import type { NetDevice } from '../types';

// Parses neighbour tables: Windows `arp -a`, macOS/BSD `arp -a`, Linux `ip neigh`.
// The ARP table only lists devices this computer has talked to recently; the UI offers an
// optional ping sweep command to fill it first.

export const normMac = (m: string) =>
  m
    .toLowerCase()
    .replace(/-/g, ':')
    .split(':')
    .map((p) => p.padStart(2, '0'))
    .join(':');

/** Locally-administered bit set = randomised "private" address (iOS, Android 10+, Windows). Vendor lookup is meaningless. */
export const isRandomized = (mac: string) => (parseInt(mac.slice(0, 2), 16) & 0b10) !== 0;

const isMulticast = (mac: string) => (parseInt(mac.slice(0, 2), 16) & 1) === 1;

function skipIp(ip: string) {
  const [a, , , d] = ip.split('.').map(Number);
  return a >= 224 || d === 255 || ip === '0.0.0.0' || a === 169;
}

export interface ArpResult {
  devices: NetDevice[];
  self: string | null; // this computer's IP (Windows prints it)
  subnet: string | null; // e.g. "192.168.1"
}

export function parseArp(text: string): ArpResult {
  const devices = new Map<string, NetDevice>();
  let self: string | null = null;
  const add = (ip: string, rawMac: string) => {
    if (!rawMac || /incomplete|\(none\)/i.test(rawMac)) return;
    const mac = normMac(rawMac);
    if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac) || mac === 'ff:ff:ff:ff:ff:ff' || isMulticast(mac) || skipIp(ip)) return;
    if (!devices.has(ip)) devices.set(ip, { ip, mac, randomized: isRandomized(mac) });
  };

  for (const line of text.split(/\r?\n/)) {
    const iface = line.match(/^Interface:\s*([\d.]+)/i);
    if (iface) { self ??= iface[1]; continue; }
    // Windows:  192.168.1.1   a4-2b-b0-12-34-56   dynamic
    let m = line.match(/^\s*([\d.]+)\s+([0-9a-f]{2}(?:-[0-9a-f]{2}){5})\s+(dynamic|static)/i);
    if (m) { add(m[1], m[2]); continue; }
    // macOS/BSD:  ? (192.168.1.1) at a4:2b:b0:12:34:56 on en0 ifscope [ethernet]
    m = line.match(/\(([\d.]+)\)\s+at\s+([0-9a-f:]+)/i);
    if (m) { add(m[1], m[2]); continue; }
    // Linux ip neigh:  192.168.1.1 dev wlan0 lladdr a4:2b:b0:12:34:56 REACHABLE
    m = line.match(/^([\d.]+)\s+dev\s+\S+\s+lladdr\s+([0-9a-f:]+)/i);
    if (m) add(m[1], m[2]);
  }

  const list = [...devices.values()].sort((a, b) => ipNum(a.ip) - ipNum(b.ip));
  const ref = self ?? list[0]?.ip ?? null;
  const subnet = ref ? ref.split('.').slice(0, 3).join('.') : null;
  const gw = guessGateway(list, subnet);
  if (gw) gw.isGateway = true;
  return { devices: list, self, subnet };
}

const ipNum = (ip: string) => ip.split('.').reduce((s, p) => s * 256 + Number(p), 0);

/** Routers almost always sit on .1 (or .254). JioFiber uses 192.168.29.1. */
function guessGateway(list: NetDevice[], subnet: string | null) {
  if (!subnet) return list[0];
  return list.find((d) => d.ip === `${subnet}.1`) ?? list.find((d) => d.ip === `${subnet}.254`) ?? null;
}

export const ARP_COMMANDS = {
  windows: 'arp -a',
  macos: 'arp -a',
  linux: 'ip neigh',
};

/** Optional: ping every address once so the ARP table lists every awake device. */
export const sweepCommand = (os: 'windows' | 'macos' | 'linux', subnet = '192.168.1') =>
  os === 'windows'
    ? `$p = 1..254 | % { (New-Object Net.NetworkInformation.Ping).SendPingAsync("${subnet}.$_", 400) }; try { [Threading.Tasks.Task]::WaitAll($p) } catch {}; arp -a`
    : os === 'macos'
      ? `for i in $(seq 1 254); do ping -c1 -t1 ${subnet}.$i >/dev/null & done; wait; arp -a`
      : `for i in $(seq 1 254); do ping -c1 -W1 ${subnet}.$i >/dev/null & done; wait; ip neigh`;
