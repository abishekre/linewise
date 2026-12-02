<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Grade from '../ui/Grade.svelte';
  import Trace from '../ui/Trace.svelte';
  import LatencyDots from '../ui/LatencyDots.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import ScoreRing from '../ui/ScoreRing.svelte';
  import Explain from '../ui/Explain.svelte';
  import StabilityPanel from '../test/StabilityPanel.svelte';
  import GuidedCheck from '../test/GuidedCheck.svelte';
  import { PROBLEMS, type Problem } from '../../lib/analysis/guided';
  import { stab, startStability, stopStability } from '../../lib/stability.svelte';
  import { run, running, start, stop, currentConn, setConn, refreshMeta, net } from '../../lib/runner.svelte';
  import { connLabel } from '../../lib/analysis/conntype';
  import { guessOs } from '../../lib/engine/meta';
  import { app, save } from '../../lib/store.svelte';
  import { bufferbloat, connectionScore, extremes, levelLabel, speedMeans, fmtBytes, fmtLive, fmtMbps, unitMbps, useCaseGrades, verdict, type Metrics } from '../../lib/analysis/grade';
  import { insights } from '../../lib/analysis/insights';
  import { netInfo, deviceInfo } from '../../lib/engine/meta';
  import { runMlab, type MlabResult } from '../../lib/engine/mlab';
  import type { ConnKind, Profile } from '../../lib/types';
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
      else if (stab.state !== 'running') start();
    };
    addEventListener('lw:toggle', on);
    return () => removeEventListener('lw:toggle', on);
  });
  // --- Who is this for? One question, asked once, re-ranks what each result leads with.
  const USES: { id: Profile | 'all'; label: string; sub: string }[] = [
    { id: 'light', label: 'Browsing & streaming', sub: 'Videos, social, shopping' },
    { id: 'gamer', label: 'Gaming', sub: 'Online matches, Discord' },
    { id: 'wfh', label: 'Work & calls', sub: 'Meetings, VPN, uploads' },
    { id: 'household', label: 'A busy family home', sub: 'Many screens at once' },
    { id: 'creator', label: 'Creating & uploading', sub: 'Streams, big uploads' },
    { id: 'all', label: 'Show me everything', sub: 'All the numbers, open' },
  ];
  const FOCUS: Record<Profile, 'gaming' | 'calls' | 'streaming' | 'uploads' | 'browsing'> = { gamer: 'gaming', wfh: 'calls', creator: 'uploads', household: 'streaming', light: 'browsing' };
  const profileName = $derived(USES.find((u) => u.id === app.profile)?.label ?? 'Everyone');
  let askUse = $state(false);
  function chooseUse(id: Profile | 'all') {
    if (id === 'all') app.showEvidence = true;
    else app.profile = id;
    app.profileSet = true;
    askUse = false;
    save();
  }
  const focusGrade = $derived(app.profileSet && m ? grades.find((g) => g.id === FOCUS[app.profile]) ?? null : null);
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

  const ni = typeof window !== 'undefined' ? netInfo() : { kind: 'unknown' as ConnKind, supported: false };
  // Connection type: detected (Android), remembered (you told us on this network), or inferred
  // from who owns the IP. Nobody is asked up front; if we can't tell, we ask once after the test.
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
  const confWord: Record<string, string> = { detected: 'detected', you: 'you said', likely: 'probably', guess: 'best guess' };
  // Mobile data costs money: start in data-saver mode when we're fairly sure that's what this is.
  let saverAuto = false;
  $effect(() => {
    if (!saverAuto && cg.kind === 'cellular' && cg.confidence !== 'guess' && !running()) {
      saverAuto = true;
      run.dataSaver = true;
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

  const score = $derived(m ? connectionScore(m) : null);
  const ex = $derived(m ? extremes(m) : null);
  const weak = $derived(ex && !(ex.worst.level === 'great' || ex.worst.level === 'good'));
  const topFix = $derived(tips.find((t) => t.severity === 'fix') ?? tips.find((t) => t.severity === 'tip') ?? null);
  const estText = $derived(run.dataSaver ? 'max 25 MB' : app.history[0] ? `about ${Math.max(5, Math.round(app.history[0].bytesUsed / 1e6))} MB last time` : 'more on faster lines');

  // Phones: when the main button scrolls out of view, a slim dock keeps Start/Stop under the thumb.
  let controlsEl = $state<HTMLElement>();
  let controlsVisible = $state(true);
  $effect(() => {
    if (!controlsEl) return;
    const io = new IntersectionObserver(([e]) => (controlsVisible = e.isIntersecting), { rootMargin: '0px 0px -90px 0px' });
    io.observe(controlsEl);
    return () => io.disconnect();
  });

  const STEPS = [
    { id: 'latency', label: 'Ping' },
    { id: 'download', label: 'Download' },
    { id: 'upload', label: 'Upload' },
  ];
  const stepIdx = $derived(run.phase === 'done' ? 3 : STEPS.findIndex((s) => s.id === run.phase));
  const phaseText = $derived(
    run.phase === 'latency' ? 'Measuring idle latency' : run.phase === 'download' ? 'Downloading' : run.phase === 'upload' ? 'Uploading' : run.phase === 'done' ? 'Download speed' : run.phase === 'error' ? 'Test failed' : 'Ready',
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
  function summaryText() {
    if (!rec || !m) return '';
    const lines = [
      `Linewise · ${new Date(rec.at).toLocaleString()}${score ? ` · score ${score.score}/100` : ''}`,
      `Download ${fmtMbps(rec.down)} Mbps · Upload ${fmtMbps(rec.up)} Mbps`,
      `Ping ${Math.round(rec.idle)} ms · Jitter ${rec.jitter.toFixed(1)} ms${bloat ? ` · Under load +${Math.round(bloat.added)} ms (${bloat.grade})` : ''}`,
      `${app.meta?.isp ?? ''} ${app.meta?.asn ?? ''} · ${connName[rec.conn]} · server ${app.meta?.colo ?? 'Cloudflare'}`,
      verdict(m),
    ];
    return lines.join('\n');
  }
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;
  async function share() {
    try {
      await navigator.share({ title: 'My internet connection', text: summaryText() });
    } catch {}
  }
  function copySummary() {
    if (!rec || !m) return;
    navigator.clipboard.writeText(summaryText()).then(() => {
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
      {#if app.ready && app.profileSet && !askUse}
        <button class="tuned small" onclick={() => (askUse = true)}>Tuned for <b>{profileName}</b> · change</button>
      {/if}
    </div>
    <div class="connsel">
      {#if pickConn}
        <div class="row pick fade-in">
          <Segmented label="Connection type" bind:value={pickVal} options={[{ value: 'wifi', label: 'Wi-Fi' }, { value: 'cellular', label: 'Mobile data' }, { value: 'ethernet', label: 'Cable' }]} />
          <button class="btn ghost sm" onclick={() => (pickConn = false)}>Done</button>
        </div>
      {:else}
        <button class="connchip" onclick={openPick} title={cg.why} aria-label="Connection: {connLabel[cg.kind]}, {confWord[cg.confidence]}. Change">
          <Icon name={cg.kind === 'cellular' ? 'phone' : cg.kind === 'ethernet' ? 'network' : 'wifi'} size={16} />
          <span><b>{connLabel[cg.kind]}</b> <span class="muted">· {confWord[cg.confidence]}</span></span>
          <span class="chg">Change</span>
        </button>
      {/if}
      <span class="small muted netline" aria-live="polite">{net.loading ? 'Checking which network you are on…' : app.meta?.isp ? `Network: ${app.meta.isp}` : ''}</span>
    </div>
  </div>

  {#if app.ready && (!app.profileSet || askUse)}
    <div class="ask panel pad fade-in">
      <div class="row between">
        <div>
          <p class="eyebrow">One question{askUse ? '' : ', once'}</p>
          <h2 class="h3" style="margin-top:4px">What do you mostly use the internet for?</h2>
        </div>
        <button class="btn ghost sm" onclick={() => { app.profileSet = true; askUse = false; save(); }}>{askUse ? 'Cancel' : 'Skip'}</button>
      </div>
      <div class="uses-pick">
        {#each USES as u (u.id)}
          <button class="upick" class:on={app.profileSet && (u.id === app.profile)} onclick={() => chooseUse(u.id)}>
            <span class="h3">{u.label}</span><span class="small muted">{u.sub}</span>
          </button>
        {/each}
      </div>
      <p class="small muted">Results will lead with what matters for that. Everything else stays one tap away.</p>
    </div>
  {/if}

  <div class="modebar">
    <Segmented label="Test type" bind:value={mode} options={[{ value: 'speed', label: 'Speed test' }, { value: 'stability', label: 'Stability over time' }]} />
  </div>

  {#if mode === 'stability'}
    <StabilityPanel />
  {:else}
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
      <div class="controls row" bind:this={controlsEl}>
        {#if running()}
          <button class="btn lg" onclick={stop}><Icon name="x" size={18} /> Stop</button>
        {:else}
          <button class="btn lg primary go" onclick={() => start()}>
            {rec ? 'Test again' : 'Start test'} <Icon name="arrow" size={18} />
          </button>
        {/if}
        <label class="saver">
          <input type="checkbox" bind:checked={run.dataSaver} disabled={running()} />
          <span>Data saver <span class="muted">· {estText}</span></span>
        </label>
        {#if rec}<span class="small muted num">Used {fmtBytes(rec.bytesUsed)}</span>{/if}
      </div>
      {#if run.error}<p class="err small" role="alert"><Icon name="alert" size={16} /> {run.error}</p>{/if}
    </div>
    <div class="trace-area">
      <Trace down={run.down.length ? run.down : (rec?.downSamples ?? [])} up={run.up.length ? run.up : (rec?.upSamples ?? [])} downMs={run.durDown} upMs={run.durUp || 10000} live={running()} height={200} />
    </div>
  </div>
  {/if}
</section>

{#snippet problems(title: string)}
  <section class="problems">
    <h2 class="h3">{title}</h2>
    <div class="pgrid">
      {#each orderedProblems as p (p.id)}
        <button class="prob" class:on={problem === p.id} onclick={() => pick(p.id)}>
          <span>{p.label}</span><Icon name="arrow" size={16} />
        </button>
      {/each}
    </div>
  </section>
{/snippet}

{#if mode === 'speed' && problem}
  <div class="guided-wrap" bind:this={guidedEl}>
    {#key problem}<GuidedCheck {problem} onclose={() => (problem = null)} />{/key}
  </div>
{/if}

{#if mode === 'speed' && !controlsVisible}
  <div class="dock" class:live={running()}>
    {#if running()}
      <span class="dnum num">{shownText}<small>{unitMbps(shown)}</small></span>
      <span class="small muted">{phaseText}</span>
      <button class="btn" onclick={stop}><Icon name="x" size={16} /> Stop</button>
    {:else}
      <button class="btn primary lg grow" onclick={() => { start(); scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); }}>{rec ? 'Test again' : 'Start test'} <Icon name="arrow" size={18} /></button>
    {/if}
  </div>
{/if}

{#if mode === 'speed' && rec && m && run.phase === 'done' && score && ex}
  <section class="results stagger">
    {#if run.wasHidden}
      <p class="notice small" role="status"><Icon name="info" size={15} /> You switched away during the test. Browsers slow down hidden tabs, so these numbers may read low. Test again with this screen open.</p>
    {/if}
    {#if run.connConf === 'guess'}
      <div class="connq fade-in" role="group" aria-label="Connection type">
        <span class="small">{isPhone ? 'Were you on Wi-Fi or mobile data?' : 'Was this computer on Wi-Fi or a cable?'} <span class="muted">It changes the advice. We'll remember it for this network.</span></span>
        <div class="row">
          <button class="btn sm" onclick={() => setConn('wifi')}><Icon name="wifi" size={15} /> Wi-Fi</button>
          {#if isPhone}<button class="btn sm" onclick={() => setConn('cellular')}><Icon name="phone" size={15} /> Mobile data</button>
          {:else}<button class="btn sm" onclick={() => setConn('ethernet')}><Icon name="network" size={15} /> Cable</button>{/if}
        </div>
      </div>
    {/if}
    <div class="answer panel pad">
      <ScoreRing score={score.score} level={score.level} label="Connection score" />
      <div class="answer-body">
        <p class="eyebrow">{levelLabel[score.level]} connection · {connName[rec.conn]} <Explain k="score" label="the score" /></p>
        <p class="vtext">{verdict(m)}</p>
        <p class="small muted">In practice: {speedMeans(rec.down)}.</p>
      </div>
      <ul class="facts">
        {#if focusGrade}<li class="foryou"><span class="eyebrow">For {focusGrade.label.toLowerCase()}</span><span class="fv"><Grade level={focusGrade.level} /></span><span class="small muted">{focusGrade.why}</span></li>{/if}
        {#if focusGrade?.id !== ex.best.id}<li><span class="eyebrow">Best for</span><span class="fv"><span class="h3">{ex.best.label}</span><Grade level={ex.best.level} compact /></span></li>{/if}
        {#if focusGrade?.id !== ex.worst.id}<li><span class="eyebrow">Weakest</span><span class="fv">{#if weak}<span class="h3">{ex.worst.label}</span><Grade level={ex.worst.level} compact />{:else}<span class="h3">No weak spots</span>{/if}</span></li>{/if}
        {#if topFix && topFix.severity !== 'good'}<li class="do"><span class="eyebrow">Do this first</span><span class="h3">{topFix.title}</span></li>{/if}
      </ul>
    </div>

    <button class="evtoggle" aria-expanded={app.showEvidence} onclick={() => { app.showEvidence = !app.showEvidence; save(); }}>
      <span><span class="h3">{app.showEvidence ? 'Hide the evidence' : 'Show the evidence'}</span> <span class="small muted">speeds, lag under load, what to do, every detail</span></span>
      <span class="chev" class:open={app.showEvidence}><Icon name="plus" size={18} /></span>
    </button>

    {#if app.showEvidence}
    <div class="evidence stagger">
    <div class="verdict panel pad">
      <p class="eyebrow">By activity</p>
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
      <div><dt class="eyebrow"><Icon name="down" size={14} /> Download <Explain k="download" /></dt><dd class="num">{fmtMbps(rec.down)}<small>{unitMbps(rec.down)}</small></dd><p class="small muted num">peak {fmtMbps(rec.peakDown)}</p></div>
      <div><dt class="eyebrow"><Icon name="up" size={14} /> Upload <Explain k="upload" /></dt><dd class="num">{fmtMbps(rec.up)}<small>{unitMbps(rec.up)}</small></dd><p class="small muted num">peak {fmtMbps(rec.peakUp)}</p></div>
      <div><dt class="eyebrow">Ping <Explain k="ping" /></dt><dd class="num">{Math.round(rec.idle)}<small>ms</small></dd><p class="small muted num">best {Math.round(rec.latency?.min ?? rec.idle)} ms</p></div>
      <div><dt class="eyebrow">Jitter <Explain k="jitter" /></dt><dd class="num">{rec.jitter.toFixed(1)}<small>ms</small></dd><p class="small muted">{rec.jitter < 5 ? 'Rock steady' : rec.jitter < 15 ? 'Steady' : 'Wobbly'}</p></div>
      <div><dt class="eyebrow">Under load <Explain k="load" label="lag under load" /></dt><dd class="num">{bloat ? `+${Math.round(bloat.added)}` : '—'}<small>ms</small></dd><p class="small muted">Bufferbloat {bloat ? `grade ${bloat.grade}` : 'n/a'}</p></div>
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

    </div>
    {/if}

    <div class="row">
      {#if canShare}<button class="btn" onclick={share}><Icon name="arrow" size={16} /> Share</button>{/if}
      <button class="btn" onclick={copySummary}><Icon name={copied ? 'check' : 'copy'} size={16} /> {copied ? 'Copied' : 'Copy summary'}</button>
      <a class="btn ghost" href="#/isp">See history & ISP report <Icon name="arrow" size={16} /></a>
    </div>
    {#if !problem}{@render problems('Still feels off? Start from the problem')}{/if}
  </section>
{:else if mode === 'speed' && !running() && !rec && !problem}
  {@render problems('Something wrong? Start from the problem')}
  <section class="explain stagger">
    <div><span class="k num">01</span><p class="h3">Not just speed</p><p class="small muted">We measure lag while the line is busy, the thing that actually ruins games and calls on "fast" plans.</p></div>
    <div><span class="k num">02</span><p class="h3">Advice, not numbers</p><p class="small muted">Every result comes with what it means for gaming, calls, 4K and uploads, plus what to fix.</p></div>
    <div><span class="k num">03</span><p class="h3">Private by default</p><p class="small muted">No account. History stays on this device. Tests run against Cloudflare's network.</p></div>
  </section>
{/if}

<div class="dock-space" aria-hidden="true"></div>

<style>
  .hero { display: flex; flex-direction: column; gap: 22px; }
  .head { align-items: flex-end; gap: 20px; }
  .connsel { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; min-width: 300px; }
  .connchip { display: inline-flex; align-items: center; gap: 10px; height: 40px; padding: 0 12px 0 14px; border-radius: 999px; border: 1px solid var(--line-2); background: var(--bg-2); color: var(--fg); font: 400 14px/1 var(--sans); cursor: pointer; transition: border-color 150ms ease, transform 160ms var(--ease-out); }
  .connchip :global(svg) { color: var(--fg-2); }
  .connchip b { font-weight: 600; }
  .connchip .chg { font-size: 12px; color: var(--mut); padding-left: 10px; border-left: 1px solid var(--line-2); }
  .connchip:active { transform: scale(0.98); }
  @media (hover: hover) and (pointer: fine) { .connchip:hover { border-color: var(--faint); } }
  .pick { flex-wrap: nowrap; }
  .connq { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-radius: var(--r2); border: 1px solid var(--line-2); }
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

  .modebar { max-width: 380px; }
  .tuned { min-height: 32px; margin-top: 2px; background: none; border: 0; padding: 0; color: var(--mut); cursor: pointer; text-decoration: underline; text-decoration-color: var(--line-2); text-underline-offset: 3px; }
  .tuned b { color: var(--fg-2); font-weight: 600; }
  .ask { display: flex; flex-direction: column; gap: 14px; border-color: var(--line-2); }
  .uses-pick { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
  .upick { display: flex; flex-direction: column; gap: 3px; align-items: flex-start; text-align: left; padding: 12px 14px; border-radius: var(--r2); border: 1px solid var(--line); background: var(--bg); cursor: pointer; transition: border-color 150ms ease, transform 160ms var(--ease-out); }
  .upick:active { transform: scale(0.98); }
  .upick.on { border-color: var(--fg-2); }
  @media (hover: hover) and (pointer: fine) { .upick:hover { border-color: var(--line-2); } }
  .foryou { padding-bottom: 12px; border-bottom: 1px solid var(--line); }
  .results { display: flex; flex-direction: column; gap: 16px; margin-top: 18px; }
  .evidence { display: flex; flex-direction: column; gap: 16px; }
  .evidence .panel { background: transparent; }
  .answer { border-color: var(--line-2); }
  .netline { min-height: 18px; }
  .answer { display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(200px, 280px); gap: 26px; align-items: center; }
  .answer .vtext { margin: 8px 0 8px; }
  .facts { list-style: none; padding: 0 0 0 22px; border-left: 1px solid var(--line); display: flex; flex-direction: column; gap: 14px; }
  .facts li { display: flex; flex-direction: column; gap: 5px; }
  .fv { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .facts .do .h3 { text-wrap: pretty; }
  .evtoggle { display: flex; justify-content: space-between; align-items: center; gap: 12px; width: 100%; padding: 14px 18px; border-radius: var(--r3); border: 1px dashed var(--line-2); background: none; cursor: pointer; text-align: left; transition: background-color 150ms ease, transform 160ms var(--ease-out); }
  .evtoggle:active { transform: scale(0.995); }
  @media (hover: hover) and (pointer: fine) { .evtoggle:hover { background: var(--bg-2); } }
  .notice { display: flex; gap: 8px; align-items: flex-start; padding: 10px 14px; border-radius: var(--r2); border: 1px solid color-mix(in oklab, var(--st-ok) 40%, transparent); background: color-mix(in oklab, var(--st-ok) 8%, transparent); }
  .notice :global(svg) { flex: none; margin-top: 2px; }
  .problems { margin-top: 30px; display: flex; flex-direction: column; gap: 12px; }
  .results .problems { margin-top: 14px; }
  .pgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
  .prob { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 52px; padding: 0 16px; border-radius: var(--r2); border: 1px solid var(--line); background: var(--bg-2); color: var(--fg); font: 500 14px/1.25 var(--sans); text-align: left; cursor: pointer; transition: border-color 150ms ease, transform 160ms var(--ease-out); }
  .prob :global(svg) { color: var(--mut); flex: none; transition: transform 200ms var(--ease-out); }
  .prob:active { transform: scale(0.98); }
  .prob.on { border-color: var(--fg-2); }
  @media (hover: hover) and (pointer: fine) { .prob:hover { border-color: var(--line-2); } .prob:hover :global(svg) { transform: translateX(2px); color: var(--fg); } }
  .guided-wrap { margin-top: 18px; scroll-margin-top: 72px; }
  .dock, .dock-space { display: none; }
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
    .connsel { min-width: 0; align-items: flex-start; }
    .pick { flex-wrap: wrap; }
    .h1 { font-size: 23px; }
    .readout-area { padding: 18px; }
    .readout { margin: 18px 0; min-height: 96px; }
    .trace-area { padding: 18px 10px 10px 0; }
    .uses { grid-template-columns: 1fr 1fr; }
    .use:last-child:nth-child(odd) { grid-column: 1 / -1; }
    .stats { grid-template-columns: 1fr 1fr; }
    .stats > div { border-bottom: 1px solid var(--line); }
    .stats > div:nth-child(2n) { border-right: 0; }
    .stats > div:last-child { grid-column: span 2; border-bottom: 0; }
    .stats dd { font-size: 28px; }
    .details { grid-template-columns: minmax(0, 1fr); }
    .explain { grid-template-columns: minmax(0, 1fr); gap: 18px; }
    .controls .go { flex: 1; }
    .modebar { max-width: none; }
    .answer { grid-template-columns: minmax(0, 1fr); gap: 16px; justify-items: start; }
    .facts { padding: 14px 0 0; border-left: 0; border-top: 1px solid var(--line); width: 100%; }
    .pgrid { grid-template-columns: minmax(0, 1fr); }
    .uses-pick { grid-template-columns: 1fr 1fr; gap: 6px; }
    .upick { padding: 10px 12px; }
    .upick .small { display: none; }
    .ask { gap: 10px; order: 10; } /* phones: the Start button stays first; the question sits under it */
    .ask > .row { flex-wrap: nowrap; align-items: flex-start; }
    .ask > .small { display: none; }
    .dock {
      display: flex; align-items: center; gap: 12px;
      position: fixed; left: 12px; right: 12px; bottom: calc(74px + env(safe-area-inset-bottom)); z-index: 9;
      padding: 8px; border-radius: 16px;
      background: color-mix(in oklab, var(--bg-2) 92%, transparent); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      box-shadow: inset 0 0 0 1px var(--line-2), 0 10px 30px rgb(0 0 0 / 0.3);
      animation: dockin 240ms var(--ease-out) both;
    }
    .dock-space { display: block; height: 76px; }
    .dock .grow { flex: 1; }
    .dock.live { padding-left: 16px; }
    .dock .btn { margin-left: auto; }
    .dnum { font-size: 24px; font-weight: 500; letter-spacing: -0.04em; }
    .dnum small { font-size: 11px; color: var(--mut); margin-left: 4px; letter-spacing: 0; }
    @keyframes dockin { from { opacity: 0; transform: translateY(10px); } }
  }
  @media (max-width: 860px) and (prefers-reduced-motion: reduce) { .dock { animation: none; } }
</style>
