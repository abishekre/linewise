// Guided checks: start from the user's problem ("calls freeze"), run the tests that can explain
// it, and answer that problem in plain words, with the most likely cause first.

import { bufferbloat, levelLabel, useCaseGrades, type Level, type Metrics } from './grade';
import type { Finding, StabilityStats } from './stability';
import type { ConnKind, PlanInfo } from '../types';

export type Problem = 'slow' | 'calls' | 'games' | 'room' | 'plan';

export interface ProblemDef {
  id: Problem;
  label: string;
  /** what we will run, shown before starting so nothing is a surprise */
  runs: string;
  minutes: number;
  /** checks that are really a link to an existing tool */
  href?: string;
}

export const PROBLEMS: ProblemDef[] = [
  { id: 'slow', label: 'Everything feels slow', runs: 'A speed test, compared with the plan you pay for', minutes: 0.5 },
  { id: 'calls', label: 'Calls freeze or drop', runs: 'A speed test, then 1 minute watching for drops and lost audio', minutes: 1.5 },
  { id: 'games', label: 'Games lag', runs: 'A speed test, ping to game server regions, then 1 minute watching for spikes', minutes: 1.7 },
  { id: 'room', label: 'Wi-Fi is bad in one room', runs: 'A quick test in each room to find the dead zones', minutes: 2, href: '#/home/rooms' },
  { id: 'plan', label: 'Should I change plan or ISP?', runs: 'Size your plan from your devices, then check your ISP against it', minutes: 2, href: '#/plan' },
];

export interface RegionPing {
  id: string;
  name: string;
  ms: number | null;
}

export interface GuidedInput {
  problem: Problem;
  m: Metrics;
  conn: ConnKind;
  plan?: PlanInfo;
  stab?: StabilityStats | null;
  regions?: RegionPing[];
}

export interface GuidedResult {
  level: Level;
  headline: string;
  findings: Finding[];
  next: { label: string; href: string }[];
}

const isOk = (l: Level) => l === 'great' || l === 'good';

/** The fix for lag under load depends on where the queue is. */
const bloatFix = (conn: ConnKind) =>
  conn === 'cellular'
    ? 'On mobile data the queue is in the mobile network, so no setting fixes it. Pause updates and downloads on this phone during calls and games, or use Wi-Fi.'
    : 'Turn on QoS / Smart Queue (SQM) in your router, set to about 90% of your plan speed, so calls and games skip ahead of downloads.';

export function guidedVerdict(i: GuidedInput): GuidedResult {
  const { m, conn, stab } = i;
  const g = Object.fromEntries(useCaseGrades(m).map((u) => [u.id, u])) as Record<string, ReturnType<typeof useCaseGrades>[number]>;
  const b = bufferbloat(m);
  const wifi = conn === 'wifi';
  const findings: Finding[] = [];
  const next: GuidedResult['next'] = [];

  if (i.problem === 'slow') {
    const plan = i.plan?.down ?? null;
    const pct = plan ? (m.down / plan) * 100 : null;
    let level: Level = g.browsing.level;
    let headline: string;
    if (conn === 'cellular') {
      const lvl: Level = m.down >= 25 ? 'good' : m.down >= 10 ? 'ok' : 'poor';
      return {
        level: lvl,
        headline: `${Math.round(m.down)} Mbps on mobile data right now${m.down < 10 ? ', which is slow for today\'s apps' : ''}.`,
        findings: [
          { severity: m.down < 10 ? 'fix' : 'tip', title: 'Mobile speed depends on where you stand', body: 'Near a window or outdoors is often twice as fast. If a nearby spot is much better, it is the signal, not the plan. Your home broadband plan does not apply to mobile data.' },
          ...(b && b.added >= 60 ? [{ severity: 'tip' as const, title: `Lag jumps +${Math.round(b.added)} ms when busy`, body: bloatFix(conn) }] : []),
        ],
        next: [{ label: 'Compare with Wi-Fi', href: '#/home/rooms' }],
      };
    }
    if (pct != null && pct < 50) {
      level = pct < 25 ? 'bad' : 'poor';
      headline = `You're getting ${Math.round(pct)}% of the ${plan} Mbps you pay for.`;
      if (wifi) {
        findings.push({ severity: 'fix', title: 'Check if it is the Wi-Fi first', body: 'Run the same test next to the router, or with a cable. If it jumps up, your Wi-Fi is the bottleneck, not the ISP. The Wi-Fi doctor shows signal and channel congestion.' });
        next.push({ label: 'Open the Wi-Fi doctor', href: '#/home/wifi' });
      }
      findings.push({ severity: wifi ? 'tip' : 'fix', title: 'Restart the router, then test at a quiet hour', body: 'If speed stays under half the plan on a cable or next to the router, especially at different times of day, you have a fair complaint. The ISP check builds the evidence for you.' });
      next.push({ label: 'Build an ISP report', href: '#/isp' });
    } else if (b && b.added >= 60) {
      level = b.added >= 200 ? 'poor' : 'ok';
      headline = `Speed is fine, but the line clogs when busy (+${Math.round(b.added)} ms).`;
      findings.push({ severity: 'fix', title: 'Requests wait behind downloads', body: `Pages feel slow because every request queues behind big transfers. ${bloatFix(conn)}` });
    } else if (m.down < 10) {
      level = 'poor';
      headline = `${m.down.toFixed(1)} Mbps is slow for today's apps.`;
      findings.push({ severity: 'fix', title: 'Your plan (or signal) is the limit', body: 'Modern sites and apps assume 10+ Mbps per person. See what plan size your devices actually need.' });
      next.push({ label: 'Size my plan', href: '#/plan' });
    } else {
      headline = pct != null ? `Your line delivers ${Math.round(pct)}% of your plan, and it's responsive.` : `Your connection looks healthy: ${Math.round(m.down)} Mbps and ${Math.round(m.idle)} ms ping.`;
      findings.push({ severity: 'good', title: 'The connection is not the bottleneck', body: 'If one site or app is slow, check whether it is up. The toolbox tests popular services. A slow device (old phone, many browser tabs) is also a common cause.' });
      next.push({ label: 'Is it me or them?', href: '#/tools' });
      if (!plan) next.push({ label: 'Add your plan speed', href: '#/isp' });
    }
    return { level, headline, findings, next };
  }

  if (i.problem === 'calls') {
    const issues: Finding[] = [];
    if (stab?.drops.length) issues.push({ severity: 'fix', title: `The connection dropped ${stab.drops.length} time${stab.drops.length > 1 ? 's' : ''} in a minute`, body: wifi ? 'That freezes calls outright. On Wi-Fi it is usually a weak signal or interference: move closer, switch to 5 GHz or use a cable for important calls.' : 'That freezes calls outright. Run this a few more times; repeated drops on a cable are a line fault the ISP must fix.' });
    if (stab && stab.lossPct >= 1) issues.push({ severity: 'fix', title: `${stab.lossPct.toFixed(1)}% of probes lost`, body: 'Lost packets make voices robotic and video freeze for a moment. Above 1% is noticeable.' });
    if ((m.up ?? 0) < 3) issues.push({ severity: 'fix', title: `Upload is only ${(m.up ?? 0).toFixed(1)} Mbps`, body: 'Your camera needs about 3 Mbps up for HD. Turn video off when the call stutters, or ask your ISP for a plan with faster upload.' });
    if (b && b.added >= 60) issues.push({ severity: 'fix', title: `Delay jumps +${Math.round(b.added)} ms when the connection is busy`, body: `If calls freeze when something else is downloading, this is why. ${bloatFix(conn)}` });
    if (stab && stab.jitter >= 25) issues.push({ severity: 'tip', title: `Ping wobbles ±${Math.round(stab.jitter)} ms`, body: 'Call apps buffer some jitter, but this much causes choppy audio. Usually Wi-Fi interference.' });
    const level: Level = issues.some((f) => f.severity === 'fix') ? (stab?.drops.length || (stab?.lossPct ?? 0) > 3 ? 'bad' : 'poor') : g.calls.level;
    const headline = issues.length ? `Calls ${level === 'bad' ? 'will freeze' : 'may stutter'} on this connection. Main cause: ${issues[0].title.toLowerCase()}.` : 'Calls should be smooth right now: no drops, no lost audio, enough upload.';
    if (!issues.length) issues.push({ severity: 'good', title: 'The connection was steady for the whole minute', body: 'If calls still freeze, it may happen only at certain times. Run a 30-minute stability check during a call, or check the call app\'s own status page.' });
    next.push({ label: 'Run a longer stability check', href: '#/test/stability' });
    if (wifi) next.push({ label: 'Check Wi-Fi signal', href: '#/home/wifi' });
    return { level, headline, findings: issues, next };
  }

  if (i.problem === 'games') {
    const issues: Finding[] = [];
    const reg = (i.regions ?? []).filter((r) => r.ms != null).sort((a, b2) => a.ms! - b2.ms!);
    const best = reg[0];
    if (stab?.drops.length) issues.push({ severity: 'fix', title: `${stab.drops.length} disconnect${stab.drops.length > 1 ? 's' : ''} in a minute`, body: wifi ? 'Games drop the match on these. Use a cable for gaming if at all possible; Wi-Fi drops are rarely the ISP.' : 'On a cable this is a line fault. Repeat the check; if drops recur, raise it with the ISP with the times.' });
    if (b && b.added >= 30) issues.push({ severity: b.added >= 60 ? 'fix' : 'tip', title: `Lag spikes +${Math.round(b.added)} ms when the connection is busy`, body: `The #1 cause of "fine alone, laggy when others are online". ${bloatFix(conn)}` });
    if (stab && stab.spikePct >= 2) issues.push({ severity: 'tip', title: `${stab.spikes} lag spikes in a minute`, body: `Pings jumped above ${Math.round(stab.spikeAt)} ms. ${wifi ? 'On Wi-Fi this is usually interference; a cable fixes it.' : 'Check for downloads or cloud backups on other devices.'}` });
    if (m.jitter > 10 || (stab && stab.jitter > 10)) issues.push({ severity: 'tip', title: `Ping wobbles ±${Math.round(Math.max(m.jitter, stab?.jitter ?? 0))} ms`, body: 'This feels like rubber-banding. Wi-Fi is the usual culprit; a cable typically brings jitter under 2 ms.' });
    if (best && best.ms! > 60) issues.push({ severity: 'tip', title: `Nearest game region is ${Math.round(best.ms!)} ms away`, body: 'Distance sets a floor no setting can fix. Pick the closest server region in your game.' });
    const level: Level = issues.some((f) => f.severity === 'fix') ? 'poor' : issues.length ? 'ok' : g.gaming.level;
    const headline = issues.length
      ? `${levelLabel[level]} for gaming. Biggest problem: ${issues[0].title.toLowerCase()}.`
      : `Great for gaming: ${Math.round(m.idle)} ms ping, steady, and no spikes under load.`;
    if (best) issues.push({ severity: 'good', title: `Best region: ${best.name} (${Math.round(best.ms!)} ms)`, body: reg.slice(1, 4).map((r) => `${r.name} ${Math.round(r.ms!)} ms`).join(' · ') });
    next.push({ label: 'All region pings', href: '#/tools' });
    return { level, headline, findings: issues, next };
  }

  // 'room' and 'plan' are links into existing tools.
  return { level: 'ok', headline: '', findings: [], next: [] };
}

export const isGood = isOk;
