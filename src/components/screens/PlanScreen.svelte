<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import { ACTIVITIES, DEVICE_TYPES, PROFILE_PRESETS } from '../../data/devices';
  import { advise, planFit } from '../../lib/analysis/advisor';
  import { fmtDuration, fmtMbps } from '../../lib/analysis/grade';
  import { app, save, uid } from '../../lib/store.svelte';
  import type { Profile } from '../../lib/types';

  const a = $derived(advise(app.devices));
  const latest = $derived(app.history.find((h) => h.source === 'cloudflare'));
  const fit = $derived(planFit(a, app.plan.down, latest?.down ?? null));
  const maxLine = $derived(Math.max(1, ...a.lines.map((l) => l.down)));

  function preset(k: string) {
    const p = PROFILE_PRESETS[k];
    app.devices = p.devices.map((d) => ({ id: uid(), ...d }));
    app.profile = k as Profile;
    save();
  }
  function add(type: string) {
    const t = DEVICE_TYPES[type];
    const existing = app.devices.find((d) => d.type === type && d.activity === t.defaultActivity);
    if (existing) existing.count++;
    else app.devices = [...app.devices, { id: uid(), type, count: 1, activity: t.defaultActivity }];
    save();
  }
  function bump(id: string, by: number) {
    const d = app.devices.find((x) => x.id === id);
    if (!d) return;
    d.count = Math.max(0, d.count + by);
    if (d.count === 0) app.devices = app.devices.filter((x) => x.id !== id);
    save();
  }
  function fromLan() {
    const counts = new Map<string, number>();
    for (const d of app.lan) {
      if (d.isGateway || !d.kind || !DEVICE_TYPES[d.kind]) continue;
      counts.set(d.kind, (counts.get(d.kind) ?? 0) + 1);
    }
    app.devices = [...counts].map(([type, count]) => ({ id: uid(), type, count, activity: DEVICE_TYPES[type].defaultActivity }));
    save();
  }
  const lanKnown = $derived(app.lan.filter((d) => !d.isGateway && d.kind && DEVICE_TYPES[d.kind]).length);
</script>

<header class="stack gap-1">
  <p class="eyebrow">Plan advisor</p>
  <h1 class="h1">How much speed do you actually need?</h1>
  <p class="lede">Add what's in your home and what each thing usually does. We work out the busiest evening hour, add headroom so it never feels saturated, and round up to a plan you can actually buy.</p>
</header>

<div class="presets stagger" role="list">
  {#each Object.entries(PROFILE_PRESETS) as [k, p]}
    <button class="preset" class:on={app.profile === k && app.devices.length > 0} onclick={() => preset(k)} role="listitem">
      <span class="h3">{p.label}</span>
      <span class="small muted">{p.blurb}</span>
    </button>
  {/each}
</div>

<div class="layout">
  <section class="panel pad editor">
    <div class="row between">
      <h2 class="h2">Your devices <span class="muted num">· {a.totalDevices}</span></h2>
      {#if lanKnown}<button class="btn sm" onclick={fromLan}><Icon name="router" size={15} /> Use {lanKnown} found on my network</button>{/if}
    </div>

    {#if app.devices.length === 0}
      <p class="empty small muted">Pick a preset above, or add devices below.</p>
    {:else}
      <ul class="devs">
        {#each app.devices as d (d.id)}
          {@const t = DEVICE_TYPES[d.type]}
          <li class="fade-in">
            <span class="ic"><Icon name={t?.icon ?? 'unknown'} size={18} /></span>
            <div class="what">
              <span class="h3">{t?.label ?? d.type}</span>
              <select class="select" bind:value={d.activity} onchange={save} aria-label="Main use of {t?.label}">
                {#each Object.values(ACTIVITIES) as act}<option value={act.key}>{act.label}</option>{/each}
              </select>
            </div>
            <div class="stepper" aria-label="How many">
              <button class="btn ghost sm" onclick={() => bump(d.id, -1)} aria-label="One fewer"><Icon name="minus" size={16} /></button>
              <span class="num">{d.count}</span>
              <button class="btn ghost sm" onclick={() => bump(d.id, 1)} aria-label="One more"><Icon name="plus" size={16} /></button>
            </div>
          </li>
        {/each}
      </ul>
    {/if}

    <p class="eyebrow" style="margin-top:22px">Add</p>
    <div class="adds">
      {#each Object.values(DEVICE_TYPES) as t}
        <button class="chip addc" onclick={() => add(t.key)}><Icon name={t.icon} size={14} /> {t.label}</button>
      {/each}
    </div>
  </section>

  <aside class="side">
    <section class="panel pad rec">
      <p class="eyebrow">Recommended plan</p>
      {#if a.totalDevices}
        <div class="big">
          <span class="num v">{a.recDown}</span><span class="u num">Mbps down</span>
        </div>
        <p class="num upl">{a.recUp} Mbps upload or more</p>
      {:else}
        <p class="recempty">Pick a household above, or add your devices. Your plan size appears here.</p>
      {/if}
      {#if a.totalDevices}
        <div class="facts">
          <div><span class="small muted">Busiest-hour demand</span><span class="num">{fmtMbps(a.peakDown)} ↓ · {fmtMbps(a.peakUp)} ↑ Mbps</span></div>
          <div><span class="small muted">Headroom added</span><span class="num">{Math.round((a.headroom - 1) * 100)}%{a.latencyCritical ? ' (latency-sensitive use)' : ''}</span></div>
          <div><span class="small muted">60 GB game update</span><span class="num">{fmtDuration(a.bigDownloadSec)}</span></div>
        </div>
        {#if a.latencyCritical}
          <p class="note small"><Icon name="info" size={15} /> <span>Gaming and calls care more about <b>stable latency</b> than speed. A bigger plan won't fix lag if the router queues badly; check your "under load" grade on the Test tab.</span></p>
        {/if}
      {/if}
    </section>

    <section class="panel pad">
      <h2 class="h3">Your current plan</h2>
      <div class="planin">
        <label class="field"><span>Download (Mbps)</span><input class="input num" type="number" inputmode="numeric" min="1" bind:value={app.plan.down} onchange={save} placeholder="e.g. 100" /></label>
        <label class="field"><span>Price per month (₹)</span><input class="input num" type="number" inputmode="numeric" min="0" bind:value={app.plan.priceMonthly} onchange={save} placeholder="e.g. 799" /></label>
      </div>
      {#if a.totalDevices}
        <p class="fit small" data-v={fit.verdict}>{fit.text}</p>
      {/if}
    </section>

    {#if a.lines.length}
      <section class="panel pad">
        <h2 class="h3">Where the bandwidth goes</h2>
        <p class="small muted" style="margin:4px 0 14px">Busiest-hour download share per device group.</p>
        <ul class="bars">
          {#each [...a.lines].sort((x, y) => y.down - x.down) as l (l.entry.id)}
            <li>
              <span class="small">{l.entry.count}× {DEVICE_TYPES[l.entry.type]?.label} <span class="muted">· {ACTIVITIES[l.entry.activity]?.label}</span></span>
              <span class="track"><i style="transform:scaleX({l.down / maxLine})"></i></span>
              <span class="num small">{fmtMbps(l.down)}</span>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </aside>
</div>

<style>
  header { margin-bottom: 24px; }
  .presets { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 18px; }
  .preset {
    appearance: none; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 4px;
    padding: 14px; border-radius: var(--r2); background: var(--bg-2); border: 1px solid var(--line);
    transition: border-color 150ms ease, transform 160ms var(--ease-out);
  }
  .preset:active { transform: scale(0.98); }
  .preset.on { border-color: var(--fg-2); }
  @media (hover: hover) and (pointer: fine) { .preset:hover { border-color: var(--line-2); } }
  .recempty { margin-top: 12px; color: var(--fg-2); max-width: 32ch; }
  .layout { display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px; align-items: start; }
  .side { display: flex; flex-direction: column; gap: 16px; position: sticky; top: 24px; }
  .empty { padding: 28px 0 8px; }
  .devs { list-style: none; padding: 0; margin-top: 14px; display: flex; flex-direction: column; }
  .devs li { display: grid; grid-template-columns: auto 1fr auto; gap: 14px; align-items: center; padding: 12px 0; border-top: 1px solid var(--line); }
  .ic { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--bg-3); color: var(--fg-2); }
  .what { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .what .select { height: 32px; font-size: 13px; max-width: 280px; }
  .stepper { display: flex; align-items: center; gap: 2px; border: 1px solid var(--line); border-radius: 10px; padding: 2px; }
  .stepper .btn { width: 30px; padding: 0; }
  .stepper .num { min-width: 24px; text-align: center; }
  .adds { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .addc { cursor: pointer; background: transparent; height: 32px; padding: 0 12px; transition: border-color 150ms ease, transform 160ms var(--ease-out); }
  .addc:active { transform: scale(0.96); }
  @media (hover: hover) and (pointer: fine) { .addc:hover { border-color: var(--fg-2); color: var(--fg); } }
  .rec .big { display: flex; align-items: baseline; gap: 10px; margin-top: 10px; }
  .rec .v { font-size: 72px; line-height: 0.9; letter-spacing: -0.06em; font-weight: 500; }
  .rec .u { color: var(--mut); }
  .upl { margin-top: 8px; color: var(--fg-2); }
  .facts { display: flex; flex-direction: column; gap: 0; margin-top: 18px; border-top: 1px solid var(--line); }
  .facts div { display: flex; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--line); font-size: 13px; }
  .note { display: flex; gap: 8px; margin-top: 14px; color: var(--fg-2); }
  .note :global(svg) { flex: none; margin-top: 2px; color: var(--mut); }
  .planin { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-top: 12px; }
  .fit { margin-top: 14px; padding: 12px; border-radius: var(--r2); background: var(--bg-3); }
  .fit[data-v='under'] { box-shadow: inset 3px 0 0 var(--st-poor); }
  .fit[data-v='over'] { box-shadow: inset 3px 0 0 var(--st-ok); }
  .fit[data-v='right'] { box-shadow: inset 3px 0 0 var(--st-great); }
  .bars { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .bars li { display: grid; grid-template-columns: 1fr 90px 44px; gap: 10px; align-items: center; }
  .bars li > span:first-child { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .track { height: 6px; background: var(--bg-3); border-radius: 3px; overflow: hidden; }
  .track i { display: block; height: 100%; background: var(--down); border-radius: 0 3px 3px 0; transform-origin: left; transition: transform 300ms var(--ease-out); }
  .bars .num { text-align: right; }
  @media (max-width: 1100px) { .presets { grid-template-columns: repeat(3, 1fr); } .layout { grid-template-columns: minmax(0, 1fr); } .side { position: static; } }
  @media (max-width: 600px) { .presets { grid-template-columns: 1fr 1fr; } .preset:last-child:nth-child(odd) { grid-column: 1 / -1; } .rec .v { font-size: 60px; } .bars li { grid-template-columns: 1fr 60px 40px; } }
</style>
