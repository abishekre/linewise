<script lang="ts">
  import { levelLabel, type Level } from '../../lib/analysis/grade';
  // Status is never colour alone: a glyph shape + a word carry the same meaning.
  let { level, label = undefined, compact = false }: { level: Level; label?: string; compact?: boolean } = $props();
  const glyph: Record<Level, string> = { great: '●', good: '●', ok: '◐', poor: '○', bad: '✕' };
</script>

<span class="grade" data-level={level} class:compact>
  <span class="g" aria-hidden="true">{glyph[level]}</span>
  {label ?? levelLabel[level]}
</span>

<style>
  .grade {
    display: inline-flex; align-items: center; gap: 6px;
    height: 24px; padding: 0 9px 0 7px; border-radius: 999px;
    font: 500 12px/1 var(--sans); color: var(--fg);
    background: color-mix(in oklab, var(--c) 14%, transparent);
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--c) 32%, transparent);
    white-space: nowrap;
  }
  .compact { height: 20px; font-size: 11px; padding: 0 7px 0 6px; }
  .g { color: var(--c); font-size: 9px; }
  [data-level='great'] { --c: var(--st-great); }
  [data-level='good'] { --c: var(--st-good); }
  [data-level='ok'] { --c: var(--st-ok); }
  [data-level='poor'] { --c: var(--st-poor); }
  [data-level='bad'] { --c: var(--st-bad); }
</style>
