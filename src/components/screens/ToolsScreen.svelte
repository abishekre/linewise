<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import { REGIONS, SERVICES, DNS_TYPES, dohLookup, pingUrl, reach, type DnsAnswer } from '../../lib/engine/probes';
  import { deviceInfo, netInfo } from '../../lib/engine/meta';
  import { refreshMeta } from '../../lib/runner.svelte';
  import { app, exportData, importData, resetAll } from '../../lib/store.svelte';

  // ---- regions
  let regions = $state<Record<string, { min: number; median: number } | null | 'run'>>({});
  let regionBusy = $state(false);
  async function runRegions() {
    regionBusy = true;
    regions = Object.fromEntries(REGIONS.map((r) => [r.id, 'run' as const]));
    // Small batches: dozens of parallel TLS handshakes would skew each other.
    for (let i = 0; i < REGIONS.length; i += 3) {
      await Promise.all(REGIONS.slice(i, i + 3).map(async (r) => (regions[r.id] = await pingUrl(r.url))));
    }
    regionBusy = false;
  }
  const regionMax = $derived(Math.max(50, ...Object.values(regions).map((v) => (v && v !== 'run' ? v.min : 0))));
  const sortedRegions = $derived(
    [...REGIONS].sort((a, b) => {
      const va = regions[a.id], vb = regions[b.id];
      const na = va && va !== 'run' ? va.min : 1e9, nb = vb && vb !== 'run' ? vb.min : 1e9;
      return na - nb;
    }),
  );
  const feel = (ms: number) => (ms < 40 ? 'great' : ms < 80 ? 'good' : ms < 150 ? 'ok' : 'poor');

  // ---- services
  let svc = $state<Record<string, number | null | 'run'>>({});
  async function runServices() {
    svc = Object.fromEntries(SERVICES.map((s) => [s.id, 'run' as const]));
    await Promise.all(SERVICES.map(async (s) => (svc[s.id] = await reach(s.url))));
  }

  // ---- DNS
  let host = $state('google.com');
  let qtype = $state('A');
  let dns = $state<{ cf?: { ms: number; answers: DnsAnswer[]; status: number }; gg?: { ms: number; answers: DnsAnswer[]; status: number }; err?: string } | null>(null);
  async function lookup() {
    const name = host.trim().replace(/^https?:\/\//, '').split('/')[0];
    if (!name) return;
    dns = null;
    try {
      const [cf, gg] = await Promise.all([dohLookup(name, qtype, 'cloudflare'), dohLookup(name, qtype, 'google')]);
      dns = { cf, gg };
    } catch {
      dns = { err: 'Lookup failed. Check the name, or your connection.' };
    }
  }

  // ---- data
  let fileInput: HTMLInputElement;
  let msg = $state('');
  function download() {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `linewise-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function upload(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try { importData(await f.text()); msg = 'Imported.'; } catch (err) { msg = (err as Error).message; }
  }
  let confirmReset = $state(false);

  const ni = typeof window !== 'undefined' ? netInfo() : null;
  const dev = typeof window !== 'undefined' ? deviceInfo() : null;
</script>

<header class="stack gap-1">
  <p class="eyebrow">Toolbox</p>
  <h1 class="h1">Everything else worth knowing</h1>
</header>

<div class="grid">
  <div class="col">
  <section class="panel pad stack gap-2">
    <div class="row between">
      <div><h2 class="h2">Latency to the world</h2><p class="small muted">Round trip to cloud regions where game servers and apps live.</p></div>
      <button class="btn" onclick={runRegions} disabled={regionBusy}><Icon name="globe" size={16} /> {regionBusy ? 'Measuring…' : Object.keys(regions).length ? 'Again' : 'Measure'}</button>
    </div>
    <ul class="regions">
      {#each sortedRegions as r (r.id)}
        {@const v = regions[r.id]}
        <li>
          <span class="small"><b>{r.city}</b> <span class="muted">{r.area}</span></span>
          <span class="track">{#if v && v !== 'run'}<i style="transform:scaleX({v.min / regionMax})" data-f={feel(v.min)}></i>{/if}</span>
          <span class="num small r">{v === 'run' ? '…' : v ? `${Math.round(v.min)} ms` : v === null ? 'fail' : ''}</span>
        </li>
      {/each}
    </ul>
    <p class="small muted">Under 40 ms feels instant in games; above 150 ms you notice it. Measured over HTTPS, so slightly higher than an in-game ping.</p>
  </section>

  <section class="panel pad stack gap-2">
    <div class="row between"><h2 class="h2">My connection</h2><button class="btn ghost sm" onclick={() => refreshMeta()}><Icon name="refresh" size={15} /> Refresh</button></div>
    <dl class="kv">
      <dt>Public IPv4</dt><dd>{app.meta?.ip ?? '…'}</dd>
      <dt>IPv6</dt><dd>{app.meta ? (app.meta.ipv6 ?? 'Not available') : '…'}</dd>
      <dt>ISP</dt><dd>{app.meta?.isp ?? '…'} {app.meta?.asn ?? ''}</dd>
      <dt>Approx. location</dt><dd>{[app.meta?.city, app.meta?.region, app.meta?.country].filter(Boolean).join(', ') || '…'}</dd>
      <dt>Reverse DNS</dt><dd>{app.meta?.hostname ?? '—'}</dd>
      <dt>Nearest Cloudflare edge</dt><dd>{app.meta?.colo ?? '—'}</dd>
      <dt>HTTP / TLS</dt><dd>{app.meta?.http ?? '—'} · {app.meta?.tls ?? '—'}</dd>
      <dt>VPN hint</dt><dd>{app.meta?.warp ? 'WARP on' : app.meta?.timezoneMismatch ? 'IP timezone differs from device: VPN or proxy likely' : 'None detected'}</dd>
      <dt>Browser network info</dt><dd>{ni?.supported ? `${ni.kind}, ${ni.effective ?? '?'}, ~${ni.downlink ?? '?'} Mbps est., ${ni.rtt ?? '?'} ms est.${ni.saveData ? ', data saver on' : ''}` : 'Not exposed by this browser'}</dd>
      <dt>Device</dt><dd>{dev ? `${dev.os} · ${dev.browser} · ${dev.cores ?? '?'} cores${dev.memory ? ` · ≥${dev.memory} GB RAM` : ''}` : ''}</dd>
      <dt>Screen</dt><dd>{dev?.screen}{dev?.touch ? ' · touch' : ''}</dd>
    </dl>
    <p class="small muted">Location is estimated from your IP by ipinfo.io and is usually your ISP's nearest hub, not your home.</p>
  </section>
  </div>
  <div class="col">
  <section class="stack gap-3">
    <div class="panel pad stack gap-2">
      <div class="row between">
        <div><h2 class="h2">Is it me or them?</h2><p class="small muted">Checks whether popular services answer from your connection.</p></div>
        <button class="btn" onclick={runServices}><Icon name="refresh" size={16} /> Check</button>
      </div>
      <ul class="svc">
        {#each SERVICES as s}
          {@const v = svc[s.id]}
          <li data-s={v === undefined ? 'idle' : v === 'run' ? 'run' : v === null ? 'down' : 'up'}>
            <i></i><span class="small">{s.label}</span><span class="num small muted">{typeof v === 'number' ? `${Math.round(v)} ms` : v === null ? 'no answer' : ''}</span>
          </li>
        {/each}
      </ul>
    </div>

    <div class="panel pad stack gap-2">
      <h2 class="h2">DNS lookup</h2>
      <form class="row" onsubmit={(e) => { e.preventDefault(); lookup(); }}>
        <input class="input" style="flex:1;min-width:160px" bind:value={host} aria-label="Domain" />
        <select class="select" style="width:90px" bind:value={qtype} aria-label="Record type">{#each Object.keys(DNS_TYPES) as t}<option>{t}</option>{/each}</select>
        <button class="btn" type="submit"><Icon name="dns" size={16} /> Look up</button>
      </form>
      {#if dns?.err}<p class="small" style="color:var(--st-bad)">{dns.err}</p>{/if}
      {#if dns?.cf && dns.gg}
        <div class="dns fade-in">
          {#each [['Cloudflare 1.1.1.1', dns.cf], ['Google 8.8.8.8', dns.gg]] as [label, d]}
            {@const r = d as { ms: number; answers: DnsAnswer[]; status: number }}
            <div>
              <p class="row between small"><b>{label}</b><span class="num muted">{Math.round(r.ms)} ms</span></p>
              {#if r.answers.length}
                <ul class="ans">{#each r.answers as a}<li class="mono">{a.data} <span class="muted">TTL {a.TTL}</span></li>{/each}</ul>
              {:else}<p class="small muted">{r.status === 3 ? 'Domain does not exist (NXDOMAIN)' : 'No records of this type'}</p>{/if}
            </div>
          {/each}
        </div>
        <p class="small muted">Times include the HTTPS round trip. Faster here usually means faster page loads if you set that DNS on your router.</p>
      {/if}
    </div>
  </section>

  <section class="stack gap-3">
    <div class="panel pad stack gap-2">
      <h2 class="h2">What a website can't see</h2>
      <p class="small muted">To keep everyone safe, browsers block websites from: scanning your home network, reading Wi-Fi signal and channel, changing router settings, running traceroute, and seeing other devices. That's why Home network uses copy-paste: you stay in control of what's shared, and it never leaves this page.</p>
    </div>
    <div class="panel pad stack gap-2">
      <h2 class="h2">Your data</h2>
      <p class="small muted">{app.history.length} {app.history.length === 1 ? 'test' : 'tests'}, {app.stability.length} stability {app.stability.length === 1 ? 'check' : 'checks'}, {app.devices.length} device {app.devices.length === 1 ? 'group' : 'groups'}, {app.rooms.length} {app.rooms.length === 1 ? 'room' : 'rooms'}, stored only in this browser.</p>
      <div class="row">
        <button class="btn sm" onclick={download}><Icon name="down" size={15} /> Export</button>
        <button class="btn sm" onclick={() => fileInput.click()}><Icon name="up" size={15} /> Import</button>
        <input type="file" accept="application/json" bind:this={fileInput} onchange={upload} hidden />
        {#if confirmReset}
          <button class="btn sm danger" onclick={() => { resetAll(); confirmReset = false; msg = 'Everything cleared.'; }}>Yes, delete everything</button>
          <button class="btn ghost sm" onclick={() => (confirmReset = false)}>Cancel</button>
        {:else}
          <button class="btn ghost sm" onclick={() => (confirmReset = true)}><Icon name="trash" size={15} /> Clear all</button>
        {/if}
      </div>
      {#if msg}<p class="small muted">{msg}</p>{/if}
    </div>
  </section>
  </div>
</div>

<style>
  header { margin-bottom: 22px; }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 16px; align-items: start; }
  .col { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
  .regions { list-style: none; padding: 0; display: flex; flex-direction: column; gap: 9px; margin-top: 8px; }
  .regions li { display: grid; grid-template-columns: 170px 1fr 64px; gap: 12px; align-items: center; }
  .track { height: 6px; border-radius: 3px; background: var(--bg-3); overflow: hidden; }
  .track i { display: block; height: 100%; transform-origin: left; border-radius: 3px; animation: grow 400ms var(--ease-out) both; background: var(--fg-2); }
  .track i[data-f='great'] { background: var(--st-great); }
  .track i[data-f='good'] { background: var(--st-good); }
  .track i[data-f='ok'] { background: var(--st-ok); }
  .track i[data-f='poor'] { background: var(--st-poor); }
  @keyframes grow { from { transform: scaleX(0.02); } }
  .r { text-align: right; }
  .svc { list-style: none; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 16px; margin-top: 6px; }
  .svc li { display: grid; grid-template-columns: 10px 1fr auto; gap: 10px; align-items: center; }
  .svc i { width: 8px; height: 8px; border-radius: 50%; background: var(--line-2); }
  .svc li[data-s='run'] i { background: var(--mut); animation: pulse 900ms ease-in-out infinite; }
  .svc li[data-s='up'] i { background: var(--st-great); }
  .svc li[data-s='down'] i { background: var(--st-bad); }
  @keyframes pulse { 50% { opacity: 0.3; } }
  .dns { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; padding-top: 10px; border-top: 1px solid var(--line); }
  .ans { list-style: none; padding: 0; margin-top: 6px; display: flex; flex-direction: column; gap: 3px; font-size: 12px; word-break: break-all; }
  .danger { background: var(--st-bad); color: #fff; box-shadow: none; }
  @media (max-width: 1100px) { .grid { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 600px) { .regions li { grid-template-columns: 120px 1fr 56px; } .dns { grid-template-columns: minmax(0, 1fr); } }
</style>
