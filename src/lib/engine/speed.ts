// Time-based, multi-stream speed engine against Cloudflare's public speed endpoints.
// Dependency-free on purpose: the 14 KB lite page bundles this same file.
//
// Method (similar to fast.com / Ookla):
//  - Idle latency: sequential 0-byte GETs, server time removed via Resource Timing.
//  - Download: N parallel streamed GETs, bytes counted as they arrive, sampled every 200 ms.
//  - Upload:   N parallel XHR POSTs, bytes counted from upload progress events.
//  - Loaded latency: 0-byte pings fired *during* download/upload (bufferbloat).
//  - Headline speed = bytes moved after the warm-up window / time after warm-up.

export const CF = 'https://speed.cloudflare.com';

export type Phase = 'idle' | 'latency' | 'download' | 'upload' | 'done' | 'error';

export interface Sample {
  t: number; // ms since phase start
  mbps: number;
}

export interface LatencyStats {
  samples: number[];
  median: number;
  min: number;
  p90: number;
  jitter: number; // mean absolute difference between consecutive pings
}

export interface DirectionResult {
  mbps: number; // sustained, after warm-up
  peak: number; // best 1 s window
  bytes: number;
  durationMs: number;
  /** the warm-up window (ms from phase start) that is excluded from the headline number */
  warmMs: number;
  streams: number;
  samples: Sample[];
  loaded: LatencyStats | null;
}

export interface SpeedResult {
  startedAt: number;
  latency: LatencyStats;
  download: DirectionResult;
  upload: DirectionResult | null;
  bytesUsed: number;
  server: string;
}

export interface EngineOptions {
  /** Hard cap on total data (bytes). Mobile-data friendly mode sets this low. */
  maxBytes?: number;
  downloadMs?: number;
  uploadMs?: number;
  skipUpload?: boolean;
  signal?: AbortSignal;
  onPhase?: (p: Phase) => void;
  onSample?: (dir: 'download' | 'upload', s: Sample, live: number) => void;
  onPing?: (ms: number, phase: Phase) => void;
  base?: string;
  /** don't stop early on a steady line before this many ms (longer, firmer tests) */
  minMs?: number;
}

const now = () => performance.now();
const rnd = () => Math.random().toString(36).slice(2);

export function stats(arr: number[]): LatencyStats {
  const s = arr.filter((x) => Number.isFinite(x) && x >= 0);
  if (!s.length) return { samples: [], median: NaN, min: NaN, p90: NaN, jitter: NaN };
  const sorted = [...s].sort((a, b) => a - b);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1) + 0.5))];
  let j = 0;
  for (let i = 1; i < s.length; i++) j += Math.abs(s[i] - s[i - 1]);
  return {
    samples: s,
    median: q(0.5),
    min: sorted[0],
    p90: q(0.9),
    jitter: s.length > 1 ? j / (s.length - 1) : 0,
  };
}

/** Network round-trip of a finished request: Resource Timing minus the server's own processing time. */
export function rttOf(url: string, wall: number): number {
  const e = performance.getEntriesByName(url).pop() as PerformanceResourceTiming | undefined;
  let rtt = wall;
  if (e && e.responseStart > 0 && e.requestStart > 0) rtt = e.responseStart - e.requestStart;
  // Subtract server processing time. Cloudflare reports it as Server-Timing cfSpeedEdge + cfSpeedWorker
  // (~25 ms combined); leaving it in overstates ping by that much. Same rule as Cloudflare's own client.
  const st = (e as any)?.serverTiming as { name: string; duration: number }[] | undefined;
  const req = st?.find((x) => /^cfReq(uest)?Dur(ation)?$/i.test(x.name))?.duration;
  const srv = req ?? (st ?? []).filter((x) => /^cfSpeed/i.test(x.name)).reduce((s, x) => s + x.duration, 0);
  if (srv > 0 && rtt - srv > 0.5) rtt -= srv;
  return Math.max(0.1, rtt);
}

/** One round-trip. Uses Resource Timing (server sends Timing-Allow-Origin) so DNS/TLS/queueing in the browser is excluded. */
export async function ping(base = CF, signal?: AbortSignal): Promise<number> {
  const url = `${base}/__down?bytes=0&r=${rnd()}`;
  const t0 = now();
  const res = await fetch(url, { cache: 'no-store', signal });
  await res.arrayBuffer();
  return rttOf(url, now() - t0);
}

export async function measureLatency(n: number, base = CF, signal?: AbortSignal, onPing?: (ms: number) => void) {
  await ping(base, signal).catch(() => {}); // warm the connection; first request pays for TLS
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (signal?.aborted) break;
    const ms = await ping(base, signal);
    out.push(ms);
    onPing?.(ms);
  }
  return stats(out);
}

/** Pings on an interval until stopped; used to measure latency *under load*. */
function loadedPinger(base: string, signal: AbortSignal, onPing?: (ms: number) => void) {
  const out: number[] = [];
  let stop = false;
  const loop = (async () => {
    await sleep(600); // let the pipe fill first
    while (!stop && !signal.aborted) {
      const t0 = now();
      try {
        const ms = await ping(base, signal);
        out.push(ms);
        onPing?.(ms);
      } catch {
        /* a dropped ping under load is itself a signal, but we don't count it as latency */
      }
      const wait = 350 - (now() - t0);
      if (wait > 0) await sleep(wait);
    }
  })();
  return {
    async end() {
      stop = true;
      await Promise.race([loop, sleep(1500)]);
      return out.length ? stats(out) : null;
    },
  };
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface Meter {
  bytes: number;
}

/** Samples a byte counter every 200 ms and decides when the measurement is stable. */
function sampler(meter: Meter, durationMs: number, maxBytes: number, onSample: (s: Sample, live: number) => void, minMs = 5000) {
  const samples: Sample[] = [];
  const t0 = now();
  let lastT = t0;
  let lastB = 0;
  let ema = 0;
  return new Promise<{ samples: Sample[]; warmT: number; warmB: number; endT: number; endB: number; warmMs: number }>((resolve) => {
    let warmT = 0;
    let warmB = 0;
    const iv = setInterval(() => {
      const t = now();
      const b = meter.bytes;
      const mbps = ((b - lastB) * 8) / ((t - lastT) / 1000) / 1e6;
      lastT = t;
      lastB = b;
      const el = t - t0;
      ema = ema === 0 ? mbps : ema * 0.7 + mbps * 0.3;
      const s = { t: el, mbps };
      samples.push(s);
      onSample(s, ema);
      // Warm-up: ignore the first 1.5 s or the first 20 % of the window (TCP slow start).
      if (!warmT && el > Math.max(1500, durationMs * 0.2)) {
        warmT = t;
        warmB = b;
      }
      const stable = warmT && el > minMs && isStable(samples);
      if (el >= durationMs || b >= maxBytes || stable) {
        clearInterval(iv);
        resolve({ samples, warmT: warmT || t0, warmB, endT: t, endB: b, warmMs: (warmT || t0) - t0 });
      }
    }, 200);
  });
}

/** Stable when the last 2 s average is within 4 % of the 2 s before it. Saves data on steady lines. */
function isStable(s: Sample[]) {
  if (s.length < 25) return false;
  const avg = (a: Sample[]) => a.reduce((x, y) => x + y.mbps, 0) / a.length;
  const a = avg(s.slice(-10));
  const b = avg(s.slice(-20, -10));
  return b > 0 && Math.abs(a - b) / b < 0.04;
}

function peakWindow(samples: Sample[]) {
  // Fewer than five samples (under a second): the best we can say is the average of what we have.
  if (samples.length < 5) return samples.length ? samples.reduce((x, y) => x + y.mbps, 0) / samples.length : 0;
  let best = 0;
  for (let i = 4; i < samples.length; i++) {
    const w = samples.slice(i - 4, i + 1);
    best = Math.max(best, w.reduce((x, y) => x + y.mbps, 0) / w.length);
  }
  return best;
}

export async function measureDownload(opts: {
  base?: string;
  streams: number;
  chunk: number;
  durationMs: number;
  maxBytes: number;
  signal: AbortSignal;
  onSample: (s: Sample, live: number) => void;
  onPing?: (ms: number) => void;
  minMs?: number;
}): Promise<DirectionResult> {
  const base = opts.base ?? CF;
  const meter: Meter = { bytes: 0 };
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  opts.signal.addEventListener('abort', abort);
  let done = false;

  const stream = async () => {
    while (!done) {
      try {
        const res = await fetch(`${base}/__down?bytes=${opts.chunk}&r=${rnd()}`, { cache: 'no-store', signal: ctrl.signal });
        const reader = res.body!.getReader();
        for (;;) {
          const { done: d, value } = await reader.read();
          if (d) break;
          meter.bytes += value.byteLength;
          if (done) {
            reader.cancel().catch(() => {});
            break;
          }
        }
      } catch {
        if (done || ctrl.signal.aborted) return;
        await sleep(200);
      }
    }
  };

  const pingCtrl = new AbortController();
  const pinger = loadedPinger(base, pingCtrl.signal, opts.onPing);
  const workers = Array.from({ length: opts.streams }, stream);
  const r = await sampler(meter, opts.durationMs, opts.maxBytes, opts.onSample, opts.minMs);
  done = true;
  ctrl.abort(); // stop the load first so no data is wasted while the pinger winds down
  const loaded = await pinger.end();
  pingCtrl.abort();
  opts.signal.removeEventListener('abort', abort);
  await Promise.allSettled(workers);
  const secs = (r.endT - r.warmT) / 1000;
  return {
    mbps: secs > 0 ? ((r.endB - r.warmB) * 8) / secs / 1e6 : 0,
    peak: peakWindow(r.samples),
    bytes: meter.bytes,
    durationMs: r.samples.at(-1)?.t ?? 0,
    warmMs: r.warmMs,
    streams: opts.streams,
    samples: r.samples,
    loaded,
  };
}

let payloadCache: Blob | null = null;
function payload(size: number) {
  if (payloadCache && payloadCache.size === size) return payloadCache;
  // Random bytes so no middlebox can compress the upload and flatter the result.
  const block = new Uint8Array(65536);
  crypto.getRandomValues(block);
  const parts: BlobPart[] = [];
  for (let n = 0; n < size; n += block.length) parts.push(block);
  payloadCache = new Blob(parts, { type: 'text/plain' }).slice(0, size, 'text/plain');
  return payloadCache;
}

export async function measureUpload(opts: {
  base?: string;
  streams: number;
  chunk: number;
  durationMs: number;
  maxBytes: number;
  signal: AbortSignal;
  onSample: (s: Sample, live: number) => void;
  onPing?: (ms: number) => void;
  minMs?: number;
}): Promise<DirectionResult> {
  const base = opts.base ?? CF;
  const meter: Meter = { bytes: 0 };
  const ctrl = new AbortController();
  const xhrs = new Set<XMLHttpRequest>();
  let done = false;
  const body = payload(opts.chunk);

  const stream = () =>
    new Promise<void>((resolve) => {
      const go = () => {
        if (done) return resolve();
        const x = new XMLHttpRequest();
        let sent = 0;
        xhrs.add(x);
        x.upload.onprogress = (e) => {
          meter.bytes += e.loaded - sent;
          sent = e.loaded;
        };
        x.onloadend = () => {
          xhrs.delete(x);
          go();
        };
        x.open('POST', `${base}/__up?r=${rnd()}`);
        x.send(body);
      };
      go();
    });

  const stopAll = () => {
    done = true;
    xhrs.forEach((x) => x.abort());
  };
  opts.signal.addEventListener('abort', stopAll);
  const pinger = loadedPinger(base, ctrl.signal, opts.onPing);
  const workers = Array.from({ length: opts.streams }, stream);
  const r = await sampler(meter, opts.durationMs, opts.maxBytes, opts.onSample, opts.minMs);
  stopAll();
  const loaded = await pinger.end();
  ctrl.abort();
  opts.signal.removeEventListener('abort', stopAll);
  await Promise.race([Promise.allSettled(workers), sleep(500)]);
  const secs = (r.endT - r.warmT) / 1000;
  return {
    mbps: secs > 0 ? ((r.endB - r.warmB) * 8) / secs / 1e6 : 0,
    peak: peakWindow(r.samples),
    bytes: meter.bytes,
    durationMs: r.samples.at(-1)?.t ?? 0,
    warmMs: r.warmMs,
    streams: opts.streams,
    samples: r.samples,
    loaded,
  };
}

/** Full sequence: latency -> download -> upload. Adapts stream count and chunk size to the line. */
export async function runSpeedTest(o: EngineOptions = {}): Promise<SpeedResult> {
  const base = o.base ?? CF;
  const signal = o.signal ?? new AbortController().signal;
  const maxBytes = o.maxBytes ?? 1.5e9;
  const startedAt = Date.now();
  // Each ping is looked up in the Resource Timing buffer; the default 250 entries fills up mid-test.
  performance.clearResourceTimings();
  performance.setResourceTimingBufferSize?.(4000);

  o.onPhase?.('latency');
  const latency = await measureLatency(14, base, signal, (ms) => o.onPing?.(ms, 'latency'));

  // Quick 1 MB probe to size the real test: slow lines get fewer, smaller streams (less data, less overshoot).
  const t0 = now();
  const probeUrl = `${base}/__down?bytes=1000000&r=${rnd()}`;
  const probe = await fetch(probeUrl, { cache: 'no-store', signal });
  await probe.arrayBuffer();
  const probeMbps = 8 / ((now() - t0) / 1000);
  const fast = probeMbps > 40;
  // HTTP/1.1 allows 6 connections per host. Leave one free so loaded-latency pings aren't queued
  // behind the load (that would fake bufferbloat). h2/h3 multiplex, so no limit there.
  const proto = (performance.getEntriesByName(probeUrl).pop() as PerformanceResourceTiming | undefined)?.nextHopProtocol ?? '';
  const maxStreams = /^h[23]/.test(proto) ? 6 : 4;

  o.onPhase?.('download');
  const downBudget = o.skipUpload ? maxBytes : maxBytes * 0.7;
  const download = await measureDownload({
    base,
    streams: Math.min(maxStreams, probeMbps < 5 ? 2 : fast ? 6 : 4),
    chunk: probeMbps < 5 ? 2e6 : fast ? 5e7 : 1e7,
    durationMs: o.downloadMs ?? 12000,
    maxBytes: downBudget,
    signal,
    onSample: (s, live) => o.onSample?.('download', s, live),
    onPing: (ms) => o.onPing?.(ms, 'download'),
    minMs: o.minMs,
  });

  let upload: DirectionResult | null = null;
  if (!o.skipUpload && !signal.aborted) {
    o.onPhase?.('upload');
    const upGuess = Math.max(1, download.mbps * 0.4);
    upload = await measureUpload({
      base,
      streams: upGuess < 5 ? 2 : 4,
      chunk: upGuess < 5 ? 1e6 : upGuess > 50 ? 1.6e7 : 4e6,
      durationMs: o.uploadMs ?? 10000,
      maxBytes: Math.max(4e6, maxBytes - download.bytes),
      signal,
      onSample: (s, live) => o.onSample?.('upload', s, live),
      onPing: (ms) => o.onPing?.(ms, 'upload'),
      minMs: o.minMs,
    });
  }

  o.onPhase?.('done');
  return {
    startedAt,
    latency,
    download,
    upload,
    bytesUsed: download.bytes + (upload?.bytes ?? 0),
    server: base,
  };
}

export const MB = 1e6;
