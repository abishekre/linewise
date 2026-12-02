<script lang="ts">
  import Icon from './Icon.svelte';
  let { cmd, hint = '' }: { cmd: string; hint?: string } = $props();
  let copied = $state(false);
  let t: ReturnType<typeof setTimeout>;
  async function copy() {
    try {
      await navigator.clipboard.writeText(cmd);
    } catch {
      const r = document.createRange();
      r.selectNodeContents(code);
      getSelection()?.removeAllRanges();
      getSelection()?.addRange(r);
    }
    copied = true;
    clearTimeout(t);
    t = setTimeout(() => (copied = false), 1600);
  }
  let code: HTMLElement;
</script>

<div class="cmd">
  <code bind:this={code}>{cmd}</code>
  <button type="button" class="btn sm" onclick={copy} aria-live="polite">
    <span class="swap" class:on={copied}>
      <span class="a"><Icon name="copy" size={16} /> Copy</span>
      <span class="b"><Icon name="check" size={16} /> Copied</span>
    </span>
  </button>
</div>
{#if hint}<p class="small muted hint">{hint}</p>{/if}

<style>
  .cmd {
    display: flex; align-items: center; gap: 10px;
    background: var(--bg); border: 1px solid var(--line); border-radius: var(--r2);
    padding: 6px 6px 6px 14px;
  }
  code { flex: 1; min-width: 0; font: 12.5px/1.5 var(--mono); color: var(--fg-2); overflow-x: auto; white-space: nowrap; scrollbar-width: thin; padding: 6px 0; }
  .swap { display: grid; }
  .swap > span { grid-area: 1 / 1; display: inline-flex; align-items: center; gap: 6px; transition: opacity 160ms ease, filter 160ms ease, transform 160ms var(--ease-out); }
  .swap .b { opacity: 0; filter: blur(2px); transform: scale(0.96); }
  .swap.on .a { opacity: 0; filter: blur(2px); transform: scale(0.96); }
  .swap.on .b { opacity: 1; filter: none; transform: none; }
  .hint { margin-top: 8px; }
</style>
