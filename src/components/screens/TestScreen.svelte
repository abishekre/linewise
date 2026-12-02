<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Grade from '../ui/Grade.svelte';
  import Trace from '../ui/Trace.svelte';
  import LatencyDots from '../ui/LatencyDots.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Explain from '../ui/Explain.svelte';
  import StabilityPanel from '../test/StabilityPanel.svelte';
  import GuidedCheck from '../test/GuidedCheck.svelte';
  import { PROBLEMS, type Problem } from '../../lib/analysis/guided';
  import { stab, startStability, stopStability } from '../../lib/stability.svelte';
  import { run, running, start, stop, currentConn, setConn, refreshMeta, net } from '../../lib/runner.svelte';
  import { connLabel } from '../../lib/analysis/conntype';
  import { guessOs, netInfo, deviceInfo } from '../../lib/engine/meta';
  import { app, save } from '../../lib/store.svelte';
  import { bufferbloat, fmtBytes, fmtLive, fmtMbps, spread, unitMbps, useCaseGrades, verdict, type Metrics } from '../../lib/analysis/grade';
  import { insights } from '../../lib/analysis/insights';
  import { runMlab, type MlabResult } from '../../lib/engine/mlab';
  import type { ConnKind, Profile } from '../../lib/types';
  import { follow } from '../../lib/motion/follow';
  import { coloName } from '../../data/colos';

  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The sampler ticks every 200 ms; the follower glides between ticks so the number climbs
  // steadily instead of jumping, stalling and overshooting.
  let shown = $state(0);
  const readout = follow((v) => (shown = v), { reduce });
  $effect(() => {
    readout.set(run.live);
  });
  $effect(() => () => readout.destroy());

  // Sub-routes: #/test · #/test/stability · #/test/check/<problem>
  const parts = typeof location !== 'undefined' ? location.hash.replace(/^#\/?/, '').split('/') : [];
  let mode = $state<'speed' | 'stability'>(parts[1] === 'stability' || stab.state === 'running' ? 'stability' : 'speed');
  let problem = $state<Problem | null>(parts[1] === 'check' && PROBLEMS.some((p) => p.id === parts[2] && !p.href) ? (parts[2] as Problem) : null);
  $effect(() => {
    const h = problem ? `#/test/check/${problem}` : mode === 'stability' ? '#/test/stability' : '#/test';
    const cur = location.hash;
    // Only rewrite our own sub-route: on first load the app may be heading to another screen.
    if (cur && !cur.startsWith('#/test')) return;
    if (!cur && h === '#/test') return;
    if (cur !== h) history.replaceState(null, '', h);
  });
  // In-screen links (e.g. "Run a longer stability check") change the hash without remounting.
  $effect(() => {
    const on = () => {
      const q = location.hash.replace(/^#\/?/, '').split('/');
      if (q[0] !== 'test') return;
      if (q[1] === 'stability') {
        mode = 'stability';
        problem = null;
      } else if (q[1] === 'check' && PROBLEMS.some((x) => x.id === q[2] && !x.href)) {
        mode = 'speed';
        problem = q[2] as Problem;
      } else if (!q[1]) problem = null;
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  });
  // Space (from the app shell): start or stop whatever this screen is showing.
  $effect(() => {
    const on = () => {
      if (mode === 'stability') {
        if (stab.state === 'running') stopStability();
        else if (!running()) startStability(stab.durationMs || 60_000);
      } else if (running()) stop();
      else if (stab.state !== 'running') go();
    };
    addEventListener('lw:toggle', on);
    return () => removeEventListener('lw:toggle', on);
  });

  // --- What matters to you? Asked after the first result, not before: never in the way of the test.
  const USES: { id: Profile | 'all'; label: string; focus: 'gaming' | 'calls' | 'streaming' | 'uploads' | 'browsing' | null }[] = [
    { id: 'gamer', label: 'Gaming', focus: 'gaming' },
    { id: 'wfh', label: 'Work & calls', focus: 'calls' },
    { id: 'household', label: 'Streaming', focus: 'streaming' },
    { id: 'creator', label: 'Uploading', focus: 'uploads' },
    { id: 'light', label: 'Browsing', focus: 'browsing' },
    { id: 'all', label: 'Everything', focus: null },
  ];
  let askUse = $state(false);
  function chooseUse(id: Profile | 'all') {
    if (id === 'all') app.showEvidence = true;
    else app.profile = id;
    app.profileSet = true;
    askUse = false;
    save();
  }
  const useLabel = $derived(USES.find((u) => u.id === app.profile)?.label ?? 'Everything');
  const focusGrade = $derived(app.profileSet && m ? grades.find((g) => g.id === USES.find((u) => u.id === app.profile)?.focus) ?? null : null);
  const orderedProblems = $derived(
    [...PROBLEMS].sort((a, b) => {
      const first = app.profile === 'gamer' ? 'games' : app.profile === 'wfh' || app.profile === 'creator' ? 'calls' : 'slow';
      return (a.id === first ? -1 : 0) - (b.id === first ? -1 : 0);
    }),
  );
  let guidedEl = $state<HTMLElement>();
  function pick(id: Problem) {
    const d = PROBLEMS.find((x) => x.id === id)!;
    if (d.href) return void (location.hash = d.href);
    mode = 'speed';
    problem = id;
    requestAnimationFrame(() => guidedEl?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }));
  }

  // --- Which network is this? One line: kind (detected, remembered or inferred) · provider · city.
  const ni = typeof window !== 'undefined' ? netInfo() : { kind: 'unknown' as ConnKind, supported: false };
  const cg = $derived(currentConn());
  const isPhone = typeof window !== 'undefined' && ['android', 'ios'].includes(guessOs());
  let pickConn = $state(false);
  let pickVal = $state<ConnKind>('wifi');
  function openPick() {
    pickVal = cg.kind;
    pickConn = true;
  }
  $effect(() => {
    if (pickConn && pickVal !== cg.kind) {
      setConn(pickVal);
      pickConn = false;
      refreshMeta().catch(() => {});
    }
  });
  const unsure = $derived(cg.confidence === 'likely' || cg.confidence === 'guess');
  const shortIsp = (n: string) => {
    const w = n.replace(/\b(broad ?band|internet|infocomm|communications?|telecom(munications)?|networks?|services?|limited|ltd|pvt|private)\b/gi, '').replace(/\s+/g, ' ').trim();
    return (w || n).split(' ').slice(0, 3).join(' ');
  };
  const netText = $derived(
    net.loading && !app.meta ? 'Finding your network…' : app.meta?.isp ? [shortIsp(app.meta.isp), app.meta.city].filter(Boolean).join(' · ') : app.meta?.ip ?? 'Network not identified',
  );

  // Data saver: on when the browser asks for it, on likely mobile data, or when set as the default.
  let saverAuto = false;
  $effect(() => {
    if (saverAuto || running()) return;
    if ((app.ready && app.saverDefault) || (cg.kind === 'cellular' && cg.confidence !== 'guess')) {
      saverAuto = true;
      run.dataSaver = true;
    }
  });
  if (ni.supported && (ni as any).saveData) run.dataSaver = true;
  if (ni.kind === 'cellular') run.dataSaver = true;

  // --- Run
  let instEl = $state<HTMLElement>();
  function go() {
    start();
    // Phones: bring the readout into view so the live number is what you watch.
    requestAnimationFrame(() => {
      const r = instEl?.getBoundingClientRect();
      if (r && (r.top < 0 || r.top > innerHeight * 0.4)) instEl?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  }

  const rec = $derived(run.record);
  const done = $derived(run.phase === 'done' && !!rec);
  const m = $derived<Metrics | null>(
    rec ? { down: rec.down, up: rec.up, idle: rec.idle, jitter: rec.jitter, loadedDown: rec.loadedDown, loadedUp: rec.loadedUp } : null,
  );
  const grades = $derived(m ? useCaseGrades(m) : []);
  const bloat = $derived(m ? bufferbloat(m) : null);
  const tips = $derived(
    m ? insights({ m, conn: rec!.conn, meta: app.meta ?? undefined, plan: app.plan, wifi: app.wifi, deviceCount: app.devices.reduce((s, d) => s + d.count, 0) || undefined, profile: app.profile }) : [],
  );
  const topFix = $derived(tips.find((t) => t.severity === 'fix') ?? tips.find((t) => t.severity === 'tip') ?? null);
  const warmD = $derived(rec?.method?.warmDownMs ?? Math.max(1500, run.durDown * 0.2));
  const sp = $derived(rec ? spread(run.result?.download.samples ?? rec.downSamples, warmD) : null);
  const estText = $derived(run.dataSaver ? 'up to 25 MB' : app.history[0] ? `about ${Math.max(5, Math.round(app.history[0].bytesUsed / 1e6))} MB last time` : 'more on faster lines');
  const last = $derived(!rec && app.history[0] ? app.history[0] : null);

  function ago(ts: number) {
    const s = (Date.now() - ts) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    return new Date(ts).toLocaleDateString([], { day: 'numeric', month: 'short' });
  }
  const secs = (ms: number) => `${Math.max(1, Math.round(ms / 1000))} s`;
  const methodLine = $derived.by(() => {
    if (!rec) return '';
    const md = rec.method;
    const bits = [`Cloudflare ${coloName(rec.colo ?? app.meta?.colo)}`.trim()];
    if (md) bits.push(`${secs(md.durDownMs)} down${md.durUpMs ? `, ${secs(md.durUpMs)} up` : ''}`, `${md.streamsDown} connections`);
    bits.push(fmtBytes(rec.bytesUsed));
    return bits.join(' · ');
  });

  const STEPS = [
    { id: 'latency', label: 'Latency' },
    { id: 'download', label: 'Download' },
    { id: 'upload', label: 'Upload' },
  ];
  const stepIdx = $derived(run.phase === 'done' ? 3 : STEPS.findIndex((s) => s.id === run.phase));
  const phaseText = $derived(
    run.phase === 'latency' ? 'Measuring latency' : run.phase === 'download' ? 'Measuring download' : run.phase === 'upload' ? 'Measuring upload' : run.phase === 'error' ? 'Test failed' : 'Ready',
  );

  let mlab = $state<{ state: 'idle' | 'consent' | 'running' | 'done' | 'error'; live: number; phase: string; res: MlabResult | null }>({ state: 'idle', live: 0, phase: '', res: null });
  async function doMlab() {
    mlab.state = 'running';
    try {
      mlab.res = await runMlab((p, v) => {
        mlab.phase = p;
        mlab.live = v;
      });
      mlab.state = 'done';
    } catch {
      mlab.state = 'error';
    }
  }

  const connName: Record<ConnKind, string> = { wifi: 'Wi-Fi', cellular: 'Mobile data', ethernet: 'Cable', unknown: 'Unknown' };
  let copied = $state<'' | 'text' | 'json'>('');
  function summaryText() {
    if (!rec || !m) return '';
    return [
      `Linewise · ${new Date(rec.at).toLocaleString()}`,
      `Download ${fmtMbps(rec.down)} Mbps · Upload ${fmtMbps(rec.up)} Mbps`,
      `Latency ${Math.round(rec.idle)} ms · Jitter ${rec.jitter.toFixed(1)} ms${bloat ? ` · Under load +${Math.round(bloat.added)} ms` : ''}`,
      `${connName[rec.conn]} · ${app.meta?.isp ?? ''} ${app.meta?.asn ?? ''}`.trim(),
      `Measured: ${methodLine}`,
      verdict(m),
    ].join('\n');
  }
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  async function share() {
    try {
      await navigator.share({ title: 'My internet connection', text: summaryText() });
    } catch {}
  }
  function copy(kind: 'text' | 'json') {
    if (!rec) return;
    const text = kind === 'text' ? summaryText() : JSON.stringify({ ...$state.snapshot(rec), pings: { idle: run.pingsIdle, download: run.pingsDown, upload: run.pingsUp } }, null, 2);
    navigator.clipboard.writeText(text).then(() => {
      copied = kind;
      setTimeout(() => (copied = ''), 1500);
    });
  }
  const dev = typeof window !== 'undefined' ? deviceInfo() : null;
</script>

<section class="hero">
  <header class="head">
    <h1 class="h1">{mode === 'speed' ? 'Speed test' : 'Stability check'}</h1>
    {#if pickConn}
      <div class="row pick fade-in">
        <Segmented label="Connection type" bind:value={pickVal} options={[{ value: 'wifi', label: 'Wi-Fi' }, { value: 'cellular', label: 'Mobile data' }, { value: 'ethernet', label: 'Cable' }]} />
        <button class="btn ghost sm" onclick={() => (pickConn = false)}>Done</button>
      </div>
    {:else}
      <button class="netline" onclick={openPick} title={cg.why} aria-label="Connection: {connLabel[cg.kind]}{unsure ? ', probably' : ''}, {netText}. Change connection type">
        <Icon name={cg.kind === 'cellular' ? 'phone' : cg.kind === 'ethernet' ? 'network' : 'wifi'} size={16} />
        <span class="nt"><b>{connLabel[cg.kind]}</b>{#if unsure}<span class="muted">&nbsp;(probably)</span>{/if}<span class="muted">&nbsp;· {netText}</span></span>
        <span class="chg">Change</span>
      </button>
    {/if}
  </header>

  <div class="modebar">
    <Segmented label="Test type" bind:value={mode} options={[{ value: 'speed', label: 'Speed' }, { value: 'stability', label: 'Stability over time' }]} />
  </div>

  {#if mode === 'stability'}
    <StabilityPanel />
  {:else}
    <div class="instrument panel" class:has-trace={running() || done} bind:this={instEl}>
      <div class="readout-area">
        {#if done && rec && m}
          <dl class="metrics fade-in" aria-label="Results">
            <div class="mx main">
              <dt><Icon name="down" size={14} /> Download <Explain k="download" /></dt>
              <dd class="num">{fmtMbps(rec.down)}<small>{unitMbps(rec.down)}</small></dd>
              {#if rec.peakDown >= rec.down}<p class="sub num">peak {fmtMbps(rec.peakDown)}</p>{/if}
            </div>
            <div class="mx main">
              <dt><Icon name="up" size={14} /> Upload <Explain k="upload" /></dt>
              <dd class="num">{fmtMbps(rec.up)}<small>{rec.up != null ? unitMbps(rec.up) : ''}</small></dd>
              {#if rec.peakUp != null && rec.up != null && rec.peakUp >= rec.up}<p class="sub num">peak {fmtMbps(rec.peakUp)}</p>{/if}
            </div>
            <div class="mx">
              <dt>Latency <Explain k="ping" label="latency" /></dt>
              <dd class="num">{Math.round(rec.idle)}<small>ms</small></dd>
              <p class="sub num">jitter {rec.jitter.toFixed(1)} ms</p>
            </div>
            <div class="mx">
              <dt>Under load <Explain k="load" label="lag under load" /></dt>
              <dd class="num">{bloat ? `+${Math.round(bloat.added)}` : '—'}<small>ms</small></dd>
              <p class="sub">{bloat ? (bloat.added < 30 ? 'barely changes' : bloat.added < 100 ? 'noticeable' : 'big jump') : 'not measured'}</p>
            </div>
          </dl>
        {:else}
          <div class="phase-line">
            <span class="label">{phaseText}</span>
            {#if running()}
              <ol class="steps" aria-label="Test progress">
                {#each STEPS as s, i}
                  <li class:done={stepIdx > i} class:now={stepIdx === i}>{s.label}</li>
                {/each}
              </ol>
            {/if}
          </div>
          <!-- Announce the landed result only; a live region updating every frame floods screen readers. -->
          <div class="readout" class:idle={!running()} aria-live="off">
            {#if running() && run.phase !== 'latency'}
              <span class="big num">{fmtLive(shown)}</span>
              <span class="unit num">{unitMbps(shown)} <span class="dir">{run.phase === 'upload' ? 'up' : 'down'}</span></span>
            {:else if running()}
              <span class="big num dim">{run.pingsIdle.length ? Math.round(run.pingsIdle.at(-1)!) : '—'}</span>
              <span class="unit num">ms</span>
            {/if}
          </div>
          {#if !running()}
            <p class="intro">Measures download, upload, latency and how much lag builds up while the line is busy. About {app.longTest && !run.dataSaver ? 40 : run.dataSaver ? 15 : 25} seconds.</p>
          {/if}
          {#if last && !running()}
            <p class="small muted lastline num">Last test {ago(last.at)} · {fmtMbps(last.down)} down · {fmtMbps(last.up)} up · {Math.round(last.idle)} ms</p>
          {/if}
        {/if}

        <div class="controls">
          {#if running()}
            <button class="btn lg" onclick={stop}><Icon name="x" size={18} /> Stop</button>
          {:else}
            <button class="btn lg primary go" onclick={go}>{rec ? 'Test again' : 'Start test'} <Icon name="arrow" size={18} /></button>
          {/if}
          <label class="saver">
            <input type="checkbox" bind:checked={run.dataSaver} disabled={running()} />
            <span>Data saver <span class="muted">· {estText}</span></span>
          </label>
        </div>
        {#if run.error}<p class="err small" role="alert"><Icon name="alert" size={16} /> {run.error}</p>{/if}
      </div>
      {#if running() || done}
        <div class="trace-area">
          <Trace
            down={run.down.length ? run.down : (rec?.downSamples ?? [])}
            up={run.up.length ? run.up : (rec?.upSamples ?? [])}
            downMs={run.durDown}
            upMs={run.durUp || 10000}
            live={running()}
            warmDown={rec?.method?.warmDownMs ?? null}
            warmUp={rec?.method?.warmUpMs ?? null}
            finalDown={done ? rec!.down : null}
            finalUp={done ? rec!.up : null}
            height={200}
          />
        </div>
      {/if}
    </div>
  {/if}
</section>

{#snippet problems(title: string)}
  <section class="problems">
    <h2 class="label">{title}</h2>
    <ul class="rows">
      {#each orderedProblems as p (p.id)}
        <li><button class="rowlink" class:on={problem === p.id} onclick={() => pick(p.id)}><span>{p.label}</span><Icon name="arrow" size={16} /></button></li>
      {/each}
    </ul>
  </section>
{/snippet}

{#if mode === 'speed' && problem}
  <div class="guided-wrap" bind:this={guidedEl}>
    {#key problem}<GuidedCheck {problem} onclose={() => (problem = null)} />{/key}
  </div>
{/if}

{#if mode === 'speed' && done && rec && m}
  <section class="results">
    {#if run.wasHidden}
      <p class="notice small" role="status"><Icon name="info" size={15} /> You switched away during the test. Browsers slow down hidden tabs, so these numbers may read low. Test again with this screen open.</p>
    {/if}

    <div class="answer">
      <p class="vtext" role="status">{verdict(m)}</p>
      {#if focusGrade && !askUse}
        <p class="foryou small"><span>For {focusGrade.label.toLowerCase()}:</span> <Grade level={focusGrade.level} compact /> <span class="muted">{focusGrade.why}</span> <button class="linkbtn small" onclick={() => (askUse = true)}>change</button></p>
      {/if}
      {#if !app.profileSet || askUse}
        <div class="usepick fade-in" role="group" aria-label="What matters most to you?">
          <span class="small muted">What matters most to you?</span>
          <div class="chips">
            {#each USES as u (u.id)}
              <button class="pickchip" class:on={app.profileSet && u.id === app.profile} onclick={() => chooseUse(u.id)}>{u.label}</button>
            {/each}
          </div>
        </div>
      {/if}
      <p class="method small muted">Measured against {methodLine}. <a href="#/more/how">How we measure</a></p>
      {#if sp?.unsteady}
        <p class="note small"><Icon name="info" size={15} /> <span>Download swung between <b class="num">{fmtMbps(sp.lo)}</b> and <b class="num">{fmtMbps(sp.hi)}</b> Mbps during the test, so treat the number as a rough guide. Run it again for a firmer reading.</span></p>
      {/if}
      {#if rec.method && rec.up != null && rec.method.durUpMs > 0 && rec.method.durUpMs < 3000}
        <p class="note small"><Icon name="info" size={15} /> <span>Upload ran for only {(rec.method.durUpMs / 1000).toFixed(1)} s{rec.method.saver ? ' (data saver cap)' : ''}, so its number is rough.{rec.method.saver ? ' Turn data saver off for a firmer reading.' : ''}</span></p>
      {:else if rec.method?.saver}
        <p class="small muted">Data-saver test: shorter, so less precise on fast lines.</p>
      {/if}
    </div>

    {#if run.connConf === 'guess'}
      <div class="connq fade-in" role="group" aria-label="Connection type">
        <span class="small">{isPhone ? 'Were you on Wi-Fi or mobile data?' : 'Was this computer on Wi-Fi or a cable?'} <span class="muted">It changes the advice, and we'll remember it for this network.</span></span>
        <div class="row">
          <button class="btn sm" onclick={() => setConn('wifi')}><Icon name="wifi" size={15} /> Wi-Fi</button>
          {#if isPhone}<button class="btn sm" onclick={() => setConn('cellular')}><Icon name="phone" size={15} /> Mobile data</button>
          {:else}<button class="btn sm" onclick={() => setConn('ethernet')}><Icon name="network" size={15} /> Cable</button>{/if}
        </div>
      </div>
    {/if}

    {#if topFix && topFix.severity !== 'good'}
      <div class="fix">
        <span class="ti" data-s={topFix.severity}><Icon name={topFix.severity === 'fix' ? 'alert' : 'info'} size={16} /></span>
        <div><p class="label">What to do first</p><p class="h3">{topFix.title}</p><p class="small muted">{topFix.body}</p></div>
      </div>
    {/if}

    <button class="details-toggle" aria-expanded={app.showEvidence} onclick={() => { app.showEvidence = !app.showEvidence; save(); }}>
      <span><span class="h3">Details</span> <span class="small muted">charts, every number, all tips</span></span>
      <span class="chev" class:open={app.showEvidence}><Icon name="plus" size={18} /></span>
    </button>

    {#if app.showEvidence}
      <div class="details fade-in">
        <section class="dsec">
          <h3 class="label">By activity</h3>
          <div class="uses">
            {#each grades as g}
              <div class="use">
                <div class="row between"><span class="h3">{g.label}</span><Grade level={g.level} compact /></div>
                <p class="small muted">{g.why}</p>
              </div>
            {/each}
          </div>
        </section>

        <div class="grid2">
          <section class="dsec">
            <div class="row between"><h3 class="h2">Lag under load</h3>{#if bloat}<span class="mono bl">grade {bloat.grade}</span>{/if}</div>
            <p class="small muted">Every latency check we sent, grouped by what the line was doing. If the busy columns sit well above idle, the router queues too much, and that's what makes games lag and calls freeze while someone downloads.</p>
            <LatencyDots idle={run.pingsIdle} down={run.pingsDown} up={run.pingsUp} />
          </section>
          <section class="dsec">
            <h3 class="h2">All tips</h3>
            <ul class="tips">
              {#each tips as t (t.id)}
                <li data-s={t.severity}>
                  <span class="ti" data-s={t.severity}><Icon name={t.severity === 'fix' ? 'alert' : t.severity === 'good' ? 'check' : 'info'} size={16} /></span>
                  <div><p class="h3">{t.title}</p><p class="small muted">{t.body}</p></div>
                </li>
              {/each}
            </ul>
          </section>
        </div>

        <section class="dsec">
          <h3 class="h2">Everything we could see</h3>
          <div class="kvs">
            <dl class="kv">
              <dt>Public IPv4</dt><dd>{app.meta?.ip ?? '—'}</dd>
              <dt>IPv6</dt><dd>{app.meta?.ipv6 ?? 'Not available'}</dd>
              <dt>Provider</dt><dd>{app.meta?.isp ?? '—'} {app.meta?.asn ?? ''}</dd>
              <dt>Location (by IP)</dt><dd>{[app.meta?.city, app.meta?.region, app.meta?.country].filter(Boolean).join(', ') || '—'}</dd>
              <dt>Reverse DNS</dt><dd>{app.meta?.hostname ?? '—'}</dd>
              <dt>Test server</dt><dd>Cloudflare {coloName(rec.colo ?? app.meta?.colo)}</dd>
              <dt>Protocol</dt><dd>{app.meta?.http?.toUpperCase() ?? '—'} · {app.meta?.tls ?? ''}</dd>
              <dt>VPN</dt><dd>{app.meta?.warp ? 'Cloudflare WARP on' : app.meta?.timezoneMismatch ? 'Possibly (IP time zone differs from this device)' : 'Not detected'}</dd>
            </dl>
            <dl class="kv">
              <dt>Connection</dt><dd>{connName[rec.conn]}{ni.supported && ni.kind !== 'unknown' ? ` (browser says ${ni.kind})` : ''}</dd>
              <dt>Latency median / p90</dt><dd>{rec.latency ? `${rec.latency.median.toFixed(1)} / ${rec.latency.p90.toFixed(1)} ms` : '—'}</dd>
              <dt>Loaded latency ↓ / ↑</dt><dd>{rec.loadedDown?.toFixed(0) ?? '—'} / {rec.loadedUp?.toFixed(0) ?? '—'} ms</dd>
              <dt>Counted from</dt><dd>{rec.method ? `${(rec.method.warmDownMs / 1000).toFixed(1)} s (download), ${(rec.method.warmUpMs / 1000).toFixed(1)} s (upload)` : '—'}</dd>
              {#if sp}<dt>Download spread</dt><dd>{fmtMbps(sp.lo)}–{fmtMbps(sp.hi)} Mbps (10th–90th percentile)</dd>{/if}
              <dt>Data used</dt><dd>{fmtBytes(rec.bytesUsed)}</dd>
              <dt>Device</dt><dd>{dev ? `${dev.os} · ${dev.browser} · ${dev.cores ?? '?'} cores${dev.memory ? ` · ${dev.memory} GB` : ''}` : '—'}</dd>
            </dl>
          </div>
        </section>

        <section class="dsec second">
          <div>
            <h3 class="h2">Get a second opinion</h3>
            <p class="small muted">Run M-Lab's independent test against a different server network. If both agree, the number is solid.</p>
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
              <div><dt class="label">M-Lab download</dt><dd class="num">{fmtMbps(mlab.res.down)}</dd></div>
              <div><dt class="label">M-Lab upload</dt><dd class="num">{fmtMbps(mlab.res.up)}</dd></div>
              <div><dt class="label">Server</dt><dd class="small">{mlab.res.server ?? '—'}</dd></div>
            </dl>
          {:else}
            <p class="small err">M-Lab test failed. Their servers may be busy; try later.</p>
          {/if}
        </section>
      </div>
    {/if}

    <div class="row actions">
      {#if canShare}<button class="btn sm" onclick={share}><Icon name="arrow" size={15} /> Share</button>{/if}
      <button class="btn sm" onclick={() => copy('text')}><Icon name={copied === 'text' ? 'check' : 'copy'} size={15} /> {copied === 'text' ? 'Copied' : 'Copy summary'}</button>
      {#if app.showEvidence}<button class="btn sm" onclick={() => copy('json')}><Icon name={copied === 'json' ? 'check' : 'copy'} size={15} /> {copied === 'json' ? 'Copied' : 'Copy raw JSON'}</button>{/if}
      <a class="btn ghost sm" href="#/isp">History <Icon name="arrow" size={15} /></a>
    </div>
    {#if !problem}{@render problems('Still feels off? Start from the problem')}{/if}
  </section>
{:else if mode === 'speed' && !running() && !rec && !problem}
  {@render problems('Something wrong? Start from the problem')}
  <p class="foot small muted">Tests run against Cloudflare's network. No account; results stay on this device. <a href="#/more/how">How we measure</a></p>
{/if}

<style>
  .hero { display: flex; flex-direction: column; gap: var(--s4); }
  .head { display: flex; flex-direction: column; gap: var(--s2); align-items: flex-start; }
  .netline {
    display: inline-flex; align-items: center; gap: 8px; max-width: 100%; min-height: 36px; padding: 0;
    background: none; border: 0; color: var(--fg); font: 400 14px/1.3 var(--sans); text-align: left; cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }
  .netline :global(svg) { color: var(--mut); flex: none; }
  .netline b { font-weight: 600; }
  .nt { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chg { flex: none; font-size: 13px; color: var(--fg-2); text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 3px; }
  @media (hover: hover) and (pointer: fine) { .netline:hover .chg { color: var(--fg); text-decoration-color: var(--fg-2); } }
  .pick { flex-wrap: wrap; }
  .modebar { max-width: 340px; }

  .instrument { display: grid; grid-template-columns: minmax(0, 1fr); overflow: hidden; scroll-margin-top: 12px; }
  .instrument.has-trace { grid-template-columns: minmax(320px, 0.95fr) minmax(0, 1.3fr); }
  .readout-area { padding: 22px 24px; display: flex; flex-direction: column; min-width: 0; }
  .has-trace .readout-area { border-right: 1px solid var(--line); }
  .trace-area { padding: 24px 16px 12px 6px; display: flex; align-items: flex-end; min-width: 0; }
  .phase-line { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 26px; }
  .steps { list-style: none; padding: 0; display: flex; gap: 2px; }
  .steps li { font: 500 12px/1 var(--sans); color: var(--faint); padding: 6px 8px; border-radius: 6px; transition: color 200ms ease, background-color 200ms ease; }
  .steps li.done { color: var(--mut); }
  .steps li.now { color: var(--fg); background: var(--bg-3); }
  .readout { display: flex; align-items: baseline; gap: 12px; margin: 22px 0 8px; min-height: 112px; }
  .big { font-size: clamp(76px, 8vw, 120px); line-height: 0.85; font-weight: 500; letter-spacing: -0.06em; }
  .big.dim { color: var(--faint); }
  .readout.idle { display: none; }
  .intro { font-size: 17px; line-height: 1.45; color: var(--fg-2); max-width: 36ch; margin: 14px 0 10px; text-wrap: pretty; }
  .unit { font-size: 16px; color: var(--mut); }
  .dir { font-family: var(--sans); font-size: 13px; }
  .lastline { margin-bottom: 8px; }
  .controls { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 18px; }
  .go { min-width: 180px; }
  .saver { display: flex; align-items: center; gap: 10px; min-height: 40px; font-size: 14px; cursor: pointer; user-select: none; }
  .saver input { accent-color: var(--fg); width: 18px; height: 18px; margin: 0; }
  .err { color: var(--st-bad); display: flex; gap: 6px; align-items: center; margin-top: 14px; }

  .metrics { display: grid; grid-template-columns: 1fr 1fr; gap: 20px 16px; margin: 4px 0 4px; }
  .mx dt { display: flex; align-items: center; gap: 6px; font: 500 13px/1 var(--sans); color: var(--mut); }
  .mx dt :global(svg) { color: var(--faint); }
  .mx dd { font-size: 32px; font-weight: 500; letter-spacing: -0.04em; line-height: 1; margin: 10px 0 6px; }
  .mx.main dd { font-size: 46px; }
  .mx dd small { font-size: 13px; color: var(--mut); letter-spacing: 0; margin-left: 5px; font-weight: 400; }
  .sub { font-size: 12.5px; color: var(--mut); }

  .results { display: flex; flex-direction: column; gap: var(--s4); margin-top: var(--s5); }
  .answer { display: flex; flex-direction: column; gap: 10px; }
  .vtext { font-size: clamp(19px, 2vw, 23px); line-height: 1.35; letter-spacing: -0.015em; max-width: 44ch; text-wrap: pretty; font-weight: 500; }
  .foryou { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .usepick { display: flex; flex-direction: column; gap: 8px; padding: 12px 0 4px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .pickchip { min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-2); background: none; color: var(--fg-2); font: 500 13.5px/1 var(--sans); cursor: pointer; transition: border-color 150ms ease, color 150ms ease, transform 160ms var(--ease-out); }
  .pickchip:active { transform: scale(0.97); }
  .pickchip.on { border-color: var(--fg); color: var(--fg); }
  @media (hover: hover) and (pointer: fine) { .pickchip:hover { border-color: var(--faint); color: var(--fg); } }
  .method a, .foot a { color: var(--fg-2); text-decoration-color: var(--line-2); text-underline-offset: 3px; }
  .note { display: flex; gap: 8px; align-items: flex-start; color: var(--fg-2); }
  .note :global(svg) { flex: none; margin-top: 2px; color: var(--st-ok); }
  .notice { display: flex; gap: 8px; align-items: flex-start; padding: 10px 14px; border-radius: var(--r2); border: 1px solid color-mix(in oklab, var(--st-ok) 40%, transparent); }
  .notice :global(svg) { flex: none; margin-top: 2px; }
  .connq { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 14px; border-radius: var(--r2); border: 1px solid var(--line-2); }
  .fix { display: flex; gap: 12px; padding-top: var(--s4); border-top: 1px solid var(--line); }
  .fix .h3 { margin: 4px 0 2px; }
  .ti { flex: none; width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; background: var(--bg-3); color: var(--mut); }
  .ti[data-s='fix'] { color: var(--st-poor); background: color-mix(in oklab, var(--st-poor) 12%, transparent); }
  .ti[data-s='good'] { color: var(--st-great); background: color-mix(in oklab, var(--st-great) 12%, transparent); }

  .details-toggle {
    display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 8px 2px;
    background: none; border: 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line);
    cursor: pointer; text-align: left; color: var(--fg);
  }
  .chev { display: grid; transition: transform 220ms var(--ease-out); color: var(--mut); }
  .chev.open { transform: rotate(45deg); }
  .details { display: flex; flex-direction: column; gap: var(--s6); padding: var(--s2) 0 var(--s4); }
  .dsec { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
  .uses { display: grid; grid-template-columns: repeat(5, 1fr); gap: 1px; background: var(--line); border: 1px solid var(--line); border-radius: var(--r2); overflow: hidden; }
  .use { background: var(--bg); padding: 14px; display: flex; flex-direction: column; gap: 8px; }
  .grid2 { display: grid; grid-template-columns: 1.1fr 1fr; gap: var(--s6); }
  .bl { font-size: 12px; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--line-2); color: var(--fg-2); }
  .tips { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 14px; }
  .tips li { display: flex; gap: 12px; }
  .tips p.small { margin-top: 3px; }
  .kvs { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
  .second { flex-direction: row; justify-content: space-between; align-items: center; gap: 20px; flex-wrap: wrap; }
  .second > div:first-child { max-width: 52ch; }
  .consent { display: flex; flex-direction: column; gap: 10px; max-width: 420px; }
  .mlab { display: flex; gap: 24px; }
  .mlab dd { font-size: 22px; margin-top: 4px; }
  .actions { gap: 8px; }

  .problems { margin-top: var(--s6); display: flex; flex-direction: column; gap: var(--s2); }
  .results .problems { margin-top: var(--s4); }
  .rowlink.on { color: var(--fg); font-weight: 600; }
  .guided-wrap { margin-top: var(--s5); scroll-margin-top: 16px; }
  .foot { margin-top: var(--s5); }

  @media (max-width: 1100px) {
    .instrument.has-trace { grid-template-columns: minmax(0, 1fr); }
    .has-trace .readout-area { border-right: 0; border-bottom: 1px solid var(--line); }
    .uses { grid-template-columns: repeat(3, 1fr); }
    .grid2 { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 860px) {
    .modebar { max-width: none; }
    .readout-area { padding: 18px; }
    .readout { margin: 16px 0 6px; min-height: 92px; }
    .trace-area { padding: 18px 8px 8px 0; }
    .controls .go { flex: 1; }
    .controls { gap: 8px 16px; }
    .mx dd { font-size: 28px; }
    .mx.main dd { font-size: 38px; }
    .uses { grid-template-columns: 1fr 1fr; }
    .use:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .kvs { grid-template-columns: minmax(0, 1fr); }
  }
</style>
