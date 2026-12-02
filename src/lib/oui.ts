// MAC vendor lookup from the IEEE registry, split into 256 small files by first byte.
// Each lookup fetches one ~4 KB JSON file (cached by the browser and service worker).

const cache = new Map<string, Promise<Record<string, string>>>();

export async function vendorOf(mac: string, base = '/oui'): Promise<string | null> {
  const hex = mac.toLowerCase().replace(/[^0-9a-f]/g, '');
  if (hex.length < 6) return null;
  const b = hex.slice(0, 2);
  if (!cache.has(b)) cache.set(b, fetch(`${base}/${b}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
  const table = await cache.get(b)!;
  return table[hex.slice(2, 6)] ?? null;
}

export interface Guess {
  kind: string; // device-type key or a router/network kind
  label: string;
  confidence: 'likely' | 'maybe';
}

// Vendor name patterns -> what it probably is. Order matters: first match wins.
const RULES: [RegExp, Guess][] = [
  [/espressif|tuya|shenzhen.*(smart|iot)|wyze|sonoff|itead|broadlink|lifx|philips lighting|signify|wipro|syska|halonix/i, { kind: 'iot', label: 'Smart-home gadget', confidence: 'likely' }],
  [/hikvision|dahua|cp plus|aditya infotech|ezviz|imou|reolink|ring|arlo|tp-link.*tapo/i, { kind: 'camera', label: 'Security camera', confidence: 'likely' }],
  [/amazon/i, { kind: 'speaker', label: 'Echo / Fire TV / Kindle', confidence: 'maybe' }],
  [/sonos|bose|harman|jbl/i, { kind: 'speaker', label: 'Speaker', confidence: 'likely' }],
  [/roku|tcl|hisense|vizio|lg electronics|skyworth|vu tele|toshiba visual/i, { kind: 'tv', label: 'TV / streaming device', confidence: 'maybe' }],
  [/sony interactive|nintendo/i, { kind: 'console', label: 'Game console', confidence: 'likely' }],
  [/raspberry/i, { kind: 'desktop', label: 'Raspberry Pi', confidence: 'likely' }],
  [/hewlett|canon|epson|brother|xerox|kyocera|ricoh|lexmark/i, { kind: 'printer', label: 'Printer', confidence: 'maybe' }],
  [/apple/i, { kind: 'phone', label: 'Apple device', confidence: 'maybe' }],
  [/samsung|xiaomi|oneplus|oppo|vivo|realme|motorola|huaqin|wingtech|longcheer|nothing tech|google/i, { kind: 'phone', label: 'Phone / tablet', confidence: 'maybe' }],
  [/intel|liteon|lite-on|azurewave|hon hai|foxconn|chicony|realtek|qualcomm|mediatek|rivet|killer|dell|lenovo|asustek computer|micro-star|gigabyte|acer/i, { kind: 'laptop', label: 'Laptop / PC', confidence: 'maybe' }],
  [/microsoft/i, { kind: 'console', label: 'Xbox / Surface', confidence: 'maybe' }],
];

// Network gear makers. A match on the gateway's MAC names the router.
export const ROUTER_VENDORS = /netlink ict|gongjin|v-?sol|c-data|bdcom|dbc|tp-?link|mercusys|d-link|netgear|asus|tenda|huawei|zte|nokia|sagemcom|technicolor|sercomm|fiberhome|syrotech|digisol|alphion|ubiquiti|mikrotik|cisco|linksys|arris|xiaomi|jio|reliance|airtel|bharti|totolink|cudy|keenetic|eero|google|netis|comfast|iball|genexis|calix|actiontec|zyxel|edimax|ruijie|honor|motorola solutions/i;

export function guessDevice(vendor: string | null, randomized: boolean): Guess {
  if (randomized) return { kind: 'phone', label: 'Private address (phone, tablet or laptop)', confidence: 'maybe' };
  if (!vendor) return { kind: 'unknown', label: 'Unknown device', confidence: 'maybe' };
  for (const [re, g] of RULES) if (re.test(vendor)) return g;
  if (ROUTER_VENDORS.test(vendor)) return { kind: 'network', label: 'Network gear (router, extender or mesh)', confidence: 'maybe' };
  return { kind: 'unknown', label: vendor, confidence: 'maybe' };
}
