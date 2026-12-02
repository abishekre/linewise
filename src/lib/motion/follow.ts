// Smoothly follows a value that only updates every ~200 ms (the speed sampler's tick).
//
// Why not a plain spring or an exponential chase? Both jump towards each new target and then
// sit still until the next one arrives, so the number moves in bursts five times a second.
// A bouncy spring also overshoots and swings back. Here, each new sample becomes a straight
// ramp that runs over one sample interval, so the target never jumps. A critically damped
// smoother (no overshoot) then rounds off the corners. The result is a number that keeps
// moving at a steady pace and never wobbles past the real value. Dependency-free: the lite page
// bundles it too.

export interface Follower {
  /** Glide to a new value over roughly one sample interval. */
  set(v: number): void;
  /** Jump straight to a value (reduced motion, reset, final result). */
  snap(v: number): void;
  readonly value: number;
  destroy(): void;
}

export function follow(onFrame: (v: number) => void, opts: { smoothMs?: number; reduce?: boolean } = {}): Follower {
  const smooth = (opts.smoothMs ?? 160) / 1000;
  let from = 0;
  let to = 0;
  let t0 = 0;
  let dur = 200;
  let lastSet = 0;
  let x = 0;
  let vel = 0;
  let raf = 0;
  let prev = 0;

  const target = (t: number) => from + (to - from) * Math.min(1, (t - t0) / dur);

  // Critically damped step: frame-rate independent, never overshoots a resting target.
  function step(cur: number, goal: number, dt: number) {
    const omega = 2 / smooth;
    const k = omega * dt;
    const exp = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
    const change = cur - goal;
    const temp = (vel + omega * change) * dt;
    vel = (vel - omega * temp) * exp;
    return goal + (change + temp) * exp;
  }

  function tick(t: number) {
    const dt = Math.min(0.064, Math.max(0.001, (t - prev) / 1000));
    prev = t;
    const goal = target(t);
    x = step(x, goal, dt);
    const settled = t >= t0 + dur && Math.abs(x - to) < 1e-3 * Math.max(1, Math.abs(to)) && Math.abs(vel) < 1e-3;
    if (settled) {
      x = to;
      vel = 0;
    }
    onFrame(x);
    raf = settled ? 0 : requestAnimationFrame(tick);
  }

  return {
    set(v) {
      if (!Number.isFinite(v)) return;
      if (opts.reduce) return this.snap(v);
      const t = performance.now();
      // Ramp over the real gap between samples (clamped), so the pace matches the data rate.
      dur = lastSet ? Math.min(400, Math.max(120, t - lastSet)) : 200;
      lastSet = t;
      from = target(t);
      to = v;
      t0 = t;
      if (!raf) {
        prev = t;
        raf = requestAnimationFrame(tick);
      }
    },
    snap(v) {
      cancelAnimationFrame(raf);
      raf = 0;
      from = to = x = v;
      vel = 0;
      lastSet = 0;
      onFrame(v);
    },
    get value() {
      return x;
    },
    destroy() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
  };
}
