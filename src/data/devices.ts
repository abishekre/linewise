// Bandwidth each activity really needs, from the services' own published guidance
// (Netflix/YouTube bitrates, Zoom/Meet/Teams requirements, GeForce Now/Xbox Cloud, OBS/Twitch).
// duty = how likely this device is doing this at the busiest hour of the evening.

export interface Activity {
  key: string;
  label: string;
  down: number; // Mbps
  up: number; // Mbps
  latencySensitive: boolean;
  note: string;
}

export const ACTIVITIES: Record<string, Activity> = {
  idle: { key: 'idle', label: 'Mostly idle / background', down: 0.5, up: 0.1, latencySensitive: false, note: 'Notifications, sync, updates trickling in.' },
  browse: { key: 'browse', label: 'Browsing & social', down: 3, up: 0.5, latencySensitive: false, note: 'Instagram, WhatsApp, news. Short bursts.' },
  music: { key: 'music', label: 'Music', down: 0.4, up: 0, latencySensitive: false, note: 'Spotify very-high quality is 320 kbps.' },
  hd: { key: 'hd', label: 'HD video (1080p)', down: 6, up: 0.1, latencySensitive: false, note: 'Netflix/YouTube 1080p ≈ 5–8 Mbps.' },
  uhd: { key: 'uhd', label: '4K video', down: 25, up: 0.2, latencySensitive: false, note: 'Netflix recommends 15–25 Mbps per 4K stream.' },
  call: { key: 'call', label: 'Video calls', down: 3.5, up: 3.5, latencySensitive: true, note: 'HD group calls ≈ 3–4 Mbps both ways.' },
  work: { key: 'work', label: 'Office work + VPN', down: 5, up: 2, latencySensitive: true, note: 'VPN, Slack, Teams, cloud docs, remote desktop.' },
  gaming: { key: 'gaming', label: 'Online gaming', down: 1, up: 0.5, latencySensitive: true, note: 'Needs little speed but a stable, low ping. Updates are 20–100 GB.' },
  cloudgaming: { key: 'cloudgaming', label: 'Cloud gaming', down: 40, up: 1, latencySensitive: true, note: 'GeForce Now / Xbox Cloud at 1080p–4K.' },
  stream: { key: 'stream', label: 'Live streaming out', down: 2, up: 8, latencySensitive: true, note: '1080p60 to Twitch/YouTube ≈ 6–8 Mbps up.' },
  backup: { key: 'backup', label: 'Cloud backup / uploads', down: 0.5, up: 10, latencySensitive: false, note: 'Google Photos, Drive, iCloud backups.' },
  camera: { key: 'camera', label: 'Security camera (cloud)', down: 0.1, up: 2, latencySensitive: false, note: '1080p camera ≈ 1–2 Mbps up; 4K ≈ 4–8.' },
  smarthome: { key: 'smarthome', label: 'Smart home', down: 0.05, up: 0.05, latencySensitive: false, note: 'Bulbs, plugs, speakers idle. Tiny traffic, but they occupy Wi-Fi slots.' },
};

export interface DeviceType {
  key: string;
  label: string;
  defaultActivity: string;
  duty: number;
  /** Best band and why. */
  band: '2.4' | '5' | 'wired' | 'auto';
  bandWhy: string;
  icon: string;
}

export const DEVICE_TYPES: Record<string, DeviceType> = {
  phone: { key: 'phone', label: 'Phone', defaultActivity: 'browse', duty: 0.6, band: 'auto', bandWhy: 'Moves around the house; let band steering pick, or use 5 GHz near the router.', icon: 'phone' },
  laptop: { key: 'laptop', label: 'Laptop', defaultActivity: 'work', duty: 0.7, band: '5', bandWhy: '5 GHz is faster and less crowded; fall back to 2.4 GHz only far from the router.', icon: 'laptop' },
  desktop: { key: 'desktop', label: 'Desktop PC', defaultActivity: 'gaming', duty: 0.8, band: 'wired', bandWhy: "Doesn't move: an Ethernet cable gives the lowest, steadiest ping.", icon: 'desktop' },
  tv: { key: 'tv', label: 'Smart TV / streaming stick', defaultActivity: 'uhd', duty: 0.8, band: '5', bandWhy: '4K needs steady throughput; 5 GHz (or Ethernet if the TV has a port).', icon: 'tv' },
  console: { key: 'console', label: 'Game console', defaultActivity: 'gaming', duty: 0.7, band: 'wired', bandWhy: 'Latency-critical and stationary: Ethernet, or 5 GHz if cabling is impossible.', icon: 'console' },
  tablet: { key: 'tablet', label: 'Tablet', defaultActivity: 'hd', duty: 0.5, band: 'auto', bandWhy: 'Portable; band steering or 5 GHz.', icon: 'tablet' },
  speaker: { key: 'speaker', label: 'Smart speaker', defaultActivity: 'music', duty: 0.3, band: '2.4', bandWhy: 'Low bandwidth, often 2.4 GHz-only; keeps 5 GHz free for heavy devices.', icon: 'speaker' },
  camera: { key: 'camera', label: 'Security camera', defaultActivity: 'camera', duty: 1, band: '2.4', bandWhy: 'Usually 2.4 GHz-only; 2.4 GHz also reaches further through walls.', icon: 'camera' },
  iot: { key: 'iot', label: 'Smart plug / bulb', defaultActivity: 'smarthome', duty: 1, band: '2.4', bandWhy: 'Almost always 2.4 GHz-only. Put them on their own network if your router supports it.', icon: 'plug' },
  workstation: { key: 'workstation', label: 'Work laptop', defaultActivity: 'call', duty: 0.9, band: '5', bandWhy: 'Calls need low jitter: 5 GHz close to the router, or Ethernet via a USB adapter.', icon: 'laptop' },
};

export const PROFILE_PRESETS: Record<string, { label: string; blurb: string; devices: { type: string; count: number; activity: string }[] }> = {
  light: {
    label: 'Light user',
    blurb: 'Messaging, YouTube, a bit of Netflix.',
    devices: [
      { type: 'phone', count: 2, activity: 'browse' },
      { type: 'tv', count: 1, activity: 'hd' },
    ],
  },
  household: {
    label: 'Family home',
    blurb: 'A few people streaming and scrolling at once.',
    devices: [
      { type: 'phone', count: 4, activity: 'browse' },
      { type: 'tv', count: 1, activity: 'uhd' },
      { type: 'laptop', count: 2, activity: 'hd' },
      { type: 'speaker', count: 1, activity: 'music' },
      { type: 'iot', count: 4, activity: 'smarthome' },
    ],
  },
  wfh: {
    label: 'Work from home',
    blurb: 'Calls all day, VPN, big files.',
    devices: [
      { type: 'workstation', count: 1, activity: 'call' },
      { type: 'phone', count: 2, activity: 'browse' },
      { type: 'tv', count: 1, activity: 'hd' },
    ],
  },
  gamer: {
    label: 'Gamer',
    blurb: 'Competitive online games, Discord, game updates.',
    devices: [
      { type: 'desktop', count: 1, activity: 'gaming' },
      { type: 'console', count: 1, activity: 'gaming' },
      { type: 'phone', count: 2, activity: 'browse' },
      { type: 'tv', count: 1, activity: 'uhd' },
    ],
  },
  creator: {
    label: 'Creator',
    blurb: 'Live streams and big uploads.',
    devices: [
      { type: 'desktop', count: 1, activity: 'stream' },
      { type: 'laptop', count: 1, activity: 'backup' },
      { type: 'phone', count: 2, activity: 'browse' },
    ],
  },
};

/** Common Indian broadband tiers (Mbps). Used to round recommendations to something you can actually buy. */
export const PLAN_TIERS = [30, 40, 50, 75, 100, 150, 200, 300, 500, 1000, 1500, 2000];
