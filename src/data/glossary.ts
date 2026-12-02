// Two-line, jargon-free explanations behind every "?" in the app.
export const GLOSSARY = {
  download: 'How fast data reaches you: videos, pages, game downloads. 25 Mbps plays one 4K stream; a family wants 100+.',
  upload: 'How fast data leaves you: your camera in calls, photo backups, live streams. Video calls need about 3 Mbps.',
  ping: 'How long a tiny message takes to go and come back. Under 30 ms feels instant; over 100 ms you notice it in games and calls.',
  jitter: 'How much ping wobbles from one moment to the next. Under 5 ms is steady; over 20 ms makes calls choppy and games rubber-band.',
  load: 'How much extra delay appears while the line is busy downloading or uploading ("bufferbloat"). This is what makes calls freeze when someone else is streaming.',
  score: 'One number from download, upload, ping, steadiness and lag under load. Lag under load counts the most, because it is what you actually feel.',
  typical: 'The middle ping of the whole check: half were faster, half slower.',
  wobble: 'Average change in ping between one check and the next (jitter).',
  noanswer: 'Requests that got no reply within 2 seconds: the browser’s view of packet loss. Above 1% you hear it in calls.',
  drops: 'Three or more requests in a row with no reply (1.5 s+): the moment a call freezes or a game disconnects.',
  stability: 'Starts at 100 and loses points for lost requests, drops, wobble, spikes and high ping. Short checks can look better than long ones.',
} as const;

export type GlossaryKey = keyof typeof GLOSSARY;
