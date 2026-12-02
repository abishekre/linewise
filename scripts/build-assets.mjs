// Generates static assets that come from npm packages:
//  1. /public/oui/XX.json  - MAC vendor lookup, split by first byte so a lookup fetches ~4 KB, not 5 MB.
//  2. /public/vendor/ndt7/ - M-Lab's ndt7 client + workers (loaded only when the user asks for a second opinion).
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

// ---------- OUI ----------
const ouiOut = join(root, 'public', 'oui');
if (!existsSync(join(ouiOut, '00.json'))) {
  const data = JSON.parse(readFileSync(join(root, 'node_modules', 'oui-data', 'index.json'), 'utf8'));
  const buckets = {};
  for (const [prefix, text] of Object.entries(data)) {
    const name = cleanVendor(String(text).split('\n')[0]);
    const b = prefix.slice(0, 2).toLowerCase();
    (buckets[b] ||= {})[prefix.slice(2).toLowerCase()] = name;
  }
  mkdirSync(ouiOut, { recursive: true });
  for (let i = 0; i < 256; i++) {
    const b = i.toString(16).padStart(2, '0');
    writeFileSync(join(ouiOut, `${b}.json`), JSON.stringify(buckets[b] || {}));
  }
  console.log(`[assets] OUI: ${Object.keys(data).length} prefixes -> public/oui/`);
}

function cleanVendor(raw) {
  let s = raw.trim();
  // Drop legal suffixes so "TP-LINK TECHNOLOGIES CO.,LTD." reads as "TP-LINK".
  s = s.replace(/[,.]?\s*(co\.?,?\s*ltd\.?|corporation|corp\.?|inc\.?|incorporated|limited|ltd\.?|llc|gmbh|s\.?a\.?|b\.?v\.?|ag|pte\.?|pvt\.?|private|technologies|technology|electronics|communications|communication|international|holdings?|group|company)\b\.?/gi, '');
  s = s.replace(/[,.\s]+$/g, '').replace(/\s{2,}/g, ' ').trim();
  if (s === s.toUpperCase() && s.length > 4) {
    s = s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
  }
  return s || raw.trim();
}

// ---------- ndt7 ----------
const ndtOut = join(root, 'public', 'vendor', 'ndt7');
mkdirSync(ndtOut, { recursive: true });
const ndtSrc = join(root, 'node_modules', '@m-lab', 'ndt7', 'src');
for (const f of ['ndt7.js', 'ndt7-download-worker.js', 'ndt7-upload-worker.js']) {
  copyFileSync(join(ndtSrc, f), join(ndtOut, f));
}
console.log('[assets] ndt7 client copied');
