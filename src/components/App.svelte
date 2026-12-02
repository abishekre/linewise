<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './ui/Icon.svelte';
  import TestScreen from './screens/TestScreen.svelte';
  import PlanScreen from './screens/PlanScreen.svelte';
  import HomeScreen from './screens/HomeScreen.svelte';
  import IspScreen from './screens/IspScreen.svelte';
  import ToolsScreen from './screens/ToolsScreen.svelte';
  import MoreScreen from './screens/MoreScreen.svelte';
  import { app, load, save } from '../lib/store.svelte';
  import { net, refreshMeta, run, running } from '../lib/runner.svelte';
  import { ingestAny } from '../lib/ingest';
  import { applyTheme } from '../lib/theme';

  // Everyday sections up front; the power tools live one step further in, under "More".
  const PRIMARY = [
    { id: 'test', label: 'Test', icon: 'pulse' },
    { id: 'isp', label: 'History', icon: 'chart' },
    { id: 'home', label: 'Home network', short: 'Home', icon: 'router' },
  ] as const;
  const SECONDARY = [
    { id: 'plan', label: 'Plan advisor', icon: 'sliders' },
    { id: 'tools', label: 'Toolbox', icon: 'tools' },
    { id: 'more', label: 'Settings & more', icon: 'layers' },
  ] as const;
  const ROUTES = [...PRIMARY, ...SECONDARY];
  type Route = (typeof ROUTES)[number]['id'];
  const TABS = [...PRIMARY, { id: 'more', label: 'More', icon: 'layers' }] as const;
  const KEYS: Route[] = ['test', 'isp', 'home', 'plan', 'tools'];

  const fromHash = (): Route => {
    const h = location.hash.replace(/^#\/?/, '').split('/')[0];
    return (ROUTES.find((r) => r.id === h)?.id ?? 'test') as Route;
  };
  let route = $state<Route>('test');
  let online = $state(true);
  // Plan and Toolbox sit under "More" on phones.
  const tabOf = (r: Route) => (r === 'plan' || r === 'tools' ? 'more' : r);
  let tabIdx = $derived(TABS.findIndex((t) => t.id === tabOf(route)));

  onMount(() => {
    route = fromHash();
    online = navigator.onLine;
    const onHash = () => {
      route = fromHash();
      window.scrollTo({ top: 0 });
    };
    addEventListener('hashchange', onHash);
    addEventListener('online', () => (online = true));
    addEventListener('offline', () => (online = false));
    load().then(() => applyTheme());
    refreshMeta().catch(() => {});
    // Re-identify the network when it changes (Android reports it) or when the user comes back.
    const recheck = () => refreshMeta().catch(() => {});
    const conn = (navigator as any).connection;
    conn?.addEventListener?.('change', recheck);
    addEventListener('online', recheck);
    const onVis = () => {
      if (!document.hidden && Date.now() - net.at > 15_000) recheck();
    };
    document.addEventListener('visibilitychange', onVis);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    addEventListener('paste', onPaste);
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('hashchange', onHash);
      removeEventListener('paste', onPaste);
      removeEventListener('keydown', onKey);
    };
  });

  // --- small notices ("Read Wi-Fi details and 9 devices")
  let toast = $state<{ text: string; key: number } | null>(null);
  let toastTimer: ReturnType<typeof setTimeout>;
  function notify(text: string) {
    toast = { text, key: Date.now() };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = null), 4200);
  }

  const editable = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

  // Paste anywhere: command output pasted outside a text box is recognised and filed automatically.
  async function onPaste(e: ClipboardEvent) {
    if (editable(e.target)) return;
    const text = e.clipboardData?.getData('text') ?? '';
    if (text.length < 20) return;
    const r = await ingestAny(text);
    if (!r) return notify("That doesn't look like Wi-Fi details or a device list.");
    notify(r.summary);
    if (r.go && !location.hash.startsWith(r.go)) location.hash = r.go.slice(1);
  }

  // Keyboard: Space starts/stops on the Test screen, 1–5 switch sections, ? lists shortcuts.
  let showKeys = $state(false);
  function onKey(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || editable(e.target)) return;
    if (e.key === '?') {
      showKeys = !showKeys;
      return;
    }
    if (e.key === 'Escape') {
      showKeys = false;
      return;
    }
    const n = Number(e.key);
    if (n >= 1 && n <= KEYS.length) {
      go(KEYS[n - 1]);
      return;
    }
    if ((e.key === ' ' || e.code === 'Space') && route === 'test' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      dispatchEvent(new CustomEvent('lw:toggle'));
    }
  }

  function go(r: Route) {
    if (r === route) return;
    location.hash = `/${r}`;
  }

  function cycleTheme() {
    const dark = app.theme === 'dark' || (app.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    app.theme = dark ? 'light' : 'dark';
    applyTheme();
    save();
  }

</script>

<div class="shell">
  <aside class="rail">
    <a class="brand" href="#/test" onclick={(e) => { e.preventDefault(); go('test'); }}>
      <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><path d="M1 15V11M7 15V7M13 15V4M19 15V1" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      linewise
    </a>
    <nav aria-label="Sections">
      {#each PRIMARY as r}
        <a href="#/{r.id}" class:on={route === r.id} aria-current={route === r.id ? 'page' : undefined} onclick={(e) => { e.preventDefault(); go(r.id); }}>
          <Icon name={r.icon} size={18} />
          <span>{r.label}</span>
          {#if r.id === 'test' && running()}<i class="live" aria-label="Test running"></i>{/if}
        </a>
      {/each}
      <p class="group">More</p>
      {#each SECONDARY as r}
        <a class="minor" href="#/{r.id}" class:on={route === r.id} aria-current={route === r.id ? 'page' : undefined} onclick={(e) => { e.preventDefault(); go(r.id); }}>
          <Icon name={r.icon} size={16} />
          <span>{r.label}</span>
        </a>
      {/each}
    </nav>
    <div class="foot">
      <span class="small muted status"><i class="dot" class:off={!online}></i>{online ? 'Online' : 'Offline'}</span>
      <button class="btn ghost sm theme" onclick={cycleTheme} aria-label="Toggle light or dark theme">
        <Icon name="sun" size={16} class="i-sun" /><Icon name="moon" size={16} class="i-moon" />
      </button>
    </div>
  </aside>

  <header class="top">
    <a class="brand" href="#/test" onclick={(e) => { e.preventDefault(); go('test'); }}>
      <svg width="18" height="14" viewBox="0 0 20 16" aria-hidden="true"><path d="M1 15V11M7 15V7M13 15V4M19 15V1" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      linewise
    </a>
    {#if !online}<span class="small offline-tag"><i class="dot off"></i>Offline</span>{/if}
  </header>

  {#if toast}
    {#key toast.key}<div class="toast" role="status">{toast.text}</div>{/key}
  {/if}
  {#if showKeys}
    <div class="keys-back" role="presentation" onclick={() => (showKeys = false)}></div>
    <div class="keys panel pad" role="dialog" aria-label="Keyboard shortcuts">
      <div class="row between"><h2 class="h3">Keyboard shortcuts</h2><button class="btn ghost sm" onclick={() => (showKeys = false)} aria-label="Close"><Icon name="x" size={16} /></button></div>
      <dl>
        <dt><kbd>Space</kbd></dt><dd>Start or stop the test</dd>
        <dt><kbd>1</kbd>–<kbd>5</kbd></dt><dd>Test · History · Home network · Plan advisor · Toolbox</dd>
        <dt><kbd>Ctrl</kbd> <kbd>V</kbd></dt><dd>Paste command output anywhere</dd>
        <dt><kbd>?</kbd></dt><dd>Show or hide this list</dd>
      </dl>
    </div>
  {/if}

  <main class="main">
    {#if !online}
      <div class="offline fade-in" role="status">
        <Icon name="alert" size={18} />
        <div>
          <b>You're offline.</b> The lab still opens (it's cached), but tests need a connection. On public Wi-Fi? Open <span class="mono">neverssl.com</span> to reach the login page.
        </div>
      </div>
    {/if}
    {#key route}
      <div class="screen">
        {#if route === 'test'}<TestScreen />
        {:else if route === 'plan'}<PlanScreen />
        {:else if route === 'home'}<HomeScreen />
        {:else if route === 'isp'}<IspScreen />
        {:else if route === 'tools'}<ToolsScreen />
        {:else}<MoreScreen />{/if}
      </div>
    {/key}
  </main>

  <nav class="tabs" aria-label="Sections" style="--i:{tabIdx}">
    <span class="tind" aria-hidden="true"></span>
    {#each TABS as r}
      <a href="#/{r.id}" class:on={tabOf(route) === r.id} aria-current={tabOf(route) === r.id ? 'page' : undefined} onclick={(e) => { e.preventDefault(); go(r.id); }}>
        <Icon name={r.icon} size={20} />
        <span>{'short' in r ? r.short : r.label}</span>
        {#if r.id === 'test' && running()}<i class="live"></i>{/if}
      </a>
    {/each}
  </nav>
</div>

<style>
  .shell { min-height: 100dvh; }
  .brand { min-height: 36px; display: inline-flex; align-items: center; gap: 10px; font: 600 15px/1 var(--mono); letter-spacing: -0.02em; text-decoration: none; }

  /* ---------- desktop rail ---------- */
  .rail {
    position: fixed; inset: 0 auto 0 0; width: var(--rail);
    display: flex; flex-direction: column; gap: 28px;
    padding: 22px 14px 18px; border-right: 1px solid var(--line);
  }
  .rail .brand { padding: 4px 10px; }
  .rail nav { display: flex; flex-direction: column; gap: 2px; }
  .rail .group { font: 500 12px/1 var(--sans); color: var(--faint); padding: 22px 12px 8px; }
  .rail nav a {
    position: relative; z-index: 1; display: flex; align-items: center; gap: 12px;
    height: 40px; padding: 0 12px; border-radius: 9px; text-decoration: none;
    color: var(--mut); font-weight: 500; font-size: 14px;
    transition: color 150ms ease;
  }
  .rail nav a.on { color: var(--fg); background: var(--bg-3); box-shadow: inset 0 0 0 1px var(--line); }
  .rail nav a.minor { height: 36px; font-size: 13.5px; }
  .rail nav a:active { transform: scale(0.98); }
  @media (hover: hover) and (pointer: fine) { .rail nav a:not(.on):hover { color: var(--fg-2); } }
  .foot { margin-top: auto; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 4px 0 12px; }
  .status, .offline-tag { display: inline-flex; align-items: center; gap: 8px; }
  .offline-tag { color: var(--st-bad); }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--st-great); flex: none; }
  .dot.off { background: var(--st-bad); box-shadow: 0 0 0 3px color-mix(in oklab, var(--st-bad) 22%, transparent); }
  .live { width: 6px; height: 6px; border-radius: 50%; background: var(--acc); margin-left: auto; animation: blink 1.2s ease-in-out infinite; }
  @keyframes blink { 50% { opacity: 0.25; } }
  .theme { width: 32px; padding: 0; }
  :global(.i-moon) { display: none; }
  @media (prefers-color-scheme: light) { :global(:root:not([data-theme='dark']) .i-sun) { display: none; } :global(:root:not([data-theme='dark']) .i-moon) { display: block; } }
  :global(:root[data-theme='light'] .i-sun) { display: none; }
  :global(:root[data-theme='light'] .i-moon) { display: block; }

  .main { margin-left: var(--rail); padding: 36px clamp(20px, 4vw, 56px) 80px; max-width: calc(var(--rail) + 1120px); }
  .screen { animation: enter 200ms var(--ease-out) both; }
  @keyframes enter { from { opacity: 0; transform: translateY(3px); } }
  .offline { display: flex; gap: 12px; align-items: flex-start; padding: 12px 14px; border-radius: var(--r2); margin-bottom: 20px; border: 1px solid color-mix(in oklab, var(--st-bad) 40%, transparent); background: color-mix(in oklab, var(--st-bad) 8%, transparent); font-size: 14px; }
  .offline :global(svg) { color: var(--st-bad); flex: none; margin-top: 1px; }

  .top, .tabs { display: none; }

  .toast {
    position: fixed; z-index: 30; left: 50%; bottom: 24px; transform: translateX(-50%);
    padding: 10px 16px; border-radius: 12px; font-size: 14px; max-width: min(92vw, 460px);
    background: var(--fg); color: var(--bg); box-shadow: 0 10px 30px rgb(0 0 0 / 0.3);
    animation: toastin 260ms var(--ease-out) both;
  }
  @keyframes toastin { from { opacity: 0; transform: translate(-50%, 8px) scale(0.97); } }
  .keys-back { position: fixed; inset: 0; z-index: 40; background: rgb(0 0 0 / 0.35); animation: fade 160ms ease both; }
  .keys { position: fixed; z-index: 41; top: 50%; left: 50%; transform: translate(-50%, -50%); width: min(92vw, 420px); animation: keysin 200ms var(--ease-out) both; }
  @keyframes keysin { from { opacity: 0; transform: translate(-50%, -48%) scale(0.97); } }
  .keys dl { display: grid; grid-template-columns: auto 1fr; gap: 10px 16px; margin-top: 14px; font-size: 14px; align-items: center; }
  .keys dd { color: var(--fg-2); }
  kbd { font: 500 12px/1 var(--mono); padding: 3px 6px; border-radius: 5px; box-shadow: inset 0 0 0 1px var(--line-2), inset 0 -1px 0 var(--line-2); background: var(--bg-3); }
  @media (prefers-reduced-motion: reduce) { .toast, .keys, .keys-back { animation: none; } }

  /* ---------- phone ---------- */
  @media (max-width: 860px) {
    .rail { display: none; }
    .toast { bottom: calc(84px + env(safe-area-inset-bottom)); }
    .main { margin-left: 0; padding: 4px 16px calc(96px + env(safe-area-inset-bottom)); }
    .top {
      display: flex; align-items: center; justify-content: space-between;
      height: calc(52px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 16px 0;
    }
    .tabs {
      display: grid; grid-template-columns: repeat(4, 1fr);
      position: fixed; inset: auto 0 0 0; z-index: 10;
      padding: 6px 6px calc(6px + env(safe-area-inset-bottom));
      background: color-mix(in oklab, var(--bg) 92%, transparent); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
      border-top: 1px solid var(--line);
    }
    .tabs a {
      position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
      height: 54px; text-decoration: none; color: var(--mut); font: 500 11px/1 var(--sans);
      -webkit-tap-highlight-color: transparent; transition: color 150ms ease, transform 160ms var(--ease-out);
    }
    .tabs a.on { color: var(--fg); }
    .tabs a:active { transform: scale(0.94); }
    .tabs .live { position: absolute; top: 8px; right: calc(50% - 16px); }
    .tind {
      position: absolute; top: -1px; left: 6px; height: 2px; width: calc((100% - 12px) / 4);
      display: flex; justify-content: center;
      transform: translateX(calc(var(--i) * 100%)); transition: transform 240ms var(--ease-out);
    }
    .tind::after { content: ''; width: 28px; height: 2px; border-radius: 2px; background: var(--fg); }
  }
</style>
