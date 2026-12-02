<script lang="ts">
  import type { Sample } from '../../lib/engine/speed';
  import { fmtMbps } from '../../lib/analysis/grade';

  // Oscilloscope-style tape: download fills the left half, upload the right, on one shared Mbps axis.
  // It shows its working: the warm-up stretch that isn't counted is shaded, and once a result
  // lands, a dashed line marks the number we report, so a spike on the chart never contradicts it.
  let {
    down = [],
    up = [],
    downMs = 12000,
    upMs = 10000,
    height = 180,
    live = false,
    warmDown = null,
    warmUp = null,
    finalDown = null,
    finalUp = null,
  }: {
    down?: Sample[];
    up?: Sample[];
    downMs?: number;
    upMs?: number;
    height?: number;
    live?: boolean;
    warmDown?: number | null;
    warmUp?: number | null;
    finalDown?: number | null;
    finalUp?: number | null;
  } = $props();
  // Same rule as the engine: the first 1.5 s or first fifth of the window, whichever is longer.
  const wD = $derived(warmDown ?? Math.max(1500, downMs * 0.2));
  const wU = $derived(warmUp ?? Math.max(1500, upMs * 0.2));

  let canvas: HTMLCanvasElement;
  let wrap: HTMLDivElement;
  let width = $state(600);
  let hover = $state<{ x: number; y: number; dir: 'Download' | 'Upload'; t: number; v: number; warm: boolean } | null>(null);

  const smooth = (s: Sample[]) => s.map((p, i) => ({ t: p.t, mbps: (s[Math.max(0, i - 2)].mbps + s[Math.max(0, i - 1)].mbps + p.mbps) / 3 }));
  let sd = $derived(smooth(down));
  let su = $derived(smooth(up));
  let maxV = $derived(niceMax(Math.max(10, ...sd.map((p) => p.mbps), ...su.map((p) => p.mbps))));

  function niceMax(v: number) {
    // Divisible by 4, so the gridlines read 0/5/10/15/20 or 0/15/30/45/60, never 12.5 or 37.5.
    const steps = [20, 40, 60, 80, 100, 200, 400, 600, 800, 1000, 2000, 4000, 8000, 10000];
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
  // Drawn scale eases towards maxV, so a rescale glides instead of snapping in one frame.
  let scaleMax = 0;
  const y = (v: number) => PAD.t + (1 - v / scaleMax) * (height - PAD.t - PAD.b);

  // Samples land every 200 ms. While live, the newest segment grows towards its point over that
  // gap, so the line advances continuously instead of in jumps.
  const GROW = 200;
  let arriveD = 0;
  let arriveU = 0;
  let nD = 0;
  let nU = 0;
  $effect(() => {
    const t = performance.now();
    if (sd.length !== nD) { if (sd.length > nD) arriveD = t; nD = sd.length; }
    if (su.length !== nU) { if (su.length > nU) arriveU = t; nU = su.length; }
  });
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let lastFrame = 0;
  let sizeKey = '';

  /** Draws one frame. Returns true while something is still in motion. */
  function draw(now = performance.now()): boolean {
    if (!canvas || !wrap) return false;
    const dpr = Math.min(2, devicePixelRatio || 1);
    // Resizing the backing store reallocates it; only do that when the size actually changes.
    const key = `${width}x${height}@${dpr}`;
    if (key !== sizeKey) {
      sizeKey = key;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    const dt = lastFrame ? Math.min(64, now - lastFrame) : 16;
    lastFrame = now;
    if (!scaleMax || reduce) scaleMax = maxV;
    else scaleMax += (maxV - scaleMax) * (1 - Math.exp(-dt / 180));
    if (Math.abs(scaleMax - maxV) < maxV * 0.002) scaleMax = maxV;
    let moving = scaleMax !== maxV;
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
      const v = (scaleMax / 4) * i;
      const yy = Math.round(y(v)) + 0.5;
      c.strokeStyle = line;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(PAD.l, yy);
      c.lineTo(width - PAD.r, yy);
      c.stroke();
      c.fillStyle = mut;
      const lv = Math.round(v);
      c.fillText(lv >= 1000 ? `${+(lv / 1000).toFixed(1)}G` : `${lv}`, PAD.l - 8, yy);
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
    c.font = `12px ${css('--sans')}`;
    // Axis labels carry the reported number once there is one (it matches the dashed line).
    const lab = (name: string, v: number | null) => (!live && v != null && Number.isFinite(v) && v > 0 ? `${name} · avg ${fmtMbps(v)}` : name);
    c.fillText(lab('Download', finalDown), PAD.l, height - 7);
    c.fillText(lab('Upload', finalUp), mid + 6, height - 7);
    c.font = `11px ${css('--mono')}`;
    c.fillText('Mbps', 4, 10);

    // Warm-up: shaded and labelled, because it is excluded from the result.
    const warm = (dir: 'd' | 'u', ms: number, has: boolean) => {
      if (!has) return;
      const x0 = x(dir, 0);
      const x1 = x(dir, ms);
      c.save();
      c.globalAlpha = 0.5;
      c.fillStyle = css('--bg-3');
      c.fillRect(x0, PAD.t, x1 - x0, height - PAD.t - PAD.b);
      c.restore();
      if (x1 - x0 > 46) {
        c.fillStyle = css('--faint');
        c.font = `11px ${css('--sans')}`;
        c.fillText('warm-up', x0 + 4, PAD.t + 13);
        c.font = `11px ${css('--mono')}`;
      }
    };
    warm('d', wD, down.length > 0);
    warm('u', wU, up.length > 0);

    // The reported number: dashed line across the counted stretch, labelled.
    const final = (dir: 'd' | 'u', v: number | null, ms: number, total: number, color: string) => {
      if (v == null || !Number.isFinite(v) || v <= 0) return;
      const yy = Math.round(y(Math.min(v, scaleMax))) + 0.5;
      const x0 = x(dir, ms);
      const x1 = x(dir, total);
      c.save();
      c.strokeStyle = css('--fg-2');
      c.lineWidth = 1;
      c.setLineDash([4, 3]);
      c.beginPath();
      c.moveTo(x0, yy);
      c.lineTo(x1, yy);
      c.stroke();
      c.restore();
      void color;
    };

    const series = (all: Sample[], dir: 'd' | 'u', color: string) => {
      let pts = all;
      const f = live && !reduce ? Math.min(1, (now - (dir === 'd' ? arriveD : arriveU)) / GROW) : 1;
      if (f < 1 && all.length >= 2) {
        const a = all.at(-2)!;
        const b = all.at(-1)!;
        pts = [...all.slice(0, -1), { t: a.t + (b.t - a.t) * f, mbps: a.mbps + (b.mbps - a.mbps) * f }];
        moving = true;
      }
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
    if (!live) {
      final('d', finalDown, wD, Math.min(downMs, sd.at(-1)?.t ?? downMs), css('--down'));
      final('u', finalUp, wU, Math.min(upMs, su.at(-1)?.t ?? upMs), css('--up'));
    }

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
    return moving;
  }

  $effect(() => {
    // Track dependencies explicitly, then draw on the next frame.
    void sd; void su; void width; void maxV; void hover; void live; void finalDown; void finalUp; void wD; void wU;
    let id = 0;
    const frame = (t: number) => {
      // Keep animating while live (the head grows) or while the scale is still easing.
      id = draw(t) || live ? requestAnimationFrame(frame) : 0;
    };
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  });

  $effect(() => {
    const ro = new ResizeObserver((e) => (width = Math.max(260, e[0].contentRect.width)));
    ro.observe(wrap);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const redraw = () => requestAnimationFrame((t) => draw(t));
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
    hover = { x: x(isDown ? 'd' : 'u', best.t), y: y(best.mbps), dir: isDown ? 'Download' : 'Upload', t: best.t, v: best.mbps, warm: best.t <= (isDown ? wD : wU) };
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
      <span class="muted num">{(hover.t / 1000).toFixed(1)} s{hover.warm ? ' · warm-up, not counted' : ''}</span>
    </div>
  {/if}
  <div class="legend" aria-hidden="true">
    <span><i style="background:var(--down)"></i>Download</span>
    <span><i style="background:var(--up)"></i>Upload</span>
    {#if !live && (finalDown != null || finalUp != null)}<span><i class="dash"></i>Average counted</span>{/if}
  </div>
</div>

<style>
  .trace { position: relative; width: 100%; min-width: 0; }
  canvas { display: block; touch-action: pan-y; cursor: crosshair; }
  .tip {
    position: absolute; pointer-events: none; z-index: 2;
    display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; align-items: center;
    min-width: 140px; max-width: 220px; padding: 8px 10px; border-radius: 8px;
    background: var(--bg-3); border: 1px solid var(--line-2); font-size: 12px;
    box-shadow: 0 8px 24px -12px rgb(0 0 0 / 0.5);
  }
  .tip b { grid-column: 2; font-size: 14px; font-weight: 500; }
  .tip .muted { grid-column: 2; font-size: 11px; }
  .sw { width: 8px; height: 8px; border-radius: 2px; }
  .legend { position: absolute; top: -2px; right: 12px; display: flex; gap: 14px; font-size: 12px; color: var(--mut); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { width: 10px; height: 2px; border-radius: 2px; display: inline-block; }
  .legend i.dash { background: repeating-linear-gradient(90deg, var(--fg-2) 0 3px, transparent 3px 5px); }
  @media (max-width: 420px) { .legend { gap: 10px; font-size: 11px; } }
</style>
