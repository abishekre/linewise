<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Toggle from '../ui/Toggle.svelte';
  import { app, exportData, importData, resetAll, save } from '../../lib/store.svelte';
  import { setTheme } from '../../lib/theme';
  import { run, running } from '../../lib/runner.svelte';

  let theme = $state(app.theme);
  $effect(() => {
    if (theme !== app.theme) setTheme(theme);
  });

  function file(name: string, text: string, type: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  const day = () => new Date().toISOString().slice(0, 10);
  function exportJson() {
    file(`linewise-${day()}.json`, exportData(), 'application/json');
  }
  function exportCsv() {
    const head = ['date', 'connection', 'isp', 'asn', 'download_mbps', 'upload_mbps', 'ping_ms', 'jitter_ms', 'loaded_down_ms', 'loaded_up_ms', 'data_mb', 'server'];
    const q = (v: unknown) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const rows = app.history.map((h) =>
      [new Date(h.at).toISOString(), h.conn, h.isp, h.asn, h.down?.toFixed(2), h.up?.toFixed(2), h.idle?.toFixed(1), h.jitter?.toFixed(1), h.loadedDown?.toFixed(0), h.loadedUp?.toFixed(0), (h.bytesUsed / 1e6).toFixed(1), h.colo].map(q).join(','),
    );
    file(`linewise-tests-${day()}.csv`, [head.join(','), ...rows].join('\n'), 'text/csv');
  }
  let fileInput: HTMLInputElement;
  let msg = $state('');
  async function importFile(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      importData(await f.text());
      msg = 'Imported.';
    } catch (err) {
      msg = (err as Error).message;
    }
  }
  let confirmReset = $state(false);
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

  // #/more/how opens straight at "How we measure" (linked from every result).
  let howEl = $state<HTMLElement>();
  $effect(() => {
    if (howEl && location.hash === '#/more/how') requestAnimationFrame(() => howEl?.scrollIntoView({ block: 'start' }));
  });
</script>

<header class="head">
  <h1 class="h1">More</h1>
</header>

<section class="section">
  <h2 class="label">Tools</h2>
  <ul class="rows">
    <li><a class="rowlink" href="#/plan"><Icon name="sliders" size={18} /><span>Plan advisor<span class="sub">How much speed your home actually needs</span></span><Icon name="arrow" size={16} /></a></li>
    <li><a class="rowlink" href="#/tools"><Icon name="tools" size={18} /><span>Toolbox<span class="sub">Latency to the world, DNS lookup, is it down, connection details</span></span><Icon name="arrow" size={16} /></a></li>
    <li><a class="rowlink" href="#/test/stability"><Icon name="clock" size={18} /><span>Stability check<span class="sub">Watch the line for minutes or hours: drops, spikes, lost requests</span></span><Icon name="arrow" size={16} /></a></li>
  </ul>
</section>

<section class="section">
  <h2 class="label">Settings</h2>
  <div class="setrow">
    <span class="l">Appearance</span>
    <div class="seg"><Segmented label="Appearance" bind:value={theme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} /></div>
  </div>
  <ul class="rows">
    <li><Toggle bind:checked={app.showEvidence} onchange={save} label="Always show details" sub="Open every chart, number and tip after each test, instead of just the summary." /></li>
    <li><Toggle bind:checked={app.longTest} onchange={save} label="Longer tests" sub="20 s download and 15 s upload for a firmer number. Uses more data." /></li>
    <li><Toggle bind:checked={app.saverDefault} onchange={() => { save(); if (!running()) run.dataSaver = app.saverDefault; }} label="Data saver by default" sub="Shorter tests capped at 25 MB. Less precise on fast lines." /></li>
  </ul>
</section>

<section class="section">
  <h2 class="label">Your data</h2>
  <p class="small muted">{n(app.history.length, 'test', 'tests')}, {n(app.stability.length, 'stability check', 'stability checks')}, {n(app.rooms.length, 'room', 'rooms')} and {n(app.devices.length, 'device group', 'device groups')}. Stored only in this browser; nothing is uploaded.</p>
  <div class="row">
    <button class="btn sm" onclick={exportCsv} disabled={!app.history.length}><Icon name="down" size={15} /> Tests as CSV</button>
    <button class="btn sm" onclick={exportJson}><Icon name="down" size={15} /> Everything as JSON</button>
    <button class="btn sm" onclick={() => fileInput.click()}><Icon name="up" size={15} /> Import JSON</button>
    <input type="file" accept="application/json" bind:this={fileInput} onchange={importFile} hidden />
  </div>
  <div class="row">
    {#if confirmReset}
      <span class="small">Delete all tests, rooms, devices and settings from this browser? This can't be undone.</span>
      <button class="btn sm danger" onclick={() => { resetAll(); confirmReset = false; msg = 'Everything cleared.'; }}>Delete everything</button>
      <button class="btn ghost sm" onclick={() => (confirmReset = false)}>Cancel</button>
    {:else}
      <button class="btn ghost sm" onclick={() => (confirmReset = true)}><Icon name="trash" size={15} /> Clear all data</button>
    {/if}
  </div>
  {#if msg}<p class="small muted" role="status">{msg}</p>{/if}
</section>

<section class="section how" id="how" bind:this={howEl}>
  <h2 class="h2">How we measure</h2>
  <dl class="method">
    <dt>Download and upload</dt>
    <dd>Data is moved to and from Cloudflare's speed test servers (speed.cloudflare.com) at the location nearest you, over 2 to 6 connections at once. The first 1.5 seconds (or the first fifth of the test) are warm-up and not counted, because connections start slow. The number you see is the average after warm-up. "Peak" is the best one-second stretch.</dd>
    <dt>Latency</dt>
    <dd>14 tiny requests before any load. We show the middle value, with the server's own processing time removed using the browser's timing data.</dd>
    <dt>Under load</dt>
    <dd>The same tiny requests, sent while the download and upload are running. "+86 ms" means requests took 86 ms longer while the line was busy. This is what makes calls freeze when someone else is streaming ("bufferbloat").</dd>
    <dt>Jitter</dt>
    <dd>The average change in latency from one request to the next.</dd>
    <dt>Stability check</dt>
    <dd>One tiny request every half second. No reply within 2 seconds counts as "no answer"; three in a row is a drop. Pauses while the screen is off are shown as gaps, not failures.</dd>
    <dt>Your network</dt>
    <dd>Provider and approximate location come from your IP address (Cloudflare and ipinfo.io). Wi-Fi or mobile data is reported by the browser on Android; elsewhere it's worked out from who owns the IP, and labelled "probably" until you confirm it.</dd>
  </dl>
  <h3 class="h3">What a website can't do</h3>
  <ul class="limits small muted">
    <li>Measure true packet loss. The stability check's "no answer" is the closest a browser gets.</li>
    <li>See your Wi-Fi signal, channel or other devices. Home network uses a copy-paste of a read-only command for that.</li>
    <li>Match other tests exactly. Ookla and fast.com use different servers and connection counts, so expect small differences. A VPN, a busy device or other people on the network will lower every test.</li>
  </ul>
</section>

<section class="section keys">
  <h2 class="label">Keyboard</h2>
  <dl class="kb small">
    <dt><kbd>Space</kbd></dt><dd>Start or stop the test</dd>
    <dt><kbd>1</kbd>–<kbd>5</kbd></dt><dd>Test · History · Home network · Plan advisor · Toolbox</dd>
    <dt><kbd>Ctrl</kbd> <kbd>V</kbd></dt><dd>Paste command output anywhere</dd>
    <dt><kbd>?</kbd></dt><dd>Show shortcuts</dd>
  </dl>
</section>

<style>
  .head { margin-bottom: var(--s5); }
  .setrow { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 56px; flex-wrap: wrap; }
  .setrow .l { font: 500 15px/1.3 var(--sans); }
  .seg { width: min(100%, 300px); }
  .rowlink :global(svg:first-child) { color: var(--mut); flex: none; }
  .danger { background: var(--st-bad); color: #fff; box-shadow: none; }
  .method { display: grid; grid-template-columns: 180px minmax(0, 1fr); gap: 14px 24px; margin-top: 4px; }
  .method dt { font-weight: 600; font-size: 14px; }
  .method dd { color: var(--fg-2); font-size: 14px; line-height: 1.55; max-width: 64ch; text-wrap: pretty; }
  .how .h3 { margin-top: var(--s4); }
  .limits { padding-left: 18px; display: flex; flex-direction: column; gap: 6px; max-width: 70ch; }
  .kb { display: grid; grid-template-columns: auto 1fr; gap: 10px 16px; align-items: center; }
  .kb dd { color: var(--fg-2); }
  kbd { font: 500 12px/1 var(--mono); padding: 3px 6px; border-radius: 5px; box-shadow: inset 0 0 0 1px var(--line-2), inset 0 -1px 0 var(--line-2); background: var(--bg-3); }
  @media (max-width: 860px) {
    .keys { display: none; }
    .method { grid-template-columns: minmax(0, 1fr); gap: 4px; }
    .method dd { margin-bottom: 12px; }
  }
</style>
