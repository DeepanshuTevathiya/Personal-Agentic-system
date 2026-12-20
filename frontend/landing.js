(() => {
  const gate = document.querySelector("#auth-gate");
  if (!gate) return;

  const SCENARIO_ORDER = ["sleep", "workout", "task", "summary"];
  const SCENARIOS = {
    sleep: {
      prompt: "I slept 7.5 hours last night, good quality",
      action: "Sleep logged",
      rows: [
        ["Item", "Sleep"],
        ["Duration", "7.5 hours"],
        ["Quality", "Good"],
        ["Day", "Example · Mon"],
      ],
      summaryLine: "1 workout, 2 tasks done",
      stats: { workouts: 1, sleep: 1, tasks: 2 },
      days: [true, false, false, false, false, false, false],
    },
    workout: {
      prompt: "Ran 2 km this morning",
      action: "Workout logged",
      rows: [
        ["Item", "Workout"],
        ["Activity", "Running · 2 km"],
        ["Domain", "Health"],
        ["Day", "Example · Tue"],
      ],
      summaryLine: "2 workouts, 2 tasks done",
      stats: { workouts: 2, sleep: 2, tasks: 2 },
      days: [true, true, true, false, false, false, false],
    },
    task: {
      prompt: "Add task: Finish report, high priority, due today",
      action: "Task added",
      rows: [
        ["Item", "Task"],
        ["Title", "Finish report"],
        ["Priority", "High · Due today"],
        ["Domain", "Productivity"],
      ],
      summaryLine: "2 workouts, 4 tasks done",
      stats: { workouts: 2, sleep: 3, tasks: 4 },
      days: [true, true, true, true, false, false, false],
    },
    summary: {
      prompt: "How did my week go?",
      action: "Weekly summary",
      note: "3 workouts logged, 5 nights of sleep tracked, and 6 tasks completed. Task output stayed steadier on days with 7+ hours of sleep.",
      rows: [
        ["Workouts", "3 sessions"],
        ["Sleep", "5 nights logged"],
        ["Tasks done", "6 completed"],
      ],
      summaryLine: "3 workouts, 6 tasks done",
      stats: { workouts: 3, sleep: 5, tasks: 6 },
      days: [true, true, false, true, true, false, true],
    },
  };

  const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const demoStage = document.querySelector("#demo-stage");
  const demoTabs = Array.from(document.querySelectorAll("[data-demo-tab]"));
  const playbackBtn = document.querySelector("#demo-playback-btn");
  const playbackLabel = document.querySelector("#demo-playback-label");
  const statusBadge = document.querySelector("#demo-status-badge");
  const chatState = document.querySelector("#demo-chat-state");
  const userTextEl = document.querySelector("#demo-user-text");
  const composeLineEl = document.querySelector("#demo-compose-line");
  const typingRowEl = document.querySelector("#demo-typing-row");
  const replyMsgEl = document.querySelector("#demo-reply-msg");
  const replyCardEl = document.querySelector("#demo-reply-card");
  const summaryLineEl = document.querySelector("#demo-week-summary");
  const statWorkoutsEl = document.querySelector("#demo-stat-workouts");
  const statSleepEl = document.querySelector("#demo-stat-sleep");
  const statTasksEl = document.querySelector("#demo-stat-tasks");
  const stripCountEl = document.querySelector("#demo-strip-count");
  const weekDotEls = Array.from(document.querySelectorAll("#demo-week-dots .day-dot"));

  let scenarioIndex = 0;
  let manualPaused = false;
  let hoverPaused = false;
  let demoInView = true;
  let autoplayActive = false;
  let currentStats = { workouts: 1, sleep: 1, tasks: 2 };
  let timers = [];
  let countRafId = null;

  function prefersReducedMotion() {
    return reduceMotionQuery.matches;
  }

  function isGateVisible() {
    return !gate.classList.contains("is-hidden") && !document.hidden;
  }

  function clearScenarioTimers() {
    while (timers.length) clearTimeout(timers.pop());
    if (countRafId) {
      cancelAnimationFrame(countRafId);
      countRafId = null;
    }
  }

  function scheduleStep(fn, delay) {
    const id = window.setTimeout(() => {
      timers = timers.filter(t => t !== id);
      fn();
    }, delay);
    timers.push(id);
  }

  function renderReplyHtml(scenario) {
    const rowsHtml = scenario.rows
      .map(([k, v]) => `<div class="demo-reply-row"><span>${k}</span><strong>${v}</strong></div>`)
      .join("");
    const noteHtml = scenario.note ? `<p class="demo-reply-note">${scenario.note}</p>` : "";
    return `<div class="demo-reply-action">${scenario.action}</div>${noteHtml}<div class="demo-reply-rows">${rowsHtml}</div>`;
  }

  function applyWeekStats(targetStats, scenario) {
    const activeCount = scenario.days.filter(Boolean).length;
    if (summaryLineEl) summaryLineEl.textContent = scenario.summaryLine;
    if (stripCountEl) stripCountEl.textContent = `${activeCount}/7 days`;
    weekDotEls.forEach((dot, idx) => {
      dot.classList.toggle("has-log", Boolean(scenario.days[idx]));
    });

    if (prefersReducedMotion()) {
      currentStats = { ...targetStats };
      if (statWorkoutsEl) statWorkoutsEl.textContent = String(targetStats.workouts);
      if (statSleepEl) statSleepEl.textContent = String(targetStats.sleep);
      if (statTasksEl) statTasksEl.textContent = String(targetStats.tasks);
      return;
    }

    const startStats = { ...currentStats };
    const duration = 380;
    const startTime = performance.now();

    function stepCount(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const w = Math.round(startStats.workouts + (targetStats.workouts - startStats.workouts) * eased);
      const s = Math.round(startStats.sleep + (targetStats.sleep - startStats.sleep) * eased);
      const t = Math.round(startStats.tasks + (targetStats.tasks - startStats.tasks) * eased);
      if (statWorkoutsEl) statWorkoutsEl.textContent = String(w);
      if (statSleepEl) statSleepEl.textContent = String(s);
      if (statTasksEl) statTasksEl.textContent = String(t);
      if (progress < 1) {
        countRafId = requestAnimationFrame(stepCount);
      } else {
        currentStats = { ...targetStats };
        countRafId = null;
      }
    }

    if (countRafId) cancelAnimationFrame(countRafId);
    countRafId = requestAnimationFrame(stepCount);
  }

  function syncDemoTabs(activeKey) {
    demoTabs.forEach(tab => {
      const active = tab.dataset.demoTab === activeKey;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
  }

  function updatePlaybackIndicators() {
    const paused = manualPaused || hoverPaused || !demoInView || !isGateVisible() || prefersReducedMotion();
    gate.classList.toggle("animations-paused", !isGateVisible() || prefersReducedMotion());
    playbackBtn?.classList.toggle("is-paused", manualPaused || hoverPaused || prefersReducedMotion());

    if (prefersReducedMotion()) {
      if (playbackLabel) playbackLabel.textContent = "Static example";
      if (statusBadge) statusBadge.textContent = "Static example";
      return;
    }

    if (manualPaused) {
      if (playbackLabel) playbackLabel.textContent = "Paused · Resume";
      if (statusBadge) statusBadge.textContent = "Paused";
    } else if (hoverPaused) {
      if (playbackLabel) playbackLabel.textContent = "Live example · Paused";
      if (statusBadge) statusBadge.textContent = "Paused";
    } else {
      if (playbackLabel) playbackLabel.textContent = paused ? "Live example · Paused" : "Live example";
      if (statusBadge) statusBadge.textContent = "Live example";
    }
  }

  function renderScenarioStatic(key) {
    const scenario = SCENARIOS[key] || SCENARIOS.summary;
    clearScenarioTimers();
    syncDemoTabs(key);
    if (userTextEl) userTextEl.textContent = scenario.prompt;
    if (composeLineEl) composeLineEl.textContent = scenario.prompt;
    typingRowEl?.classList.add("is-hidden");
    if (replyCardEl) replyCardEl.innerHTML = renderReplyHtml(scenario);
    replyMsgEl?.classList.remove("is-hidden", "is-entering");
    if (chatState) chatState.textContent = "Updated";
    applyWeekStats(scenario.stats, scenario);
  }

  function playScenario(key, autoAdvance = false) {
    const scenario = SCENARIOS[key];
    if (!scenario) return;
    scenarioIndex = Math.max(0, SCENARIO_ORDER.indexOf(key));
    syncDemoTabs(key);
    clearScenarioTimers();

    if (prefersReducedMotion() || !isGateVisible()) {
      renderScenarioStatic(key);
      return;
    }

    // Step 1: Type prompt into bubble and preview input
    const fullText = scenario.prompt;
    const totalTypeMs = 680;
    const steps = 18;
    const stepMs = Math.round(totalTypeMs / steps);

    if (chatState) chatState.textContent = "Typing...";
    if (userTextEl) userTextEl.textContent = "";
    if (composeLineEl) composeLineEl.textContent = "";
    typingRowEl?.classList.add("is-hidden");
    replyMsgEl?.classList.add("is-hidden");

    for (let step = 1; step <= steps; step += 1) {
      scheduleStep(() => {
        const count = Math.ceil((step / steps) * fullText.length);
        const partial = fullText.slice(0, count);
        if (userTextEl) userTextEl.textContent = partial;
        if (composeLineEl) composeLineEl.textContent = partial;
      }, step * stepMs);
    }

    // Step 2: Brief typing indicator
    scheduleStep(() => {
      if (chatState) chatState.textContent = "Logging...";
      typingRowEl?.classList.remove("is-hidden");
    }, totalTypeMs + 80);

    // Step 3: Show reply card + count up This week stats (~1.15s in)
    scheduleStep(() => {
      typingRowEl?.classList.add("is-hidden");
      if (replyCardEl) replyCardEl.innerHTML = renderReplyHtml(scenario);
      if (replyMsgEl) {
        replyMsgEl.classList.remove("is-hidden");
        replyMsgEl.classList.remove("is-entering");
        void replyMsgEl.offsetWidth;
        replyMsgEl.classList.add("is-entering");
      }
      if (chatState) chatState.textContent = "Updated";
      applyWeekStats(scenario.stats, scenario);
    }, totalTypeMs + 480);

    // Step 4: Advance after ~3s per scenario (~12s full 4-step loop)
    if (autoAdvance) {
      scheduleStep(() => {
        if (manualPaused || hoverPaused || !demoInView || !isGateVisible() || prefersReducedMotion()) return;
        const nextIdx = (scenarioIndex + 1) % SCENARIO_ORDER.length;
        playScenario(SCENARIO_ORDER[nextIdx], true);
      }, 3000);
    }
  }

  function startAutoplayFromCurrent() {
    if (prefersReducedMotion() || !isGateVisible() || !demoInView || manualPaused || hoverPaused) {
      autoplayActive = false;
      updatePlaybackIndicators();
      return;
    }
    if (autoplayActive) return;
    autoplayActive = true;
    updatePlaybackIndicators();
    playScenario(SCENARIO_ORDER[scenarioIndex], true);
  }

  function pauseAutoplayTimersOnly() {
    autoplayActive = false;
    clearScenarioTimers();
    updatePlaybackIndicators();
  }

  // Scenario tab clicks & keyboard arrow navigation
  demoTabs.forEach((tab, index) => {
    tab.addEventListener("click", () => {
      manualPaused = true;
      autoplayActive = false;
      updatePlaybackIndicators();
      playScenario(tab.dataset.demoTab, false);
    });
    tab.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const next = demoTabs[(index + (event.key === "ArrowRight" ? 1 : -1) + demoTabs.length) % demoTabs.length];
      next.focus();
      manualPaused = true;
      autoplayActive = false;
      updatePlaybackIndicators();
      playScenario(next.dataset.demoTab, false);
    });
  });

  // Explicit playback toggle button
  playbackBtn?.addEventListener("click", () => {
    if (prefersReducedMotion()) return;
    if (manualPaused) {
      manualPaused = false;
      hoverPaused = false;
      autoplayActive = false;
      scenarioIndex = (scenarioIndex + 1) % SCENARIO_ORDER.length;
      startAutoplayFromCurrent();
    } else {
      manualPaused = true;
      pauseAutoplayTimersOnly();
      renderScenarioStatic(SCENARIO_ORDER[scenarioIndex]);
    }
  });

  // Hover pauses autoplay; leaving resumes (unless user manually locked onto a tab)
  demoStage?.addEventListener("mouseenter", () => {
    if (prefersReducedMotion() || manualPaused) return;
    hoverPaused = true;
    autoplayActive = false;
    clearScenarioTimers();
    renderScenarioStatic(SCENARIO_ORDER[scenarioIndex]);
    updatePlaybackIndicators();
  });

  demoStage?.addEventListener("mouseleave", () => {
    if (!hoverPaused) return;
    hoverPaused = false;
    updatePlaybackIndicators();
    if (!manualPaused && isGateVisible() && demoInView && !prefersReducedMotion()) {
      autoplayActive = true;
      scheduleStep(() => {
        if (manualPaused || hoverPaused || !demoInView || !isGateVisible()) {
          autoplayActive = false;
          return;
        }
        const nextIdx = (scenarioIndex + 1) % SCENARIO_ORDER.length;
        playScenario(SCENARIO_ORDER[nextIdx], true);
      }, 900);
    }
  });

  // What you can track card click-to-preview
  document.querySelectorAll("[data-track-example]").forEach(btn => {
    btn.addEventListener("click", () => {
      const group = btn.dataset.trackGroup;
      const example = btn.dataset.trackExample;
      const card = btn.closest(".track-card");
      card?.querySelectorAll("[data-track-example]").forEach(sibling => {
        const active = sibling === btn;
        sibling.classList.toggle("active", active);
        sibling.setAttribute("aria-pressed", String(active));
      });
      const target = document.querySelector(`#track-preview-${group}`);
      if (target) {
        target.textContent = `“${example}”`;
        target.parentElement?.classList.remove("is-updated");
        void target.offsetWidth;
        target.parentElement?.classList.add("is-updated");
      }
    });
  });

  // FAQ accordion
  const faqTriggers = Array.from(document.querySelectorAll(".faq-trigger"));
  faqTriggers.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      const panelId = btn.getAttribute("aria-controls");
      const panel = panelId ? document.getElementById(panelId) : null;
      const expanded = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!expanded));
      if (panel) panel.hidden = expanded;
    });
    btn.addEventListener("keydown", event => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const next = faqTriggers[(idx + (event.key === "ArrowDown" ? 1 : -1) + faqTriggers.length) % faqTriggers.length];
      next.focus();
    });
  });

  // Scroll back to auth card and focus email helper
  function scrollToAuthAndFocus(mode) {
    window.setNexusAuthMode?.(mode);
    const authCard = document.querySelector("#auth-card");
    const emailInput = document.querySelector("#auth-email");
    authCard?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "center",
    });
    window.setTimeout(() => {
      emailInput?.focus({ preventScroll: true });
    }, prefersReducedMotion() ? 20 : 350);
  }

  document.querySelector("#cta-signup-btn")?.addEventListener("click", () => scrollToAuthAndFocus("signup"));
  document.querySelectorAll("[data-footer-auth]").forEach(link => {
    link.addEventListener("click", event => {
      event.preventDefault();
      scrollToAuthAndFocus(link.dataset.footerAuth || "signin");
    });
  });

  // IntersectionObservers: pause offscreen animations & trigger scroll-draw line
  if ("IntersectionObserver" in window) {
    if (demoStage) {
      const demoObserver = new IntersectionObserver(entries => {
        const entry = entries[0];
        if (!entry) return;
        demoInView = entry.isIntersecting;
        demoStage.classList.toggle("is-inview", demoInView);
        if (demoInView && !manualPaused && !hoverPaused && isGateVisible() && !prefersReducedMotion()) {
          startAutoplayFromCurrent();
        } else if (!demoInView) {
          pauseAutoplayTimersOnly();
        }
      }, { threshold: 0.15 });
      demoObserver.observe(demoStage);
    }

    const hiwSection = document.querySelector("#landing-how-it-works");
    if (hiwSection) {
      const hiwObserver = new IntersectionObserver(entries => {
        if (entries[0]?.isIntersecting) {
          hiwSection.classList.add("is-revealed");
          hiwObserver.disconnect();
        }
      }, { threshold: 0.22 });
      hiwObserver.observe(hiwSection);
    }

    const marqueeSection = document.querySelector("#landing-marquee");
    if (marqueeSection) {
      const marqueeObserver = new IntersectionObserver(entries => {
        marqueeSection.classList.toggle("is-inview", Boolean(entries[0]?.isIntersecting));
      }, { threshold: 0.05 });
      marqueeObserver.observe(marqueeSection);
    }

    const heroSplit = document.querySelector(".landing-hero-split");
    if (heroSplit) {
      const ambientObserver = new IntersectionObserver(entries => {
        gate.classList.toggle("ambient-inview", Boolean(entries[0]?.isIntersecting));
      }, { threshold: 0.05 });
      ambientObserver.observe(heroSplit);
    }
  } else {
    document.querySelector("#landing-how-it-works")?.classList.add("is-revealed");
    document.querySelector("#landing-marquee")?.classList.add("is-inview");
    gate.classList.add("ambient-inview");
    demoStage?.classList.add("is-inview");
  }

  function syncVisibility() {
    updatePlaybackIndicators();
    if (!isGateVisible()) {
      autoplayActive = false;
      clearScenarioTimers();
      return;
    }
    if (prefersReducedMotion()) {
      autoplayActive = false;
      renderScenarioStatic("summary");
      return;
    }
    if (!manualPaused && !hoverPaused && demoInView) {
      startAutoplayFromCurrent();
    }
  }

  document.addEventListener("visibilitychange", syncVisibility);
  reduceMotionQuery.addEventListener?.("change", syncVisibility);

  /* ========================================================================
     CINEMATIC ADDITIVE ANIMATIONS (Hero Tilt, Showcase Loop, Scroll Story,
     Week Chart, Spotlight Cards, Magnetic CTA & Section Reveals)
     ======================================================================== */
  const desktopPointerQuery = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 768px)");

  // 1. Hero Entrance & Subtle Mouse Parallax (Desktop only, Auth Card untouched)
  const heroSplitEl = document.querySelector(".landing-hero-split");
  const demoWindowEl = document.querySelector(".demo-window");
  let parallaxCurrent = { x: 0, y: 0 };
  let parallaxTarget = { x: 0, y: 0 };
  let parallaxRaf = null;

  function renderParallaxFrame() {
    parallaxCurrent.x += (parallaxTarget.x - parallaxCurrent.x) * 0.14;
    parallaxCurrent.y += (parallaxTarget.y - parallaxCurrent.y) * 0.14;
    if (demoStage) {
      demoStage.style.setProperty("--tilt-y", `${(parallaxCurrent.x * 1.6).toFixed(3)}deg`);
      demoStage.style.setProperty("--tilt-x", `${(-parallaxCurrent.y * 1.4).toFixed(3)}deg`);
      demoStage.style.setProperty("--shift-x", `${(parallaxCurrent.x * 4).toFixed(2)}px`);
      demoStage.style.setProperty("--shift-y", `${(parallaxCurrent.y * 3).toFixed(2)}px`);
      demoStage.style.setProperty("--chip-px", `${(-parallaxCurrent.x * 6).toFixed(2)}px`);
      demoStage.style.setProperty("--chip-py", `${(-parallaxCurrent.y * 5).toFixed(2)}px`);
    }
    if (Math.abs(parallaxTarget.x - parallaxCurrent.x) > 0.002 || Math.abs(parallaxTarget.y - parallaxCurrent.y) > 0.002) {
      parallaxRaf = requestAnimationFrame(renderParallaxFrame);
    } else {
      parallaxRaf = null;
    }
  }

  function scheduleParallaxFrame() {
    if (!parallaxRaf && desktopPointerQuery.matches && !prefersReducedMotion() && isGateVisible()) {
      parallaxRaf = requestAnimationFrame(renderParallaxFrame);
    }
  }

  if (!prefersReducedMotion() && isGateVisible()) {
    document.documentElement.classList.add("hero-motion-ready");
    window.setTimeout(() => {
      if (desktopPointerQuery.matches && !prefersReducedMotion()) {
        demoStage?.classList.add("parallax-enabled");
      }
    }, 1050);
  }

  heroSplitEl?.addEventListener("pointermove", event => {
    if (!desktopPointerQuery.matches || prefersReducedMotion() || !isGateVisible() || !demoWindowEl) return;
    const rect = demoWindowEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const nx = Math.max(-1, Math.min(1, (event.clientX - cx) / Math.max(rect.width * 0.8, 220)));
    const ny = Math.max(-1, Math.min(1, (event.clientY - cy) / Math.max(rect.height * 0.8, 220)));
    parallaxTarget = { x: nx, y: ny };
    demoStage?.classList.add("parallax-enabled");
    scheduleParallaxFrame();
  });

  heroSplitEl?.addEventListener("pointerleave", () => {
    parallaxTarget = { x: 0, y: 0 };
    scheduleParallaxFrame();
  });

  // 2. "One Line Becomes Data" Showcase Loop
  const transformSection = document.querySelector("#landing-transform-showcase");
  const transformShowcase = document.querySelector("#transform-showcase");
  const transformStateLabel = document.querySelector("#transform-loop-state");
  const transformSteps = [
    { key: "sleep", baseCount: 4, nextCount: 5 },
    { key: "workout", baseCount: 1, nextCount: 2 },
    { key: "task", baseCount: 5, nextCount: 6 },
  ];
  let transformInView = false;
  let transformHoverPaused = false;
  let transformTimers = [];
  let transformRunning = false;

  function clearTransformTimers() {
    while (transformTimers.length) clearTimeout(transformTimers.pop());
    transformRunning = false;
  }

  function setTransformStaticFinal() {
    clearTransformTimers();
    transformSteps.forEach(item => {
      document.querySelector(`[data-phrase="${item.key}"]`)?.classList.add("is-done");
      const chip = document.querySelector(`[data-transform-chip="${item.key}"]`);
      chip?.classList.remove("is-flying");
      chip?.classList.add("is-visible");
      const countEl = document.querySelector(`#transform-count-${item.key}`);
      if (countEl) countEl.textContent = String(item.nextCount);
      document.querySelector(`[data-transform-row="${item.key}"]`)?.classList.remove("is-receiving");
    });
    if (transformStateLabel) {
      transformStateLabel.textContent = prefersReducedMotion() ? "Static example" : "Example · Paused";
    }
  }

  function resetTransformCycle() {
    transformSteps.forEach(item => {
      document.querySelector(`[data-phrase="${item.key}"]`)?.classList.remove("is-active", "is-done");
      const chip = document.querySelector(`[data-transform-chip="${item.key}"]`);
      chip?.classList.remove("is-visible", "is-flying");
      chip?.style.removeProperty("--fly-x");
      chip?.style.removeProperty("--fly-y");
      const countEl = document.querySelector(`#transform-count-${item.key}`);
      if (countEl) countEl.textContent = String(item.baseCount);
      document.querySelector(`[data-transform-row="${item.key}"]`)?.classList.remove("is-receiving");
    });
  }

  function runTransformCycle() {
    if (!transformShowcase || prefersReducedMotion() || !isGateVisible() || !transformInView || transformHoverPaused) {
      transformRunning = false;
      return;
    }
    transformRunning = true;
    clearTransformTimers();
    resetTransformCycle();
    if (transformStateLabel) transformStateLabel.textContent = "Auto-playing · Hover to pause";

    transformSteps.forEach((item, index) => {
      const startAt = 350 + index * 1550;
      const flyAt = startAt + 680;
      const landAt = flyAt + 420;

      transformTimers.push(window.setTimeout(() => {
        const seg = document.querySelector(`[data-phrase="${item.key}"]`);
        const chip = document.querySelector(`[data-transform-chip="${item.key}"]`);
        seg?.classList.add("is-active");
        chip?.classList.add("is-visible");
      }, startAt));

      transformTimers.push(window.setTimeout(() => {
        const chip = document.querySelector(`[data-transform-chip="${item.key}"]`);
        const row = document.querySelector(`[data-transform-row="${item.key}"]`);
        if (chip && row) {
          const cRect = chip.getBoundingClientRect();
          const rRect = row.getBoundingClientRect();
          const dx = Math.round(rRect.left + 28 - cRect.left);
          const dy = Math.round(rRect.top + rRect.height / 2 - (cRect.top + cRect.height / 2));
          chip.style.setProperty("--fly-x", `${dx}px`);
          chip.style.setProperty("--fly-y", `${dy}px`);
          chip.classList.add("is-flying");
        }
      }, flyAt));

      transformTimers.push(window.setTimeout(() => {
        const seg = document.querySelector(`[data-phrase="${item.key}"]`);
        const chip = document.querySelector(`[data-transform-chip="${item.key}"]`);
        const row = document.querySelector(`[data-transform-row="${item.key}"]`);
        const countEl = document.querySelector(`#transform-count-${item.key}`);
        seg?.classList.remove("is-active");
        seg?.classList.add("is-done");
        chip?.classList.remove("is-flying");
        if (countEl) countEl.textContent = String(item.nextCount);
        row?.classList.add("is-receiving");
        transformTimers.push(window.setTimeout(() => row?.classList.remove("is-receiving"), 420));
      }, landAt));
    });

    transformTimers.push(window.setTimeout(() => {
      transformRunning = false;
      runTransformCycle();
    }, 8400));
  }

  transformShowcase?.addEventListener("mouseenter", () => {
    if (prefersReducedMotion()) return;
    transformHoverPaused = true;
    setTransformStaticFinal();
  });

  transformShowcase?.addEventListener("mouseleave", () => {
    transformHoverPaused = false;
    if (!prefersReducedMotion() && transformInView && isGateVisible()) {
      runTransformCycle();
    }
  });

  // 3. "A Day in Arc" Scroll-Driven Story
  const storySection = document.querySelector("#landing-day-story");
  const storyTrack = document.querySelector("#day-story-track");
  const storyButtons = Array.from(document.querySelectorAll("[data-story-step]"));
  const storyStageLabel = document.querySelector("#story-stage-label");
  const storyUserLine = document.querySelector("#story-user-line");
  const storyReplyTag = document.querySelector("#story-reply-tag");
  const storyReplyText = document.querySelector("#story-reply-text");
  const storyChatBox = document.querySelector(".story-chat-box");
  const storyStripDays = document.querySelector("#story-strip-days");
  const storyDotEls = Array.from(document.querySelectorAll("#story-week-dots .day-dot"));
  const storyValSleep = document.querySelector("#story-val-sleep");
  const storyValWorkout = document.querySelector("#story-val-workout");
  const storyValTask = document.querySelector("#story-val-task");
  const STORY_DATA = [
    {
      label: "Morning check-in",
      user: "Slept 7.5 hours, rested well",
      tag: "Sleep logged",
      reply: "Recorded 7.5 hours of good-quality sleep and updated your weekly rest trend.",
      daysLit: 4,
      bars: { sleep: 0.56, workout: 0.42, task: 0.48 },
      vals: { sleep: "7.5h", workout: "2", task: "5" },
      finale: false,
    },
    {
      label: "Midday fuel",
      user: "Had dal rice and veggies for lunch",
      tag: "Meal logged",
      reply: "Saved lunch meal details alongside your morning rest log.",
      daysLit: 5,
      bars: { sleep: 0.64, workout: 0.45, task: 0.60 },
      vals: { sleep: "7.5h", workout: "2", task: "5" },
      finale: false,
    },
    {
      label: "Afternoon focus",
      user: "Finished the Q4 client deck",
      tag: "Task completed",
      reply: "Marked your high-priority Q4 client presentation complete.",
      daysLit: 5,
      bars: { sleep: 0.72, workout: 0.52, task: 0.85 },
      vals: { sleep: "7.5h", workout: "2", task: "6" },
      finale: false,
    },
    {
      label: "Evening wrap-up",
      user: "Evening 3 km run for 22 minutes",
      tag: "Workout & week updated",
      reply: "Workout logged! 3 runs and 6 tasks finished this week — focus stayed highest after 7+ hr sleep nights.",
      daysLit: 6,
      bars: { sleep: 0.82, workout: 0.68, task: 0.90 },
      vals: { sleep: "7.5h", workout: "3", task: "6" },
      finale: true,
    },
  ];
  let activeStoryIndex = 0;
  let storyManualLock = false;
  let storyTrackInView = false;
  let storyScrollRaf = null;

  function applyStoryStep(idx) {
    const safeIdx = Math.max(0, Math.min(STORY_DATA.length - 1, idx));
    const item = STORY_DATA[safeIdx];
    const changed = safeIdx !== activeStoryIndex;
    activeStoryIndex = safeIdx;

    storyButtons.forEach((btn, i) => {
      const active = i === safeIdx;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    if (storyStageLabel) storyStageLabel.textContent = item.label;
    if (storyUserLine) storyUserLine.textContent = item.user;
    if (storyReplyTag) storyReplyTag.textContent = item.tag;
    if (storyReplyText) storyReplyText.textContent = item.reply;
    if (storyStripDays) storyStripDays.textContent = `${item.daysLit}/7 days`;
    if (storyValSleep) storyValSleep.textContent = item.vals.sleep;
    if (storyValWorkout) storyValWorkout.textContent = item.vals.workout;
    if (storyValTask) storyValTask.textContent = item.vals.task;

    storyDotEls.forEach((dot, i) => dot.classList.toggle("has-log", i < item.daysLit));
    storySection?.classList.toggle("is-finale", item.finale);

    const fills = document.querySelectorAll("#story-summary-bars .story-bar-fill");
    const keys = ["sleep", "workout", "task"];
    fills.forEach((fill, i) => fill.style.setProperty("--bar-scale", String(item.bars[keys[i]] || 0.7)));

    if (changed && storyChatBox && !prefersReducedMotion()) {
      storyChatBox.classList.remove("is-switching");
      void storyChatBox.offsetWidth;
      storyChatBox.classList.add("is-switching");
    }
  }

  storyButtons.forEach((btn, idx) => {
    btn.addEventListener("click", () => {
      storyManualLock = true;
      applyStoryStep(idx);
    });
    btn.addEventListener("keydown", event => {
      if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
      event.preventDefault();
      const nextIdx = (idx + (event.key === "ArrowDown" ? 1 : -1) + storyButtons.length) % storyButtons.length;
      storyManualLock = true;
      applyStoryStep(nextIdx);
      storyButtons[nextIdx]?.focus();
    });
  });

  function updateStoryFromScroll() {
    storyScrollRaf = null;
    if (!storyTrack || storyManualLock || !storyTrackInView || window.innerWidth < 768 || prefersReducedMotion()) return;
    const rect = storyTrack.getBoundingClientRect();
    const scrollable = Math.max(1, storyTrack.offsetHeight - window.innerHeight);
    const progress = Math.max(0, Math.min(0.999, -rect.top / scrollable));
    const nextIdx = Math.min(STORY_DATA.length - 1, Math.floor(progress * STORY_DATA.length));
    if (nextIdx !== activeStoryIndex) {
      applyStoryStep(nextIdx);
    }
  }

  window.addEventListener("scroll", () => {
    if (!storyTrackInView || storyManualLock || window.innerWidth < 768 || prefersReducedMotion()) return;
    if (!storyScrollRaf) storyScrollRaf = requestAnimationFrame(updateStoryFromScroll);
  }, { passive: true });

  // 4. Week Assembling Visual
  const weekVisualSection = document.querySelector("#landing-week-visual");
  let weekChartCelebrated = false;

  function triggerWeekChartReveal() {
    if (!weekVisualSection || weekChartCelebrated) return;
    weekChartCelebrated = true;
    weekVisualSection.classList.add("is-chart-active");
    if (!prefersReducedMotion()) {
      window.setTimeout(() => {
        weekVisualSection.classList.add("is-celebrating");
      }, 780);
    } else {
      weekVisualSection.classList.add("is-celebrating");
    }
  }

  // 5. Mouse-following Spotlight Glow (Cards) + Gentle Magnetic CTA
  document.querySelectorAll(".hiw-card, .track-card").forEach(card => {
    card.addEventListener("pointermove", event => {
      if (!desktopPointerQuery.matches || prefersReducedMotion()) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--spot-x", `${Math.round(event.clientX - rect.left - 130)}px`);
      card.style.setProperty("--spot-y", `${Math.round(event.clientY - rect.top - 130)}px`);
      card.style.setProperty("--spot-a", "1");
    });
    card.addEventListener("pointerleave", () => {
      card.style.setProperty("--spot-a", "0");
    });
  });

  const magneticCtaBtn = document.querySelector("#cta-signup-btn");
  magneticCtaBtn?.addEventListener("pointermove", event => {
    if (!desktopPointerQuery.matches || prefersReducedMotion()) return;
    const rect = magneticCtaBtn.getBoundingClientRect();
    const dx = Math.max(-6, Math.min(6, (event.clientX - (rect.left + rect.width / 2)) * 0.16));
    const dy = Math.max(-5, Math.min(5, (event.clientY - (rect.top + rect.height / 2)) * 0.16));
    magneticCtaBtn.style.setProperty("--mag-x", `${dx.toFixed(1)}px`);
    magneticCtaBtn.style.setProperty("--mag-y", `${dy.toFixed(1)}px`);
  });
  magneticCtaBtn?.addEventListener("pointerleave", () => {
    magneticCtaBtn.style.setProperty("--mag-x", "0px");
    magneticCtaBtn.style.setProperty("--mag-y", "0px");
  });

  // 7. Section Reveals + Visibility Observers
  if ("IntersectionObserver" in window && !prefersReducedMotion()) {
    document.documentElement.classList.add("js-reveal-ready");
    const revealEls = Array.from(document.querySelectorAll("[data-reveal]"));
    const revealObserver = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-revealed");
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.1, rootMargin: "0px 0px -24px 0px" });
    revealEls.forEach(el => revealObserver.observe(el));

    if (transformSection) {
      const transformObserver = new IntersectionObserver(entries => {
        transformInView = Boolean(entries[0]?.isIntersecting);
        if (transformInView && !transformHoverPaused && isGateVisible() && !transformRunning) {
          runTransformCycle();
        } else if (!transformInView) {
          clearTransformTimers();
        }
      }, { threshold: 0.15 });
      transformObserver.observe(transformSection);
    }

    if (storyTrack) {
      const storyObserver = new IntersectionObserver(entries => {
        storyTrackInView = Boolean(entries[0]?.isIntersecting);
        if (storyTrackInView && window.innerWidth >= 768) updateStoryFromScroll();
      }, { threshold: 0.02 });
      storyObserver.observe(storyTrack);
    }

    if (weekVisualSection) {
      const weekObserver = new IntersectionObserver(entries => {
        if (entries[0]?.isIntersecting) {
          triggerWeekChartReveal();
          weekObserver.disconnect();
        }
      }, { threshold: 0.25 });
      weekObserver.observe(weekVisualSection);
    }
  } else {
    document.querySelectorAll("[data-reveal]").forEach(el => el.classList.add("is-revealed"));
    setTransformStaticFinal();
    applyStoryStep(3);
    triggerWeekChartReveal();
  }

  function syncCinematicVisibility() {
    if (!isGateVisible() || prefersReducedMotion()) {
      clearTransformTimers();
      parallaxTarget = { x: 0, y: 0 };
      if (prefersReducedMotion()) {
        demoStage?.classList.remove("parallax-enabled");
        setTransformStaticFinal();
        applyStoryStep(3);
        triggerWeekChartReveal();
      }
      return;
    }
    if (transformInView && !transformHoverPaused && !transformRunning) {
      runTransformCycle();
    }
  }

  document.addEventListener("visibilitychange", syncCinematicVisibility);
  reduceMotionQuery.addEventListener?.("change", syncCinematicVisibility);

  const originalSyncVisibility = syncVisibility;
  window.nexusLanding = {
    syncVisibility() {
      originalSyncVisibility();
      syncCinematicVisibility();
    },
  };

  if (prefersReducedMotion()) {
    renderScenarioStatic("summary");
    updatePlaybackIndicators();
    applyStoryStep(3);
  } else {
    renderScenarioStatic("sleep");
    updatePlaybackIndicators();
    if (isGateVisible()) startAutoplayFromCurrent();
    applyStoryStep(window.innerWidth < 768 ? 3 : 0);
  }
})();
