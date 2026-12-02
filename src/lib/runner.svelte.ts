import { runSpeedTest, type Phase, type Sample, type SpeedResult } from './engine/speed';
import { gatherMeta, netInfo } from './engine/meta';
import { addRecord, app, uid } from './store.svelte';
import type { ConnKind, TestRecord } from './types';

/** Live test state lives outside components so switching tabs mid-test doesn't kill the run. */
export const run = $state({
  phase: 'idle' as Phase,
  live: 0,
  down: [] as Sample[],
  up: [] as Sample[],
  pingsIdle: [] as number[],
  pingsDown: [] as number[],
  pingsUp: [] as number[],
  result: null as SpeedResult | null,
  record: null as TestRecord | null,
  error: '' as string,
  dataSaver: false,
  durDown: 12000,
  durUp: 10000,
  /** the page was hidden mid-test: browsers throttle hidden tabs, so the numbers may read low */
  wasHidden: false,
});

let ctrl: AbortController | null = null;

export const running = () => run.phase === 'latency' || run.phase === 'download' || run.phase === 'upload';

export function detectedConn(): ConnKind {
  return app.connOverride ?? netInfo().kind;
}

/** Which network we're on can change at any moment (Wi-Fi off, new hotspot), so it's re-checked often. */
export const net = $state({ loading: false, at: 0 });
let metaInflight: Promise<void> | null = null;
export function refreshMeta(): Promise<void> {
  if (metaInflight) return metaInflight;
  net.loading = true;
  metaInflight = gatherMeta()
    .then((m) => {
      app.meta = m;
      net.at = Date.now();
      if (m.isp && !app.plan.isp) app.plan.isp = m.isp;
    })
    .finally(() => {
      net.loading = false;
      metaInflight = null;
    });
  return metaInflight;
}

export function stop() {
  ctrl?.abort();
}

export async function start(opts: { label?: string; quick?: boolean } = {}): Promise<TestRecord | null> {
  if (running()) return null;
  ctrl = new AbortController();
  Object.assign(run, { phase: 'latency', live: 0, down: [], up: [], pingsIdle: [], pingsDown: [], pingsUp: [], result: null, record: null, error: '', wasHidden: document.hidden });
  const onVis = () => {
    if (document.hidden && running()) run.wasHidden = true;
  };
  document.addEventListener('visibilitychange', onVis);
  run.durDown = opts.quick ? 6000 : run.dataSaver ? 7000 : 12000;
  run.durUp = opts.quick ? 0 : run.dataSaver ? 6000 : 10000;
  // Always re-identify the network: the record must name the ISP this test actually ran on.
  const metaP = refreshMeta().catch(() => {});
  navigator.vibrate?.(8);

  try {
    const r = await runSpeedTest({
      maxBytes: opts.quick ? 60e6 : run.dataSaver ? 25e6 : 1.5e9,
      downloadMs: run.durDown,
      uploadMs: run.durUp,
      skipUpload: opts.quick,
      signal: ctrl.signal,
      onPhase: (p) => {
        if (p !== run.phase && p !== 'done') navigator.vibrate?.(5);
        run.phase = p;
        run.live = 0;
      },
      onSample: (dir, s, live) => {
        run.live = live;
        if (dir === 'download') run.down = [...run.down, s];
        else run.up = [...run.up, s];
      },
      onPing: (ms, ph) => {
        if (ph === 'latency') run.pingsIdle = [...run.pingsIdle, ms];
        else if (ph === 'download') run.pingsDown = [...run.pingsDown, ms];
        else if (ph === 'upload') run.pingsUp = [...run.pingsUp, ms];
      },
    });
    run.result = r;
    await Promise.race([metaP, new Promise((res) => setTimeout(res, 2000))]);
    const thin = (s: Sample[]) => s.filter((_, i) => i % 2 === 0).map((p) => ({ t: Math.round(p.t), mbps: +p.mbps.toFixed(2) }));
    const rec: TestRecord = {
      id: uid(),
      at: r.startedAt,
      conn: detectedConn(),
      label: opts.label,
      down: r.download.mbps,
      up: r.upload?.mbps ?? null,
      idle: r.latency.median,
      jitter: r.latency.jitter,
      loadedDown: r.download.loaded?.median ?? null,
      loadedUp: r.upload?.loaded?.median ?? null,
      peakDown: r.download.peak,
      peakUp: r.upload?.peak ?? null,
      bytesUsed: r.bytesUsed,
      isp: app.meta?.isp,
      asn: app.meta?.asn,
      city: app.meta?.city,
      colo: app.meta?.colo,
      downSamples: thin(r.download.samples),
      upSamples: r.upload ? thin(r.upload.samples) : [],
      latency: r.latency,
      source: opts.quick ? 'quick' : 'cloudflare',
    };
    run.record = rec;
    if (!opts.quick) addRecord(rec);
    navigator.vibrate?.([10, 40, 10]);
    run.phase = 'done';
    return rec;
  } catch (e) {
    run.phase = ctrl?.signal.aborted ? 'idle' : 'error';
    run.error = ctrl?.signal.aborted ? '' : navigator.onLine ? "Couldn't reach the test server. Your connection may have dropped, or a firewall is blocking speed.cloudflare.com." : "You're offline.";
    return null;
  } finally {
    ctrl = null;
    document.removeEventListener('visibilitychange', onVis);
  }
}
