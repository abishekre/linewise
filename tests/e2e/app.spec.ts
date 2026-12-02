import { expect, test } from '@playwright/test';
import { mockNetwork } from './mock';
import { ARP_WINDOWS } from '../fixtures';

test.describe('lite page', () => {
  test('loads as a single self-contained document and is usable on Slow 3G', async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium', 'CDP throttling is Chromium-only');
    await mockNetwork(page);
    const sameOrigin: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.origin === 'http://127.0.0.1:4329') sameOrigin.push(u.pathname);
    });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    // Chrome DevTools "Slow 3G": 400 ms RTT, ~400 kbps.
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 });

    const t0 = Date.now();
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('button', { name: 'Start test' })).toBeVisible();
    const ready = Date.now() - t0;
    info.annotations.push({ type: 'slow-3g-ready-ms', description: String(ready) });
    expect(ready).toBeLessThan(3000);

    // Nothing but the document itself is needed to render (no JS/CSS/font bundles).
    expect(sameOrigin.filter((p) => p.startsWith('/_astro/'))).toEqual([]);
  });

  test('runs a test and shows a verdict', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/');
    await page.getByLabel(/Data saver/).check();
    await page.getByRole('button', { name: 'Start test' }).click();
    await expect(page.locator('#verdict')).not.toBeEmpty({ timeout: 40_000 });
    await expect(page.locator('#d')).not.toHaveText('—');
    await expect(page.locator('#meta')).toContainText('BOM');
  });
});

test.describe('lab', () => {
  test('full test → results → history', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/');
    await expect(page.getByRole('heading', { name: /How good is this connection/ })).toBeVisible();
    await page.getByLabel(/Data saver/).check();
    await page.getByRole('button', { name: /Start test/ }).click();
    await expect(page.getByRole('img', { name: /Connection score: \d+ out of 100/ })).toBeVisible({ timeout: 40_000 });
    await expect(page.getByText('In practice:')).toBeVisible();
    // Jio runs fibre and mobile on one network, so the app can't tell: it asks once, after the test.
    const q = page.getByRole('group', { name: 'Connection type' });
    await expect(q).toBeVisible();
    await q.getByRole('button', { name: /Wi-Fi/ }).click();
    await expect(q).toBeHidden();
    await expect(page.getByRole('button', { name: /Connection: Wi-Fi, you said/ })).toBeVisible();
    // Evidence is one tap away, not in the way.
    await expect(page.getByRole('heading', { name: 'Lag under load' })).toBeHidden();
    await page.getByRole('button', { name: /Show the evidence/ }).click();
    await expect(page.getByRole('heading', { name: 'Lag under load' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What to do' })).toBeVisible();

    await page.goto('/app/#/isp');
    await page.reload();
    await expect(page.getByText(/Verdict · 1 test/)).toBeVisible();
  });

  test('stability mode records probes and explains the result', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/#/test/stability');
    await page.reload();
    await page.getByRole('button', { name: /Start watching/ }).click();
    await expect(page.getByText('Watching your connection')).toBeVisible();
    await page.waitForTimeout(7000);
    await page.getByRole('button', { name: /^Stop/ }).click();
    await expect(page.getByRole('img', { name: /Stability score: \d+ out of 100/ })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('heading', { name: 'How it would have felt' })).toBeVisible();
    await expect(page.getByText('Longest stable stretch')).toBeVisible();
  });

  test('problem buttons open a guided check', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/');
    await page.getByRole('button', { name: 'Calls freeze or drop' }).click();
    await expect(page.getByRole('heading', { name: 'Calls freeze or drop' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Start the check/ })).toBeVisible();
    await expect(page).toHaveURL(/#\/test\/check\/calls$/);
  });

  test('pasting a device list anywhere files it and opens the device view', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/');
    await page.evaluate((text) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', text);
      document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true }));
    }, ARP_WINDOWS);
    await expect(page.getByRole('status').filter({ hasText: /Read \d+ devices/ })).toBeVisible();
    await expect(page).toHaveURL(/#\/home\/devices/);
  });

  test('first-run question tunes the result card', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/');
    await page.getByRole('button', { name: /^Gaming/ }).click();
    await expect(page.getByText(/Tuned for/)).toContainText('Gaming');
  });

  test('plan advisor recommends a tier from a preset', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/#/plan');
    await page.getByRole('listitem').filter({ hasText: 'Family home' }).click();
    await expect(page.getByText('Recommended plan')).toBeVisible();
    await expect(page.locator('.rec .v')).toHaveText(/^\d+$/);
  });

  test('Wi-Fi doctor explains the Windows location block', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/#/home/wifi');
    await page.getByRole('radiogroup', { name: 'Operating system' }).getByRole('radio', { name: 'Windows' }).click();
    await page.getByLabel('Command output').fill('Network shell commands need location permission to access WLAN information.');
    await page.getByRole('button', { name: 'Diagnose' }).click();
    await expect(page.getByText(/turn on "Location services"/)).toBeVisible();
  });

  test('works offline after the first visit', async ({ page, context }) => {
    await mockNetwork(page);
    await page.goto('/app/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload(); // let the SW take control and cache assets
    await page.waitForTimeout(500);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: /How good is this connection/ })).toBeVisible();
    await expect(page.getByText("You're offline.")).toBeVisible();
  });
});
