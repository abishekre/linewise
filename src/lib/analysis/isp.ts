import type { PlanInfo, TestRecord } from '../types';

export type IspVerdict = 'need-data' | 'keep' | 'fix-wifi' | 'complain' | 'switch' | 'congested';

export interface IspReport {
  n: number;
  verdict: IspVerdict;
  confidence: 'low' | 'medium' | 'high';
  headline: string;
  reasons: string[];
  medianPct: number | null; // median measured / advertised
  hitRate: number | null; // share of tests at ≥ 80 % of advertised
  eveningDrop: number | null; // 1 - evening median / off-peak median
  costPerMbps: number | null;
  medianDown: number;
  medianIdle: number;
  spreadHours: number;
}

const median = (a: number[]) => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const isEvening = (ts: number) => {
  const h = new Date(ts).getHours();
  return h >= 19 && h < 23;
};

/**
 * One test proves nothing about an ISP. We need several, ideally at different times of day,
 * and we discount Wi-Fi tests because a weak signal looks exactly like a bad ISP.
 */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** "Kerala Vision Broad Band" vs "Kerala Vision Broadband Pvt" → same provider. */
export function sameIsp(a?: string, b?: string): boolean {
  if (!a || !b) return true; // unknown: don't exclude
  const x = norm(a);
  const y = norm(b);
  return x.includes(y) || y.includes(x) || x.slice(0, 8) === y.slice(0, 8);
}

/** Tests that say something about this provider's home line. */
export function ispTests(history: TestRecord[], plan: PlanInfo): TestRecord[] {
  return history.filter((t) => t.source !== 'quick' && t.conn !== 'cellular' && sameIsp(t.isp, plan.isp));
}

export function ispReport(history: TestRecord[], plan: PlanInfo): IspReport {
  const tests = ispTests(history, plan); // room-survey quick tests are too short; mobile data is another network
  const wired = tests.filter((t) => t.conn === 'ethernet');
  const wifi = tests.filter((t) => t.conn === 'wifi' || t.conn === 'unknown');
  const pool = wired.length >= 3 ? wired : tests.filter((t) => t.conn !== 'cellular');
  const n = pool.length;
  const downs = pool.map((t) => t.down);
  const medianDown = median(downs);
  const medianIdle = median(pool.map((t) => t.idle));
  const hours = new Set(pool.map((t) => Math.floor(new Date(t.at).getHours() / 3)));
  const spreadHours = hours.size * 3;

  const adv = plan.down ?? null;
  const pcts = adv ? downs.map((d) => d / adv) : [];
  const medianPct = adv && n ? median(pcts) : null;
  const hitRate = adv && n ? pcts.filter((p) => p >= 0.8).length / n : null;

  const eve = pool.filter((t) => isEvening(t.at)).map((t) => t.down);
  const off = pool.filter((t) => !isEvening(t.at)).map((t) => t.down);
  const eveningDrop = eve.length >= 2 && off.length >= 2 ? 1 - median(eve) / median(off) : null;
  const costPerMbps = plan.priceMonthly && adv ? plan.priceMonthly / adv : null;

  const reasons: string[] = [];
  const confidence: IspReport['confidence'] = n >= 8 && spreadHours >= 9 ? 'high' : n >= 3 && spreadHours >= 6 ? 'medium' : 'low';

  if (n < 3) {
    return {
      n, verdict: 'need-data', confidence: 'low',
      headline: `Run ${3 - n} more test${3 - n === 1 ? '' : 's'} at different times of day for a fair verdict.`,
      reasons: ['A single test can be skewed by one busy moment, another device downloading, or a weak spot in the room.'],
      medianPct, hitRate, eveningDrop, costPerMbps, medianDown, medianIdle, spreadHours,
    };
  }

  if (medianPct != null) reasons.push(`You typically get ${Math.round(medianPct * 100)}% of the ${adv} Mbps you pay for.`);
  if (hitRate != null) reasons.push(`${Math.round(hitRate * 100)}% of tests reached at least 80% of the plan speed.`);
  if (eveningDrop != null && eveningDrop > 0.05) reasons.push(`Evenings (7–11 pm) are ${Math.round(eveningDrop * 100)}% slower than the rest of the day.`);
  if (Number.isFinite(medianIdle)) reasons.push(`Typical ping: ${Math.round(medianIdle)} ms.`);
  if (costPerMbps != null) reasons.push(`You pay ₹${costPerMbps.toFixed(1)} per Mbps per month.`);

  const onlyWifi = wired.length === 0 && wifi.length > 0;
  let verdict: IspVerdict = 'keep';
  let headline = 'Your ISP is delivering what you pay for. No reason to switch.';

  if (eveningDrop != null && eveningDrop > 0.35) {
    verdict = 'congested';
    headline = 'Your ISP gets congested in the evenings. That is the ISP, not your setup.';
  }
  if (medianPct != null && medianPct < 0.5) {
    if (onlyWifi) {
      verdict = 'fix-wifi';
      headline = 'Speeds are well below your plan, but every test was over Wi-Fi. Test once with a cable or right next to the router before blaming the ISP.';
    } else {
      verdict = 'switch';
      headline = 'You get under half of what you pay for. Raise a complaint, and compare other ISPs in your area if it continues.';
    }
  } else if (medianPct != null && medianPct < 0.75 && verdict === 'keep') {
    verdict = onlyWifi ? 'fix-wifi' : 'complain';
    headline = onlyWifi
      ? 'Somewhat below plan, but all over Wi-Fi. Check the Wi-Fi first; it is the usual culprit.'
      : 'Consistently below plan. Contact support with these results; they often fix line or port issues.';
  }
  if (Number.isFinite(medianIdle) && medianIdle > 80 && verdict === 'keep') {
    verdict = 'complain';
    headline = 'Speed is fine but latency is high for your region. Gamers may want an ISP with better routing.';
  }

  return { n, verdict, confidence, headline, reasons, medianPct, hitRate, eveningDrop, costPerMbps, medianDown, medianIdle, spreadHours };
}

/**
 * A complaint the user can paste into an ISP chat, email or support ticket: plain, factual,
 * with the measurements and the method, and a specific request. No accusations.
 */
export function complaintText(rep: IspReport, tests: TestRecord[], plan: PlanInfo, meta?: { ip?: string; city?: string } | null): string {
  const fmt = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : v >= 100 ? v.toFixed(0) : v.toFixed(1));
  const connName = { wifi: 'Wi-Fi', cellular: 'mobile', ethernet: 'cable', unknown: 'unknown' } as const;
  const rows = [...tests]
    .sort((a, b) => b.at - a.at)
    .slice(0, 12)
    .map((t) => `- ${new Date(t.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} (${connName[t.conn]}): ${fmt(t.down)} Mbps down, ${fmt(t.up)} Mbps up, ${Math.round(t.idle)} ms ping`);
  const lines = [
    `Subject: Speeds below my ${plan.down ?? '?'} Mbps plan${plan.isp ? ` (${plan.isp})` : ''}`,
    '',
    'Hello,',
    '',
    `I am on the ${plan.down ?? '?'} Mbps${plan.up ? ` / ${plan.up} Mbps` : ''} plan${plan.priceMonthly ? ` (₹${plan.priceMonthly}/month)` : ''}. Over ${rep.n} test${rep.n === 1 ? '' : 's'} my connection has measured:`,
    '',
    `- Median download: ${fmt(rep.medianDown)} Mbps${rep.medianPct != null ? ` (${Math.round(rep.medianPct * 100)}% of the plan)` : ''}`,
    rep.hitRate != null ? `- Tests reaching at least 80% of the plan: ${Math.round(rep.hitRate * 100)}%` : null,
    rep.eveningDrop != null && rep.eveningDrop > 0.1 ? `- Evening (7–11 pm) speeds are ${Math.round(rep.eveningDrop * 100)}% lower than the rest of the day` : null,
    `- Median ping: ${Math.round(rep.medianIdle)} ms`,
    '',
    'Individual tests:',
    ...rows,
    '',
    `Tests were run with Linewise against Cloudflare's speed-test network${tests.some((t) => t.conn === 'ethernet') ? ', including tests over a cable to rule out Wi-Fi' : ''}.${meta?.ip ? ` My public IP is ${meta.ip}${meta.city ? ` (${meta.city})` : ''}.` : ''}`,
    '',
    'Please check the line and the network serving my area, and let me know what you find. If the plan speed cannot be delivered, I would like to discuss a fix or an adjustment to my bill.',
    '',
    'Thank you.',
  ];
  return lines.filter((l): l is string => l !== null).join('\n').replace(/\n{3,}/g, '\n\n');
}
