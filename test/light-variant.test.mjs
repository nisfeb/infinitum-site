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

function decodeHtmlAttr(val) {
  return val.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

function parseTagAttributes(openTag) {
  const attrs = {};
  for (const m of openTag.matchAll(/\s([a-zA-Z0-9:-]+)(?:="([^"]*)")?/g)) {
    attrs[m[1]] = m[2] === undefined ? '' : decodeHtmlAttr(m[2]);
  }
  return attrs;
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

test('/light files coexist with untouched /, preserve A/B isolation, and serve locally via static HTTP', async () => {
  assert.ok(existsSync(join(pub, 'index.html')), 'Primary landing page public/index.html must remain intact');
  assert.ok(existsSync(join(pub, 'light/index.html')), 'Alternative landing page public/light/index.html must exist');
  assert.ok(existsSync(join(pub, 'light.css')), 'Dedicated stylesheet public/light.css must exist');
  assert.ok(mainHtml.includes('href="/styles.css"'), 'Primary / must continue loading /styles.css');
  assert.ok(!mainHtml.includes('/light.css'), 'Primary / must not be overridden by /light.css');
  assert.ok(lightHtml.includes('href="/light.css"'), '/light must load its own /light.css');
  assert.ok(!lightHtml.includes('/styles.css'), '/light must stay visually independent from dark /styles.css');
  assert.match(lightHtml, /<link rel="canonical" href="https:\/\/infinitum\.systems\/"\s*\/>/);
  assert.doesNotMatch(
    lightHtml,
    /<a\b[^>]*\bhref="(?:https?:\/\/(?:www\.)?infinitum\.systems(?:\/(?:[?#][^"]*|index\.html[^"]*)?|[?#][^"]*)?|\/(?:[?#][^"]*|index\.html[^"]*)?)"/i,
    '/light must not link directly to / mid-session and contaminate A/B attribution',
  );
  assert.ok(lightHtml.includes('href="/privacy.html?variant=light"'), '/light Privacy link must preserve variant=light');
  assert.ok(lightHtml.includes('href="/terms.html?variant=light"'), '/light Terms link must preserve variant=light');

  const routes = new Map([
    ['/', ['index.html', 'text/html; charset=utf-8']],
    ['/light/', ['light/index.html', 'text/html; charset=utf-8']],
    ['/light.css', ['light.css', 'text/css; charset=utf-8']],
    ['/app.js', ['app.js', 'application/javascript; charset=utf-8']],
  ]);

  const server = createServer((req, res) => {
    const entry = routes.get(req.url);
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
    const lightRes = await fetch(`http://127.0.0.1:${port}/light/`);
    assert.equal(lightRes.status, 200);
    const lightBody = await lightRes.text();
    assert.ok(lightBody.includes('/light.css'));
    assert.ok(lightBody.includes('plan=annual_72&amp;variant=light'));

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

test('/light enforces strict CSP compliance, SVG hygiene, and reduced visual complexity', () => {
  assert.doesNotMatch(lightHtml, /<script(?![^>]*\bsrc=)[^>]*>/i, 'No inline <script> allowed');
  assert.doesNotMatch(lightHtml, /\son[a-z]+\s*=/i, 'No inline event handlers allowed');
  assert.doesNotMatch(lightHtml, /\sstyle\s*=/i, 'No inline style attributes allowed');
  assert.doesNotMatch(lightHtml, /<style\b/i, 'No inline <style> blocks allowed');
  assert.doesNotMatch(lightHtml, /<canvas\b/i, '/light should omit heavy WebGL canvases for reduced visual complexity');

  for (const [svgTag] of lightHtml.matchAll(/<svg\b[^>]*>/g)) {
    assert.match(svgTag, /\bviewBox="[^"]+"/, `Inline SVG missing viewBox: ${svgTag}`);
    assert.match(svgTag, /\bwidth="\d+"/, `Inline SVG missing explicit width: ${svgTag}`);
    assert.match(svgTag, /\bheight="\d+"/, `Inline SVG missing explicit height: ${svgTag}`);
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

  // Verify WCAG AA (>= 4.5:1) for normal text and WCAG 1.4.11 (>= 3.0:1) for UI control borders
  const textPairs = [
    ['ink on bg', ink, bg, 4.5],
    ['ink on bg-subtle', ink, bgSubtle, 4.5],
    ['ink on bg-muted', ink, bgMuted, 4.5],
    ['ink-secondary on bg', inkSecondary, bg, 4.5],
    ['ink-secondary on bg-subtle', inkSecondary, bgSubtle, 4.5],
    ['ink-muted on bg', inkMuted, bg, 4.5],
    ['ink-muted on bg-subtle', inkMuted, bgSubtle, 4.5],
    ['ink-muted on bg-muted', inkMuted, bgMuted, 4.5],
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

test('/light provides accessible landmarks, heading outline, focusable tabpanels, large targets, and responsive nav guards', () => {
  assert.match(lightHtml, /<a class="skip-link" href="#main-content">Skip to main content<\/a>/);
  assert.match(lightHtml, /<main id="main-content">/);
  assert.match(lightHtml, /<nav class="nav" aria-label="Primary">/);
  assert.match(lightCss, /scroll-padding-top:\s*96px;/, 'Sticky header must set scroll-padding-top');
  assert.match(lightCss, /:focus-visible\s*\{[^}]*outline:/);
  assert.match(
    lightCss,
    /\.preview-panel:focus-visible\s*\{[^}]*outline-offset:\s*-4px;/,
    'Focusable tabpanel must use an inset focus outline so .preview-frame overflow: hidden does not clip it',
  );
  assert.match(lightCss, /\.btn-lg\s*\{[^}]*min-height:\s*54px;/);
  assert.match(lightCss, /\.nav-link\s*\{[^}]*min-height:\s*44px;/);
  assert.match(lightCss, /\.preview-tab\s*\{[^}]*min-height:\s*44px;/);
  assert.match(lightCss, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.price-grid[\s\S]*?grid-template-columns:\s*1fr;/);
  assert.match(lightCss, /@media\s*\(max-width:\s*520px\)[\s\S]*?\.hide-xs\s*\{\s*display:\s*none;/);
  assert.match(lightCss, /@media\s*\(max-width:\s*400px\)/);
  assert.match(lightCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.doesNotMatch(lightCss, /\.store-badge-official:hover/, 'Official App Store badge must not be modified on hover');

  // Preview panels are keyboard-focusable (tabindex="0") and contain no leaked heading tags
  const showcaseSlice = lightHtml.slice(
    lightHtml.indexOf('id="product-showcase"'),
    lightHtml.indexOf('<section class="band band-subtle" id="apps"'),
  );
  assert.doesNotMatch(showcaseSlice, /<h[1-6]\b/i, 'Mockup previews in hero must not leak headings into page outline');
  const panelTags = [...showcaseSlice.matchAll(/<div\b[^>]*role="tabpanel"[^>]*>/g)];
  assert.equal(panelTags.length, 4, 'Expected 4 role="tabpanel" elements (Chat, Calendar, Docs, AI Assistant)');
  for (const [tag] of panelTags) {
    assert.match(tag, /\btabindex="0"/, `Tabpanel should be keyboard-focusable: ${tag}`);
  }

  // Native <details> FAQ items with first item open by default
  const detailsItems = [...lightHtml.matchAll(/<details class="faq-item"([^>]*)>[\s\S]*?<summary>([\s\S]*?)<\/summary>/g)];
  assert.ok(detailsItems.length >= 6, `Expected at least 6 FAQ <details> items, got ${detailsItems.length}`);
  assert.match(detailsItems[0][1], /\bopen\b/, 'Lead FAQ item should be open by default');
  assert.match(detailsItems[0][2], /What does Infinitum actually run\?/i);
});

test('/light preserves variant-tagged 7-day free trial checkout links, comparison table, and copy hygiene', () => {
  for (const plan of ['monthly_10', 'quarterly_18_plus_setup', 'annual_72']) {
    assert.ok(
      lightHtml.includes(`href="https://join.infinitum.systems/join?plan=${plan}&amp;variant=light"`),
      `Missing variant-tagged checkout link for plan=${plan} in /light`,
    );
  }
  const joinHrefs = [...lightHtml.matchAll(/href="(https:\/\/join\.infinitum\.systems\/join[^"]*)"/g)].map((m) =>
    decodeHtmlAttr(m[1]),
  );
  assert.ok(joinHrefs.length >= 7, `Expected all CTA join links on /light, found ${joinHrefs.length}`);
  for (const href of joinHrefs) {
    const parsed = new URL(href);
    assert.equal(parsed.searchParams.get('variant'), 'light', `Join link missing variant=light: ${href}`);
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
  assert.ok(!lightHtml.includes('&#x0E3F;') && !lightHtml.includes('฿'), 'Must not use Thai Baht glyph');
  assert.doesNotMatch(lightHtml, /\bgevolut\b|\bgevulot\b/i, 'Gevolut/Gevulot must be removed from /light');
  assert.doesNotMatch(lightHtml, /\btaproot\b/i, 'Taproot claim must be removed from /light');
  assert.ok(!lightHtml.includes('data-showcase-tab="bitcoin"') && !lightHtml.includes('id="panel-bitcoin"'), 'Bitcoin/Gevolut preview tab must be removed from /light');
  assert.match(lightHtml, /class="ai-category"/, 'AI should be separated into its own feature category in /light');
  assert.doesNotMatch(lightHtml, /Docs &amp; Optional AI/i, 'Docs & Web card must not bundle AI in /light');
  assert.ok(lightHtml.includes('Best Value &middot; 12-Mo Lock'), 'Annual plan badge should match / copy');
  for (const chromeClass of ['hero-glow', 'hero-meta', 'win-status', 'frame-addr', 'pv-pill', 'pause-dot']) {
    assert.doesNotMatch(
      lightHtml,
      new RegExp(`class="[^"]*\\b${chromeClass}\\b`),
      `Extraneous hero chrome .${chromeClass} should be removed from /light`,
    );
  }
  assert.doesNotMatch(lightHtml, /Apple App Store/i, 'Use "App Store" per Apple marketing guidelines');
  assert.doesNotMatch(lightHtml, /\$15(?:\.00)?\b|setup fee|identity fee/i, 'Must not contain stale setup fee copy');
  assert.doesNotMatch(lightHtml, /before day 7/i, 'Use consistent "before your 7-day trial ends" phrasing');
  assert.doesNotMatch(lightHtml, /you own the server/i, 'Use personal virtual machine framing');
  for (const placeholder of ['Priya', 'Maya', 'Elena', 'Marcus', 'Asia/Tokyo']) {
    assert.ok(!lightHtml.includes(placeholder), `Placeholder "${placeholder}" must not appear in /light`);
  }
});

test('/light markup integrates cleanly with app.js: attribution, status pill, Google Play swap, tabs, and zero idle timers/rAF', async () => {
  const createElFromAttrs = (attrs = {}, textContent = '') => {
    const listeners = new Map();
    const attrMap = new Map(Object.entries(attrs));
    const classes = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
    let hidden = attrMap.has('hidden');
    let focused = false;
    return {
      textContent,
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

  // Parse real DOM hooks directly from public/light/index.html so broken IDs or attributes fail this test
  const showcaseMatch = lightHtml.match(/<div\b[^>]*\bid="product-showcase"[^>]*>/);
  assert.ok(showcaseMatch, 'Missing #product-showcase in public/light/index.html');

  const tabMatches = [...lightHtml.matchAll(/<button\b[^>]*\bdata-showcase-tab="[^"]+"[^>]*>/g)];
  const panelMatches = [...lightHtml.matchAll(/<div\b[^>]*\bdata-showcase-panel="[^"]+"[^>]*>/g)];
  assert.equal(tabMatches.length, 4, 'Expected 4 showcase tabs in public/light/index.html');
  assert.equal(panelMatches.length, 4, 'Expected 4 showcase panels in public/light/index.html');

  const tabs = tabMatches.map(([tag]) => createElFromAttrs(parseTagAttributes(tag)));
  const panels = panelMatches.map(([tag]) => createElFromAttrs(parseTagAttributes(tag)));

  const statusPillMatch = lightHtml.match(/<span\b[^>]*\bid="status-pill"[^>]*>/);
  const statusTextMatch = lightHtml.match(/<span\b[^>]*\bid="status-pill-text"[^>]*>/);
  const copyYearMatch = lightHtml.match(/<span\b[^>]*\bid="copy-year"[^>]*>([^<]*)<\/span>/);
  const mobileDlNoteMatch = lightHtml.match(/<p\b[^>]*\bid="mobile-dl-note"[^>]*>([^<]*)<\/p>/);
  const trademarksMatch = lightHtml.match(/<p\b[^>]*\bid="store-trademarks"[^>]*>([^<]*)<\/p>/);
  const androidMatch = lightHtml.match(/<a\b[^>]*\bdata-download-platform="android"[^>]*>/);
  assert.ok(statusPillMatch, 'Missing #status-pill in public/light/index.html');
  assert.ok(statusTextMatch, 'Missing #status-pill-text in public/light/index.html');
  assert.ok(copyYearMatch, 'Missing #copy-year in public/light/index.html');
  assert.ok(mobileDlNoteMatch, 'Missing #mobile-dl-note in public/light/index.html');
  assert.ok(trademarksMatch, 'Missing #store-trademarks in public/light/index.html');
  assert.ok(androidMatch, 'Missing Android download link in public/light/index.html');

  const statusPill = createElFromAttrs(parseTagAttributes(statusPillMatch[0]));
  const statusText = createElFromAttrs(parseTagAttributes(statusTextMatch[0]));
  const copyYear = createElFromAttrs({ id: 'copy-year' }, copyYearMatch[1]);
  const mobileDlNote = createElFromAttrs({ id: 'mobile-dl-note' }, mobileDlNoteMatch[1]);
  const storeTrademarks = createElFromAttrs({ id: 'store-trademarks' }, trademarksMatch[1]);
  const androidLink = createElFromAttrs(parseTagAttributes(androidMatch[0]));

  const joinLinks = [...lightHtml.matchAll(/<a\b[^>]*\bhref="(https:\/\/join\.infinitum\.systems\/[^"]*)"[^>]*>/g)].map(
    ([tag]) => createElFromAttrs(parseTagAttributes(tag)),
  );
  assert.ok(joinLinks.length >= 7, 'Expected real join links parsed from public/light/index.html');

  const showcaseRoot = {
    classList: createElFromAttrs(parseTagAttributes(showcaseMatch[0])).classList,
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '[data-showcase-tab]') return tabs;
      if (sel === '[data-showcase-panel]') return panels;
      return [];
    },
  };

  // Track every live timeout and interval without filtering by duration
  const activeTimeouts = new Set();
  const activeIntervals = new Set();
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
      const id = setTimeout(() => {
        activeTimeouts.delete(id);
        fn();
      }, ms);
      activeTimeouts.add(id);
      return id;
    },
    clearTimeout: (id) => {
      activeTimeouts.delete(id);
      clearTimeout(id);
    },
    setInterval: (fn, ms) => {
      const id = setInterval(fn, ms);
      activeIntervals.add(id);
      return id;
    },
    clearInterval: (id) => {
      activeIntervals.delete(id);
      clearInterval(id);
    },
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
      location: { search: '?ref=hn&utm_campaign=launch&variant=other&plan=tampered' },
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

  // Google Play one-line swap updates href, clears stale APK aria-label/title, and inserts styled badge img
  assert.equal(androidLink.href, playUrl);
  assert.equal(androidLink.className, 'store-badge-official');
  assert.equal(androidLink.getAttribute('aria-label'), null, 'Stale APK aria-label must be removed on Google Play swap');
  assert.equal(androidLink.getAttribute('title'), null, 'Stale APK title must be removed on Google Play swap');
  assert.equal(androidLink.children.length, 1);
  assert.equal(androidLink.children[0].className, 'store-badge-art');
  assert.equal(androidLink.children[0].src, '/assets/badge-google-play.svg');
  assert.equal(androidLink.children[0].alt, 'Get Groundwire on Google Play');
  assert.equal(mobileDlNote.textContent, 'Available on the App Store and Google Play.');
  assert.match(storeTrademarks.textContent, /Google Play logo are trademarks of Google LLC/);

  // Attribution forwarded to every join link while preserving variant=light and plan IDs
  for (const link of joinLinks) {
    const parsed = new URL(link.href);
    assert.equal(parsed.searchParams.get('variant'), 'light');
    assert.equal(parsed.searchParams.get('ref'), 'hn');
    assert.equal(parsed.searchParams.get('utm_campaign'), 'launch');
  }
  const planSet = new Set(joinLinks.map((l) => new URL(l.href).searchParams.get('plan')).filter(Boolean));
  assert.deepEqual(planSet, new Set(['monthly_10', 'quarterly_18_plus_setup', 'annual_72']));

  // Status pill hydrates properly and its fetch abort timeout was cleared
  assert.equal(statusPill.hidden, false);
  assert.equal(statusText.textContent, 'High demand (~15 min setup)');
  assert.equal(rafCalls, 0, 'Non-WebGL /light page must not spin requestAnimationFrame');
  assert.equal(activeTimeouts.size, 0, 'Simplified /light preview must leave zero active timeouts after init');
  assert.equal(activeIntervals.size, 0, 'Simplified /light preview must leave zero active intervals after init');

  // Clicking every tab updates aria-selected, hidden, AND visual .active classes with zero active timers
  for (let i = 1; i < tabs.length; i++) {
    tabs[i].click();
    assert.equal(tabs[i].getAttribute('aria-selected'), 'true');
    assert.equal(tabs[i].classList.contains('active'), true);
    assert.equal(tabs[i - 1].classList.contains('active'), false);
    assert.equal(panels[i].hasAttribute('hidden'), false);
    assert.equal(panels[i].classList.contains('active'), true);
    assert.equal(panels[i - 1].hasAttribute('hidden'), true);
    assert.equal(panels[i - 1].classList.contains('active'), false);
    assert.equal(activeTimeouts.size, 0, `Tab ${i} must not schedule background timeouts`);
    assert.equal(activeIntervals.size, 0, `Tab ${i} must not schedule background intervals`);
  }

  // Keyboard ArrowRight wraps from last tab back to Chat & Calls, updates .active classes, and starts zero timers
  let prevented = false;
  tabs[tabs.length - 1].dispatchEvent({
    type: 'keydown',
    key: 'ArrowRight',
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[0].classList.contains('active'), true);
  assert.equal(tabs[tabs.length - 1].classList.contains('active'), false);
  assert.equal(tabs[0].focused, true);
  assert.equal(panels[0].hasAttribute('hidden'), false);
  assert.equal(panels[0].classList.contains('active'), true);
  assert.equal(activeTimeouts.size, 0, 'Wrapping back to Chat tab must not schedule background timeouts');
  assert.equal(activeIntervals.size, 0, 'Wrapping back to Chat tab must not schedule background intervals');
});

test('legal pages preserve variant=light return links and checkout attribution when opened from /light', () => {
  for (const page of ['privacy.html', 'terms.html']) {
    const pageHtml = readFileSync(join(pub, page), 'utf8');
    const createLink = (attrs) => {
      const attrMap = new Map(Object.entries(attrs));
      return {
        get href() {
          return attrMap.get('href') || '';
        },
        set href(v) {
          attrMap.set('href', String(v));
        },
        getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
        setAttribute: (k, v) => attrMap.set(k, String(v)),
      };
    };

    const runLegal = (search) => {
      const allLinks = [...pageHtml.matchAll(/<a\b[^>]*\bhref="[^"]*"[^>]*>/g)].map(([tag]) =>
        createLink(parseTagAttributes(tag)),
      );
      const joinLinks = allLinks.filter((l) => l.href.startsWith('https://join.infinitum.systems/'));
      const winEvents = [];
      const sandbox = {
        URL,
        URLSearchParams,
        Set,
        Date,
        String,
        window: {
          location: { search },
          matchMedia: () => ({ matches: false }),
          addEventListener: (type) => winEvents.push(type),
        },
        document: {
          body: { classList: { contains: (c) => c === 'legal-body' } },
          hidden: false,
          addEventListener: () => {},
          getElementById: () => null,
          querySelectorAll: (sel) => {
            if (sel === 'a[href]') return allLinks;
            if (sel === 'a[href^="https://join.infinitum.systems/"]') return joinLinks;
            return [];
          },
        },
        performance: { now: () => 0 },
        fetch: () => Promise.resolve({ ok: false }),
      };
      vm.runInNewContext(appJs, sandbox, { filename: 'public/app.js' });
      return { allLinks, joinLinks, winEvents };
    };

    // With ?variant=light&ref=hn, all navigation returns to /light and keeps attribution
    const lightRun = runLegal('?variant=light&ref=hn');
    const hrefs = lightRun.allLinks.map((l) => l.getAttribute('href'));
    assert.ok(!hrefs.includes('/'), `${page} with variant=light must rewrite / to /light/`);
    assert.ok(!hrefs.some((h) => h.startsWith('/#')), `${page} with variant=light must rewrite /# anchors to /light/#`);
    assert.ok(hrefs.includes('/light/'), `${page} with variant=light must link back to /light/`);
    assert.ok(hrefs.includes('/light/#pricing'), `${page} with variant=light must link to /light/#pricing`);
    assert.ok(hrefs.includes('/light/#faq'), `${page} with variant=light must link to /light/#faq`);
    assert.ok(hrefs.includes('/privacy.html?variant=light'), `${page} with variant=light must keep variant on privacy link`);
    assert.ok(hrefs.includes('/terms.html?variant=light'), `${page} with variant=light must keep variant on terms link`);
    for (const jl of lightRun.joinLinks) {
      const u = new URL(jl.href);
      assert.equal(u.searchParams.get('variant'), 'light');
      assert.equal(u.searchParams.get('ref'), 'hn');
    }
    assert.ok(
      !lightRun.winEvents.includes('pointermove'),
      `Non-WebGL page ${page} should not register global pointermove listener`,
    );

    // Without variant=light (control / visitor), legal links stay pointed at /
    const controlRun = runLegal('');
    const controlHrefs = controlRun.allLinks.map((l) => l.getAttribute('href'));
    assert.ok(controlHrefs.includes('/'), `${page} without variant must keep / links`);
    assert.ok(controlHrefs.includes('/#pricing'), `${page} without variant must keep /#pricing`);
    for (const jl of controlRun.joinLinks) {
      const u = new URL(jl.href);
      assert.equal(u.searchParams.get('variant'), null);
    }
  }
});
