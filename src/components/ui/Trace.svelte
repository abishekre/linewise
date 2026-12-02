<script lang="ts">
  import type { Sample } from '../../lib/engine/speed';
  import { fmtMbps } from '../../lib/analysis/grade';

  // Oscilloscope-style tape: download fills the left half, upload the right, on one shared Mbps axis.
  let {
    down = [],
    up = [],
    downMs = 12000,
    upMs = 10000,
    height = 180,
    live = false,
  }: { down?: Sample[]; up?: Sample[]; downMs?: number; upMs?: number; height?: number; live?: boolean } = $props();

  let canvas: HTMLCanvasElement;
  let wrap: HTMLDivElement;
  let width = $state(600);
  let hover = $state<{ x: number; y: number; dir: 'Download' | 'Upload'; t: number; v: number } | null>(null);

  const smooth = (s: Sample[]) => s.map((p, i) => ({ t: p.t, mbps: (s[Math.max(0, i - 2)].mbps + s[Math.max(0, i - 1)].mbps + p.mbps) / 3 }));
  let sd = $derived(smooth(down));
  let su = $derived(smooth(up));
  let maxV = $derived(niceMax(Math.max(10, ...sd.map((p) => p.mbps), ...su.map((p) => p.mbps))));

  function niceMax(v: number) {
    const steps = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000];
    return steps.find((s) => s >= v * 1.08) ?? Math.ceil(v / 1000) * 1000;
  }

  const PAD = { l: 44, r: 12, t: 26, b: 26 };
  const css = (n: string) => getComputedStyle(wrap).getPropertyValue(n).trim();

  function x(dir: 'd' | 'u', t: number) {
    const w = width - PAD.l - PAD.r;
    const half = w / 2;
    const f = Math.min(1, t / (dir === 'd' ? downMs : upMs));
    return PAD.l + (dir === 'd' ? 0 : half + 6) + f * (half - 6);
  }
  const y = (v: number) => PAD.t + (1 - v / maxV) * (height - PAD.t - PAD.b);

  function draw() {
    if (!canvas || !wrap) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const c = canvas.getContext('2d')!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    const line = css('--line');
    const mut = css('--mut');
    const surface = css('--bg-2');

    // Grid: 4 recessive lines + labels.
    c.font = `11px ${css('--mono')}`;
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const v = (maxV / 4) * i;
      const yy = Math.round(y(v)) + 0.5;
      c.strokeStyle = line;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(PAD.l, yy);
      c.lineTo(width - PAD.r, yy);
      c.stroke();
      c.fillStyle = mut;
      c.fillText(v >= 1000 ? `${v / 1000}G` : `${v}`, PAD.l - 8, yy);
    }
    // Phase divider + labels
    const mid = PAD.l + (width - PAD.l - PAD.r) / 2 + 3;
    c.strokeStyle = line;
    c.setLineDash([2, 3]);
    c.beginPath();
    c.moveTo(mid, PAD.t);
    c.lineTo(mid, height - PAD.b);
    c.stroke();
    c.setLineDash([]);
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.fillStyle = mut;
    c.fillText('DOWNLOAD', PAD.l, height - 8);
    c.fillText('UPLOAD', mid + 6, height - 8);
    c.textAlign = 'left';
    c.fillText('Mbps', 4, 10);

    const series = (pts: Sample[], dir: 'd' | 'u', color: string) => {
      if (pts.length < 2) return;
      // Area: faint wash under the line.
      const g = c.createLinearGradient(0, PAD.t, 0, height - PAD.b);
      g.addColorStop(0, color + '33');
      g.addColorStop(1, color + '00');
      c.beginPath();
      c.moveTo(x(dir, pts[0].t), y(0));
      for (const p of pts) c.lineTo(x(dir, p.t), y(p.mbps));
      c.lineTo(x(dir, pts.at(-1)!.t), y(0));
      c.closePath();
      c.fillStyle = g;
      c.fill();
      c.beginPath();
      pts.forEach((p, i) => (i ? c.lineTo(x(dir, p.t), y(p.mbps)) : c.moveTo(x(dir, p.t), y(p.mbps))));
      c.strokeStyle = color;
      c.lineWidth = 2;
      c.lineJoin = 'round';
      c.stroke();
      if (live) {
        // Leading-edge marker with a surface ring.
        const last = pts.at(-1)!;
        c.beginPath();
        c.arc(x(dir, last.t), y(last.mbps), 5, 0, Math.PI * 2);
        c.fillStyle = color;
        c.fill();
        c.lineWidth = 2;
        c.strokeStyle = surface;
        c.stroke();
      }
    };
    series(sd, 'd', css('--down'));
    series(su, 'u', css('--up'));

    if (hover) {
      c.strokeStyle = css('--faint');
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(Math.round(hover.x) + 0.5, PAD.t);
      c.lineTo(Math.round(hover.x) + 0.5, height - PAD.b);
      c.stroke();
      c.beginPath();
      c.arc(hover.x, hover.y, 4.5, 0, Math.PI * 2);
      c.fillStyle = css(hover.dir === 'Download' ? '--down' : '--up');
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = surface;
      c.stroke();
    }
  }

  $effect(() => {
    // Track dependencies explicitly, then draw on the next frame.
    void sd; void su; void width; void maxV; void hover; void live;
    const id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  });

  $effect(() => {
    const ro = new ResizeObserver((e) => (width = Math.max(260, e[0].contentRect.width)));
    ro.observe(wrap);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const redraw = () => requestAnimationFrame(draw);
    mq.addEventListener('change', redraw);
    const mo = new MutationObserver(redraw);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { ro.disconnect(); mq.removeEventListener('change', redraw); mo.disconnect(); };
  });

  function onMove(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    const px = e.clientX - r.left;
    const mid = PAD.l + (width - PAD.l - PAD.r) / 2 + 3;
    const isDown = px < mid;
    const pts = isDown ? sd : su;
    if (!pts.length) return (hover = null);
    let best = pts[0];
    let bd = Infinity;
    for (const p of pts) {
      const d = Math.abs(x(isDown ? 'd' : 'u', p.t) - px);
      if (d < bd) { bd = d; best = p; }
    }
    hover = { x: x(isDown ? 'd' : 'u', best.t), y: y(best.mbps), dir: isDown ? 'Download' : 'Upload', t: best.t, v: best.mbps };
  }
</script>

<div class="trace" bind:this={wrap} style="height:{height}px">
  <canvas
    bind:this={canvas}
    style="width:100%;height:{height}px"
    onpointermove={onMove}
    onpointerleave={() => (hover = null)}
    role="img"
    aria-label="Throughput over time. Download peaks at {fmtMbps(Math.max(0, ...down.map((p) => p.mbps)))} Mbps; upload at {fmtMbps(Math.max(0, ...up.map((p) => p.mbps)))} Mbps."
  ></canvas>
  {#if hover}
    <div class="tip" style="left:{Math.min(width - 150, Math.max(0, hover.x - 70))}px; top:{Math.max(0, hover.y - 58)}px">
      <span class="sw" style="background:var({hover.dir === 'Download' ? '--down' : '--up'})"></span>
      <span>{hover.dir}</span>
      <b class="num">{fmtMbps(hover.v)} Mbps</b>
      <span class="muted num">{(hover.t / 1000).toFixed(1)} s</span>
    </div>
  {/if}
  <div class="legend" aria-hidden="true">
    <span><i style="background:var(--down)"></i>Download</span>
    <span><i style="background:var(--up)"></i>Upload</span>
  </div>
</div>

<style>
  .trace { position: relative; width: 100%; min-width: 0; }
  canvas { display: block; touch-action: pan-y; cursor: crosshair; }
  .tip {
    position: absolute; pointer-events: none; z-index: 2;
    display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; align-items: center;
    min-width: 140px; padding: 8px 10px; border-radius: 8px;
    background: var(--bg-3); border: 1px solid var(--line-2); font-size: 12px;
    box-shadow: 0 8px 24px -12px rgb(0 0 0 / 0.5);
  }
  .tip b { grid-column: 2; font-size: 14px; font-weight: 500; }
  .tip .muted { grid-column: 2; font-size: 11px; }
  .sw { width: 8px; height: 8px; border-radius: 2px; }
  .legend { position: absolute; top: -2px; right: 12px; display: flex; gap: 14px; font-size: 12px; color: var(--mut); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { width: 10px; height: 2px; border-radius: 2px; display: inline-block; }
</style>
