#!/usr/bin/env node
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');

const failures = [];
function assert(cond, msg) {
  if (!cond) failures.push(msg);
}

const requiredFiles = [
  'index.html',
  'light/index.html',
  'light2/index.html',
  'privacy.html',
  'terms.html',
  'styles.css',
  'light.css',
  'light2.css',
  'app.js',
  'favicon.svg',
  'assets/avatar-mike.webp',
  'assets/avatar-sarah.webp',
  'assets/avatar-dan.webp',
  'assets/avatar-katie.webp',
  'assets/avatar-tyler.webp',
  'assets/badge-app-store.svg',
  'assets/badge-google-play.svg',
];
for (const f of requiredFiles) {
  assert(existsSync(join(pub, f)), `Missing required file: public/${f}`);
}

// Validate required WebP avatar assets have valid RIFF/WEBP headers
for (const f of requiredFiles.filter((name) => name.startsWith('assets/avatar-') && name.endsWith('.webp'))) {
  const full = join(pub, f);
  if (existsSync(full)) {
    const buf = readFileSync(full);
    const isWebp =
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP';
    assert(isWebp, `Invalid WebP avatar asset: public/${f}`);
  }
}

// Validate required SVG assets have valid <svg> markup and viewBox
for (const f of requiredFiles.filter((name) => name.startsWith('assets/') && name.endsWith('.svg'))) {
  const full = join(pub, f);
  if (existsSync(full)) {
    const svg = readFileSync(full, 'utf8');
    assert(svg.includes('<svg') && /\bviewBox="[^"]+"/.test(svg), `Invalid SVG asset: public/${f}`);
  }
}

const html = readFileSync(join(pub, 'index.html'), 'utf8');
const lightHtml = readFileSync(join(pub, 'light/index.html'), 'utf8');
const light2Html = readFileSync(join(pub, 'light2/index.html'), 'utf8');
const privacyHtml = readFileSync(join(pub, 'privacy.html'), 'utf8');
const termsHtml = readFileSync(join(pub, 'terms.html'), 'utf8');
const css = readFileSync(join(pub, 'styles.css'), 'utf8');
const lightCss = readFileSync(join(pub, 'light.css'), 'utf8');
const light2Css = readFileSync(join(pub, 'light2.css'), 'utf8');
const js = readFileSync(join(pub, 'app.js'), 'utf8');

// 1. Validate JS syntax via `node --check`
try {
  execFileSync(process.execPath, ['--check', join(pub, 'app.js')], { stdio: 'pipe' });
} catch (err) {
  failures.push(`JS syntax error in public/app.js: ${err.stderr?.toString() || err.message}`);
}

// 2. Enforce strict CSP compatibility & copy hygiene across all HTML pages
const faqMatch = html.match(/<section id="faq"[^>]*>[\s\S]*?<\/section>/);
assert(faqMatch, 'Missing #faq section in public/index.html');
const htmlOutsideFaq = faqMatch ? html.replace(faqMatch[0], '') : html;

const lightFaqMatch = lightHtml.match(/<section\b[^>]*\bid="faq"[^>]*>[\s\S]*?<\/section>/);
assert(lightFaqMatch, 'Missing #faq section in public/light/index.html');
const lightHtmlOutsideFaq = lightFaqMatch ? lightHtml.replace(lightFaqMatch[0], '') : lightHtml;

const light2FaqMatch = light2Html.match(/<section\b[^>]*\bid="faq"[^>]*>[\s\S]*?<\/section>/);
assert(light2FaqMatch, 'Missing #faq section in public/light2/index.html');
const light2HtmlOutsideFaq = light2FaqMatch ? light2Html.replace(light2FaqMatch[0], '') : light2Html;

for (const [name, pageHtml] of [
  ['index.html', html],
  ['light/index.html', lightHtml],
  ['light2/index.html', light2Html],
  ['privacy.html', privacyHtml],
  ['terms.html', termsHtml],
]) {
  assert(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(pageHtml), `Inline <script> tag found in public/${name}`);
  assert(!/\son[a-z]+\s*=/i.test(pageHtml), `Inline event handler attribute found in public/${name}`);
  assert(!/\sstyle\s*=/i.test(pageHtml), `Inline style attribute found in public/${name}`);
  const urbitScope =
    name === 'index.html'
      ? htmlOutsideFaq
      : name === 'light/index.html'
        ? lightHtmlOutsideFaq
        : name === 'light2/index.html'
          ? light2HtmlOutsideFaq
          : pageHtml;
  assert(!/\burbit\b/i.test(urbitScope), `Unexpected "urbit" term outside #faq in public/${name}`);
  assert(!pageHtml.includes('&mdash;') && !pageHtml.includes('—'), `Em-dash found in public/${name}`);
  assert(!/\/\/\s*SYS\b/i.test(pageHtml), `Removed cyberpunk "// SYS" label found in public/${name}`);
  assert(!/\bMOD_?0?[1-9]\b/i.test(pageHtml), `Removed cyberpunk module prefix found in public/${name}`);
  assert(!/\bSTEP\s*\/\//i.test(pageHtml), `Removed cyberpunk step prefix found in public/${name}`);
  assert(!/\bSTATUS\s*\/\//i.test(pageHtml), `Removed cyberpunk status prefix found in public/${name}`);
  assert(!/\bno jargon\b|\bno fluff\b|\btake command\b/i.test(pageHtml), `Removed filler phrase found in public/${name}`);
  assert(
    !/\$15(?:\.00)?\b|\$39(?:\.00)?\b|one-time identity|identity fee|setup fee|Save \$15/i.test(pageHtml),
    `Stale $15 identity setup fee reference found in public/${name}`,
  );
  assert(!/\bgevolut\b|\bgevulot\b/i.test(pageHtml), `Removed Gevulot/Gevolut reference found in public/${name}`);
  assert(!/\btaproot\b/i.test(pageHtml), `Removed Taproot reference found in public/${name}`);
}

// 2b. Validate SVG assets are CSP-clean and no stale flat avatar SVGs remain
const assetsDir = join(pub, 'assets');
if (existsSync(assetsDir)) {
  for (const file of readdirSync(assetsDir).filter((f) => f.endsWith('.svg'))) {
    assert(!file.startsWith('avatar-'), `Stale flat SVG avatar found in public/assets/${file}`);
    const svg = readFileSync(join(assetsDir, file), 'utf8');
    assert(/<svg\b[^>]*\bviewBox="[^"]+"/i.test(svg), `Invalid SVG or missing viewBox in public/assets/${file}`);
    assert(!/<script/i.test(svg), `Script tag found in public/assets/${file}`);
    assert(!/<style\b/i.test(svg), `Style tag found in public/assets/${file}`);
    assert(!/\son[a-z]+\s*=/i.test(svg), `Inline event handler found in public/assets/${file}`);
    assert(!/\sstyle\s*=/i.test(svg), `Inline style attribute found in public/assets/${file}`);
  }
}

// 3. Verify key copy & structural invariants
assert(html.includes('Your digital life,'), 'Missing hero heading text');
assert(html.includes('under your control.'), 'Missing hero highlight text');
assert(html.includes('id="product-showcase"'), 'Missing hero product showcase container');
assert(!html.includes('data-showcase-tab="bitcoin"') && !html.includes('id="panel-bitcoin"'), 'Gevulot/Bitcoin wallet showcase must be removed');
assert(!lightHtml.includes('data-showcase-tab="bitcoin"') && !lightHtml.includes('id="panel-bitcoin"'), 'Gevulot/Bitcoin wallet showcase must be removed from public/light/index.html');
assert(!/\bgevolut\b|\bgevulot\b/i.test(js) && !/\bgevolut\b|\bgevulot\b/i.test(css) && !/\bgevolut\b|\bgevulot\b/i.test(lightCss) && !/\bgevolut\b|\bgevulot\b/i.test(light2Css), 'Gevulot/Gevolut code and styles must be removed from app.js, styles.css, light.css, and light2.css');
const MAIL_MARKETING_RE =
  /\bauspex\b|\b(?:e-?|g|web|hot)?mail(?:s|box(?:es)?|ing|ed|ers?)?\b|\b(?:smtp|imap|jmap|pop3)\b/i;
for (const [name, pageHtml] of [
  ['index.html', html],
  ['light/index.html', lightHtml],
  ['light2/index.html', light2Html],
]) {
  const withoutMailto = pageHtml.replace(/mailto:[^"'\s<>]+/gi, '');
  assert(!MAIL_MARKETING_RE.test(withoutMailto), `Mail/Auspex marketing copy must be removed from public/${name}`);
}
for (const [name, src] of [
  ['app.js', js],
  ['styles.css', css],
  ['light.css', lightCss],
  ['light2.css', light2Css],
]) {
  assert(
    typeof src === 'string' && !MAIL_MARKETING_RE.test(src),
    `Mail/Auspex references must be removed from public/${name}`,
  );
}
assert(!light2Html.includes('data-showcase-tab="bitcoin"') && !light2Html.includes('id="panel-bitcoin"'), 'Gevulot/Bitcoin wallet showcase must be removed from public/light2/index.html');
assert(light2Html.includes('class="ai-category"'), 'AI must be separated into its own product/feature category in public/light2/index.html');
assert(html.includes('class="ai-category"'), 'AI must be separated into its own product/feature category');
assert(lightHtml.includes('class="ai-category"'), 'AI must be separated into its own product/feature category in public/light/index.html');
assert(html.includes('id="hero-gl"'), 'Missing #hero-gl canvas');
assert(html.includes('id="core-gl"'), 'Missing #core-gl canvas');
assert(html.includes('id="cipher-gl"'), 'Missing #cipher-gl canvas');
assert(html.includes('id="status-pill"'), 'Missing #status-pill element');
assert(
  /<span\b[^>]*id="status-pill"[^>]*\bhidden\b[^>]*>/.test(html),
  '#status-pill must be hidden by default until a wait time is reported',
);
assert(
  !html.includes('READY FOR DEPLOYMENT') && !js.includes('READY FOR DEPLOYMENT'),
  'Idle "READY FOR DEPLOYMENT" status copy must not be present',
);
assert(
  !/you own the server/i.test(html),
  'Pricing/page copy must describe a personal virtual machine rather than implying physical server ownership',
);
assert(css.includes('.hud-pill[hidden]'), 'public/styles.css must hide .hud-pill[hidden]');
assert(
  html.includes('href="https://join.infinitum.systems/join?plan=monthly_10"'),
  'Missing exact monthly_10 checkout link',
);
assert(
  html.includes('href="https://join.infinitum.systems/join?plan=quarterly_18_plus_setup"'),
  'Missing exact quarterly_18_plus_setup checkout link',
);
assert(
  html.includes('href="https://join.infinitum.systems/join?plan=annual_72"'),
  'Missing exact annual_72 checkout link',
);
assert(
  /7-day free trial/i.test(html) && /7-day free trial/i.test(termsHtml),
  '7-day free trial must be highlighted in index.html and terms.html',
);
assert(
  html.includes('class="compare-table"') && !html.includes('class="price-list"'),
  'Pricing must use feature comparison table instead of bullet lists',
);
assert(
  faqMatch && /personal computer/i.test(faqMatch[0]) && /Groundwire/i.test(faqMatch[0]) && /\bUrbit\b/.test(faqMatch[0]),
  'FAQ must explain that Infinitum provides a personal computer running Groundwire, a fork of Urbit',
);
const allowedCheckoutPlans = new Set(['monthly_10', 'quarterly_18_plus_setup', 'annual_72']);
for (const [name, pageHtml] of [
  ['index.html', html],
  ['light/index.html', lightHtml],
  ['light2/index.html', light2Html],
  ['privacy.html', privacyHtml],
  ['terms.html', termsHtml],
]) {
  for (const m of pageHtml.matchAll(/href="(https:\/\/join\.infinitum\.systems\/join[^"]*)"/g)) {
    const decodedHref = m[1].replace(/&amp;/g, '&');
    let parsed;
    try {
      parsed = new URL(decodedHref);
    } catch {
      failures.push(`Invalid checkout URL "${decodedHref}" in public/${name}`);
      continue;
    }
    const plan = parsed.searchParams.get('plan');
    if (plan !== null) {
      assert(
        allowedCheckoutPlans.has(plan),
        `Unexpected checkout plan ID "${plan}" in public/${name} (expected one of: ${[...allowedCheckoutPlans].join(', ')})`,
      );
    }
  }
  for (const m of pageHtml.matchAll(/<button\b[^>]*>([\s\S]*?)<\/button>/gi)) {
    assert(
      !/<div\b/i.test(m[1]),
      `Invalid <div> child inside <button> element in public/${name}`,
    );
  }
}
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
  html.includes('src="/assets/badge-app-store.svg"'),
  'Missing official Apple App Store badge artwork reference',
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

// Verify all external download links open safely in a new tab across landing variants
for (const [name, pageHtml] of [
  ['index.html', html],
  ['light/index.html', lightHtml],
  ['light2/index.html', light2Html],
]) {
  for (const m of pageHtml.matchAll(/<a\b[^>]*data-download-platform="[^"]+"[^>]*>/g)) {
    const tag = m[0];
    const hrefMatch = tag.match(/\bhref="([^"]+)"/);
    assert(hrefMatch, `Download link missing href in public/${name}: ${tag}`);
    if (hrefMatch && hrefMatch[1].startsWith('https://')) {
      assert(tag.includes('target="_blank"'), `External download link missing target="_blank" in public/${name}: ${hrefMatch[1]}`);
      assert(
        /\brel="[^"]*\bnoopener\b[^"]*\bnoreferrer\b[^"]*"/.test(tag),
        `External download link missing rel="noopener noreferrer" in public/${name}: ${hrefMatch[1]}`,
      );
    }
  }
}

// 3b. Verify /light alternative marketing page invariants
assert(lightHtml.includes('href="/light.css"'), 'public/light/index.html must load /light.css');
assert(lightHtml.includes('src="/app.js"'), 'public/light/index.html must load /app.js');
assert(lightHtml.includes('id="product-showcase"'), 'Missing #product-showcase in public/light/index.html');
assert(lightHtml.includes('id="status-pill-text"'), 'Missing #status-pill-text in public/light/index.html');
assert(lightHtml.includes('id="mobile-dl-note"'), 'Missing #mobile-dl-note in public/light/index.html');
assert(lightHtml.includes('id="store-trademarks"'), 'Missing #store-trademarks in public/light/index.html');
assert(lightHtml.includes('id="copy-year"'), 'Missing #copy-year in public/light/index.html');
assert(
  lightHtml.includes('data-store-badge-slot="google-play"'),
  'Missing Google Play badge slot in public/light/index.html',
);
assert(
  /<span\b[^>]*id="status-pill"[^>]*\bhidden\b[^>]*>/.test(lightHtml),
  '#status-pill must be hidden by default in public/light/index.html',
);
assert(lightCss.includes('.status-pill[hidden]'), 'public/light.css must hide .status-pill[hidden]');
assert(lightCss.includes('prefers-reduced-motion: reduce'), 'public/light.css missing reduced-motion fallback');
assert(
  lightHtml.includes('href="https://join.infinitum.systems/join?plan=monthly_10&amp;variant=light"'),
  'Missing exact monthly_10 checkout link with variant=light in public/light/index.html',
);
assert(
  lightHtml.includes('href="https://join.infinitum.systems/join?plan=quarterly_18_plus_setup&amp;variant=light"'),
  'Missing exact quarterly_18_plus_setup checkout link with variant=light in public/light/index.html',
);
assert(
  lightHtml.includes('href="https://join.infinitum.systems/join?plan=annual_72&amp;variant=light"'),
  'Missing exact annual_72 checkout link with variant=light in public/light/index.html',
);
for (const m of lightHtml.matchAll(/href="(https:\/\/join\.infinitum\.systems\/join[^"]*)"/g)) {
  assert(
    /(?:\?|&(?:amp;)?)variant=light\b/.test(m[1]),
    `Join link missing variant=light attribution in public/light/index.html: ${m[1]}`,
  );
}
assert(/7-day free trial/i.test(lightHtml), '7-day free trial must be highlighted in public/light/index.html');
assert(!/you own the server/i.test(lightHtml), 'public/light/index.html must not imply physical server ownership');
assert(!/Apple App Store/i.test(lightHtml), 'Forbidden "Apple App Store" phrasing in public/light/index.html');
assert(
  !/<a\b[^>]*\bhref="(?:https?:\/\/(?:www\.)?infinitum\.systems(?:\/(?:[?#][^"]*|index\.html[^"]*)?|[?#][^"]*)?|\/(?:[?#][^"]*|index\.html[^"]*)?)"/i.test(
    lightHtml,
  ),
  'public/light/index.html should not leak variant-B visitors to / mid-session',
);
assert(
  lightFaqMatch &&
    /personal computer/i.test(lightFaqMatch[0]) &&
    /Groundwire/i.test(lightFaqMatch[0]) &&
    /\bUrbit\b/.test(lightFaqMatch[0]),
  'public/light/index.html FAQ must explain Groundwire, a fork of Urbit',
);
assert(lightHtml.includes('https://apps.apple.com/app/id6789777641'), 'Missing App Store link in public/light/index.html');
assert(lightHtml.includes('src="/assets/badge-app-store.svg"'), 'Missing App Store badge in public/light/index.html');
assert(lightHtml.includes('https://portal.infinitum.systems/portal'), 'Missing Portal link in public/light/index.html');
assert(
  lightHtml.includes('href="/privacy.html?variant=light"'),
  'public/light/index.html Privacy link must preserve variant=light attribution',
);
assert(
  lightHtml.includes('href="/terms.html?variant=light"'),
  'public/light/index.html Terms link must preserve variant=light attribution',
);
for (const m of lightHtml.matchAll(/href="(\/[^"#?]+\.html(?:\?[^"]*)?)"/g)) {
  const relPath = m[1].split('?')[0].replace(/^\//, '');
  const linkedHtml = existsSync(join(pub, relPath)) ? readFileSync(join(pub, relPath), 'utf8') : '';
  assert(
    m[1].includes('variant=light'),
    `Internal HTML link from /light must carry variant=light: ${m[1]}`,
  );
  assert(
    linkedHtml.includes('class="legal-body ') && linkedHtml.includes('src="/app.js"'),
    `Page linked from /light (public/${relPath}) must support returning to /light/ via app.js`,
  );
}
assert(lightHtml.includes('mailto:support@infinitum.systems'), 'Missing Support email link in public/light/index.html');

// 3c. Verify the default page and legal pages use the light2 theme
for (const name of ['index.html', 'privacy.html', 'terms.html']) {
  const page = readFileSync(join(pub, name), 'utf8');
  assert(page.includes('href="/light2.css"'), `public/${name} must load /light2.css`);
  assert(/<body class="(?:legal-body )?theme-light2">/.test(page), `public/${name} must set body.theme-light2`);
}

// 3d. Verify /light2 black-and-white re-themed variant invariants
assert(light2Html.includes('href="/styles.css"'), 'public/light2/index.html must load /styles.css');
assert(light2Html.includes('href="/light2.css"'), 'public/light2/index.html must load /light2.css');
assert(light2Html.includes('<body class="theme-light2">'), 'public/light2/index.html must set body.theme-light2');
assert(light2Html.includes('src="/app.js"'), 'public/light2/index.html must load /app.js');
assert(light2Html.includes('id="product-showcase"'), 'Missing #product-showcase in public/light2/index.html');
assert(light2Html.includes('id="hero-gl"') && light2Html.includes('id="core-gl"') && light2Html.includes('id="cipher-gl"'), 'public/light2/index.html must retain the full / WebGL structure');
assert(light2Html.includes('href="https://join.infinitum.systems/join?plan=monthly_10&amp;variant=light2"'), 'Missing monthly_10 checkout link with variant=light2 in public/light2/index.html');
assert(light2Html.includes('href="https://join.infinitum.systems/join?plan=quarterly_18_plus_setup&amp;variant=light2"'), 'Missing quarterly_18_plus_setup checkout link with variant=light2 in public/light2/index.html');
assert(light2Html.includes('href="https://join.infinitum.systems/join?plan=annual_72&amp;variant=light2"'), 'Missing annual_72 checkout link with variant=light2 in public/light2/index.html');
for (const m of light2Html.matchAll(/href="(https:\/\/join\.infinitum\.systems\/join[^"]*)"/g)) {
  assert(
    /(?:\?|&(?:amp;)?)variant=light2\b/.test(m[1]),
    `Join link missing variant=light2 attribution in public/light2/index.html: ${m[1]}`,
  );
}
assert(
  !/<a\b[^>]*\bhref="(?:https?:\/\/(?:www\.)?infinitum\.systems(?:\/(?:[?#][^"]*|index\.html[^"]*|light(?:\/(?:[?#][^"]*|index\.html[^"]*)?|[?#][^"]*)?)?|[?#][^"]*)?|\/(?:[?#][^"]*|index\.html[^"]*|light(?:\/(?:[?#][^"]*|index\.html[^"]*)?|[?#][^"]*)?)?)"/i.test(
    light2Html,
  ),
  'public/light2/index.html should not leak variant-light2 visitors to / or /light mid-session',
);
assert(light2Html.includes('href="/privacy.html?variant=light2"'), 'public/light2/index.html Privacy link must preserve variant=light2 attribution');
assert(light2Html.includes('href="/terms.html?variant=light2"'), 'public/light2/index.html Terms link must preserve variant=light2 attribution');
for (const m of light2Html.matchAll(/href="(\/[^"#?]+\.html(?:\?[^"]*)?)"/g)) {
  assert(
    m[1].includes('variant=light2'),
    `Internal HTML link from /light2 must carry variant=light2: ${m[1]}`,
  );
}
assert(light2Css.length > 500, 'public/light2.css appears unexpectedly small');

// 3e. Verify private chat #1 and AI #2 priority across all marketing variants
for (const [name, pageHtml] of [
  ['index.html', html],
  ['light/index.html', lightHtml],
  ['light2/index.html', light2Html],
]) {
  const lead = pageHtml.match(/<p class="hero-lead">([\s\S]*?)<\/p>/);
  assert(lead && /private chat/i.test(lead[1]) && /\bAI\b/.test(lead[1]), `Hero lead must highlight private chat and AI in public/${name}`);
  const tabOrder = [...pageHtml.matchAll(/data-showcase-tab="([^"]+)"/g)].map((m) => m[1]);
  assert(
    tabOrder[0] === 'talon' && tabOrder[1] === 'ai',
    `Showcase tabs must list Chat (#1) and AI (#2) first in public/${name}, got: ${tabOrder.join(', ')}`,
  );
}
assert(html.includes('href="/privacy.html"'), 'Missing Privacy link');
assert(html.includes('href="/terms.html"'), 'Missing Terms link');
assert(html.includes('mailto:support@infinitum.systems'), 'Missing Support email link');

// 4. Verify WebGL topology animation is below the fold (after #capabilities)
const capabilitiesIdx = html.indexOf('id="capabilities"');
const architectureIdx = html.indexOf('id="architecture"');
const coreGlIdx = html.indexOf('id="core-gl"');
const heroGlIdx = html.indexOf('id="hero-gl"');
const showcaseIdx = html.indexOf('id="product-showcase"');
assert(showcaseIdx > -1 && showcaseIdx < capabilitiesIdx, 'Product showcase must appear above #capabilities');
assert(architectureIdx > capabilitiesIdx, '#architecture section must appear below #capabilities');
assert(coreGlIdx > architectureIdx, '#core-gl topology animation must be placed below the fold in #architecture');
assert(heroGlIdx > architectureIdx, '#hero-gl WebGL backdrop must be placed below the fold in #architecture');

// 5. Verify internal #anchor links resolve to IDs in index.html and light/index.html
const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const m of html.matchAll(/href="#([^"]+)"/g)) {
  assert(ids.has(m[1]), `Broken anchor link: #${m[1]}`);
}
const lightIds = new Set([...lightHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const m of lightHtml.matchAll(/href="#([^"]+)"/g)) {
  assert(lightIds.has(m[1]), `Broken anchor link in public/light/index.html: #${m[1]}`);
}
const light2Ids = new Set([...light2Html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
for (const m of light2Html.matchAll(/href="#([^"]+)"/g)) {
  assert(light2Ids.has(m[1]), `Broken anchor link in public/light2/index.html: #${m[1]}`);
}
for (const [name, pageHtml] of [
  ['privacy.html', privacyHtml],
  ['terms.html', termsHtml],
]) {
  for (const m of pageHtml.matchAll(/href="\/#([^"]+)"/g)) {
    assert(ids.has(m[1]), `Broken cross-page anchor in public/${name}: /#${m[1]}`);
  }
}

// 6. Verify local asset references exist in public/
for (const [name, pageHtml] of [
  ['index.html', html],
  ['light/index.html', lightHtml],
  ['light2/index.html', light2Html],
  ['privacy.html', privacyHtml],
  ['terms.html', termsHtml],
]) {
  for (const m of pageHtml.matchAll(/(?:href|src)="\/([^"#?]+)"/g)) {
    const target = m[1].endsWith('/') ? join(pub, m[1], 'index.html') : join(pub, m[1]);
    assert(existsSync(target), `Referenced local asset missing from public/${name}: public/${m[1]}`);
  }
}

// 7. Basic CSS & JS sanity
assert(css.length > 500, 'public/styles.css appears unexpectedly small');
assert(css.includes('@keyframes bg-gradient-wave'), 'public/styles.css missing animated background gradient keyframes');
assert(css.includes('prefers-reduced-motion: reduce'), 'public/styles.css missing reduced-motion fallback');
assert(js.includes('hydrateStatusPill'), 'public/app.js missing status pill hydration');
assert(js.includes('initProductShowcase'), 'public/app.js missing product showcase controller');
assert(js.includes('initGooglePlayBadge'), 'public/app.js missing Google Play badge activation helper');

const playUrlMatch = js.match(/const GOOGLE_PLAY_URL = '([^']*)';/);
assert(playUrlMatch, 'public/app.js missing single-line GOOGLE_PLAY_URL constant');
if (playUrlMatch && playUrlMatch[1]) {
  let validPlayUrl = false;
  try {
    const u = new URL(playUrlMatch[1]);
    validPlayUrl = u.protocol === 'https:' && u.hostname === 'play.google.com';
  } catch {
    validPlayUrl = false;
  }
  assert(
    validPlayUrl,
    `Invalid GOOGLE_PLAY_URL in public/app.js: "${playUrlMatch[1]}" (must be an https://play.google.com/... URL)`,
  );
}

if (failures.length > 0) {
  console.error('Site validation failed:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}

console.log('Site validation passed (HTML, CSS, JS syntax, CSP hygiene, hero layout, links, and assets OK).');
