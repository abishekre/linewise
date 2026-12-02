<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import CopyCommand from '../ui/CopyCommand.svelte';
  import { ARP_COMMANDS, sweepCommand } from '../../lib/parsers/arp';
  import { detectPaste, ingestAny, ingestArp, readClipboard } from '../../lib/ingest';
  import { CLASS_LIMITS, GENERIC_ROUTER, identifyRouter } from '../../data/routers';
  import { DEVICE_TYPES } from '../../data/devices';
  import { guessOs } from '../../lib/engine/meta';
  import { app, save } from '../../lib/store.svelte';

  type Os = 'windows' | 'macos' | 'linux';
  const g = typeof window !== 'undefined' ? guessOs() : 'windows';
  let os = $state<Os>(g === 'macos' || g === 'linux' ? g : 'windows');
  const onPhone = g === 'android' || g === 'ios';
  let text = $state('');
  let busy = $state(false);
  let failed = $state(false);
  let sweep = $state(false);
  let subnet = $state('192.168.1');

  const devices = $derived(app.lan);
  const gw = $derived(devices.find((d) => d.isGateway));
  const router = $derived(identifyRouter(gw?.vendor ?? null, app.meta?.isp, gw?.ip) ?? GENERIC_ROUTER);
  const limits = $derived(CLASS_LIMITS[router.cls]);
  const declared = $derived(app.devices.reduce((s, d) => s + d.count, 0));
  const count = $derived(Math.max(devices.filter((d) => !d.isGateway).length + 1, declared));
  const ratio = $derived(Math.min(1.2, count / limits.comfortable));

  async function analyse() {
    busy = true;
    failed = false;
    const d = detectPaste(text);
    if (d.arp && d.wifi) {
      await ingestAny(text);
      busy = false;
      text = '';
      return;
    }
    const r = await ingestArp(d.arp ?? text);
    busy = false;
    if (!r.ok) return void (failed = true);
    if (r.subnet) subnet = r.subnet;
    text = '';
  }
  let clipFail = $state(false);
  async function fromClipboard() {
    clipFail = false;
    const t = await readClipboard();
    if (!t) return void (clipFail = true);
    text = t;
    await analyse();
  }

  const kindLabel = (k?: string) => (k && DEVICE_TYPES[k]?.label) || (k === 'network' ? 'Network gear' : k === 'printer' ? 'Printer' : 'Unknown');
  const kindIcon = (k?: string) => (k && DEVICE_TYPES[k]?.icon) || (k === 'network' ? 'router' : k === 'printer' ? 'printer' : 'unknown');
  const band = (k?: string) => (k && DEVICE_TYPES[k]) || null;
  const bandText = { '2.4': '2.4 GHz', '5': '5 GHz', wired: 'Ethernet', auto: 'Auto (band steering)' };
  const masked = (mac: string) => (mac ? mac.slice(0, 8) + ':••:••:••' : '');
</script>

<div class="grid">
  <section class="panel pad stack gap-3">
    <div class="stack gap-1">
      <h2 class="h2">List what's on your network</h2>
      {#if onPhone}<p class="phonenote small"><Icon name="info" size={15} /> <span>Phones can't list other devices. Do this part on a laptop or PC on the same Wi-Fi; the result is saved there.</span></p>{/if}
      <p class="small muted">Run on a computer connected to your home Wi-Fi or router. It lists devices your computer has recently seen.</p>
    </div>
    <Segmented label="Operating system" bind:value={os} options={[{ value: 'windows', label: 'Windows' }, { value: 'macos', label: 'macOS' }, { value: 'linux', label: 'Linux' }]} />
    <CopyCommand cmd={sweep ? sweepCommand(os, subnet) : ARP_COMMANDS[os]} />
    <label class="sweep">
      <input type="checkbox" bind:checked={sweep} />
      <span class="small">Find sleeping devices too <span class="muted">(pings every address once first; takes ~10 s)</span></span>
    </label>
    {#if sweep}
      <label class="field fade-in" style="max-width:220px"><span>Your network starts with</span><input class="input num" bind:value={subnet} /></label>
    {/if}
    <div class="stack gap-2">
      <h3 class="h3">Then paste what it printed</h3>
      <textarea class="textarea" bind:value={text} placeholder={'Interface: 192.168.1.5 --- 0x9\n  Internet Address      Physical Address      Type\n  192.168.1.1           a4-2b-b0-..           dynamic'} spellcheck="false" aria-label="Command output"></textarea>
      <div class="row">
        <button class="btn primary" onclick={analyse} disabled={!text.trim() || busy}>{busy ? 'Identifying…' : 'Identify devices'}</button>
        <button class="btn" onclick={fromClipboard} disabled={busy}><Icon name="copy" size={16} /> Paste from clipboard</button>
        <span class="small muted">Makers are looked up from the public IEEE registry. Nothing is uploaded.</span>
        {#if clipFail}<span class="small muted fade-in">Your browser blocked clipboard access. Paste into the box instead (Ctrl+V).</span>{/if}
      </div>
      {#if failed}<p class="warn small fade-in"><Icon name="alert" size={16} /> No devices found in that text. Copy the whole output, including the lines with addresses.</p>{/if}
    </div>
  </section>

  <section class="stack gap-3">
    <div class="panel pad stack gap-2">
      <p class="label">Your router</p>
      <div class="row between">
        <p class="h2">{gw ? router.name : 'Not identified yet'}</p>
        {#if gw?.vendor}<span class="chip">{gw.vendor}</span>{/if}
      </div>
      {#if gw}
        <p class="small muted">Gateway {gw.ip} · {limits.label}{router.notes ? `. ${router.notes}` : ''}</p>
      {:else}
        <p class="small muted">Paste the device list and we'll work out who made your router from its hardware address.</p>
      {/if}

      <div class="load">
        <div class="row between small"><span>Devices vs comfortable limit</span><span class="num">{count} / ~{limits.comfortable}</span></div>
        <div class="gauge" data-over={ratio >= 1}><i style="transform:scaleX({Math.min(1, ratio)})"></i></div>
        <p class="small muted">{limits.text} On paper: {limits.paper}. {ratio >= 1 ? 'You are past the comfortable range: move fixed devices to cables or add a Wi-Fi 6 / mesh system.' : 'You have room to grow.'}</p>
      </div>
      {#if router.adminUrls.length || router.app}
        <div class="row admin">
          {#each router.adminUrls as u}<a class="btn sm" href={u} target="_blank" rel="noopener">Open {u.replace(/^https?:\/\//, '')}</a>{/each}
          {#if router.app}<span class="small muted">or {router.app}</span>{/if}
        </div>
      {/if}
    </div>

    {#if devices.length}
      <div class="panel pad fade-in">
        <div class="row between"><h2 class="h2">{devices.length} devices seen</h2><span class="small muted">{app.lanAt ? new Date(app.lanAt).toLocaleString() : ''}</span></div>
        <ul class="devs">
          {#each devices as d (d.ip)}
            {@const b = band(d.kind)}
            <li>
              <span class="ic" class:gw={d.isGateway}><Icon name={d.isGateway ? 'router' : kindIcon(d.kind)} size={18} /></span>
              <div class="info">
                <input class="name" bind:value={d.name} onchange={save} placeholder={d.isGateway ? 'Router' : d.vendor ?? (d.randomized ? 'Private address' : 'Unknown')} aria-label="Name for {d.ip}" />
                <span class="small muted mono">{d.ip}{d.mac ? ` · ${masked(d.mac)}` : ''}{d.vendor && d.name ? ` · ${d.vendor}` : ''}</span>
              </div>
              {#if !d.isGateway}
                <select class="select kind" bind:value={d.kind} onchange={save} aria-label="Device type">
                  {#each Object.values(DEVICE_TYPES) as t}<option value={t.key}>{t.label}</option>{/each}
                  <option value="printer">Printer</option><option value="network">Network gear</option><option value="unknown">Unknown</option>
                </select>
                <span class="band" title={b?.bandWhy ?? ''}>{b ? bandText[b.band] : '—'}</span>
              {:else}
                <span class="chip">Gateway</span><span></span>
              {/if}
            </li>
          {/each}
        </ul>
        <p class="small muted" style="margin-top:12px">Phones and laptops often use a <b>private (randomised) address</b> for privacy, so their maker can't be known. Rename them once and we'll remember.</p>
      </div>

      <div class="panel pad stack gap-2">
        <h2 class="h2">Put each device on the right band</h2>
        <ol class="steps">
          {#each router.bandSteps as s}<li class="small">{s}</li>{/each}
        </ol>
        <details>
          <summary class="small">Change the Wi-Fi channel</summary>
          <ol class="steps">{#each router.channelSteps as s}<li class="small">{s}</li>{/each}</ol>
        </details>
        <p class="small muted">Why not automatically? Changing router settings needs your router password, and no website should ever have that.</p>
      </div>
    {/if}
  </section>
</div>

<style>
  .phonenote { display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border-radius: var(--r2); border: 1px solid var(--line-2); color: var(--fg-2); margin-top: 6px; }
  .phonenote :global(svg) { flex: none; margin-top: 2px; }
  .grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); gap: 16px; align-items: start; }
  .sweep { display: flex; gap: 8px; align-items: center; cursor: pointer; }
  .sweep input { accent-color: var(--fg); width: 16px; height: 16px; }
  .warn { display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border-radius: var(--r2); background: color-mix(in oklab, var(--st-ok) 10%, transparent); box-shadow: inset 3px 0 0 var(--st-ok); }
  .load { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; padding-top: 14px; border-top: 1px solid var(--line); }
  .gauge { height: 8px; border-radius: 4px; background: var(--bg-3); overflow: hidden; }
  .gauge i { display: block; height: 100%; background: var(--st-great); transform-origin: left; transition: transform 400ms var(--ease-out); border-radius: 4px; }
  .gauge[data-over='true'] i { background: var(--st-poor); }
  .admin { margin-top: 6px; }
  .devs { list-style: none; padding: 0; margin-top: 10px; }
  .devs li { display: grid; grid-template-columns: auto 1fr 150px 110px; gap: 12px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); }
  .ic { width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; background: var(--bg-3); color: var(--fg-2); }
  .ic.gw { background: var(--acc-soft); color: var(--fg); }
  .info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .name { background: none; border: 0; padding: 0; font-weight: 500; font-size: 14px; border-bottom: 1px dashed transparent; width: 100%; }
  .name:focus { outline: none; border-bottom-color: var(--line-2); }
  .name::placeholder { color: var(--fg); opacity: 1; }
  .info .mono { font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .kind { height: 32px; font-size: 13px; }
  .band { font: 500 12px/1 var(--mono); color: var(--fg-2); text-align: right; cursor: help; }
  .steps { padding-left: 20px; display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
  details summary { cursor: pointer; color: var(--fg-2); margin-top: 6px; }
  @media (max-width: 1100px) { .grid { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 600px) { .devs li { grid-template-columns: auto 1fr; } .kind { grid-column: 2; } .band { grid-column: 2; text-align: left; } }
</style>
