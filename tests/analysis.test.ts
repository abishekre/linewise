import { describe, expect, it } from 'vitest';
import { bufferbloat, useCaseGrades, verdict, fmtMbps, type Metrics } from '../src/lib/analysis/grade';
import { advise, planFit } from '../src/lib/analysis/advisor';
import { ispReport } from '../src/lib/analysis/isp';
import { insights } from '../src/lib/analysis/insights';
import { stats } from '../src/lib/engine/speed';
import { identifyRouter } from '../src/data/routers';
import { guessDevice } from '../src/lib/oui';
import type { TestRecord } from '../src/lib/types';

const good: Metrics = { down: 300, up: 280, idle: 8, jitter: 1.5, loadedDown: 14, loadedUp: 18 };
const bloated: Metrics = { down: 95, up: 9, idle: 22, jitter: 4, loadedDown: 260, loadedUp: 410 };

describe('latency stats', () => {
  it('median, p90, jitter', () => {
    const s = stats([10, 12, 11, 30, 10]);
    expect(s.median).toBe(11);
    expect(s.min).toBe(10);
    expect(s.jitter).toBeCloseTo((2 + 1 + 19 + 20) / 4);
  });
  it('empty input is NaN, not a crash', () => expect(Number.isNaN(stats([]).median)).toBe(true));
});

describe('grading', () => {
  it('bufferbloat grades on the added latency', () => {
    expect(bufferbloat(good)).toEqual({ grade: 'A', added: 10 });
    expect(bufferbloat(bloated)).toEqual({ grade: 'D', added: 388 }); // 410 - 22
    expect(bufferbloat({ ...bloated, loadedUp: 500 })!.grade).toBe('F');
    expect(bufferbloat({ ...good, loadedDown: null, loadedUp: null })).toBeNull();
  });

  it('a fast, steady line is great for everything', () => {
    const g = Object.fromEntries(useCaseGrades(good).map((u) => [u.id, u.level]));
    expect(g).toMatchObject({ gaming: 'great', calls: 'great', streaming: 'great', uploads: 'great' });
    expect(verdict(good)).toMatch(/Handles 4K, calls and gaming/);
  });

  it('a fast but bloated line is called out for gaming, not streaming', () => {
    const g = Object.fromEntries(useCaseGrades(bloated).map((u) => [u.id, u.level]));
    expect(g.streaming).toBe('great');
    expect(['poor', 'bad']).toContain(g.gaming);
    expect(verdict(bloated)).toMatch(/lag spikes/);
  });

  it('formats speeds with sensible precision', () => {
    expect(fmtMbps(5.123)).toBe('5.12');
    expect(fmtMbps(51.04)).toBe('51.0');
    expect(fmtMbps(940.2)).toBe('940');
    expect(fmtMbps(1234)).toBe('1.23');
    expect(fmtMbps(null)).toBe('—');
  });
});

describe('plan advisor', () => {
  it('rounds to a real plan tier with headroom', () => {
    const a = advise([
      { id: '1', type: 'tv', count: 1, activity: 'uhd' },
      { id: '2', type: 'phone', count: 3, activity: 'browse' },
    ]);
    expect(a.peakDown).toBeGreaterThan(20);
    expect([30, 40, 50, 75, 100]).toContain(a.recDown);
    expect(a.recDown).toBeGreaterThanOrEqual(a.peakDown * a.headroom);
  });

  it('adds more headroom and minimum upload for latency-sensitive homes', () => {
    const a = advise([{ id: '1', type: 'console', count: 1, activity: 'gaming' }]);
    expect(a.latencyCritical).toBe(true);
    expect(a.headroom).toBe(1.5);
    expect(a.recUp).toBeGreaterThanOrEqual(5);
  });

  it('never recommends below 20 Mbps', () => {
    expect(advise([{ id: '1', type: 'iot', count: 2, activity: 'smarthome' }]).recDown).toBeGreaterThanOrEqual(20);
  });

  it('flags overpaying and blames Wi-Fi when measured speed is far below plan', () => {
    const a = advise([{ id: '1', type: 'phone', count: 2, activity: 'browse' }]);
    expect(planFit(a, 1000, null).verdict).toBe('over');
    const b = advise([{ id: '1', type: 'tv', count: 2, activity: 'uhd' }]);
    expect(planFit(b, 150, 60).text).toMatch(/bottleneck/);
  });
});

const rec = (down: number, hour: number, conn: TestRecord['conn'] = 'ethernet', day = 1): TestRecord => ({
  id: `${down}-${hour}-${day}`, at: new Date(2026, 10, day, hour, 0).getTime(), conn, down, up: 50, idle: 12, jitter: 2,
  loadedDown: 20, loadedUp: 25, peakDown: down, peakUp: 50, bytesUsed: 1e8, source: 'cloudflare',
});

describe('ISP report card', () => {
  const plan = { isp: 'Test', down: 100, up: 100, priceMonthly: 800 };

  it('needs at least 3 tests', () => {
    expect(ispReport([rec(90, 10)], plan).verdict).toBe('need-data');
  });

  it('keeps a good ISP', () => {
    const r = ispReport([rec(95, 9), rec(92, 14), rec(90, 20), rec(94, 22, 'ethernet', 2)], plan);
    expect(r.verdict).toBe('keep');
    expect(r.costPerMbps).toBe(8);
  });

  it('suggests switching when wired tests are under half of plan', () => {
    expect(ispReport([rec(35, 9), rec(40, 14), rec(38, 20)], plan).verdict).toBe('switch');
  });

  it('blames Wi-Fi first when every test was wireless', () => {
    expect(ispReport([rec(35, 9, 'wifi'), rec(40, 14, 'wifi'), rec(38, 20, 'wifi')], plan).verdict).toBe('fix-wifi');
  });

  it('detects evening congestion', () => {
    const r = ispReport([rec(95, 9), rec(96, 11), rec(40, 20), rec(45, 21), rec(93, 15)], plan);
    expect(r.eveningDrop!).toBeGreaterThan(0.35);
    expect(r.verdict).toBe('congested');
  });
});

describe('insights', () => {
  it('recommends QoS/SQM for bufferbloat and flags asymmetric upload', () => {
    const ids = insights({ m: bloated, conn: 'ethernet' }).map((i) => i.id);
    expect(ids).toContain('bloat');
    expect(ids).toContain('asym');
  });

  it('tells a close 2.4 GHz user to move to 5 GHz', () => {
    const ids = insights({ m: good, conn: 'wifi', wifi: { os: 'windows', link: { band: '2.4', rssi: -50, channel: 6 }, neighbors: [] } }).map((i) => i.id);
    expect(ids).toContain('band');
  });

  it('puts fixes before tips before good news', () => {
    const list = insights({ m: bloated, conn: 'wifi', plan: { isp: '', down: 300, up: null, priceMonthly: null } });
    const order = list.map((i) => i.severity);
    expect(order.indexOf('fix')).toBeLessThan(order.lastIndexOf('tip'));
  });
});

describe('router & device identification', () => {
  it('treats a ZTE box on Jio as JioFiber', () => {
    expect(identifyRouter('Zte', 'Reliance Jio Infocomm', '192.168.29.1')?.id).toBe('jiofiber');
    expect(identifyRouter('Zte', 'Reliance Jio Infocomm')?.id).toBe('jiofiber');
  });
  it('recognises retail brands and Indian ONT makers', () => {
    expect(identifyRouter('Tp-Link Systems', 'ACT Fibernet')?.id).toBe('tplink');
    expect(identifyRouter('Netlink Ict', 'Kerala Vision Broad Band')?.id).toBe('ont');
  });
  it('guesses device kinds from vendor names', () => {
    expect(guessDevice('Espressif', false).kind).toBe('iot');
    expect(guessDevice('Hikvision Digital', false).kind).toBe('camera');
    expect(guessDevice(null, true).label).toMatch(/Private/);
  });
});
