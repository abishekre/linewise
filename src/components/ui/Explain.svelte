<script lang="ts">
  // A small "?" that opens a two-line explanation, anchored to the trigger.
  // Click or tap to open; click outside or Escape to close. Works with keyboard and screen readers.
  import { GLOSSARY, type GlossaryKey } from '../../data/glossary';

  let { k, label = '' }: { k: GlossaryKey; label?: string } = $props();
  let open = $state(false);
  let flip = $state(false);
  let el: HTMLSpanElement;
  const id = `ex-${Math.random().toString(36).slice(2, 8)}`;

  $effect(() => {
    if (!open) return;
    const off = (e: Event) => {
      if (!el.contains(e.target as Node)) open = false;
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (open = false);
    addEventListener('pointerdown', off);
    addEventListener('keydown', esc);
    return () => {
      removeEventListener('pointerdown', off);
      removeEventListener('keydown', esc);
    };
  });
</script>

<span class="ex" bind:this={el}>
  <button type="button" class="q" aria-expanded={open} aria-controls={id} aria-label="What is {label || k}?" onclick={(e) => { e.stopPropagation(); if (!open) flip = el.getBoundingClientRect().left + 272 > innerWidth - 8; open = !open; }}>?</button>
  {#if open}
    <span class="bubble" class:flip id={id} role="note">{GLOSSARY[k]}</span>
  {/if}
</span>

<style>
  .ex { position: relative; display: inline-flex; vertical-align: middle; }
  .q {
    width: 16px; height: 16px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
    display: inline-grid; place-items: center; font: 600 10px/1 var(--sans); color: var(--mut);
    background: transparent; box-shadow: inset 0 0 0 1px var(--line-2);
    transition: color 150ms ease, box-shadow 150ms ease, transform 160ms var(--ease-out);
  }
  .q::after { content: ''; position: absolute; inset: -10px; } /* bigger tap target */
  .q:active { transform: scale(0.92); }
  .q[aria-expanded='true'] { color: var(--fg); box-shadow: inset 0 0 0 1px var(--fg-2); }
  @media (hover: hover) and (pointer: fine) { .q:hover { color: var(--fg); } }
  .bubble {
    position: absolute; z-index: 20; top: calc(100% + 8px); left: -8px; width: min(260px, 70vw);
    padding: 10px 12px; border-radius: 10px; font: 400 13px/1.45 var(--sans); color: var(--fg-2);
    text-transform: none; letter-spacing: 0; white-space: normal;
    background: var(--bg-3); box-shadow: inset 0 0 0 1px var(--line-2), 0 10px 24px rgb(0 0 0 / 0.25);
    transform-origin: 14px 0; animation: pop 160ms var(--ease-out) both;
  }
  .bubble.flip { left: auto; right: -8px; transform-origin: calc(100% - 14px) 0; }
  @keyframes pop { from { opacity: 0; transform: scale(0.96) translateY(-2px); } }
  @media (prefers-reduced-motion: reduce) { .bubble { animation: none; } }
</style>
