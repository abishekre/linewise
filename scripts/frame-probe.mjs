// Dev-only probe: records every animation frame while the readout climbs during a real test.
import { chromium } from '@playwright/test';
const url = process.argv[2] ?? 'http://127.0.0.1:4329/app/';
const sel = process.argv[3] ?? '.readout .big';
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto(url);
await page.getByRole('button', { name: /Start test/ }).click();
await page.waitForTimeout(Number(process.env.WAIT ?? 4500));
const out = await page.evaluate(async (sel) => {
  const f = []; const lt = []; let last = performance.now();
  new PerformanceObserver((l) => l.getEntries().forEach((e) => lt.push(Math.round(e.duration)))).observe({ type: 'longtask' });
  await new Promise((res) => { const t0 = performance.now(); (function loop(t) { f.push([t - last, parseFloat(document.querySelector(sel).textContent)]); last = t; if (t - t0 < 4000) requestAnimationFrame(loop); else res(); })(performance.now()); });
  const d = f.map((x) => x[0]).slice(1).sort((a, b) => a - b);
  // per-frame change of the shown value: smooth motion = steady small steps, choppy = bursts then stalls
  const steps = f.slice(1).map((x, i) => x[1] - f[i][1]);
  const stalls = steps.filter((s) => s === 0).length;
  const reversals = steps.slice(1).filter((s, i) => s * steps[i] < 0).length;
  return { frames: f.length, p50: d[d.length >> 1].toFixed(1), p95: d[Math.floor(d.length * 0.95)].toFixed(1), max: d.at(-1).toFixed(1), longtasks: lt, stalls, reversals, seq: f.slice(0, 60).map((x) => x[1]).join(' ') };
}, sel);
console.log(JSON.stringify(out, null, 1));
await browser.close();
