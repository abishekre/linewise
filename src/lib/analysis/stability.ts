// Stability over time: what a 12-second speed test can't see.
// Input is a series of small probes sent on a fixed interval. A probe that gets no answer within
// the timeout is "failed": the browser's view of packet loss. Several failures in a row is a
// "drop": the moment a call freezes or a game disconnects.

import { logScore, scoreLevel, type Level } from './grade';

export interface Probe {
  /** ms since the run started */
  t: number;
  /** round-trip in ms, or null if the probe failed */
  ms: number | null;
}

/** A stretch the browser paused us (tab in background). Excluded from every figure. */
export interface Gap {
  t: number;
  dur: number;
}

export interface StabilityOpts {
  intervalMs: number;
  /** consecutive failures that count as a drop */
  dropAfter?: number;
}

export interface Drop {
  t: number;
  dur: number;
}

export interface StabilityStats {
  probes: number;
  ok: number;
  failed: number;
  lossPct: number;
  median: number;
  min: number;
  max: number;
  p95: number;
  jitter: number;
  spikes: number;
  spikePct: number;
  /** a ping counts as a spike above this */
  spikeAt: number;
  highest: Probe | null;
  drops: Drop[];
  longestDrop: number;
  longestStableMs: number;
  durationMs: number;
  score: number;
  level: Level;
}

const quant = (sorted: number[], p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1) + 0.5))];

export function analyzeStability(probes: Probe[], o: StabilityOpts): StabilityStats {
  const dropAfter = o.dropAfter ?? 3;
  const okMs = probes.filter((p) => p.ms != null).map((p) => p.ms!) as number[];
  const sorted = [...okMs].sort((a, b) => a - b);
  const median = sorted.length ? quant(sorted, 0.5) : NaN;
  let jit = 0;
  let pairs = 0;
  for (let i = 1; i < probes.length; i++) {
    const a = probes[i - 1].ms;
    const b = probes[i].ms;
    if (a != null && b != null) {
      jit += Math.abs(b - a);
      pairs++;
    }
  }
  const jitter = pairs ? jit / pairs : 0;
  // A spike is a ping you would feel: well above typical, not just noise.
  const spikeAt = Number.isFinite(median) ? median + Math.max(40, median) : Infinity;

  let spikes = 0;
  let highest: Probe | null = null;
  const drops: Drop[] = [];
  let failRun: Probe[] = [];
  let stableStart: number | null = null;
  let longestStableMs = 0;
  const closeStable = (end: number) => {
    if (stableStart != null) longestStableMs = Math.max(longestStableMs, end - stableStart);
    stableStart = null;
  };
  const closeFail = () => {
    if (failRun.length >= dropAfter) drops.push({ t: failRun[0].t, dur: failRun.length * o.intervalMs });
    failRun = [];
  };

  for (const p of probes) {
    if (p.ms == null) {
      failRun.push(p);
      closeStable(p.t);
      continue;
    }
    closeFail();
    if (!highest || p.ms > highest.ms!) highest = p;
    if (p.ms > spikeAt) {
      spikes++;
      closeStable(p.t);
    } else if (stableStart == null) stableStart = p.t;
  }
  closeFail();
  const last = probes.at(-1);
  closeStable(last ? last.t + o.intervalMs : 0);

  const failed = probes.length - okMs.length;
  const lossPct = probes.length ? (failed / probes.length) * 100 : 0;
  const spikePct = okMs.length ? (spikes / okMs.length) * 100 : 0;
  const durationMs = probes.length ? probes.length * o.intervalMs : 0;

  // Score: start from perfect and take away for what people feel most.
  const loss = 1 - logScore(Math.max(lossPct, 0.01), 0.1, 10); // 0 at ≤0.1 %, 1 at ≥10 %
  const dropPen = Math.min(1, drops.length / 3);
  const jit01 = 1 - logScore(Math.max(jitter, 0.5), 3, 60);
  const spike01 = 1 - logScore(Math.max(spikePct, 0.01), 0.5, 20);
  const lat01 = 1 - logScore(Number.isFinite(median) ? median : 999, 30, 300);
  const score = probes.length
    ? Math.round(100 * (1 - (0.3 * loss + 0.25 * dropPen + 0.2 * jit01 + 0.15 * spike01 + 0.1 * lat01)))
    : 0;

  return {
    probes: probes.length,
    ok: okMs.length,
    failed,
    lossPct,
    median,
    min: sorted[0] ?? NaN,
    max: sorted.at(-1) ?? NaN,
    p95: sorted.length ? quant(sorted, 0.95) : NaN,
    jitter,
    spikes,
    spikePct,
    spikeAt,
    highest,
    drops,
    longestDrop: drops.reduce((m, d) => Math.max(m, d.dur), 0),
    longestStableMs,
    durationMs,
    score,
    level: scoreLevel(score),
  };
}

export interface Suitability {
  id: 'gaming' | 'calls' | 'streaming' | 'work' | 'cloud';
  label: string;
  level: Level;
  why: string;
}

const lvl = (bad: boolean, poor: boolean, ok: boolean, good: boolean): Level => (bad ? 'bad' : poor ? 'poor' : ok ? 'ok' : good ? 'good' : 'great');

/** How each activity would have felt during this run. */
export function suitability(s: StabilityStats): Suitability[] {
  const d = s.drops.length;
  const L = s.lossPct;
  const gaming = lvl(d > 1 || L > 5 || s.median > 150, d > 0 || L > 2 || s.jitter > 30 || s.spikePct > 5, L > 0.5 || s.jitter > 15 || s.spikePct > 2 || s.median > 70, L > 0 || s.jitter > 6 || s.spikePct > 0.5 || s.median > 35);
  const calls = lvl(d > 2 || L > 8, d > 0 || L > 3 || s.jitter > 40, L > 1 || s.jitter > 25 || s.spikePct > 5, L > 0.2 || s.jitter > 12 || s.spikePct > 1);
  const streaming = lvl(d > 3 || L > 15, s.longestDrop > 8000 || L > 8, d > 1 || L > 4, d > 0 || L > 1);
  const work = lvl(d > 2 || L > 8, d > 0 || L > 3, L > 1 || s.jitter > 30, L > 0.2 || s.jitter > 15);
  const cloud = lvl(d > 0 || L > 3 || s.median > 100, L > 1 || s.jitter > 15 || s.spikePct > 3 || s.median > 60, L > 0.2 || s.jitter > 8 || s.spikePct > 1 || s.median > 40, s.jitter > 4 || s.spikePct > 0.3 || s.median > 25);

  const why = {
    gaming: d ? `${d} drop${d > 1 ? 's' : ''} would have disconnected or frozen a match.` : s.spikes ? `${s.spikes} lag spike${s.spikes > 1 ? 's' : ''} above ${Math.round(s.spikeAt)} ms.` : `Ping held around ${Math.round(s.median)} ms.`,
    calls: d ? `Calls would have frozen ${d} time${d > 1 ? 's' : ''}.` : L > 1 ? `${L.toFixed(1)}% of probes were lost: expect choppy audio.` : 'No freezes or lost audio expected.',
    streaming: d > 1 ? 'Long drops can outlast the video buffer.' : 'Video buffers smooth over short hiccups.',
    work: d ? 'Remote desktop and VPN sessions may disconnect.' : 'Steady enough for VPN, remote desktop and uploads.',
    cloud: s.median > 60 ? `${Math.round(s.median)} ms is too far for responsive cloud gaming.` : s.jitter > 8 ? `Jitter of ${s.jitter.toFixed(0)} ms shows as stutter in cloud games.` : 'Smooth enough for cloud gaming.',
  };
  return [
    { id: 'gaming', label: 'Online gaming', level: gaming, why: why.gaming },
    { id: 'calls', label: 'Video calls', level: calls, why: why.calls },
    { id: 'streaming', label: 'Streaming', level: streaming, why: why.streaming },
    { id: 'work', label: 'Remote work', level: work, why: why.work },
    { id: 'cloud', label: 'Cloud gaming', level: cloud, why: why.cloud },
  ];
}

export interface Finding {
  severity: 'fix' | 'tip' | 'good';
  title: string;
  body: string;
}

/** Diagnosis that always cites the evidence behind it. */
export function diagnose(s: StabilityStats, ctx: { conn?: 'wifi' | 'cellular' | 'ethernet' | 'unknown' } = {}): Finding[] {
  const out: Finding[] = [];
  const wifi = ctx.conn === 'wifi';
  const secs = (ms: number) => `${Math.round(ms / 1000)} s`;
  if (s.drops.length) {
    out.push({
      severity: 'fix',
      title: `${s.drops.length} drop${s.drops.length > 1 ? 's' : ''}, the longest ${secs(s.longestDrop)}`,
      body: wifi
        ? 'The connection stopped answering completely. On Wi-Fi this is usually the device losing the router (weak signal, interference or roaming between bands). Test the same spot with a cable or closer to the router: if the drops disappear, it is the Wi-Fi, not your ISP.'
        : 'The connection stopped answering completely. On a cable or mobile data this points at the line or the ISP. Note the times and run this again; repeated drops are strong evidence for a complaint.',
    });
  }
  if (s.lossPct >= 1) {
    out.push({
      severity: s.lossPct >= 3 ? 'fix' : 'tip',
      title: `${s.lossPct.toFixed(1)}% of probes got no answer`,
      body: 'Lost requests show up as robotic audio in calls and rubber-banding in games. Anything above 1% is noticeable.' + (wifi ? ' Try 5 GHz or move closer to the router.' : ''),
    });
  }
  if (s.spikePct >= 2) {
    out.push({
      severity: s.spikePct >= 5 ? 'fix' : 'tip',
      title: `${s.spikes} lag spike${s.spikes > 1 ? 's' : ''} (${s.spikePct.toFixed(1)}% of the time)`,
      body: `Pings jumped above ${Math.round(s.spikeAt)} ms, against a typical ${Math.round(s.median)} ms. Spikes that come and go usually mean someone else on the network is downloading, or Wi-Fi interference. If they line up with busy hours, the ISP is congested.`,
    });
  }
  if (s.jitter >= 15) {
    out.push({
      severity: 'tip',
      title: `Ping wobbles by ±${Math.round(s.jitter)} ms`,
      body: wifi ? 'High jitter on Wi-Fi is usually interference. A cable or the 5 GHz band typically fixes it.' : 'High jitter on a wired line points to congestion upstream. Test again at another time of day.',
    });
  }
  if (!out.length) {
    out.push({
      severity: 'good',
      title: 'Rock steady',
      body: `Every probe answered, with no drops and ping holding near ${Math.round(s.median)} ms (±${s.jitter.toFixed(1)} ms). If something still feels wrong, it's likely the app or service, not your connection.`,
    });
  }
  return out;
}

/** Downsample a long probe series to `n` columns for drawing: worst ping, any failure, gaps. */
export interface Column {
  t0: number;
  t1: number;
  max: number | null;
  med: number | null;
  failed: number;
  count: number;
}
export function columns(probes: Probe[], totalMs: number, n: number): Column[] {
  const cols: Column[] = Array.from({ length: n }, (_, i) => ({ t0: (i * totalMs) / n, t1: ((i + 1) * totalMs) / n, max: null, med: null, failed: 0, count: 0 }));
  const bucket: number[][] = Array.from({ length: n }, () => []);
  for (const p of probes) {
    const i = Math.min(n - 1, Math.max(0, Math.floor((p.t / totalMs) * n)));
    cols[i].count++;
    if (p.ms == null) cols[i].failed++;
    else {
      bucket[i].push(p.ms);
      cols[i].max = Math.max(cols[i].max ?? 0, p.ms);
    }
  }
  bucket.forEach((b, i) => {
    if (b.length) cols[i].med = [...b].sort((x, y) => x - y)[b.length >> 1];
  });
  return cols;
}

/** "m:ss" (or "h:mm:ss") for elapsed time. */
export function fmtClock(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

/** One sentence for the top of the result. */
export function stabilityHeadline(s: StabilityStats): string {
  const mins = s.durationMs >= 90_000 ? `${Math.round(s.durationMs / 60000)} minutes` : `${Math.round(s.durationMs / 1000)} seconds`;
  if (s.drops.length) return `Unstable: the connection dropped ${s.drops.length} time${s.drops.length > 1 ? 's' : ''} in ${mins}.`;
  if (s.lossPct >= 1) return `Mostly up, but ${s.lossPct.toFixed(1)}% of requests got no answer: expect glitches in calls and games.`;
  if (s.spikePct >= 2) return `Connected throughout, with ${s.spikes} lag spike${s.spikes > 1 ? 's' : ''} in ${mins}.`;
  if (s.jitter >= 15) return `No drops, but ping wobbled by ±${Math.round(s.jitter)} ms.`;
  return `Rock steady for ${mins}: every request answered, ping held near ${Math.round(s.median)} ms.`;
}
