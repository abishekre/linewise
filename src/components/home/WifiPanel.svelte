<script lang="ts">
  import Icon from '../ui/Icon.svelte';
  import Grade from '../ui/Grade.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import CopyCommand from '../ui/CopyCommand.svelte';
  import { WIFI_COMMANDS, channelAdvice, signalQuality, type WifiScan } from '../../lib/parsers/wifi';
  import { detectPaste, ingestAny, ingestWifi, readClipboard } from '../../lib/ingest';
  import { guessOs } from '../../lib/engine/meta';
  import { app, save } from '../../lib/store.svelte';

  type Os = 'windows' | 'macos' | 'linux' | 'phone';
  const g = typeof window !== 'undefined' ? guessOs() : 'windows';
  let os = $state<Os>(g === 'android' || g === 'ios' ? 'phone' : g);
  let text = $state('');
  let blocker = $state<string | null>(null);
  let failed = $state(false);

  const scan = $derived(app.wifi);
  const link = $derived(scan?.link ?? null);
  const q = $derived(signalQuality(link?.rssi));
  const advice = $derived(scan ? channelAdvice(scan) : []);

  async function analyse() {
    failed = false;
    blocker = null;
    // The one-shot bundle also carries the device list: take both.
    const d = detectPaste(text);
    if (d.arp && d.wifi) {
      await ingestAny(text);
      text = '';
      return;
    }
    const r = ingestWifi(d.wifi ?? text);
    if (r.ok) text = '';
    else if (r.blocker) blocker = r.blocker;
    else failed = true;
  }
  let clipFail = $state(false);
  async function fromClipboard() {
    clipFail = false;
    const t = await readClipboard();
    if (!t) return void (clipFail = true);
    text = t;
    await analyse();
  }

  // Manual entry for phones (Android shows this under Wi-Fi → network details).
  let mBand = $state<'2.4' | '5'>('5');
  let mBars = $state('3');
  let mSpeed = $state<number | null>(null);
  function saveManual() {
    const rssi = { '1': -82, '2': -74, '3': -64, '4': -52 }[mBars] ?? -65;
    const s: WifiScan = { os: 'unknown', link: { band: mBand, rssi, rxRate: mSpeed ?? undefined }, neighbors: [] };
    app.wifi = s;
    app.wifiAt = Date.now();
    save();
  }
  const bars = (rssi?: number) => (rssi == null ? 0 : rssi >= -55 ? 4 : rssi >= -65 ? 3 : rssi >= -72 ? 2 : rssi >= -80 ? 1 : 0);
</script>

<div class="grid">
  <section class="panel pad stack gap-3">
    <div class="stack gap-1">
      <h2 class="h2">1 · Run this on the device you want to check</h2>
      <p class="small muted">Read-only. It prints what your computer already knows about the Wi-Fi around it.</p>
    </div>
    <Segmented label="Operating system" bind:value={os} options={[{ value: 'windows', label: 'Windows' }, { value: 'macos', label: 'macOS' }, { value: 'linux', label: 'Linux' }, { value: 'phone', label: 'Phone' }]} />

    {#if os === 'phone'}
      <div class="stack gap-2">
        <p class="small">Phones don't let any website or command read Wi-Fi details. On <b>Android</b>: Settings → Wi-Fi → tap your network (sometimes under "Advanced") to see frequency, signal and link speed. On <b>iPhone</b>, only the bars at the top are available.</p>
        <div class="manual">
          <label class="field"><span>Band</span>
            <select class="select" bind:value={mBand}><option value="2.4">2.4 GHz</option><option value="5">5 GHz</option></select>
          </label>
          <label class="field"><span>Signal bars</span>
            <select class="select" bind:value={mBars}><option value="4">4 (full)</option><option value="3">3</option><option value="2">2</option><option value="1">1</option></select>
          </label>
          <label class="field"><span>Link speed (Mbps, optional)</span><input class="input num" type="number" inputmode="numeric" bind:value={mSpeed} placeholder="e.g. 433" /></label>
        </div>
        <button class="btn primary" onclick={saveManual}>Diagnose</button>
      </div>
    {:else}
      <CopyCommand cmd={WIFI_COMMANDS[os]} hint={os === 'windows' ? 'Open PowerShell (Win + X → Terminal), paste, press Enter. Windows 11 may ask you to turn on Location first; we explain if so.' : os === 'macos' ? 'Open Terminal (⌘ Space → "Terminal"), paste, press Enter. Takes a few seconds.' : 'Needs NetworkManager (most desktop distros).'} />
      <div class="stack gap-2">
        <h2 class="h2">2 · Paste the output</h2>
        <textarea class="textarea" bind:value={text} placeholder="Paste everything the command printed…" spellcheck="false" aria-label="Command output"></textarea>
        <div class="row">
          <button class="btn primary" onclick={analyse} disabled={!text.trim()}>Diagnose</button>
          <button class="btn" onclick={fromClipboard}><Icon name="copy" size={16} /> Paste from clipboard</button>
          <span class="small muted">Parsed in your browser. Nothing is uploaded.</span>
          {#if clipFail}<span class="small muted fade-in">Your browser blocked clipboard access. Paste into the box instead (Ctrl+V).</span>{/if}
        </div>
        {#if blocker}<p class="warn small fade-in"><Icon name="alert" size={16} /> {blocker}</p>{/if}
        {#if failed}<p class="warn small fade-in"><Icon name="alert" size={16} /> Couldn't find Wi-Fi details in that text. Make sure you copied all of the output (English system language works best).</p>{/if}
      </div>
    {/if}
  </section>

  <section class="stack gap-3">
    {#if link}
      <div class="panel pad stack gap-3 fade-in">
        <div class="row between">
          <div>
            <p class="eyebrow">Connected to</p>
            <p class="h2" style="margin-top:4px">{link.ssid || 'Your network'}</p>
          </div>
          <Grade level={q.level} label={q.label} />
        </div>
        <div class="sig">
          <span class="meter" aria-hidden="true">{#each [1, 2, 3, 4] as b}<i class:on={bars(link.rssi) >= b} style="height:{6 + b * 5}px"></i>{/each}</span>
          <div><span class="num big">{link.rssi ?? '—'}</span><span class="muted num"> dBm</span>{#if link.signalPct != null}<span class="muted small num"> · {link.signalPct}%</span>{/if}</div>
        </div>
        <p class="small">{q.text}</p>
        <dl class="kv">
          <dt>Band</dt><dd>{link.band ? `${link.band} GHz` : '—'}</dd>
          <dt>Channel</dt><dd>{link.channel ?? '—'}{link.width ? ` · ${link.width} MHz wide` : ''}</dd>
          <dt>Wi-Fi standard</dt><dd>{link.standard ?? '—'}</dd>
          <dt>Link rate</dt><dd>{link.rxRate ? `${link.rxRate} Mbps` : '—'}{link.txRate ? ` ↓ · ${link.txRate} Mbps ↑` : ''}</dd>
          {#if link.noise}<dt>Noise / SNR</dt><dd>{link.noise} dBm · {link.rssi! - link.noise} dB</dd>{/if}
          <dt>Security</dt><dd>{link.security ?? '—'}</dd>
          {#if link.bssid}<dt>Router radio (BSSID)</dt><dd>{link.bssid}</dd>{/if}
        </dl>
        {#if link.rxRate}
          <p class="small muted">Real-world throughput is roughly half the link rate, so about <b class="num">{Math.round(link.rxRate * 0.55)} Mbps</b> is the most this Wi-Fi link can carry right now.</p>
        {/if}
        {#if link.security && /WEP|TKIP|Open/i.test(link.security)}
          <p class="warn small"><Icon name="shield" size={16} /> {link.security} is outdated or unencrypted. Switch the router to WPA2-AES or WPA3.</p>
        {/if}
      </div>
    {/if}

    {#if advice.length}
      <div class="panel pad stack gap-2 fade-in">
        <h2 class="h2">Channel congestion</h2>
        <p class="small muted">{scan?.neighbors.length ?? 0} other networks heard nearby. Fewer neighbours on your channel means less waiting for airtime.</p>
        {#each advice as c}
          {@const max = Math.max(1, ...c.loads.map((l) => l.load))}
          <div class="chan">
            <p class="h3">{c.band} GHz</p>
            <ul class="cbars">
              {#each c.loads as l}
                <li class:cur={l.channel === c.current} class:best={l.channel === c.best}>
                  <span class="cbar"><i style="transform:scaleY({Math.max(0.04, l.load / max)})"></i></span>
                  <span class="num small">{l.channel}</span>
                </li>
              {/each}
            </ul>
            <p class="small">{c.text}</p>
          </div>
        {/each}
        <p class="small muted">Bar height is weighted congestion: louder neighbours count more. Outline: your channel. Solid: our pick.</p>
      </div>
    {/if}

    {#if !link && !advice.length}
      <div class="panel pad empty">
        <Icon name="wifi" size={28} />
        <p class="h3">Paste the command output to see your signal, band, channel and neighbours.</p>
        <p class="small muted">What you'll learn: whether Wi-Fi or your ISP is the bottleneck, which band and channel to use, and whether a mesh or extender would help.</p>
      </div>
    {/if}

    <div class="panel pad stack gap-2">
      <h2 class="h2">2.4 GHz or 5 GHz?</h2>
      <div class="bands">
        <div><p class="h3">2.4 GHz</p><p class="small muted">Reaches further and through walls, but slower and crowded (only 3 clean channels). Best for smart plugs, cameras, speakers and far-away rooms.</p></div>
        <div><p class="h3">5 GHz</p><p class="small muted">2–4× faster, far less interference, shorter range. Best for TVs, laptops, consoles and phones in the same or next room.</p></div>
        <div><p class="h3">6 GHz (Wi-Fi 6E/7)</p><p class="small muted">Fastest and emptiest, shortest range. Only newer phones and laptops support it.</p></div>
      </div>
      <a class="small" href="#/home/devices">See which of your devices should use which band →</a>
    </div>
  </section>
</div>

<style>
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; align-items: start; }
  .manual { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px; }
  .warn { display: flex; gap: 8px; align-items: flex-start; padding: 10px 12px; border-radius: var(--r2); background: color-mix(in oklab, var(--st-ok) 10%, transparent); box-shadow: inset 3px 0 0 var(--st-ok); }
  .warn :global(svg) { flex: none; margin-top: 2px; }
  .sig { display: flex; align-items: flex-end; gap: 14px; }
  .meter { display: flex; align-items: flex-end; gap: 3px; height: 28px; }
  .meter i { width: 6px; border-radius: 2px; background: var(--line-2); transition: background-color 200ms ease; }
  .meter i.on { background: var(--fg); }
  .big { font-size: 40px; letter-spacing: -0.04em; line-height: 1; }
  .chan { padding: 14px 0; border-top: 1px solid var(--line); }
  .cbars { list-style: none; padding: 0; display: flex; gap: 10px; align-items: flex-end; margin: 12px 0; height: 84px; }
  .cbars li { display: flex; flex-direction: column; align-items: center; gap: 6px; flex: 1; max-width: 54px; }
  .cbar { width: 100%; height: 60px; display: flex; align-items: flex-end; border-radius: 4px; background: var(--bg-3); overflow: hidden; }
  .cbar i { display: block; width: 100%; height: 100%; background: var(--faint); transform-origin: bottom; transition: transform 300ms var(--ease-out); border-radius: 4px 4px 0 0; }
  .cbars li.cur .cbar { box-shadow: inset 0 0 0 2px var(--fg); }
  .cbars li.best .cbar i { background: var(--down); }
  .empty { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; color: var(--fg-2); }
  .bands { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px; }
  .bands .h3 { margin-bottom: 4px; }
  @media (max-width: 1100px) { .grid { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 600px) { .manual, .bands { grid-template-columns: minmax(0, 1fr); } }
</style>
