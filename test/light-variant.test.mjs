import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const lightHtml = readFileSync(join(pub, 'light/index.html'), 'utf8');
const lightCss = readFileSync(join(pub, 'light.css'), 'utf8');
const mainHtml = readFileSync(join(pub, 'index.html'), 'utf8');
const appJs = readFileSync(join(pub, 'app.js'), 'utf8');

function stripTags(str) {
  return str
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseHexRgb(hex) {
  const clean = hex.replace('#', '');
  assert.equal(clean.length, 6, `Expected 6-digit hex color, got ${hex}`);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex) {
  const [r, g, b] = parseHexRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex, bgHex) {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const [lighter, darker] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (lighter + 0.05) / (darker + 0.05);
}

function extractCssVar(css, varName) {
  const match = css.match(new RegExp(`${varName}:\\s*(#[0-9a-fA-F]{6})\\s*;`));
  assert.ok(match, `Missing CSS custom property ${varName} in public/light.css`);
  return match[1];
}

test('/light coexists cleanly alongside untouched / and is served at /light and /light/', async () => {
  assert.ok(existsSync(join(pub, 'index.html')), 'Primary landing page public/index.html must remain intact');
  assert.ok(existsSync(join(pub, 'light/index.html')), 'Alternative landing page public/light/index.html must exist');
  assert.ok(existsSync(join(pub, 'light.css')), 'Dedicated stylesheet public/light.css must exist');
  assert.ok(mainHtml.includes('href="/styles.css"'), 'Primary / must continue loading /styles.css');
  assert.ok(!mainHtml.includes('/light.css'), 'Primary / must not be overridden by /light.css');
  assert.ok(lightHtml.includes('href="/light.css"'), '/light must load its own /light.css');
  assert.ok(!lightHtml.includes('/styles.css'), '/light must stay visually independent from dark /styles.css');
  assert.match(lightHtml, /<link rel="canonical" href="https:\/\/infinitum\.systems\/"\s*\/>/);

  const server = createServer((req, res) => {
    if (req.url === '/light') {
      res.writeHead(308, { location: '/light/' });
      res.end();
      return;
    }
    const routes = {
      '/': ['index.html', 'text/html; charset=utf-8'],
      '/light/': ['light/index.html', 'text/html; charset=utf-8'],
      '/light.css': ['light.css', 'text/css; charset=utf-8'],
      '/app.js': ['app.js', 'application/javascript; charset=utf-8'],
    };
    const entry = routes[req.url];
    if (!entry) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'content-type': entry[1] });
    res.end(readFileSync(join(pub, entry[0]), 'utf8'));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const redirectRes = await fetch(`http://127.0.0.1:${port}/light`, { redirect: 'manual' });
    assert.equal(redirectRes.status, 308);
    assert.equal(redirectRes.headers.get('location'), '/light/');

    const lightRes = await fetch(`http://127.0.0.1:${port}/light`);
    assert.equal(lightRes.status, 200);
    const lightBody = await lightRes.text();
    assert.ok(lightBody.includes('/light.css'));
    assert.ok(lightBody.includes('plan=annual_72'));

    const homeRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(homeRes.status, 200);
    const homeBody = await homeRes.text();
    assert.ok(homeBody.includes('/styles.css'));
    assert.ok(homeBody.includes('id="hero-gl"'));

    const cssRes = await fetch(`http://127.0.0.1:${port}/light.css`);
    assert.equal(cssRes.status, 200);
    assert.match(await cssRes.text(), /--bg:\s*#ffffff/);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('/light enforces strict CSP compliance and reduced visual complexity (no WebGL canvases or inline styles)', () => {
  assert.doesNotMatch(lightHtml, /<script(?![^>]*\bsrc=)[^>]*>/i, 'No inline <script> allowed');
  assert.doesNotMatch(lightHtml, /\son[a-z]+\s*=/i, 'No inline event handlers allowed');
  assert.doesNotMatch(lightHtml, /\sstyle\s*=/i, 'No inline style attributes allowed');
  assert.doesNotMatch(lightHtml, /<style\b/i, 'No inline <style> blocks allowed');
  assert.doesNotMatch(lightHtml, /<canvas\b/i, '/light should omit heavy WebGL canvases for reduced visual complexity');

  for (const [svgTag] of lightHtml.matchAll(/<svg\b[^>]*>/g)) {
    assert.match(svgTag, /\bviewBox="[^"]+"/, `Inline SVG missing viewBox: ${svgTag}`);
    assert.match(svgTag, /\baria-hidden="true"/, `Decorative inline SVG missing aria-hidden: ${svgTag}`);
    assert.doesNotMatch(svgTag, /\sstyle\s*=/i, `Inline style found on SVG: ${svgTag}`);
  }

  for (const m of lightHtml.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)) {
    assert.doesNotMatch(m[1], /<div\b/i, 'Buttons must not contain <div> children');
  }

  // Fonts stay strictly on the same CSP-approved origins as /
  for (const m of lightHtml.matchAll(/href="(https:\/\/fonts\.[^"]+)"/g)) {
    assert.match(m[1], /^https:\/\/fonts\.(?:googleapis|gstatic)\.com/);
  }
});

test('/light uses a simplified black-and-white / light-grayscale palette meeting WCAG AA contrast ratios', () => {
  const bg = extractCssVar(lightCss, '--bg');
  const bgSubtle = extractCssVar(lightCss, '--bg-subtle');
  const bgMuted = extractCssVar(lightCss, '--bg-muted');
  const ink = extractCssVar(lightCss, '--ink');
  const inkSecondary = extractCssVar(lightCss, '--ink-secondary');
  const inkMuted = extractCssVar(lightCss, '--ink-muted');
  const borderUi = extractCssVar(lightCss, '--border-ui');
  const inverseBg = extractCssVar(lightCss, '--inverse-bg');
  const inverseInk = extractCssVar(lightCss, '--inverse-ink');
  const inverseMuted = extractCssVar(lightCss, '--inverse-muted');

  // Verify all palette tokens are strictly grayscale / neutral (R, G, B channels within <= 12 of each other)
  for (const [name, hex] of [
    ['--bg', bg],
    ['--bg-subtle', bgSubtle],
    ['--bg-muted', bgMuted],
    ['--ink', ink],
    ['--ink-secondary', inkSecondary],
    ['--ink-muted', inkMuted],
    ['--border-ui', borderUi],
    ['--inverse-bg', inverseBg],
    ['--inverse-ink', inverseInk],
    ['--inverse-muted', inverseMuted],
  ]) {
    const [r, g, b] = parseHexRgb(hex);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    assert.ok(spread <= 12, `Expected neutral/grayscale token ${name}=${hex}, got RGB spread ${spread}`);
  }

  // Verify WCAG AA (>= 4.5:1) for all normal text pairs across white, subtle, muted, and dark inverse surfaces
  const textPairs = [
    ['ink on bg', ink, bg, 4.5],
    ['ink on bg-subtle', ink, bgSubtle, 4.5],
    ['ink on bg-muted', ink, bgMuted, 4.5],
    ['ink-secondary on bg', inkSecondary, bg, 4.5],
    ['ink-secondary on bg-subtle', inkSecondary, bgSubtle, 4.5],
    ['ink-muted on bg', inkMuted, bg, 4.5],
    ['ink-muted on bg-subtle', inkMuted, bgSubtle, 4.5],
    ['inverse-ink on inverse-bg', inverseInk, inverseBg, 4.5],
    ['inverse-muted on inverse-bg', inverseMuted, inverseBg, 4.5],
    ['interactive border-ui on bg (WCAG 1.4.11)', borderUi, bg, 3.0],
    ['interactive border-ui on bg-subtle (WCAG 1.4.11)', borderUi, bgSubtle, 3.0],
  ];

  for (const [label, fg, surface, minRatio] of textPairs) {
    const ratio = contrastRatio(fg, surface);
    assert.ok(
      ratio >= minRatio,
      `Contrast ratio for ${label} (${fg} on ${surface}) is ${ratio.toFixed(2)}:1, expected >= ${minRatio}:1`,
    );
  }
});

test('/light provides accessible landmarks, large UI targets, responsive breakpoints, and native FAQ accordions', () => {
  assert.match(lightHtml, /<a class="skip-link" href="#main-content">Skip to main content<\/a>/);
  assert.match(lightHtml, /<main id="main-content">/);
  assert.match(lightHtml, /<nav class="nav" aria-label="Primary">/);
  assert.match(lightCss, /:focus-visible\s*\{[^}]*outline:/);
  assert.match(lightCss, /\.btn-lg\s*\{[^}]*min-height:\s*54px;/);
  assert.match(lightCss, /\.nav-link\s*\{[^}]*min-height:\s*44px;/);
  assert.match(lightCss, /\.preview-tab\s*\{[^}]*min-height:\s*44px;/);
  assert.match(lightCss, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.price-grid[\s\S]*?grid-template-columns:\s*1fr;/);
  assert.match(lightCss, /@media\s*\(max-width:\s*374px\)/);
  assert.match(lightCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.doesNotMatch(lightCss, /\.store-badge-official:hover/, 'Official App Store badge must not be modified on hover');

  // Native <details> FAQ items with first item open by default
  const detailsItems = [...lightHtml.matchAll(/<details class="faq-item"([^>]*)>[\s\S]*?<summary>([\s\S]*?)<\/summary>/g)];
  assert.ok(detailsItems.length >= 6, `Expected at least 6 FAQ <details> items, got ${detailsItems.length}`);
  assert.match(detailsItems[0][1], /\bopen\b/, 'Lead FAQ item should be open by default');
  assert.match(detailsItems[0][2], /What does Infinitum actually run\?/i);
});

test('/light preserves all 7-day free trial checkout links, comparison table, and copy hygiene', () => {
  for (const plan of ['monthly_10', 'quarterly_18_plus_setup', 'annual_72']) {
    assert.ok(
      lightHtml.includes(`href="https://join.infinitum.systems/join?plan=${plan}"`),
      `Missing checkout link for plan=${plan} in /light`,
    );
  }
  assert.match(lightHtml, /7-Day Free Trial/i);
  assert.match(lightHtml, /\$0\s+due\s+today/i);
  assert.match(lightHtml, /before your 7-day trial ends/i);
  assert.match(lightHtml, /class="compare-table"/);
  assert.match(lightHtml, /<div class="compare-wrap" tabindex="0" role="region" aria-label="[^"]+">/);

  const visibleOutsideFaq = stripTags(
    lightHtml.replace(/<section\b[^>]*\bid="faq"[^>]*>[\s\S]*?<\/section>/, ''),
  );
  assert.doesNotMatch(visibleOutsideFaq, /\burbit\b/i, 'Must not mention Urbit outside #faq');
  assert.ok(!lightHtml.includes('—') && !lightHtml.includes('&mdash;'), 'Must not contain em-dashes');
  assert.doesNotMatch(lightHtml, /\$15(?:\.00)?\b|setup fee|identity fee/i, 'Must not contain stale setup fee copy');
  assert.doesNotMatch(lightHtml, /before day 7/i, 'Use consistent "before your 7-day trial ends" phrasing');
  assert.doesNotMatch(lightHtml, /you own the server/i, 'Use personal virtual machine framing');
  for (const placeholder of ['Priya', 'Maya', 'Elena', 'Marcus', 'Asia/Tokyo']) {
    assert.ok(!lightHtml.includes(placeholder), `Placeholder "${placeholder}" must not appear in /light`);
  }
});

test('/light reuses app.js cleanly: attribution forwarding, status pill, tab switching, Google Play swap, and zero idle timers/rAF', async () => {
  const views = ['talon', 'calendar', 'lattice', 'ai', 'bitcoin'];
  const createEl = (attrs = {}) => {
    const listeners = new Map();
    const attrMap = new Map(Object.entries(attrs));
    const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
    let hidden = attrMap.has('hidden');
    let focused = false;
    return {
      textContent: attrs.textContent || '',
      href: attrs.href || '',
      className: attrs.class || '',
      children: [],
      get focused() {
        return focused;
      },
      get hidden() {
        return hidden;
      },
      set hidden(v) {
        hidden = Boolean(v);
        if (hidden) attrMap.set('hidden', '');
        else attrMap.delete('hidden');
      },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, force) => {
          const next = force === undefined ? !classes.has(c) : Boolean(force);
          if (next) classes.add(c);
          else classes.delete(c);
          return next;
        },
      },
      getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
      setAttribute: (k, v) => {
        attrMap.set(k, String(v));
        if (k === 'hidden') hidden = true;
      },
      removeAttribute: (k) => {
        attrMap.delete(k);
        if (k === 'hidden') hidden = false;
      },
      hasAttribute: (k) => attrMap.has(k),
      appendChild(child) {
        this.children.push(child);
        return child;
      },
      addEventListener: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      dispatchEvent: (ev) => {
        for (const fn of listeners.get(ev.type) || []) fn(ev);
      },
      click() {
        this.dispatchEvent({ type: 'click', preventDefault() {} });
      },
      focus() {
        focused = true;
      },
    };
  };

  const tabs = views.map((v, i) =>
    createEl({
      class: i === 0 ? 'preview-tab active' : 'preview-tab',
      'data-showcase-tab': v,
      'aria-selected': i === 0 ? 'true' : 'false',
      tabindex: i === 0 ? '0' : '-1',
    }),
  );
  const panels = views.map((v, i) =>
    createEl({
      class: i === 0 ? 'preview-panel active' : 'preview-panel',
      'data-showcase-panel': v,
      ...(i !== 0 ? { hidden: '' } : {}),
    }),
  );
  const showcaseRoot = {
    classList: createEl().classList,
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '[data-showcase-tab]') return tabs;
      if (sel === '[data-showcase-panel]') return panels;
      return [];
    },
  };

  const statusPill = createEl({
    class: 'status-pill',
    'data-status-url': 'https://join.infinitum.systems/api/public-status',
    hidden: '',
  });
  const statusText = createEl();
  const copyYear = createEl({ textContent: '2026' });
  const androidLink = createEl({
    class: 'dl-btn',
    href: 'https://github.com/nisfeb/talon/releases/latest',
    'data-download-platform': 'android',
    'data-store-badge-slot': 'google-play',
    title: 'Direct signed Android APK via GitHub Releases while Google Play review completes',
    'aria-label': 'Download Groundwire Android APK from GitHub Releases (Google Play listing in review)',
  });
  const mobileDlNote = createEl({
    textContent: 'App Store for iOS. Signed APK for Android while Google Play review finishes.',
  });
  const storeTrademarks = createEl({
    textContent:
      'Apple, the Apple Logo, and macOS are trademarks of Apple Inc., registered in the U.S. and other countries. App Store is a service mark of Apple Inc. Android is a trademark of Google LLC.',
  });
  const joinLinks = [
    createEl({ href: 'https://join.infinitum.systems/join?plan=monthly_10' }),
    createEl({ href: 'https://join.infinitum.systems/join?plan=quarterly_18_plus_setup' }),
    createEl({ href: 'https://join.infinitum.systems/join?plan=annual_72' }),
  ];

  const scheduledTimeouts = [];
  const scheduledIntervals = [];
  let rafCalls = 0;

  const sandbox = {
    URL,
    URLSearchParams,
    Float32Array,
    Set,
    Math,
    Date,
    String,
    Number,
    Array,
    AbortController,
    setTimeout: (fn, ms) => {
      // Ignore the 4000ms fetch abort timeout from hydrateStatusPill
      if (ms !== 4000) scheduledTimeouts.push(ms);
      return setTimeout(fn, ms);
    },
    clearTimeout,
    setInterval: (fn, ms) => {
      scheduledIntervals.push(ms);
      return setInterval(fn, ms);
    },
    clearInterval,
    performance: { now: () => 0 },
    requestAnimationFrame: () => {
      rafCalls += 1;
      return rafCalls;
    },
    fetch: () =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ instantReady: false }),
      }),
    window: {
      location: { search: '?ref=ab-light&utm_campaign=variant_b' },
      matchMedia: () => ({ matches: false }),
      addEventListener: () => {},
      innerWidth: 1280,
      innerHeight: 800,
      devicePixelRatio: 1,
    },
    document: {
      hidden: false,
      addEventListener: () => {},
      createElement: (tag) => ({ tagName: tag.toUpperCase() }),
      getElementById: (id) => {
        if (id === 'product-showcase') return showcaseRoot;
        if (id === 'status-pill') return statusPill;
        if (id === 'status-pill-text') return statusText;
        if (id === 'copy-year') return copyYear;
        if (id === 'mobile-dl-note') return mobileDlNote;
        if (id === 'store-trademarks') return storeTrademarks;
        return null;
      },
      querySelectorAll: (sel) => {
        if (sel === 'a[href^="https://join.infinitum.systems/"]') return joinLinks;
        if (sel === 'a[data-download-platform="android"]') return [androidLink];
        return [];
      },
    },
  };

  const playUrl = 'https://play.google.com/store/apps/details?id=io.nisfeb.talon';
  const appJsWithPlay = appJs.replace(
    /const GOOGLE_PLAY_URL = '([^']*)';/,
    `const GOOGLE_PLAY_URL = '${playUrl}';`,
  );
  vm.runInNewContext(appJsWithPlay, sandbox, { filename: 'public/app.js' });
  await new Promise((resolve) => setTimeout(resolve, 10));

  // Google Play one-line swap works on /light
  assert.equal(androidLink.href, playUrl);
  assert.equal(androidLink.className, 'store-badge-official');
  assert.equal(androidLink.children.length, 1);
  assert.equal(androidLink.children[0].src, '/assets/badge-google-play.svg');
  assert.equal(mobileDlNote.textContent, 'Available on the App Store and Google Play.');
  assert.match(storeTrademarks.textContent, /Google Play logo are trademarks of Google LLC/);

  // Attribution forwarded to all 3 checkout links
  assert.equal(joinLinks[0].href, 'https://join.infinitum.systems/join?plan=monthly_10&ref=ab-light&utm_campaign=variant_b');
  assert.equal(
    joinLinks[1].href,
    'https://join.infinitum.systems/join?plan=quarterly_18_plus_setup&ref=ab-light&utm_campaign=variant_b',
  );
  assert.equal(joinLinks[2].href, 'https://join.infinitum.systems/join?plan=annual_72&ref=ab-light&utm_campaign=variant_b');

  // Status pill hydrates properly
  assert.equal(statusPill.hidden, false);
  assert.equal(statusText.textContent, 'High demand (~15 min setup)');

  // Zero idle WebGL rAF loops and zero background animation timers on /light
  assert.equal(rafCalls, 0, 'Non-WebGL /light page should not spin requestAnimationFrame');
  assert.equal(scheduledTimeouts.length, 0, 'Simplified /light preview should not schedule background timers');
  assert.equal(scheduledIntervals.length, 0, 'Simplified /light preview should not schedule background intervals');

  // Clicking every tab switches panels cleanly with zero background timers
  for (let i = 1; i < views.length; i++) {
    tabs[i].click();
    assert.equal(tabs[i].getAttribute('aria-selected'), 'true');
    assert.equal(panels[i].hasAttribute('hidden'), false);
    assert.equal(panels[i - 1].hasAttribute('hidden'), true);
  }
  assert.equal(scheduledTimeouts.length, 0, 'Switching tabs on /light must not start background animation timers');

  // Keyboard ArrowRight wraps from last tab (Gevolut) back to first tab (Chat & Calls) and focuses it
  let prevented = false;
  tabs[4].dispatchEvent({
    type: 'keydown',
    key: 'ArrowRight',
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[0].focused, true);
  assert.equal(panels[0].hasAttribute('hidden'), false);
});
