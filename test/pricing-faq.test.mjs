import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const indexHtml = readFileSync(join(pub, 'index.html'), 'utf8');
const termsHtml = readFileSync(join(pub, 'terms.html'), 'utf8');
const privacyHtml = readFileSync(join(pub, 'privacy.html'), 'utf8');
const stylesCss = readFileSync(join(pub, 'styles.css'), 'utf8');
const appJs = readFileSync(join(pub, 'app.js'), 'utf8');

function extractSection(html, id) {
  const match = html.match(new RegExp(`<section id="${id}"[^>]*>[\\s\\S]*?<\\/section>`));
  assert.ok(match, `Expected <section id="${id}">`);
  return match[0];
}

function stripTags(str) {
  return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('pricing section renders all 3 plans in a single 3-column desktop row without bullet lists', () => {
  const pricing = extractSection(indexHtml, 'pricing');

  const cards = [...pricing.matchAll(/<div class="price-card(?:\s+featured)?">([\s\S]*?)<\/div>\s*(?=<div class="price-card|<\/div>\s*<div class="compare-wrap")/g)];
  assert.equal(cards.length, 3, `Expected exactly 3 pricing cards, found ${cards.length}`);

  // Verify plan names, pricing, and exact live checkout links in order: Monthly, Quarterly, Annual
  assert.match(cards[0][0], /\$10\s*<span>\/\s*month<\/span>/);
  assert.match(cards[0][0], /href="https:\/\/join\.infinitum\.systems\/join\?plan=monthly_10"/);

  assert.match(cards[1][0], /\$24\s*<span>\/\s*quarter<\/span>/);
  assert.match(cards[1][0], /href="https:\/\/join\.infinitum\.systems\/join\?plan=quarterly_18_plus_setup"/);

  assert.match(cards[2][0], /\$96\s*<span>\/\s*year<\/span>/);
  assert.match(cards[2][0], /href="https:\/\/join\.infinitum\.systems\/join\?plan=annual_72"/);

  // No long bullet-point lists in pricing cards
  assert.doesNotMatch(pricing, /class="price-list"/, 'Pricing cards must not use .price-list bullet lists');
  assert.doesNotMatch(pricing, /<ul\b/i, 'Pricing section must replace bullet lists with the comparison table');
});

test('CSS locks .price-grid to 3 equal columns on desktop and only stacks on mobile', () => {
  const priceGridBlock = stylesCss.match(/\.price-grid\s*\{([^}]+)\}/);
  assert.ok(priceGridBlock, 'Expected .price-grid CSS rule');
  assert.match(
    priceGridBlock[1],
    /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/,
    '.price-grid must use explicit repeat(3, minmax(0, 1fr)) on desktop so the third card never wraps',
  );
  assert.doesNotMatch(
    priceGridBlock[1],
    /auto-fit|auto-fill/,
    '.price-grid must not use auto-fit/auto-fill which can wrap the third card on desktop',
  );

  // Must NOT change .price-grid column count at the 980px tablet/small-desktop breakpoint
  const bp980 = stylesCss.match(/@media\s*\(max-width:\s*980px\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(bp980, 'Expected 980px responsive media query');
  assert.doesNotMatch(
    bp980[1],
    /\.price-grid\s*\{[^}]*grid-template-columns/,
    '.price-grid must remain 3 columns above 760px desktop widths',
  );

  // Stacks cleanly at mobile breakpoint while preserving DOM/focus order
  const bp760 = stylesCss.match(/@media\s*\(max-width:\s*760px\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(bp760, 'Expected 760px responsive media query');
  assert.match(bp760[1], /\.price-grid\s*\{\s*grid-template-columns:\s*1fr;/);
  assert.doesNotMatch(bp760[1], /order:\s*-1/, 'Keep visual order aligned with DOM/keyboard focus order on mobile');

  // Comparison table wrapper is positioned so .sr-only spans stay clipped inside overflow-x: auto
  const compareWrapBlock = stylesCss.match(/\.compare-wrap\s*\{([^}]+)\}/);
  assert.ok(compareWrapBlock, 'Expected .compare-wrap CSS rule');
  assert.match(
    compareWrapBlock[1],
    /position:\s*relative/,
    '.compare-wrap must set position: relative so .sr-only cell labels do not cause mobile horizontal overflow',
  );
  assert.match(stylesCss, /\.compare-wrap:focus-visible/);
  assert.match(stylesCss, /\.compare-table tbody tr:hover td\.col-featured/);
});

test('feature comparison table has concise row labels on the left and checkmarks or blanks across all 3 plans', () => {
  const pricing = extractSection(indexHtml, 'pricing');
  assert.match(
    pricing,
    /<div class="compare-wrap" tabindex="0" role="region" aria-label="[^"]+">/,
    'Scrollable .compare-wrap must be keyboard-focusable with region role and aria-label',
  );
  const tableMatch = pricing.match(/<table class="compare-table">([\s\S]*?)<\/table>/);
  assert.ok(tableMatch, 'Expected .compare-table inside #pricing');
  const table = tableMatch[1];

  assert.match(table, /<caption\b[^>]*>[\s\S]*?<\/caption>/, 'Comparison table needs an accessible <caption>');

  const theadMatch = table.match(/<thead>([\s\S]*?)<\/thead>/);
  assert.ok(theadMatch, 'Comparison table needs <thead>');
  const colHeadersRaw = [...theadMatch[1].matchAll(/<th\b[^>]*scope="col"[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1]);
  assert.equal(colHeadersRaw.length, 4, `Expected 4 column headers (label + 3 plans), got ${colHeadersRaw.length}`);
  for (const raw of colHeadersRaw.slice(1)) {
    assert.match(raw, /\s<span class="compare-col-price">/, 'Column header must include space before price span');
  }
  const colHeaders = colHeadersRaw.map(stripTags);
  assert.match(colHeaders[1], /Monthly/i);
  assert.match(colHeaders[2], /Quarterly/i);
  assert.match(colHeaders[3], /Annual/i);

  const tbodyMatch = table.match(/<tbody>([\s\S]*?)<\/tbody>/);
  assert.ok(tbodyMatch, 'Comparison table needs <tbody>');
  const rows = [...tbodyMatch[1].matchAll(/<tr>([\s\S]*?)<\/tr>/g)];
  assert.ok(rows.length >= 8, `Expected at least 8 comparison rows, got ${rows.length}`);

  let checkmarkCells = 0;
  let blankCells = 0;

  for (const [, rowHtml] of rows) {
    const labelMatch = rowHtml.match(/<th\b[^>]*scope="row"[^>]*>([\s\S]*?)<\/th>/);
    assert.ok(labelMatch, `Comparison row missing <th scope="row">: ${rowHtml}`);
    const labelText = stripTags(labelMatch[1]);
    const labelWords = labelText.split(/\s+/).filter(Boolean);
    assert.ok(
      labelWords.length <= 6,
      `Row label should stay concise (<= 6 words), got ${labelWords.length}: "${labelText}"`,
    );

    const cells = [...rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)];
    assert.equal(cells.length, 3, `Expected 3 plan cells for row "${labelText}", got ${cells.length}`);

    for (const [fullCell, cellInner] of cells) {
      const hasCheck = /<svg\b[^>]*class="chk-ico[^"]*"[^>]*>/.test(cellInner);
      const isBlank = /\bcompare-blank\b/.test(fullCell);
      assert.ok(
        hasCheck !== isBlank,
        `Each comparison cell must be either a checkmark or a blank (row "${labelText}")`,
      );
      if (hasCheck) {
        checkmarkCells++;
        assert.match(cellInner, /\bviewBox="0 0 16 16"/);
        assert.match(cellInner, /\baria-hidden="true"/);
        assert.match(cellInner, /<span class="sr-only">Included<\/span>/);
      } else {
        blankCells++;
        assert.match(cellInner, /<span class="sr-only">Not included<\/span>/);
        assert.doesNotMatch(cellInner, /<svg\b/);
      }
    }
  }

  assert.ok(checkmarkCells > 0, 'Comparison table must include checkmark cells');
  assert.ok(blankCells > 0, 'Comparison table must include blank cells differentiating billing plans');
});

test('all $15 identity setup fee references are removed and 7-day free trial is clearly highlighted', () => {
  for (const [name, pageHtml] of [
    ['index.html', indexHtml],
    ['terms.html', termsHtml],
    ['privacy.html', privacyHtml],
  ]) {
    assert.doesNotMatch(
      pageHtml,
      /\$15(?:\.00)?\b|\$39(?:\.00)?\b|one-time identity|identity fee|setup fee|Save \$15/i,
      `Unexpected $15 setup fee reference in public/${name}`,
    );
    assert.doesNotMatch(
      pageHtml,
      /before day 7/i,
      `Inconsistent "before day 7" deadline wording in public/${name} (use "before your 7-day trial ends")`,
    );
  }

  const pricing = extractSection(indexHtml, 'pricing');
  assert.match(pricing, /class="trial-badge"/, 'Pricing section should highlight the 7-day free trial badge');
  assert.match(pricing, /7-Day Free Trial/i);
  assert.match(pricing, /\$0\s+due\s+today/i);
  assert.match(pricing, /renew automatically/i, 'Pricing intro should disclose automatic renewal');
  assert.match(pricing, /non-refundable/i, 'Pricing intro should disclose post-trial non-refundable policy');

  // Hero CTA and pricing intro highlight the 7-day free trial
  assert.match(indexHtml, /<a class="btn btn-amber"[^>]*>Start 7-Day Free Trial<\/a>/);
  assert.match(indexHtml, /Start your 7-day free trial/i);

  // Terms and Privacy pages reflect updated effective date, trial policy, AI subprocessor, and VM framing
  assert.match(termsHtml, /Effective Date:\s*December 18, 2026/);
  assert.match(termsHtml, /7-Day Free Trial/);
  assert.match(termsHtml, /cancel during your 7-day free trial/i);
  assert.match(termsHtml, /Monthly Hosting:.*\$10\/month/);
  assert.match(termsHtml, /Quarterly Hosting:.*\$24\/quarter/);
  assert.match(termsHtml, /Annual Hosting:.*\$96\/year/);
  assert.match(privacyHtml, /Effective Date:\s*December 18, 2026/);
  assert.match(privacyHtml, /7-day free trial[\s\S]*7-day grace window[\s\S]*90 days/i);
  assert.doesNotMatch(privacyHtml, /deprovisioned|deleted immediately/i);
  assert.match(privacyHtml, /OpenRouter/i);
  assert.doesNotMatch(privacyHtml, /per-server|your server/i);
});

test('FAQ section directly explains that Infinitum provides a personal computer running Groundwire, a fork of Urbit', () => {
  const faq = extractSection(indexHtml, 'faq');
  const items = [...faq.matchAll(/<div class="faq-item[^"]*">([\s\S]*?)<\/div>/g)];
  assert.ok(items.length >= 6, `Expected at least 6 FAQ items, got ${items.length}`);

  // Lead FAQ directly answers what the service actually runs without Taproot claim
  const firstItem = stripTags(items[0][1]);
  assert.match(firstItem, /What does Infinitum actually run\?/i);
  assert.match(firstItem, /personal computer/i);
  assert.match(firstItem, /Groundwire/);
  assert.match(firstItem, /fork of Urbit/i);
  assert.doesNotMatch(firstItem, /taproot/i, 'FAQ must not include the removed Taproot reference or claim');

  for (const [name, pageHtml] of [
    ['index.html', indexHtml],
    ['terms.html', termsHtml],
    ['privacy.html', privacyHtml],
  ]) {
    assert.doesNotMatch(pageHtml, /\btaproot\b/i, `Taproot reference must be removed from public/${name}`);
  }

  // FAQ also covers the 7-day free trial
  assert.match(faq, /7-day free trial/i);
});

test('attribution forwarding preserves query params across monthly, quarterly, and annual checkout links', () => {
  const links = [
    'https://join.infinitum.systems/join?plan=monthly_10',
    'https://join.infinitum.systems/join?plan=quarterly_18_plus_setup',
    'https://join.infinitum.systems/join?plan=annual_72',
  ].map((href) => ({ href }));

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
      location: { search: '?ref=pricing&utm_campaign=trial7' },
      matchMedia: () => ({ matches: true }),
      addEventListener: () => {},
      innerWidth: 1440,
      innerHeight: 900,
      devicePixelRatio: 1,
    },
    document: {
      getElementById: () => null,
      querySelectorAll: (sel) => (sel === 'a[href^="https://join.infinitum.systems/"]' ? links : []),
    },
  };

  vm.runInNewContext(appJs, sandbox, { filename: 'public/app.js' });

  assert.equal(links[0].href, 'https://join.infinitum.systems/join?plan=monthly_10&ref=pricing&utm_campaign=trial7');
  assert.equal(
    links[1].href,
    'https://join.infinitum.systems/join?plan=quarterly_18_plus_setup&ref=pricing&utm_campaign=trial7',
  );
  assert.equal(links[2].href, 'https://join.infinitum.systems/join?plan=annual_72&ref=pricing&utm_campaign=trial7');
});

test('local HTTP check serves updated pricing table, FAQ, terms, and CSS with 200 OK', async () => {
  const routes = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/terms.html': ['terms.html', 'text/html; charset=utf-8'],
    '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  };

  const server = createServer((req, res) => {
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
    const homeRes = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(homeRes.status, 200);
    const homeBody = await homeRes.text();
    assert.ok(homeBody.includes('plan=monthly_10'));
    assert.ok(homeBody.includes('class="compare-table"'));
    assert.ok(homeBody.includes('fork of Urbit'));

    const termsRes = await fetch(`http://127.0.0.1:${port}/terms.html`);
    assert.equal(termsRes.status, 200);
    const termsBody = await termsRes.text();
    assert.ok(termsBody.includes('7-Day Free Trial'));
    assert.ok(!termsBody.includes('$15'));

    const cssRes = await fetch(`http://127.0.0.1:${port}/styles.css`);
    assert.equal(cssRes.status, 200);
    const cssBody = await cssRes.text();
    assert.ok(cssBody.includes('.compare-table'));
    assert.ok(cssBody.includes('repeat(3, minmax(0, 1fr))'));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
