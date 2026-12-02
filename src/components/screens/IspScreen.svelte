<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import { complaintText, ispReport, ispTests } from '../../lib/analysis/isp';
  import { fmtMbps } from '../../lib/analysis/grade';
  import { app, removeRecord, save } from '../../lib/store.svelte';
  import type { TestRecord } from '../../lib/types';

  const rep = $derived(ispReport(app.history, app.plan));
  // Judge only tests on this provider's line: mobile-data tests and other networks would skew it.
  const tests = $derived(ispTests(app.history, app.plan));
  const left = $derived(app.history.filter((h) => h.source !== 'quick').length - tests.length);
  const chron = $derived([...tests].reverse().slice(-60));
  const connName: Record<TestRecord['conn'], string> = { wifi: 'Wi-Fi', cellular: 'Mobile', ethernet: 'Cable', unknown: '—' };

  // --- history chart (single series + advertised reference line)
  // Chart is drawn at its real pixel width so axis text stays readable on phones.
  let W = $state(640);
  const H = 200, P = { l: 40, r: 12, t: 14, b: 26 };
  const maxV = $derived(niceMax(Math.max(10, app.plan.down ?? 0, ...chron.map((t) => t.down))));
  function niceMax(v: number) { const s = [20, 40, 60, 80, 100, 160, 200, 300, 400, 600, 800, 1000, 2000, 4000]; return s.find((x) => x >= v * 1.1) ?? v; }
  const xs = (i: number) => P.l + (chron.length <= 1 ? (W - P.l - P.r) / 2 : (i / (chron.length - 1)) * (W - P.l - P.r));
  const ys = (v: number) => P.t + (1 - v / maxV) * (H - P.t - P.b);
  let hover = $state<number | null>(null);

  // --- time of day (median download per 3-hour block)
  const blocks = $derived(
    Array.from({ length: 8 }, (_, b) => {
      const v = tests.filter((t) => Math.floor(new Date(t.at).getHours() / 3) === b).map((t) => t.down).sort((x, y) => x - y);
      return { b, n: v.length, med: v.length ? v[Math.floor(v.length / 2)] : null };
    }),
  );
  const bmax = $derived(Math.max(1, ...blocks.map((b) => b.med ?? 0)));
  const bl = (b: number) => `${String(b * 3).padStart(2, '0')}–${String(b * 3 + 3).padStart(2, '0')}`;

  const verdictTone: Record<string, string> = { 'need-data': 'ok', keep: 'great', 'fix-wifi': 'ok', complain: 'poor', switch: 'bad', congested: 'poor' };
  // Ready-to-send complaint: measurements, method and a clear request.
  const complaint = $derived(complaintText(rep, tests, app.plan, app.meta));
  let copiedC = $state(false);
  let previewC = $state(false);
  function copyComplaint() {
    navigator.clipboard.writeText(complaint).then(() => {
      copiedC = true;
      setTimeout(() => (copiedC = false), 1600);
    });
  }
  const pct = (v: number | null) => (v == null ? '—' : `${Math.round(v * 100)}%`);
  // Every saved test, newest first: the list leads the screen.
  const all = $derived(app.history.filter((h) => h.source !== 'quick'));
  let showAll = $state(false);
  const listed = $derived(showAll ? all : all.slice(0, 8));
  const shortIsp = (n?: string) => (n ? n.replace(/\b(broad ?band|internet|infocomm|communications?|telecom(munications)?|networks?|services?|limited|ltd|pvt|private)\b/gi, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 2).join(' ') : '');
</script>

<header class="stack gap-1">
  <h1 class="h1">History</h1>
  <p class="lede">Every test you run is kept on this device. Add what you pay for to see whether your provider delivers it.</p>
</header>

{#if all.length}
  <section class="tests">
    <h2 class="label">Your tests</h2>
    <table class="log">
      <thead><tr><th>When</th><th class="r">Down</th><th class="r">Up</th><th class="r">Latency</th><th class="r hide">Under load</th><th><span class="sr">Delete</span></th></tr></thead>
      <tbody>
        {#each listed as t (t.id)}
          <tr>
            <td>
              <span class="when">{new Date(t.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
              <span class="small muted sub">{connName[t.conn]}{t.isp ? ` · ${shortIsp(t.isp)}` : ''}{t.label ? ` · ${t.label}` : ''}</span>
            </td>
            <td class="r num">{fmtMbps(t.down)}</td>
            <td class="r num">{fmtMbps(t.up)}</td>
            <td class="r num">{Math.round(t.idle)}<span class="u"> ms</span></td>
            <td class="r num hide">{t.loadedDown != null ? `+${Math.max(0, Math.round(t.loadedDown - t.idle))}` : '—'}<span class="u"> ms</span></td>
            <td class="r"><button class="del" onclick={() => removeRecord(t.id)} aria-label="Delete test from {new Date(t.at).toLocaleString()}"><Icon name="trash" size={15} /></button></td>
          </tr>
        {/each}
      </tbody>
    </table>
    {#if all.length > 8}<button class="linkbtn small" onclick={() => (showAll = !showAll)}>{showAll ? 'Show fewer' : `Show all ${all.length} tests`}</button>{/if}
    <p class="small muted">Speeds in Mbps.</p>
  </section>

  <section class="report">
    <h2 class="h2">Is your provider delivering?</h2>
    {#if left > 0}<p class="small muted">Judged on {tests.length} {tests.length === 1 ? 'test' : 'tests'} on {app.plan.isp || 'this line'}; {left} on mobile data or another network {left === 1 ? 'is' : 'are'} left out.</p>{/if}
<div class="layout">
  <section class="panel pad stack gap-3 verdict" data-tone={verdictTone[rep.verdict]}>
    <div class="row between">
      <p class="label">Based on {rep.n} test{rep.n === 1 ? '' : 's'} on this line</p>
      <span class="chip">Confidence: {rep.confidence}</span>
    </div>
    <p class="vtext">{rep.headline}</p>
    <ul class="reasons">{#each rep.reasons as r}<li class="small">{r}</li>{/each}</ul>
    <dl class="tiles">
      <div><dt class="label">Of plan speed</dt><dd class="num">{pct(rep.medianPct)}</dd></div>
      <div><dt class="label">Tests ≥ 80%</dt><dd class="num">{pct(rep.hitRate)}</dd></div>
      <div><dt class="label">Evening slowdown</dt><dd class="num">{rep.eveningDrop == null ? '—' : `${Math.max(0, Math.round(rep.eveningDrop * 100))}%`}</dd></div>
      <div><dt class="label">₹ per Mbps</dt><dd class="num">{rep.costPerMbps == null ? '—' : rep.costPerMbps.toFixed(1)}</dd></div>
    </dl>
    {#if rep.n > 0 && app.plan.down}
      <div class="row complain">
        <button class="btn" class:primary={['complain', 'switch', 'congested'].includes(rep.verdict)} onclick={copyComplaint}>
          <Icon name={copiedC ? 'check' : 'copy'} size={16} /> {copiedC ? 'Copied' : 'Copy a complaint for your ISP'}
        </button>
        <button class="btn ghost sm" onclick={() => (previewC = !previewC)} aria-expanded={previewC}>{previewC ? 'Hide text' : 'Read it first'}</button>
      </div>
      {#if previewC}<pre class="cpreview fade-in">{complaint}</pre>{/if}
    {/if}
  </section>

  <section class="stack gap-2 planform">
    <h3 class="h3">What you pay for</h3>
    <div class="plan">
      <label class="field wide"><span>Provider</span><input class="input" bind:value={app.plan.isp} onchange={save} placeholder={app.meta?.isp ?? 'e.g. JioFiber'} /></label>
      <label class="field"><span>Download (Mbps)</span><input class="input num" type="number" inputmode="numeric" bind:value={app.plan.down} onchange={save} placeholder="100" /></label>
      <label class="field"><span>Upload (Mbps)</span><input class="input num" type="number" inputmode="numeric" bind:value={app.plan.up} onchange={save} placeholder="100" /></label>
      <label class="field"><span>Price / month (₹)</span><input class="input num" type="number" inputmode="numeric" bind:value={app.plan.priceMonthly} onchange={save} placeholder="799" /></label>
    </div>
    <div class="howto">
      <p class="h3">For a fair verdict</p>
      <ol class="small muted">
        <li>Test at least once with a <b>cable</b> or right next to the router. That isolates the ISP from your Wi-Fi.</li>
        <li>Test in the <b>evening (7–11 pm)</b> and at a quiet time. Congestion shows up as the difference.</li>
        <li>If it stays low, send your provider the complaint text above. It lists every measurement.</li>
      </ol>
    </div>
  </section>
</div>

  {#if chron.length}
  <div class="charts">
    <section class="dsec">
      <div class="row between"><h3 class="h3">Download over time</h3>{#if app.plan.down}<span class="small muted"><i class="refkey"></i> Plan speed</span>{/if}</div>
      <div class="histwrap" bind:clientWidth={W}>
      <svg viewBox="0 0 {W} {H}" width={W} height={H} class="hist" role="img" aria-label="Download speed history, {chron.length} tests">
        {#each [0, 0.25, 0.5, 0.75, 1] as f}
          <line x1={P.l} x2={W - P.r} y1={ys(maxV * f)} y2={ys(maxV * f)} class="grid" />
          <text x={P.l - 8} y={ys(maxV * f) + 4} text-anchor="end" class="axis">{Math.round(maxV * f)}</text>
        {/each}
        {#if app.plan.down}
          <line x1={P.l} x2={W - P.r} y1={ys(app.plan.down)} y2={ys(app.plan.down)} class="ref" />
        {/if}
        {#if chron.length > 1}
          <polyline points={chron.map((t, i) => `${xs(i)},${ys(t.down)}`).join(' ')} class="line" />
        {/if}
        {#each chron as t, i}
          <circle cx={xs(i)} cy={ys(t.down)} r={hover === i ? 6 : 4.5} class="pt" data-c={t.conn} />
          <rect x={xs(i) - 10} y={P.t} width="20" height={H - P.t - P.b} fill="transparent" role="presentation" onpointerenter={() => (hover = i)} onpointerleave={() => (hover = null)} />
        {/each}
        <text x={P.l} y={H - 6} class="axis">{new Date(chron[0].at).toLocaleDateString()}</text>
        <text x={W - P.r} y={H - 6} text-anchor="end" class="axis">{new Date(chron.at(-1)!.at).toLocaleDateString()}</text>
        {#if hover != null}
          {@const t = chron[hover]}
          <g transform="translate({Math.min(W - 170, Math.max(P.l, xs(hover) - 80))},{Math.max(2, ys(t.down) - 54)})" class="tip">
            <rect width="164" height="42" rx="7" />
            <text x="10" y="17">{fmtMbps(t.down)} Mbps · {Math.round(t.idle)} ms</text>
            <text x="10" y="32" class="sub">{new Date(t.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })} · {connName[t.conn]}</text>
          </g>
        {/if}
      </svg>
      </div>
      <p class="small muted">Hollow dots: Wi-Fi or mobile tests (affected by signal). Solid: cable.</p>
    </section>

    <section class="dsec">
      <h3 class="h3">By time of day</h3>
      <p class="small muted" style="margin:4px 0 14px">Median download per 3-hour block. <span class="evekey"></span> Evening peak (6 pm–midnight).</p>
      <ul class="tod">
        {#each blocks as b}
          <li title="{b.n} tests">
            <span class="col"><i style="transform:scaleY({b.med ? b.med / bmax : 0})" class:eve={b.b === 6 || b.b === 7}></i></span>
            <span class="num v">{b.med ? fmtMbps(b.med) : '·'}</span>
            <span class="axis2 num">{bl(b.b)}</span>
          </li>
        {/each}
      </ul>
    </section>
  </div>

  {/if}
  </section>
{:else}
  <section class="empty">
    <p class="h3">No tests yet</p>
    <p class="small muted">Run a test and it appears here, with the time, network and every number.</p>
    <a class="btn primary" href="#/test">Run a test <Icon name="arrow" size={16} /></a>
  </section>
{/if}

<style>
  header { margin-bottom: var(--s5); }
  .tests { display: flex; flex-direction: column; gap: var(--s2); align-items: flex-start; }
  .tests .log { margin-top: 0; }
  .when { display: block; }
  .sub { display: block; margin-top: 2px; }
  .u { color: var(--mut); font-size: 11px; }
  .report { display: flex; flex-direction: column; gap: var(--s4); margin-top: var(--s6); padding-top: var(--s6); border-top: 1px solid var(--line); }
  .layout { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--s5); align-items: start; }
  .planform { padding-top: 2px; }
  .wide { grid-column: 1 / -1; }
  :global(.log .del) { min-width: 36px; min-height: 36px; }
  .complain { padding-top: 4px; }
  .cpreview { white-space: pre-wrap; font: 12.5px/1.55 var(--mono); color: var(--fg-2); background: var(--bg); border: 1px solid var(--line); border-radius: var(--r2); padding: 14px; max-height: 320px; overflow: auto; }
  .histwrap { width: 100%; min-width: 0; }
  .histwrap svg { display: block; max-width: 100%; }
  .verdict { border-color: var(--line-2); }
  .verdict[data-tone='great'] { --tone: var(--st-great); }
  .verdict[data-tone='ok'] { --tone: var(--st-ok); }
  .verdict[data-tone='poor'] { --tone: var(--st-poor); }
  .verdict[data-tone='bad'] { --tone: var(--st-bad); }
  .vtext { font-size: clamp(19px, 2vw, 23px); line-height: 1.35; letter-spacing: -0.015em; text-wrap: pretty; max-width: 46ch; }
  .reasons { padding-left: 18px; display: flex; flex-direction: column; gap: 4px; color: var(--fg-2); }
  .tiles { display: grid; grid-template-columns: repeat(4, 1fr); border-top: 1px solid var(--line); }
  .tiles div { padding: 14px 12px 0 0; }
  .tiles dd { font-size: 26px; margin-top: 8px; letter-spacing: -0.03em; }
  .plan { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .howto { border-top: 1px solid var(--line); padding-top: 14px; margin-top: 4px; }
  .howto ol { padding-left: 18px; display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
  .charts { display: grid; grid-template-columns: 1.6fr 1fr; gap: var(--s6); }
  .dsec { min-width: 0; }
  .hist { width: 100%; height: auto; display: block; margin: 10px 0 6px; overflow: visible; }
  .grid { stroke: var(--line); }
  .axis { fill: var(--mut); font: 10.5px var(--mono); }
  .ref { stroke: var(--fg-2); stroke-dasharray: 4 4; stroke-width: 1.5; }
  .refkey { display: inline-block; width: 16px; border-top: 1.5px dashed var(--fg-2); vertical-align: middle; margin-right: 4px; }
  .line { fill: none; stroke: var(--down); stroke-width: 2; stroke-linejoin: round; opacity: 0.6; }
  .pt { fill: var(--bg-2); stroke: var(--down); stroke-width: 2; transition: r 150ms var(--ease-out); }
  .pt[data-c='ethernet'] { fill: var(--down); stroke: var(--bg-2); }
  .tip rect { fill: var(--bg-3); stroke: var(--line-2); }
  .tip text { fill: var(--fg); font: 11.5px var(--mono); }
  .tip .sub { fill: var(--mut); font-size: 10.5px; }
  .tod { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(8, 1fr); gap: 6px; align-items: end; }
  .tod li { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .col { width: 100%; height: 110px; display: flex; align-items: flex-end; background: var(--bg-3); border-radius: 4px; overflow: hidden; }
  .col i { display: block; width: 100%; height: 100%; background: var(--down); transform-origin: bottom; border-radius: 4px 4px 0 0; transition: transform 400ms var(--ease-out); }
  .col i.eve { background: var(--up); }
  .evekey { display: inline-block; width: 9px; height: 9px; border-radius: 2px; background: var(--up); vertical-align: -1px; margin-left: 4px; }
  .v { font-size: 11px; }
  .axis2 { font-size: 9.5px; color: var(--mut); }
  .log { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13.5px; }
  .log th { font: 500 12px/1 var(--sans); color: var(--mut); text-align: left; padding: 8px 6px 8px 0; border-bottom: 1px solid var(--line); }
  .log td { padding: 10px 6px 10px 0; border-bottom: 1px solid var(--line); vertical-align: middle; }
  .r { text-align: right !important; }
  .del { background: none; border: 0; color: var(--faint); cursor: pointer; padding: 4px; border-radius: 6px; display: inline-grid; place-items: center; }
  .del:hover { color: var(--st-bad); }
  .empty { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; padding: var(--s5) 0; }
  @media (max-width: 1100px) { .layout, .charts { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 600px) { .tiles { grid-template-columns: 1fr 1fr; } .plan { grid-template-columns: 1fr 1fr; } .hide { display: none; } .log { font-size: 13px; } .u { display: none; } }
</style>
