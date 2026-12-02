<script lang="ts">
  // One stroke weight, one grid (20×20), round joins. Drawn for this app, not pulled from a pack.
  let { name, size = 20, stroke = 1.5, class: cls = '' }: { name: string; size?: number; stroke?: number; class?: string } = $props();

  const P: Record<string, string> = {
    pulse: 'M2 10h3l2-5 3 10 3-8 2 3h3',
    sliders: 'M4 5h7M15 5h1M4 10h2M10 10h6M4 15h9M17 15h-1M11 3.5v3M6 8.5v3M13 13.5v3',
    router: 'M3 12.5h14v4H3zM6 14.5h.01M9 14.5h.01M14 12.5 15.5 8M6.5 7.5a5 5 0 0 1 7 0M4.5 5.5a8 8 0 0 1 11 0',
    chart: 'M3 16.5h14M5.5 13.5v-4M9 13.5V5.5M12.5 13.5v-6M16 13.5v-2',
    tools: 'M12.5 3.5a3.5 3.5 0 0 0-3.2 4.9L3.8 13.9a1.5 1.5 0 0 0 2.1 2.1l5.5-5.5a3.5 3.5 0 0 0 4.9-3.2l-2 2-1.8-.3-.3-1.8 2-2c-.5-.2-1.1-.7-1.7-.7z',
    wifi: 'M10 15.5h.01M7.2 12.6a4 4 0 0 1 5.6 0M4.7 10a7.5 7.5 0 0 1 10.6 0M2.2 7.4a11 11 0 0 1 15.6 0',
    phone: 'M6.5 2.5h7a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM9 15h2',
    laptop: 'M4.5 5h11a.5.5 0 0 1 .5.5V13H4V5.5a.5.5 0 0 1 .5-.5zM2.5 13h15l-1 2.5h-13z',
    desktop: 'M3 3.5h14v9.5H3zM7.5 16.5h5M10 13v3.5',
    tv: 'M2.5 5h15v9.5h-15zM7 17h6M7.5 2.5 10 5l2.5-2.5',
    console: 'M6 6.5h8a3.5 3.5 0 0 1 3.4 4.3l-.9 3.6a1.6 1.6 0 0 1-2.8.6L12 13H8l-1.7 2a1.6 1.6 0 0 1-2.8-.6l-.9-3.6A3.5 3.5 0 0 1 6 6.5zM6.5 9v2.5M5.25 10.25h2.5M13 10h.01M14.5 11h.01',
    tablet: 'M4.5 2.5h11a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM9 15h2',
    speaker: 'M6 2.5h8a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM10 13.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM10 5.5h.01',
    camera: 'M3 6.5h9.5v7H3zM12.5 9l4.5-2.5v7L12.5 11M5.5 13.5 4.5 17',
    plug: 'M7 2.5v4M13 2.5v4M5 6.5h10v3a5 5 0 0 1-10 0zM10 14.5v3',
    printer: 'M5.5 7V3h9v4M5.5 14H3.5V8.5a1.5 1.5 0 0 1 1.5-1.5h10a1.5 1.5 0 0 1 1.5 1.5V14h-2M5.5 11.5h9v5.5h-9z',
    unknown: 'M7.5 7.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M10 14.5h.01M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
    network: 'M3 12.5h14v4H3zM6 14.5h.01M9 14.5h.01M14 12.5 15.5 8M6.5 7.5a5 5 0 0 1 7 0M4.5 5.5a8 8 0 0 1 11 0',
    check: 'm4.5 10.5 3.5 3.5 7.5-8',
    alert: 'M10 7v4M10 14h.01M8.6 3.2 2.3 14.5A1.6 1.6 0 0 0 3.7 17h12.6a1.6 1.6 0 0 0 1.4-2.5L11.4 3.2a1.6 1.6 0 0 0-2.8 0z',
    info: 'M10 9v5M10 6h.01M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
    spark: 'M10 2.5v4M10 13.5v4M2.5 10h4M13.5 10h4M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2',
    arrow: 'M4 10h12M11 5l5 5-5 5',
    back: 'M16 10H4M9 5l-5 5 5 5',
    copy: 'M7.5 7.5h8v9h-8zM4.5 12.5v-9h8',
    plus: 'M10 4v12M4 10h12',
    minus: 'M4 10h12',
    x: 'M5 5l10 10M15 5 5 15',
    sun: 'M10 13.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4',
    moon: 'M16.5 12.3A7 7 0 0 1 7.7 3.5a7 7 0 1 0 8.8 8.8z',
    refresh: 'M16.5 4.5v4h-4M3.5 15.5v-4h4M15.3 8.5A6 6 0 0 0 4.8 6.5M4.7 11.5a6 6 0 0 0 10.5 2',
    down: 'M10 3.5v13M5 11.5l5 5 5-5',
    up: 'M10 16.5v-13M5 8.5l5-5 5 5',
    clock: 'M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM10 5.5V10l3 2',
    globe: 'M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM2 10h16M10 2c2.2 2.2 3.2 5 3.2 8s-1 5.8-3.2 8c-2.2-2.2-3.2-5-3.2-8s1-5.8 3.2-8z',
    trash: 'M3.5 5.5h13M8 5.5V3.5h4v2M5 5.5l.8 11h8.4l.8-11',
    room: 'M3 17V7l7-4.5L17 7v10M8 17v-5h4v5',
    dns: 'M3 4h14v4H3zM3 12h14v4H3zM6 6h.01M6 14h.01',
    gauge: 'M3.5 14a7 7 0 1 1 13 0M10 14l3.5-4.5',
    shield: 'M10 2.5 3.5 5v5c0 3.8 2.8 6.6 6.5 7.5 3.7-.9 6.5-3.7 6.5-7.5V5z',
    layers: 'M10 2.5 2.5 6.5 10 10.5l7.5-4L10 2.5zM2.5 10l7.5 4 7.5-4M2.5 13.5l7.5 4 7.5-4',
  };
</script>

<svg
  class={cls}
  width={size}
  height={size}
  viewBox="0 0 20 20"
  fill="none"
  stroke="currentColor"
  stroke-width={stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
><path d={P[name] ?? P.unknown} /></svg>
