import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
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

function getButtonAccessibleName(buttonHtml) {
  const openTag = buttonHtml.match(/^<button\b[^>]*>/i)?.[0] || '';
  const ariaLabel = openTag.match(/\baria-label="([^"]+)"/i)?.[1];
  if (ariaLabel) return ariaLabel.trim();

  const inner = buttonHtml.replace(/^<button\b[^>]*>/i, '').replace(/<\/button>$/i, '');
  const withImgLabels = inner
    .replace(/<([a-z0-9-]+)\b[^>]*\baria-hidden="true"[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<([a-z0-9-]+)\b[^>]*\brole="img"[^>]*\baria-label="([^"]+)"[^>]*>[\s\S]*?<\/\1>/gi, ' $2 ');
  return stripTags(withImgLabels);
}

test('above-the-fold hero showcases Chat, Calendar, Lattice (Notes + ODF), Private AI, and Bitcoin (with USDC upcoming)', () => {
  const capStart = indexHtml.indexOf('<section id="capabilities">');
  assert.ok(capStart > 0, 'Expected #capabilities section');
  const heroRegion = indexHtml.slice(0, capStart);

  assert.ok(heroRegion.includes('id="product-showcase"'), 'Hero should include #product-showcase');
  assert.ok(heroRegion.includes('class="phone-frame"'), 'Hero should include overlapping mobile phone frame');
  assert.ok(heroRegion.includes('data-showcase-pause'), 'Hero showcase should include a Pause animations control');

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
  let bitcoinPreviewHtml = '';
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
    if (preview === 'bitcoin') bitcoinPreviewHtml = btnMatch[0];
  }

  // Bitcoin preview card specifically notes USDC as upcoming/soon
  assert.match(bitcoinPreviewHtml, /USDC[\s\S]*?(?:Upcoming|Soon)/i, 'Bitcoin preview card must note USDC as upcoming');

  // Lattice Notes <-> ODF rich-text mode controls
  assert.ok(heroRegion.includes('data-lattice-mode="notes"'), 'Lattice should include Notes mode');
  assert.ok(heroRegion.includes('data-lattice-mode="odf"'), 'Lattice should include ODF rich-text mode');
  assert.ok(heroRegion.includes('OpenDocument'), 'Lattice ODF view should highlight OpenDocument format');

  // Popping reaction inside animated incoming message is decorative (non-focusable <span>, not <button>)
  assert.match(heroRegion, /<span\b[^>]*data-chat-react-pop[^>]*>/, 'Popping chat reaction must be a non-focusable <span>');
  assert.doesNotMatch(heroRegion, /<button\b[^>]*data-chat-react-pop[^>]*>/, 'Popping chat reaction must not be a focusable <button>');

  // Topology / decentralization WebGL canvases must NOT be in the above-the-fold hero
  assert.ok(!heroRegion.includes('id="core-gl"'), '#core-gl topology canvas must not be in above-the-fold hero');
  assert.ok(!heroRegion.includes('id="hero-gl"'), '#hero-gl WebGL grid must not be in above-the-fold hero');
  assert.ok(!heroRegion.includes('class="topo-stage"'), '.topo-stage must be moved below the fold');
});

test('all public HTML pages are free of placeholder names and showcase uses American personas, fun avatars, and emoji reactions', () => {
  const htmlFiles = readdirSync(pub).filter((f) => f.endsWith('.html'));
  for (const file of htmlFiles) {
    const content = readFileSync(join(pub, file), 'utf8');
    for (const placeholder of ['Priya', 'Maya', 'Elena', 'Marcus', 'Asia/Tokyo']) {
      assert.ok(!content.includes(placeholder), `public/${file} must not contain placeholder "${placeholder}"`);
    }
  }

  const showcaseStart = indexHtml.indexOf('<div class="showcase" id="product-showcase">');
  const capStart = indexHtml.indexOf('<section id="capabilities">');
  assert.ok(showcaseStart > 0 && capStart > showcaseStart, 'Expected #product-showcase before #capabilities');
  const showcaseHtml = indexHtml.slice(showcaseStart, capStart);

  for (const name of ['Mike', 'Sarah', 'Dan', 'Katie']) {
    assert.ok(showcaseHtml.includes(name), `Showcase should include realistic persona "${name}"`);
  }

  const expectedAvatars = [
    'assets/avatar-mike.svg',
    'assets/avatar-sarah.svg',
    'assets/avatar-dan.svg',
    'assets/avatar-katie.svg',
    'assets/avatar-tyler.svg',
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

test('all buttons across index.html contain no <div> children and have descriptive non-numeric accessible names', () => {
  const buttons = [...indexHtml.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gi)].map((m) => m[0]);
  assert.ok(buttons.length >= 15, `Expected interactive buttons in index.html, found ${buttons.length}`);

  for (const btnHtml of buttons) {
    assert.ok(!/<div\b/i.test(btnHtml), `Button must not contain <div> children: ${btnHtml.slice(0, 100)}`);
    const name = getButtonAccessibleName(btnHtml);
    assert.ok(name.length > 0, `Button missing accessible name: ${btnHtml.slice(0, 100)}`);
    assert.ok(!/^\d+$/.test(name), `Button accessible name must not be purely numeric ("${name}"): ${btnHtml.slice(0, 100)}`);
  }
});

test('all referenced local assets across HTML (href/src/srcset/content) and CSS url() exist on disk', () => {
  const htmlFiles = readdirSync(pub).filter((f) => f.endsWith('.html'));
  assert.ok(htmlFiles.length >= 3, `Expected at least 3 HTML pages in public/, found ${htmlFiles.length}`);

  for (const file of htmlFiles) {
    const content = readFileSync(join(pub, file), 'utf8');
    for (const m of content.matchAll(/(?:href|src|srcset|content)="\/([^"#?\s,]+)"/g)) {
      const rel = m[1];
      assert.ok(existsSync(join(pub, rel)), `Broken local reference /${rel} in public/${file}`);
    }
    for (const deletedPng of [
      'talon-desktop.png',
      'talon-mobile.png',
      'calendar-desktop.png',
      'lattice-desktop.png',
      'mail-desktop.png',
    ]) {
      assert.ok(!content.includes(deletedPng), `Stale deleted PNG reference ${deletedPng} in public/${file}`);
    }
  }

  for (const m of stylesCss.matchAll(/url\(['"]?\/([^)'"#?]+)['"]?\)/g)) {
    const rel = m[1];
    assert.ok(existsSync(join(pub, rel)), `Broken CSS url(/${rel}) in public/styles.css`);
  }
});

test('CSS defines bouncy mockup animations, zero-shift stacking, pause support, and reduced-motion safeguards', () => {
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
  assert.ok(stylesCss.includes('grid-area: 1 / 1;'), 'Lattice and AI views should stack in shared grid cells to prevent layout shift');
  assert.ok(stylesCss.includes('#product-showcase.is-paused *'), 'CSS should pause animations when .is-paused is active');
  assert.ok(
    stylesCss.includes('#product-showcase.is-paused .showcase-panel.active'),
    'CSS must disable entrance animations when paused so newly selected panels never freeze at opacity 0',
  );
  assert.ok(stylesCss.includes('.showcase-stage {\n  position: relative;\n  scroll-margin-top: 76px;\n}'), 'Showcase stage should set scroll-margin-top so sticky header does not cover title bar');
  assert.match(
    stylesCss,
    /@media\s*\(max-width:\s*374px\)\s*\{[^}]*\.nav-links\s+a:not\(\.nav-cta\)\s*\{\s*display:\s*none;\s*\}/,
    'Mobile nav below 374px must hide secondary nav links to avoid overflow on 320-360px phones',
  );
  assert.match(
    stylesCss,
    /body\.legal-body::after\s*\{[^}]*animation:\s*none;/,
    'Legal pages must disable background wave animation',
  );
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

  const htmlOutsideFaq = indexHtml.replace(/<section id="faq"[^>]*>[\s\S]*?<\/section>/, '');
  assert.ok(!/\burbit\b/i.test(htmlOutsideFaq), 'Must not contain "urbit" jargon outside #faq');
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

function createFakeClock() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  const intervals = new Map();

  return {
    timers,
    intervals,
    now: () => now,
    setTimeout(fn, ms) {
      const id = nextId++;
      timers.set(id, { fn, at: now + ms });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    setInterval(fn, ms) {
      const id = nextId++;
      intervals.set(id, { fn, ms, at: now + ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    advance(ms) {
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
    },
  };
}

function createShowcaseHarness({ reducedMotion = false, search = '', withIntersectionObserver = true } = {}) {
  const clock = createFakeClock();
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

  const pauseLabel = createMockElement('span', { textContent: 'Pause' });
  const pauseBtn = createMockElement('button', {
    class: 'showcase-pause-btn',
    'aria-label': 'Pause animations',
  });

  const reactCount = createMockElement('span', { class: 'react-ct', textContent: '4' });
  const reactPill = createMockElement(
    'button',
    { class: 'react-pill active', 'aria-pressed': 'true', 'data-react-pill': '' },
    { '.react-ct': [reactCount] },
  );

  const callTimerEl = createMockElement('span', { textContent: '12:08' });
  const speakers = [
    createMockElement('div', { class: 'mock-vtile speaking', 'data-speaker': '0' }),
    createMockElement('div', { class: 'mock-vtile', 'data-speaker': '1' }),
  ];
  const chatTyping = createMockElement('div');
  const chatIncoming = createMockElement('div', { class: 'is-visible' });
  const chatReactPop = createMockElement('span', { class: 'is-popped' });
  const phoneLive = createMockElement('div', { class: 'is-visible' });

  const calReplay = createMockElement('button');
  const calPopover = createMockElement('div');
  const calNewEvent = createMockElement('div', { class: 'is-created' });
  const calToast = createMockElement('div', { class: 'is-visible' });

  const latticeStage = createMockElement('div', { 'data-mode': 'notes' });
  const latticeStatus = createMockElement('span', { textContent: 'md · rev 12' });
  const latticePath = createMockElement('span', { textContent: 'circle/lake-packing' });
  const latticeKind = createMockElement('span', { textContent: 'md ▾' });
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
  const aiTools = createMockElement('div', { class: 'is-done' });
  const aiToolLabel = createMockElement('span');
  const aiToolSteps = ['0', '1'].map((i) => createMockElement('span', { 'data-ai-tool-step': i }));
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
  const gvSendReplay = createMockElement('button');
  const gvSendModal = createMockElement('div');
  const gvSendStatus = createMockElement('div');
  const gvSync = createMockElement('span');
  const gvTabs = ['activity', 'addresses'].map((t, idx) =>
    createMockElement('button', {
      class: idx === 0 ? 'active' : '',
      'aria-pressed': idx === 0 ? 'true' : 'false',
      'data-gv-tab': t,
    }),
  );
  const gvPanels = ['activity', 'addresses'].map((t, idx) =>
    createMockElement('div', { class: idx === 0 ? 'is-active' : '', 'data-gv-panel': t }),
  );
  const copyYear = createMockElement('span');
  const joinLink = createMockElement('a', { href: 'https://join.infinitum.systems/join?plan=annual_72' });

  const scrollCalls = [];
  const stageEl = createMockElement('div', { class: 'showcase-stage' });
  stageEl.getBoundingClientRect = () => ({ top: -200, bottom: 50, left: 0, right: 390, width: 390, height: 250 });
  stageEl.scrollIntoView = (opts) => scrollCalls.push(opts);
  const bodyEl = createMockElement('body');

  const showcaseRoot = createMockElement(
    'div',
    { id: 'product-showcase', class: 'showcase' },
    {
      '.showcase-stage': [stageEl],
      '[data-showcase-tab]': tabs,
      '[data-showcase-panel]': panels,
      '[data-showcase-target]': previewCards,
      '[data-showcase-pause]': [pauseBtn],
      '[data-pause-label]': [pauseLabel],
      '[data-react-pill]': [reactPill],
      '[data-speaker]': speakers,
      '[data-chat-typing]': [chatTyping],
      '[data-chat-incoming]': [chatIncoming],
      '[data-chat-react-pop]': [chatReactPop],
      '[data-phone-live]': [phoneLive],
      '[data-cal-replay]': [calReplay],
      '[data-cal-popover]': [calPopover],
      '[data-cal-new-event]': [calNewEvent],
      '[data-cal-toast]': [calToast],
      '[data-lattice-stage]': [latticeStage],
      '[data-lattice-status]': [latticeStatus],
      '[data-lattice-path]': [latticePath],
      '[data-lattice-kind]': [latticeKind],
      '[data-lattice-mode]': latticeBtns,
      '[data-lattice-view]': latticeViews,
      '[data-ai-question]': [aiQuestion],
      '[data-ai-answer]': [aiAnswer],
      '[data-ai-tools]': [aiTools],
      '[data-ai-tool-label]': [aiToolLabel],
      '[data-ai-tool-step]': aiToolSteps,
      '[data-ai-actions]': [aiActions],
      '[data-ai-prompt]': aiPrompts,
      '[data-btc-live]': [btcLive],
      '[data-gv-send-replay]': [gvSendReplay],
      '[data-gv-send-modal]': [gvSendModal],
      '[data-gv-send-status]': [gvSendStatus],
      '[data-gv-sync]': [gvSync],
      '[data-gv-tab]': gvTabs,
      '[data-gv-panel]': gvPanels,
    },
  );

  function createMockCanvas() {
    let draws = 0;
    const gl = {
      VERTEX_SHADER: 1,
      FRAGMENT_SHADER: 2,
      COMPILE_STATUS: 3,
      LINK_STATUS: 4,
      ARRAY_BUFFER: 5,
      STATIC_DRAW: 6,
      DYNAMIC_DRAW: 7,
      FLOAT: 8,
      TRIANGLES: 9,
      LINES: 10,
      POINTS: 11,
      BLEND: 12,
      SRC_ALPHA: 13,
      ONE: 14,
      COLOR_BUFFER_BIT: 15,
      DEPTH_BUFFER_BIT: 16,
      createShader: () => ({}),
      shaderSource: () => {},
      compileShader: () => {},
      deleteShader: () => {},
      getShaderParameter: () => true,
      createProgram: () => ({}),
      attachShader: () => {},
      linkProgram: () => {},
      getProgramParameter: () => true,
      createBuffer: () => ({}),
      bindBuffer: () => {},
      bufferData: () => {},
      getAttribLocation: () => 0,
      getUniformLocation: () => ({}),
      viewport: () => {},
      clearColor: () => {},
      clear: () => {},
      enable: () => {},
      blendFunc: () => {},
      useProgram: () => {},
      enableVertexAttribArray: () => {},
      vertexAttribPointer: () => {},
      uniform2f: () => {},
      uniform1f: () => {},
      uniformMatrix4fv: () => {},
      drawArrays: () => {
        draws++;
      },
    };
    const canvas = createMockElement('canvas');
    canvas.clientWidth = 800;
    canvas.clientHeight = 400;
    canvas.width = 800;
    canvas.height = 400;
    canvas.getContext = () => gl;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 400 });
    return { canvas, getDraws: () => draws };
  }

  const heroGl = createMockCanvas();
  const coreGl = createMockCanvas();
  const cipherGl = createMockCanvas();
  const topoLabels = createMockElement('div', { id: 'topo-labels' });
  topoLabels.children = [];
  topoLabels.appendChild = (el) => {
    topoLabels.children.push(el);
    return el;
  };
  const topoPhase = createMockElement('div', { id: 'topo-phase' });
  const topoPhaseText = createMockElement('span', { id: 'topo-phase-text' });
  const topoFill = createMockElement('div', { id: 'topo-fill' });
  topoFill.style = { width: '' };
  const topoReplay = createMockElement('button', { id: 'topo-replay' });

  const docListeners = new Map();
  const docObj = {
    body: bodyEl,
    hidden: false,
    createElement: (tag) => {
      const el = createMockElement(tag);
      el.style = {};
      return el;
    },
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    getElementById: (id) => {
      if (id === 'product-showcase') return showcaseRoot;
      if (id === 'mock-call-timer') return callTimerEl;
      if (id === 'copy-year') return copyYear;
      if (id === 'hero-gl') return heroGl.canvas;
      if (id === 'core-gl') return coreGl.canvas;
      if (id === 'cipher-gl') return cipherGl.canvas;
      if (id === 'topo-labels') return topoLabels;
      if (id === 'topo-phase') return topoPhase;
      if (id === 'topo-phase-text') return topoPhaseText;
      if (id === 'topo-fill') return topoFill;
      if (id === 'topo-replay') return topoReplay;
      return null;
    },
    querySelectorAll: (sel) => {
      if (sel === 'a[href^="https://join.infinitum.systems/"]') return [joinLink];
      return [];
    },
  };

  const mqListeners = [];
  const mediaQuery = {
    matches: reducedMotion,
    addEventListener: (type, fn) => {
      if (type === 'change') mqListeners.push(fn);
    },
  };

  const intersectionByTarget = new Map();
  class MockIntersectionObserver {
    constructor(cb) {
      this._cb = cb;
    }
    observe(target) {
      intersectionByTarget.set(target, this._cb);
    }
  }

  let rafSeq = 0;
  const rafQueue = [];
  const requestAnimationFrame = (cb) => {
    const id = ++rafSeq;
    rafQueue.push({ id, cb });
    return id;
  };
  const flushRaf = () => {
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const item of batch) item.cb(clock.now());
    return batch.length;
  };

  const winListeners = new Map();
  const winObj = {
    location: { search },
    matchMedia: () => mediaQuery,
    addEventListener: (type, fn) => {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    dispatchEvent: (ev) => {
      for (const fn of winListeners.get(ev.type) || []) fn(ev);
    },
    innerWidth: 1440,
    innerHeight: 900,
    devicePixelRatio: 1,
  };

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
    ...(withIntersectionObserver ? { IntersectionObserver: MockIntersectionObserver } : {}),
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    performance: { now: clock.now },
    requestAnimationFrame,
    fetch: () => Promise.resolve({ ok: false }),
    window: winObj,
    document: docObj,
  };

  vm.runInNewContext(appJs, sandbox, { filename: 'public/app.js' });

  return {
    clock,
    rafQueue,
    flushRaf,
    winObj,
    coreCanvas: coreGl.canvas,
    getHeroGlDraws: heroGl.getDraws,
    getCoreGlDraws: coreGl.getDraws,
    getCipherGlDraws: cipherGl.getDraws,
    topoPhaseText,
    topoFill,
    topoReplay,
    bodyEl,
    scrollCalls,
    showcaseRoot,
    tabs,
    panels,
    previewCards,
    pauseBtn,
    pauseLabel,
    reactPill,
    reactCount,
    callTimerEl,
    speakers,
    chatTyping,
    chatIncoming,
    chatReactPop,
    phoneLive,
    calReplay,
    calPopover,
    calNewEvent,
    calToast,
    latticeStage,
    latticeStatus,
    latticePath,
    latticeKind,
    latticeBtns,
    latticeViews,
    aiQuestion,
    aiAnswer,
    aiTools,
    aiToolLabel,
    aiActions,
    aiChip1,
    aiChip2,
    aiPrompts,
    btcLive,
    gvSendReplay,
    gvSendModal,
    gvSendStatus,
    gvSync,
    gvTabs,
    gvPanels,
    joinLink,
    setHidden(val) {
      docObj.hidden = val;
      for (const fn of docListeners.get('visibilitychange') || []) fn();
    },
    setInView(val) {
      const cb = intersectionByTarget.get(showcaseRoot);
      if (cb) cb([{ isIntersecting: val }]);
    },
    setCoreInView(val) {
      const cb = intersectionByTarget.get(coreGl.canvas);
      if (cb) cb([{ isIntersecting: val }]);
    },
    setReducedMotion(val) {
      mediaQuery.matches = val;
      for (const fn of mqListeners) fn({ matches: val });
    },
  };
}

test('reduced motion shows resting states with zero looping timers and allows interactive controls including calendar replay', () => {
  const h = createShowcaseHarness({ reducedMotion: true, search: '?ref=launch&utm_source=hero' });

  // Attribution forwarding preserved
  assert.equal(
    h.joinLink.href,
    'https://join.infinitum.systems/join?plan=annual_72&ref=launch&utm_source=hero',
  );

  // Zero active timers/intervals in reduced motion, resting states visible
  assert.equal(h.clock.timers.size, 0);
  assert.equal(h.clock.intervals.size, 0);
  assert.equal(h.chatIncoming.classList.contains('is-visible'), true);
  assert.equal(h.chatReactPop.classList.contains('is-popped'), true);
  assert.equal(h.phoneLive.classList.contains('is-visible'), true);

  // Clicking Calendar replay under reduced motion briefly flashes popover then rests
  h.tabs[1].click();
  h.calReplay.click();
  assert.equal(h.calPopover.classList.contains('is-open'), true);
  h.clock.advance(1100);
  assert.equal(h.calPopover.classList.contains('is-open'), false);
  assert.equal(h.calNewEvent.classList.contains('is-created'), true);
  assert.equal(h.clock.timers.size, 0);

  // Clicking preview card for "ai" (index 2) activates AI tab (index 3) immediately with no timers
  h.previewCards[2].click();
  assert.equal(h.tabs[3].getAttribute('aria-selected'), 'true');
  assert.equal(h.panels[3].hasAttribute('hidden'), false);
  assert.equal(h.previewCards[2].classList.contains('active'), true);
  assert.equal(h.aiActions.classList.contains('is-visible'), true);
  assert.equal(h.clock.timers.size, 0);

  // Clicking AI conversation #1 updates Talon Assistant's question, answer, tools, and action chips
  h.aiPrompts[1].click();
  assert.equal(h.aiPrompts[1].getAttribute('aria-pressed'), 'true');
  assert.match(h.aiQuestion.textContent, /Oak Street/);
  assert.match(h.aiAnswer.textContent, /Block Party\.fodt/);
  assert.match(h.aiChip1.textContent, /Block Party\.fodt/);
  assert.equal(h.aiTools.classList.contains('is-done'), true);

  // Keyboard ArrowRight from AI (index 3) moves to Bitcoin (index 4) and focuses it
  let prevented = false;
  h.tabs[3].dispatchEvent({
    type: 'keydown',
    key: 'ArrowRight',
    preventDefault: () => {
      prevented = true;
    },
  });
  assert.equal(prevented, true);
  assert.equal(h.tabs[4].getAttribute('aria-selected'), 'true');
  assert.equal(h.tabs[4].focused, true);
  assert.equal(h.panels[4].hasAttribute('hidden'), false);
  assert.equal(h.previewCards[3].classList.contains('active'), true);

  // Clicking Lattice ODF mode button switches from Notes to ODF rich-text document
  h.latticeBtns[1].click();
  assert.equal(h.latticeStage.getAttribute('data-mode'), 'odf');
  assert.equal(h.latticeBtns[1].getAttribute('aria-pressed'), 'true');
  assert.equal(h.latticeViews[1].classList.contains('is-active'), true);
  assert.equal(h.latticeViews[0].classList.contains('is-active'), false);
  assert.equal(h.latticePath.textContent, 'circle/block-party');
  assert.equal(h.latticeKind.textContent, 'fodt ▾');
  assert.equal(h.latticeStatus.textContent, 'OpenDocument Format');

  // Clicking Gevolut Addresses tab toggles between Activity and Addresses
  h.gvTabs[1].click();
  assert.equal(h.gvTabs[1].getAttribute('aria-pressed'), 'true');
  assert.equal(h.gvPanels[1].classList.contains('is-active'), true);
  assert.equal(h.gvPanels[0].classList.contains('is-active'), false);

  // Clicking emoji reaction pill toggles count and pressed state
  h.reactPill.click();
  assert.equal(h.reactPill.getAttribute('aria-pressed'), 'false');
  assert.equal(h.reactCount.textContent, '3');
  h.reactPill.click();
  assert.equal(h.reactPill.getAttribute('aria-pressed'), 'true');
  assert.equal(h.reactCount.textContent, '4');

  // Keyboard Home returns to Chat & Calls and clears preview card highlight
  h.tabs[4].dispatchEvent({ type: 'keydown', key: 'Home', preventDefault: () => {} });
  assert.equal(h.tabs[0].getAttribute('aria-selected'), 'true');
  assert.equal(h.panels[0].hasAttribute('hidden'), false);
  assert.equal(h.previewCards.some((c) => c.classList.contains('active')), false);

  // Clicking #topo-replay in reduced motion keeps the diagram on step 3 ("Your personal VM")
  h.flushRaf();
  assert.match(h.topoPhaseText.textContent, /Your personal VM/i);
  const coreDrawsBeforeReplay = h.getCoreGlDraws();
  h.topoReplay.click();
  h.flushRaf();
  assert.ok(h.getCoreGlDraws() > coreDrawsBeforeReplay, 'Replay should redraw the diagram');
  assert.match(h.topoPhaseText.textContent, /Your personal VM/i, 'Replay in reduced motion must remain on step 3');
});

test('looping animations, pause control, user takeover, visibility/viewport gating, and no-IntersectionObserver fallback work cleanly', () => {
  const h = createShowcaseHarness({ reducedMotion: false });

  // 1. Chat & Calls loop: 2 intervals (call timer + speaker rotation) + 1 cycle timer
  assert.equal(h.clock.intervals.size, 2);
  assert.equal(h.clock.timers.size, 1);
  h.clock.advance(1000);
  assert.equal(h.callTimerEl.textContent, '12:09');
  assert.equal(h.chatTyping.classList.contains('is-visible'), true);
  assert.equal(h.chatIncoming.classList.contains('is-visible'), false);
  h.clock.advance(1500);
  assert.equal(h.chatTyping.classList.contains('is-visible'), false);
  assert.equal(h.chatIncoming.classList.contains('is-visible'), true);
  h.clock.advance(700);
  assert.equal(h.chatReactPop.classList.contains('is-popped'), true);
  assert.equal(h.phoneLive.classList.contains('is-visible'), true);
  assert.equal(h.speakers[1].classList.contains('speaking'), true);

  // Clicking already-active tab does not reset or clear active animation state
  h.tabs[0].click();
  assert.equal(h.chatIncoming.classList.contains('is-visible'), true);
  assert.equal(h.clock.intervals.size, 2);

  // Hiding then showing document resumes cleanly with exact timer/interval counts
  h.setHidden(true);
  assert.equal(h.clock.timers.size, 0);
  assert.equal(h.clock.intervals.size, 0);
  h.setHidden(false);
  assert.equal(h.clock.intervals.size, 2);
  assert.equal(h.clock.timers.size, 1);

  // Scrolling out of viewport pauses timers; switching tabs while out of view starts zero timers
  h.setInView(false);
  assert.equal(h.clock.timers.size, 0);
  assert.equal(h.clock.intervals.size, 0);
  h.tabs[1].click();
  assert.equal(h.clock.timers.size, 0);
  assert.equal(h.clock.intervals.size, 0);

  // Scrolling back into view starts Calendar loop
  h.setInView(true);
  assert.equal(h.calPopover.classList.contains('is-open'), true);
  h.clock.advance(2200);
  assert.equal(h.calPopover.classList.contains('is-open'), false);
  assert.equal(h.calNewEvent.classList.contains('is-created'), true);
  assert.equal(h.calToast.classList.contains('is-visible'), true);

  // User clicking "+ New Event" replays once and stops autoplay (userTakeover)
  h.calReplay.click();
  assert.equal(h.calPopover.classList.contains('is-open'), true);
  h.clock.advance(2200);
  assert.equal(h.calNewEvent.classList.contains('is-created'), true);
  assert.equal(h.clock.timers.size, 0);

  // 3. Lattice auto-switches from Notes to ODF, then stops autoplay once user clicks a mode
  h.tabs[2].click();
  assert.equal(h.latticeStage.getAttribute('data-mode'), 'notes');
  h.clock.advance(3300);
  assert.equal(h.latticeStage.getAttribute('data-mode'), 'odf');
  h.latticeBtns[0].click();
  assert.equal(h.latticeStage.getAttribute('data-mode'), 'notes');
  assert.equal(h.clock.timers.size, 0);
  h.clock.advance(10000);
  assert.equal(h.latticeStage.getAttribute('data-mode'), 'notes');

  // 4. AI runs real ToolTimelineCard then streams words without leaking timer IDs (1 auto-advance timer left)
  h.tabs[3].click();
  assert.equal(h.aiTools.classList.contains('is-running'), true);
  assert.equal(h.aiAnswer.classList.contains('is-streaming'), true);
  assert.equal(h.aiActions.classList.contains('is-visible'), false);
  h.clock.advance(2800);
  assert.equal(h.aiTools.classList.contains('is-done'), true);
  assert.equal(h.aiAnswer.classList.contains('is-streaming'), false);
  assert.equal(h.aiActions.classList.contains('is-visible'), true);
  assert.match(h.aiAnswer.textContent, /Lake House roundup/);
  assert.equal(h.clock.timers.size, 1);

  // Clicking an AI conversation card streams that prompt and stops auto-advance
  h.aiPrompts[2].click();
  h.clock.advance(2800);
  assert.match(h.aiQuestion.textContent, /calendar today/);
  assert.equal(h.clock.timers.size, 0);

  // 5. Gevolut opens peer-to-peer Contact Send modal, broadcasts, then animates Activity row
  h.tabs[4].click();
  assert.equal(h.gvSendModal.classList.contains('is-open'), true);
  assert.equal(h.btcLive.classList.contains('is-visible'), false);
  assert.match(h.gvSendStatus.textContent, /Requesting address/);
  h.clock.advance(950);
  assert.match(h.gvSendStatus.textContent, /Building & broadcasting/);
  h.clock.advance(800);
  assert.match(h.gvSendStatus.textContent, /Transaction broadcast/);
  h.clock.advance(700);
  assert.equal(h.gvSendModal.classList.contains('is-open'), false);
  assert.equal(h.btcLive.classList.contains('is-visible'), true);
  assert.equal(h.gvSync.classList.contains('spinning'), true);
  h.clock.advance(1000);
  assert.equal(h.gvSync.classList.contains('spinning'), false);

  // 6. Pause toggle button pauses all animations (showcase, background wave, WebGL), draws off-screen canvases once as a still frame, then resumes
  h.tabs[0].click();
  h.flushRaf();
  const heroBeforePause = h.getHeroGlDraws();
  const coreBeforePause = h.getCoreGlDraws();
  const cipherBeforePause = h.getCipherGlDraws();
  h.pauseBtn.click();
  assert.equal(h.showcaseRoot.classList.contains('is-paused'), true);
  assert.equal(h.bodyEl.classList.contains('animations-paused'), true);
  assert.equal(h.pauseBtn.hasAttribute('aria-pressed'), false);
  assert.equal(h.pauseBtn.getAttribute('aria-label'), 'Play animations');
  assert.equal(h.pauseLabel.textContent, 'Play');
  assert.equal(h.clock.timers.size, 0);
  assert.equal(h.clock.intervals.size, 0);
  assert.equal(h.chatIncoming.classList.contains('is-visible'), true);
  h.flushRaf();
  assert.equal(h.rafQueue.length, 0, 'WebGL rAF should pause when user clicks Pause animations');
  assert.ok(h.getHeroGlDraws() > heroBeforePause, 'Off-screen #hero-gl must draw a still frame when paused');
  assert.ok(h.getCoreGlDraws() > coreBeforePause, 'Off-screen #core-gl diagram must draw a still frame when paused');
  assert.ok(h.getCipherGlDraws() > cipherBeforePause, 'Off-screen #cipher-gl must draw a still frame when paused');

  // Verify topology cycle stays frozen on redraw while paused, and Replay, resize, and drag each redraw cleanly
  const fillWhilePaused = h.topoFill.style.width;
  const coreBeforePausedReplay = h.getCoreGlDraws();
  h.clock.advance(500);
  h.topoReplay.click();
  h.flushRaf();
  assert.ok(h.getCoreGlDraws() > coreBeforePausedReplay, 'Clicking Replay while paused should redraw #core-gl');
  assert.equal(h.topoFill.style.width, '0.0%', 'Paused cycle must not advance after Replay');
  assert.equal(fillWhilePaused, '0.0%', 'Paused cycle must not advance on initial paused frame');

  const coreBeforeResize = h.getCoreGlDraws();
  h.winObj.dispatchEvent({ type: 'resize' });
  h.flushRaf();
  assert.ok(h.getCoreGlDraws() > coreBeforeResize, 'Resizing window while paused must redraw #core-gl');

  const coreBeforeDrag = h.getCoreGlDraws();
  h.coreCanvas.dispatchEvent({ type: 'pointerdown', clientX: 100, clientY: 100 });
  h.winObj.dispatchEvent({ type: 'pointermove', clientX: 140, clientY: 110 });
  h.winObj.dispatchEvent({ type: 'pointerup' });
  h.flushRaf();
  assert.ok(h.getCoreGlDraws() > coreBeforeDrag, 'Dragging #core-gl while paused must redraw it');

  h.pauseBtn.click();
  assert.equal(h.showcaseRoot.classList.contains('is-paused'), false);
  assert.equal(h.bodyEl.classList.contains('animations-paused'), false);
  assert.equal(h.pauseBtn.getAttribute('aria-label'), 'Pause animations');
  assert.equal(h.pauseLabel.textContent, 'Pause');
  assert.equal(h.clock.intervals.size, 2);
  assert.ok(h.rafQueue.length > 0, 'WebGL rAF should resume when user clicks Play animations');

  // Verify normal-mode Replay resets cycle progression back to 0.0%
  h.setCoreInView(true);
  h.clock.advance(40);
  h.flushRaf();
  h.clock.advance(40);
  h.flushRaf();
  assert.notEqual(h.topoFill.style.width, '0.0%', 'Topology cycle should advance when visible and unpaused');
  h.topoReplay.click();
  h.flushRaf();
  assert.equal(h.topoFill.style.width, '0.0%', 'Clicking Replay in normal mode must reset topology cycle to 0.0%');

  // 7. Switching prefers-reduced-motion on stops loops and WebGL rAF; switching back off restarts both
  assert.ok(h.flushRaf() > 0, 'Initial WebGL rAF frame should run');
  assert.ok(h.rafQueue.length > 0, 'WebGL rAF should reschedule while motion is enabled');
  h.setReducedMotion(true);
  assert.equal(h.clock.timers.size, 0);
  assert.equal(h.clock.intervals.size, 0);
  h.flushRaf();
  assert.equal(h.rafQueue.length, 0, 'WebGL rAF should stop rescheduling under reduced motion');

  h.setReducedMotion(false);
  assert.equal(h.clock.intervals.size, 2, 'Showcase loops should resume when reduced motion turns off');
  assert.ok(h.rafQueue.length > 0, 'WebGL rAF should restart when reduced motion turns off');
  h.flushRaf();
  assert.ok(h.rafQueue.length > 0, 'WebGL rAF should keep running after reduced motion turns off');

  // 7b. Preview card updates aria-pressed state and scrolls off-screen stage into view
  h.previewCards[3].click();
  assert.equal(h.previewCards[3].getAttribute('aria-pressed'), 'true');
  assert.equal(h.previewCards[0].getAttribute('aria-pressed'), 'false');
  assert.equal(h.scrollCalls.length, 1, 'Off-screen showcase stage should scroll into view on preview card tap');
  assert.equal(h.scrollCalls[0].block, 'start');

  // 8. Works cleanly without IntersectionObserver present in environment
  const fallback = createShowcaseHarness({ reducedMotion: false, withIntersectionObserver: false });
  assert.equal(fallback.clock.intervals.size, 2);
});
