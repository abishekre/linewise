import type { WifiScan } from '../parsers/wifi';
import { channelAdvice, signalQuality } from '../parsers/wifi';
import type { ConnKind, NetMeta, PlanInfo, Profile } from '../types';
import { bufferbloat, type Metrics } from './grade';

export type Severity = 'fix' | 'tip' | 'good';

export interface Insight {
  id: string;
  severity: Severity;
  title: string;
  body: string;
  /** Which profiles care most; used to sort, never to hide. */
  for?: Profile[];
}

export interface InsightInput {
  m: Metrics;
  conn: ConnKind;
  meta?: NetMeta;
  plan?: PlanInfo;
  wifi?: WifiScan | null;
  deviceCount?: number;
  profile?: Profile;
}

/** Rule-based advice. Every rule cites the number that triggered it, so nothing is hand-wavy. */
export function insights(i: InsightInput): Insight[] {
  const { m, conn } = i;
  const out: Insight[] = [];
  const b = bufferbloat(m);
  const up = m.up ?? 0;

  const cell = conn === 'cellular';
  if (b && b.added >= 60) {
    out.push({
      id: 'bloat', severity: cell ? 'tip' : 'fix', for: ['gamer', 'wfh'],
      title: `Lag jumps by ${Math.round(b.added)} ms when the ${cell ? 'connection' : 'line'} is busy`,
      body: cell
        ? 'On mobile data this queueing happens inside the mobile network, so there is no setting you can change. Pause app updates and big downloads on this phone during calls or games, or switch to Wi-Fi for them.'
        : 'This is "bufferbloat": your router queues too much data when someone downloads or uploads. Turn on QoS / Smart Queue / SQM in your router settings and cap it at about 90% of your plan speed. On routers without QoS, pausing big downloads during games or calls helps.',
    });
  } else if (b && b.added < 30) {
    out.push({ id: 'bloat-ok', severity: 'good', title: 'Stays responsive under load', body: `Latency rose only ${Math.round(b.added)} ms while the line was full. Games and calls will stay smooth even with downloads running.` });
  }

  if (m.up != null && m.down > 0 && up / m.down < 0.15 && m.down > 30) {
    out.push({
      id: 'asym', severity: 'tip', for: ['creator', 'wfh'],
      title: `Upload is only ${Math.round((up / m.down) * 100)}% of download`,
      body: `${up.toFixed(1)} Mbps up vs ${m.down.toFixed(0)} Mbps down. Fine for watching, but slow for video calls with screen share, cloud backups and streaming. Fibre plans (FTTH) are usually symmetric; ask your ISP.`,
    });
  }

  if (m.jitter > 20) {
    out.push({
      id: 'jitter', severity: 'fix', for: ['gamer', 'wfh'],
      title: `Unstable ping (±${Math.round(m.jitter)} ms jitter)`,
      body: conn === 'wifi' || conn === 'unknown'
        ? 'Jitter this high on Wi-Fi usually means interference or a weak signal. Try 5 GHz, move closer, or use a cable for gaming and calls.'
        : cell
          ? 'On mobile data, jitter comes from signal strength and how busy the tower is. Move near a window, or try switching between 4G and 5G in your phone settings.'
          : 'High jitter on a cable points to the ISP or local congestion. Test again at a different time to confirm.',
    });
  }

  if (m.idle > 80 && conn !== 'cellular') {
    out.push({
      id: 'latency', severity: 'tip', for: ['gamer'],
      title: `High base ping (${Math.round(m.idle)} ms)`,
      body: `Your nearest test server${i.meta?.colo ? ` (${i.meta.colo})` : ''} is far away in network terms. That's usually ISP routing, not something you can fix at home. Competitive gamers may prefer an ISP with better routes to game servers.`,
    });
  }

  if (conn === 'wifi' && i.wifi?.link) {
    const l = i.wifi.link;
    const q = signalQuality(l.rssi);
    if (q.level === 'poor' || q.level === 'bad' || q.level === 'ok') {
      out.push({ id: 'signal', severity: q.level === 'ok' ? 'tip' : 'fix', title: `${q.label} Wi-Fi signal (${l.rssi} dBm)`, body: q.text });
    }
    if (l.band === '2.4' && (l.rssi ?? -100) > -65) {
      out.push({ id: 'band', severity: 'fix', title: "You're on 2.4 GHz with a strong signal", body: "You're close enough to the router for 5 GHz, which is usually 2–4× faster and far less crowded. Join the 5 GHz network, or turn on band steering." });
    }
    if (l.standard && /Wi-Fi 4|legacy/.test(l.standard)) {
      out.push({ id: 'oldwifi', severity: 'tip', title: `Old Wi-Fi standard (${l.standard})`, body: 'Either your router or this device is several generations old. A Wi-Fi 6 router is the biggest single upgrade for homes with many devices.' });
    }
    if (l.rxRate && i.plan?.down && l.rxRate < i.plan.down * 1.5) {
      out.push({ id: 'linkrate', severity: 'fix', title: `Wi-Fi link (${l.rxRate} Mbps) is slower than your plan`, body: `Real throughput is about half the link rate, so you can't get more than ~${Math.round(l.rxRate * 0.55)} Mbps here over Wi-Fi. Move closer, use 5 GHz, or use a cable.` });
    }
    for (const c of channelAdvice(i.wifi)) {
      if (c.current && c.current !== c.best && c.currentLoad > c.bestLoad + 1) out.push({ id: `chan-${c.band}`, severity: 'tip', title: `Crowded ${c.band} GHz channel`, body: c.text });
    }
  }

  if (cell && m.idle > 80) {
    out.push({ id: 'latency-cell', severity: 'tip', for: ['gamer'], title: `High ping on mobile data (${Math.round(m.idle)} ms)`, body: 'Mobile networks add delay, more so on a weak signal or 4G. For gaming, Wi-Fi or 5G with good signal is usually much better.' });
  }

  // Plan comparisons are about the home line; mobile data is a different network.
  if (!cell && i.plan?.down && m.down < i.plan.down * 0.6) {
    out.push({
      id: 'belowplan', severity: conn === 'wifi' ? 'tip' : 'fix',
      title: `Getting ${Math.round((m.down / i.plan.down) * 100)}% of your ${i.plan.down} Mbps plan`,
      body: conn === 'wifi' ? 'Before blaming the ISP, test once right next to the router, or with a cable. Wi-Fi often loses half the speed through a couple of walls.' : 'On a cable this is the ISP. Run the test at a few different times; if it stays low, raise a complaint with these numbers.',
    });
  }

  if (conn === 'cellular') {
    out.push({ id: 'cell', severity: 'tip', title: 'Mobile data varies a lot', body: 'Speed depends on the tower, how busy it is and where you stand. Near a window or outdoors is often 2× faster. Test in the same spot to compare networks fairly.' });
  }

  if (i.deviceCount && i.deviceCount > 15 && conn === 'wifi') {
    out.push({ id: 'crowd', severity: 'tip', title: `${i.deviceCount} devices share your Wi-Fi`, body: 'Each one takes turns talking on the air, even idle ones. Move stationary devices (TV, PC, console) to cables, and put smart-home gadgets on 2.4 GHz to keep 5 GHz free.' });
  }

  if (i.meta?.warp) out.push({ id: 'warp', severity: 'tip', title: 'Cloudflare WARP / VPN is on', body: 'Results reflect the VPN tunnel, not your raw ISP line. Turn it off for an honest ISP measurement.' });
  if (!cell && i.meta && i.meta.ipv6 === null) out.push({ id: 'ipv6', severity: 'tip', title: 'No IPv6', body: "Your connection doesn't support IPv6. Most things work fine without it, but some games and newer services connect faster with it. Many Indian ISPs enable it on request, or in the router's WAN settings." });

  if (!out.some((x) => x.severity === 'fix') && m.down >= 25) {
    out.push({ id: 'allgood', severity: 'good', title: 'Nothing to fix', body: cell ? 'This mobile connection is healthy right now. Speeds change with location and time, so test again where you usually use it.' : 'Your connection is healthy for everyday use. Run a test in the evening too, when ISPs are busiest.' });
  }

  const order: Record<Severity, number> = { fix: 0, tip: 1, good: 2 };
  return out.sort((a, b) => {
    const pa = a.for?.includes(i.profile as Profile) ? -0.5 : 0;
    const pb = b.for?.includes(i.profile as Profile) ? -0.5 : 0;
    return order[a.severity] + pa - (order[b.severity] + pb);
  });
}
