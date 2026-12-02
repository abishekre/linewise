// Stability probe loop: a tiny request every 500 ms for minutes on end.
// A probe with no answer within the timeout counts as failed. That is the browser's view of
// packet loss, and it needs no relay server. Probes go to Cloudflare's speed endpoint
// (bytes=0), so each costs a few hundred bytes: a 30-minute run uses well under 2 MB.
//
// Honesty rule: browsers throttle background tabs, so while the page is hidden we pause and
// record a gap instead of producing fake "failures".

import { CF, rttOf } from './speed';
import type { Gap, Probe } from '../analysis/stability';

export interface StabilityRunOpts {
  /** active (visible) time to run; 0 = until stopped */
  durationMs: number;
  intervalMs?: number;
  timeoutMs?: number;
  base?: string;
  signal: AbortSignal;
  onProbe: (p: Probe) => void;
  onGap?: (g: Gap) => void;
  onTick?: (activeMs: number) => void;
}

const rnd = () => Math.random().toString(36).slice(2);

function anySignal(a: AbortSignal, ms: number): AbortSignal {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  const on = () => c.abort();
  a.addEventListener('abort', on, { once: true });
  c.signal.addEventListener('abort', () => {
    clearTimeout(t);
    a.removeEventListener('abort', on);
  });
  return c.signal;
}

/** One probe: round-trip in ms, null if no answer in time, 'skip' if it doesn't count (aborted, rate-limited). */
export async function probeOnce(base: string, timeoutMs: number, signal: AbortSignal): Promise<number | null | 'skip'> {
  const url = `${base}/__down?bytes=0&r=${rnd()}`;
  const t0 = performance.now();
  const sig = anySignal(signal, timeoutMs);
  try {
    const res = await fetch(url, { cache: 'no-store', signal: sig });
    await res.arrayBuffer();
    if (!res.ok) return 'skip';
    const ms = rttOf(url, performance.now() - t0);
    if (performance.getEntriesByType('resource').length > 7000) performance.clearResourceTimings();
    return ms;
  } catch {
    return signal.aborted ? 'skip' : null;
  }
}

export function runStability(o: StabilityRunOpts): Promise<void> {
  const interval = o.intervalMs ?? 500;
  const timeout = o.timeoutMs ?? 2000;
  const base = o.base ?? CF;
  try {
    performance.clearResourceTimings();
    performance.setResourceTimingBufferSize(8000);
  } catch {}

  // Warm-up: the first request pays for DNS, TCP and TLS, which would read as a fake spike.
  return probeOnce(base, timeout * 2, o.signal).then(() => loop());

  function loop() {
    return new Promise<void>((resolve) => {
      const t0 = performance.now();
      let active = 0; // visible time elapsed
      let lastTick = t0;
      let hiddenAt: number | null = document.hidden ? t0 : null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let next = t0;
      const pending = new Set<Promise<unknown>>();

      let ended = false;
      const finish = async () => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', onVis);
        await Promise.race([Promise.allSettled([...pending]), new Promise((r) => setTimeout(r, timeout + 100))]);
        resolve();
      };

      const fire = () => {
        if (ended) return;
        const now = performance.now();
        if (hiddenAt == null) active += now - lastTick;
        lastTick = now;
        o.onTick?.(active);
        if (o.signal.aborted || (o.durationMs > 0 && active >= o.durationMs)) return void finish();
        if (hiddenAt == null) {
          const t = now - t0;
          const p = probeOnce(base, timeout, o.signal).then((ms) => {
            if (ms !== 'skip') o.onProbe({ t, ms });
          });
          pending.add(p);
          p.finally(() => pending.delete(p));
        }
        // Self-correcting schedule so probes stay on a steady beat.
        next += interval;
        timer = setTimeout(fire, Math.max(0, next - performance.now()));
      };

      const onVis = () => {
        const now = performance.now();
        if (document.hidden) {
          if (hiddenAt == null) {
            active += now - lastTick;
            lastTick = now;
            hiddenAt = now;
          }
        } else if (hiddenAt != null) {
          o.onGap?.({ t: hiddenAt - t0, dur: now - hiddenAt });
          hiddenAt = null;
          lastTick = now;
          next = now;
          clearTimeout(timer);
          fire();
        }
      };
      document.addEventListener('visibilitychange', onVis);
      o.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        void finish();
      }, { once: true });
      fire();
    });
  }
}
