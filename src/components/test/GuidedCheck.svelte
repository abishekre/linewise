<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Grade from '../ui/Grade.svelte';
  import { app, save } from '../../lib/store.svelte';
  import { run, start, stop, running, detectedConn } from '../../lib/runner.svelte';
  import { stab, startStability, stopStability, liveStats } from '../../lib/stability.svelte';
  import { fmtLive } from '../../lib/analysis/grade';
  import { fmtClock } from '../../lib/analysis/stability';
  import { guidedVerdict, PROBLEMS, type GuidedResult, type Problem, type RegionPing } from '../../lib/analysis/guided';
  import { REGIONS, pingUrl } from '../../lib/engine/probes';

  let { problem, onclose }: { problem: Problem; onclose: () => void } = $props();
  const def = $derived(PROBLEMS.find((p) => p.id === problem)!);

  type StepId = 'speed' | 'regions' | 'stability';
  const STEP_LABEL: Record<StepId, string> = { speed: 'Speed & lag under load', regions: 'Ping to game regions', stability: 'Watch for drops (1 min)' };
  const steps = $derived<StepId[]>(problem === 'calls' ? ['speed', 'stability'] : problem === 'games' ? ['speed', 'regions', 'stability'] : ['speed']);

  let phase = $state<'intro' | 'running' | 'done' | 'stopped'>('intro');
  let current = $state(0);
  let regions = $state<RegionPing[]>([]);
  let result = $state<GuidedResult | null>(null);
  let planInput = $state(app.plan.down ? String(app.plan.down) : '');
  let cancelled = false;

  const GAME_REGIONS = ['ap-south-1', 'ap-south-2', 'ap-southeast-1', 'me-central-1', 'eu-central-1', 'ap-northeast-1'];

  async function begin() {
    if (problem === 'slow' && planInput && Number(planInput) > 0) {
      app.plan.down = Number(planInput);
      save();
    }
    phase = 'running';
    cancelled = false;
    let stabStats = null;
    for (let i = 0; i < steps.length; i++) {
      if (cancelled) return;
      current = i;
      const st = steps[i];
      if (st === 'speed') {
        const rec = await start({ label: def.label });
        if (!rec) return void (phase = 'stopped');
      } else if (st === 'regions') {
        const list = REGIONS.filter((r) => GAME_REGIONS.includes(r.id));
        regions = list.map((r) => ({ id: r.id, name: r.city, ms: null }));
        for (let k = 0; k < list.length; k += 3) {
          const batch = list.slice(k, k + 3);
          const res = await Promise.all(batch.map((r) => pingUrl(r.url, 3)));
          res.forEach((x, j) => {
            const idx = regions.findIndex((r) => r.id === batch[j].id);
            regions[idx] = { ...regions[idx], ms: x?.min ?? null };
          });
          if (cancelled) return;
        }
      } else if (st === 'stability') {
        const rec = await startStability(60_000);
        if (!rec || cancelled) return void (phase = 'stopped');
        stabStats = liveStats();
      }
    }
    if (!run.record) return void (phase = 'stopped');
    const r = run.record;
    result = guidedVerdict({
      problem,
      m: { down: r.down, up: r.up, idle: r.idle, jitter: r.jitter, loadedDown: r.loadedDown, loadedUp: r.loadedUp },
      conn: detectedConn(),
      plan: app.plan,
      stab: stabStats,
      regions,
    });
    phase = 'done';
  }

  function cancel() {
    cancelled = true;
    if (running()) stop();
    if (stab.state === 'running') stopStability();
    phase = 'stopped';
  }

  const stepState = (i: number) => (phase === 'done' || i < current ? 'done' : phase === 'running' && i === current ? 'now' : 'todo');
  const estMB = $derived(run.dataSaver ? 25 : app.history[0] ? Math.max(10, Math.round(app.history[0].bytesUsed / 1e6)) : 150);
</script>

<section class="guided panel pad" aria-live="polite">
  <div class="row between top">
    <div>
      <p class="eyebrow">Guided check</p>
      <h2 class="h2">{def.label}</h2>
    </div>
    <button class="btn ghost sm" onclick={phase === 'running' ? cancel : onclose} aria-label="Close guided check"><Icon name="x" size={16} /> {phase === 'running' ? 'Cancel' : 'Close'}</button>
  </div>

  {#if phase === 'intro'}
    <p class="lede">{def.runs}. Takes about {Math.ceil(def.minutes)} min and uses roughly {estMB} MB{run.dataSaver ? ' (data saver on)' : ''}.</p>
    {#if problem === 'slow'}
      <label class="field plan">
        <span>Plan speed you pay for (optional, makes the answer sharper)</span>
        <div class="row"><input class="input num" inputmode="decimal" placeholder="e.g. 100" bind:value={planInput} /><span class="muted small">Mbps</span></div>
      </label>
    {/if}
    {#if problem !== 'slow' && detectedConn() === 'wifi'}
      <p class="small muted hint"><Icon name="info" size={14} /> Run it where the problem happens, and keep this screen open until it finishes.</p>
    {/if}
    <div class="row"><button class="btn lg primary" onclick={begin} disabled={running() || stab.state === 'running'}>Start the check <Icon name="arrow" size={18} /></button></div>
  {:else}
    <ol class="steps">
      {#each steps as st, i (st)}
        {@const s = stepState(i)}
        <li data-s={s}>
          <span class="dot">{#if s === 'done'}<Icon name="check" size={14} />{:else}{i + 1}{/if}</span>
          <span class="lbl">{STEP_LABEL[st]}</span>
          {#if s === 'now'}
            <span class="liveval num small">
              {#if st === 'speed'}{run.phase === 'latency' ? 'measuring ping…' : `${fmtLive(run.live)} Mbps ${run.phase === 'upload' ? 'up' : 'down'}`}
              {:else if st === 'regions'}{regions.filter((r) => r.ms != null).length}/{regions.length || 6}
              {:else}{fmtClock(stab.activeMs)} / 1:00{stab.last != null ? ` · ${Math.round(stab.last)} ms` : ''}{/if}
            </span>
          {/if}
        </li>
      {/each}
    </ol>

    {#if phase === 'done' && result}
      <div class="verdict fade-in">
        <Grade level={result.level} />
        <p class="vtext">{result.headline}</p>
        <ul class="tips">
          {#each result.findings as t, i (i)}
            <li data-s={t.severity}>
              <span class="ti"><Icon name={t.severity === 'fix' ? 'alert' : t.severity === 'good' ? 'check' : 'info'} size={16} /></span>
              <div><p class="h3">{t.title}</p>{#if t.body}<p class="small muted">{t.body}</p>{/if}</div>
            </li>
          {/each}
        </ul>
        {#if result.next.length}
          <div class="row next">
            {#each result.next as n (n.href)}<a class="btn sm" href={n.href}>{n.label} <Icon name="arrow" size={14} /></a>{/each}
          </div>
        {/if}
      </div>
    {:else if phase === 'stopped'}
      <p class="small muted">Check stopped. {run.error || 'Start it again when you are ready.'}</p>
      <div class="row"><button class="btn" onclick={begin}>Try again</button></div>
    {/if}
  {/if}
</section>

<style>
  .guided { display: flex; flex-direction: column; gap: 16px; }
  .top { align-items: flex-start; }
  .h2 { margin-top: 4px; }
  .plan { max-width: 360px; }
  .plan .input { max-width: 140px; }
  .hint { display: flex; gap: 6px; align-items: center; }
  .steps { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .steps li { display: flex; align-items: center; gap: 12px; color: var(--mut); transition: color 200ms ease; }
  .steps li[data-s='now'], .steps li[data-s='done'] { color: var(--fg); }
  .dot { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; font: 500 12px/1 var(--mono); box-shadow: inset 0 0 0 1px var(--line-2); flex: none; transition: background-color 200ms ease; }
  li[data-s='now'] .dot { box-shadow: inset 0 0 0 1.5px var(--fg); animation: breathe 1.4s ease-in-out infinite; }
  li[data-s='done'] .dot { background: var(--bg-3); color: var(--st-great); }
  @keyframes breathe { 50% { box-shadow: inset 0 0 0 1.5px var(--faint); } }
  .liveval { margin-left: auto; color: var(--fg-2); }
  .verdict { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; border-top: 1px solid var(--line); padding-top: 16px; }
  .vtext { font-size: clamp(18px, 2vw, 22px); line-height: 1.3; letter-spacing: -0.02em; max-width: 50ch; text-wrap: pretty; }
  .tips { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 14px; width: 100%; }
  .tips li { display: flex; gap: 12px; }
  .ti { flex: none; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: var(--bg-3); color: var(--mut); }
  .tips li[data-s='fix'] .ti { color: var(--st-poor); background: color-mix(in oklab, var(--st-poor) 12%, transparent); }
  .tips li[data-s='good'] .ti { color: var(--st-great); background: color-mix(in oklab, var(--st-great) 12%, transparent); }
  .tips p.small { margin-top: 3px; }
  .next { margin-top: 4px; }
  @media (prefers-reduced-motion: reduce) { li[data-s='now'] .dot { animation: none; } }
</style>
