// Fails the build if the lite page stops fitting in a single round trip (~14 KB compressed).
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const html = readFileSync(new URL('../dist/index.html', import.meta.url));
const gz = gzipSync(html, { level: 9 }).length;
const LIMIT = 14 * 1024;
console.log(`[lite] index.html: ${(html.length / 1024).toFixed(1)} KB raw, ${(gz / 1024).toFixed(1)} KB gzip (budget ${LIMIT / 1024} KB)`);
if (gz > LIMIT) {
  console.error('[lite] Over budget. Trim the lite page.');
  process.exit(1);
}
