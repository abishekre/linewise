import type { Page } from '@playwright/test';

/** Deterministic stand-ins for every external endpoint, so e2e tests don't depend on the real network. */
export async function mockNetwork(page: Page) {
  const cors = { 'access-control-allow-origin': '*', 'timing-allow-origin': '*' };
  await page.route('https://speed.cloudflare.com/cdn-cgi/trace', (r) =>
    r.fulfill({ headers: cors, body: 'ip=203.0.113.7\ncolo=BOM\nloc=IN\nhttp=http/2\ntls=TLSv1.3\nwarp=off\n' }),
  );
  await page.route(/speed\.cloudflare\.com\/__down/, async (r) => {
    const bytes = Number(new URL(r.request().url()).searchParams.get('bytes') ?? 0);
    await new Promise((res) => setTimeout(res, 15)); // a little latency so pings are non-zero
    r.fulfill({ headers: { ...cors, 'content-type': 'application/octet-stream' }, body: Buffer.alloc(Math.min(bytes, 2_000_000)) });
  });
  await page.route(/speed\.cloudflare\.com\/__up/, (r) => r.fulfill({ headers: cors, body: '' }));
  await page.route('https://ipinfo.io/json', (r) =>
    r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ ip: '203.0.113.7', city: 'Mumbai', region: 'Maharashtra', country: 'IN', org: 'AS55836 Reliance Jio Infocomm Limited', timezone: 'Asia/Kolkata' }) }),
  );
  await page.route(/api6\.ipify\.org/, (r) => r.abort());
}
