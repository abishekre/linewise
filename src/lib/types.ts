import type { LatencyStats, Sample } from './engine/speed';
import type { Column, Drop } from './analysis/stability';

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
  /** how it was measured, shown next to the result */
  method?: { warmDownMs: number; warmUpMs: number; durDownMs: number; durUpMs: number; streamsDown: number; streamsUp: number; saver: boolean; long: boolean };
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

/** A finished stability run, kept small: summary figures plus a binned timeline for the chart. */
export interface StabilityRecord {
  id: string;
  at: number;
  conn: ConnKind;
  durationMs: number;
  intervalMs: number;
  probes: number;
  score: number;
  lossPct: number;
  drops: Drop[];
  median: number;
  jitter: number;
  spikes: number;
  spikeAt: number;
  highestMs: number | null;
  highestT: number | null;
  longestStableMs: number;
  /** wall-clock span of the run, including paused gaps */
  spanMs: number;
  gaps: { t: number; dur: number }[];
  cols: Column[];
}
