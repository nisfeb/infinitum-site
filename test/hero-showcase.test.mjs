import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const indexHtml = readFileSync(join(pub, 'index.html'), 'utf8');
const appJs = readFileSync(join(pub, 'app.js'), 'utf8');

function stripTags(str) {
  return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('above-the-fold hero showcases real screenshots for Talon, Calendar, Lattice, and Mail', () => {
  const capStart = indexHtml.indexOf('<section id="capabilities">');
  assert.ok(capStart > 0, 'Expected #capabilities section');
  const heroRegion = indexHtml.slice(0, capStart);

  assert.ok(heroRegion.includes('id="product-showcase"'), 'Hero should include #product-showcase');
  assert.ok(heroRegion.includes('src="/assets/talon-desktop.png"'), 'Hero should show real Talon desktop screenshot');
  assert.ok(heroRegion.includes('src="/assets/talon-mobile.png"'), 'Hero should show real Talon mobile screenshot');
  assert.ok(heroRegion.includes('src="/assets/calendar-desktop.png"'), 'Hero should show real Calendar screenshot');
  assert.ok(heroRegion.includes('src="/assets/lattice-desktop.png"'), 'Hero should show real Lattice screenshot');
  assert.ok(heroRegion.includes('src="/assets/mail-desktop.png"'), 'Hero should show real Mail screenshot');
  assert.ok(heroRegion.includes('class="phone-frame"'), 'Hero should include overlapping mobile phone frame');

  // Interactive tabs and always-visible preview strip for Calendar, Lattice, and Mail
  for (const view of ['talon', 'calendar', 'lattice', 'mail']) {
    assert.ok(heroRegion.includes(`data-showcase-tab="${view}"`), `Missing showcase tab for ${view}`);
    assert.ok(heroRegion.includes(`data-showcase-panel="${view}"`), `Missing showcase panel for ${view}`);
  }
  for (const preview of ['calendar', 'lattice', 'mail']) {
    const btnMatch = heroRegion.match(
      new RegExp(`<button\\b[^>]*data-showcase-target="${preview}"[^>]*>([\\s\\S]*?)<\\/button>`),
    );
    assert.ok(btnMatch, `Missing always-visible preview card button for ${preview}`);
    assert.ok(
      /\baria-label="[^"]+"/.test(btnMatch[0]),
      `Preview card button for ${preview} should include an accessible aria-label`,
    );
    assert.ok(
      !/<div\b/i.test(btnMatch[1]),
      `Preview card button for ${preview} must only contain phrasing content (no <div> children)`,
    );
  }

  // Topology / decentralization WebGL canvases must NOT be in the above-the-fold hero
  assert.ok(!heroRegion.includes('id="core-gl"'), '#core-gl topology canvas must not be in above-the-fold hero');
  assert.ok(!heroRegion.includes('id="hero-gl"'), '#hero-gl WebGL grid must not be in above-the-fold hero');
  assert.ok(!heroRegion.includes('class="topo-stage"'), '.topo-stage must be moved below the fold');
});

test('WebGL topology/decentralization animation lives below the fold in #architecture', () => {
  const archStart = indexHtml.indexOf('<section id="architecture"');
  const sovStart = indexHtml.indexOf('<section id="sovereignty"');
  assert.ok(archStart > 0 && sovStart > archStart, 'Expected #architecture section before #sovereignty');

  const archRegion = indexHtml.slice(archStart, sovStart);
  assert.ok(archRegion.includes('id="hero-gl"'), 'Expected #hero-gl canvas inside #architecture');
  assert.ok(archRegion.includes('class="topo-stage"'), 'Expected .topo-stage inside #architecture');
  assert.ok(archRegion.includes('id="core-gl"'), 'Expected #core-gl canvas inside #architecture');
  assert.ok(archRegion.includes('id="topo-replay"'), 'Expected #topo-replay control inside #architecture');
});

test('intro copy is tight, jargon-free, and concise', () => {
  const leadMatch = indexHtml.match(/<p class="hero-lead">([\s\S]*?)<\/p>/);
  assert.ok(leadMatch, 'Expected .hero-lead paragraph');
  const leadWords = stripTags(leadMatch[1]).split(' ').filter(Boolean);
  assert.ok(
    leadWords.length <= 20,
    `Hero lead copy should stay concise (<= 20 words), got ${leadWords.length}: "${leadWords.join(' ')}"`,
  );

  const capMatch = indexHtml.match(/<section id="capabilities">[\s\S]*?<div class="sec-head">[\s\S]*?<p>([\s\S]*?)<\/p>/);
  assert.ok(capMatch, 'Expected capabilities intro paragraph');
  const capWords = stripTags(capMatch[1]).split(' ').filter(Boolean);
  assert.ok(capWords.length <= 22, `Capabilities intro should stay concise (<= 22 words), got ${capWords.length}`);

  const htmlOutsideFaq = indexHtml.replace(/<section id="faq"[^>]*>[\s\S]*?<\/section>/, '');
  assert.ok(!/\burbit\b/i.test(htmlOutsideFaq), 'Must not contain "urbit" jargon outside #faq');
  assert.ok(!indexHtml.includes('&mdash;') && !indexHtml.includes('—'), 'Must not contain em-dashes');
});

test('all referenced local PNG screenshot assets exist and are valid PNG files', () => {
  const refs = [...indexHtml.matchAll(/(?:href|src)="\/([^"#?]+)"/g)].map((m) => m[1]);
  const pngRefs = [...new Set(refs.filter((r) => r.endsWith('.png')))];
  assert.ok(pngRefs.length >= 5, `Expected at least 5 real PNG screenshot assets, found ${pngRefs.length}`);

  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const rel of pngRefs) {
    const abs = join(pub, rel);
    assert.ok(existsSync(abs), `Missing referenced asset: public/${rel}`);
    const content = readFileSync(abs);
    assert.ok(
      content.length > 1024 && content.subarray(0, 8).equals(pngMagic),
      `Invalid PNG screenshot asset: public/${rel}`,
    );
  }
});

function createMockElement(tag, attrs = {}) {
  const listeners = new Map();
  const attrMap = new Map(Object.entries(attrs));
  const classSet = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
  let focused = false;
  return {
    tagName: tag.toUpperCase(),
    textContent: '',
    href: attrs.href || '',
    get focused() {
      return focused;
    },
    classList: {
      add: (c) => classSet.add(c),
      remove: (c) => classSet.delete(c),
      contains: (c) => classSet.has(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classSet.has(c)) classSet.delete(c);
          else classSet.add(c);
        } else if (force) {
          classSet.add(c);
        } else {
          classSet.delete(c);
        }
      },
    },
    getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
    setAttribute: (k, v) => attrMap.set(k, String(v)),
    removeAttribute: (k) => attrMap.delete(k),
    hasAttribute: (k) => attrMap.has(k),
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent: (event) => {
      for (const fn of listeners.get(event.type) || []) fn(event);
    },
    click: function () {
      this.dispatchEvent({ type: 'click', preventDefault() {} });
    },
    focus: () => {
      focused = true;
    },
  };
}

test('product showcase tabs, keyboard navigation, and preview cards switch panels accurately', () => {
  const views = ['talon', 'calendar', 'lattice', 'mail'];
  const tabs = views.map((v, idx) =>
    createMockElement('button', {
      class: idx === 0 ? 'showcase-tab active' : 'showcase-tab',
      'data-showcase-tab': v,
      'aria-selected': idx === 0 ? 'true' : 'false',
      tabindex: idx === 0 ? '0' : '-1',
    }),
  );
  const panels = views.map((v, idx) => {
    const attrs = {
      class: idx === 0 ? 'showcase-panel active' : 'showcase-panel',
      'data-showcase-panel': v,
    };
    if (idx !== 0) attrs.hidden = '';
    return createMockElement('div', attrs);
  });
  const previewCards = ['calendar', 'lattice', 'mail'].map((v) =>
    createMockElement('button', {
      class: 'preview-card',
      'data-showcase-target': v,
    }),
  );

  const showcaseRoot = {
    querySelectorAll: (sel) => {
      if (sel === '[data-showcase-tab]') return tabs;
      if (sel === '[data-showcase-panel]') return panels;
      if (sel === '[data-showcase-target]') return previewCards;
      return [];
    },
  };
  const copyYear = createMockElement('span');
  const joinLink = createMockElement('a', { href: 'https://join.infinitum.systems/join?plan=annual_72' });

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
      location: { search: '?ref=launch&utm_source=hero' },
      matchMedia: () => ({ matches: true }),
      addEventListener: () => {},
      innerWidth: 1440,
      innerHeight: 900,
      devicePixelRatio: 1,
    },
    document: {
      getElementById: (id) => {
        if (id === 'product-showcase') return showcaseRoot;
        if (id === 'copy-year') return copyYear;
        return null;
      },
      querySelectorAll: (sel) => {
        if (sel === 'a[href^="https://join.infinitum.systems/"]') return [joinLink];
        return [];
      },
    },
  };

  vm.runInNewContext(appJs, sandbox, { filename: 'public/app.js' });

  // Attribution forwarding preserved
  assert.equal(
    joinLink.href,
    'https://join.infinitum.systems/join?plan=annual_72&ref=launch&utm_source=hero',
  );

  // Clicking preview card for "calendar" activates calendar tab, panel, and preview highlight
  previewCards[1].click();
  assert.equal(tabs[2].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[0].getAttribute('aria-selected'), 'false');
  assert.equal(panels[2].hasAttribute('hidden'), false);
  assert.equal(panels[0].hasAttribute('hidden'), true);
  assert.equal(previewCards[1].classList.contains('active'), true);
  assert.equal(previewCards[0].classList.contains('active'), false);

  // Keyboard ArrowRight from calendar moves to photos and focuses it
  let prevented = false;
  tabs[2].dispatchEvent({
    type: 'keydown',
    key: 'ArrowRight',
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(tabs[3].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[3].focused, true);
  assert.equal(panels[3].hasAttribute('hidden'), false);
  assert.equal(panels[2].hasAttribute('hidden'), true);

  // Keyboard Home returns to chat & clears preview card highlight
  tabs[3].dispatchEvent({ type: 'keydown', key: 'Home', preventDefault: () => {} });
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(panels[0].hasAttribute('hidden'), false);
  assert.equal(previewCards.some((c) => c.classList.contains('active')), false);
});
