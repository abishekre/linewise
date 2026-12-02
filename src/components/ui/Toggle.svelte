<script lang="ts">
  // A settings row: title, one line of explanation, and a switch. The whole row is the target.
  let { checked = $bindable(), label, sub = '', onchange }: { checked: boolean; label: string; sub?: string; onchange?: () => void } = $props();
</script>

<button type="button" class="trow" role="switch" aria-checked={checked} onclick={() => { checked = !checked; onchange?.(); }}>
  <span class="txt"><span class="l">{label}</span>{#if sub}<span class="s">{sub}</span>{/if}</span>
  <span class="sw" class:on={checked} aria-hidden="true"><i></i></span>
</button>

<style>
  .trow {
    display: flex; align-items: center; justify-content: space-between; gap: 16px; width: 100%;
    min-height: 56px; padding: 10px 2px; background: none; border: 0; text-align: left; cursor: pointer; color: var(--fg);
    -webkit-tap-highlight-color: transparent;
  }
  .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .l { font: 500 15px/1.3 var(--sans); }
  .s { font: 400 13px/1.4 var(--sans); color: var(--mut); text-wrap: pretty; }
  .sw { flex: none; width: 40px; height: 24px; border-radius: 999px; background: var(--bg-3); box-shadow: inset 0 0 0 1px var(--line-2); position: relative; transition: background-color 180ms ease; }
  .sw i { position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--mut); transition: transform 200ms var(--ease-out), background-color 180ms ease; }
  .sw.on { background: var(--fg); box-shadow: none; }
  .sw.on i { transform: translateX(16px); background: var(--bg); }
</style>
