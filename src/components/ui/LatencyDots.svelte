<script lang="ts">
  // Every ping as a dot, grouped by what the line was doing. Bufferbloat becomes visible:
  // the "downloading" and "uploading" columns float above the idle one.
  let { idle = [], down = [], up = [] }: { idle?: number[]; down?: number[]; up?: number[] } = $props();

  let cw = $state(520);
  const W = $derived(Math.max(260, cw));
  const H = 168;
  const PAD = { l: 40, r: 10, t: 12, b: 30 };
  const cols = $derived([
    { key: 'Idle', pts: idle, color: 'var(--fg-2)' },
    { key: 'Downloading', pts: down, color: 'var(--down)' },
    { key: 'Uploading', pts: up, color: 'var(--up)' },
  ]);
  const maxV = $derived(nice(Math.max(40, ...idle, ...down, ...up)));
  function nice(v: number) {
    const s = [40, 60, 100, 160, 200, 300, 400, 600, 800, 1000, 2000, 4000];
    return s.find((x) => x >= v * 1.05) ?? v;
  }
  const y = (v: number) => PAD.t + (1 - Math.min(v, maxV) / maxV) * (H - PAD.t - PAD.b);
  const colW = $derived((W - PAD.l - PAD.r) / 3);
  const cx = (i: number) => PAD.l + colW * i + colW / 2;
  // Deterministic jitter so dots don't stack but also don't dance between renders.
  const jit = (j: number) => (((j * 2654435761) % 1000) / 1000 - 0.5) * (colW * 0.5);
  const med = (a: number[]) => (a.length ? [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)] : null);
  let hover = $state<{ x: number; y: number; v: number; k: string } | null>(null);
</script>

<div class="wrap" bind:clientWidth={cw}>
  <svg viewBox="0 0 {W} {H}" width={W} height={H} role="img" aria-label="Latency samples: idle median {med(idle)?.toFixed(0)} ms, while downloading {med(down)?.toFixed(0) ?? 'n/a'} ms, while uploading {med(up)?.toFixed(0) ?? 'n/a'} ms">
    {#each [0, 0.25, 0.5, 0.75, 1] as f}
      <line x1={PAD.l} x2={W - PAD.r} y1={y(maxV * f)} y2={y(maxV * f)} class="grid" />
      <text x={PAD.l - 8} y={y(maxV * f) + 4} class="axis" text-anchor="end">{Math.round(maxV * f)}</text>
    {/each}
    <text x={PAD.l - 8} y={H - 8} class="axis" text-anchor="end">ms</text>
    {#each cols as c, i}
      {@const m = med(c.pts)}
      {#each c.pts as v, j}
        <circle
          cx={cx(i) + jit(j + i * 97)}
          cy={y(v)}
          r="3.5"
          fill={c.color}
          class="dot"
          role="presentation"
          onpointerenter={() => (hover = { x: cx(i) + jit(j + i * 97), y: y(v), v, k: c.key })}
          onpointerleave={() => (hover = null)}
        />
      {/each}
      {#if m != null}
        <line x1={cx(i) - colW * 0.32} x2={cx(i) + colW * 0.32} y1={y(m)} y2={y(m)} class="median" />
        <text x={cx(i) + colW * 0.34} y={y(m) + 4} class="mlabel">{Math.round(m)}</text>
      {/if}
      <text x={cx(i)} y={H - 8} text-anchor="middle" class="axis cat">{c.key}{c.pts.length ? '' : ' · —'}</text>
    {/each}
    {#if hover}
      <g transform="translate({Math.min(W - 120, hover.x + 8)},{Math.max(4, hover.y - 30)})" class="tip">
        <rect width="110" height="24" rx="6" />
        <text x="10" y="16">{hover.k}: {Math.round(hover.v)} ms</text>
      </g>
    {/if}
  </svg>
</div>

<style>
  .wrap { width: 100%; }
  svg { max-width: 100%; display: block; overflow: visible; }
  .grid { stroke: var(--line); stroke-width: 1; }
  .axis { fill: var(--mut); font: 10.5px var(--mono); letter-spacing: 0.04em; }
  .dot { stroke: var(--bg-2); stroke-width: 1.5; opacity: 0.85; }
  .median { stroke: var(--fg); stroke-width: 2; stroke-linecap: round; }
  .mlabel { fill: var(--fg); font: 500 11px var(--mono); }
  .axis.cat { font: 12px var(--sans); letter-spacing: 0; }
  .tip rect { fill: var(--bg-3); stroke: var(--line-2); }
  .tip text { fill: var(--fg); font: 11px var(--mono); }
</style>
