import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const html = readFileSync(join(pub, 'index.html'), 'utf8');
const css = readFileSync(join(pub, 'styles.css'), 'utf8');

function extractSlice(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Expected start marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, `Expected end marker: ${endMarker}`);
  return source.slice(start, end);
}

test('hero displays App Store, Android APK, and Desktop download badges above the fold', () => {
  const heroCopy = extractSlice(html, '<div class="hero-intro">', '<div class="showcase" id="product-showcase">');

  assert.match(heroCopy, /<div class="hero-platforms" role="group" aria-label="[^"]+">/);
  assert.match(heroCopy, /data-download-platform="ios"/);
  assert.match(heroCopy, /https:\/\/apps\.apple\.com\/app\/id6789777641/);
  assert.match(heroCopy, /App Store/);

  assert.match(heroCopy, /data-download-platform="android"/);
  assert.match(heroCopy, /Android APK/);
  assert.doesNotMatch(heroCopy, /<span class="store-badge-main">Google Play<\/span>/);
  assert.doesNotMatch(heroCopy, /class="gp-/);
  assert.match(heroCopy, /https:\/\/github\.com\/nisfeb\/talon\/releases\/latest/);

  assert.match(heroCopy, /data-download-platform="desktop"/);
  assert.match(heroCopy, /Desktop App/);
  assert.match(heroCopy, /href="#downloads"/);
});

test('downloads panel covers mobile apps and all three desktop OSes plus Lattice', () => {
  const downloads = extractSlice(html, '<div class="downloads-panel" id="downloads">', '</section>');

  for (const platform of ['ios', 'android', 'macos', 'windows', 'linux', 'lattice-desktop']) {
    assert.match(
      downloads,
      new RegExp(`data-download-platform="${platform}"`),
      `Missing data-download-platform="${platform}" in #downloads`,
    );
  }

  assert.match(downloads, /App Store/);
  assert.match(downloads, /Android APK/);
  assert.doesNotMatch(downloads, /<span class="store-badge-main">Google Play<\/span>/);
  assert.doesNotMatch(downloads, /class="gp-/);
  assert.match(downloads, /macOS/);
  assert.match(downloads, /Windows/);
  assert.match(downloads, /Linux/);
  assert.doesNotMatch(downloads, /platform-pill-fmt/);
  assert.match(downloads, /https:\/\/github\.com\/nisfeb\/lattice\/releases\/latest/);
});

test('top navigation omits redundant scroll links while footer links to #downloads', () => {
  const header = extractSlice(html, '<header class="topbar">', '</header>');
  const footer = extractSlice(html, '<footer>', '</footer>');
  assert.doesNotMatch(header, /href="#capabilities"/);
  assert.doesNotMatch(header, /href="#architecture"/);
  assert.doesNotMatch(header, /href="#sovereignty"/);
  assert.doesNotMatch(header, /href="#downloads"/);
  assert.match(footer, /href="#downloads"/);
});

test('all external download links enforce https and safe target/rel attributes', () => {
  const tags = [...html.matchAll(/<a\b[^>]*data-download-platform="([^"]+)"[^>]*>/g)];
  assert.ok(tags.length >= 8, `Expected at least 8 download links, got ${tags.length}`);

  for (const [tag, platform] of tags) {
    const hrefMatch = tag.match(/\bhref="([^"]+)"/);
    assert.ok(hrefMatch, `Missing href on ${platform}`);
    const href = hrefMatch[1];

    if (href.startsWith('#')) {
      assert.equal(href, '#downloads', `Unexpected anchor target on ${platform}: ${href}`);
    } else {
      assert.ok(href.startsWith('https://'), `Non-HTTPS download link on ${platform}: ${href}`);
      assert.match(tag, /\btarget="_blank"/, `Missing target="_blank" on ${platform}`);
      assert.match(
        tag,
        /\brel="[^"]*\bnoopener\b[^"]*\bnoreferrer\b[^"]*"/,
        `Missing rel="noopener noreferrer" on ${platform}`,
      );
    }
  }
});

test('download icons and copy follow strict CSP and brand hygiene rules', () => {
  const downloadSvgs = [...html.matchAll(/<svg\b[^>]*class="(?:store-icon|platform-icon)[^"]*"[^>]*>/g)];
  assert.ok(
    downloadSvgs.length >= 8,
    `Expected inline SVG icons for store and desktop badges, got ${downloadSvgs.length}`,
  );
  for (const [svgTag] of downloadSvgs) {
    assert.match(svgTag, /\bviewBox="0 0 24 24"/, `Download SVG missing 24x24 viewBox: ${svgTag}`);
    assert.match(svgTag, /\baria-hidden="true"/, `Decorative download SVG missing aria-hidden: ${svgTag}`);
    assert.doesNotMatch(svgTag, /\sstyle\s*=/i, `Inline style found on download SVG: ${svgTag}`);
  }

  for (const [svgTag] of html.matchAll(/<svg\b[^>]*>/g)) {
    assert.match(svgTag, /\bviewBox="[^"]+"/, `SVG missing viewBox: ${svgTag}`);
    assert.doesNotMatch(svgTag, /\sstyle\s*=/i, `Inline style found on SVG: ${svgTag}`);
  }

  const htmlOutsideFaq = html.replace(/<section id="faq"[^>]*>[\s\S]*?<\/section>/, '');
  assert.doesNotMatch(htmlOutsideFaq, /\burbit\b/i, 'Unexpected "urbit" term outside #faq in HTML');
  assert.ok(!html.includes('—') && !html.includes('&mdash;'), 'Em-dash found in HTML');
});

test('CSS defines styles and responsive rules for download badges and panel', () => {
  for (const selector of [
    '.hero-platforms',
    '.store-badges',
    '.store-badge',
    '.store-icon',
    '.downloads-panel',
    '.downloads-grid',
    '.dl-card',
    '.desktop-links',
    '.platform-pill',
  ]) {
    assert.ok(css.includes(selector), `Missing CSS rule for ${selector}`);
  }
});

test('local static server serves updated index.html and styles.css with 200 OK', async () => {
  const server = createServer((req, res) => {
    const file = req.url === '/styles.css' ? 'styles.css' : 'index.html';
    const contentType = file.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/html; charset=utf-8';
    res.writeHead(200, { 'content-type': contentType });
    res.end(readFileSync(join(pub, file), 'utf8'));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const htmlRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(htmlRes.status, 200);
    const body = await htmlRes.text();
    assert.ok(body.includes('https://apps.apple.com/app/id6789777641'));
    assert.ok(body.includes('id="downloads"'));

    const cssRes = await fetch(`http://127.0.0.1:${port}/styles.css`);
    assert.equal(cssRes.status, 200);
    const styles = await cssRes.text();
    assert.ok(styles.includes('.store-badge'));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
