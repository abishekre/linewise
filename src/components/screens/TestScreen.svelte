<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Grade from '../ui/Grade.svelte';
  import Trace from '../ui/Trace.svelte';
  import LatencyDots from '../ui/LatencyDots.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import { run, running, start, stop, detectedConn } from '../../lib/runner.svelte';
  import { app, save } from '../../lib/store.svelte';
  import { bufferbloat, fmtBytes, fmtLive, fmtMbps, unitMbps, useCaseGrades, verdict, type Metrics } from '../../lib/analysis/grade';
  import { insights } from '../../lib/analysis/insights';
  import { netInfo, deviceInfo } from '../../lib/engine/meta';
  import { runMlab, type MlabResult } from '../../lib/engine/mlab';
  import type { ConnKind } from '../../lib/types';
  import { follow } from '../../lib/motion/follow';

  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The sampler ticks every 200 ms; the follower glides between ticks so the number climbs
  // steadily instead of jumping, stalling and overshooting.
  let shown = $state(0);
  const readout = follow((v) => (shown = v), { reduce });
  const finalDown = $derived(run.phase === 'done' && run.record ? run.record.down : null);
  $effect(() => {
    readout.set(finalDown ?? run.live);
  });
  $effect(() => () => readout.destroy());
  const shownText = $derived(finalDown !== null && shown === finalDown ? fmtMbps(shown) : fmtLive(shown));

  const ni = typeof window !== 'undefined' ? netInfo() : { kind: 'unknown' as ConnKind, supported: false };
  let conn = $state<ConnKind>(app.connOverride ?? (ni.kind !== 'unknown' ? ni.kind : 'wifi'));
  $effect(() => {
    if (conn !== app.connOverride) {
      app.connOverride = conn;
      save();
    }
  });
  if (ni.supported && (ni as any).saveData) run.dataSaver = true;
  if (ni.kind === 'cellular') run.dataSaver = true;

  const rec = $derived(run.record);
  const m = $derived<Metrics | null>(
    rec ? { down: rec.down, up: rec.up, idle: rec.idle, jitter: rec.jitter, loadedDown: rec.loadedDown, loadedUp: rec.loadedUp } : null,
  );
  const grades = $derived(m ? useCaseGrades(m) : []);
  const bloat = $derived(m ? bufferbloat(m) : null);
  const tips = $derived(
    m ? insights({ m, conn: rec!.conn, meta: app.meta ?? undefined, plan: app.plan, wifi: app.wifi, deviceCount: app.devices.reduce((s, d) => s + d.count, 0) || undefined, profile: app.profile }) : [],
  );

  const STEPS = [
    { id: 'latency', label: 'Ping' },
    { id: 'download', label: 'Download' },
    { id: 'upload', label: 'Upload' },
  ];
  const stepIdx = $derived(run.phase === 'done' ? 3 : STEPS.findIndex((s) => s.id === run.phase));
  const phaseText = $derived(
    run.phase === 'latency' ? 'Measuring idle latency' : run.phase === 'download' ? 'Downloading' : run.phase === 'upload' ? 'Uploading' : run.phase === 'done' ? 'Download speed' : run.phase === 'error' ? 'Test failed' : 'Ready when you are',
  );

  let mlab = $state<{ state: 'idle' | 'consent' | 'running' | 'done' | 'error'; live: number; phase: string; res: MlabResult | null }>({ state: 'idle', live: 0, phase: '', res: null });
  async function doMlab() {
    mlab.state = 'running';
    try {
      mlab.res = await runMlab((p, v) => { mlab.phase = p; mlab.live = v; });
      mlab.state = 'done';
    } catch {
      mlab.state = 'error';
    }
  }

  let copied = $state(false);
  function copySummary() {
    if (!rec || !m) return;
    const lines = [
      `Linewise · ${new Date(rec.at).toLocaleString()}`,
      `Download ${fmtMbps(rec.down)} Mbps · Upload ${fmtMbps(rec.up)} Mbps`,
      `Ping ${Math.round(rec.idle)} ms · Jitter ${rec.jitter.toFixed(1)} ms${bloat ? ` · Under load +${Math.round(bloat.added)} ms (${bloat.grade})` : ''}`,
      `${app.meta?.isp ?? ''} ${app.meta?.asn ?? ''} · ${connName[rec.conn]} · server ${app.meta?.colo ?? 'Cloudflare'}`,
      verdict(m),
    ];
    navigator.clipboard.writeText(lines.join('\n')).then(() => {
      copied = true;
      setTimeout(() => (copied = false), 1500);
    });
  }
  const connName: Record<ConnKind, string> = { wifi: 'Wi-Fi', cellular: 'Mobile data', ethernet: 'Cable', unknown: 'Unknown' };
  const dev = typeof window !== 'undefined' ? deviceInfo() : null;
  let showDetails = $state(false);
</script>

<section class="hero">
  <div class="head row between">
    <div>
      <p class="eyebrow">Speed · lag under load · stability</p>
      <h1 class="h1" style="margin-top:6px">How good is this connection, really?</h1>
    </div>
    <div class="connsel">
      <span class="small muted">Testing over{ni.supported && ni.kind !== 'unknown' ? ' (detected)' : ''}</span>
      <Segmented label="Connection type" bind:value={conn} options={[{ value: 'wifi', label: 'Wi-Fi' }, { value: 'cellular', label: 'Mobile data' }, { value: 'ethernet', label: 'Cable' }]} />
    </div>
  </div>

  <div class="instrument panel">
    <div class="readout-area">
      <div class="phase-line">
        <span class="eyebrow">{phaseText}</span>
        <ol class="steps" aria-label="Test progress">
          {#each STEPS as s, i}
            <li class:done={stepIdx > i} class:now={stepIdx === i}>{s.label}</li>
          {/each}
        </ol>
      </div>
      <!-- Announce the landed result only; a live region updating every frame floods screen readers. -->
      <div class="readout" aria-live={running() ? 'off' : 'polite'} aria-atomic="true">
        <span class="big num">{shownText}</span>
        <span class="unit num">{unitMbps(shown)}</span>
      </div>
      <div class="controls row">
        {#if running()}
          <button class="btn lg" onclick={stop}><Icon name="x" size={18} /> Stop</button>
        {:else}
          <button class="btn lg primary go" onclick={() => start()}>
            {rec ? 'Test again' : 'Start test'} <Icon name="arrow" size={18} />
          </button>
        {/if}
        <label class="saver">
          <input type="checkbox" bind:checked={run.dataSaver} disabled={running()} />
          <span>Data saver <span class="muted">· max 25 MB</span></span>
        </label>
        {#if rec}<span class="small muted num">Used {fmtBytes(rec.bytesUsed)}</span>{/if}
      </div>
      {#if run.error}<p class="err small" role="alert"><Icon name="alert" size={16} /> {run.error}</p>{/if}
    </div>
    <div class="trace-area">
      <Trace down={run.down.length ? run.down : (rec?.downSamples ?? [])} up={run.up.length ? run.up : (rec?.upSamples ?? [])} downMs={run.durDown} upMs={run.durUp || 10000} live={running()} height={200} />
    </div>
  </div>
</section>

{#if rec && m && run.phase === 'done'}
  <section class="results stagger">
    <div class="verdict panel pad">
      <p class="eyebrow">Verdict</p>
      <p class="vtext">{verdict(m)}</p>
      <div class="uses">
        {#each grades as g}
          <div class="use">
            <div class="row between"><span class="h3">{g.label}</span><Grade level={g.level} compact /></div>
            <p class="small muted">{g.why}</p>
          </div>
        {/each}
      </div>
    </div>

    <dl class="stats panel">
      <div><dt class="eyebrow"><Icon name="down" size={14} /> Download</dt><dd class="num">{fmtMbps(rec.down)}<small>{unitMbps(rec.down)}</small></dd><p class="small muted num">peak {fmtMbps(rec.peakDown)}</p></div>
      <div><dt class="eyebrow"><Icon name="up" size={14} /> Upload</dt><dd class="num">{fmtMbps(rec.up)}<small>{unitMbps(rec.up)}</small></dd><p class="small muted num">peak {fmtMbps(rec.peakUp)}</p></div>
      <div><dt class="eyebrow">Ping</dt><dd class="num">{Math.round(rec.idle)}<small>ms</small></dd><p class="small muted num">best {Math.round(rec.latency?.min ?? rec.idle)} ms</p></div>
      <div><dt class="eyebrow">Jitter</dt><dd class="num">{rec.jitter.toFixed(1)}<small>ms</small></dd><p class="small muted">{rec.jitter < 5 ? 'Rock steady' : rec.jitter < 15 ? 'Steady' : 'Wobbly'}</p></div>
      <div><dt class="eyebrow">Under load</dt><dd class="num">{bloat ? `+${Math.round(bloat.added)}` : '—'}<small>ms</small></dd><p class="small muted">Bufferbloat {bloat ? `grade ${bloat.grade}` : 'n/a'}</p></div>
    </dl>

    <div class="grid2">
      <div class="panel pad">
        <div class="row between"><h2 class="h2">Lag under load</h2>{#if bloat}<span class="mono bl" data-g={bloat.grade[0]}>{bloat.grade}</span>{/if}</div>
        <p class="small muted" style="margin:6px 0 16px">Every ping we sent, grouped by what the line was doing. If the coloured columns float above "idle", your router queues too much, and that's what makes games lag and calls freeze while someone downloads.</p>
        <LatencyDots idle={run.pingsIdle} down={run.pingsDown} up={run.pingsUp} />
      </div>
      <div class="panel pad">
        <h2 class="h2">What to do</h2>
        <ul class="tips">
          {#each tips as t (t.id)}
            <li data-s={t.severity}>
              <span class="ti"><Icon name={t.severity === 'fix' ? 'alert' : t.severity === 'good' ? 'check' : 'info'} size={16} /></span>
              <div><p class="h3">{t.title}</p><p class="small muted">{t.body}</p></div>
            </li>
          {/each}
        </ul>
      </div>
    </div>

    <div class="panel pad">
      <button class="disclose" onclick={() => (showDetails = !showDetails)} aria-expanded={showDetails}>
        <span class="h2">Everything we could see</span>
        <span class="chev" class:open={showDetails}><Icon name="plus" size={18} /></span>
      </button>
      {#if showDetails}
        <div class="details fade-in">
          <dl class="kv">
            <dt>Public IPv4</dt><dd>{app.meta?.ip ?? '—'}</dd>
            <dt>IPv6</dt><dd>{app.meta?.ipv6 ?? 'Not available'}</dd>
            <dt>ISP / network</dt><dd>{app.meta?.isp ?? '—'} {app.meta?.asn ?? ''}</dd>
            <dt>Location (by IP)</dt><dd>{[app.meta?.city, app.meta?.region, app.meta?.country].filter(Boolean).join(', ') || '—'}</dd>
            <dt>Reverse DNS</dt><dd>{app.meta?.hostname ?? '—'}</dd>
            <dt>Test server</dt><dd>Cloudflare {app.meta?.colo ?? ''}</dd>
            <dt>Protocol</dt><dd>{app.meta?.http?.toUpperCase() ?? '—'} · {app.meta?.tls ?? ''}</dd>
            <dt>VPN / WARP</dt><dd>{app.meta?.warp ? 'Cloudflare WARP on' : app.meta?.timezoneMismatch ? 'Possibly (IP timezone ≠ device timezone)' : 'Not detected'}</dd>
          </dl>
          <dl class="kv">
            <dt>Connection type</dt><dd>{connName[rec.conn]}{ni.supported ? ` (browser says ${ni.kind}${(ni as any).effective ? `, ${(ni as any).effective}` : ''})` : ''}</dd>
            <dt>Idle ping p50 / p90</dt><dd>{rec.latency ? `${rec.latency.median.toFixed(1)} / ${rec.latency.p90.toFixed(1)} ms` : '—'}</dd>
            <dt>Loaded ping ↓ / ↑</dt><dd>{rec.loadedDown?.toFixed(0) ?? '—'} / {rec.loadedUp?.toFixed(0) ?? '—'} ms</dd>
            <dt>Data used</dt><dd>{fmtBytes(rec.bytesUsed)}</dd>
            <dt>Method</dt><dd>{run.result?.download.streams ?? '—'} parallel streams, warm-up excluded</dd>
            <dt>Device</dt><dd>{dev ? `${dev.os} · ${dev.browser} · ${dev.cores ?? '?'} cores${dev.memory ? ` · ${dev.memory} GB` : ''}` : '—'}</dd>
            <dt>Screen / locale</dt><dd>{dev ? `${dev.screen} · ${dev.language} · ${dev.timezone}` : '—'}</dd>
            <dt>Packet loss</dt><dd class="muted">Needs a TURN relay (planned)</dd>
          </dl>
        </div>
      {/if}
    </div>

    <div class="panel pad second">
      <div>
        <h2 class="h2">Get a second opinion</h2>
        <p class="small muted" style="margin-top:4px">Run M-Lab's independent NDT test against a different server network. If both agree, the number is solid.</p>
      </div>
      {#if mlab.state === 'idle'}
        <button class="btn" onclick={() => (mlab.state = 'consent')}>Run M-Lab test</button>
      {:else if mlab.state === 'consent'}
        <div class="consent fade-in">
          <p class="small">M-Lab publishes every test as open research data, <b>including your IP address</b>. Linewise sends nothing else.</p>
          <div class="row"><button class="btn primary sm" onclick={doMlab}>I agree, run it</button><button class="btn ghost sm" onclick={() => (mlab.state = 'idle')}>Cancel</button></div>
        </div>
      {:else if mlab.state === 'running'}
        <p class="num">{mlab.phase || 'Finding server'} · {fmtMbps(mlab.live)} Mbps</p>
      {:else if mlab.state === 'done' && mlab.res}
        <dl class="mlab">
          <div><dt class="eyebrow">M-Lab down</dt><dd class="num">{fmtMbps(mlab.res.down)}</dd></div>
          <div><dt class="eyebrow">M-Lab up</dt><dd class="num">{fmtMbps(mlab.res.up)}</dd></div>
          <div><dt class="eyebrow">Server</dt><dd class="small">{mlab.res.server ?? '—'}</dd></div>
        </dl>
      {:else}
        <p class="small err">M-Lab test failed. Their servers may be busy; try later.</p>
      {/if}
    </div>

    <div class="row">
      <button class="btn" onclick={copySummary}><Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied' : 'Copy summary'}</button>
      <a class="btn ghost" href="#/isp">See history & ISP report <Icon name="arrow" size={16} /></a>
    </div>
  </section>
{:else if !running() && !rec}
  <section class="explain stagger">
    <div><span class="k num">01</span><p class="h3">Not just speed</p><p class="small muted">We measure lag while the line is busy, the thing that actually ruins games and calls on "fast" plans.</p></div>
    <div><span class="k num">02</span><p class="h3">Advice, not numbers</p><p class="small muted">Every result comes with what it means for gaming, calls, 4K and uploads, plus what to fix.</p></div>
    <div><span class="k num">03</span><p class="h3">Private by default</p><p class="small muted">No account. History stays on this device. Tests run against Cloudflare's network.</p></div>
  </section>
{/if}

<style>
  .hero { display: flex; flex-direction: column; gap: 22px; }
  .head { align-items: flex-end; gap: 20px; }
  .connsel { display: flex; flex-direction: column; gap: 6px; min-width: 300px; }
  .instrument { display: grid; grid-template-columns: minmax(300px, 0.9fr) minmax(0, 1.4fr); overflow: hidden; }
  .readout-area { padding: 24px 26px 24px; border-right: 1px solid var(--line); display: flex; flex-direction: column; min-width: 0; }
  .trace-area { padding: 24px 18px 14px 8px; display: flex; align-items: flex-end; min-width: 0; }
  .phase-line { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .steps { list-style: none; padding: 0; display: flex; gap: 4px; }
  .steps li { font: 500 11px/1 var(--mono); color: var(--mut); padding: 5px 7px; border-radius: 5px; transition: color 200ms ease, background-color 200ms ease; }
  .steps li.done { color: var(--fg-2); }
  .steps li.now { color: var(--fg); background: var(--bg-3); box-shadow: inset 0 0 0 1px var(--line-2); }
  .readout { display: flex; align-items: baseline; gap: 12px; margin: 26px 0 24px; min-height: 120px; }
  .big { font-size: clamp(76px, 9vw, 132px); line-height: 0.85; font-weight: 500; letter-spacing: -0.065em; }
  .unit { font-size: 17px; color: var(--mut); }
  .controls { gap: 16px; margin-top: auto; }
  .go { min-width: 170px; }
  .saver { display: flex; align-items: center; gap: 8px; font-size: 14px; cursor: pointer; user-select: none; }
  .saver input { accent-color: var(--fg); width: 16px; height: 16px; }
  .err { color: var(--st-bad); display: flex; gap: 6px; align-items: center; margin-top: 14px; }

  .results { display: flex; flex-direction: column; gap: 16px; margin-top: 18px; }
  .vtext { font-size: clamp(20px, 2.2vw, 26px); line-height: 1.3; letter-spacing: -0.02em; margin: 8px 0 22px; max-width: 40ch; text-wrap: pretty; }
  .uses { display: grid; grid-template-columns: repeat(5, 1fr); gap: 1px; background: var(--line); border: 1px solid var(--line); border-radius: var(--r2); overflow: hidden; }
  .use { background: var(--bg-2); padding: 14px; display: flex; flex-direction: column; gap: 8px; }
  .stats { display: grid; grid-template-columns: repeat(5, 1fr); }
  .stats > div { padding: 18px 20px; border-right: 1px solid var(--line); }
  .stats > div:last-child { border-right: 0; }
  .stats dt { display: flex; align-items: center; gap: 6px; }
  .stats dd { font-size: 34px; font-weight: 500; letter-spacing: -0.04em; margin: 10px 0 4px; }
  .stats dd small { font-size: 13px; color: var(--mut); letter-spacing: 0; margin-left: 5px; }
  .grid2 { display: grid; grid-template-columns: 1.1fr 1fr; gap: 16px; }
  .bl { font-size: 13px; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--line-2); }
  .tips { list-style: none; padding: 0; margin-top: 14px; display: flex; flex-direction: column; gap: 14px; }
  .tips li { display: flex; gap: 12px; }
  .ti { flex: none; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: var(--bg-3); color: var(--mut); }
  .tips li[data-s='fix'] .ti { color: var(--st-poor); background: color-mix(in oklab, var(--st-poor) 12%, transparent); }
  .tips li[data-s='good'] .ti { color: var(--st-great); background: color-mix(in oklab, var(--st-great) 12%, transparent); }
  .tips p.small { margin-top: 3px; }
  .disclose { width: 100%; display: flex; justify-content: space-between; align-items: center; background: none; border: 0; cursor: pointer; padding: 0; text-align: left; }
  .chev { display: grid; transition: transform 220ms var(--ease-out); color: var(--mut); }
  .chev.open { transform: rotate(45deg); }
  .details { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 18px; }
  .second { display: flex; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; }
  .consent { display: flex; flex-direction: column; gap: 10px; max-width: 420px; }
  .mlab { display: flex; gap: 24px; }
  .mlab dd { font-size: 22px; margin-top: 4px; }
  .explain { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-top: 36px; }
  .explain .k { font-size: 12px; color: var(--mut); display: block; margin-bottom: 10px; }
  .explain .h3 { margin-bottom: 4px; }

  @media (max-width: 1100px) {
    .instrument { grid-template-columns: minmax(0, 1fr); }
    .readout-area { border-right: 0; border-bottom: 1px solid var(--line); }
    .uses { grid-template-columns: repeat(3, 1fr); }
    .grid2 { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 860px) {
    .head { flex-direction: column; align-items: stretch; }
    .connsel { min-width: 0; }
    .h1 { font-size: 23px; }
    .readout-area { padding: 18px; }
    .readout { margin: 18px 0; min-height: 96px; }
    .trace-area { padding: 18px 10px 10px 0; }
    .uses { grid-template-columns: 1fr 1fr; }
    .stats { grid-template-columns: 1fr 1fr; }
    .stats > div { border-bottom: 1px solid var(--line); }
    .stats > div:nth-child(2n) { border-right: 0; }
    .stats > div:last-child { grid-column: span 2; border-bottom: 0; }
    .stats dd { font-size: 28px; }
    .details { grid-template-columns: minmax(0, 1fr); }
    .explain { grid-template-columns: minmax(0, 1fr); gap: 18px; }
    .controls .go { flex: 1; }
  }
</style>
