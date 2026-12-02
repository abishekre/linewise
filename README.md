# Linewise

A network Swiss Army knife. It does what fast.com does, plus the part that explains *why* your internet feels the way it does.

- **Test:** download and upload speed, ping, jitter and **lag under load** (bufferbloat, graded A+–F). You get a plain-English verdict for gaming, video calls, 4K, uploads and browsing, then a "what to do" list.
- **Measured numbers, shown with their method:** every result leads with download, upload, latency and lag under load, plus the server city, test length, connections and data used. The chart shades the uncounted warm-up and marks the reported average, and the app says when a reading is rough (speed swung a lot, or the upload was very short).
- **Simple by default, everything one tap away:** a one-line verdict and the single most useful fix; *Details* opens every chart and number (or turn on *Always show details* in More). Buttons like *Calls freeze* or *Games lag* run the right tests and answer that problem.
- **Stability mode:** probes every 500 ms for 1, 5 or 30 minutes (or until stopped) and finds drops, lost requests and lag spikes, the things a 12-second speed test misses.
- **Plan advisor:** add your devices and what they do. It works out busiest-hour demand, adds headroom and rounds up to a plan tier you can actually buy (Indian tiers, ₹).
- **Home network:**
  - **Wi-Fi doctor:** paste one read-only command and get signal (dBm), band, channel, Wi-Fi standard, link rate and channel congestion with a recommended channel.
  - **One paste for everything:** a single read-only command collects Wi-Fi details and the device list and copies them; paste anywhere in the app.
  - **Devices & router:** paste `arp -a` and it identifies the router maker (JioFiber, Airtel, ONT vendors, TP-Link…), each device's maker (IEEE OUI), the best band for each device, a device-count vs comfortable-limit gauge, and router-specific steps.
  - **Rooms & compare:** a room-by-room survey to find dead zones, and Wi-Fi vs mobile data vs cable side by side.
- **History and ISP check:** every test you ran, then a ready-to-send complaint with your measurements, history, % of plan speed, evening congestion, ₹ per Mbps, and a "should I switch?" verdict with confidence. It won't give a verdict on fewer than three tests.
- **Toolbox:** latency to 12 cloud regions, "is it me or them?" checks for popular services, DNS lookup comparing Cloudflare and Google, your IP/ISP/IPv6/VPN hints, and data export/import.

There are no accounts. History stays in the browser (IndexedDB).

## Two layers: it loads on bad connections

| Route | What it is | Weight |
|---|---|---|
| `/` | **Lite page**: a complete speed test in one HTML response, with inline CSS/JS and system fonts | **~8 KB gzip** (build fails above 14 KB) |
| `/app/` | **Lab**: the full app (Astro + Svelte islands, Geist fonts) | ~70 KB JS gzip + ~50 KB fonts |

The lite page registers a service worker on decent connections. That pre-caches the lab, so after one visit the lab opens offline. Results from the lite page are imported into the lab's history.

## Run it

```bash
npm install
npm run dev        # http://localhost:4321  (lite at /, lab at /app/)
npm run build      # also generates /public/oui and /public/vendor/ndt7, then checks the lite budget
npm run preview
npm test           # 72 unit tests: parsers, grading, speed spread, stability, guided checks, advisor, ISP verdict, insights
npm run e2e        # 26 Playwright tests (desktop + mobile) using your installed Chrome
```

## Deploy (free): Cloudflare Pages

The site is fully static, and the speed-test bytes come from Cloudflare's and M-Lab's servers, never from your host. A visit only downloads the app itself: about 8 KB for the lite page and roughly 150 KB for the lab. Cloudflare Pages' free plan has **no bandwidth cap** and allows commercial use (ads, donations), so the app stays free to run however popular it gets.

1. Push this folder to a GitHub repo.
2. On dash.cloudflare.com, go to **Workers & Pages → Create → Pages → Connect to Git** and pick the repo.
3. Set the build command to `npm run build` and the output directory to `dist`. Under **Environment variables**, add `NODE_VERSION` = `22`.
4. Deploy. You get `https://<project>.pages.dev`. If that name isn't `linewise`, update `site` in `astro.config.mjs`.

`public/_headers` sets long-lived caching for hashed assets, a CSP and security headers.

**Vercel also works:** import the repo and keep the defaults; `vercel.json` carries the same headers. The Hobby plan includes 100 GB a month, which is roughly 600k lab visits, but it is for non-commercial use only.

## How the measurement works

- **Engine** (`src/lib/engine/speed.ts`, dependency-free, shared by both layers):
  - Multi-stream, time-based download and upload against Cloudflare's public `__down`/`__up` endpoints, sampled every 200 ms.
  - TCP slow-start is excluded with a warm-up window, and the test stops early once the speed is stable, which saves data.
  - Ping uses Resource Timing minus the server's own processing time (`Server-Timing: cfSpeed*`), the same rule as Cloudflare's own client.
  - Loaded latency is pinged *during* transfers. On HTTP/1.1 it caps streams at 4, so pings never queue behind the load and fake bufferbloat.
- **Data saver** caps a full test at 25 MB. It turns on automatically for mobile data or the Save-Data setting.
- **Second opinion:** M-Lab NDT7 runs on request. It shows M-Lab's open-data notice first, because M-Lab publishes the client IP.

## What a website cannot do (and how Linewise handles it)

Browsers deliberately block sites from scanning your LAN, reading Wi-Fi radio details, changing router settings or running traceroute. Linewise uses **read-only copy-paste commands** for those. They're parsed locally and nothing is uploaded. Windows 11 hides Wi-Fi details unless Location is on, and the app detects that and explains it.

## Roadmap

- **Packet loss:** needs a TURN relay (Cloudflare Realtime TURN + a tiny credentials endpoint).
- **Share links and OG result images:** Supabase + `@vercel/og`.
- **Opt-in crowd stats:** "your ISP in your city averages X".
- **Port / NAT checker for gamers:** rate-limited, connects only back to the requester.
- **Optional `npx linewise-scan` CLI:** LAN sweep plus mDNS/SSDP for exact router models and device names.
- **Expo Android companion:** native Wi-Fi details.

## Credits

Speed endpoints by Cloudflare. NDT7 client by Measurement Lab (Apache-2.0). Vendor data from the IEEE registry via `oui-data`.
