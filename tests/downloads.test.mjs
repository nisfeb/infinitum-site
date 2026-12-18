import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const html = readFileSync(join(pub, 'index.html'), 'utf8');
const css = readFileSync(join(pub, 'styles.css'), 'utf8');
const appJs = readFileSync(join(pub, 'app.js'), 'utf8');

function extractSlice(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `Expected start marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  assert.notEqual(end, -1, `Expected end marker: ${endMarker}`);
  return source.slice(start, end);
}

test('hero displays official App Store badge alongside Android APK and Desktop links', () => {
  const heroCopy = extractSlice(html, '<div class="hero-intro">', '<div class="showcase" id="product-showcase">');

  assert.match(heroCopy, /<div class="hero-platforms" role="group" aria-label="[^"]+">/);
  assert.match(heroCopy, /class="store-badge-official"[^>]*data-download-platform="ios"/);
  assert.match(heroCopy, /https:\/\/apps\.apple\.com\/app\/id6789777641/);
  assert.match(heroCopy, /<img class="store-badge-art" src="\/assets\/badge-app-store\.svg" alt="Download Groundwire on the App Store"/);
  assert.doesNotMatch(heroCopy, /<span class="store-badge-main">App Store<\/span>/);

  assert.match(heroCopy, /data-download-platform="android"/);
  assert.match(heroCopy, /Android APK/);
  assert.doesNotMatch(heroCopy, /<span class="store-badge-main">Google Play<\/span>/);
  assert.doesNotMatch(heroCopy, /badge-google-play\.svg/);
  assert.doesNotMatch(heroCopy, /class="gp-/);
  assert.match(heroCopy, /https:\/\/github\.com\/nisfeb\/talon\/releases\/latest/);

  assert.match(heroCopy, /data-download-platform="desktop"/);
  assert.match(heroCopy, /Desktop App/);
  assert.match(heroCopy, /href="#downloads"/);
});

test('downloads panel displays official App Store badge, Android APK, and desktop links', () => {
  const downloads = extractSlice(html, '<div class="downloads-panel" id="downloads">', '</section>');

  for (const platform of ['ios', 'android', 'macos', 'windows', 'linux', 'lattice-desktop']) {
    assert.match(
      downloads,
      new RegExp(`data-download-platform="${platform}"`),
      `Missing data-download-platform="${platform}" in #downloads`,
    );
  }

  assert.match(downloads, /class="store-badge-official"[^>]*data-download-platform="ios"/);
  assert.match(downloads, /<img class="store-badge-art" src="\/assets\/badge-app-store\.svg" alt="Download Groundwire on the App Store"/);
  assert.doesNotMatch(downloads, /<span class="store-badge-main">App Store<\/span>/);
  assert.match(downloads, /Android APK/);
  assert.match(downloads, /id="mobile-dl-note"/);
  assert.doesNotMatch(downloads, /<span class="store-badge-main">Google Play<\/span>/);
  assert.doesNotMatch(downloads, /badge-google-play\.svg/);
  assert.doesNotMatch(downloads, /class="gp-/);
  assert.match(downloads, /macOS/);
  assert.match(downloads, /Windows/);
  assert.match(downloads, /Linux/);
  assert.doesNotMatch(downloads, /platform-pill-fmt/);
  assert.match(downloads, /https:\/\/github\.com\/nisfeb\/lattice\/releases\/latest/);
});

test('navigation and footer link to #downloads anchor', () => {
  const header = extractSlice(html, '<header class="topbar">', '</header>');
  const footer = extractSlice(html, '<footer>', '</footer>');
  assert.match(header, /href="#downloads"/);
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

test('official App Store and staged Google Play SVG badge assets are valid and CSP-clean', () => {
  for (const asset of ['badge-app-store.svg', 'badge-google-play.svg']) {
    const full = join(pub, 'assets', asset);
    assert.ok(existsSync(full), `Missing official badge asset: public/assets/${asset}`);
    const svg = readFileSync(full, 'utf8');
    assert.match(svg, /<svg\b[^>]*\bviewBox="[^"]+"/, `Missing viewBox in ${asset}`);
    assert.match(svg, /<path\b/, `Expected vector path geometry in ${asset}`);
    assert.doesNotMatch(svg, /<script/i, `Forbidden <script> in ${asset}`);
    assert.doesNotMatch(svg, /<style\b/i, `Forbidden <style> in ${asset}`);
    assert.doesNotMatch(svg, /\sstyle\s*=/i, `Forbidden inline style attribute in ${asset}`);
    assert.doesNotMatch(svg, /\son[a-z]+\s*=/i, `Forbidden event handler in ${asset}`);
    assert.doesNotMatch(svg, /<text\b/i, `Expected outlined official paths (no <text>) in ${asset}`);
  }
});

test('download icons and copy follow strict CSP and brand hygiene rules', () => {
  const officialBadgeImgs = [
    ...html.matchAll(/<img\b[^>]*class="store-badge-art"[^>]*src="\/assets\/badge-app-store\.svg"[^>]*>/g),
  ];
  assert.equal(officialBadgeImgs.length, 2, `Expected 2 official App Store badge images, got ${officialBadgeImgs.length}`);

  const downloadSvgs = [...html.matchAll(/<svg\b[^>]*class="(?:store-icon|platform-icon)[^"]*"[^>]*>/g)];
  assert.equal(
    downloadSvgs.length,
    6,
    `Expected 6 inline SVG icons for Android APK and desktop links, got ${downloadSvgs.length}`,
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

  assert.doesNotMatch(html, /\burbit\b/i, 'Forbidden internal term found in HTML');
  assert.ok(!html.includes('—') && !html.includes('&mdash;'), 'Em-dash found in HTML');
});

function createMockLink(href) {
  const attrs = new Map([
    ['title', 'Direct signed Android APK via GitHub Releases while Google Play review completes'],
    ['aria-label', 'Download Groundwire Android APK from GitHub Releases (Google Play listing in review)'],
  ]);
  const children = [];
  return {
    href,
    className: 'store-badge',
    textContent: 'Direct Download Android APK',
    children,
    removeAttribute(k) {
      attrs.delete(k);
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
  };
}

function runAppWithPlayUrl(source) {
  const heroAndroid = createMockLink('https://github.com/nisfeb/talon/releases/latest');
  const dlAndroid = createMockLink('https://github.com/nisfeb/talon/releases/latest');
  const note = { textContent: 'iOS is live on the Apple App Store. Android installs today via signed APK.' };

  const sandbox = {
    URL,
    URLSearchParams,
    Float32Array,
    Math,
    Date,
    String,
    Array,
    setTimeout,
    clearTimeout,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0,
    fetch: () => Promise.resolve({ ok: false }),
    window: {
      location: { search: '' },
      matchMedia: () => ({ matches: true }),
      addEventListener: () => {},
      innerWidth: 1440,
      innerHeight: 900,
      devicePixelRatio: 1,
    },
    document: {
      createElement: (tag) => ({ tagName: tag.toUpperCase() }),
      getElementById: (id) => (id === 'mobile-dl-note' ? note : null),
      querySelectorAll: (sel) => (sel === 'a[data-download-platform="android"]' ? [heroAndroid, dlAndroid] : []),
    },
  };

  vm.runInNewContext(source, sandbox, { filename: 'public/app.js' });
  return { heroAndroid, dlAndroid, note };
}

test('Google Play badge swap is inactive by default and activates with a one-line URL change', () => {
  // Default state keeps Android APK links unchanged
  const before = runAppWithPlayUrl(appJs);
  assert.equal(before.heroAndroid.href, 'https://github.com/nisfeb/talon/releases/latest');
  assert.equal(before.heroAndroid.className, 'store-badge');
  assert.equal(before.heroAndroid.children.length, 0);
  assert.match(before.note.textContent, /signed APK/);

  // One-line change activates official Google Play badge across both slots
  const playUrl = 'https://play.google.com/store/apps/details?id=io.nisfeb.talon';
  assert.ok(appJs.includes("const GOOGLE_PLAY_URL = '';"), 'Expected single-line GOOGLE_PLAY_URL constant in app.js');
  const swappedJs = appJs.replace("const GOOGLE_PLAY_URL = '';", `const GOOGLE_PLAY_URL = '${playUrl}';`);
  const after = runAppWithPlayUrl(swappedJs);

  for (const link of [after.heroAndroid, after.dlAndroid]) {
    assert.equal(link.href, playUrl);
    assert.equal(link.className, 'store-badge-official');
    assert.equal(link.getAttribute('title'), null);
    assert.equal(link.getAttribute('aria-label'), null);
    assert.equal(link.children.length, 1);
    assert.equal(link.children[0].tagName, 'IMG');
    assert.equal(link.children[0].className, 'store-badge-art');
    assert.equal(link.children[0].src, '/assets/badge-google-play.svg');
    assert.equal(link.children[0].alt, 'Get Groundwire on Google Play');
    assert.equal(link.children[0].width, 135);
    assert.equal(link.children[0].height, 40);
  }
  assert.equal(after.note.textContent, 'Available on the Apple App Store and Google Play.');

  // Non-Play-Store or unsafe URLs are rejected
  const unsafeJs = appJs.replace("const GOOGLE_PLAY_URL = '';", "const GOOGLE_PLAY_URL = 'https://evil.example/app';");
  const rejected = runAppWithPlayUrl(unsafeJs);
  assert.equal(rejected.heroAndroid.href, 'https://github.com/nisfeb/talon/releases/latest');
  assert.equal(rejected.heroAndroid.children.length, 0);
});

test('CSS defines animated background wave, reduced-motion guard, and official badge styles', () => {
  for (const selector of [
    'body::after',
    '@keyframes bg-gradient-wave',
    'prefers-reduced-motion: reduce',
    '.hero-platforms',
    '.store-badges',
    '.store-badge-official',
    '.store-badge-art',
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

test('local static server serves index.html, styles.css, and official badge SVGs with 200 OK', async () => {
  const routes = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
    ['/assets/badge-app-store.svg', ['assets/badge-app-store.svg', 'image/svg+xml']],
    ['/assets/badge-google-play.svg', ['assets/badge-google-play.svg', 'image/svg+xml']],
  ]);

  const server = createServer((req, res) => {
    const entry = routes.get(req.url);
    if (!entry) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const [file, contentType] = entry;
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
    assert.ok(body.includes('/assets/badge-app-store.svg'));
    assert.ok(body.includes('id="downloads"'));

    const cssRes = await fetch(`http://127.0.0.1:${port}/styles.css`);
    assert.equal(cssRes.status, 200);
    const styles = await cssRes.text();
    assert.ok(styles.includes('.store-badge-official'));
    assert.ok(styles.includes('@keyframes bg-gradient-wave'));

    for (const path of ['/assets/badge-app-store.svg', '/assets/badge-google-play.svg']) {
      const svgRes = await fetch(`http://127.0.0.1:${port}${path}`);
      assert.equal(svgRes.status, 200);
      assert.match(svgRes.headers.get('content-type') || '', /image\/svg\+xml/);
      const svgText = await svgRes.text();
      assert.match(svgText, /<svg\b/);
    }
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
