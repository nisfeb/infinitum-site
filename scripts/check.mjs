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

const requiredFiles = ['index.html', 'privacy.html', 'terms.html', 'styles.css', 'app.js', 'favicon.svg'];
for (const f of requiredFiles) {
  assert(existsSync(join(pub, f)), `Missing required file: public/${f}`);
}

const html = readFileSync(join(pub, 'index.html'), 'utf8');
const privacyHtml = readFileSync(join(pub, 'privacy.html'), 'utf8');
const termsHtml = readFileSync(join(pub, 'terms.html'), 'utf8');
const css = readFileSync(join(pub, 'styles.css'), 'utf8');
const js = readFileSync(join(pub, 'app.js'), 'utf8');

// 1. Validate JS syntax via `node --check`
try {
  execFileSync(process.execPath, ['--check', join(pub, 'app.js')], { stdio: 'pipe' });
} catch (err) {
  failures.push(`JS syntax error in public/app.js: ${err.stderr?.toString() || err.message}`);
}

// 2. Enforce strict CSP compatibility & copy hygiene across all HTML pages
for (const [name, pageHtml] of [
  ['index.html', html],
  ['privacy.html', privacyHtml],
  ['terms.html', termsHtml],
]) {
  assert(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(pageHtml), `Inline <script> tag found in public/${name}`);
  assert(!/\son[a-z]+\s*=/i.test(pageHtml), `Inline event handler attribute found in public/${name}`);
  assert(!/\sstyle\s*=/i.test(pageHtml), `Inline style attribute found in public/${name}`);
  assert(!/\burbit\b/i.test(pageHtml), `Forbidden term "urbit" found in public/${name}`);
  assert(!pageHtml.includes('&mdash;') && !pageHtml.includes('—'), `Em-dash found in public/${name}`);
}

// 3. Verify key copy & structural invariants
assert(html.includes('Your digital life,'), 'Missing hero heading text');
assert(html.includes('under your control.'), 'Missing hero highlight text');
assert(html.includes('id="hero-gl"'), 'Missing #hero-gl canvas');
assert(html.includes('id="core-gl"'), 'Missing #core-gl canvas');
assert(html.includes('id="cipher-gl"'), 'Missing #cipher-gl canvas');
assert(html.includes('id="status-pill"'), 'Missing #status-pill element');
assert(
  html.includes('https://join.infinitum.systems/join?plan=annual'),
  'Missing annual checkout link',
);
assert(
  html.includes('https://join.infinitum.systems/join?plan=quarterly'),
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
assert(html.includes('href="/privacy.html"'), 'Missing Privacy link');
assert(html.includes('href="/terms.html"'), 'Missing Terms link');
assert(html.includes('mailto:support@infinitum.systems'), 'Missing Support email link');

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
