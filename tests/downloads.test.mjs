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
  assert.match(
    heroCopy,
    /<img class="store-badge-art" src="\/assets\/badge-app-store\.svg" alt="Download Groundwire on the App Store"/,
  );
  assert.doesNotMatch(heroCopy, /<span class="store-badge-main">App Store<\/span>/);

  assert.match(heroCopy, /data-download-platform="android"[^>]*data-store-badge-slot="google-play"/);
  assert.match(heroCopy, /Android APK/);
  assert.doesNotMatch(heroCopy, /<span class="store-badge-main">Google Play<\/span>/);
  assert.doesNotMatch(heroCopy, /badge-google-play\.svg/);
  assert.doesNotMatch(heroCopy, /class="gp-/);
  assert.match(heroCopy, /https:\/\/github\.com\/nisfeb\/talon\/releases\/latest/);

  assert.match(heroCopy, /data-download-platform="desktop"/);
  assert.match(heroCopy, /Desktop App/);
  assert.match(heroCopy, /href="#downloads"/);
});

test('downloads panel uses clean platform pills for mobile and desktop without duplicating the App Store badge', () => {
  const downloads = extractSlice(html, '<div class="downloads-panel" id="downloads">', '</section>');

  for (const platform of ['ios', 'android', 'macos', 'windows', 'linux', 'lattice-desktop']) {
    assert.match(
      downloads,
      new RegExp(`data-download-platform="${platform}"`),
      `Missing data-download-platform="${platform}" in #downloads`,
    );
  }

  assert.match(downloads, /class="mobile-links"/);
  assert.match(downloads, /class="platform-pill"[^>]*data-download-platform="ios"/);
  assert.match(downloads, /iOS \(App Store\)/);
  assert.doesNotMatch(downloads, /badge-app-store\.svg/, 'App Store badge should appear only once per layout');
  assert.doesNotMatch(downloads, /<span class="store-badge-main">App Store<\/span>/);
  assert.match(downloads, /Android APK/);
  assert.match(downloads, /id="mobile-dl-note"/);
  assert.doesNotMatch(downloads, /Apple App Store/, 'Use "App Store" per Apple marketing guidelines');
  assert.doesNotMatch(downloads, /<span class="store-badge-main">Google Play<\/span>/);
  assert.doesNotMatch(downloads, /badge-google-play\.svg/);
  assert.doesNotMatch(downloads, /class="gp-/);
  assert.match(downloads, /macOS/);
  assert.match(downloads, /Windows/);
  assert.match(downloads, /Linux/);
  assert.doesNotMatch(downloads, /platform-pill-fmt/);
  assert.match(downloads, /https:\/\/github\.com\/nisfeb\/lattice\/releases\/latest/);
});

test('top navigation omits redundant scroll links while footer links to #downloads and includes Apple and Android trademark credits', () => {
  const header = extractSlice(html, '<header class="topbar">', '</header>');
  const footer = extractSlice(html, '<footer>', '</footer>');
  assert.doesNotMatch(header, /href="#capabilities"/);
  assert.doesNotMatch(header, /href="#architecture"/);
  assert.doesNotMatch(header, /href="#sovereignty"/);
  assert.doesNotMatch(header, /href="#downloads"/);
  assert.match(footer, /href="#downloads"/);
  assert.match(
    footer,
    /Apple, the Apple Logo, and macOS are trademarks of Apple Inc\., registered in the U\.S\. and other countries\. App Store is a service mark of Apple Inc\./,
  );
  assert.match(footer, /Android is a trademark of Google LLC\./);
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
  assert.equal(
    officialBadgeImgs.length,
    1,
    `Expected exactly 1 official App Store badge image per layout, got ${officialBadgeImgs.length}`,
  );

  const downloadSvgs = [...html.matchAll(/<svg\b[^>]*class="(?:store-icon|platform-icon)[^"]*"[^>]*>/g)];
  assert.equal(
    downloadSvgs.length,
    7,
    `Expected 7 inline SVG icons for Android APK, Desktop, and #downloads platform pills, got ${downloadSvgs.length}`,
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
  assert.doesNotMatch(html, /Apple App Store/, 'Forbidden "Apple App Store" phrasing found in HTML');
  assert.doesNotMatch(html, /M18\.71 19\.5/, 'Standalone Apple logo path should not appear outside official badge');
  assert.doesNotMatch(appJs, /Apple App Store/, 'Forbidden "Apple App Store" phrasing found in app.js');
  assert.ok(!html.includes('—') && !html.includes('&mdash;'), 'Em-dash found in HTML');
});

function createMockLink(href, { badgeSlot = false } = {}) {
  const attrs = new Map([
    ['title', 'Direct signed Android APK via GitHub Releases while Google Play review completes'],
    ['aria-label', 'Download Groundwire Android APK from GitHub Releases (Google Play listing in review)'],
  ]);
  if (badgeSlot) attrs.set('data-store-badge-slot', 'google-play');
  const pillLabel = { textContent: 'Android APK' };
  const children = [];
  return {
    href,
    className: badgeSlot ? 'store-badge' : 'platform-pill',
    textContent: badgeSlot ? 'Direct Download Android APK' : 'Android APK',
    children,
    pillLabel,
    removeAttribute(k) {
      attrs.delete(k);
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    querySelector(sel) {
      return !badgeSlot && sel === '.platform-pill-name' ? pillLabel : null;
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
  };
}

function runAppWithPlayUrl(source) {
  const heroAndroid = createMockLink('https://github.com/nisfeb/talon/releases/latest', { badgeSlot: true });
  const dlAndroid = createMockLink('https://github.com/nisfeb/talon/releases/latest', { badgeSlot: false });
  const note = { textContent: 'iOS is live on the App Store. Android installs today via signed APK.' };
  const trademarks = {
    textContent:
      'Apple, the Apple Logo, and macOS are trademarks of Apple Inc., registered in the U.S. and other countries. App Store is a service mark of Apple Inc. Android is a trademark of Google LLC.',
  };
  const warnings = [];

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
    console: { warn: (...args) => warnings.push(args.join(' ')) },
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
      getElementById: (id) => {
        if (id === 'mobile-dl-note') return note;
        if (id === 'store-trademarks') return trademarks;
        return null;
      },
      querySelectorAll: (sel) => (sel === 'a[data-download-platform="android"]' ? [heroAndroid, dlAndroid] : []),
    },
  };

  vm.runInNewContext(source, sandbox, { filename: 'public/app.js' });
  return { heroAndroid, dlAndroid, note, trademarks, warnings };
}

test('Google Play one-line swap works cleanly without breaking CI when enabled or disabled', () => {
  const PLAY_LINE = /const GOOGLE_PLAY_URL = '([^']*)';/;
  const shipped = appJs.match(PLAY_LINE);
  assert.ok(shipped, 'Expected single-line GOOGLE_PLAY_URL constant in app.js');
  if (shipped[1]) {
    const parsed = new URL(shipped[1]);
    assert.equal(parsed.origin, 'https://play.google.com', 'Shipped GOOGLE_PLAY_URL must use https://play.google.com');
  }
  const withPlayUrl = (url) => appJs.replace(PLAY_LINE, `const GOOGLE_PLAY_URL = '${url}';`);

  // Empty URL keeps Android APK links unchanged
  const before = runAppWithPlayUrl(withPlayUrl(''));
  assert.equal(before.heroAndroid.href, 'https://github.com/nisfeb/talon/releases/latest');
  assert.equal(before.heroAndroid.className, 'store-badge');
  assert.equal(before.heroAndroid.children.length, 0);
  assert.equal(before.dlAndroid.pillLabel.textContent, 'Android APK');
  assert.match(before.note.textContent, /signed APK/);
  assert.equal(before.warnings.length, 0);

  // One-line change activates official Google Play badge in hero, updates #downloads pill, note, and trademarks
  const playUrl = 'https://play.google.com/store/apps/details?id=io.nisfeb.talon';
  const after = runAppWithPlayUrl(withPlayUrl(playUrl));

  assert.equal(after.heroAndroid.href, playUrl);
  assert.equal(after.heroAndroid.className, 'store-badge-official');
  assert.equal(after.heroAndroid.getAttribute('title'), null);
  assert.equal(after.heroAndroid.getAttribute('aria-label'), null);
  assert.equal(after.heroAndroid.children.length, 1);
  assert.equal(after.heroAndroid.children[0].tagName, 'IMG');
  assert.equal(after.heroAndroid.children[0].className, 'store-badge-art');
  assert.equal(after.heroAndroid.children[0].src, '/assets/badge-google-play.svg');
  assert.equal(after.heroAndroid.children[0].alt, 'Get Groundwire on Google Play');
  assert.equal(after.heroAndroid.children[0].width, 135);
  assert.equal(after.heroAndroid.children[0].height, 40);

  assert.equal(after.dlAndroid.href, playUrl);
  assert.equal(after.dlAndroid.getAttribute('title'), null);
  assert.equal(after.dlAndroid.getAttribute('aria-label'), 'Get Groundwire for Android on Google Play');
  assert.equal(after.dlAndroid.pillLabel.textContent, 'Android (Google Play)');

  assert.equal(after.note.textContent, 'Available on the App Store and Google Play.');
  assert.match(
    after.trademarks.textContent,
    /Android, Google Play, and the Google Play logo are trademarks of Google LLC\./,
  );
  assert.equal(after.warnings.length, 0);

  // Non-Play-Store or malformed URLs are rejected with a console warning
  const rejected = runAppWithPlayUrl(withPlayUrl('https://evil.example/app'));
  assert.equal(rejected.heroAndroid.href, 'https://github.com/nisfeb/talon/releases/latest');
  assert.equal(rejected.heroAndroid.children.length, 0);
  assert.equal(rejected.warnings.length, 1);

  const malformed = runAppWithPlayUrl(withPlayUrl('play.google.com/no-scheme'));
  assert.equal(malformed.heroAndroid.href, 'https://github.com/nisfeb/talon/releases/latest');
  assert.equal(malformed.warnings.length, 1);
});

test('CSS defines animated background wave, reduced-motion guard, and unmodified official badge styles', () => {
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
    '.mobile-links',
    '.desktop-links',
    '.platform-pill',
    '.foot-trademarks',
  ]) {
    assert.ok(css.includes(selector), `Missing CSS rule for ${selector}`);
  }

  // Official store badges must not be visually modified or animated on hover
  assert.doesNotMatch(css, /\.store-badge-official:hover/);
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
