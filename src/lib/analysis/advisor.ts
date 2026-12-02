import { ACTIVITIES, DEVICE_TYPES, PLAN_TIERS } from '../../data/devices';
import type { DeviceEntry } from '../types';

export interface AdvisorLine {
  entry: DeviceEntry;
  down: number;
  up: number;
}

export interface Advice {
  peakDown: number; // expected busiest-hour demand
  peakUp: number;
  recDown: number; // rounded to a buyable tier, with headroom
  recUp: number;
  headroom: number;
  latencyCritical: boolean;
  totalDevices: number;
  lines: AdvisorLine[];
  /** Time to pull a 60 GB game update at the recommended speed. */
  bigDownloadSec: number;
}

/**
 * Peak demand = Σ(device count × activity rate × chance it's busy at peak).
 * Then add headroom (30 % base, 50 % if anything is latency-sensitive, because a saturated line
 * is what causes lag), never go below the 2 heaviest single streams, and round up to a real plan tier.
 */
export function advise(devices: DeviceEntry[]): Advice {
  const lines: AdvisorLine[] = devices.map((d) => {
    const a = ACTIVITIES[d.activity] ?? ACTIVITIES.browse;
    const t = DEVICE_TYPES[d.type];
    const duty = t?.duty ?? 0.6;
    // More units of the same thing are less likely to all be busy at once.
    const eff = d.count <= 1 ? d.count * duty : duty + (d.count - 1) * duty * 0.6;
    return { entry: d, down: a.down * eff, up: a.up * eff };
  });
  const latencyCritical = devices.some((d) => ACTIVITIES[d.activity]?.latencySensitive);
  const headroom = latencyCritical ? 1.5 : 1.3;
  const peakDown = lines.reduce((s, l) => s + l.down, 0);
  const peakUp = lines.reduce((s, l) => s + l.up, 0);

  const heaviest = devices
    .map((d) => ACTIVITIES[d.activity]?.down ?? 0)
    .sort((a, b) => b - a)
    .slice(0, 2)
    .reduce((a, b) => a + b, 0);

  const needDown = Math.max(peakDown * headroom, heaviest * 1.2, 20);
  const recDown = PLAN_TIERS.find((t) => t >= needDown) ?? PLAN_TIERS.at(-1)!;
  const needUp = Math.max(peakUp * headroom, latencyCritical ? 5 : 2);
  const recUp = Math.ceil(needUp / 5) * 5;

  return {
    peakDown,
    peakUp,
    recDown,
    recUp,
    headroom,
    latencyCritical,
    totalDevices: devices.reduce((s, d) => s + d.count, 0),
    lines,
    bigDownloadSec: (60e9 * 8) / (recDown * 1e6),
  };
}

export type FitVerdict = 'under' | 'right' | 'over' | 'unknown';

/** Compares what you need with what you pay for and what you actually get. */
export function planFit(a: Advice, planDown: number | null, measuredDown: number | null) {
  if (!planDown) return { verdict: 'unknown' as FitVerdict, text: 'Add your plan speed to compare.' };
  const need = a.recDown;
  if (planDown < need * 0.8)
    return { verdict: 'under' as FitVerdict, text: `Your ${planDown} Mbps plan is below the ~${need} Mbps your home needs at peak. Expect buffering when everyone is online.` };
  if (planDown > need * 3 && planDown >= 200)
    return { verdict: 'over' as FitVerdict, text: `You pay for ${planDown} Mbps but your peak need is ~${Math.round(a.peakDown)} Mbps. A ${need} Mbps plan would feel the same day to day.` };
  let text = `Your ${planDown} Mbps plan covers your peak need of ~${Math.round(a.peakDown)} Mbps with room to spare.`;
  if (measuredDown && measuredDown < planDown * 0.6)
    text += ` But you measured only ${Math.round(measuredDown)} Mbps, so the bottleneck is likely your Wi-Fi or the ISP, not the plan.`;
  return { verdict: 'right' as FitVerdict, text };
}
