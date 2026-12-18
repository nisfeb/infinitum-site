import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const indexHtml = readFileSync(join(pub, 'index.html'), 'utf8');
const stylesCss = readFileSync(join(pub, 'styles.css'), 'utf8');
const appJs = readFileSync(join(pub, 'app.js'), 'utf8');

function stripTags(str) {
  return str.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('above-the-fold hero showcases Chat, Calendar, Lattice (Notes + ODF), Private AI, and Bitcoin (with USDC upcoming)', () => {
  const capStart = indexHtml.indexOf('<section id="capabilities">');
  assert.ok(capStart > 0, 'Expected #capabilities section');
  const heroRegion = indexHtml.slice(0, capStart);

  assert.ok(heroRegion.includes('id="product-showcase"'), 'Hero should include #product-showcase');
  assert.ok(heroRegion.includes('class="phone-frame"'), 'Hero should include overlapping mobile phone frame');

  // Mail showcase tab/panel/preview card must be replaced by AI
  assert.ok(!heroRegion.includes('data-showcase-tab="mail"'), 'Mail tab must be replaced by AI');
  assert.ok(!heroRegion.includes('data-showcase-panel="mail"'), 'Mail panel must be replaced by AI');
  assert.ok(!heroRegion.includes('data-showcase-target="mail"'), 'Mail preview card must be replaced by AI');

  // Interactive tabs and panels for Chat, Calendar, Lattice, Private AI, and Bitcoin
  for (const view of ['talon', 'calendar', 'lattice', 'ai', 'bitcoin']) {
    assert.ok(heroRegion.includes(`data-showcase-tab="${view}"`), `Missing showcase tab for ${view}`);
    assert.ok(heroRegion.includes(`data-showcase-panel="${view}"`), `Missing showcase panel for ${view}`);
  }

  // Always-visible preview strip covers Calendar, Lattice, Private AI, and Bitcoin
  for (const preview of ['calendar', 'lattice', 'ai', 'bitcoin']) {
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

  // Lattice Notes <-> ODF rich-text mode controls
  assert.ok(heroRegion.includes('data-lattice-mode="notes"'), 'Lattice should include Notes mode');
  assert.ok(heroRegion.includes('data-lattice-mode="odf"'), 'Lattice should include ODF rich-text mode');
  assert.ok(heroRegion.includes('OpenDocument'), 'Lattice ODF view should highlight OpenDocument format');

  // Bitcoin showcase & preview card note USDC as upcoming
  assert.match(heroRegion, /USDC[\s\S]*?(?:Upcoming|Soon)/i, 'Bitcoin showcase should note USDC as upcoming');

  // Topology / decentralization WebGL canvases must NOT be in the above-the-fold hero
  assert.ok(!heroRegion.includes('id="core-gl"'), '#core-gl topology canvas must not be in above-the-fold hero');
  assert.ok(!heroRegion.includes('id="hero-gl"'), '#hero-gl WebGL grid must not be in above-the-fold hero');
  assert.ok(!heroRegion.includes('class="topo-stage"'), '.topo-stage must be moved below the fold');
});

test('product mockups use realistic American personas, fun avatars, and natural emoji reactions', () => {
  const showcaseStart = indexHtml.indexOf('<div class="showcase" id="product-showcase">');
  const capStart = indexHtml.indexOf('<section id="capabilities">');
  assert.ok(showcaseStart > 0 && capStart > showcaseStart, 'Expected #product-showcase before #capabilities');
  const showcaseHtml = indexHtml.slice(showcaseStart, capStart);

  // Generic AI placeholder names must be gone
  for (const placeholder of ['Priya', 'Maya', 'Elena', 'Marcus', 'Asia/Tokyo']) {
    assert.ok(!showcaseHtml.includes(placeholder), `Showcase must not contain placeholder "${placeholder}"`);
  }

  // Normal American personas present
  for (const name of ['Mike', 'Sarah', 'Dan', 'Katie']) {
    assert.ok(showcaseHtml.includes(name), `Showcase should include realistic persona "${name}"`);
  }

  // Custom avatar assets referenced and valid CSP-clean SVGs
  const expectedAvatars = [
    'assets/avatar-mike.svg',
    'assets/avatar-sarah.svg',
    'assets/avatar-dan.svg',
    'assets/avatar-katie.svg',
    'assets/avatar-tyler.svg',
    'assets/avatar-jake.svg',
  ];
  for (const rel of expectedAvatars) {
    assert.ok(showcaseHtml.includes(`src="/${rel}"`), `Expected avatar reference /${rel} in showcase`);
    const abs = join(pub, rel);
    assert.ok(existsSync(abs), `Missing avatar asset public/${rel}`);
    const svg = readFileSync(abs, 'utf8');
    assert.ok(svg.includes('<svg') && /\bviewBox="[^"]+"/.test(svg), `Invalid SVG avatar public/${rel}`);
    assert.ok(!/<script/i.test(svg) && !/\son[a-z]+\s*=/i.test(svg) && !/\sstyle\s*=/i.test(svg), `CSP violation in public/${rel}`);
  }

  // Interactive emoji reaction pills present
  const reactionBtns = [...showcaseHtml.matchAll(/<button\b[^>]*data-react-pill[^>]*>[\s\S]*?<\/button>/g)];
  assert.ok(reactionBtns.length >= 5, `Expected at least 5 interactive emoji reactions, found ${reactionBtns.length}`);
});

test('CSS defines bouncy mockup animations and reduced-motion safeguards', () => {
  for (const keyframe of [
    '@keyframes panelFadeIn',
    '@keyframes eqBounce',
    '@keyframes typingBounce',
    '@keyframes reactBounce',
    '@keyframes latticePop',
    '@keyframes miniCalPop',
    '@keyframes miniLatMd',
    '@keyframes miniLatOdf',
    '@keyframes btcBounce',
  ]) {
    assert.ok(stylesCss.includes(keyframe), `Missing CSS animation ${keyframe}`);
  }
  assert.ok(stylesCss.includes('@media (prefers-reduced-motion: reduce)'), 'Missing reduced-motion media query');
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

  assert.ok(!/\burbit\b/i.test(indexHtml), 'Must not contain forbidden term "urbit"');
  assert.ok(!indexHtml.includes('&mdash;') && !indexHtml.includes('—'), 'Must not contain em-dashes');
});

function createMockElement(tag, attrs = {}, childrenBySelector = {}) {
  const listeners = new Map();
  const attrMap = new Map(Object.entries(attrs));
  const classSet = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
  let focused = false;
  return {
    tagName: tag.toUpperCase(),
    textContent: attrs.textContent || '',
    href: attrs.href || '',
    offsetWidth: 40,
    get focused() {
      return focused;
    },
    classList: {
      add: (c) => classSet.add(c),
      remove: (c) => classSet.delete(c),
      contains: (c) => classSet.has(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (classSet.has(c)) {
            classSet.delete(c);
            return false;
          }
          classSet.add(c);
          return true;
        }
        if (force) {
          classSet.add(c);
          return true;
        }
        classSet.delete(c);
        return false;
      },
    },
    getAttribute: (k) => (attrMap.has(k) ? attrMap.get(k) : null),
    setAttribute: (k, v) => attrMap.set(k, String(v)),
    removeAttribute: (k) => attrMap.delete(k),
    hasAttribute: (k) => attrMap.has(k),
    querySelector: (sel) => (childrenBySelector[sel] ? childrenBySelector[sel][0] || null : null),
    querySelectorAll: (sel) => childrenBySelector[sel] || [],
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

test('showcase tabs, preview cards, reactions, Lattice Notes/ODF toggle, and AI prompt chips work interactively', () => {
  const views = ['talon', 'calendar', 'lattice', 'ai', 'bitcoin'];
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
  const previewCards = ['calendar', 'lattice', 'ai', 'bitcoin'].map((v) =>
    createMockElement('button', {
      class: 'preview-card',
      'data-showcase-target': v,
    }),
  );

  // Interactive sub-controls
  const reactCount = createMockElement('span', { class: 'react-ct', textContent: '4' });
  const reactPill = createMockElement(
    'button',
    { class: 'react-pill active', 'aria-pressed': 'true', 'data-react-pill': '' },
    { '.react-ct': [reactCount] },
  );
  const latticeStage = createMockElement('div', { 'data-lattice-stage': '', 'data-mode': 'notes' });
  const latticeStatus = createMockElement('span', { textContent: 'Offline Synced' });
  const latticeBtns = ['notes', 'odf'].map((m, idx) =>
    createMockElement('button', {
      class: idx === 0 ? 'lattice-mode-btn active' : 'lattice-mode-btn',
      'aria-pressed': idx === 0 ? 'true' : 'false',
      'data-lattice-mode': m,
    }),
  );
  const latticeViews = ['notes', 'odf'].map((m, idx) =>
    createMockElement('div', {
      class: idx === 0 ? 'lattice-view is-active' : 'lattice-view',
      'data-lattice-view': m,
    }),
  );
  const aiQuestion = createMockElement('div');
  const aiAnswer = createMockElement('p');
  const aiChip1 = createMockElement('span', { class: 'ai-action-chip' });
  const aiChip2 = createMockElement('span', { class: 'ai-action-chip' });
  const aiActions = createMockElement('div', {}, { '.ai-action-chip': [aiChip1, aiChip2] });
  const aiPrompts = ['0', '1', '2'].map((i, idx) =>
    createMockElement('button', {
      class: idx === 0 ? 'ai-prompt-chip active' : 'ai-prompt-chip',
      'aria-pressed': idx === 0 ? 'true' : 'false',
      'data-ai-prompt': i,
    }),
  );

  const showcaseRoot = {
    querySelector: (sel) => {
      if (sel === '[data-lattice-stage]') return latticeStage;
      if (sel === '[data-lattice-status]') return latticeStatus;
      if (sel === '[data-ai-question]') return aiQuestion;
      if (sel === '[data-ai-answer]') return aiAnswer;
      if (sel === '[data-ai-actions]') return aiActions;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === '[data-showcase-tab]') return tabs;
      if (sel === '[data-showcase-panel]') return panels;
      if (sel === '[data-showcase-target]') return previewCards;
      if (sel === '[data-react-pill]') return [reactPill];
      if (sel === '[data-lattice-mode]') return latticeBtns;
      if (sel === '[data-lattice-view]') return latticeViews;
      if (sel === '[data-ai-prompt]') return aiPrompts;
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
    Number,
    Array,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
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
      hidden: false,
      addEventListener: () => {},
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

  // Clicking preview card for "ai" (index 2) activates AI tab (index 3), panel, and preview highlight
  previewCards[2].click();
  assert.equal(tabs[3].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[0].getAttribute('aria-selected'), 'false');
  assert.equal(panels[3].hasAttribute('hidden'), false);
  assert.equal(panels[0].hasAttribute('hidden'), true);
  assert.equal(previewCards[2].classList.contains('active'), true);

  // Clicking AI prompt chip #1 updates Ask Jake's question, answer, and action chips
  aiPrompts[1].click();
  assert.equal(aiPrompts[1].getAttribute('aria-pressed'), 'true');
  assert.match(aiQuestion.textContent, /Oak Street/);
  assert.match(aiAnswer.textContent, /Block Party\.odt/);
  assert.match(aiChip1.textContent, /Block Party\.odt/);

  // Keyboard ArrowRight from AI (index 3) moves to Bitcoin (index 4) and focuses it
  let prevented = false;
  tabs[3].dispatchEvent({
    type: 'keydown',
    key: 'ArrowRight',
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(tabs[4].getAttribute('aria-selected'), 'true');
  assert.equal(tabs[4].focused, true);
  assert.equal(panels[4].hasAttribute('hidden'), false);
  assert.equal(previewCards[3].classList.contains('active'), true);

  // Clicking Lattice ODF mode button switches from Notes to ODF rich-text document
  latticeBtns[1].click();
  assert.equal(latticeStage.getAttribute('data-mode'), 'odf');
  assert.equal(latticeBtns[1].getAttribute('aria-pressed'), 'true');
  assert.equal(latticeViews[1].classList.contains('is-active'), true);
  assert.equal(latticeViews[0].classList.contains('is-active'), false);
  assert.equal(latticeStatus.textContent, 'OpenDocument Format');

  // Clicking emoji reaction pill toggles count and pressed state
  reactPill.click();
  assert.equal(reactPill.getAttribute('aria-pressed'), 'false');
  assert.equal(reactCount.textContent, '3');
  reactPill.click();
  assert.equal(reactPill.getAttribute('aria-pressed'), 'true');
  assert.equal(reactCount.textContent, '4');

  // Keyboard Home returns to Chat & Calls and clears preview card highlight
  tabs[4].dispatchEvent({ type: 'keydown', key: 'Home', preventDefault: () => {} });
  assert.equal(tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(panels[0].hasAttribute('hidden'), false);
  assert.equal(previewCards.some((c) => c.classList.contains('active')), false);
});

test('looping mockup animations advance cleanly and pause when hidden (non-reduced motion)', () => {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const intervals = new Map();

  function fakeSetTimeout(fn, ms) {
    const id = nextId++;
    timers.set(id, { fn, at: now + ms });
    return id;
  }
  function fakeClearTimeout(id) {
    timers.delete(id);
  }
  function fakeSetInterval(fn, ms) {
    const id = nextId++;
    intervals.set(id, { fn, ms, at: now + ms });
    return id;
  }
  function fakeClearInterval(id) {
    intervals.delete(id);
  }
  function advance(ms) {
    const target = now + ms;
    while (true) {
      let earliest = null;
      let kind = null;
      let key = null;
      for (const [id, t] of timers) {
        if (t.at <= target && (!earliest || t.at < earliest.at)) {
          earliest = t;
          kind = 'timeout';
          key = id;
        }
      }
      for (const [id, iv] of intervals) {
        if (iv.at <= target && (!earliest || iv.at < earliest.at)) {
          earliest = iv;
          kind = 'interval';
          key = id;
        }
      }
      if (!earliest) break;
      now = earliest.at;
      if (kind === 'timeout') {
        timers.delete(key);
        earliest.fn();
      } else {
        earliest.at += earliest.ms;
        earliest.fn();
      }
    }
    now = target;
  }

  const views = ['talon', 'calendar', 'lattice', 'ai', 'bitcoin'];
  const tabs = views.map((v, idx) =>
    createMockElement('button', {
      class: idx === 0 ? 'showcase-tab active' : 'showcase-tab',
      'data-showcase-tab': v,
      'aria-selected': idx === 0 ? 'true' : 'false',
      tabindex: idx === 0 ? '0' : '-1',
    }),
  );
  const panels = views.map((v, idx) =>
    createMockElement('div', {
      class: idx === 0 ? 'showcase-panel active' : 'showcase-panel',
      'data-showcase-panel': v,
      ...(idx !== 0 ? { hidden: '' } : {}),
    }),
  );
  const previewCards = ['calendar', 'lattice', 'ai', 'bitcoin'].map((v) =>
    createMockElement('button', { class: 'preview-card', 'data-showcase-target': v }),
  );

  const callTimerEl = createMockElement('span', { textContent: '12:08' });
  const speakers = [
    createMockElement('div', { class: 'mock-vtile speaking', 'data-speaker': '0' }),
    createMockElement('div', { class: 'mock-vtile', 'data-speaker': '1' }),
  ];
  const chatTyping = createMockElement('div');
  const chatIncoming = createMockElement('div', { class: 'is-visible' });
  const chatReactPop = createMockElement('button', { class: 'is-popped' });
  const phoneLive = createMockElement('div', { class: 'is-visible' });

  const calReplay = createMockElement('button');
  const calPopover = createMockElement('div');
  const calNewEvent = createMockElement('div', { class: 'is-created' });
  const calToast = createMockElement('div', { class: 'is-visible' });

  const latticeStage = createMockElement('div', { 'data-mode': 'notes' });
  const latticeStatus = createMockElement('span', { textContent: 'Offline Synced' });
  const latticeBtns = ['notes', 'odf'].map((m, idx) =>
    createMockElement('button', {
      class: idx === 0 ? 'active' : '',
      'aria-pressed': idx === 0 ? 'true' : 'false',
      'data-lattice-mode': m,
    }),
  );
  const latticeViews = ['notes', 'odf'].map((m, idx) =>
    createMockElement('div', { class: idx === 0 ? 'is-active' : '', 'data-lattice-view': m }),
  );

  const aiQuestion = createMockElement('div');
  const aiAnswer = createMockElement('p');
  const aiChip1 = createMockElement('span', { class: 'ai-action-chip' });
  const aiChip2 = createMockElement('span', { class: 'ai-action-chip' });
  const aiActions = createMockElement('div', {}, { '.ai-action-chip': [aiChip1, aiChip2] });
  const aiPrompts = ['0', '1', '2'].map((i, idx) =>
    createMockElement('button', {
      class: idx === 0 ? 'active' : '',
      'aria-pressed': idx === 0 ? 'true' : 'false',
      'data-ai-prompt': i,
    }),
  );

  const btcLive = createMockElement('div', { class: 'is-visible' });

  const docListeners = new Map();
  const docObj = {
    hidden: false,
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    getElementById: (id) => {
      if (id === 'product-showcase') return showcaseRoot;
      if (id === 'mock-call-timer') return callTimerEl;
      return null;
    },
    querySelectorAll: () => [],
  };

  const showcaseRoot = {
    querySelector: (sel) => {
      const map = {
        '[data-chat-typing]': chatTyping,
        '[data-chat-incoming]': chatIncoming,
        '[data-chat-react-pop]': chatReactPop,
        '[data-phone-live]': phoneLive,
        '[data-cal-replay]': calReplay,
        '[data-cal-popover]': calPopover,
        '[data-cal-new-event]': calNewEvent,
        '[data-cal-toast]': calToast,
        '[data-lattice-stage]': latticeStage,
        '[data-lattice-status]': latticeStatus,
        '[data-ai-question]': aiQuestion,
        '[data-ai-answer]': aiAnswer,
        '[data-ai-actions]': aiActions,
        '[data-btc-live]': btcLive,
      };
      return map[sel] || null;
    },
    querySelectorAll: (sel) => {
      const map = {
        '[data-showcase-tab]': tabs,
        '[data-showcase-panel]': panels,
        '[data-showcase-target]': previewCards,
        '[data-speaker]': speakers,
        '[data-lattice-mode]': latticeBtns,
        '[data-lattice-view]': latticeViews,
        '[data-ai-prompt]': aiPrompts,
      };
      return map[sel] || [];
    },
  };

  const sandbox = {
    URL,
    URLSearchParams,
    Float32Array,
    Math,
    Date,
    String,
    Number,
    Array,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    setInterval: fakeSetInterval,
    clearInterval: fakeClearInterval,
    performance: { now: () => now },
    requestAnimationFrame: () => 0,
    fetch: () => Promise.resolve({ ok: false }),
    window: {
      location: { search: '' },
      matchMedia: () => ({ matches: false }),
      addEventListener: () => {},
      innerWidth: 1440,
      innerHeight: 900,
      devicePixelRatio: 1,
    },
    document: docObj,
  };

  vm.runInNewContext(appJs, sandbox, { filename: 'public/app.js' });

  // 1. Chat & Calls loop: typing shows at 900ms, call timer ticks, message arrives at 2400ms, reaction pops at 3150ms
  advance(1000);
  assert.equal(callTimerEl.textContent, '12:09');
  assert.equal(chatTyping.classList.contains('is-visible'), true);
  assert.equal(chatIncoming.classList.contains('is-visible'), false);
  advance(1500);
  assert.equal(chatTyping.classList.contains('is-visible'), false);
  assert.equal(chatIncoming.classList.contains('is-visible'), true);
  advance(700);
  assert.equal(chatReactPop.classList.contains('is-popped'), true);
  assert.equal(phoneLive.classList.contains('is-visible'), true);
  assert.equal(speakers[1].classList.contains('speaking'), true);

  // 2. Calendar loop: popover opens immediately, then closes as new event + toast pop in
  tabs[1].click();
  assert.equal(calPopover.classList.contains('is-open'), true);
  assert.equal(calNewEvent.classList.contains('is-created'), false);
  advance(1800);
  assert.equal(calPopover.classList.contains('is-open'), false);
  assert.equal(calNewEvent.classList.contains('is-created'), true);
  advance(400);
  assert.equal(calToast.classList.contains('is-visible'), true);

  // 3. Lattice auto-switches from Markdown notes to ODF rich-text document
  tabs[2].click();
  assert.equal(latticeStage.getAttribute('data-mode'), 'notes');
  advance(3300);
  assert.equal(latticeStage.getAttribute('data-mode'), 'odf');
  assert.equal(latticeViews[1].classList.contains('is-active'), true);

  // 4. AI streams words incrementally and reveals action chips when complete
  tabs[3].click();
  assert.equal(aiAnswer.classList.contains('is-streaming'), true);
  assert.equal(aiActions.classList.contains('is-visible'), false);
  advance(2500);
  assert.equal(aiAnswer.classList.contains('is-streaming'), false);
  assert.equal(aiActions.classList.contains('is-visible'), true);
  assert.match(aiAnswer.textContent, /Lake House roundup/);

  // 5. Bitcoin incoming payment row animates in
  tabs[4].click();
  assert.equal(btcLive.classList.contains('is-visible'), false);
  advance(400);
  assert.equal(btcLive.classList.contains('is-visible'), true);

  // 6. Hiding document clears all active panel timers/intervals
  docObj.hidden = true;
  for (const fn of docListeners.get('visibilitychange') || []) fn();
  assert.equal(timers.size, 0);
  assert.equal(intervals.size, 0);
});
