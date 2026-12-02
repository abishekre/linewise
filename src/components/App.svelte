<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './ui/Icon.svelte';
  import TestScreen from './screens/TestScreen.svelte';
  import PlanScreen from './screens/PlanScreen.svelte';
  import HomeScreen from './screens/HomeScreen.svelte';
  import IspScreen from './screens/IspScreen.svelte';
  import ToolsScreen from './screens/ToolsScreen.svelte';
  import { app, load, save } from '../lib/store.svelte';
  import { net, refreshMeta, run, running } from '../lib/runner.svelte';

  const ROUTES = [
    { id: 'test', label: 'Test', icon: 'pulse' },
    { id: 'plan', label: 'Plan', icon: 'sliders' },
    { id: 'home', label: 'Home network', short: 'Home', icon: 'router' },
    { id: 'isp', label: 'ISP check', short: 'ISP', icon: 'chart' },
    { id: 'tools', label: 'Toolbox', short: 'Tools', icon: 'tools' },
  ] as const;
  type Route = (typeof ROUTES)[number]['id'];

  const fromHash = (): Route => {
    const h = location.hash.replace(/^#\/?/, '').split('/')[0];
    return (ROUTES.find((r) => r.id === h)?.id ?? 'test') as Route;
  };
  let route = $state<Route>('test');
  let online = $state(true);
  let idx = $derived(ROUTES.findIndex((r) => r.id === route));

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
    return () => removeEventListener('hashchange', onHash);
  });

  function go(r: Route) {
    if (r === route) return;
    location.hash = `/${r}`;
  }

  function applyTheme() {
    const t = app.theme;
    if (t === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try { localStorage.setItem('lw:theme', t); } catch {}
  }
  function cycleTheme() {
    const dark = app.theme === 'dark' || (app.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    app.theme = dark ? 'light' : 'dark';
    applyTheme();
    save();
  }

  const connLabel = $derived(net.loading ? 'Checking network…' : app.meta?.isp ? app.meta.isp : app.meta?.ip ? app.meta.ip : 'Detecting…');
</script>

<div class="shell">
  <aside class="rail">
    <a class="brand" href="/" title="Lite page">
      <svg width="20" height="16" viewBox="0 0 20 16" aria-hidden="true"><path d="M1 15V11M7 15V7M13 15V4M19 15V1" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      linewise
    </a>
    <nav aria-label="Sections" style="--i:{idx}">
      <span class="ind" aria-hidden="true"></span>
      {#each ROUTES as r}
        <a href="#/{r.id}" class:on={route === r.id} aria-current={route === r.id ? 'page' : undefined} onclick={(e) => { e.preventDefault(); go(r.id); }}>
          <Icon name={r.icon} size={18} />
          <span>{r.label}</span>
          {#if r.id === 'test' && running()}<i class="live" aria-label="Test running"></i>{/if}
        </a>
      {/each}
    </nav>
    <div class="foot">
      <div class="conn" title={app.meta?.ip ?? ''}>
        <i class="dot" class:off={!online}></i>
        <div>
          <div class="isp">{online ? connLabel : 'Offline'}</div>
          {#if app.meta?.city}<div class="small muted">{app.meta.city}{app.meta.colo ? ` · edge ${app.meta.colo}` : ''}</div>{/if}
        </div>
      </div>
      <button class="btn ghost sm theme" onclick={cycleTheme} aria-label="Toggle light or dark theme">
        <Icon name="sun" size={16} class="i-sun" /><Icon name="moon" size={16} class="i-moon" />
      </button>
    </div>
  </aside>

  <header class="top">
    <a class="brand" href="/">
      <svg width="18" height="14" viewBox="0 0 20 16" aria-hidden="true"><path d="M1 15V11M7 15V7M13 15V4M19 15V1" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
      linewise
    </a>
    <div class="row" style="gap:6px">
      <span class="chip" class:checking={net.loading}><i class="dot" class:off={!online}></i>{online ? connLabel : 'Offline'}</span>
      <button class="btn ghost sm theme" onclick={cycleTheme} aria-label="Toggle theme"><Icon name="sun" size={16} class="i-sun" /><Icon name="moon" size={16} class="i-moon" /></button>
    </div>
  </header>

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
        {:else}<ToolsScreen />{/if}
      </div>
    {/key}
  </main>

  <nav class="tabs" aria-label="Sections" style="--i:{idx}">
    <span class="tind" aria-hidden="true"></span>
    {#each ROUTES as r}
      <a href="#/{r.id}" class:on={route === r.id} aria-current={route === r.id ? 'page' : undefined} onclick={(e) => { e.preventDefault(); go(r.id); }}>
        <Icon name={r.icon} size={20} />
        <span>{'short' in r ? r.short : r.label}</span>
        {#if r.id === 'test' && running()}<i class="live"></i>{/if}
      </a>
    {/each}
  </nav>
</div>

<style>
  .shell { min-height: 100dvh; }
  .brand { display: inline-flex; align-items: center; gap: 10px; font: 600 15px/1 var(--mono); letter-spacing: -0.02em; text-decoration: none; }

  /* ---------- desktop rail ---------- */
  .rail {
    position: fixed; inset: 0 auto 0 0; width: var(--rail);
    display: flex; flex-direction: column; gap: 28px;
    padding: 22px 14px 18px; border-right: 1px solid var(--line);
  }
  .rail .brand { padding: 4px 10px; }
  .rail nav { position: relative; display: flex; flex-direction: column; gap: 2px; }
  .rail nav a {
    position: relative; z-index: 1; display: flex; align-items: center; gap: 12px;
    height: 40px; padding: 0 12px; border-radius: 9px; text-decoration: none;
    color: var(--mut); font-weight: 500; font-size: 14px;
    transition: color 150ms ease;
  }
  .rail nav a.on { color: var(--fg); }
  .rail nav a:active { transform: scale(0.98); }
  @media (hover: hover) and (pointer: fine) { .rail nav a:not(.on):hover { color: var(--fg-2); } }
  .ind {
    position: absolute; left: 0; right: 0; top: 0; height: 40px; border-radius: 9px;
    background: var(--bg-3); box-shadow: inset 0 0 0 1px var(--line);
    transform: translateY(calc(var(--i) * 42px));
    transition: transform 240ms var(--ease-out);
  }
  .foot { margin-top: auto; display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; padding: 0 4px 0 10px; }
  .conn { display: flex; gap: 10px; align-items: flex-start; min-width: 0; }
  .conn .isp { font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 150px; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--st-great); flex: none; margin-top: 6px; box-shadow: 0 0 0 3px color-mix(in oklab, var(--st-great) 22%, transparent); }
  .chip .dot { margin-top: 0; }
  .checking .dot { animation: blink 1s ease-in-out infinite; }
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

  /* ---------- phone ---------- */
  @media (max-width: 860px) {
    .rail { display: none; }
    .main { margin-left: 0; padding: 12px 16px calc(96px + env(safe-area-inset-bottom)); }
    .top {
      display: flex; align-items: center; justify-content: space-between;
      position: sticky; top: 0; z-index: 10; height: calc(56px + env(safe-area-inset-top)); padding: env(safe-area-inset-top) 16px 0;
      background: color-mix(in oklab, var(--bg) 88%, transparent); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--line);
    }
    .top .chip { max-width: 46vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: inline-flex; }
    .tabs {
      display: grid; grid-template-columns: repeat(5, 1fr);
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
      position: absolute; top: -1px; left: 6px; height: 2px; width: calc((100% - 12px) / 5);
      display: flex; justify-content: center;
      transform: translateX(calc(var(--i) * 100%)); transition: transform 240ms var(--ease-out);
    }
    .tind::after { content: ''; width: 28px; height: 2px; border-radius: 2px; background: var(--fg); }
  }
</style>
