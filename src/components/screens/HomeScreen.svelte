<script lang="ts">
  import Segmented from '../ui/Segmented.svelte';
  import WifiPanel from '../home/WifiPanel.svelte';
  import DevicesPanel from '../home/DevicesPanel.svelte';
  import RoomsPanel from '../home/RoomsPanel.svelte';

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
  .tabs { max-width: 520px; margin-bottom: 18px; }
</style>
