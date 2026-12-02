<script lang="ts" generics="T extends string">
  // Segmented control with a sliding thumb. The thumb moves (transform only); text colours swap underneath.
  let { options, value = $bindable(), label }: { options: { value: T; label: string }[]; value: T; label: string } = $props();
  let idx = $derived(Math.max(0, options.findIndex((o) => o.value === value)));
</script>

<div class="seg" role="radiogroup" aria-label={label} style="--n:{options.length}; --i:{idx}">
  <span class="thumb" aria-hidden="true"></span>
  {#each options as o (o.value)}
    <button type="button" role="radio" aria-checked={o.value === value} class:on={o.value === value} onclick={() => (value = o.value)}>{o.label}</button>
  {/each}
</div>

<style>
  .seg {
    position: relative; display: grid; grid-template-columns: repeat(var(--n), 1fr);
    background: var(--bg); border: 1px solid var(--line); border-radius: 10px; padding: 3px; isolation: isolate;
  }
  .thumb {
    position: absolute; z-index: -1; top: 3px; bottom: 3px; left: 3px;
    width: calc((100% - 6px) / var(--n));
    transform: translateX(calc(var(--i) * 100%));
    background: var(--bg-3); border-radius: 7px; box-shadow: inset 0 0 0 1px var(--line-2);
    transition: transform 220ms var(--ease-out);
  }
  button {
    appearance: none; border: 0; background: none; cursor: pointer;
    height: 32px; padding: 0 12px; border-radius: 7px;
    font: 500 13px/1 var(--sans); color: var(--mut);
    transition: color 150ms ease;
    white-space: nowrap;
  }
  button.on { color: var(--fg); }
  @media (max-width: 420px) {
    button { height: auto; min-height: 34px; padding: 6px 6px; font-size: 12.5px; line-height: 1.15; white-space: normal; text-wrap: balance; }
  }
  button:active { transform: scale(0.97); }
</style>
