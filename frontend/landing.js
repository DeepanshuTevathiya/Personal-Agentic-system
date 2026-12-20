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

  window.nexusLanding = { syncVisibility };

  if (prefersReducedMotion()) {
    renderScenarioStatic("summary");
    updatePlaybackIndicators();
  } else {
    renderScenarioStatic("sleep");
    updatePlaybackIndicators();
    if (isGateVisible()) startAutoplayFromCurrent();
  }
})();
