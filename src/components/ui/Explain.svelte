<script lang="ts">
  // A small "?" that explains one term in two plain lines.
  // Desktop: a popover measured from the trigger and clamped inside the viewport (it flips above
  // when there's no room below). Phones: a bottom sheet, which can never land off-screen.
  // Both are moved to <body> so no transformed or clipped ancestor can trap or cut them.
  import { GLOSSARY, type GlossaryKey } from '../../data/glossary';

  let { k, label = '' }: { k: GlossaryKey; label?: string } = $props();
  let open = $state(false);
  let sheet = $state(false);
  let btn: HTMLButtonElement;
  let bubble = $state<HTMLElement>();
  let pos = $state({ left: 0, top: 0, above: false, ready: false });
  const id = `ex-${Math.random().toString(36).slice(2, 8)}`;
  const title = $derived((label || k).replace(/^the /, '').replace(/^./, (c) => c.toUpperCase()));

  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }

  function place() {
    if (!bubble) return;
    const r = btn.getBoundingClientRect();
    const M = 12;
    const w = bubble.offsetWidth;
    const h = bubble.offsetHeight;
    const left = Math.min(Math.max(M, r.left - 12), innerWidth - w - M);
    const roomBelow = innerHeight - r.bottom - 8 - M;
    const above = roomBelow < h && r.top - 8 - h > M;
    pos = { left, top: above ? r.top - 8 - h : r.bottom + 8, above, ready: true };
  }

  function toggle(e: MouseEvent) {
    e.stopPropagation();
    sheet = matchMedia('(max-width: 600px)').matches;
    pos.ready = false;
    open = !open;
  }

  $effect(() => {
    if (open && !sheet && bubble) place();
  });

  $effect(() => {
    if (!open) return;
    const close = () => (open = false);
    const off = (e: Event) => {
      const t = e.target as Node;
      if (!btn.contains(t) && !bubble?.contains(t)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        btn.focus();
      }
    };
    addEventListener('pointerdown', off);
    addEventListener('keydown', esc);
    if (!sheet) {
      addEventListener('scroll', close, { passive: true, capture: true });
      addEventListener('resize', close);
    }
    return () => {
      removeEventListener('pointerdown', off);
      removeEventListener('keydown', esc);
      removeEventListener('scroll', close, { capture: true });
      removeEventListener('resize', close);
    };
  });
</script>

<button bind:this={btn} type="button" class="q" aria-expanded={open} aria-controls={id} aria-label="What is {label || k}?" onclick={toggle}>?</button>

{#if open}
  {#if sheet}
    <div use:portal class="ex-layer">
      <div class="scrim" role="presentation" onclick={() => (open = false)}></div>
      <div bind:this={bubble} class="sheet" id={id} role="dialog" aria-label={title}>
        <p class="t">{title}</p>
        <p class="b">{GLOSSARY[k]}</p>
        <button type="button" class="btn ok" onclick={() => (open = false)}>Got it</button>
      </div>
    </div>
  {:else}
    <div use:portal bind:this={bubble} class="pop" class:above={pos.above} class:ready={pos.ready} id={id} role="note" style="left:{pos.left}px; top:{pos.top}px">
      {GLOSSARY[k]}
    </div>
  {/if}
{/if}

<style>
  .q {
    position: relative; flex: none;
    width: 18px; height: 18px; border-radius: 50%; border: 0; padding: 0; cursor: pointer;
    display: inline-grid; place-items: center; vertical-align: middle;
    font: 600 11px/1 var(--sans); color: var(--mut); text-transform: none; letter-spacing: 0;
    background: transparent; box-shadow: inset 0 0 0 1px var(--line-2);
    transition: color 150ms ease, box-shadow 150ms ease, transform 160ms var(--ease-out);
    -webkit-tap-highlight-color: transparent;
  }
  .q::after { content: ''; position: absolute; inset: -11px; } /* 40 px tap target */
  .q:active { transform: scale(0.92); }
  .q[aria-expanded='true'] { color: var(--fg); box-shadow: inset 0 0 0 1px var(--fg-2); }
  @media (hover: hover) and (pointer: fine) { .q:hover { color: var(--fg); box-shadow: inset 0 0 0 1px var(--faint); } }

  .pop {
    position: fixed; z-index: 50; width: min(280px, calc(100vw - 24px));
    padding: 10px 12px; border-radius: 10px;
    font: 400 13px/1.45 var(--sans); color: var(--fg-2);
    background: var(--bg-3); box-shadow: inset 0 0 0 1px var(--line-2), 0 10px 24px rgb(0 0 0 / 0.25);
    visibility: hidden;
  }
  .pop.ready { visibility: visible; animation: pop 150ms var(--ease-out) both; transform-origin: 18px 0; }
  .pop.above.ready { transform-origin: 18px 100%; }
  @keyframes pop { from { opacity: 0; transform: scale(0.97); } }

  .ex-layer { position: fixed; inset: 0; z-index: 60; }
  .scrim { position: absolute; inset: 0; background: rgb(0 0 0 / 0.4); animation: fadein 180ms ease both; }
  .sheet {
    position: absolute; left: 0; right: 0; bottom: 0;
    padding: 20px 20px calc(16px + env(safe-area-inset-bottom));
    border-radius: 16px 16px 0 0; background: var(--bg-2); box-shadow: inset 0 1px 0 var(--line-2);
    display: flex; flex-direction: column; gap: 8px;
    animation: up 260ms cubic-bezier(0.32, 0.72, 0, 1) both;
  }
  .sheet .t { font: 600 17px/1.3 var(--sans); color: var(--fg); }
  .sheet .b { font: 400 15px/1.5 var(--sans); color: var(--fg-2); text-wrap: pretty; }
  .sheet .ok { margin-top: 10px; height: 46px; }
  @keyframes up { from { transform: translateY(100%); } }
  @keyframes fadein { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .pop.ready, .sheet, .scrim { animation: none; } }
</style>
