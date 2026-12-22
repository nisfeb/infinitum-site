import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const __dirname = dirname(fileURLToPath(import.meta.url));
const pub = join(__dirname, '..', 'public');

const indexHtml = readFileSync(join(pub, 'index.html'), 'utf8');
const lightHtml = readFileSync(join(pub, 'light/index.html'), 'utf8');
const light2Html = readFileSync(join(pub, 'light2/index.html'), 'utf8');
const light2Css = readFileSync(join(pub, 'light2.css'), 'utf8');
const appJs = readFileSync(join(pub, 'app.js'), 'utf8');

test('/light2 preserves the exact layout and structure of / with black-and-white light2.css re-theming', () => {
  assert.match(light2Html, /<meta name="color-scheme" content="light" \/>/);
  assert.match(light2Html, /<link rel="canonical" href="https:\/\/infinitum\.systems\/" \/>/);
  assert.match(light2Html, /<link rel="stylesheet" href="\/styles\.css" \/>/);
  assert.match(light2Html, /<link rel="stylesheet" href="\/light2\.css" \/>/);
  assert.match(light2Html, /<body class="theme-light2">/);
  assert.ok(light2Html.includes('id="product-showcase"'));
  assert.ok(light2Html.includes('id="hero-gl"'));
  assert.ok(light2Html.includes('id="core-gl"'));
  assert.ok(light2Html.includes('id="cipher-gl"'));
  assert.ok(light2Html.includes('class="compare-table"'));
  assert.ok(light2Html.includes('class="ai-category"'));

  // Confirm light2.css overrides root dark tokens into crisp white / ink-black with restrained accents
  assert.match(light2Css, /body\.theme-light2[\s\S]*--bg:\s*#ffffff;/);
  assert.match(light2Css, /body\.theme-light2[\s\S]*--ink:\s*#09090b;/);
  assert.match(light2Css, /body\.theme-light2::before\s*\{\s*display:\s*none;\s*\}/);
});

test('/light2 preserves variant=light2 attribution and never leaks back to / or /light/', () => {
  assert.ok(light2Html.includes('<a class="brand" href="/light2/">'));
  assert.ok(light2Html.includes('href="/privacy.html?variant=light2"'));
  assert.ok(light2Html.includes('href="/terms.html?variant=light2"'));

  const joinLinks = [...light2Html.matchAll(/href="(https:\/\/join\.infinitum\.systems\/join[^"]*)"/g)].map(
    (m) => m[1],
  );
  assert.ok(joinLinks.length >= 4, 'Expected at least 4 join links on /light2/');
  for (const href of joinLinks) {
    assert.match(href, /(?:\?|&(?:amp;)?)variant=light2\b/, `Missing variant=light2 on ${href}`);
  }

  assert.doesNotMatch(
    light2Html,
    /<a\b[^>]*\bhref="(?:https?:\/\/(?:www\.)?infinitum\.systems(?:\/(?:[?#][^"]*|index\.html[^"]*|light(?:\/(?:[?#][^"]*|index\.html[^"]*)?|[?#][^"]*)?)?|[?#][^"]*)?|\/(?:[?#][^"]*|index\.html[^"]*|light(?:\/(?:[?#][^"]*|index\.html[^"]*)?|[?#][^"]*)?)?)"/i,
    '/light2/ must not link back to / or /light/',
  );
});

test('legal pages preserve variant=light2 round-trip via app.js', () => {
  function makeLink(rawHref) {
    const attrs = { href: rawHref };
    return {
      get href() {
        return attrs.href.startsWith('http') ? attrs.href : `https://infinitum.systems${attrs.href}`;
      },
      set href(v) {
        attrs.href = v;
      },
      getAttribute(k) {
        return attrs[k] ?? null;
      },
      setAttribute(k, v) {
        attrs[k] = v;
      },
    };
  }

  const links = [
    makeLink('/'),
    makeLink('/#pricing'),
    makeLink('/terms.html'),
    makeLink('https://join.infinitum.systems/join'),
  ];

  const sandbox = {
    URL,
    URLSearchParams,
    Date,
    Math,
    console,
    performance: { now: () => 0 },
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    window: {
      location: { search: '?variant=light2&ref=qa' },
      matchMedia: () => ({ matches: true, addEventListener: () => {} }),
      addEventListener: () => {},
    },
    document: {
      body: { classList: { contains: (c) => c === 'legal-body' } },
      getElementById: () => null,
      querySelectorAll: (sel) => (sel === 'a[href]' ? links : sel.includes('join.infinitum.systems') ? links.filter((l) => l.getAttribute('href').startsWith('https://join.infinitum.systems/')) : []),
      addEventListener: () => {},
    },
  };

  vm.runInNewContext(appJs, sandbox);

  assert.equal(links[0].getAttribute('href'), '/light2/');
  assert.equal(links[1].getAttribute('href'), '/light2/#pricing');
  assert.equal(links[2].getAttribute('href'), '/terms.html?variant=light2');
  assert.equal(links[3].getAttribute('href'), 'https://join.infinitum.systems/join?variant=light2&ref=qa');

  // Unknown variant values (e.g. light3) must not rewrite legal-page links
  const untouched = [makeLink('/'), makeLink('/#pricing'), makeLink('/terms.html')];
  const negSandbox = {
    ...sandbox,
    window: { ...sandbox.window, location: { search: '?variant=light3' } },
    document: { ...sandbox.document, querySelectorAll: (sel) => (sel === 'a[href]' ? untouched : []) },
  };
  vm.runInNewContext(appJs, negSandbox);
  assert.equal(untouched[0].getAttribute('href'), '/');
  assert.equal(untouched[1].getAttribute('href'), '/#pricing');
  assert.equal(untouched[2].getAttribute('href'), '/terms.html');
});

test('all marketing variants put private chat first and AI second', () => {
  for (const [name, pageHtml] of [
    ['/', indexHtml],
    ['/light', lightHtml],
    ['/light2', light2Html],
  ]) {
    const metaDesc = pageHtml.match(/<meta name="description" content="([^"]+)"/);
    assert.ok(metaDesc, `Missing meta description in ${name}`);
    const desc = metaDesc[1];
    assert.ok(desc.toLowerCase().indexOf('private chat') >= 0, `Meta description missing private chat in ${name}`);
    assert.ok(desc.indexOf('AI') > desc.toLowerCase().indexOf('private chat'), `Meta description must place AI right after private chat in ${name}`);

    const lead = pageHtml.match(/<p class="hero-lead">([\s\S]*?)<\/p>/);
    assert.ok(lead, `Missing hero-lead in ${name}`);
    const chatPos = lead[1].toLowerCase().indexOf('private chat');
    const aiPos = lead[1].indexOf('AI');
    const calPos = lead[1].toLowerCase().indexOf('calendar');
    assert.ok(chatPos >= 0 && aiPos > chatPos && calPos > aiPos, `Hero lead must place private chat #1 and AI #2 in ${name}`);

    const tabs = [...pageHtml.matchAll(/data-showcase-tab="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(tabs.slice(0, 2), ['talon', 'ai'], `Showcase tabs must start with talon then ai in ${name}`);
  }

  for (const [name, pageHtml] of [
    ['/', indexHtml],
    ['/light2', light2Html],
  ]) {
    const targets = [...pageHtml.matchAll(/data-showcase-target="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(targets[0], 'ai', `First preview card next to Chat must be AI in ${name}`);
  }
});

test('/light2 re-themes all 4 product showcase mockups, phone frame, and preview cards to light mode with identical content', () => {
  for (const sel of [
    'body.theme-light2 .tl-shell',
    'body.theme-light2 .phone-frame',
    'body.theme-light2 .phone-screen',
    'body.theme-light2 .tla-shell',
    'body.theme-light2 .rcal-shell',
    'body.theme-light2 .lt-shell',
    'body.theme-light2 .pv-mini',
  ]) {
    assert.ok(light2Css.includes(sel), `Expected light-mode mockup override ${sel} in public/light2.css`);
  }
  const idxShow = indexHtml.match(/<div class="showcase" id="product-showcase">[\s\S]*?(?=<section id="capabilities">)/);
  const l2Show = light2Html.match(/<div class="showcase" id="product-showcase">[\s\S]*?(?=<section id="capabilities">)/);
  assert.ok(idxShow && l2Show, 'Expected #product-showcase in both / and /light2/');
  assert.equal(l2Show[0], idxShow[0], '/light2/ showcase HTML content must be identical to /');
});
