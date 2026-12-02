import { describe, expect, it } from 'vitest';
import { channelAdvice, parseWifi, signalQuality, wifiBlocker } from '../src/lib/parsers/wifi';
import { isRandomized, parseArp } from '../src/lib/parsers/arp';
import { ARP_MAC, ARP_WINDOWS, IP_NEIGH, MAC_PROFILER, NETSH_INTERFACES, NETSH_LOCATION_BLOCKED, NETSH_NETWORKS, NMCLI } from './fixtures';

describe('Windows netsh', () => {
  it('parses the current link', () => {
    const s = parseWifi(NETSH_INTERFACES);
    expect(s.os).toBe('windows');
    expect(s.link).toMatchObject({ ssid: 'HomeNet_5G', band: '5', channel: 44, rxRate: 573.5, txRate: 480.4, signalPct: 82, rssi: -59, standard: 'Wi-Fi 6 (802.11ax)', bssid: '8c:c7:c3:50:88:9b' });
  });

  it('parses neighbours from show networks mode=bssid, including multiple BSSIDs per SSID', () => {
    const s = parseWifi(NETSH_NETWORKS);
    expect(s.neighbors).toHaveLength(5);
    expect(s.neighbors.find((n) => n.channel === 149)).toMatchObject({ ssid: 'JioFiber-xyz', band: '5' });
  });

  it('keeps link values when both outputs are pasted together', () => {
    const s = parseWifi(NETSH_INTERFACES + '\n' + NETSH_NETWORKS);
    expect(s.link?.channel).toBe(44);
    expect(s.link?.signalPct).toBe(82);
    expect(s.neighbors.length).toBe(5);
  });

  it('explains the Windows 11 location-permission block instead of failing silently', () => {
    expect(wifiBlocker(NETSH_LOCATION_BLOCKED)).toMatch(/Location/);
    expect(wifiBlocker(NETSH_INTERFACES)).toBeNull();
  });
});

describe('macOS system_profiler', () => {
  it('parses current network with dBm, noise, width', () => {
    const s = parseWifi(MAC_PROFILER);
    expect(s.os).toBe('macos');
    expect(s.link).toMatchObject({ ssid: 'HomeNet', channel: 149, band: '5', width: 80, rssi: -58, noise: -94, txRate: 864 });
    expect(s.neighbors.map((n) => n.ssid)).toEqual(['Neighbour', 'Cafe']);
  });
});

describe('Linux nmcli (terse)', () => {
  it('handles escaped colons in BSSIDs and marks the in-use network', () => {
    const s = parseWifi(NMCLI);
    expect(s.os).toBe('linux');
    expect(s.link).toMatchObject({ ssid: 'HomeNet', bssid: '8c:c7:c3:50:88:9b', channel: 36, band: '5', signalPct: 74 });
    expect(s.neighbors).toHaveLength(2);
    expect(s.neighbors[0].band).toBe('2.4');
  });
});

describe('channel advice', () => {
  it('flags a crowded 2.4 GHz channel and suggests a quieter one', () => {
    const scan = parseWifi(NETSH_NETWORKS);
    scan.link = { ssid: 'Mine', band: '2.4', channel: 6 };
    const a = channelAdvice(scan).find((c) => c.band === '2.4')!;
    expect(a.current).toBe(6);
    expect(a.best).not.toBe(6);
    expect([1, 11]).toContain(a.best);
  });

  it('warns about overlapping non-standard 2.4 GHz channels', () => {
    const scan = parseWifi(NETSH_NETWORKS);
    scan.link = { ssid: 'Mine', band: '2.4', channel: 3 };
    expect(channelAdvice(scan).find((c) => c.band === '2.4')!.text).toMatch(/overlaps/);
  });
});

describe('signal quality', () => {
  it.each([
    [-50, 'great'],
    [-62, 'good'],
    [-70, 'ok'],
    [-78, 'poor'],
    [-88, 'bad'],
  ] as const)('%i dBm → %s', (dbm, level) => expect(signalQuality(dbm).level).toBe(level));
});

describe('ARP tables', () => {
  it('Windows: drops broadcast/multicast, finds gateway and self', () => {
    const r = parseArp(ARP_WINDOWS);
    expect(r.self).toBe('192.168.1.44');
    expect(r.subnet).toBe('192.168.1');
    expect(r.devices.map((d) => d.ip)).toEqual(['192.168.1.1', '192.168.1.23', '192.168.1.31']);
    expect(r.devices[0]).toMatchObject({ isGateway: true, mac: '8c:c7:c3:50:88:9a' });
    expect(r.devices[2].randomized).toBe(true); // da: has the locally-administered bit
  });

  it('macOS: pads short octets, skips incomplete entries (JioFiber subnet)', () => {
    const r = parseArp(ARP_MAC);
    expect(r.devices.map((d) => d.mac)).toEqual(['8c:c7:c3:50:88:9a', '24:0a:c4:12:34:56']);
    expect(r.devices[0].isGateway).toBe(true);
  });

  it('Linux ip neigh: ignores FAILED and IPv6 rows', () => {
    const r = parseArp(IP_NEIGH);
    expect(r.devices).toHaveLength(2);
    expect(r.devices[0]).toMatchObject({ ip: '192.168.0.1', isGateway: true });
  });

  it('detects randomised MACs', () => {
    expect(isRandomized('da:a1:19:00:11:22')).toBe(true);
    expect(isRandomized('8c:c7:c3:50:88:9a')).toBe(false);
    expect(isRandomized('f6:00:00:00:00:00')).toBe(true);
  });
});
