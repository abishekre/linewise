<script lang="ts">
  // Ping over time for a stability run. One column per slice of time: the bar is the worst ping
  // in that slice, spikes take the warning colour, and slices where a probe got no answer get a
  // mark along the top. Status is never colour alone: the legend names each mark, and failures
  // use a distinct shape (×).
  import type { Column, Gap } from '../../lib/analysis/stability';

  let {
    cols,
    spanMs,
    median,
    spikeAt,
    gaps = [],
    startedAt = null,
    height = 170,
  }: { cols: Column[]; spanMs: number; median: number; spikeAt: number; gaps?: Gap[]; startedAt?: number | null; height?: number } = $props();

  let canvas: HTMLCanvasElement;
  let wrap: HTMLDivElement;
  let width = $state(600);
  let hover = $state<{ i: number; x: number } | null>(null);

  const PAD = { l: 40, r: 10, t: 18, b: 24 };
  const css = (n: string) => getComputedStyle(wrap).getPropertyValue(n).trim();

  const maxV = $derived.by(() => {
    const worst = cols.reduce((m, c) => Math.max(m, c.max ?? 0), 0);
    const want = Math.max(50, Number.isFinite(spikeAt) ? spikeAt * 1.25 : 0, Number.isFinite(median) ? median * 3 : 0, Math.min(worst, 1000) * 1.05);
    return [50, 100, 150, 200, 300, 500, 750, 1000].find((s) => s >= want) ?? 1000;
  });

  const plotW = $derived(width - PAD.l - PAD.r);
  const plotH = $derived(height - PAD.t - PAD.b);
  const xOf = (t: number) => PAD.l + (t / Math.max(1, spanMs)) * plotW;
  const yOf = (v: number) => PAD.t + (1 - Math.min(v, maxV) / maxV) * plotH;
  const clock = (ms: number) => {
    const s = Math.round(ms / 1000);
    return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };

  function draw() {
    if (!canvas || !wrap) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    const c = canvas.getContext('2d')!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, width, height);
    const line = css('--line');
    const mut = css('--mut');
    const ink = css('--fg-2');
    const warn = css('--st-poor');
    const bad = css('--st-bad');
    c.font = `11px ${css('--mono')}`;

    // Grid
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (const f of [0, 0.5, 1]) {
      const v = maxV * f;
      const y = Math.round(yOf(v)) + 0.5;
      c.strokeStyle = line;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(PAD.l, y);
      c.lineTo(width - PAD.r, y);
      c.stroke();
      c.fillStyle = mut;
      c.fillText(`${Math.round(v)}`, PAD.l - 8, y);
    }
    c.textAlign = 'left';
    c.fillText('ms', 4, 8);

    // Paused gaps: hatched, labelled.
    for (const g of gaps) {
      const x0 = xOf(g.t);
      const x1 = Math.max(x0 + 3, xOf(g.t + g.dur));
      c.save();
      c.beginPath();
      c.rect(x0, PAD.t, x1 - x0, plotH);
      c.clip();
      c.strokeStyle = line;
      for (let k = x0 - plotH; k < x1; k += 6) {
        c.beginPath();
        c.moveTo(k, PAD.t + plotH);
        c.lineTo(k + plotH, PAD.t);
        c.stroke();
      }
      c.restore();
    }

    // Bars
    const n = cols.length;
    const colW = n ? plotW / n : plotW;
    const bw = Math.max(1, colW - (colW > 3 ? 1 : 0));
    cols.forEach((col, i) => {
      const x = PAD.l + i * colW;
      if (col.max != null) {
        const top = yOf(col.max);
        c.fillStyle = col.max > spikeAt ? warn : ink;
        c.globalAlpha = col.max > spikeAt ? 1 : 0.55;
        const h = Math.max(1.5, PAD.t + plotH - top);
        c.beginPath();
        if (c.roundRect) c.roundRect(x, PAD.t + plotH - h, bw, h, [Math.min(2, bw / 2), Math.min(2, bw / 2), 0, 0]);
        else c.rect(x, PAD.t + plotH - h, bw, h);
        c.fill();
        c.globalAlpha = 1;
      }
      if (col.failed) {
        // × mark on top + faint wash so failures read at any density.
        c.fillStyle = bad;
        c.globalAlpha = 0.14;
        c.fillRect(x, PAD.t, bw, plotH);
        c.globalAlpha = 1;
        const cx = x + bw / 2;
        const s = 3;
        c.strokeStyle = bad;
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(cx - s, PAD.t - 9 - s);
        c.lineTo(cx + s, PAD.t - 9 + s);
        c.moveTo(cx + s, PAD.t - 9 - s);
        c.lineTo(cx - s, PAD.t - 9 + s);
        c.stroke();
      }
    });

    // Typical (median) reference line
    if (Number.isFinite(median)) {
      const y = Math.round(yOf(median)) + 0.5;
      c.strokeStyle = css('--fg');
      c.globalAlpha = 0.7;
      c.setLineDash([3, 3]);
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(PAD.l, y);
      c.lineTo(width - PAD.r, y);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
    }

    // Time axis
    c.fillStyle = mut;
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.fillText('0:00', PAD.l, height - 6);
    c.textAlign = 'right';
    c.fillText(clock(spanMs), width - PAD.r, height - 6);

    if (hover && cols[hover.i]) {
      const x = PAD.l + hover.i * colW + bw / 2;
      c.strokeStyle = css('--faint');
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(Math.round(x) + 0.5, PAD.t);
      c.lineTo(Math.round(x) + 0.5, PAD.t + plotH);
      c.stroke();
    }
  }

  $effect(() => {
    void cols; void width; void maxV; void hover; void median; void spikeAt; void gaps.length;
    const id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  });
  $effect(() => {
    const ro = new ResizeObserver((e) => (width = Math.max(260, e[0].contentRect.width)));
    ro.observe(wrap);
    const mo = new MutationObserver(() => requestAnimationFrame(draw));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { ro.disconnect(); mo.disconnect(); };
  });

  function onMove(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    const px = e.clientX - r.left - PAD.l;
    if (px < 0 || px > plotW || !cols.length) return (hover = null);
    hover = { i: Math.min(cols.length - 1, Math.floor((px / plotW) * cols.length)), x: e.clientX - r.left };
  }
  const tip = $derived.by(() => {
    if (!hover) return null;
    const col = cols[hover.i];
    if (!col) return null;
    const when = startedAt ? new Date(startedAt + col.t0).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : clock(col.t0);
    return { when, col };
  });
</script>

<div class="strip" bind:this={wrap}>
  <canvas
    bind:this={canvas}
    style="height:{height}px"
    onpointermove={onMove}
    onpointerdown={onMove}
    onpointerleave={() => (hover = null)}
    aria-label="Ping over time"
    role="img"
  ></canvas>
  {#if tip && hover}
    <div class="tip num" style="left:{Math.min(Math.max(hover.x, 70), width - 70)}px">
      <span class="muted">{tip.when}</span>
      {#if tip.col.count === 0}<span>no probes</span>
      {:else}
        <span>{tip.col.max != null ? `worst ${Math.round(tip.col.max)} ms` : 'no answers'}</span>
        {#if tip.col.failed}<span class="bad">{tip.col.failed} no answer</span>{/if}
      {/if}
    </div>
  {/if}
  <ul class="legend small" aria-hidden="true">
    <li><i class="sw ink"></i>Ping</li>
    <li><i class="sw warn"></i>Spike (over {Number.isFinite(spikeAt) ? Math.round(spikeAt) : '—'} ms)</li>
    <li><span class="x">×</span>No answer</li>
    <li><i class="dash"></i>Typical {Number.isFinite(median) ? `${Math.round(median)} ms` : ''}</li>
    {#if gaps.length}<li><i class="sw hatch"></i>Paused</li>{/if}
  </ul>
</div>

<style>
  .strip { position: relative; width: 100%; min-width: 0; }
  canvas { display: block; width: 100%; touch-action: pan-y; }
  .legend { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 8px; color: var(--mut); }
  .legend li { display: inline-flex; align-items: center; gap: 6px; }
  .sw { width: 8px; height: 10px; border-radius: 2px 2px 0 0; display: inline-block; }
  .ink { background: var(--fg-2); opacity: 0.55; }
  .warn { background: var(--st-poor); }
  .hatch { background: repeating-linear-gradient(135deg, var(--line-2) 0 1px, transparent 1px 4px); width: 12px; border-radius: 2px; }
  .x { color: var(--st-bad); font-weight: 600; line-height: 1; }
  .dash { width: 14px; border-top: 1px dashed var(--fg); opacity: 0.7; display: inline-block; }
  .tip {
    position: absolute; top: 0; transform: translateX(-50%); pointer-events: none;
    display: flex; flex-direction: column; gap: 2px; padding: 6px 9px; border-radius: 8px; font-size: 12px;
    background: var(--bg-3); box-shadow: inset 0 0 0 1px var(--line-2), 0 6px 16px rgb(0 0 0 / 0.25);
    white-space: nowrap;
  }
  .bad { color: var(--st-bad); }
</style>
