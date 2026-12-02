<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Grade from '../ui/Grade.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import ScoreRing from '../ui/ScoreRing.svelte';
  import StabilityStrip from '../ui/StabilityStrip.svelte';
  import Explain from '../ui/Explain.svelte';
  import { app } from '../../lib/store.svelte';
  import { follow } from '../../lib/motion/follow';
  import { levelLabel } from '../../lib/analysis/grade';
  import { columns, diagnose, fmtClock, stabilityHeadline, suitability } from '../../lib/analysis/stability';
  import { gaps, INTERVAL, liveStats, probes, stab, startStability, stopStability, toStats } from '../../lib/stability.svelte';
  import { running as speedRunning, detectedConn } from '../../lib/runner.svelte';

  const DURS = [
    { value: '60000', label: '1 min' },
    { value: '300000', label: '5 min' },
    { value: '1800000', label: '30 min' },
    { value: '0', label: 'Until I stop' },
  ];
  let dur = $state(String(stab.durationMs));

  const runningNow = $derived(stab.state === 'running');
  // Live figures recompute on every probe (2 per second): cheap even at thousands of probes.
  const s = $derived.by(() => {
    void stab.n;
    if (stab.state !== 'idle' && probes.length) return liveStats();
    const last = app.stability[0];
    return last ? toStats(last) : null;
  });
  const shownRec = $derived(stab.state === 'done' ? stab.record : stab.state === 'idle' ? (app.stability[0] ?? null) : null);

  // Chart columns: live from probes, or the saved binned timeline.
  let stripW = $state(720);
  const view = $derived.by(() => {
    void stab.n;
    if (stab.state === 'running') {
      const lastT = (probes.at(-1)?.t ?? 0) + INTERVAL;
      const planned = stab.durationMs > 0 ? stab.durationMs + stab.pausedMs : Math.max(60_000, Math.ceil(lastT / 60_000) * 60_000);
      const span = Math.max(planned, lastT);
      const n = Math.max(30, Math.min(240, Math.round(span / INTERVAL), Math.floor(stripW / 3)));
      return { cols: columns(probes, span, n), span, gaps: [...gaps], at: Date.now() - (probes.at(-1)?.t ?? 0) };
    }
    if (shownRec) return { cols: shownRec.cols, span: shownRec.spanMs, gaps: shownRec.gaps, at: shownRec.at };
    return null;
  });

  // Live readout: the latest ping, gliding between probes.
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = $state(0);
  const f = follow((v) => (shown = v), { reduce });
  $effect(() => {
    if (stab.last != null) f.set(stab.last);
  });
  $effect(() => () => f.destroy());

  const remaining = $derived(stab.durationMs > 0 ? Math.max(0, stab.durationMs - stab.activeMs) : null);
  const suits = $derived(s && !runningNow ? suitability(s) : []);
  const findings = $derived(s && !runningNow ? diagnose(s, { conn: shownRec?.conn ?? detectedConn() }) : []);
  const when = (t: number) => (view ? new Date(view.at + t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');

  function go() {
    startStability(Number(dur));
  }
</script>

<div class="instrument panel">
  <div class="readout-area">
    <div class="phase-line">
      <span class="eyebrow">{runningNow ? 'Watching your connection' : stab.state === 'done' ? 'Stability check done' : 'Stability check'}</span>
      {#if runningNow}
        <span class="small muted num">{fmtClock(stab.activeMs)}{remaining != null ? ` / ${fmtClock(stab.durationMs)}` : ''}</span>
      {/if}
    </div>

    {#if runningNow || stab.state === 'done'}
      <div class="readout" aria-live={runningNow ? 'off' : 'polite'}>
        <span class="big num">{stab.last == null && runningNow ? '—' : Math.round(shown)}</span>
        <span class="unit num">ms ping</span>
      </div>
    {:else}
      <p class="intro">Sends a tiny request every half second and watches for the things a speed test misses: <b>drops</b>, <b>requests that never come back</b> and <b>lag spikes</b>. Run it while the problem usually happens, like during a call or a match.</p>
    {/if}

    {#if s && (runningNow || stab.state === 'done')}
      <dl class="live">
        <div><dt>Typical <Explain k="typical" label="typical ping" /></dt><dd class="num">{Number.isFinite(s.median) ? Math.round(s.median) : '—'}<small>ms</small></dd></div>
        <div><dt>Wobble <Explain k="wobble" /></dt><dd class="num">±{s.jitter.toFixed(1)}<small>ms</small></dd></div>
        <div><dt>No answer <Explain k="noanswer" label="no answer" /></dt><dd class="num" class:warn={s.lossPct >= 1}>{s.lossPct.toFixed(1)}<small>%</small></dd></div>
        <div><dt>Drops <Explain k="drops" /></dt><dd class="num" class:warn={s.drops.length > 0}>{s.drops.length}</dd></div>
      </dl>
    {/if}

    <div class="dur">
      <span class="small muted">How long</span>
      <div class:disabled={runningNow}><Segmented label="Duration" bind:value={dur} options={DURS} /></div>
    </div>

    <div class="controls row">
      {#if runningNow}
        <button class="btn lg" onclick={stopStability}><Icon name="x" size={18} /> {stab.durationMs ? 'Stop' : 'Stop & show result'}</button>
      {:else}
        <button class="btn lg primary go" onclick={go} disabled={speedRunning()}>
          {stab.state === 'done' ? 'Run again' : 'Start watching'} <Icon name="arrow" size={18} />
        </button>
      {/if}
      <span class="small muted keep">
        {#if runningNow}
          {stab.wakeLock ? 'Screen kept awake. ' : ''}Keep this tab open; switching apps pauses the check.
        {:else}
          Uses under 2 MB even for 30 minutes.
        {/if}
      </span>
    </div>
    {#if stab.pausedMs > 1000}
      <p class="paused small" role="status"><Icon name="info" size={15} /> Paused for {fmtClock(stab.pausedMs)} while this tab was in the background. Browsers slow hidden tabs down, so that time is left out rather than counted as failures.</p>
    {/if}
  </div>
  <div class="trace-area" bind:clientWidth={stripW}>
    {#if view && s}
      <StabilityStrip cols={view.cols} spanMs={view.span} median={s.median} spikeAt={s.spikeAt} gaps={view.gaps} startedAt={view.at} />
    {:else}
      <div class="empty small muted">
        <Icon name="pulse" size={22} />
        <span>Your timeline appears here: every drop, spike and missed request, minute by minute.</span>
      </div>
    {/if}
  </div>
</div>

{#if s && shownRec && !runningNow}
  <section class="results stagger">
    <div class="answer panel pad">
      <ScoreRing score={s.score} level={s.level} label="Stability score" />
      <div class="answer-body">
        <p class="eyebrow">{levelLabel[s.level]} stability <Explain k="stability" label="the stability score" /> · {fmtClock(s.durationMs)} watched · {new Date(shownRec.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
        <p class="vtext">{stabilityHeadline(s)}</p>
      </div>
    </div>

    <dl class="highlights panel">
      <div><dt class="eyebrow">Longest stable stretch</dt><dd class="num">{fmtClock(s.longestStableMs)}</dd><p class="small muted">no drops or spikes</p></div>
      <div><dt class="eyebrow">Worst spike</dt><dd class="num">{s.highest ? Math.round(s.highest.ms!) : '—'}<small>ms</small></dd><p class="small muted">{s.highest ? `at ${when(s.highest.t)}` : ''}</p></div>
      <div><dt class="eyebrow">No answer</dt><dd class="num">{s.failed}</dd><p class="small muted num">of {s.probes} requests</p></div>
      <div><dt class="eyebrow">Drops</dt><dd class="num">{s.drops.length}</dd><p class="small muted">{s.drops.length ? `longest ${Math.round(s.longestDrop / 1000)} s, at ${when(s.drops.find((d) => d.dur === s.longestDrop)!.t)}` : 'none'}</p></div>
    </dl>

    <div class="grid2">
      <div class="panel pad">
        <h2 class="h2">How it would have felt</h2>
        <ul class="suits">
          {#each suits as u (u.id)}
            <li><div class="row between"><span class="h3">{u.label}</span><Grade level={u.level} compact /></div><p class="small muted">{u.why}</p></li>
          {/each}
        </ul>
      </div>
      <div class="panel pad">
        <h2 class="h2">What it means</h2>
        <ul class="tips">
          {#each findings as t, i (i)}
            <li data-s={t.severity}>
              <span class="ti"><Icon name={t.severity === 'fix' ? 'alert' : t.severity === 'good' ? 'check' : 'info'} size={16} /></span>
              <div><p class="h3">{t.title}</p><p class="small muted">{t.body}</p></div>
            </li>
          {/each}
        </ul>
      </div>
    </div>

    {#if app.stability.length > 1}
      <div class="panel pad">
        <h2 class="h2">Earlier checks</h2>
        <table class="runs small">
          <thead><tr><th>When</th><th>Length</th><th>Score</th><th>Drops</th><th>No answer</th><th>Typical</th></tr></thead>
          <tbody>
            {#each app.stability.slice(0, 8) as r (r.id)}
              <tr>
                <td>{new Date(r.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</td>
                <td class="num">{fmtClock(r.durationMs)}</td>
                <td class="num">{r.score}</td>
                <td class="num">{r.drops.length}</td>
                <td class="num">{r.lossPct.toFixed(1)}%</td>
                <td class="num">{Math.round(r.median)} ms</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </section>
{/if}

<style>
  .instrument { display: grid; grid-template-columns: minmax(300px, 0.9fr) minmax(0, 1.4fr); overflow: hidden; }
  .readout-area { padding: 24px 26px; border-right: 1px solid var(--line); display: flex; flex-direction: column; gap: 18px; min-width: 0; }
  .trace-area { padding: 24px 18px 14px 8px; display: flex; align-items: flex-end; min-width: 0; }
  .phase-line { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
  .readout { display: flex; align-items: baseline; gap: 12px; min-height: 96px; }
  .big { font-size: clamp(64px, 7vw, 104px); line-height: 0.85; font-weight: 500; letter-spacing: -0.065em; }
  .unit { font-size: 17px; color: var(--mut); }
  .intro { color: var(--fg-2); max-width: 46ch; text-wrap: pretty; }
  .intro b { font-weight: 600; color: var(--fg); }
  .live { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .live dt { font: 500 11px/1.2 var(--mono); text-transform: uppercase; letter-spacing: 0.06em; color: var(--mut); }
  .live dd { font-size: 20px; font-weight: 500; margin-top: 4px; letter-spacing: -0.03em; }
  .live dd small { font-size: 11px; color: var(--mut); margin-left: 3px; }
  .warn { color: var(--st-poor); }
  .dur { display: flex; flex-direction: column; gap: 6px; }
  .disabled { opacity: 0.5; pointer-events: none; }
  .controls { gap: 14px; margin-top: auto; }
  .go { min-width: 190px; }
  .keep { max-width: 30ch; }
  .paused { display: flex; gap: 8px; align-items: flex-start; color: var(--fg-2); }
  .paused :global(svg) { flex: none; margin-top: 2px; color: var(--mut); }
  .empty { width: 100%; min-height: 170px; border: 1px dashed var(--line-2); border-radius: var(--r2); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; text-align: center; padding: 20px; }

  .results { display: flex; flex-direction: column; gap: 16px; margin-top: 18px; }
  .answer { display: flex; gap: 24px; align-items: center; }
  .answer-body { min-width: 0; }
  .vtext { font-size: clamp(19px, 2.1vw, 24px); line-height: 1.3; letter-spacing: -0.02em; margin-top: 8px; max-width: 46ch; text-wrap: pretty; }
  .highlights { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .highlights > div { padding: 18px 20px; border-right: 1px solid var(--line); }
  .highlights > div:last-child { border-right: 0; }
  .highlights dd { font-size: 30px; font-weight: 500; letter-spacing: -0.04em; margin: 10px 0 4px; }
  .highlights dd small { font-size: 13px; color: var(--mut); letter-spacing: 0; margin-left: 5px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .suits { list-style: none; padding: 0; margin-top: 14px; display: flex; flex-direction: column; gap: 12px; }
  .suits p { margin-top: 3px; }
  .tips { list-style: none; padding: 0; margin-top: 14px; display: flex; flex-direction: column; gap: 14px; }
  .tips li { display: flex; gap: 12px; }
  .ti { flex: none; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: var(--bg-3); color: var(--mut); }
  .tips li[data-s='fix'] .ti { color: var(--st-poor); background: color-mix(in oklab, var(--st-poor) 12%, transparent); }
  .tips li[data-s='good'] .ti { color: var(--st-great); background: color-mix(in oklab, var(--st-great) 12%, transparent); }
  .tips p.small { margin-top: 3px; }
  .runs { width: 100%; border-collapse: collapse; margin-top: 12px; }
  .runs th { text-align: left; font: 500 11px/1.2 var(--mono); text-transform: uppercase; letter-spacing: 0.06em; color: var(--mut); padding: 0 8px 8px 0; }
  .runs td { padding: 8px 8px 8px 0; border-top: 1px solid var(--line); }

  @media (max-width: 1100px) {
    .instrument { grid-template-columns: minmax(0, 1fr); }
    .readout-area { border-right: 0; border-bottom: 1px solid var(--line); }
    .grid2 { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 860px) {
    .readout-area { padding: 18px; }
    .trace-area { padding: 18px 10px 10px 0; }
    .live dd { font-size: 17px; }
    .answer { flex-direction: column; align-items: flex-start; gap: 16px; }
    .highlights { grid-template-columns: 1fr 1fr; }
    .highlights > div { border-bottom: 1px solid var(--line); }
    .highlights > div:nth-child(2n) { border-right: 0; }
    .highlights > div:nth-last-child(-n + 2) { border-bottom: 0; }
    .highlights dd { font-size: 26px; }
    .runs th:nth-child(6), .runs td:nth-child(6) { display: none; }
    .controls .go { flex: 1; }
  }
</style>
