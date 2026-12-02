<script lang="ts">
  // A thin instrument ring, not a speedometer: fills once to the score, number counts up with it.
  import { follow } from '../../lib/motion/follow';
  import type { Level } from '../../lib/analysis/grade';

  let { score, level, size = 112, label = 'Score' }: { score: number; level: Level; size?: number; label?: string } = $props();

  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = $state(0);
  const f = follow((v) => (shown = v), { reduce, smoothMs: 380 });
  $effect(() => {
    f.set(score);
  });
  $effect(() => () => f.destroy());

  const stroke = 5;
  const r = $derived((size - stroke) / 2 - 2);
  const c = $derived(2 * Math.PI * r);
</script>

<div class="ring" style="--size:{size}px" data-level={level} role="img" aria-label="{label}: {score} out of 100">
  <svg width={size} height={size} viewBox="0 0 {size} {size}" aria-hidden="true">
    <circle cx={size / 2} cy={size / 2} {r} class="track" stroke-width={stroke} />
    <circle
      cx={size / 2}
      cy={size / 2}
      {r}
      class="arc"
      stroke-width={stroke}
      stroke-dasharray={c}
      stroke-dashoffset={c * (1 - Math.min(100, shown) / 100)}
      transform="rotate(-90 {size / 2} {size / 2})"
    />
  </svg>
  <div class="v" aria-hidden="true">
    <span class="n num">{Math.round(shown)}</span>
    <span class="of num">/100</span>
  </div>
</div>

<style>
  .ring { position: relative; width: var(--size); height: var(--size); flex: none; }
  svg { display: block; }
  circle { fill: none; }
  .track { stroke: var(--line-2); }
  .arc { stroke: var(--c); stroke-linecap: round; }
  .v { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; }
  .n { font-size: calc(var(--size) * 0.32); font-weight: 500; letter-spacing: -0.05em; }
  .of { font-size: 11px; color: var(--mut); margin-top: 4px; }
  [data-level='great'] { --c: var(--st-great); }
  [data-level='good'] { --c: var(--st-good); }
  [data-level='ok'] { --c: var(--st-ok); }
  [data-level='poor'] { --c: var(--st-poor); }
  [data-level='bad'] { --c: var(--st-bad); }
</style>
