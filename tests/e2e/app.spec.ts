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
    await expect(page.getByRole('heading', { name: 'Speed test' })).toBeVisible();
    await page.getByLabel(/Data saver/).check();
    await page.getByRole('button', { name: /Start test/ }).click();
    // The result leads with what was measured, and says how.
    const results = page.getByRole('definition').first();
    await expect(page.getByLabel('Results')).toBeVisible({ timeout: 40_000 });
    await expect(results).not.toHaveText('—');
    await expect(page.getByText(/Measured against Cloudflare/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'How we measure' })).toBeVisible();
    await expect(page.getByText(/out of 100/)).toHaveCount(0);
    // Jio runs fibre and mobile on one network, so the app can't tell: it asks once, after the test.
    const q = page.getByRole('group', { name: 'Connection type' });
    await expect(q).toBeVisible();
    await q.getByRole('button', { name: /Wi-Fi/ }).click();
    await expect(q).toBeHidden();
    await expect(page.getByRole('button', { name: /^Connection: Wi-Fi, (?!probably)/ })).toBeVisible();
    // Details are one tap away, not in the way.
    await expect(page.getByRole('heading', { name: 'Lag under load' })).toBeHidden();
    await page.getByRole('button', { name: /^Details/ }).click();
    await expect(page.getByRole('heading', { name: 'Lag under load' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'All tips' })).toBeVisible();

    await page.goto('/app/#/isp');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
    await expect(page.getByText(/Based on 1 test/)).toBeVisible();
  });

  test('stability mode records probes and explains the result', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/#/test/stability');
    await page.reload();
    await page.getByRole('button', { name: /Start watching/ }).click();
    await expect(page.getByText('Watching your connection')).toBeVisible();
    await page.waitForTimeout(7000);
    await page.getByRole('button', { name: /^Stop/ }).click();
    await expect(page.getByRole('heading', { name: 'How it would have felt' })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Longest steady stretch')).toBeVisible();
    await expect(page.getByText(/watched · \d+ requests/)).toBeVisible();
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

  test('nothing is asked before the first test; "what matters" comes after it', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/');
    await expect(page.getByRole('group', { name: 'What matters most to you?' })).toHaveCount(0);
    await page.getByLabel(/Data saver/).check();
    await page.getByRole('button', { name: /Start test/ }).click();
    const ask = page.getByRole('group', { name: 'What matters most to you?' });
    await expect(ask).toBeVisible({ timeout: 40_000 });
    await ask.getByRole('button', { name: 'Gaming' }).click();
    await expect(ask).toBeHidden();
    await expect(page.getByText(/^For gaming:/)).toBeVisible();
  });

  test('explainers stay on screen on a small phone', async ({ page }) => {
    await mockNetwork(page);
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto('/app/#/test/stability');
    await page.reload();
    await page.getByRole('button', { name: /Start watching/ }).click();
    await page.waitForTimeout(2500);
    for (const name of ['What is no answer?', 'What is drops?']) {
      await page.getByRole('button', { name }).click();
      await page.waitForTimeout(400); // let the sheet finish sliding up
      const box = (await page.getByRole('dialog').boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
      expect(box.y + box.height).toBeLessThanOrEqual(700);
      await page.getByRole('button', { name: 'Got it' }).click();
    }
    await page.getByRole('button', { name: /^Stop/ }).click();
  });

  test('no floating button covers the page', async ({ page }) => {
    await mockNetwork(page);
    await page.setViewportSize({ width: 360, height: 700 });
    await page.goto('/app/');
    await page.mouse.wheel(0, 2000);
    await page.waitForTimeout(400);
    const fixed = await page.evaluate(() =>
      [...document.querySelectorAll('body *')].filter((el) => getComputedStyle(el).position === 'fixed' && (el as HTMLElement).offsetHeight > 0 && !el.closest('nav') && !el.closest('aside')).length,
    );
    expect(fixed).toBe(0);
  });

  test('tools live under More, and old links still work', async ({ page }) => {
    await mockNetwork(page);
    await page.goto('/app/#/more');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'How we measure' })).toBeVisible();
    await page.goto('/app/#/tools');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Toolbox' })).toBeVisible();
    await page.goto('/app/#/plan');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Plan advisor' })).toBeVisible();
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
    // Phones open on their own form; the command path is one tap away.
    const toCmd = page.getByRole('button', { name: /Show the command/ });
    if (await toCmd.isVisible()) await toCmd.click();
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
    await expect(page.getByRole('heading', { name: 'Speed test' })).toBeVisible();
    await expect(page.getByText("You're offline.")).toBeVisible();
  });
});
