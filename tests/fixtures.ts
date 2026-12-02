// Realistic command outputs (names and MAC addresses anonymised).

export const NETSH_INTERFACES = `
There is 1 interface on the system:

    Name                   : Wi-Fi
    Description            : Intel(R) Wi-Fi 6 AX201 160MHz
    GUID                   : 3a1f2c44-1111-2222-3333-444455556666
    Physical address       : 4c:44:5b:12:34:56
    Interface type         : Primary
    State                  : connected
    SSID                   : HomeNet_5G
    AP BSSID               : 8c:c7:c3:50:88:9b
    Band                   : 5 GHz
    Channel                : 44
    Network type           : Infrastructure
    Radio type             : 802.11ax
    Authentication         : WPA2-Personal
    Cipher                 : CCMP
    Connection mode        : Auto Connect
    Receive rate (Mbps)    : 573.5
    Transmit rate (Mbps)   : 480.4
    Signal                 : 82%
    Profile                : HomeNet_5G
    QoS MSCS Configured         : 0
    QoS Map Configured          : 0

    Hosted network status  : Not available
`;

export const NETSH_NETWORKS = `
Interface name : Wi-Fi
There are 4 networks currently visible.

SSID 1 : HomeNet_5G
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : 8c:c7:c3:50:88:9b
         Signal             : 82%
         Radio type         : 802.11ax
         Band               : 5 GHz
         Channel            : 44
         Basic rates (Mbps) : 6 12 24
         Other rates (Mbps) : 9 18 36 48 54

SSID 2 : Neighbour-2G
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : a4:2b:b0:11:22:33
         Signal             : 60%
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 6
         Basic rates (Mbps) : 1 2 5.5 11

SSID 3 : JioFiber-xyz
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : 10:20:30:40:50:60
         Signal             : 70%
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 6
    BSSID 2                 : 10:20:30:40:50:61
         Signal             : 40%
         Radio type         : 802.11ac
         Band               : 5 GHz
         Channel            : 149

SSID 4 : Office
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : 00:11:22:33:44:55
         Signal             : 30%
         Radio type         : 802.11n
         Band               : 2.4 GHz
         Channel            : 11
`;

export const NETSH_LOCATION_BLOCKED = `There is 1 interface on the system:
Network shell commands need location permission to access WLAN information. Turn on Location services on the Location page in Privacy & security settings.
Here is the URI for the Location page in the Settings app: ms-settings:privacy-location
Function WlanQueryInterface returns error 5:
The requested operation requires elevation (Run as administrator).`;

export const MAC_PROFILER = `Wi-Fi:

      Software Versions:
          CoreWLAN: 16.0 (1657)
      Interfaces:
        en0:
          Card Type: Wi-Fi  (0x14E4, 0x4387)
          Firmware Version: wl0: Jul 10 2023
          MAC Address: aa:bb:cc:dd:ee:ff
          Locale: ETSI
          Country Code: IN
          Supported PHY Modes: 802.11 a/b/g/n/ac/ax
          Wake On Wireless: Supported
          Status: Connected
          Current Network Information:
            HomeNet:
              PHY Mode: 802.11ax
              Channel: 149 (5GHz, 80MHz)
              Country Code: IN
              Network Type: Infrastructure
              Security: WPA2 Personal
              Signal / Noise: -58 dBm / -94 dBm
              Transmit Rate: 864
              MCS Index: 9
          Other Local Wi-Fi Networks:
            Neighbour:
              PHY Mode: 802.11n
              Channel: 6 (2GHz, 20MHz)
              Network Type: Infrastructure
              Security: WPA2 Personal
              Signal / Noise: -71 dBm / -92 dBm
            Cafe:
              PHY Mode: 802.11ac
              Channel: 36 (5GHz, 80MHz)
              Network Type: Infrastructure
              Security: WPA2 Personal
              Signal / Noise: -80 dBm / -92 dBm
      awdl0:
          MAC Address: 11:22:33:44:55:66
`;

export const NMCLI = `*:HomeNet:8C\\:C7\\:C3\\:50\\:88\\:9B:36:5180 MHz:540 Mbit/s:74:WPA2
 :Neighbour:A4\\:2B\\:B0\\:11\\:22\\:33:6:2437 MHz:130 Mbit/s:52:WPA2
 :Cafe 2G:00\\:11\\:22\\:33\\:44\\:55:1:2412 MHz:65 Mbit/s:30:WPA1 WPA2
`;

export const ARP_WINDOWS = `
Interface: 192.168.1.44 --- 0x9
  Internet Address      Physical Address      Type
  192.168.1.1           8c-c7-c3-50-88-9a     dynamic
  192.168.1.23          24-0a-c4-12-34-56     dynamic
  192.168.1.31          da-a1-19-00-11-22     dynamic
  192.168.1.255         ff-ff-ff-ff-ff-ff     static
  224.0.0.22            01-00-5e-00-00-16     static
  224.0.0.251           01-00-5e-00-00-fb     static
  239.255.255.250       01-00-5e-7f-ff-fa     static
  255.255.255.255       ff-ff-ff-ff-ff-ff     static
`;

export const ARP_MAC = `? (192.168.29.1) at 8c:c7:c3:50:88:9a on en0 ifscope [ethernet]
? (192.168.29.12) at 24:a:c4:12:34:56 on en0 ifscope [ethernet]
? (192.168.29.40) at (incomplete) on en0 ifscope [ethernet]
? (224.0.0.251) at 1:0:5e:0:0:fb on en0 ifscope permanent [ethernet]
`;

export const IP_NEIGH = `192.168.0.1 dev wlp2s0 lladdr 50:c7:bf:aa:bb:cc REACHABLE
192.168.0.105 dev wlp2s0 lladdr 3c:22:fb:01:02:03 STALE
192.168.0.110 dev wlp2s0  FAILED
fe80::1 dev wlp2s0 lladdr 50:c7:bf:aa:bb:cc router STALE
`;
