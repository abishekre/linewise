import { describe, expect, it, vi } from 'vitest';

// The store uses IndexedDB and Svelte runes; the parsers under test don't need it.
vi.mock('../src/lib/store.svelte', () => ({ app: {}, save: () => {} }));

import { detectPaste, ONE_SHOT } from '../src/lib/ingest';
import { complaintText, ispReport } from '../src/lib/analysis/isp';
import { ARP_MAC, ARP_WINDOWS, IP_NEIGH, MAC_PROFILER, NETSH_INTERFACES, NETSH_NETWORKS, NMCLI } from './fixtures';
import type { TestRecord } from '../src/lib/types';

describe('paste detection', () => {
  it('splits the one-shot bundle into Wi-Fi and devices', () => {
    const bundle = `### LINEWISE WIFI\n${NETSH_INTERFACES}\n${NETSH_NETWORKS}\n### LINEWISE DEVICES\n${ARP_WINDOWS}`;
    const d = detectPaste(bundle);
    expect(d.wifi).toContain('SSID');
    expect(d.wifi).not.toContain('Internet Address');
    expect(d.arp).toContain('Internet Address');
  });

  it('recognises each command on its own', () => {
    expect(detectPaste(NETSH_INTERFACES + NETSH_NETWORKS)).toEqual({ wifi: expect.any(String) });
    expect(detectPaste(MAC_PROFILER).wifi).toBeTruthy();
    expect(detectPaste(NMCLI).wifi).toBeTruthy();
    expect(detectPaste(ARP_WINDOWS).arp).toBeTruthy();
    expect(detectPaste(ARP_MAC).arp).toBeTruthy();
    expect(detectPaste(IP_NEIGH).arp).toBeTruthy();
  });

  it('a Wi-Fi scan full of BSSIDs is not mistaken for a device list', () => {
    expect(detectPaste(NETSH_NETWORKS).arp).toBeUndefined();
  });

  it('ignores unrelated text', () => {
    expect(detectPaste('hello, this is a shopping list: eggs, milk')).toEqual({});
  });

  it('one-shot commands are read-only and copy to the clipboard', () => {
    expect(ONE_SHOT.windows).toMatch(/Set-Clipboard/);
    expect(ONE_SHOT.macos).toMatch(/pbcopy/);
    for (const c of Object.values(ONE_SHOT)) expect(c).not.toMatch(/\b(rm|del|Remove-Item|set |netsh wlan (set|delete|connect))\b/i);
  });
});

describe('ISP complaint', () => {
  const t = (down: number, h: number): TestRecord => ({ id: `${down}-${h}`, at: new Date(2026, 11, 1, h).getTime(), conn: 'ethernet', down, up: 40, idle: 12, jitter: 1, loadedDown: 20, loadedUp: 20, peakDown: down, peakUp: 40, bytesUsed: 1, source: 'cloudflare' });
  it('states plan, measurements, method and a clear request', () => {
    const tests = [t(30, 9), t(28, 14), t(12, 21), t(14, 20)];
    const plan = { isp: 'Example Fibre', down: 100, up: 100, priceMonthly: 799 };
    const text = complaintText(ispReport(tests, plan), tests, plan, { ip: '1.2.3.4', city: 'Thrissur' });
    expect(text).toMatch(/^Subject: Speeds below my 100 Mbps plan \(Example Fibre\)/);
    expect(text).toMatch(/₹799\/month/);
    expect(text).toMatch(/Median download: \d+(\.\d)? Mbps \(\d+% of the plan\)/);
    expect(text).toMatch(/Evening \(7–11 pm\) speeds are \d+% lower/);
    expect(text).toMatch(/including tests over a cable/);
    expect(text).toMatch(/Please check the line/);
    expect(text).not.toMatch(/\n\n\n/);
  });
});
