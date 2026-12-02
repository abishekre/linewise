import { describe, expect, it } from 'vitest';
import { connectionScore, extremes, speedMeans, type Metrics } from '../src/lib/analysis/grade';
import { analyzeStability, columns, diagnose, suitability, type Probe } from '../src/lib/analysis/stability';
import { guidedVerdict } from '../src/lib/analysis/guided';

const mine: Metrics = { down: 51, up: 50, idle: 11, jitter: 1.9, loadedDown: 20, loadedUp: 18 };
const fibre: Metrics = { down: 300, up: 280, idle: 8, jitter: 1.5, loadedDown: 14, loadedUp: 18 };
const bloated: Metrics = { down: 95, up: 9, idle: 22, jitter: 4, loadedDown: 260, loadedUp: 410 };
const dsl: Metrics = { down: 6, up: 0.8, idle: 45, jitter: 12, loadedDown: 400, loadedUp: 700 };

describe('connection score', () => {
  it('ranks lines the way people experience them', () => {
    const s = [fibre, mine, bloated, dsl].map((m) => connectionScore(m).score);
    expect(s[0]).toBeGreaterThan(s[1]);
    expect(s[1]).toBeGreaterThan(s[2]);
    expect(s[2]).toBeGreaterThan(s[3]);
  });
  it('a fast, steady 50/50 line scores "good"', () => {
    const r = connectionScore(mine);
    expect(r.score).toBeGreaterThanOrEqual(80);
    expect(r.score).toBeLessThan(92);
    expect(r.level).toBe('good');
  });
  it('heavy bufferbloat drags a fast line down', () => {
    expect(connectionScore(bloated).score).toBeLessThan(70);
  });
  it('stays within 0–100', () => {
    const r = connectionScore({ down: 5000, up: 5000, idle: 1, jitter: 0, loadedDown: 1, loadedUp: 1 });
    expect(r.score).toBe(100);
    expect(connectionScore({ down: 0.1, up: 0.01, idle: 900, jitter: 300, loadedDown: 3000, loadedUp: 3000 }).score).toBe(0);
  });
  it('picks the strongest and weakest use', () => {
    const e = extremes(bloated);
    expect(e.worst.id).toBe('gaming');
    expect(['streaming', 'browsing']).toContain(e.best.id);
  });
  it('translates speed into plain words', () => {
    expect(speedMeans(51)).toMatch(/2 GB movie in 5 min, or 4K on 2 screens/);
  });
});

const steady = (n: number, base = 12): Probe[] => Array.from({ length: n }, (_, i) => ({ t: i * 500, ms: base + (i % 3) }));

describe('stability analysis', () => {
  it('a clean run is rock steady and scores high', () => {
    const s = analyzeStability(steady(120), { intervalMs: 500 });
    expect(s.failed).toBe(0);
    expect(s.drops).toEqual([]);
    expect(s.longestStableMs).toBe(60000);
    expect(s.score).toBeGreaterThanOrEqual(90);
    expect(diagnose(s)[0].title).toBe('Rock steady');
  });

  it('counts 3+ consecutive failures as one drop, isolated failures as loss only', () => {
    const p = steady(120);
    p[10].ms = null; // isolated
    for (let i = 50; i < 56; i++) p[i].ms = null; // 3 s drop
    const s = analyzeStability(p, { intervalMs: 500 });
    expect(s.failed).toBe(7);
    expect(s.drops).toHaveLength(1);
    expect(s.drops[0]).toEqual({ t: 25000, dur: 3000 });
    expect(s.lossPct).toBeCloseTo((7 / 120) * 100);
    expect(s.longestStableMs).toBe((120 - 56) * 500);
    expect(s.score).toBeLessThan(70);
    const d = diagnose(s, { conn: 'wifi' });
    expect(d[0].severity).toBe('fix');
    expect(d[0].title).toMatch(/1 drop, the longest 3 s/);
    const calls = suitability(s).find((x) => x.id === 'calls')!;
    expect(['poor', 'bad']).toContain(calls.level);
  });

  it('flags spikes well above the typical ping', () => {
    const p = steady(100, 20);
    p[30].ms = 400;
    p[31].ms = 250;
    p[70].ms = 35; // within noise, not a spike
    const s = analyzeStability(p, { intervalMs: 500 });
    expect(s.spikes).toBe(2);
    expect(s.highest).toEqual({ t: 15000, ms: 400 });
  });

  it('bins a long run into drawable columns', () => {
    const p = steady(3600);
    p[100].ms = null;
    const c = columns(p, 1_800_000, 360);
    expect(c).toHaveLength(360);
    expect(c.reduce((s, x) => s + x.count, 0)).toBe(3600);
    expect(c[10].failed).toBe(1);
  });
});

describe('guided checks', () => {
  it('slow + Wi-Fi + well under plan → check the Wi-Fi first', () => {
    const r = guidedVerdict({ problem: 'slow', m: { ...mine, down: 20 }, conn: 'wifi', plan: { isp: 'X', down: 100, up: 100, priceMonthly: null } });
    expect(r.headline).toMatch(/20% of the 100 Mbps/);
    expect(r.findings[0].title).toMatch(/Wi-Fi/);
    expect(r.next.map((n) => n.href)).toContain('#/home/wifi');
  });

  it('calls with drops → names the drop as the main cause', () => {
    const p = steady(120);
    for (let i = 40; i < 46; i++) p[i].ms = null;
    const stab = analyzeStability(p, { intervalMs: 500 });
    const r = guidedVerdict({ problem: 'calls', m: mine, conn: 'wifi', stab });
    // A 3-second freeze every minute is a broken call, not a stutter.
    expect(r.level).toBe('bad');
    expect(r.headline).toMatch(/^Calls will freeze.*dropped 1 time/);
  });

  it('games on a clean line → great, with the best region named', () => {
    const stab = analyzeStability(steady(120, 10), { intervalMs: 500 });
    const r = guidedVerdict({ problem: 'games', m: fibre, conn: 'ethernet', stab, regions: [{ id: 'sg', name: 'Singapore', ms: 60 }, { id: 'bom', name: 'Mumbai', ms: 18 }] });
    expect(r.headline).toMatch(/^Great for gaming/);
    expect(r.findings.at(-1)!.title).toBe('Best region: Mumbai (18 ms)');
  });

  it('games with bufferbloat → QoS advice first', () => {
    const r = guidedVerdict({ problem: 'games', m: bloated, conn: 'ethernet', stab: analyzeStability(steady(120), { intervalMs: 500 }) });
    expect(r.findings[0].title).toMatch(/Lag spikes \+\d+ ms/);
  });
});

import { insights } from '../src/lib/analysis/insights';
import { ispTests, sameIsp } from '../src/lib/analysis/isp';
import { tzOffset } from '../src/lib/engine/meta';
import type { TestRecord } from '../src/lib/types';

describe('advice fits the connection', () => {
  it('never tells a mobile-data user to change router settings', () => {
    const tips = insights({ m: bloated, conn: 'cellular', meta: { ipv6: null }, plan: { isp: 'X', down: 300, up: 300, priceMonthly: null } });
    const text = tips.map((t) => t.title + ' ' + t.body).join(' ');
    expect(text).not.toMatch(/router/i);
    expect(tips.some((t) => t.id === 'belowplan')).toBe(false); // home plan doesn't apply to mobile data
    expect(tips.some((t) => t.id === 'ipv6')).toBe(false);
  });
  it('still gives router QoS advice on Wi-Fi', () => {
    expect(insights({ m: bloated, conn: 'wifi' }).find((t) => t.id === 'bloat')!.body).toMatch(/QoS/);
  });
  it('guided checks on mobile data talk about signal, not plans or routers', () => {
    const r = guidedVerdict({ problem: 'slow', m: { ...bloated, down: 8 }, conn: 'cellular', plan: { isp: 'X', down: 100, up: 100, priceMonthly: null } });
    expect(r.headline).toMatch(/mobile data/);
    expect(JSON.stringify(r)).not.toMatch(/router/i);
  });
});

describe('ISP history', () => {
  const rec = (isp: string, conn: TestRecord['conn']): TestRecord => ({ id: isp + conn, at: 0, conn, down: 50, up: 50, idle: 10, jitter: 1, loadedDown: 20, loadedUp: 20, peakDown: 60, peakUp: 60, bytesUsed: 1, isp, source: 'cloudflare' });
  it('matches provider names loosely', () => {
    expect(sameIsp('Kerala Vision Broad Band', 'Kerala Vision Broadband Pvt')).toBe(true);
    expect(sameIsp('Reliance Jio Infocomm', 'Kerala Vision Broad Band')).toBe(false);
  });
  it('leaves mobile data and other networks out of the verdict', () => {
    const t = ispTests([rec('Kerala Vision Broad Band', 'wifi'), rec('Reliance Jio', 'wifi'), rec('Kerala Vision Broad Band', 'cellular')], { isp: 'Kerala Vision Broad Band', down: 100, up: 100, priceMonthly: null });
    expect(t).toHaveLength(1);
  });
});

describe('VPN hint', () => {
  it('treats time-zone aliases as the same place', () => {
    expect(tzOffset('Asia/Calcutta')).toBe(tzOffset('Asia/Kolkata'));
    expect(tzOffset('Asia/Kolkata')).toBe(330);
    expect(tzOffset('Europe/London')).not.toBe(330);
  });
});

import { inferConn, netKey } from '../src/lib/analysis/conntype';

describe('connection type without asking', () => {
  it('trusts the browser when it reports the type (Android Chrome)', () => {
    expect(inferConn({ api: 'cellular', os: 'android' })).toMatchObject({ kind: 'cellular', confidence: 'detected' });
  });
  it('a mobile carrier IP on a phone means mobile data', () => {
    expect(inferConn({ api: 'unknown', os: 'ios', asn: 'AS45609', isp: 'Bharti Airtel' })).toMatchObject({ kind: 'cellular', confidence: 'likely' });
  });
  it('a mobile carrier IP on a computer means a phone hotspot', () => {
    const g = inferConn({ api: 'unknown', os: 'windows', asn: 'AS38266', isp: 'Vodafone Idea' });
    expect(g.kind).toBe('cellular');
    expect(g.why).toMatch(/hotspot/);
  });
  it('home broadband on a phone means Wi-Fi', () => {
    expect(inferConn({ api: 'unknown', os: 'ios', asn: 'AS138754', isp: 'Kerala Vision Broad Band' })).toMatchObject({ kind: 'wifi', confidence: 'likely' });
  });
  it('is honest when it cannot tell: Jio is fibre and mobile; a computer may be on a cable', () => {
    expect(inferConn({ api: 'unknown', os: 'android', asn: 'AS55836', isp: 'Reliance Jio' }).confidence).toBe('guess');
    expect(inferConn({ api: 'unknown', os: 'windows', asn: 'AS138754', isp: 'Kerala Vision' }).confidence).toBe('guess');
  });
  it('remembers answers per network, by IP on mixed networks', () => {
    expect(netKey('AS138754', '1.2.3.4')).toBe('AS138754');
    expect(netKey('AS55836', '49.36.1.2')).toBe('49.36.1.2');
  });
});
