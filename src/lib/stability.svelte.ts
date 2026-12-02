// Live stability-run state. Lives outside components (like the speed runner) so switching
// screens doesn't stop a 30-minute run.

import { runStability } from './engine/stability';
import { analyzeStability, columns, type Gap, type Probe, type StabilityStats } from './analysis/stability';
import { addStability, uid } from './store.svelte';
import { detectedConn } from './runner.svelte';
import type { StabilityRecord } from './types';
import { scoreLevel } from './analysis/grade';

export const INTERVAL = 500;

/** Probes are kept in a plain array (thousands of them); `stab.n` is the reactive signal. */
export const probes: Probe[] = [];
export const gaps: Gap[] = [];

export const stab = $state({
  state: 'idle' as 'idle' | 'running' | 'done',
  durationMs: 60_000,
  n: 0,
  activeMs: 0,
  last: null as number | null,
  /** set when the page was hidden mid-run, so the UI can explain the pause */
  pausedMs: 0,
  wakeLock: false,
  record: null as StabilityRecord | null,
});

let ctrl: AbortController | null = null;
let lock: any = null;

async function acquireWake() {
  try {
    lock = await (navigator as any).wakeLock?.request('screen');
    stab.wakeLock = !!lock;
    lock?.addEventListener?.('release', () => (stab.wakeLock = false));
  } catch {
    stab.wakeLock = false;
  }
}
// The browser drops the wake lock whenever the page is hidden; take it back on return.
const onVisible = () => {
  if (!document.hidden && stab.state === 'running' && (!lock || lock.released)) acquireWake();
};

export const stabRunning = () => stab.state === 'running';

/** Analysis of whatever has been collected so far (live or final). */
export function liveStats(): StabilityStats {
  void stab.n;
  return analyzeStability(probes, { intervalMs: INTERVAL });
}

export function stopStability() {
  ctrl?.abort();
}

export async function startStability(durationMs: number): Promise<StabilityRecord | null> {
  if (stab.state === 'running') return null;
  ctrl = new AbortController();
  probes.length = 0;
  gaps.length = 0;
  Object.assign(stab, { state: 'running', durationMs, n: 0, activeMs: 0, last: null, pausedMs: 0, record: null });
  const at = Date.now();
  await acquireWake();
  document.addEventListener('visibilitychange', onVisible);
  navigator.vibrate?.(8);

  await runStability({
    durationMs,
    intervalMs: INTERVAL,
    signal: ctrl.signal,
    onProbe: (p) => {
      // Keep time order even when a slow probe resolves after a faster later one.
      let i = probes.length;
      while (i > 0 && probes[i - 1].t > p.t) i--;
      probes.splice(i, 0, p);
      stab.last = p.ms;
      stab.n++;
    },
    onGap: (g) => {
      gaps.push(g);
      stab.pausedMs += g.dur;
    },
    onTick: (a) => (stab.activeMs = a),
  });

  document.removeEventListener('visibilitychange', onVisible);
  try {
    await lock?.release();
  } catch {}
  lock = null;
  stab.wakeLock = false;
  ctrl = null;

  if (probes.length < 10) {
    stab.state = 'idle';
    return null;
  }
  const s = analyzeStability(probes, { intervalMs: INTERVAL });
  const spanMs = (probes.at(-1)?.t ?? 0) + INTERVAL;
  const rec: StabilityRecord = {
    id: uid(),
    at,
    conn: detectedConn(),
    durationMs: s.durationMs,
    intervalMs: INTERVAL,
    probes: s.probes,
    score: s.score,
    lossPct: s.lossPct,
    drops: s.drops,
    median: s.median,
    jitter: s.jitter,
    spikes: s.spikes,
    spikeAt: s.spikeAt,
    highestMs: s.highest?.ms ?? null,
    highestT: s.highest?.t ?? null,
    longestStableMs: s.longestStableMs,
    spanMs,
    gaps: [...gaps],
    cols: columns(probes, spanMs, Math.min(240, probes.length)),
  };
  stab.record = rec;
  addStability(rec);
  stab.state = 'done';
  navigator.vibrate?.([10, 40, 10]);
  return rec;
}

/** Rebuild the figures the UI needs from a saved record (after a reload, probes are gone). */
export function toStats(r: StabilityRecord): StabilityStats {
  const ok = Math.round(r.probes * (1 - r.lossPct / 100));
  return {
    probes: r.probes,
    ok,
    failed: r.probes - ok,
    lossPct: r.lossPct,
    median: r.median,
    min: NaN,
    max: r.highestMs ?? NaN,
    p95: NaN,
    jitter: r.jitter,
    spikes: r.spikes,
    spikePct: ok ? (r.spikes / ok) * 100 : 0,
    spikeAt: r.spikeAt,
    highest: r.highestMs != null ? { t: r.highestT ?? 0, ms: r.highestMs } : null,
    drops: r.drops,
    longestDrop: r.drops.reduce((m, d) => Math.max(m, d.dur), 0),
    longestStableMs: r.longestStableMs,
    durationMs: r.durationMs,
    score: r.score,
    level: scoreLevel(r.score),
  };
}
