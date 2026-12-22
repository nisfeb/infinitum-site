(function () {
  const yearEl = document.getElementById('copy-year');
  if (yearEl) {
    yearEl.textContent = String(new Date().getUTCFullYear());
  }

  /* =========================================================================
     0a. ZERO-COOKIE ATTRIBUTION & VARIANT FORWARDING -> join & legal links
     ========================================================================= */
  function propagateLightVariant() {
    const incoming = new URLSearchParams(window.location.search);
    const variant = incoming.get('variant');
    if (variant !== 'light' && variant !== 'light2') return;
    if (!document.body || !document.body.classList || !document.body.classList.contains('legal-body')) return;

    const variantBase = variant === 'light2' ? '/light2/' : '/light/';
    const links = document.querySelectorAll('a[href]');
    for (const link of links) {
      const rawHref = link.getAttribute('href') || '';
      if (rawHref === '/') {
        link.setAttribute('href', variantBase);
      } else if (rawHref.startsWith('/#')) {
        link.setAttribute('href', `${variantBase}${rawHref.slice(1)}`);
      } else if (rawHref === '/privacy.html' || rawHref === '/terms.html') {
        link.setAttribute('href', `${rawHref}?variant=${variant}`);
      } else if (rawHref.startsWith('https://join.infinitum.systems/')) {
        try {
          const u = new URL(link.href || rawHref);
          if (!u.searchParams.has('variant')) {
            u.searchParams.set('variant', variant);
            link.href = u.toString();
          }
        } catch {
          // Ignore malformed links
        }
      }
    }
  }
  propagateLightVariant();

  function propagateAttribution() {
    const incoming = new URLSearchParams(window.location.search);
    const keys = ['ref', 'utm_source', 'utm_medium', 'utm_campaign'];
    const found = [];
    for (const k of keys) {
      const v = (incoming.get(k) || '').trim().slice(0, 64).replace(/[^a-zA-Z0-9._:/-]/g, '');
      if (v) found.push([k, v]);
    }
    if (found.length === 0) return;
    const links = document.querySelectorAll('a[href^="https://join.infinitum.systems/"]');
    for (const link of links) {
      try {
        const u = new URL(link.href);
        for (const [k, v] of found) {
          if (!u.searchParams.has(k)) u.searchParams.set(k, v);
        }
        link.href = u.toString();
      } catch {
        // Ignore malformed links
      }
    }
  }
  propagateAttribution();

  /* =========================================================================
     0c. GOOGLE PLAY BADGE SWAP (ONE-LINE ACTIVATION AFTER APPROVAL)
     Set GOOGLE_PLAY_URL to the approved Google Play listing URL to swap the
     hero Android APK button to the official "Get it on Google Play" badge and
     update the #downloads Android link.
     ========================================================================= */
  const GOOGLE_PLAY_URL = '';

  function initGooglePlayBadge() {
    const url = GOOGLE_PLAY_URL.trim();
    if (!url) return;
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      console.warn('Ignoring invalid GOOGLE_PLAY_URL:', url);
      return;
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'play.google.com') {
      console.warn('Ignoring non-Google-Play GOOGLE_PLAY_URL:', url);
      return;
    }

    const links = document.querySelectorAll('a[data-download-platform="android"]');
    for (const link of links) {
      link.href = parsed.toString();
      link.removeAttribute('title');
      if (link.getAttribute('data-store-badge-slot') === 'google-play') {
        link.className = 'store-badge-official';
        link.removeAttribute('aria-label');
        const img = document.createElement('img');
        img.className = 'store-badge-art';
        img.src = '/assets/badge-google-play.svg';
        img.alt = 'Get Groundwire on Google Play';
        img.width = 135;
        img.height = 40;
        link.textContent = '';
        link.appendChild(img);
      } else {
        link.setAttribute('aria-label', 'Get Groundwire for Android on Google Play');
        const label = link.querySelector ? link.querySelector('.platform-pill-name') : null;
        if (label) label.textContent = 'Android (Google Play)';
      }
    }

    const note = document.getElementById('mobile-dl-note');
    if (note) {
      note.textContent = 'Available on the App Store and Google Play.';
    }

    const trademarks = document.getElementById('store-trademarks');
    if (trademarks && !trademarks.textContent.includes('Google Play')) {
      trademarks.textContent =
        'Apple, the Apple Logo, and macOS are trademarks of Apple Inc., registered in the U.S. and other countries. App Store is a service mark of Apple Inc. Android, Google Play, and the Google Play logo are trademarks of Google LLC.';
    }
  }
  initGooglePlayBadge();

  /* =========================================================================
     0. LIVE AVAILABILITY PILL HYDRATION (only shown during wait or pause)
     ========================================================================= */
  async function hydrateStatusPill() {
    const pill = document.getElementById('status-pill');
    const textEl = document.getElementById('status-pill-text');
    if (!pill || !textEl) return;

    function hidePill() {
      pill.hidden = true;
      textEl.textContent = '';
    }

    function showPill(message) {
      pill.hidden = false;
      textEl.textContent = message;
    }

    hidePill();

    const url = pill.getAttribute('data-status-url');
    if (!url) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 4000) : null;
    try {
      const res = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.signupsPaused === true) {
        showPill('Signups temporarily paused');
      } else if (data && data.instantReady === false) {
        showPill('High demand (~15 min setup)');
      } else {
        hidePill();
      }
    } catch {
      // Keep pill hidden on timeout or network error
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  void hydrateStatusPill();

  const reducedMotionQuery =
    window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let prefersReduced = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  let userPaused = false;
  const motionStateListeners = [];

  function notifyMotionState() {
    for (const fn of motionStateListeners) {
      fn();
    }
  }
  function handleReducedMotionChange(e) {
    prefersReduced = Boolean(e.matches);
    notifyMotionState();
  }
  if (reducedMotionQuery) {
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
    } else if (typeof reducedMotionQuery.addListener === 'function') {
      reducedMotionQuery.addListener(handleReducedMotionChange);
    }
  }

  /* =========================================================================
     0b. HERO PRODUCT SHOWCASE SWITCHER & INTERACTIVE ANIMATIONS
     ========================================================================= */
  function initProductShowcase() {
    const root = document.getElementById('product-showcase');
    if (!root) return;

    const tabs = Array.from(root.querySelectorAll('[data-showcase-tab]'));
    const panels = Array.from(root.querySelectorAll('[data-showcase-panel]'));
    const previewCards = Array.from(root.querySelectorAll('[data-showcase-target]'));
    if (tabs.length === 0 || panels.length === 0) return;

    const activeTimers = new Set();
    const activeIntervals = new Set();
    const userTookOver = new Set();
    const pauseBtn = root.querySelector('[data-showcase-pause]');
    const pauseLabel = root.querySelector('[data-pause-label]');
    let currentView = tabs[0].getAttribute('data-showcase-tab') || 'talon';
    let inView = true;
    let paused = false;

    function schedule(fn, ms) {
      const id = setTimeout(() => {
        activeTimers.delete(id);
        fn();
      }, ms);
      activeTimers.add(id);
      return id;
    }

    function repeat(fn, ms) {
      const id = setInterval(fn, ms);
      activeIntervals.add(id);
      return id;
    }

    function clearPanelTimers() {
      for (const id of activeTimers) {
        clearTimeout(id);
      }
      activeTimers.clear();
      for (const id of activeIntervals) {
        clearInterval(id);
      }
      activeIntervals.clear();
    }

    function isAnimationSuppressed() {
      return prefersReduced || paused;
    }

    // Interactive emoji reactions inside Chat
    const reactPills = Array.from(root.querySelectorAll('[data-react-pill]'));
    for (const pill of reactPills) {
      let bounceTimer = null;
      pill.addEventListener('click', () => {
        const isActive = pill.classList.toggle('active');
        pill.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        const ctEl = pill.querySelector('.react-ct');
        if (ctEl) {
          const base = Number.parseInt(ctEl.textContent || '0', 10);
          if (!Number.isNaN(base)) {
            ctEl.textContent = String(Math.max(0, base + (isActive ? 1 : -1)));
          }
        }
        pill.classList.remove('just-bounced');
        void pill.offsetWidth;
        pill.classList.add('just-bounced');
        if (bounceTimer) clearTimeout(bounceTimer);
        bounceTimer = setTimeout(() => {
          pill.classList.remove('just-bounced');
          bounceTimer = null;
        }, 440);
      });
    }

    // 1. Chat & Calls looping animation (live timer, speaker rotation, typing -> message -> reaction)
    let callSeconds = 12 * 60 + 8;
    let speakerIdx = 0;
    const callTimerEl = document.getElementById('mock-call-timer');
    const speakers = Array.from(root.querySelectorAll('[data-speaker]'));
    const chatTypingEl = root.querySelector('[data-chat-typing]');
    const chatIncomingEl = root.querySelector('[data-chat-incoming]');
    const chatReactPopEl = root.querySelector('[data-chat-react-pop]');
    const phoneLiveEl = root.querySelector('[data-phone-live]');

    function setChatRestingState() {
      if (chatTypingEl) chatTypingEl.classList.remove('is-visible');
      if (chatIncomingEl) chatIncomingEl.classList.add('is-visible');
      if (chatReactPopEl) chatReactPopEl.classList.add('is-popped');
      if (phoneLiveEl) phoneLiveEl.classList.add('is-visible');
    }

    function startChatLoop() {
      if (isAnimationSuppressed()) {
        setChatRestingState();
        return;
      }
      if (callTimerEl) {
        repeat(() => {
          callSeconds += 1;
          const mins = String(Math.floor(callSeconds / 60)).padStart(2, '0');
          const secs = String(callSeconds % 60).padStart(2, '0');
          callTimerEl.textContent = `${mins}:${secs}`;
        }, 1000);
      }
      if (speakers.length > 1) {
        repeat(() => {
          speakerIdx = (speakerIdx + 1) % speakers.length;
          for (let i = 0; i < speakers.length; i++) {
            speakers[i].classList.toggle('speaking', i === speakerIdx);
          }
        }, 2800);
      }
      function runChatCycle() {
        if (!chatTypingEl && !chatIncomingEl && !chatReactPopEl && !phoneLiveEl) return;
        if (chatIncomingEl) chatIncomingEl.classList.remove('is-visible');
        if (chatReactPopEl) chatReactPopEl.classList.remove('is-popped');
        if (phoneLiveEl) phoneLiveEl.classList.remove('is-visible');
        if (chatTypingEl) chatTypingEl.classList.add('is-visible');

        schedule(() => {
          if (chatTypingEl) chatTypingEl.classList.remove('is-visible');
          if (chatIncomingEl) chatIncomingEl.classList.add('is-visible');
        }, 1500);

        schedule(() => {
          if (chatReactPopEl) chatReactPopEl.classList.add('is-popped');
          if (phoneLiveEl) phoneLiveEl.classList.add('is-visible');
        }, 2250);

        schedule(runChatCycle, 6800);
      }
      if (chatTypingEl || chatIncomingEl || chatReactPopEl || phoneLiveEl) {
        schedule(runChatCycle, 900);
      }
    }

    // 2. Calendar event creation animation (real #modal -> Save click -> .blk pop -> #toast)
    const calReplayBtn = root.querySelector('[data-cal-replay]');
    const calPopoverEl = root.querySelector('[data-cal-popover]');
    const calSaveEl = root.querySelector('[data-cal-save]');
    const calNewEventEl = root.querySelector('[data-cal-new-event]');
    const calToastEl = root.querySelector('[data-cal-toast]');

    function setCalendarRestingState() {
      if (calReplayBtn) calReplayBtn.classList.remove('is-pulsing');
      if (calSaveEl) calSaveEl.classList.remove('is-clicking');
      if (calPopoverEl) calPopoverEl.classList.remove('is-open');
      if (calNewEventEl) calNewEventEl.classList.add('is-created');
      if (calToastEl) calToastEl.classList.add('is-visible');
    }

    function runCalendarCycle(loopAfter) {
      if (!calPopoverEl && !calNewEventEl && !calToastEl) return;
      if (calNewEventEl) calNewEventEl.classList.remove('is-created');
      if (calToastEl) calToastEl.classList.remove('is-visible');
      if (calSaveEl) calSaveEl.classList.remove('is-clicking');
      if (calReplayBtn) calReplayBtn.classList.add('is-pulsing');
      if (calPopoverEl) calPopoverEl.classList.add('is-open');

      schedule(() => {
        if (calSaveEl) calSaveEl.classList.add('is-clicking');
      }, 1450);

      schedule(() => {
        if (calReplayBtn) calReplayBtn.classList.remove('is-pulsing');
        if (calSaveEl) calSaveEl.classList.remove('is-clicking');
        if (calPopoverEl) calPopoverEl.classList.remove('is-open');
        if (calNewEventEl) calNewEventEl.classList.add('is-created');
      }, 1750);

      schedule(() => {
        if (calToastEl) calToastEl.classList.add('is-visible');
      }, 2150);

      if (loopAfter && !isAnimationSuppressed()) {
        schedule(() => runCalendarCycle(true), 6200);
      }
    }

    if (calReplayBtn) {
      calReplayBtn.addEventListener('click', () => {
        userTookOver.add('calendar');
        clearPanelTimers();
        if (isAnimationSuppressed()) {
          if (calPopoverEl) calPopoverEl.classList.add('is-open');
          schedule(() => setCalendarRestingState(), 1100);
        } else {
          runCalendarCycle(false);
        }
      });
    }

    // 3. Lattice Docs Markdown Split <-> <lat-writer> ODF Rich-Text switcher
    const latticeStage = root.querySelector('[data-lattice-stage]');
    const latticeModeBtns = Array.from(root.querySelectorAll('[data-lattice-mode]'));
    const latticeViews = Array.from(root.querySelectorAll('[data-lattice-view]'));
    const latticeStatusEl = root.querySelector('[data-lattice-status]');
    const latticePathEl = root.querySelector('[data-lattice-path]');
    const latticeKindEl = root.querySelector('[data-lattice-kind]');
    let latticeMode = 'notes';

    function setLatticeMode(mode) {
      latticeMode = mode === 'odf' ? 'odf' : 'notes';
      if (latticeStage) latticeStage.setAttribute('data-mode', latticeMode);
      for (const btn of latticeModeBtns) {
        const isMatch = btn.getAttribute('data-lattice-mode') === latticeMode;
        btn.classList.toggle('active', isMatch);
        btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      }
      for (const viewEl of latticeViews) {
        const isMatch = viewEl.getAttribute('data-lattice-view') === latticeMode;
        viewEl.classList.toggle('is-active', isMatch);
      }
      if (latticePathEl) {
        latticePathEl.textContent = latticeMode === 'odf' ? 'circle/block-party' : 'circle/lake-packing';
      }
      if (latticeKindEl) {
        latticeKindEl.textContent = latticeMode === 'odf' ? 'fodt \u25BE' : 'md \u25BE';
      }
      if (latticeStatusEl) {
        latticeStatusEl.textContent = latticeMode === 'odf' ? 'OpenDocument Format' : 'md \u00B7 rev 12';
      }
    }

    function scheduleLatticeCycle(delayMs) {
      if (isAnimationSuppressed() || userTookOver.has('lattice') || latticeViews.length === 0) return;
      schedule(() => {
        setLatticeMode(latticeMode === 'notes' ? 'odf' : 'notes');
        scheduleLatticeCycle(4400);
      }, delayMs);
    }

    for (const btn of latticeModeBtns) {
      btn.addEventListener('click', () => {
        const nextMode = btn.getAttribute('data-lattice-mode');
        if (!nextMode) return;
        userTookOver.add('lattice');
        setLatticeMode(nextMode);
        if (currentView === 'lattice') {
          clearPanelTimers();
        }
      });
    }

    // 4. Real Talon Built-In AI Assistant (ToolTimelineCard -> streaming Markdown -> AnswerCard/ConfirmCard)
    const AI_SCENARIOS = [
      {
        question: 'Summarize our Lake House plans from chat and draft Saturday dinner on the calendar.',
        answer:
          'Here is your Lake House roundup from Lake House Crew: you are bringing ribs and propane by 4 PM Thursday, Sarah has peach cobbler and the cooler, and Dan packed 4 chairs plus cornhole. I drafted Saturday Lake Dinner (6:30 PM) for the crew.',
        toolsRunning: 'Running search_history...',
        toolsDone: 'Used 2 tools \u00B7 156ms',
        stepsRunning: ['\u2192 search_history...', '\u2192 calendar_list...'],
        stepsDone: ['\u2713 search_history \u00B7 94ms', '\u2713 calendar_list \u00B7 62ms'],
        chips: ['\u2713 Drafted Calendar: Sat 6:30 PM', '\u2713 Linked Lake Packing.md'],
      },
      {
        question: 'Turn our Oak Street notes into a friendly block party invite in Lattice ODF.',
        answer:
          'Done! I created Block Party.fodt in your circle folder with the 3:00 PM kids games, 5:00 PM grill schedule, and 7:30 PM backyard movie, ready to edit in Writer or export to .odt.',
        toolsRunning: 'Running lattice_read...',
        toolsDone: 'Used 2 tools \u00B7 184ms',
        stepsRunning: ['\u2192 lattice_read...', '\u2192 writer_draft...'],
        stepsDone: ['\u2713 lattice_read \u00B7 72ms', '\u2713 writer_draft \u00B7 112ms'],
        chips: ['\u2713 Created Block Party.fodt', '\u2713 Exportable as .odt'],
      },
      {
        question: 'What is left on my calendar today before we head to the lake?',
        answer:
          'You have Book Club Prep at 11:00 AM, an open afternoon window to pack, and Lake House Kickoff at 4:30 PM with Sarah, Dan, and Katie. No conflicts found.',
        toolsRunning: 'Running calendar_window...',
        toolsDone: 'Used 2 tools \u00B7 118ms',
        stepsRunning: ['\u2192 calendar_window...', '\u2192 check_conflicts...'],
        stepsDone: ['\u2713 calendar_window \u00B7 68ms', '\u2713 check_conflicts \u00B7 50ms'],
        chips: ['\u2713 Checked Family Calendar', '\u2713 0 schedule conflicts'],
      },
    ];
    const aiQuestionEl = root.querySelector('[data-ai-question]');
    const aiAnswerEl = root.querySelector('[data-ai-answer]');
    const aiActionsEl = root.querySelector('[data-ai-actions]');
    const aiToolsEl = root.querySelector('[data-ai-tools]');
    const aiToolLabelEl = root.querySelector('[data-ai-tool-label]');
    const aiToolSteps = Array.from(root.querySelectorAll('[data-ai-tool-step]'));
    const aiActionChips = aiActionsEl ? Array.from(aiActionsEl.querySelectorAll('.ai-action-chip')) : [];
    const aiPromptChips = Array.from(root.querySelectorAll('[data-ai-prompt]'));
    let aiScenarioIdx = 0;

    function setAiToolsState(scenario, running) {
      if (aiToolsEl) {
        aiToolsEl.classList.toggle('is-running', running);
        aiToolsEl.classList.toggle('is-done', !running);
      }
      if (aiToolLabelEl) {
        aiToolLabelEl.textContent = running ? scenario.toolsRunning : scenario.toolsDone;
      }
      const steps = running ? scenario.stepsRunning : scenario.stepsDone;
      for (let i = 0; i < aiToolSteps.length; i++) {
        if (steps[i]) aiToolSteps[i].textContent = steps[i];
      }
    }

    function runAiScenario(idx, autoAdvanceDelay) {
      aiScenarioIdx = ((idx % AI_SCENARIOS.length) + AI_SCENARIOS.length) % AI_SCENARIOS.length;
      const scenario = AI_SCENARIOS[aiScenarioIdx];

      for (const chip of aiPromptChips) {
        const isMatch = Number(chip.getAttribute('data-ai-prompt')) === aiScenarioIdx;
        chip.classList.toggle('active', isMatch);
        chip.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      }
      if (aiQuestionEl) aiQuestionEl.textContent = scenario.question;
      for (let i = 0; i < aiActionChips.length; i++) {
        if (scenario.chips[i]) aiActionChips[i].textContent = scenario.chips[i];
      }

      if (isAnimationSuppressed() || !aiAnswerEl) {
        setAiToolsState(scenario, false);
        if (aiAnswerEl) {
          aiAnswerEl.classList.remove('is-streaming');
          aiAnswerEl.textContent = scenario.answer;
        }
        if (aiActionsEl) aiActionsEl.classList.add('is-visible');
        return;
      }

      if (aiActionsEl) aiActionsEl.classList.remove('is-visible');
      setAiToolsState(scenario, true);
      aiAnswerEl.textContent = '';
      aiAnswerEl.classList.add('is-streaming');

      const words = scenario.answer.split(' ');
      let cursor = 0;
      function stepWord() {
        cursor += 1;
        aiAnswerEl.textContent = words.slice(0, cursor).join(' ');
        if (cursor < words.length) {
          schedule(stepWord, 34);
        } else {
          aiAnswerEl.classList.remove('is-streaming');
          if (aiActionsEl) aiActionsEl.classList.add('is-visible');
          if (autoAdvanceDelay > 0 && !userTookOver.has('ai')) {
            schedule(() => runAiScenario(aiScenarioIdx + 1, 4400), autoAdvanceDelay);
          }
        }
      }
      schedule(() => {
        setAiToolsState(scenario, false);
        stepWord();
      }, 420);
    }

    for (const chip of aiPromptChips) {
      chip.addEventListener('click', () => {
        const idx = Number(chip.getAttribute('data-ai-prompt'));
        if (Number.isNaN(idx)) return;
        userTookOver.add('ai');
        clearPanelTimers();
        runAiScenario(idx, 0);
      });
    }

    function setAllRestingStates() {
      setChatRestingState();
      setCalendarRestingState();
      setLatticeMode(latticeMode);
      const scenario = AI_SCENARIOS[aiScenarioIdx];
      setAiToolsState(scenario, false);
      if (aiAnswerEl) {
        aiAnswerEl.classList.remove('is-streaming');
        aiAnswerEl.textContent = scenario.answer;
      }
      if (aiActionsEl) aiActionsEl.classList.add('is-visible');
    }

    function startActivePanel(view) {
      clearPanelTimers();
      if (isAnimationSuppressed()) {
        setAllRestingStates();
        return;
      }
      if (document.hidden || !inView) return;
      if (view === 'talon') {
        startChatLoop();
      } else if (view === 'calendar') {
        if (userTookOver.has('calendar')) setCalendarRestingState();
        else runCalendarCycle(true);
      } else if (view === 'lattice') {
        setLatticeMode(latticeMode);
        scheduleLatticeCycle(3200);
      } else if (view === 'ai') {
        runAiScenario(aiScenarioIdx, userTookOver.has('ai') ? 0 : 4400);
      }
    }

    if (pauseBtn) {
      pauseBtn.addEventListener('click', () => {
        paused = !paused;
        userPaused = paused;
        root.classList.toggle('is-paused', paused);
        if (document.body && document.body.classList) {
          document.body.classList.toggle('animations-paused', paused);
        }
        pauseBtn.setAttribute('aria-label', paused ? 'Play animations' : 'Pause animations');
        if (pauseLabel) pauseLabel.textContent = paused ? 'Play' : 'Pause';
        notifyMotionState();
      });
    }

    function activate(view, moveFocus) {
      if (view === currentView && !moveFocus) return;
      currentView = view;
      for (const tab of tabs) {
        const isMatch = tab.getAttribute('data-showcase-tab') === view;
        tab.classList.toggle('active', isMatch);
        tab.setAttribute('aria-selected', isMatch ? 'true' : 'false');
        tab.setAttribute('tabindex', isMatch ? '0' : '-1');
        if (isMatch && moveFocus) {
          tab.focus();
        }
      }
      for (const panel of panels) {
        const isMatch = panel.getAttribute('data-showcase-panel') === view;
        panel.classList.toggle('active', isMatch);
        if (isMatch) {
          panel.removeAttribute('hidden');
        } else {
          panel.setAttribute('hidden', '');
        }
      }
      for (const card of previewCards) {
        const isMatch = card.getAttribute('data-showcase-target') === view;
        card.classList.toggle('active', isMatch);
        card.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
      }
      startActivePanel(view);
    }

    for (let i = 0; i < tabs.length; i++) {
      const tab = tabs[i];
      tab.addEventListener('click', () => {
        const view = tab.getAttribute('data-showcase-tab');
        if (view) activate(view, false);
      });
      tab.addEventListener('keydown', (e) => {
        let nextIdx = null;
        if (e.key === 'ArrowRight') nextIdx = (i + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') nextIdx = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabs.length - 1;
        if (nextIdx !== null) {
          e.preventDefault();
          const nextView = tabs[nextIdx].getAttribute('data-showcase-tab');
          if (nextView) activate(nextView, true);
        }
      });
    }

    const stageEl = root.querySelector('.showcase-stage');
    for (const card of previewCards) {
      card.addEventListener('click', () => {
        const view = card.getAttribute('data-showcase-target');
        if (!view) return;
        activate(view, false);
        if (stageEl && typeof stageEl.getBoundingClientRect === 'function' && typeof stageEl.scrollIntoView === 'function') {
          const rect = stageEl.getBoundingClientRect();
          if (rect.top < 64 || rect.bottom < 120) {
            stageEl.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
          }
        }
      });
    }

    if (typeof IntersectionObserver !== 'undefined') {
      const showcaseObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const nextInView = Boolean(entry.isIntersecting);
            if (nextInView !== inView) {
              inView = nextInView;
              if (inView) {
                startActivePanel(currentView);
              } else {
                clearPanelTimers();
              }
            }
          }
        },
        { rootMargin: '120px 0px' },
      );
      showcaseObserver.observe(root);
    }

    if (typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          clearPanelTimers();
        } else {
          startActivePanel(currentView);
        }
      });
    }

    motionStateListeners.push(() => {
      startActivePanel(currentView);
    });

    startActivePanel(currentView);
  }
  initProductShowcase();

  function trackVisibility(canvasId) {
    const state = { visible: true };
    const el = document.getElementById(canvasId);
    if (!el || typeof IntersectionObserver === 'undefined') return state;
    state.visible = false;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          state.visible = entry.isIntersecting;
        }
      },
      { rootMargin: '240px 0px' },
    );
    observer.observe(el);
    return state;
  }

  const pointer = {
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
    down: false,
    dragX: 0,
    dragY: 0,
    lastX: 0,
    lastY: 0,
  };

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    return p;
  }

  /* =========================================================================
     1. HERO FULL-BLEED WEBGL SHADER: NETRUNNER ICE PERSPECTIVE GRID & SIGNALS
     ========================================================================= */
  const isLight2Theme = Boolean(
    document.body && document.body.classList && document.body.classList.contains('theme-light2'),
  );

  function initHeroShader() {
    const canvas = document.getElementById('hero-gl');
    if (!canvas) return null;
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const vs = `
      attribute vec2 a_pos;
      void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
    `;

    const fs = isLight2Theme
      ? `
      precision highp float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform vec2 u_mouse;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = u_mouse * 0.14;
        vec3 col = vec3(0.968, 0.972, 0.980);

        float horizon = -0.06 - m.y * 0.25;
        float dH = abs(uv.y - horizon);
        col = mix(col, vec3(0.88, 0.92, 0.94), exp(-dH * 7.0) * 0.45);

        if (uv.y < horizon) {
          float depth = 1.0 / max(horizon - uv.y, 0.015);
          vec2 gp = vec2((uv.x + m.x * 0.6) * depth * 0.68, depth * 0.62 + u_time * 1.15);
          float n = noise(gp * 0.45) * 0.5 + noise(gp * 1.1 - u_time * 0.2) * 0.25;
          gp.y += n * 0.35;

          vec2 cell = abs(fract(gp - 0.5) - 0.5) / max(vec2(0.018 * depth * 0.14), vec2(0.008));
          float line = 1.0 - min(min(cell.x, cell.y), 1.0);
          float fade = exp(-depth * 0.13);

          vec2 id = floor(gp);
          float lane = step(0.86, hash(vec2(id.x, 7.3)));
          float pulse = pow(fract(gp.y * 0.14 - u_time * (0.45 + hash(vec2(id.x, 2.1)) * 0.6)), 8.0);

          vec3 gridCol = mix(vec3(0.42, 0.46, 0.52), vec3(0.055, 0.455, 0.565), lane * 0.85);
          col = mix(col, gridCol, clamp(line * fade * (0.34 + 0.45 * lane * pulse), 0.0, 0.65));
          col = mix(col, vec3(0.706, 0.325, 0.035), clamp(lane * pulse * fade * 0.22, 0.0, 0.30));
        } else {
          vec2 sp = uv * 12.0 + vec2(u_time * 0.06, 0.0) + m * 2.0;
          vec2 sid = floor(sp);
          vec2 sf = fract(sp) - 0.5;
          float rnd = hash(sid);
          if (rnd > 0.88) {
            vec2 off = vec2(hash(sid + 13.1), hash(sid + 29.7)) - 0.5;
            float dist = length(sf - off * 0.55);
            float twinkle = 0.55 + 0.45 * sin(u_time * (1.8 + rnd * 3.0) + rnd * 20.0);
            vec3 starCol = rnd > 0.95 ? vec3(0.706, 0.325, 0.035) : vec3(0.28, 0.33, 0.40);
            col = mix(col, starCol, (1.0 - smoothstep(0.0, 0.07, dist)) * twinkle * 0.35);
          }
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `
      : `
      precision highp float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform vec2 u_mouse;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = u_mouse * 0.14;
        vec3 col = vec3(0.016, 0.024, 0.042);

        // Horizon glow (Netrunner cyan + Cryptonomicon phosphor amber)
        float horizon = -0.06 - m.y * 0.25;
        float dH = abs(uv.y - horizon);
        col += vec3(0.04, 0.22, 0.30) * exp(-dH * 7.0) * 0.65;
        col += vec3(0.32, 0.16, 0.02) * exp(-length(uv - vec2(0.45 + m.x * 0.5, horizon + 0.08)) * 3.0) * 0.55;

        // Perspective data terrain grid below horizon
        if (uv.y < horizon) {
          float depth = 1.0 / max(horizon - uv.y, 0.015);
          vec2 gp = vec2((uv.x + m.x * 0.6) * depth * 0.68, depth * 0.62 + u_time * 1.15);

          // Subtle topological elevation wave
          float n = noise(gp * 0.45) * 0.5 + noise(gp * 1.1 - u_time * 0.2) * 0.25;
          gp.y += n * 0.35;

          vec2 cell = abs(fract(gp - 0.5) - 0.5) / max(vec2(0.018 * depth * 0.14), vec2(0.008));
          float line = 1.0 - min(min(cell.x, cell.y), 1.0);
          float fade = exp(-depth * 0.13);

          // Pulsing cryptographic packets traveling along lanes
          vec2 id = floor(gp);
          float lane = step(0.84, hash(vec2(id.x, 7.3)));
          float pulse = pow(fract(gp.y * 0.14 - u_time * (0.45 + hash(vec2(id.x, 2.1)) * 0.6)), 8.0);

          vec3 gridCol = mix(vec3(0.08, 0.68, 0.85), vec3(0.96, 0.62, 0.05), lane * 0.85);
          col += gridCol * line * fade * (0.42 + 0.75 * lane * pulse);
          col += vec3(0.98, 0.72, 0.18) * lane * pulse * fade * 0.24;
        } else {
          // Upper encrypted starfield / orbital telemetry nodes
          vec2 sp = uv * 12.0 + vec2(u_time * 0.06, 0.0) + m * 2.0;
          vec2 sid = floor(sp);
          vec2 sf = fract(sp) - 0.5;
          float rnd = hash(sid);
          if (rnd > 0.86) {
            vec2 off = vec2(hash(sid + 13.1), hash(sid + 29.7)) - 0.5;
            float dist = length(sf - off * 0.55);
            float twinkle = 0.55 + 0.45 * sin(u_time * (1.8 + rnd * 3.0) + rnd * 20.0);
            vec3 starCol = rnd > 0.94 ? vec3(0.98, 0.72, 0.20) : vec3(0.22, 0.85, 0.96);
            col += starCol * smoothstep(0.075, 0.0, dist) * twinkle * 0.8;
          }
        }

        // Subtle radar sweep
        float sweep = exp(-abs(uv.x - sin(u_time * 0.32) * 1.15) * 18.0);
        col += vec3(0.08, 0.45, 0.55) * sweep * 0.08;

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const prog = createProgram(gl, vs, fs);
    if (!prog) return null;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(prog, 'a_pos');
    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uMouse = gl.getUniformLocation(prog, 'u_mouse');

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    return function render(t) {
      resize();
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform2f(uMouse, pointer.x, pointer.y);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };
  }

  /* =========================================================================
     2. ANIMATED 3D WEBGL TRANSITION (STATIC SILOED APPS -> ORBITAL PERSONAL SERVER)
     ========================================================================= */
  function initCore3D() {
    const canvas = document.getElementById('core-gl');
    const labelRoot = document.getElementById('topo-labels');
    if (!canvas || !labelRoot) return null;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true });
    if (!gl) return null;

    const capText = document.getElementById('topo-cap-text');
    const topoBadge = document.getElementById('topo-badge');
    const phaseEl = document.getElementById('topo-phase');
    const phaseText = document.getElementById('topo-phase-text');
    const fillEl = document.getElementById('topo-fill');
    const hintEl = document.getElementById('topo-hint');
    const replayBtn = document.getElementById('topo-replay');

    const CYCLE_SEC = 14.0;
    let cycleTime = prefersReduced ? 8.5 : 0.0;
    let lastFrameT = null;
    let lastPhase = '';

    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        cycleTime = prefersReduced ? 8.5 : 0.0;
        pointer.dragX = 0;
        pointer.dragY = 0;
        scheduleFrame();
      });
    }

    canvas.addEventListener('pointerdown', (e) => {
      pointer.down = true;
      pointer.lastX = e.clientX;
      pointer.lastY = e.clientY;
    });
    window.addEventListener('pointerup', () => {
      pointer.down = false;
    });
    window.addEventListener(
      'pointermove',
      (e) => {
        if (!pointer.down) return;
        pointer.dragX += (e.clientX - pointer.lastX) * 0.008;
        pointer.dragY += (e.clientY - pointer.lastY) * 0.008;
        pointer.lastX = e.clientX;
        pointer.lastY = e.clientY;
        scheduleFrame();
      },
      { passive: true },
    );

    const vs = `
      attribute vec3 a_pos;
      attribute vec3 a_col;
      attribute float a_alpha;
      uniform mat4 u_mvp;
      uniform float u_ptSize;
      varying vec3 v_col;
      varying float v_alpha;
      void main() {
        vec4 p = u_mvp * vec4(a_pos, 1.0);
        gl_Position = p;
        gl_PointSize = u_ptSize * (2.8 / max(p.w, 0.5));
        v_col = a_col;
        float depth = clamp((4.9 - p.w) / 2.8, 0.4, 1.0);
        v_alpha = a_alpha * depth;
      }
    `;

    const fsLine = `
      precision mediump float;
      varying vec3 v_col;
      varying float v_alpha;
      void main() { gl_FragColor = vec4(v_col, v_alpha); }
    `;

    const fsPt = `
      precision mediump float;
      varying vec3 v_col;
      varying float v_alpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(v_col * 1.25, glow * v_alpha);
      }
    `;

    const progLine = createProgram(gl, vs, fsLine);
    const progPt = createProgram(gl, vs, fsPt);
    if (!progLine || !progPt) return null;

    const siloX = [-1.62, -0.54, 0.54, 1.62];

    const nodes = [
      { id: 'server', labelSilo: '', labelOrb: 'Your VM', clsSilo: 'core', clsOrb: 'core', silo: [0, 0, 0], orb: [0, 0, 0], role: 'core' },
      { id: 'chat', labelSilo: 'Chat Cloud', labelOrb: 'Chat', clsSilo: 'silo', clsOrb: 'mod', silo: [siloX[0], 0.56, 0], orb: [-0.88, 0.42, 0.36], role: 'mod' },
      { id: 'mail', labelSilo: 'Mail Cloud', labelOrb: 'Mail & Cal', clsSilo: 'silo', clsOrb: 'mod', silo: [siloX[1], 0.56, 0], orb: [0.88, 0.44, -0.34], role: 'mod' },
      { id: 'notes', labelSilo: 'Docs Cloud', labelOrb: 'Notes & Web', clsSilo: 'silo', clsOrb: 'mod', silo: [siloX[2], 0.56, 0], orb: [-0.82, -0.44, -0.42], role: 'mod' },
      { id: 'media', labelSilo: 'Cloud Drive', labelOrb: 'Photos & Files', clsSilo: 'silo', clsOrb: 'mod', silo: [siloX[3], 0.56, 0], orb: [0.84, -0.44, 0.38], role: 'mod' },
      { id: 'app1', labelSilo: 'Chat App', labelOrb: 'Phone', clsSilo: 'silo', clsOrb: 'edge', silo: [siloX[0], -0.56, 0], orb: [0.0, 1.26, 0.42], role: 'edge' },
      { id: 'app2', labelSilo: 'Mail App', labelOrb: 'Browser', clsSilo: 'silo', clsOrb: 'edge', silo: [siloX[1], -0.56, 0], orb: [-1.42, -0.04, 0.48], role: 'edge' },
      { id: 'app3', labelSilo: 'Notes App', labelOrb: 'Friends', clsSilo: 'silo', clsOrb: 'edge', silo: [siloX[2], -0.56, 0], orb: [1.44, 0.06, 0.36], role: 'edge' },
      { id: 'app4', labelSilo: 'Photos App', labelOrb: 'Open Web', clsSilo: 'silo', clsOrb: 'edge', silo: [siloX[3], -0.56, 0], orb: [0.05, -1.22, -0.44], role: 'edge' },
    ];

    const labelEls = nodes.map((n) => {
      const el = document.createElement('div');
      el.className = 'tlabel ' + n.clsSilo;
      el.textContent = n.labelSilo;
      labelRoot.appendChild(el);
      return el;
    });

    const linePosBuf = gl.createBuffer();
    const lineColBuf = gl.createBuffer();
    const lineAlphaBuf = gl.createBuffer();
    const ptPosBuf = gl.createBuffer();
    const ptColBuf = gl.createBuffer();
    const ptAlphaBuf = gl.createBuffer();

    const octEdges = [];
    const os = 0.34;
    const ov = [
      [os, 0, 0],
      [-os, 0, 0],
      [0, os, 0],
      [0, -os, 0],
      [0, 0, os],
      [0, 0, -os],
    ];
    for (let i = 0; i < ov.length; i++) {
      for (let j = i + 1; j < ov.length; j++) {
        if (Math.hypot(ov[i][0] - ov[j][0], ov[i][1] - ov[j][1], ov[i][2] - ov[j][2]) < os * 1.6) {
          octEdges.push([ov[i], ov[j]]);
        }
      }
    }

    const ringSegs = 64;
    const ringPts = [];
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      ringPts.push([Math.cos(a) * 1.08, Math.sin(a * 2) * 0.12, Math.sin(a) * 1.08]);
    }

    function lerp(a, b, t) {
      return a + (b - a) * t;
    }
    function lerp3(a, b, t) {
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    }
    function smootherstep(edge0, edge1, x) {
      const u = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
      return u * u * u * (u * (u * 6 - 15) + 10);
    }

    function mul4(a, b) {
      const o = new Float32Array(16);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          o[c * 4 + r] =
            a[0 * 4 + r] * b[c * 4 + 0] +
            a[1 * 4 + r] * b[c * 4 + 1] +
            a[2 * 4 + r] * b[c * 4 + 2] +
            a[3 * 4 + r] * b[c * 4 + 3];
        }
      }
      return o;
    }
    function project3(mvp, v, w, h) {
      const x = mvp[0] * v[0] + mvp[4] * v[1] + mvp[8] * v[2] + mvp[12];
      const y = mvp[1] * v[0] + mvp[5] * v[1] + mvp[9] * v[2] + mvp[13];
      const z = mvp[2] * v[0] + mvp[6] * v[1] + mvp[10] * v[2] + mvp[14];
      const pw = mvp[3] * v[0] + mvp[7] * v[1] + mvp[11] * v[2] + mvp[15];
      if (pw <= 0.1) return null;
      return {
        sx: ((x / pw) * 0.5 + 0.5) * w,
        sy: (1 - ((y / pw) * 0.5 + 0.5)) * h,
        z: z / pw,
        w: pw,
      };
    }
    function perspective(fov, aspect, near, far) {
      const f = 1 / Math.tan(fov / 2);
      const nf = 1 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0,
      ]);
    }
    function rotY(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
    }
    function rotX(a) {
      const c = Math.cos(a), s = Math.sin(a);
      return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]);
    }
    function transZ(z) {
      return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1]);
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    }

    function setPhaseUI(phase) {
      if (phase === lastPhase) return;
      lastPhase = phase;
      if (phase === 'silo') {
        if (phaseEl) phaseEl.className = 'topo-phase';
        if (phaseText) phaseText.textContent = '1. Separate platforms';
        if (capText) capText.textContent = 'Chat, mail, notes, and files split across clouds.';
        if (topoBadge) {
          topoBadge.textContent = '4 separate apps';
          topoBadge.className = 'warn';
        }
        if (hintEl) hintEl.textContent = 'Siloed';
      } else if (phase === 'migrating') {
        if (phaseEl) phaseEl.className = 'topo-phase migrating';
        if (phaseText) phaseText.textContent = '2. Moving to one VM';
        if (capText) capText.textContent = 'Everything moves onto one personal virtual machine.';
        if (topoBadge) {
          topoBadge.textContent = 'Consolidating';
          topoBadge.className = 'warn';
        }
        if (hintEl) hintEl.textContent = 'Moving';
      } else {
        if (phaseEl) phaseEl.className = 'topo-phase unified';
        if (phaseText) phaseText.textContent = '3. Your personal VM';
        if (capText) capText.textContent = 'One virtual machine for your apps, private or shared.';
        if (topoBadge) {
          topoBadge.textContent = 'Your VM';
          topoBadge.className = '';
        }
        if (hintEl) hintEl.textContent = 'Drag to rotate';
      }
    }

    return function render(t) {
      resize();
      const dt = lastFrameT === null ? 0.016 : Math.min(0.05, Math.max(0, t - lastFrameT));
      lastFrameT = t;

      if (!prefersReduced && !userPaused && !pointer.down) {
        cycleTime = (cycleTime + dt) % CYCLE_SEC;
      }

      let unified = 0.0;
      let migrationProgress = 0.0;
      if (cycleTime < 3.4) {
        unified = 0.0;
        setPhaseUI('silo');
      } else if (cycleTime < 5.6) {
        migrationProgress = (cycleTime - 3.4) / (5.6 - 3.4);
        unified = smootherstep(0.0, 1.0, migrationProgress);
        setPhaseUI('migrating');
      } else if (cycleTime < 12.2) {
        unified = 1.0;
        setPhaseUI('unified');
      } else {
        unified = 1.0 - smootherstep(12.2, CYCLE_SEC, cycleTime);
        if (unified < 0.25) setPhaseUI('silo');
      }

      const siloAmt = 1.0 - unified;
      if (fillEl) {
        fillEl.style.width = ((cycleTime / CYCLE_SEC) * 100).toFixed(1) + '%';
      }

      const orbitCurve = smootherstep(3.4, 12.2, cycleTime);
      const autoOrbitY = orbitCurve * Math.PI * 2;
      if (!pointer.down && unified < 0.99) {
        pointer.dragX *= Math.pow(0.04, dt);
        pointer.dragY *= Math.pow(0.04, dt);
      }
      const ry = autoOrbitY + (pointer.dragX + pointer.x * 0.25) * unified;
      const rx =
        (0.24 + Math.sin(orbitCurve * Math.PI * 2) * 0.08 + pointer.dragY + pointer.y * 0.16) *
        unified;
      const camZ = lerp(-4.55, -4.3, unified);

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      if (isLight2Theme) {
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      }

      const aspect = canvas.width / Math.max(1, canvas.height);
      const proj = perspective(0.84, aspect, 0.1, 20.0);
      const mvp = mul4(proj, mul4(transZ(camZ), mul4(rotX(rx), rotY(ry))));

      const pos = nodes.map((n, idx) => {
        const p = lerp3(n.silo, n.orb, unified);
        if (idx > 0 && unified > 0.01) {
          p[1] += Math.sin(t * 1.15 + idx * 1.25) * 0.04 * unified;
        }
        return p;
      });

      const linePos = [], lineCol = [], lineAlpha = [];
      const ptPos = [], ptCol = [], ptAlpha = [];

      function addLine(p1, p2, col, a) {
        if (a <= 0.01) return;
        linePos.push(...p1, ...p2);
        lineCol.push(...col, ...col);
        lineAlpha.push(a, a);
      }
      function addPt(p, col, a) {
        if (a <= 0.01) return;
        ptPos.push(...p);
        ptCol.push(...col);
        ptAlpha.push(a);
      }

      const cWall = isLight2Theme ? [0.68, 0.16, 0.18] : [0.88, 0.34, 0.36];
      const cSiloLine = isLight2Theme ? [0.55, 0.20, 0.20] : [0.92, 0.42, 0.34];
      const cAmber = isLight2Theme ? [0.71, 0.33, 0.04] : [0.98, 0.72, 0.16];
      const cCyan = isLight2Theme ? [0.055, 0.455, 0.565] : [0.13, 0.83, 0.93];
      const cOct = isLight2Theme ? [0.09, 0.09, 0.11] : [0.96, 0.65, 0.08];
      const cRing = isLight2Theme ? [0.32, 0.36, 0.42] : [0.13, 0.83, 0.93];
      const cEdge = isLight2Theme ? [0.04, 0.46, 0.34] : [0.08, 0.78, 0.55];

      if (siloAmt > 0.02) {
        const boxHalfW = 0.43;
        const boxTop = 0.96;
        const boxBot = -0.96;
        for (let i = 0; i < 4; i++) {
          const cx = siloX[i];
          const wa = (isLight2Theme ? 0.55 : 0.46) * siloAmt;
          addLine([cx - boxHalfW, boxTop, 0], [cx + boxHalfW, boxTop, 0], cWall, wa);
          addLine([cx + boxHalfW, boxTop, 0], [cx + boxHalfW, boxBot, 0], cWall, wa);
          addLine([cx + boxHalfW, boxBot, 0], [cx - boxHalfW, boxBot, 0], cWall, wa);
          addLine([cx - boxHalfW, boxBot, 0], [cx - boxHalfW, boxTop, 0], cWall, wa);
          addLine(pos[i + 1], pos[i + 5], cSiloLine, 0.65 * siloAmt);
        }
      }

      if (migrationProgress > 0.02 && migrationProgress < 0.98) {
        const migAlpha = Math.sin(migrationProgress * Math.PI);
        for (let i = 0; i < 4; i++) {
          const originSilo = nodes[i + 1].silo;
          addLine(originSilo, [0, 0, 0], cAmber, 0.55 * migAlpha);
          for (let k = 0; k < 3; k++) {
            const u = (migrationProgress * 1.6 + k * 0.28 + i * 0.09) % 1;
            const p = lerp3(originSilo, [0, 0, 0], u);
            p[1] += Math.sin(u * Math.PI) * 0.25;
            addPt(p, k % 2 === 0 ? cAmber : cCyan, 0.98 * migAlpha);
          }
        }
      }

      if (unified > 0.02) {
        for (const [e1, e2] of octEdges) {
          addLine(
            [e1[0] * unified, e1[1] * unified, e1[2] * unified],
            [e2[0] * unified, e2[1] * unified, e2[2] * unified],
            cOct,
            0.92 * unified,
          );
        }
        for (let i = 0; i < ringSegs; i++) {
          addLine(
            [ringPts[i][0] * unified, ringPts[i][1] * unified, ringPts[i][2] * unified],
            [ringPts[i + 1][0] * unified, ringPts[i + 1][1] * unified, ringPts[i + 1][2] * unified],
            cRing,
            (isLight2Theme ? 0.42 : 0.36) * unified,
          );
        }
        for (let i = 1; i <= 4; i++) {
          addLine(pos[0], pos[i], cCyan, 0.72 * unified);
          const u = (t * 0.55 + i * 0.25) % 1;
          addPt(lerp3(pos[0], pos[i], u), cAmber, 0.95 * unified);
        }
        for (let i = 5; i <= 8; i++) {
          addLine(pos[0], pos[i], cEdge, 0.62 * unified);
          const u = (t * 0.44 + i * 0.23) % 1;
          addPt(lerp3(pos[i], pos[0], u), cEdge, 0.95 * unified);
        }
      }

      nodes.forEach((n, idx) => {
        if (n.role === 'core') {
          addPt(pos[idx], [0.98, 0.72, 0.14], unified);
        } else if (n.role === 'mod') {
          addPt(pos[idx], lerp3([0.92, 0.36, 0.38], [0.13, 0.83, 0.93], unified), 0.98);
        } else {
          addPt(pos[idx], lerp3([0.82, 0.42, 0.42], [0.16, 0.88, 0.62], unified), 0.95);
        }
      });

      gl.useProgram(progLine);
      gl.uniformMatrix4fv(gl.getUniformLocation(progLine, 'u_mvp'), false, mvp);
      gl.uniform1f(gl.getUniformLocation(progLine, 'u_ptSize'), 1.0);

      gl.bindBuffer(gl.ARRAY_BUFFER, linePosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(linePos), gl.DYNAMIC_DRAW);
      const lPos = gl.getAttribLocation(progLine, 'a_pos');
      gl.enableVertexAttribArray(lPos);
      gl.vertexAttribPointer(lPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, lineColBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineCol), gl.DYNAMIC_DRAW);
      const lCol = gl.getAttribLocation(progLine, 'a_col');
      gl.enableVertexAttribArray(lCol);
      gl.vertexAttribPointer(lCol, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, lineAlphaBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineAlpha), gl.DYNAMIC_DRAW);
      const lA = gl.getAttribLocation(progLine, 'a_alpha');
      gl.enableVertexAttribArray(lA);
      gl.vertexAttribPointer(lA, 1, gl.FLOAT, false, 0, 0);

      gl.drawArrays(gl.LINES, 0, linePos.length / 3);

      gl.useProgram(progPt);
      gl.uniformMatrix4fv(gl.getUniformLocation(progPt, 'u_mvp'), false, mvp);
      gl.uniform1f(
        gl.getUniformLocation(progPt, 'u_ptSize'),
        11.0 * Math.min(window.devicePixelRatio || 1, 2),
      );

      gl.bindBuffer(gl.ARRAY_BUFFER, ptPosBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptPos), gl.DYNAMIC_DRAW);
      const pPos = gl.getAttribLocation(progPt, 'a_pos');
      gl.enableVertexAttribArray(pPos);
      gl.vertexAttribPointer(pPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, ptColBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptCol), gl.DYNAMIC_DRAW);
      const pCol = gl.getAttribLocation(progPt, 'a_col');
      gl.enableVertexAttribArray(pCol);
      gl.vertexAttribPointer(pCol, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, ptAlphaBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(ptAlpha), gl.DYNAMIC_DRAW);
      const pA = gl.getAttribLocation(progPt, 'a_alpha');
      gl.enableVertexAttribArray(pA);
      gl.vertexAttribPointer(pA, 1, gl.FLOAT, false, 0, 0);

      gl.drawArrays(gl.POINTS, 0, ptPos.length / 3);

      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      const isOrb = unified > 0.5;
      const swapFade = Math.min(1, Math.abs(unified - 0.5) * 5.0);
      nodes.forEach((n, idx) => {
        const el = labelEls[idx];
        if (n.role === 'core') {
          el.textContent = n.labelOrb;
          el.className = 'tlabel core';
          el.style.opacity = String(Math.max(0, Math.min(1, unified * 1.4 - 0.2)));
        } else {
          el.textContent = isOrb ? n.labelOrb : n.labelSilo;
          el.className = 'tlabel ' + (isOrb ? n.clsOrb : n.clsSilo);
          el.style.opacity = (0.96 * swapFade).toFixed(3);
        }
        const pr = project3(mvp, pos[idx], cw, ch);
        if (!pr) {
          el.style.opacity = '0';
          return;
        }
        el.style.left = pr.sx.toFixed(1) + 'px';
        const yOffset = n.role === 'edge' ? lerp(18, -16, unified) : -16;
        el.style.top = (pr.sy + yOffset).toFixed(1) + 'px';
      });
    };
  }

  /* =========================================================================
     3. CRYPTONOMICON CIPHER LATTICE SHADER (SOVEREIGNTY SECTION BACKGROUND)
     ========================================================================= */
  function initCipherShader() {
    const canvas = document.getElementById('cipher-gl');
    if (!canvas) return null;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false });
    if (!gl) return null;

    const vs = `attribute vec2 a_pos; void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }`;
    const fs = isLight2Theme
      ? `
      precision mediump float;
      uniform vec2 u_res;
      uniform float u_time;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453);
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_res;
        vec3 col = vec3(0.985, 0.987, 0.991);

        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          float y = 0.24 + fi * 0.17
            + sin(uv.x * (5.0 + fi * 2.1) + u_time * (0.55 + fi * 0.18)) * 0.045
            + cos(uv.x * (11.0 - fi * 1.4) - u_time * 0.35) * 0.02;
          float d = abs(uv.y - y);
          vec3 c = mod(fi, 2.0) < 0.5 ? vec3(0.28, 0.32, 0.38) : vec3(0.055, 0.455, 0.565);
          col = mix(col, c, exp(-d * 68.0) * 0.28);
        }

        vec2 grid = floor(uv * vec2(48.0, 22.0));
        float stepT = floor(u_time * 2.2);
        float bit = step(0.96, hash(grid + stepT * 0.13));
        col = mix(col, vec3(0.18, 0.22, 0.28), bit * 0.16);

        gl_FragColor = vec4(col, 1.0);
      }
    `
      : `
      precision mediump float;
      uniform vec2 u_res;
      uniform float u_time;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453);
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_res;
        vec3 col = vec3(0.0);

        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          float y = 0.24 + fi * 0.17
            + sin(uv.x * (5.0 + fi * 2.1) + u_time * (0.55 + fi * 0.18)) * 0.045
            + cos(uv.x * (11.0 - fi * 1.4) - u_time * 0.35) * 0.02;
          float d = abs(uv.y - y);
          vec3 c = mod(fi, 2.0) < 0.5 ? vec3(0.09, 0.74, 0.88) : vec3(0.95, 0.60, 0.06);
          col += c * exp(-d * 68.0) * 0.38;
        }

        vec2 grid = floor(uv * vec2(48.0, 22.0));
        float stepT = floor(u_time * 2.2);
        float bit = step(0.955, hash(grid + stepT * 0.13));
        col += vec3(0.12, 0.78, 0.90) * bit * 0.18;

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const prog = createProgram(gl, vs, fs);
    if (!prog) return null;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const loc = gl.getAttribLocation(prog, 'a_pos');
    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTime = gl.getUniformLocation(prog, 'u_time');

    return function render(t) {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };
  }

  const rHero = initHeroShader();
  const rCore = initCore3D();
  const rCipher = initCipherShader();
  const visHero = trackVisibility('hero-gl');
  const visCore = trackVisibility('core-gl');
  const visCipher = trackVisibility('cipher-gl');

  const start = performance.now();
  let rafId = 0;
  function frame(now) {
    rafId = 0;
    const motionStopped = prefersReduced || userPaused;
    const t = motionStopped ? 1.2 : (now - start) * 0.001;
    pointer.x += (pointer.tx - pointer.x) * 0.06;
    pointer.y += (pointer.ty - pointer.y) * 0.06;
    if (rHero && (motionStopped || visHero.visible)) rHero(t);
    if (rCore && (motionStopped || visCore.visible)) rCore(t);
    if (rCipher && (motionStopped || visCipher.visible)) rCipher(t);
    if (!motionStopped) {
      rafId = requestAnimationFrame(frame);
    }
  }
  function scheduleFrame() {
    if (!rafId && (rHero || rCore || rCipher)) {
      rafId = requestAnimationFrame(frame);
    }
  }
  if (rHero || rCore || rCipher) {
    window.addEventListener(
      'pointermove',
      (e) => {
        pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
        pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
      },
      { passive: true },
    );
    motionStateListeners.push(() => {
      scheduleFrame();
    });
    window.addEventListener('resize', scheduleFrame, { passive: true });
    scheduleFrame();
  }
})();
