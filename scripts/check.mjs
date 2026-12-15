#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');

const failures = [];
function assert(cond, msg) {
  if (!cond) failures.push(msg);
}

const requiredFiles = ['index.html', 'styles.css', 'app.js', 'favicon.svg'];
for (const f of requiredFiles) {
  assert(existsSync(join(pub, f)), `Missing required file: public/${f}`);
}

const html = readFileSync(join(pub, 'index.html'), 'utf8');
const css = readFileSync(join(pub, 'styles.css'), 'utf8');
const js = readFileSync(join(pub, 'app.js'), 'utf8');

// 1. Validate JS syntax via `node --check`
try {
  execFileSync(process.execPath, ['--check', join(pub, 'app.js')], { stdio: 'pipe' });
} catch (err) {
  failures.push(`JS syntax error in public/app.js: ${err.stderr?.toString() || err.message}`);
}

// 2. Enforce strict CSP compatibility: no inline scripts or inline style attributes
assert(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'Inline <script> tag found in public/index.html');
assert(!/\son[a-z]+\s*=/i.test(html), 'Inline event handler attribute found in public/index.html');
assert(!/\sstyle\s*=/i.test(html), 'Inline style attribute found in public/index.html');

// 3. Verify key copy & structural invariants
assert(html.includes('Your digital life,'), 'Missing hero heading text');
assert(html.includes('under your control.'), 'Missing hero highlight text');
assert(html.includes('id="hero-gl"'), 'Missing #hero-gl canvas');
assert(html.includes('id="core-gl"'), 'Missing #core-gl canvas');
assert(html.includes('id="cipher-gl"'), 'Missing #cipher-gl canvas');
assert(html.includes('id="status-pill"'), 'Missing #status-pill element');
assert(
  html.includes('https://join.infinitum.systems/join?plan=annual_72'),
  'Missing annual checkout link',
);
assert(
  html.includes('https://join.infinitum.systems/join?plan=quarterly_18_plus_setup'),
  'Missing quarterly checkout link',
);
assert(
  html.includes('https://portal.infinitum.systems/portal'),
  'Missing portal link',
);
assert(
  html.includes('https://join.infinitum.systems/api/public-status'),
  'Missing public status endpoint URL',
);
assert(html.includes('id="downloads"'), 'Missing #downloads section');
// Groundwire iOS App Store listing (bundleId: io.nisfeb.talon), verified live via
// https://itunes.apple.com/lookup?id=6789777641 (canonical short URL avoids slug jargon).
assert(
  html.includes('https://apps.apple.com/app/id6789777641'),
  'Missing Apple App Store download link',
);
assert(
  html.includes('data-download-platform="android"') && html.includes('Android APK'),
  'Missing Android APK download badge',
);
assert(
  html.includes('https://github.com/nisfeb/talon/releases/latest'),
  'Missing Groundwire desktop/Android releases download link',
);
assert(
  html.includes('https://github.com/nisfeb/lattice/releases/latest'),
  'Missing Lattice desktop releases download link',
);

// Verify all external download links open safely in a new tab
for (const m of html.matchAll(/<a\b[^>]*data-download-platform="[^"]+"[^>]*>/g)) {
  const tag = m[0];
  const hrefMatch = tag.match(/\bhref="([^"]+)"/);
  assert(hrefMatch, `Download link missing href: ${tag}`);
  if (hrefMatch && hrefMatch[1].startsWith('https://')) {
    assert(tag.includes('target="_blank"'), `External download link missing target="_blank": ${hrefMatch[1]}`);
    assert(
      /\brel="[^"]*\bnoopener\b[^"]*\bnoreferrer\b[^"]*"/.test(tag),
      `External download link missing rel="noopener noreferrer": ${hrefMatch[1]}`,
    );
  }
}

// 4. Copy hygiene (no internal jargon or em-dashes)
assert(!/\burbit\b/i.test(html), 'Forbidden term "urbit" found in public/index.html');
assert(!html.includes('&mdash;') && !html.includes('—'), 'Em-dash found in public/index.html');

// 5. Verify internal #anchor links resolve to IDs in index.html
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const m of html.matchAll(/href="#([^"]+)"/g)) {
  assert(ids.has(m[1]), `Broken anchor link: #${m[1]}`);
}

// 6. Verify local asset references exist in public/
for (const m of html.matchAll(/(?:href|src)="\/([^"#?]+)"/g)) {
  assert(existsSync(join(pub, m[1])), `Referenced local asset missing: public/${m[1]}`);
}

// 7. Basic CSS sanity
assert(css.length > 500, 'public/styles.css appears unexpectedly small');
assert(js.includes('hydrateStatusPill'), 'public/app.js missing status pill hydration');

if (failures.length > 0) {
  console.error('Site validation failed:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('Site validation passed (HTML, CSS, JS syntax, CSP hygiene, links, and assets OK).');
