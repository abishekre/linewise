<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import { app, save, uid } from '../../lib/store.svelte';
  import { run, running, start } from '../../lib/runner.svelte';
  import { fmtMbps } from '../../lib/analysis/grade';
  import type { TestRecord } from '../../lib/types';

  let room = $state('');
  let current = $state<string | null>(null);

  // One-handed walk: tap a spot name and the test starts. Start next to the router as the reference.
  const SPOTS = ['Next to the router', 'Living room', 'Bedroom', 'Kitchen', 'Study / desk', 'Balcony', 'Bathroom', 'Far corner'];
  const remaining = $derived(SPOTS.filter((n) => !app.rooms.some((r) => r.name === n)));
  async function testRoom(preset?: string) {
    const name = preset ?? (room.trim() || `Room ${app.rooms.length + 1}`);
    current = name;
    const r = await start({ label: name, quick: true });
    current = null;
    if (!r) return;
    app.rooms = [...app.rooms.filter((x) => x.name !== name), { id: uid(), name, at: r.at, down: r.down, idle: r.idle, jitter: r.jitter, loaded: r.loadedDown }];
    save();
    room = '';
  }
  const sorted = $derived([...app.rooms].sort((a, b) => b.down - a.down));
  const best = $derived(sorted[0]?.down ?? 1);
  const worst = $derived(sorted.at(-1));
  const remove = (id: string) => { app.rooms = app.rooms.filter((r) => r.id !== id); save(); };

  const lastOf = (k: TestRecord['conn']) => app.history.find((h) => h.conn === k && h.source === 'cloudflare');
  const wifi = $derived(lastOf('wifi'));
  const cell = $derived(lastOf('cellular'));
  const wired = $derived(lastOf('ethernet'));
  const cols = $derived([
    { k: 'Wi-Fi', r: wifi },
    { k: 'Mobile data', r: cell },
    { k: 'Cable', r: wired },
  ].filter((c) => c.r));
  const rowsDef: { label: string; get: (r: TestRecord) => number | null; unit: string; better: 'hi' | 'lo' }[] = [
    { label: 'Download', get: (r) => r.down, unit: 'Mbps', better: 'hi' },
    { label: 'Upload', get: (r) => r.up, unit: 'Mbps', better: 'hi' },
    { label: 'Ping', get: (r) => r.idle, unit: 'ms', better: 'lo' },
    { label: 'Jitter', get: (r) => r.jitter, unit: 'ms', better: 'lo' },
    { label: 'Under load', get: (r) => (r.loadedDown != null ? r.loadedDown - r.idle : null), unit: 'ms', better: 'lo' },
  ];
  const fmt = (v: number | null, unit: string) => (v == null ? '—' : unit === 'Mbps' ? fmtMbps(v) : Math.round(v).toString());
</script>

<div class="grid">
  <section class="panel pad stack gap-3">
    <div class="stack gap-1">
      <h2 class="h2">Room-by-room survey</h2>
      <p class="small muted">Walk around with your phone or laptop. In each spot, name it and run a 6-second test (download and ping only, ~20–60 MB). You'll see exactly where the Wi-Fi gives up.</p>
    </div>
    {#if current}
      <div class="testing fade-in" role="status">
        <div class="row between"><span class="h3">Testing {current}…</span><span class="num live">{fmtMbps(run.live)} <span class="small muted">Mbps</span></span></div>
        <div class="tbar"><i></i></div>
        <p class="small muted">Hold still for about 6 seconds.</p>
      </div>
    {:else}
      <div class="stack gap-1">
        <p class="small muted">{app.rooms.length ? 'Walk to the next spot, then tap it:' : 'Start right next to the router (your best case), then walk around:'}</p>
        <div class="spots">
          {#each remaining.slice(0, app.rooms.length ? 7 : 1) as n (n)}
            <button class="spot" class:first={!app.rooms.length} onclick={() => testRoom(n)} disabled={running()}><Icon name="room" size={16} /> {n}</button>
          {/each}
        </div>
      </div>
      <div class="row">
        <input class="input" style="flex:1;min-width:160px" bind:value={room} placeholder="Or name your own spot" onkeydown={(e) => e.key === 'Enter' && !running() && testRoom()} />
        <button class="btn" onclick={() => testRoom()} disabled={running() || !room.trim()}>Test it</button>
      </div>
    {/if}

    {#if sorted.length}
      <ul class="rooms">
        {#each sorted as r (r.id)}
          <li class="fade-in">
            <div class="row between"><span class="h3">{r.name}</span><span class="num">{fmtMbps(r.down)} <span class="muted small">Mbps · {Math.round(r.idle)} ms</span></span></div>
            <div class="bar"><i style="transform:scaleX({r.down / best})" data-weak={r.down / best < 0.4}></i></div>
            <button class="x" onclick={() => remove(r.id)} aria-label="Remove {r.name}"><Icon name="x" size={14} /></button>
          </li>
        {/each}
      </ul>
      {#if sorted.length >= 2 && worst && worst.down / best < 0.5}
        <p class="advice small"><Icon name="info" size={16} /> <span><b>{worst.name}</b> gets only {Math.round((worst.down / best) * 100)}% of your best spot. A mesh node or extender halfway between the router and {worst.name} usually fixes this. Moving the router higher and more central helps too.</span></p>
      {:else if sorted.length >= 2}
        <p class="advice small"><Icon name="check" size={16} /> Coverage is even: every spot gets at least half of the best speed.</p>
      {/if}
    {/if}
  </section>

  <section class="panel pad stack gap-3">
    <div class="stack gap-1">
      <h2 class="h2">Wi-Fi vs mobile data vs cable</h2>
      <p class="small muted">Uses your latest full test on each. Switch networks, run a test, and it lands here. If we guess the connection wrong, tap Change under the test title.</p>
    </div>
    {#if cols.length >= 2}
      <table class="cmp">
        <thead><tr><th></th>{#each cols as c}<th>{c.k}</th>{/each}</tr></thead>
        <tbody>
          {#each rowsDef as row}
            {@const vals = cols.map((c) => row.get(c.r!))}
            {@const nums = vals.filter((v): v is number => v != null)}
            {@const win = nums.length ? (row.better === 'hi' ? Math.max(...nums) : Math.min(...nums)) : null}
            <tr>
              <th>{row.label} <span class="muted small">{row.unit}</span></th>
              {#each vals as v}<td class="num" class:win={v != null && v === win}>{fmt(v, row.unit)}</td>{/each}
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="small muted">Bold = better. Mobile data changes a lot with location and time; Wi-Fi depends on distance to the router.</p>
    {:else}
      <div class="empty">
        <p class="small">You have {cols.length ? `a ${cols[0].k} test` : 'no tests yet'}. Run one on {cols.length && cols[0].k === 'Wi-Fi' ? 'mobile data' : 'Wi-Fi'} too to compare.</p>
        <a class="btn" href="#/test">Go to Test <Icon name="arrow" size={16} /></a>
      </div>
    {/if}
  </section>
</div>

<style>
  .spots { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
  .spot { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 14px; border-radius: var(--r2); border: 1px solid var(--line); background: var(--bg); color: var(--fg); font: 500 14px/1.2 var(--sans); cursor: pointer; text-align: left; transition: border-color 150ms ease, transform 160ms var(--ease-out); }
  .spot :global(svg) { color: var(--mut); flex: none; }
  .spot:active { transform: scale(0.98); }
  .spot.first { grid-column: 1 / -1; min-height: 56px; background: var(--acc); color: var(--acc-ink); border-color: transparent; font-weight: 600; }
  .spot.first :global(svg) { color: inherit; }
  @media (hover: hover) and (pointer: fine) { .spot:not(.first):hover { border-color: var(--line-2); } }
  .testing { display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: var(--r2); border: 1px solid var(--line-2); }
  .testing .live { font-size: 22px; font-weight: 500; letter-spacing: -0.03em; }
  .tbar { height: 4px; border-radius: 2px; background: var(--line); overflow: hidden; }
  .tbar i { display: block; height: 100%; background: var(--fg); transform-origin: left; animation: fill 6.5s linear both; }
  @keyframes fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @media (max-width: 600px) { .spots { grid-template-columns: 1fr 1fr; } }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
  .rooms { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 14px; }
  .rooms li { position: relative; padding-right: 28px; }
  .bar { height: 8px; border-radius: 4px; background: var(--bg-3); margin-top: 8px; overflow: hidden; }
  .bar i { display: block; height: 100%; border-radius: 4px; background: var(--down); transform-origin: left; transition: transform 400ms var(--ease-out); }
  .bar i[data-weak='true'] { background: var(--st-poor); }
  .x { position: absolute; right: 0; top: 0; background: none; border: 0; color: var(--mut); cursor: pointer; padding: 4px; border-radius: 6px; }
  .x:hover { color: var(--fg); }
  .advice { display: flex; gap: 8px; padding: 12px; border-radius: var(--r2); background: var(--bg-3); }
  .advice :global(svg) { flex: none; margin-top: 2px; }
  .cmp { width: 100%; border-collapse: collapse; font-size: 14px; }
  .cmp th, .cmp td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--line); }
  .cmp thead th { font: 500 11px/1 var(--mono); text-transform: uppercase; letter-spacing: 0.06em; color: var(--mut); }
  .cmp tbody th { font-weight: 500; }
  .cmp td { font-size: 15px; color: var(--fg-2); }
  .cmp td.win { color: var(--fg); font-weight: 600; }
  .empty { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
  @media (max-width: 1100px) { .grid { grid-template-columns: minmax(0, 1fr); } }
</style>
