import { runSpeedTest, type Phase, type Sample, type SpeedResult } from './engine/speed';
import { gatherMeta, guessOs, netInfo } from './engine/meta';
import { inferConn, netKey, type ConnConfidence, type ConnGuess } from './analysis/conntype';
import { addRecord, app, save, uid } from './store.svelte';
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
  /** how sure we were about the connection type when this test ran */
  connConf: 'guess' as ConnConfidence,
});

let ctrl: AbortController | null = null;

export const running = () => run.phase === 'latency' || run.phase === 'download' || run.phase === 'upload';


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

/**
 * Best knowledge of the connection type: the browser's own report (Android Chrome), the user's
 * answer for this network, or an inference from who owns the IP and the kind of device.
 */
export function currentConn(): ConnGuess {
  void net.at; // re-evaluate whenever the network is re-identified
  const api = typeof window !== 'undefined' ? netInfo().kind : 'unknown';
  if (api !== 'unknown') return inferConn({ api, os: '' });
  const key = netKey(app.meta?.asn, app.meta?.ip);
  if (app.connOverride && key && app.connKey === key) return { kind: app.connOverride, confidence: 'you', why: 'You told us for this network' };
  return inferConn({ api, os: typeof window !== 'undefined' ? guessOs() : 'windows', asn: app.meta?.asn, isp: app.meta?.isp });
}

export function detectedConn(): ConnKind {
  return currentConn().kind;
}

/** The user told us. Remember it for this network and correct the test that just ran. */
export function setConn(kind: ConnKind) {
  app.connOverride = kind;
  app.connKey = netKey(app.meta?.asn, app.meta?.ip);
  if (run.record) {
    run.record.conn = kind;
    const h = app.history.find((x) => x.id === run.record!.id);
    if (h) h.conn = kind;
  }
  run.connConf = 'you';
  save();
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
  const long = !opts.quick && !run.dataSaver && app.longTest;
  run.durDown = opts.quick ? 6000 : run.dataSaver ? 7000 : long ? 20000 : 12000;
  run.durUp = opts.quick ? 0 : run.dataSaver ? 6000 : long ? 15000 : 10000;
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
      minMs: long ? 15000 : undefined,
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
    const cg = currentConn();
    run.connConf = cg.confidence;
    const thin = (s: Sample[]) => s.filter((_, i) => i % 2 === 0).map((p) => ({ t: Math.round(p.t), mbps: +p.mbps.toFixed(2) }));
    const rec: TestRecord = {
      id: uid(),
      at: r.startedAt,
      conn: cg.kind,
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
      method: {
        warmDownMs: Math.round(r.download.warmMs),
        warmUpMs: Math.round(r.upload?.warmMs ?? 0),
        durDownMs: Math.round(r.download.durationMs),
        durUpMs: Math.round(r.upload?.durationMs ?? 0),
        streamsDown: r.download.streams,
        streamsUp: r.upload?.streams ?? 0,
        saver: run.dataSaver,
        long,
      },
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
