// Practical knowledge about common home routers, with Indian ISP-supplied units first.
// Phrased as "usually": models vary, and this must never claim more than we know.

export type RouterClass = 'isp' | 'budget' | 'midrange' | 'mesh';

export interface RouterInfo {
  id: string;
  name: string;
  match: RegExp; // tested against vendor + ISP name
  cls: RouterClass;
  adminUrls: string[];
  app?: string;
  bandSteps: string[];
  channelSteps: string[];
  notes?: string;
}

export const CLASS_LIMITS: Record<RouterClass, { label: string; paper: string; comfortable: number; text: string }> = {
  isp: { label: 'ISP-supplied router', paper: '32–64 per band', comfortable: 15, text: 'Free ISP routers usually connect many devices on paper, but start to feel crowded beyond about 15 busy ones.' },
  budget: { label: 'Budget router (Wi-Fi 4/5)', paper: '~32 per band', comfortable: 15, text: 'Fine for a small home. Gets laggy with lots of simultaneous streams.' },
  midrange: { label: 'Wi-Fi 6 router', paper: '64–128', comfortable: 35, text: 'Wi-Fi 6 (OFDMA) shares airtime far better between many devices.' },
  mesh: { label: 'Mesh system', paper: '100+ across nodes', comfortable: 60, text: 'Load spreads across nodes; coverage, not device count, is usually the limit.' },
};

const genericBand = [
  'Open the router admin page (usually printed on a sticker under the router) and sign in.',
  'Find Wireless / WLAN settings. If you see "Smart Connect" or "Band steering", that controls auto-switching.',
  'To pick bands yourself: turn band steering off and give the 2.4 GHz and 5 GHz networks different names, e.g. "Home-2G" and "Home-5G".',
  'On each device, forget the old network and join the one recommended for it below.',
];
const genericChannel = [
  'In Wireless settings, find "Channel" for each band (it is often set to Auto).',
  'Set 2.4 GHz to the channel recommended here (only 1, 6 or 11) and 20 MHz width.',
  'Set 5 GHz to the recommended channel; 80 MHz width is a good default.',
  'Save. Devices reconnect within a few seconds.',
];

export const ROUTERS: RouterInfo[] = [
  {
    id: 'jiofiber', name: 'JioFiber router', match: /jio|reliance/i, cls: 'isp',
    adminUrls: ['http://192.168.29.1', 'http://jiofiber.local.html'],
    app: 'MyJio app → JioFiber → Wi-Fi settings',
    bandSteps: [
      'Open the MyJio app → your JioFiber connection → Wi-Fi settings (or sign in at http://192.168.29.1 with the credentials on the router label).',
      'Under Wi-Fi, you can give the 2.4 GHz and 5 GHz networks different names (on some firmware, turn off "Band steering" first).',
      'Join each device to the network recommended below.',
    ],
    channelSteps: genericChannel,
    notes: 'JioFiber routers usually use the 192.168.29.x range.',
  },
  {
    id: 'airtel', name: 'Airtel Xstream Fiber router', match: /airtel|bharti/i, cls: 'isp',
    adminUrls: ['http://192.168.1.1'],
    app: 'Airtel Thanks app → Xstream Fiber → Manage Wi-Fi',
    bandSteps: [
      'Open the Airtel Thanks app → Xstream Fiber → Manage Wi-Fi, or sign in at http://192.168.1.1 (credentials on the router label).',
      'Look for "Band steering" / "Smart Wi-Fi" under WLAN settings. Turn it off to name the 2.4 GHz and 5 GHz networks separately.',
      'Join each device to the network recommended below.',
    ],
    channelSteps: genericChannel,
  },
  {
    id: 'bsnl', name: 'BSNL / Bharat Fibre ONT', match: /bsnl|bharat sanchar/i, cls: 'isp',
    adminUrls: ['http://192.168.1.1'],
    bandSteps: genericBand, channelSteps: genericChannel,
    notes: 'Bharat Fibre units vary by local franchise (Syrotech, Nokia, Digisol, Fiberhome…). Check the label for the admin address.',
  },
  {
    id: 'act', name: 'ACT Fibernet router', match: /atria|act fibernet|beam telecom/i, cls: 'isp',
    adminUrls: ['http://192.168.0.1', 'http://192.168.1.1'], bandSteps: genericBand, channelSteps: genericChannel,
  },
  { id: 'tplink', name: 'TP-Link', match: /tp-?link|mercusys/i, cls: 'budget', adminUrls: ['http://tplinkwifi.net', 'http://192.168.0.1'], app: 'TP-Link Tether / Deco app', bandSteps: ['Open tplinkwifi.net (or the Tether app) and sign in.', 'Advanced → Wireless → Wireless Settings. Turn off "Smart Connect" to name each band separately.', 'Join each device to the network recommended below.'], channelSteps: genericChannel },
  { id: 'dlink', name: 'D-Link', match: /d-link/i, cls: 'budget', adminUrls: ['http://192.168.0.1'], bandSteps: genericBand, channelSteps: genericChannel },
  { id: 'netgear', name: 'Netgear', match: /netgear/i, cls: 'midrange', adminUrls: ['http://routerlogin.net'], app: 'Nighthawk / Orbi app', bandSteps: genericBand, channelSteps: genericChannel },
  { id: 'asus', name: 'ASUS', match: /asus/i, cls: 'midrange', adminUrls: ['http://router.asus.com', 'http://192.168.50.1'], app: 'ASUS Router app', bandSteps: ['Open router.asus.com and sign in.', 'Wireless → General. Turn off "Smart Connect" to name each band separately.', 'Join each device to the network recommended below.'], channelSteps: genericChannel, notes: 'Many ASUS routers support Adaptive QoS, which fixes lag under load (bufferbloat).' },
  { id: 'tenda', name: 'Tenda', match: /tenda/i, cls: 'budget', adminUrls: ['http://tendawifi.com', 'http://192.168.0.1'], bandSteps: genericBand, channelSteps: genericChannel },
  { id: 'xiaomi', name: 'Xiaomi / Mi router', match: /xiaomi/i, cls: 'budget', adminUrls: ['http://192.168.31.1'], app: 'Mi Wi-Fi app', bandSteps: genericBand, channelSteps: genericChannel },
  { id: 'ont', name: 'Fibre ONT router (ISP-supplied)', match: /huawei|zte|nokia|sagemcom|sercomm|fiberhome|syrotech|alphion|genexis|digisol|netlink|gongjin|v-?sol|c-data|bdcom/i, cls: 'isp', adminUrls: ['http://192.168.1.1', 'http://192.168.100.1'], bandSteps: genericBand, channelSteps: genericChannel, notes: 'These are usually supplied by your ISP; some settings may be locked.' },
  { id: 'mesh', name: 'Mesh system', match: /eero|deco|orbi|google|nest/i, cls: 'mesh', adminUrls: [], app: "The manufacturer's app", bandSteps: ['Mesh systems manage bands automatically and usually do not allow splitting them.', 'For a 2.4 GHz-only gadget, use the app\'s "IoT network" or "pause 5 GHz while pairing" option if it has one.'], channelSteps: ['Mesh systems pick channels automatically. Restarting the main node makes them rescan.'] },
];

export function identifyRouter(vendor: string | null, isp: string | undefined, gatewayIp?: string): RouterInfo | null {
  const hay = `${vendor ?? ''} ${isp ?? ''}`;
  if (gatewayIp?.startsWith('192.168.29.')) return ROUTERS[0];
  // ISP match first: ISP routers are rebadged, so the MAC vendor alone says "ZTE" when it is really JioFiber.
  const byIsp = isp ? ROUTERS.find((r) => r.cls === 'isp' && r.match.test(isp)) : undefined;
  if (byIsp && (!vendor || /zte|huawei|nokia|sercomm|sagemcom|fiberhome|syrotech|alphion|genexis|digisol|netlink|gongjin|jio|airtel/i.test(vendor))) return byIsp;
  if (!hay.trim()) return null;
  return ROUTERS.find((r) => r.match.test(vendor ?? '')) ?? byIsp ?? null;
}

export const GENERIC_ROUTER: RouterInfo = {
  id: 'generic', name: 'Your router', match: /.^/, cls: 'isp', adminUrls: ['http://192.168.1.1', 'http://192.168.0.1'], bandSteps: genericBand, channelSteps: genericChannel,
};
