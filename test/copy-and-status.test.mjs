import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const indexHtml = readFileSync(join(pub, 'index.html'), 'utf8');
const privacyHtml = readFileSync(join(pub, 'privacy.html'), 'utf8');
const termsHtml = readFileSync(join(pub, 'terms.html'), 'utf8');
const stylesCss = readFileSync(join(pub, 'styles.css'), 'utf8');
const appJs = readFileSync(join(pub, 'app.js'), 'utf8');

function stripHtmlText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function createStatusMockEl(attrs = {}) {
  const attrMap = new Map(Object.entries(attrs));
  let hidden = attrMap.has('hidden');
  return {
    className: attrs.class || '',
    textContent: '',
    get hidden() {
      return hidden;
    },
    set hidden(val) {
      hidden = Boolean(val);
      if (hidden) attrMap.set('hidden', '');
      else attrMap.delete('hidden');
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
  };
}

async function runStatusHydration(fetchImpl) {
  const pill = createStatusMockEl({
    class: 'hud-pill',
    'data-status-url': 'https://join.infinitum.systems/api/public-status',
    hidden: '',
  });
  const textEl = createStatusMockEl();

  const sandbox = {
    URL,
    URLSearchParams,
    Float32Array,
    Math,
    Date,
    String,
    Array,
    Number,
    AbortController,
    setTimeout,
    clearTimeout,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0,
    fetch: fetchImpl,
    window: {
      location: { search: '' },
      matchMedia: () => ({ matches: true }),
      addEventListener: () => {},
      innerWidth: 1440,
      innerHeight: 900,
      devicePixelRatio: 1,
    },
    document: {
      getElementById: (id) => {
        if (id === 'status-pill') return pill;
        if (id === 'status-pill-text') return textEl;
        return null;
      },
      querySelectorAll: () => [],
    },
  };

  vm.runInNewContext(appJs, sandbox, { filename: 'public/app.js' });
  await new Promise((resolve) => setTimeout(resolve, 10));
  return { pill, textEl };
}

test('status pill is hidden by default inside a live status region and CSS', () => {
  assert.match(indexHtml, /<div class="status-slot" role="status">\s*<span\b[^>]*id="status-pill"[^>]*\bhidden\b[^>]*>/);
  assert.match(indexHtml, /<span id="status-pill-text"><\/span>/);
  assert.match(stylesCss, /\.hud-pill\[hidden\]\s*\{[^}]*display:\s*none;/);
  assert.doesNotMatch(indexHtml, /ready for deployment/i);
  assert.doesNotMatch(appJs, /ready for deployment/i);
});

test('status pill stays hidden when hot-pool ships are immediately ready', async () => {
  const { pill, textEl } = await runStatusHydration(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ instantReady: true, signupsPaused: false }),
    }),
  );
  assert.equal(pill.hidden, true);
  assert.equal(pill.hasAttribute('hidden'), true);
  assert.equal(textEl.textContent, '');
});

test('status pill shows wait time when hot-pool ships are unavailable', async () => {
  const { pill, textEl } = await runStatusHydration(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ instantReady: false }),
    }),
  );
  assert.equal(pill.hidden, false);
  assert.equal(pill.hasAttribute('hidden'), false);
  assert.equal(textEl.textContent, 'High demand (~15 min setup)');
  assert.doesNotMatch(textEl.textContent, /\/\//);
});

test('status pill shows pause notice when signupsPaused is true', async () => {
  const { pill, textEl } = await runStatusHydration(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ signupsPaused: true }),
    }),
  );
  assert.equal(pill.hidden, false);
  assert.equal(textEl.textContent, 'Signups temporarily paused');
});

test('status pill stays hidden on network or HTTP error', async () => {
  const failed = await runStatusHydration(() => Promise.reject(new Error('offline')));
  assert.equal(failed.pill.hidden, true);
  assert.equal(failed.textEl.textContent, '');

  const httpErr = await runStatusHydration(() => Promise.resolve({ ok: false, status: 503 }));
  assert.equal(httpErr.pill.hidden, true);
  assert.equal(httpErr.textEl.textContent, '');
});

test('cyberpunk labels and slash prefixes are removed across HTML pages and app.js UI copy', () => {
  for (const [name, doc] of [
    ['index.html', indexHtml],
    ['privacy.html', privacyHtml],
    ['terms.html', termsHtml],
  ]) {
    const visible = stripHtmlText(doc);
    assert.doesNotMatch(doc, /brand-sub/i, `brand-sub should be removed from ${name}`);
    assert.doesNotMatch(visible, /\/\/\s*sys/i, `// sys should be removed from ${name}`);
    assert.doesNotMatch(visible, /\bmod[_\s]*0?[1-9]\b/i, `mod prefix should be removed from ${name}`);
    assert.doesNotMatch(visible, /\s\/\/\s/, `Cyberpunk " // " separator found in visible text of ${name}`);
  }
  assert.doesNotMatch(appJs, /0[1-3]\s*\/\//, 'Cyberpunk topology phase slashes should be removed from app.js');
  assert.doesNotMatch(appJs, /STATUS\s*\/\//, 'Cyberpunk status prefix should be removed from app.js');
  assert.doesNotMatch(appJs, /labelOrb:\s*'Your Server'/, 'Canvas topology label should say Your VM');
});

test('top navigation trims redundant scroll links across pages', () => {
  const mainHeader = indexHtml.slice(indexHtml.indexOf('<header'), indexHtml.indexOf('</header>'));
  for (const removed of ['#capabilities', '#architecture', '#sovereignty', '#downloads']) {
    assert.ok(!mainHeader.includes(`href="${removed}"`), `Top nav should omit redundant link ${removed}`);
  }
  assert.ok(mainHeader.includes('href="#pricing"'), 'Top nav should keep #pricing');
  assert.ok(mainHeader.includes('href="#faq"'), 'Top nav should keep #faq');
  assert.ok(mainHeader.includes('https://portal.infinitum.systems/portal'), 'Top nav should keep Portal');
  assert.ok(mainHeader.includes('https://join.infinitum.systems/join'), 'Top nav should keep primary CTA');

  for (const [name, doc] of [
    ['privacy.html', privacyHtml],
    ['terms.html', termsHtml],
  ]) {
    const hdr = doc.slice(doc.indexOf('<header'), doc.indexOf('</header>'));
    assert.ok(!hdr.includes('href="/#capabilities"'), `${name} nav should omit redundant Apps link`);
  }
});

test('AI filler copy is stripped and pricing clearly explains personal VM with hosting included', () => {
  const mainHtml = indexHtml.slice(indexHtml.indexOf('<main>'), indexHtml.indexOf('</main>'));
  const mainText = stripHtmlText(mainHtml);

  for (const phrase of [
    /\bno jargon\b/i,
    /\bno fluff\b/i,
    /\btake command\b/i,
    /\bstep\s*0?[1-3]\b/i,
    /\bdeployment sequence\b/i,
    /\byou own the server\b/i,
  ]) {
    assert.doesNotMatch(mainText, phrase, `Removed filler or misleading copy matched ${phrase}`);
  }
  assert.ok(!indexHtml.includes('steps-grid'), 'Verbose multi-step block should be removed');
  assert.ok(!indexHtml.includes('class="terminal"'), 'Fake CLI export terminal should be removed');

  const downloadsHtml = indexHtml.slice(
    indexHtml.indexOf('<div class="downloads-panel" id="downloads">'),
    indexHtml.indexOf('<section id="pricing">'),
  );
  assert.match(downloadsHtml, /<h2>Get Groundwire<\/h2>/, 'Downloads section should use h2 for proper heading hierarchy');
  assert.doesNotMatch(downloadsHtml, /<h4>/, 'Downloads cards should use h3, not h4');

  const pricingSection = indexHtml.slice(
    indexHtml.indexOf('<section id="pricing">'),
    indexHtml.indexOf('<section id="faq"'),
  );
  const pricingText = stripHtmlText(pricingSection);
  assert.match(pricingText, /personal virtual machine/i);
  assert.match(pricingText, /hosting included/i);
  assert.doesNotMatch(pricingText, /Everything in Annual/i, 'Quarterly card must not contradict plan billing');
  assert.match(pricingText, /All payments are final/i, 'Pricing should match Terms non-refundable language');

  assert.match(stripHtmlText(termsHtml), /personal virtual machine/i, 'Terms should use personal virtual machine framing');

  const marketingHtml = mainHtml
    .replace(/<div class="showcase" id="product-showcase">[\s\S]*?(?=<section id="capabilities">)/, ' ')
    .replace(/<span class="sr-only">[\s\S]*?<\/span>/gi, ' ');
  const words = stripHtmlText(marketingHtml).split(' ').filter(Boolean);
  assert.ok(
    words.length <= 800,
    `Main landing page copy outside interactive mockups should stay tight and stripped of filler (<= 800 words), got ${words.length}`,
  );
});

test('AI is separated into its own product/feature category outside Docs & Web', () => {
  const capSection = indexHtml.slice(
    indexHtml.indexOf('<section id="capabilities">'),
    indexHtml.indexOf('<section id="architecture"'),
  );
  const docsCardMatch = capSection.match(/<div class="app-card">\s*<h3>Docs &amp; Web<\/h3>[\s\S]*?<\/div>/);
  assert.ok(docsCardMatch, 'Expected Docs & Web app card inside #capabilities');
  assert.doesNotMatch(docsCardMatch[0], /\bAI\b/i, 'Docs & Web card must not bundle AI');

  const aiCatMatch = capSection.match(/<div class="ai-category"[^>]*>[\s\S]*?<\/section>/);
  assert.ok(aiCatMatch, 'Expected dedicated .ai-category container inside #capabilities');
  assert.match(aiCatMatch[0], /<h3>AI Assistant<\/h3>/, 'Dedicated AI category should feature AI Assistant heading');
});

test('marketing landing pages and app.js do not advertise mail, email, or Auspex', () => {
  const lightHtml = readFileSync(join(pub, 'light/index.html'), 'utf8');
  const light2Html = readFileSync(join(pub, 'light2/index.html'), 'utf8');
  const appJs = readFileSync(join(pub, 'app.js'), 'utf8');
  const MAIL_MARKETING_RE =
    /\bauspex\b|\b(?:e-?|g|web|hot)?mail(?:s|box(?:es)?|ing|ed|ers?)?\b|\b(?:smtp|imap|jmap|pop3)\b/i;
  for (const [name, pageHtml] of [
    ['index.html', indexHtml],
    ['light/index.html', lightHtml],
    ['light2/index.html', light2Html],
  ]) {
    assert.match(pageHtml, /mailto:support@infinitum\.systems/, `Expected support mailto link in ${name}`);
    const withoutMailto = pageHtml.replace(/mailto:[^"'\s<>]+/gi, '');
    assert.doesNotMatch(
      withoutMailto,
      MAIL_MARKETING_RE,
      `Marketing page ${name} must not advertise mail/email or Auspex`,
    );
  }
  assert.doesNotMatch(appJs, MAIL_MARKETING_RE, 'public/app.js must not reference mail or Auspex');
});
