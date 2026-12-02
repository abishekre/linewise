// M-Lab NDT7: an independent, open measurement platform. Used as a second opinion.
// M-Lab publishes every test (including the client IP) as open data, so the user must accept that first.

export interface MlabResult {
  down: number | null;
  up: number | null;
  minRtt: number | null;
  server: string | null;
}

let loading: Promise<void> | null = null;
function load() {
  if ((window as any).ndt7) return Promise.resolve();
  loading ??= new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = '/vendor/ndt7/ndt7.js';
    s.onload = () => res();
    s.onerror = () => rej(new Error('Could not load the M-Lab client'));
    document.head.appendChild(s);
  });
  return loading;
}

export async function runMlab(onProgress: (phase: 'download' | 'upload', mbps: number) => void): Promise<MlabResult> {
  await load();
  const ndt7 = (window as any).ndt7;
  const out: MlabResult = { down: null, up: null, minRtt: null, server: null };
  await ndt7.test(
    {
      userAcceptedDataPolicy: true,
      downloadworkerfile: '/vendor/ndt7/ndt7-download-worker.js',
      uploadworkerfile: '/vendor/ndt7/ndt7-upload-worker.js',
      metadata: { client_name: 'linewise' },
    },
    {
      serverChosen: (s: any) => (out.server = s?.location ? `${s.location.city}, ${s.location.country}` : s?.machine ?? null),
      downloadMeasurement: (d: any) => {
        if (d.Source === 'client') onProgress('download', d.Data.MeanClientMbps);
        if (d.Source === 'server' && d.Data?.TCPInfo?.MinRTT) out.minRtt = d.Data.TCPInfo.MinRTT / 1000;
      },
      downloadComplete: (d: any) => (out.down = d.LastClientMeasurement?.MeanClientMbps ?? null),
      uploadMeasurement: (d: any) => d.Source === 'client' && onProgress('upload', d.Data.MeanClientMbps),
      uploadComplete: (d: any) => (out.up = d.LastServerMeasurement?.TCPInfo ? (d.LastServerMeasurement.TCPInfo.BytesReceived / d.LastServerMeasurement.TCPInfo.ElapsedTime) * 8 : d.LastClientMeasurement?.MeanClientMbps ?? null),
    },
  );
  return out;
}
