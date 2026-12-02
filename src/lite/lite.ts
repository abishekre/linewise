// The lite page: everything needed for a real test in one HTML response.
// Bundled + minified by esbuild at build time and inlined, so it works on a 2G-grade link.
import { runSpeedTest, type Phase } from '../lib/engine/speed';
import { bufferbloat, connectionScore, fmtBytes, fmtLive, fmtMbps, unitMbps, verdict, type Metrics } from '../lib/analysis/grade';
import { follow } from '../lib/motion/follow';

const $ = (id: string) => document.getElementById(id)!;
const num = $('num');
const unit = $('unit');
const phaseEl = $('phase');
const prog = $('prog');
const go = $('go') as HTMLButtonElement;
const light = $('light') as HTMLInputElement;
const meta = $('meta');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const conn = (navigator as any).connection;
if (conn && (conn.saveData || conn.type === 'cellular' || /2g|3g/.test(conn.effectiveType ?? ''))) light.checked = true;

// --- live number: glides between the sampler's 200 ms ticks instead of jumping and stalling.
// While moving it shows a coarse figure; the precise one appears once it lands on the result.
let final: number | null = null;
const fol = follow(
  (v) => {
    num.textContent = final !== null && v === final ? fmtMbps(v) : fmtLive(v);
    unit.textContent = unitMbps(v);
  },
  { reduce },
);
const setNum = (v: number) => fol.set(v);

const PHASES: Record<string, [string, number]> = {
  latency: ['Measuring ping', 0.08],
  download: ['Download', 0.15],
  upload: ['Upload', 0.6],
  done: ['Done', 1],
};
let phaseStart = 0;
let phase: Phase = 'idle';

function setProgress(p: number) {
  prog.style.transform = `scaleX(${Math.min(1, p)})`;
}

// --- connection details (no test data used)
fetch('https://speed.cloudflare.com/cdn-cgi/trace', { cache: 'no-store' })
  .then((r) => r.text())
  .then((t) => {
    const kv = Object.fromEntries(t.trim().split('\n').map((l) => l.split('=')));
    meta.textContent = `${kv.ip} · via ${kv.colo} · ${kv.http?.toUpperCase()}${kv.warp === 'on' ? ' · WARP on' : ''}`;
    meta.dataset.ok = '1';
  })
  .catch(() => {
    meta.textContent = navigator.onLine
      ? 'Can’t reach the internet. If you’re on hotel, airport or office Wi-Fi, open neverssl.com to get the login page.'
      : 'You’re offline. Check that Wi-Fi or mobile data is on.';
    meta.dataset.ok = '0';
  });

let ctrl: AbortController | null = null;

go.addEventListener('click', async () => {
  if (ctrl) {
    ctrl.abort();
    return;
  }
  ctrl = new AbortController();
  document.body.dataset.state = 'running';
  go.textContent = 'Stop';
  $('verdict').textContent = '';
  for (const k of ['d', 'u', 'p', 'l']) $(k).textContent = '—';
  final = null;
  fol.snap(0);
  const maxBytes = light.checked ? 25e6 : 1.2e9;
  const durDown = light.checked ? 7000 : 12000;
  const durUp = light.checked ? 6000 : 10000;

  try {
    const r = await runSpeedTest({
      maxBytes,
      downloadMs: durDown,
      uploadMs: durUp,
      signal: ctrl.signal,
      onPhase(p) {
        phase = p;
        phaseStart = performance.now();
        const [label, p0] = PHASES[p] ?? ['', 0];
        phaseEl.textContent = label;
        document.body.dataset.phase = p;
        setProgress(p0);
        if (p === 'upload') setNum(0);
      },
      onSample(dir, s, live) {
        setNum(live);
        const span = dir === 'download' ? 0.45 : 0.4;
        const base = dir === 'download' ? 0.15 : 0.6;
        setProgress(base + span * Math.min(1, (performance.now() - phaseStart) / (dir === 'download' ? durDown : durUp)));
      },
      onPing(ms, ph) {
        if (ph === 'latency') $('p').textContent = `${Math.round(ms)}`;
      },
    });
    const m: Metrics = {
      down: r.download.mbps,
      up: r.upload?.mbps ?? null,
      idle: r.latency.median,
      jitter: r.latency.jitter,
      loadedDown: r.download.loaded?.median ?? null,
      loadedUp: r.upload?.loaded?.median ?? null,
    };
    final = m.down;
    setNum(m.down);
    $('d').textContent = fmtMbps(m.down);
    $('u').textContent = fmtMbps(m.up);
    $('p').textContent = `${Math.round(m.idle)}`;
    const b = bufferbloat(m);
    $('l').textContent = b ? `+${Math.round(b.added)}` : '—';
    $('lg').textContent = b ? b.grade : '';
    $('verdict').textContent = `Score ${connectionScore(m).score}/100. ${verdict(m)}`;
    phaseEl.textContent = `Done · used ${fmtBytes(r.bytesUsed)}`;
    // Hand the result to the full app's history.
    try {
      localStorage.setItem('lw:pending', JSON.stringify({ ...m, at: r.startedAt, bytesUsed: r.bytesUsed, peakDown: r.download.peak, peakUp: r.upload?.peak ?? null }));
    } catch {}
    document.body.dataset.state = 'done';
  } catch (e) {
    phaseEl.textContent = ctrl?.signal.aborted ? 'Stopped' : 'Test failed. Check your connection and try again.';
    document.body.dataset.state = 'idle';
  } finally {
    ctrl = null;
    go.textContent = 'Test again';
    setProgress(phase === 'done' ? 1 : 0);
  }
});

// Warm the full app in the background, but only on connections that can afford it.
const good = !conn || (!conn.saveData && !/2g|3g/.test(conn.effectiveType ?? ''));
if (good && 'serviceWorker' in navigator) {
  addEventListener('load', () => {
    const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500));
    idle(() => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  });
}
