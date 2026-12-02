<script lang="ts">
  import Segmented from '../ui/Segmented.svelte';
  import WifiPanel from '../home/WifiPanel.svelte';
  import DevicesPanel from '../home/DevicesPanel.svelte';
  import RoomsPanel from '../home/RoomsPanel.svelte';
  import CopyCommand from '../ui/CopyCommand.svelte';
  import Icon from '../ui/Icon.svelte';
  import { ONE_SHOT, ingestAny, readClipboard, type Os } from '../../lib/ingest';
  import { guessOs } from '../../lib/engine/meta';

  const g = typeof window !== 'undefined' ? guessOs() : 'windows';
  const isPhone = g === 'android' || g === 'ios';
  let os = $state<Os>(g === 'macos' || g === 'linux' ? g : 'windows');
  let oneMsg = $state('');
  let oneBusy = $state(false);
  async function pasteOne() {
    oneBusy = true;
    oneMsg = '';
    const t = await readClipboard();
    if (!t) {
      oneBusy = false;
      oneMsg = 'Your browser blocked clipboard access. Paste anywhere on this page with Ctrl+V instead.';
      return;
    }
    const r = await ingestAny(t);
    oneBusy = false;
    if (!r) return void (oneMsg = "That doesn't look like the command's output. Run the command, then try again.");
    oneMsg = r.summary;
    tab = r.go.endsWith('devices') ? 'devices' : 'wifi';
  }

  const initial = (typeof location !== 'undefined' ? location.hash.split('/')[2] : '') as 'wifi' | 'devices' | 'rooms';
  let tab = $state<'wifi' | 'devices' | 'rooms'>(['wifi', 'devices', 'rooms'].includes(initial) ? initial : 'wifi');
  $effect(() => {
    history.replaceState(null, '', `#/home/${tab}`);
  });
</script>

<header class="stack gap-1">
  <p class="eyebrow">Home network</p>
  <h1 class="h1">Your Wi-Fi, your router, your devices</h1>
  <p class="lede">Browsers aren't allowed to look inside your home network, so this works with a copy-paste: run one read-only command, paste the result, and get a diagnosis. Nothing leaves your device.</p>
</header>

{#if !isPhone}
  <section class="panel pad oneshot">
    <div class="stack gap-1">
      <p class="eyebrow">Quickest way</p>
      <h2 class="h3">Check Wi-Fi and every device in one go</h2>
      <p class="small muted">One read-only command collects both and copies the result. Then press the button below (or paste anywhere on this page).</p>
    </div>
    <div class="row osrow">
      <Segmented label="Your computer" bind:value={os} options={[{ value: 'windows', label: 'Windows' }, { value: 'macos', label: 'macOS' }, { value: 'linux', label: 'Linux' }]} />
    </div>
    <CopyCommand cmd={ONE_SHOT[os]} hint={os === 'windows' ? 'Open PowerShell (Win + X → Terminal), paste, press Enter.' : 'Open Terminal, paste, press Enter.'} />
    <div class="row">
      <button class="btn primary" onclick={pasteOne} disabled={oneBusy}><Icon name="copy" size={16} /> {oneBusy ? 'Reading…' : 'Paste the result'}</button>
      {#if oneMsg}<span class="small fade-in" role="status">{oneMsg}</span>{/if}
    </div>
  </section>
{/if}

<div class="tabs">
  <Segmented label="Home network section" bind:value={tab} options={[{ value: 'wifi', label: 'Wi-Fi doctor' }, { value: 'devices', label: 'Devices & router' }, { value: 'rooms', label: 'Rooms & compare' }]} />
</div>

{#key tab}
  <div class="fade-in">
    {#if tab === 'wifi'}<WifiPanel />{:else if tab === 'devices'}<DevicesPanel />{:else}<RoomsPanel />{/if}
  </div>
{/key}

<style>
  header { margin-bottom: 22px; }
  .oneshot { display: flex; flex-direction: column; gap: 14px; margin-bottom: 22px; }
  .osrow { max-width: 360px; }
  .tabs { max-width: 520px; margin-bottom: 18px; }
</style>
