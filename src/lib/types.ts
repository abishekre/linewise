import type { LatencyStats, Sample } from './engine/speed';

export type ConnKind = 'wifi' | 'cellular' | 'ethernet' | 'unknown';
export type Profile = 'gamer' | 'wfh' | 'creator' | 'household' | 'light';

export interface NetMeta {
  ip?: string;
  ipv6?: string | null;
  isp?: string;
  asn?: string;
  city?: string;
  region?: string;
  country?: string;
  colo?: string;
  http?: string;
  tls?: string;
  warp?: boolean;
  hostname?: string;
  timezoneMismatch?: boolean;
}

/** What we persist for every test. Samples are kept downsampled so history stays small. */
export interface TestRecord {
  id: string;
  at: number;
  conn: ConnKind;
  label?: string; // room name, "near router", etc.
  down: number;
  up: number | null;
  idle: number;
  jitter: number;
  loadedDown: number | null;
  loadedUp: number | null;
  peakDown: number;
  peakUp: number | null;
  bytesUsed: number;
  isp?: string;
  asn?: string;
  city?: string;
  colo?: string;
  downSamples?: Sample[];
  upSamples?: Sample[];
  latency?: LatencyStats;
  source: 'cloudflare' | 'mlab' | 'quick';
}

export interface PlanInfo {
  isp: string;
  down: number | null;
  up: number | null;
  priceMonthly: number | null; // ₹
}

export interface DeviceEntry {
  id: string;
  type: string; // key in DEVICE_TYPES
  count: number;
  activity: string; // key in ACTIVITIES
  name?: string;
}

export interface RoomRecord {
  id: string;
  name: string;
  at: number;
  down: number;
  idle: number;
  jitter: number;
  loaded: number | null;
}

export interface NetDevice {
  ip: string;
  mac: string;
  vendor?: string;
  randomized: boolean;
  isGateway?: boolean;
  name?: string;
  kind?: string; // guessed category key
}
