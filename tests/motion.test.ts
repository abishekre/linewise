import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { follow } from '../src/lib/motion/follow';
import { fmtLive } from '../src/lib/analysis/grade';

// Drive requestAnimationFrame by hand at 60 fps.
let clock = 0;
let queue: FrameRequestCallback[] = [];
beforeEach(() => {
  clock = 0;
  queue = [];
  vi.stubGlobal('performance', { now: () => clock });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => (queue.push(cb), queue.length));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

function frames(n: number) {
  for (let i = 0; i < n; i++) {
    clock += 1000 / 60;
    const q = queue;
    queue = [];
    q.forEach((cb) => cb(clock));
  }
}

describe('follow', () => {
  it('keeps moving between 200 ms samples instead of jumping then stalling', () => {
    const seen: number[] = [];
    const f = follow((v) => seen.push(v));
    // A climbing line: a new sample every 12 frames (200 ms).
    for (let k = 1; k <= 10; k++) {
      f.set(k * 10);
      frames(12);
    }
    const steps = seen.slice(1).map((v, i) => v - seen[i]).slice(24); // skip the first ramp-in
    expect(steps.every((s) => s > 0)).toBe(true); // never stalls, never goes backwards
    const max = Math.max(...steps);
    const min = Math.min(...steps);
    expect(max / min).toBeLessThan(3); // even pace, no burst-then-coast
  });

  it('never overshoots a target', () => {
    const seen: number[] = [];
    const f = follow((v) => seen.push(v));
    f.set(50);
    frames(120);
    expect(Math.max(...seen)).toBeLessThanOrEqual(50);
    expect(seen.at(-1)).toBe(50); // lands exactly, so the precise figure can be shown
  });

  it('jumps straight to the value with reduced motion', () => {
    const seen: number[] = [];
    follow((v) => seen.push(v), { reduce: true }).set(42);
    expect(seen).toEqual([42]);
  });
});

describe('fmtLive', () => {
  it('drops the flickering last digit while the number moves', () => {
    expect(fmtLive(48.37)).toBe('48');
    expect(fmtLive(7.26)).toBe('7.3');
    expect(fmtLive(1234)).toBe('1.23');
    expect(fmtLive(0.01)).toBe('0');
  });
});
