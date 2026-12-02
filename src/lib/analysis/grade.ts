// Turns raw numbers into judgements a non-expert can act on.
// Thresholds follow common industry guidance (Waveform bufferbloat scale, ITU-T G.114 for calls,
// streaming services' published bitrates) and are kept in one place so they're easy to audit.

export type Level = 'great' | 'good' | 'ok' | 'poor' | 'bad';
export const LEVELS: Level[] = ['bad', 'poor', 'ok', 'good', 'great'];
export const levelLabel: Record<Level, string> = {
  great: 'Great',
  good: 'Good',
  ok: 'Okay',
  poor: 'Poor',
  bad: 'Bad',
};

export interface Metrics {
  down: number; // Mbps
  up: number | null;
  idle: number; // ms
  jitter: number; // ms
  loadedDown: number | null; // ms
  loadedUp: number | null;
}

export type BloatGrade = 'A+' | 'A' | 'B' | 'C' | 'D' | 'F';

/** Extra latency added when the line is busy. This is what makes games lag and calls stutter on "fast" plans. */
export function bufferbloat(m: Metrics): { grade: BloatGrade; added: number } | null {
  const loaded = Math.max(m.loadedDown ?? -1, m.loadedUp ?? -1);
  if (loaded < 0 || !Number.isFinite(m.idle)) return null;
  const added = Math.max(0, loaded - m.idle);
  const grade: BloatGrade = added < 5 ? 'A+' : added < 30 ? 'A' : added < 60 ? 'B' : added < 200 ? 'C' : added < 400 ? 'D' : 'F';
  return { grade, added };
}

const worst = (...l: Level[]): Level => l.reduce((a, b) => (LEVELS.indexOf(a) < LEVELS.indexOf(b) ? a : b));

const by = (v: number, steps: [number, Level][], fallback: Level): Level => {
  for (const [limit, lvl] of steps) if (v <= limit) return lvl;
  return fallback;
};

export interface UseGrade {
  id: 'gaming' | 'calls' | 'streaming' | 'uploads' | 'browsing';
  label: string;
  level: Level;
  why: string;
}

export function useCaseGrades(m: Metrics): UseGrade[] {
  const loaded = Math.max(m.loadedDown ?? m.idle, m.loadedUp ?? m.idle);
  const up = m.up ?? 0;

  // Gaming is about latency and its stability, almost never bandwidth.
  const gIdle = by(m.idle, [[20, 'great'], [40, 'good'], [70, 'ok'], [120, 'poor']], 'bad');
  const gJit = by(m.jitter, [[5, 'great'], [10, 'good'], [20, 'ok'], [40, 'poor']], 'bad');
  const gLoad = by(loaded - m.idle, [[30, 'great'], [60, 'good'], [120, 'ok'], [250, 'poor']], 'bad');
  const gaming = worst(gIdle, gJit, gLoad);
  const gWhy =
    gaming === gLoad && gLoad !== 'great' && gLoad !== 'good'
      ? `Lag jumps by ${Math.round(loaded - m.idle)} ms when the connection is busy.`
      : gaming === gJit && gJit !== 'great'
        ? `Ping wobbles by ${m.jitter.toFixed(0)} ms, which feels like rubber-banding.`
        : `${Math.round(m.idle)} ms ping, ${m.jitter.toFixed(0)} ms jitter.`;

  // Video calls need ~3 Mbps each way and under ~150 ms one-way delay.
  const cUp = by(-up, [[-10, 'great'], [-5, 'good'], [-3, 'ok'], [-1.5, 'poor']], 'bad');
  const cLat = by(loaded, [[80, 'great'], [150, 'good'], [250, 'ok'], [400, 'poor']], 'bad');
  const cJit = by(m.jitter, [[10, 'great'], [20, 'good'], [30, 'ok'], [60, 'poor']], 'bad');
  const calls = worst(cUp, cLat, cJit);
  const callsOk = calls === 'great' || calls === 'good';
  const cWhy = callsOk
    ? 'Smooth HD calls, even with screen sharing.'
    : calls === cUp
      ? `Upload of ${up.toFixed(1)} Mbps limits your video quality.`
      : calls === cLat
        ? `Delay rises to ${Math.round(loaded)} ms under load, so people may talk over each other.`
        : `Jitter of ${m.jitter.toFixed(0)} ms can make audio choppy.`;

  // 4K needs ~25 Mbps sustained per stream.
  const streaming = by(-m.down, [[-50, 'great'], [-25, 'good'], [-15, 'ok'], [-5, 'poor']], 'bad');
  const sWhy = m.down >= 50 ? 'Two 4K streams at once.' : m.down >= 25 ? 'One 4K stream.' : m.down >= 15 ? 'HD is fine; 4K may buffer.' : m.down >= 5 ? 'HD only, one screen at a time.' : 'Standard definition only.';

  const uploads = by(-up, [[-50, 'great'], [-20, 'good'], [-8, 'ok'], [-3, 'poor']], 'bad');
  const upMinutes = up > 0 ? (2000 * 8) / up / 60 : Infinity;
  const uWhy = up > 0 ? `A 2 GB video uploads in about ${fmtDuration(upMinutes * 60)}.` : 'Upload was not measured.';

  const browsing = worst(by(-m.down, [[-25, 'great'], [-10, 'good'], [-5, 'ok'], [-1, 'poor']], 'bad'), by(m.idle, [[50, 'great'], [100, 'good'], [200, 'ok'], [400, 'poor']], 'bad'));

  return [
    { id: 'gaming', label: 'Gaming', level: gaming, why: gWhy },
    { id: 'calls', label: 'Video calls', level: calls, why: cWhy },
    { id: 'streaming', label: '4K streaming', level: streaming, why: sWhy },
    { id: 'uploads', label: 'Uploads', level: uploads, why: uWhy },
    { id: 'browsing', label: 'Browsing', level: browsing, why: browsing === 'great' || browsing === 'good' ? 'Pages load instantly.' : 'Pages may feel sluggish.' },
  ];
}

/** One sentence a non-expert understands. */
export function verdict(m: Metrics): string {
  const g = Object.fromEntries(useCaseGrades(m).map((u) => [u.id, u.level])) as Record<UseGrade['id'], Level>;
  const ok = (l: Level) => l === 'great' || l === 'good';
  const b = bufferbloat(m);
  const speed = m.down >= 200 ? 'Very fast' : m.down >= 50 ? 'Fast' : m.down >= 15 ? 'Decent' : m.down >= 5 ? 'Slow' : 'Very slow';
  const steady = b && (b.grade === 'A+' || b.grade === 'A') ? ' and steady' : '';
  if (ok(g.streaming) && ok(g.calls) && ok(g.gaming)) return `${speed}${steady}. Handles 4K, calls and gaming at the same time.`;

  const strengths = ok(g.streaming) ? 'for streaming and downloads' : m.down >= 15 ? 'for browsing and HD video' : 'for browsing';
  const issues: string[] = [];
  if (!ok(g.gaming)) issues.push(b && b.added > 60 ? 'lag spikes when the line is busy' : m.jitter > 20 ? 'ping is unsteady for gaming' : 'ping is high for gaming');
  if (!ok(g.calls)) issues.push(g.calls === 'ok' ? 'video calls may stutter' : 'video calls will struggle');
  if (!ok(g.uploads)) issues.push('uploads are slow');
  if (!issues.length) return `${speed}${steady} ${strengths}.`;
  const list = issues.length === 1 ? issues[0] : `${issues.slice(0, -1).join(', ')} and ${issues.at(-1)}`;
  return `${speed} ${strengths}, but ${list}.`;
}

export function fmtDuration(sec: number): string {
  if (!Number.isFinite(sec)) return '—';
  if (sec < 60) return `${Math.max(1, Math.round(sec))} s`;
  const m = sec / 60;
  if (m < 60) return `${Math.round(m)} min`;
  const h = Math.floor(m / 60);
  const mm = Math.round(m % 60);
  return mm ? `${h} h ${mm} min` : `${h} h`;
}

export function fmtMbps(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  if (v >= 1000) return (v / 1000).toFixed(2);
  if (v >= 100) return v.toFixed(0);
  if (v >= 10) return v.toFixed(1);
  return v.toFixed(2);
}

/** Coarser format for the number while it is still moving: a flickering last digit reads as jitter. */
export function fmtLive(v: number): string {
  if (!Number.isFinite(v) || v < 0.05) return '0';
  if (v >= 1000) return (v / 1000).toFixed(2);
  if (v >= 10) return Math.round(v).toString();
  return v.toFixed(1);
}

export function unitMbps(v: number | null | undefined) {
  return v != null && v >= 1000 ? 'Gbps' : 'Mbps';
}

export function fmtBytes(b: number): string {
  if (b >= 1e9) return `${(b / 1e9).toFixed(2)} GB`;
  if (b >= 1e6) return `${(b / 1e6).toFixed(0)} MB`;
  return `${(b / 1e3).toFixed(0)} KB`;
}

// ---------------------------------------------------------------------------------------------
// One score out of 100, for people who want a single number and for comparing runs.
// Each part maps a metric onto 0–100 on a log scale (doubling speed matters more at 5 Mbps than
// at 500), then a weighted sum. Lag under load carries the most weight, because it is what
// people actually feel during games and calls.

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** 1 at or better than `best`, 0 at or worse than `worst`, log-interpolated between. */
export const logScore = (v: number, best: number, worst: number) => {
  if (!Number.isFinite(v)) return 0;
  const lv = Math.log(Math.max(v, 1e-3));
  return clamp01((lv - Math.log(worst)) / (Math.log(best) - Math.log(worst)));
};

export function scoreLevel(score: number): Level {
  return score >= 90 ? 'great' : score >= 75 ? 'good' : score >= 55 ? 'ok' : score >= 35 ? 'poor' : 'bad';
}

/**
 * How much the speed moved during the counted part of a test: the 10th and 90th percentile of
 * one-second averages after warm-up. A wide spread means the single number is less certain.
 */
export function spread(samples: { t: number; mbps: number }[] | undefined, warmMs: number): { lo: number; hi: number; unsteady: boolean } | null {
  if (!samples?.length) return null;
  const buckets = new Map<number, number[]>();
  for (const p of samples) {
    if (p.t <= warmMs || !Number.isFinite(p.mbps)) continue;
    const k = Math.floor(p.t / 1000);
    (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(p.mbps);
  }
  const w = [...buckets.values()].filter((v) => v.length).map((v) => v.reduce((x, y) => x + y, 0) / v.length).sort((x, y) => x - y);
  if (w.length < 3) return null;
  const q = (f: number) => w[Math.min(w.length - 1, Math.max(0, Math.round(f * (w.length - 1))))];
  const lo = q(0.1);
  const hi = q(0.9);
  return { lo, hi, unsteady: hi > lo * 1.8 && hi - lo > 4 };
}

/** "Strongest" and "weakest" use for the one-line result card. */
export function extremes(m: Metrics): { best: UseGrade; worst: UseGrade } {
  const g = useCaseGrades(m);
  const rank = (u: UseGrade) => LEVELS.indexOf(u.level);
  const best = [...g].sort((a, b) => rank(b) - rank(a))[0];
  const worstU = [...g].sort((a, b) => rank(a) - rank(b))[0];
  return { best, worst: worstU };
}

/** Plain-words translation of a download speed. */
export function speedMeans(down: number): string {
  if (!Number.isFinite(down) || down <= 0) return '';
  const movieMin = (2000 * 8) / down / 60; // 2 GB HD movie
  const streams = Math.floor(down / 25);
  const movie = `a 2 GB movie in ${fmtDuration(movieMin * 60)}`;
  if (streams >= 2) return `${movie}, or 4K on ${streams > 8 ? 'more than 8' : streams} screens at once`;
  if (streams === 1) return `${movie}, or 4K on one screen`;
  return `${movie}; HD video on one screen`;
}
