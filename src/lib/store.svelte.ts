import { get, set } from 'idb-keyval';
import type { WifiScan } from './parsers/wifi';
import type { ConnKind, DeviceEntry, NetDevice, NetMeta, PlanInfo, Profile, RoomRecord, StabilityRecord, TestRecord } from './types';

interface Persisted {
  profile: Profile;
  history: TestRecord[];
  devices: DeviceEntry[];
  plan: PlanInfo;
  rooms: RoomRecord[];
  wifi: WifiScan | null;
  wifiAt: number | null;
  lan: NetDevice[];
  lanAt: number | null;
  connOverride: ConnKind | null;
  /** the network (ASN, or IP on mixed networks) the override was given for */
  connKey: string | null;
  theme: 'system' | 'dark' | 'light';
  stability: StabilityRecord[];
  /** result card: evidence expanded by default (remembered) */
  showEvidence: boolean;
  /** the first-run "what do you use it for" question has been answered */
  profileSet: boolean;
  /** longer test for a firmer number (power users) */
  longTest: boolean;
  /** start every test in data-saver mode */
  saverDefault: boolean;
}

const DEFAULTS: Persisted = {
  profile: 'household',
  history: [],
  devices: [],
  plan: { isp: '', down: null, up: null, priceMonthly: null },
  rooms: [],
  wifi: null,
  wifiAt: null,
  lan: [],
  lanAt: null,
  connOverride: null,
  connKey: null,
  theme: 'system',
  stability: [],
  showEvidence: false,
  profileSet: false,
  longTest: false,
  saverDefault: false,
};

const KEY = 'linewise:v1';

export const app = $state<Persisted & { ready: boolean; meta: NetMeta | null }>({ ...structuredClone(DEFAULTS), ready: false, meta: null });

let timer: ReturnType<typeof setTimeout> | undefined;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const { ready, meta, ...rest } = $state.snapshot(app);
    set(KEY, rest).catch(() => {});
  }, 250);
}

export async function load() {
  try {
    const saved = (await get(KEY)) as Partial<Persisted> | undefined;
    if (saved) Object.assign(app, { ...DEFAULTS, ...saved });
  } catch {}
  importLite();
  app.ready = true;
}

/** A test run on the lite page lands in history the first time the full app opens. */
function importLite() {
  try {
    const raw = localStorage.getItem('lw:pending');
    if (!raw) return;
    localStorage.removeItem('lw:pending');
    const p = JSON.parse(raw);
    if (app.history.some((h) => Math.abs(h.at - p.at) < 1000)) return;
    addRecord({ id: uid(), at: p.at, conn: 'unknown', down: p.down, up: p.up, idle: p.idle, jitter: p.jitter, loadedDown: p.loadedDown, loadedUp: p.loadedUp, peakDown: p.peakDown, peakUp: p.peakUp, bytesUsed: p.bytesUsed, source: 'cloudflare', label: 'Lite page' });
  } catch {}
}

export function addRecord(r: TestRecord) {
  app.history = [r, ...app.history].slice(0, 300);
  save();
}

export function addStability(r: StabilityRecord) {
  app.stability = [r, ...app.stability].slice(0, 40);
  save();
}

export function removeRecord(id: string) {
  app.history = app.history.filter((h) => h.id !== id);
  save();
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function exportData() {
  const { ready, meta, ...rest } = $state.snapshot(app);
  return JSON.stringify({ app: 'linewise', version: 1, exportedAt: new Date().toISOString(), ...rest }, null, 2);
}

export function importData(json: string) {
  const d = JSON.parse(json);
  if (d.app !== 'linewise') throw new Error('Not a Linewise export');
  const { app: _a, version: _v, exportedAt: _e, ...rest } = d;
  Object.assign(app, { ...DEFAULTS, ...rest });
  save();
}

export function resetAll() {
  Object.assign(app, structuredClone(DEFAULTS));
  save();
}
