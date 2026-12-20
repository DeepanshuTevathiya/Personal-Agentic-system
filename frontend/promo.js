(() => {
  const params = new URLSearchParams(window.location.search);
  let cutLength = params.get("length") === "15" ? 15 : 45;
  let format = ["landscape", "vertical", "square"].includes(params.get("format"))
    ? params.get("format")
    : "landscape";
  const recordMode = params.get("record") === "1" || params.get("record") === "true";

  const body = document.body;
  const stageEl = document.querySelector("#promo-stage");
  const sizerEl = document.querySelector("#promo-stage-sizer");
  const cameraRigEl = document.querySelector("#promo-camera-rig");
  const appShellEl = document.querySelector(".promo-app-shell");
  const googleBtnEl = document.querySelector("#promo-google-btn");
  const sceneHookEl = document.querySelector("#scene-hook");
  const sceneAuthEl = document.querySelector("#scene-auth");
  const sceneAppEl = document.querySelector("#scene-app");
  const sceneEndEl = document.querySelector("#scene-end");
  const hookRow1El = document.querySelector(".hook-row-1");
  const hookRow2El = document.querySelector(".hook-row-2");
  const hookSubEl = document.querySelector(".promo-hook-sub");
  const hookBadgeEl = document.querySelector(".promo-hook-badge");

  const chatMessagesEl = document.querySelector("#promo-chat-messages");
  const chatStatusEl = document.querySelector("#promo-chat-status");
  const composeInputEl = document.querySelector("#promo-compose-input");
  const sendBtnEl = document.querySelector("#promo-send-btn");
  const helperEl = document.querySelector("#promo-intent-helper");
  const chipSleepEl = document.querySelector("#promo-chip-sleep");
  const chipWorkoutEl = document.querySelector("#promo-chip-workout");
  const chipMealEl = document.querySelector("#promo-chip-meal");
  const chipWeekEl = document.querySelector("#promo-chip-week");

  const valWorkoutsEl = document.querySelector("#promo-val-workouts");
  const valSleepEl = document.querySelector("#promo-val-sleep");
  const valTasksEl = document.querySelector("#promo-val-tasks");
  const rowWorkoutsEl = document.querySelector("#promo-row-workouts");
  const rowSleepEl = document.querySelector("#promo-row-sleep");
  const rowTasksEl = document.querySelector("#promo-row-tasks");
  const weekSummaryEl = document.querySelector("#promo-week-summary");
  const daysCountEl = document.querySelector("#promo-days-count");
  const weekDotEls = Array.from(document.querySelectorAll("#promo-week-dots .day-dot"));
  const summaryBtnEl = document.querySelector("#promo-summary-btn");

  const captionPillEl = document.querySelector("#promo-caption-pill");
  const captionNumEl = document.querySelector("#promo-caption-num");
  const captionTextEl = document.querySelector("#promo-caption-text");
  const cursorEl = document.querySelector("#promo-cursor");
  const rippleEl = document.querySelector("#promo-click-ripple");

  const ctrlPlayEl = document.querySelector("#ctrl-play");
  const ctrlPauseEl = document.querySelector("#ctrl-pause");
  const ctrlRestartEl = document.querySelector("#ctrl-restart");
  const ctrlScrubEl = document.querySelector("#ctrl-scrub");
  const ctrlTimecodeEl = document.querySelector("#ctrl-timecode");
  const ctrlSpeedEl = document.querySelector("#ctrl-speed");
  const ctrlLengthEl = document.querySelector("#ctrl-length");
  const ctrlFormatEl = document.querySelector("#ctrl-format");
  const ctrlRecordEl = document.querySelector("#ctrl-record");

  const STAGE_DIMS = {
    landscape: { w: 1920, h: 1080 },
    vertical: { w: 1080, h: 1920 },
    square: { w: 1080, h: 1080 },
  };

  const CAM_PRESETS = {
    landscape: {
      base: { x: 0, y: 0, z: 1 },
      compose: { x: 120, y: -125, z: 1.16 },
      chat: { x: 105, y: -16, z: 1.11 },
      summaryPush: { x: 115, y: -10, z: 1.19 },
      week: { x: -370, y: 18, z: 1.24 },
    },
    square: {
      base: { x: 0, y: 0, z: 1 },
      compose: { x: 64, y: -118, z: 1.14 },
      chat: { x: 58, y: -18, z: 1.11 },
      summaryPush: { x: 66, y: -10, z: 1.18 },
      week: { x: -220, y: 18, z: 1.22 },
    },
    vertical: {
      base: { x: 0, y: 0, z: 1 },
      compose: { x: 0, y: 16, z: 1.07 },
      chat: { x: 0, y: 145, z: 1.11 },
      summaryPush: { x: 0, y: 165, z: 1.16 },
      week: { x: 0, y: -335, z: 1.17 },
    },
  };

  const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let playbackSpeed = 1;
  let playing = true;
  let currentMs = 0;
  let rafId = null;
  let lastTick = 0;
  let holdDone = false;
  let renderedMessagesSig = "";

  const clamp01 = v => Math.max(0, Math.min(1, v));
  const lerp = (a, b, t) => a + (b - a) * clamp01(t);
  const easeOutCubic = t => 1 - Math.pow(1 - clamp01(t), 3);
  const easeInOut = t => {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const seg = (ms, start, end) => clamp01((ms - start) / Math.max(1, end - start));

  function filmDurationMs() {
    return cutLength === 15 ? 15000 : 45000;
  }

  function recordTotalMs() {
    return filmDurationMs() + (recordMode ? 1000 : 0);
  }

  function formatClock(ms) {
    const sec = Math.min(cutLength, Math.floor(ms / 1000));
    return `00:${String(sec).padStart(2, "0")} / 00:${String(cutLength).padStart(2, "0")}`;
  }

  function applyFormatAndModeClasses() {
    body.classList.remove("format-landscape", "format-vertical", "format-square");
    body.classList.add(`format-${format}`);
    body.classList.toggle("is-record", recordMode);
    if (ctrlLengthEl) ctrlLengthEl.value = String(cutLength);
    if (ctrlFormatEl) ctrlFormatEl.value = format;
    if (ctrlScrubEl) ctrlScrubEl.max = String(filmDurationMs());
    updatePreviewScale();
  }

  function updatePreviewScale() {
    if (!sizerEl) return;
    if (recordMode) {
      sizerEl.style.removeProperty("--preview-scale");
      return;
    }
    const dims = STAGE_DIMS[format];
    const padW = 32;
    const padH = window.innerWidth <= 820 ? 136 : 104;
    const availW = Math.max(280, window.innerWidth - padW);
    const availH = Math.max(260, window.innerHeight - padH);
    const scale = Math.min(availW / dims.w, availH / dims.h, 1);
    sizerEl.style.setProperty("--preview-scale", scale.toFixed(4));
  }

  function getElStagePos(el, offsetX = 0.52, offsetY = 0.55) {
    if (!el || !stageEl) return { x: 900, y: 540 };
    const dims = STAGE_DIMS[format];
    const stRect = stageEl.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    if (!stRect.width || !stRect.height) return { x: dims.w / 2, y: dims.h / 2 };
    const sx = stRect.width / dims.w;
    const sy = stRect.height / dims.h;
    return {
      x: (elRect.left + elRect.width * offsetX - stRect.left) / sx,
      y: (elRect.top + elRect.height * offsetY - stRect.top) / sy,
    };
  }

  function blendCam(presetA, presetB, p) {
    const k = easeInOut(p);
    return {
      x: lerp(presetA.x, presetB.x, k),
      y: lerp(presetA.y, presetB.y, k),
      z: lerp(presetA.z, presetB.z, k),
    };
  }

  function setCaption(num, text, visible) {
    if (!captionPillEl) return;
    captionPillEl.classList.toggle("is-hidden", !visible);
    if (visible) {
      if (captionNumEl) captionNumEl.textContent = String(num);
      if (captionTextEl) captionTextEl.textContent = text;
    }
  }

  function renderUserMsg(text) {
    return `<article class="message user"><div class="message-bubble">${text}</div></article>`;
  }

  function renderReplyCard(tag, rows) {
    const kv = rows.map(([k, v]) => `<div class="promo-reply-kv"><span>${k}</span><strong>${v}</strong></div>`).join("");
    return `<article class="message assistant"><div class="message-bubble promo-structured-card"><div class="promo-reply-tag">${tag}</div>${kv}</div></article>`;
  }

  function renderTypingDots() {
    return `<article class="message assistant"><div class="message-bubble"><div class="typing"><span></span><span></span><span></span></div></div></article>`;
  }

  function renderSummaryStream(charCount, is15s) {
    const fullHealth = is15s
      ? "Sleep logged: 5 nights (7.5 hrs latest, Good quality). Workouts: 1 session."
      : "Sleep logged: 5 nights (7.5 hrs latest, Good). Workouts: 2 logged (2 km run added). Meal logged: Dal rice for lunch.";
    const fullProd = is15s
      ? "Tasks completed: 3 tasks wrapped up across M to T with consistent momentum."
      : "Tasks done: 4 finished, with Finish report queued as high priority for today.";

    const totalLen = fullHealth.length + fullProd.length;
    const clamped = Math.max(0, Math.min(totalLen, charCount));
    const hSlice = fullHealth.slice(0, Math.min(fullHealth.length, clamped));
    const pSlice = clamped > fullHealth.length ? fullProd.slice(0, clamped - fullHealth.length) : "";

    return `<article class="message assistant">
      <div class="message-bubble promo-stream-summary">
        <div class="promo-reply-tag">Weekly summary</div>
        <div class="promo-stream-heading">Health</div>
        <div>${hSlice}</div>
        ${pSlice ? `<div class="promo-stream-heading">Productivity</div><div>${pSlice}</div>` : ""}
      </div>
    </article>`;
  }

  function setChatHtmlIfChanged(sig, html) {
    if (!chatMessagesEl || renderedMessagesSig === sig) return;
    renderedMessagesSig = sig;
    chatMessagesEl.innerHTML = html;
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  }

  function setCompose(text, showCaret) {
    if (!composeInputEl) return;
    if (!text) {
      composeInputEl.innerHTML = `<span class="promo-placeholder">Tell Arc what you did today, or ask how your week went...</span>${showCaret ? '<span class="promo-typing-caret"></span>' : ""}`;
    } else {
      composeInputEl.innerHTML = `<span>${text}</span>${showCaret ? '<span class="promo-typing-caret"></span>' : ""}`;
    }
  }

  function updateWeekCard({ workouts, sleep, tasks, days, activeDotLimit, summaryText, updatingRow, pulseAll }) {
    if (valWorkoutsEl) valWorkoutsEl.textContent = String(workouts);
    if (valSleepEl) valSleepEl.textContent = String(sleep);
    if (valTasksEl) valTasksEl.textContent = String(tasks);
    if (daysCountEl) daysCountEl.textContent = `${days}/7 days`;
    if (weekSummaryEl) weekSummaryEl.textContent = summaryText;

    weekDotEls.forEach((dot, idx) => dot.classList.toggle("has-log", idx < activeDotLimit));
    rowWorkoutsEl?.classList.toggle("is-updating", updatingRow === "workouts");
    rowSleepEl?.classList.toggle("is-updating", updatingRow === "sleep");
    rowTasksEl?.classList.toggle("is-updating", updatingRow === "tasks");

    [valWorkoutsEl, valSleepEl, valTasksEl].forEach(el => {
      el?.classList.toggle("is-pulsing", Boolean(pulseAll));
    });
  }

  function applyCursorState({ visible, x, y, pressStartMs, ms }) {
    if (!cursorEl || !rippleEl) return;
    if (!visible) {
      cursorEl.style.opacity = "0";
      rippleEl.classList.remove("is-active");
      return;
    }
    const rp = pressStartMs != null ? seg(ms, pressStartMs, pressStartMs + 420) : 0;
    const isClickDown = rp > 0 && rp < 0.35;
    cursorEl.style.opacity = "1";
    cursorEl.style.setProperty("--cur-x", `${x.toFixed(1)}px`);
    cursorEl.style.setProperty("--cur-y", `${y.toFixed(1)}px`);
    cursorEl.style.setProperty("--cur-s", isClickDown ? "0.86" : "1");

    if (rp > 0 && rp < 1) {
      rippleEl.classList.add("is-active");
      rippleEl.style.setProperty("--rip-s", (0.35 + easeOutCubic(rp) * 1.15).toFixed(2));
      rippleEl.style.setProperty("--rip-o", ((1 - rp) * 0.95).toFixed(2));
    } else {
      rippleEl.classList.remove("is-active");
    }
  }

  function updateAmbientBlobs(ms) {
    const phase = ms / 1000;
    stageEl?.style.setProperty("--b1-x", `${(Math.sin(phase * 0.25) * 42).toFixed(1)}px`);
    stageEl?.style.setProperty("--b1-y", `${(Math.cos(phase * 0.21) * 32).toFixed(1)}px`);
    stageEl?.style.setProperty("--b2-x", `${(Math.cos(phase * 0.22) * -38).toFixed(1)}px`);
    stageEl?.style.setProperty("--b2-y", `${(Math.sin(phase * 0.27) * -28).toFixed(1)}px`);
    stageEl?.style.setProperty("--b3-x", `${(Math.sin(phase * 0.19) * 28).toFixed(1)}px`);
    stageEl?.style.setProperty("--b3-y", `${(Math.cos(phase * 0.23) * 26).toFixed(1)}px`);
  }

  function resetInteractiveHighlights() {
    googleBtnEl?.classList.remove("is-pressed");
    sendBtnEl?.classList.remove("is-pressed");
    summaryBtnEl?.classList.remove("is-pressed");
    chipSleepEl?.classList.remove("active", "is-pressed");
    chipWorkoutEl?.classList.remove("active", "is-pressed");
    chipMealEl?.classList.remove("active", "is-pressed");
    chipWeekEl?.classList.remove("active", "is-pressed");
    helperEl?.classList.add("is-hidden");
    appShellEl?.classList.remove("focus-compose", "focus-chat", "focus-week");
  }

  function render45sAt(ms) {
    const cam = CAM_PRESETS[format];
    const t = Math.min(45000, Math.max(0, ms));
    resetInteractiveHighlights();

    // Determine high level scene opacities
    const hookOp = t < 3000 ? 1 - seg(t, 2650, 3000) : 0;
    const authOp = t >= 2850 && t < 7000 ? seg(t, 2850, 3250) * (1 - seg(t, 6450, 7000)) : 0;
    const appOp = t >= 6450 && t < 40300 ? seg(t, 6450, 7000) * (1 - seg(t, 39700, 40300)) : 0;
    const endOp = t >= 39850 ? seg(t, 39850, 40450) : 0;

    if (sceneHookEl) sceneHookEl.style.opacity = hookOp.toFixed(3);
    if (sceneAuthEl) sceneAuthEl.style.opacity = authOp.toFixed(3);
    if (sceneAppEl) sceneAppEl.style.opacity = appOp.toFixed(3);
    if (sceneEndEl) sceneEndEl.style.opacity = endOp.toFixed(3);

    // 1. Hook (0 to 3s)
    const bP = easeOutCubic(seg(t, 120, 620));
    const r1P = easeOutCubic(seg(t, 280, 880));
    const r2P = easeOutCubic(seg(t, 640, 1320));
    const subP = easeOutCubic(seg(t, 1080, 1680));
    if (hookBadgeEl) {
      hookBadgeEl.style.opacity = bP.toFixed(2);
      hookBadgeEl.style.transform = `translate3d(0, ${(1 - bP) * 18}px, 0)`;
    }
    if (hookRow1El) {
      hookRow1El.style.opacity = r1P.toFixed(2);
      hookRow1El.style.transform = `translate3d(0, ${(1 - r1P) * 28}px, 0)`;
    }
    if (hookRow2El) {
      hookRow2El.style.opacity = r2P.toFixed(2);
      hookRow2El.style.transform = `translate3d(0, ${(1 - r2P) * 28}px, 0)`;
    }
    if (hookSubEl) {
      hookSubEl.style.opacity = subP.toFixed(2);
      hookSubEl.style.transform = `translate3d(0, ${(1 - subP) * 18}px, 0)`;
    }

    // 2. Auth scene (3 to 7s)
    if (sceneAuthEl) {
      const enterZ = lerp(0.95, 1.0, easeOutCubic(seg(t, 2900, 3500)));
      const exitZ = t >= 5800 ? lerp(1.0, 1.14, easeInOut(seg(t, 5800, 7000))) : enterZ;
      sceneAuthEl.style.transform = `scale(${exitZ.toFixed(3)})`;
    }
    if (t >= 3100 && t < 6900) {
      googleBtnEl?.classList.toggle("is-pressed", t >= 5050 && t < 5380);
    }

    // App scenes (7s to 40s)
    let activeCam = cam.base;
    let cursorCfg = { visible: false, x: 960, y: 540, pressStartMs: null, ms: t };

    if (t >= 3200 && t < 6600) {
      const target = getElStagePos(googleBtnEl, 0.54, 0.52);
      const approach = easeInOut(seg(t, 3600, 4950));
      cursorCfg = {
        visible: true,
        x: lerp(target.x - 160, target.x, approach),
        y: lerp(target.y + 90, target.y, approach),
        pressStartMs: t >= 5050 ? 5050 : null,
        ms: t,
      };
    }

    // Captions across 45s timeline
    if (t >= 3050 && t < 6850) setCaption(1, "Start in seconds", true);
    else if (t >= 7050 && t < 14900) setCaption(2, "Type one line. Arc logs it.", true);
    else if (t >= 15000 && t < 21900) setCaption(3, "Health, tracked automatically", true);
    else if (t >= 22000 && t < 26900) setCaption(4, "Work too", true);
    else if (t >= 27000 && t < 34900) setCaption(5, "Ask how your week went", true);
    else if (t >= 35000 && t < 39900) setCaption(6, "See your week at a glance", true);
    else setCaption(1, "", false);

    // Build workspace messages & counters deterministically
    const sleepPrompt = "I slept 7.5 hours last night, good quality.";
    const workoutPrompt = "Ran 2 km this morning";
    const mealPrompt = "Had dal rice for lunch";
    const taskPrompt = "Add task: Finish report, high priority, due today";
    const weekPrompt = "Summarize my complete progress this week across my health and productivity.";

    let chatParts = [];
    let sig = "init";
    let statusText = "Ready";
    let composeText = "";
    let showCaret = false;
    let weekState = {
      workouts: 1,
      sleep: 4,
      tasks: 3,
      days: 3,
      activeDotLimit: 3,
      summaryText: "1 workout, 3 tasks done",
      updatingRow: "",
      pulseAll: false,
    };

    if (t >= 6400 && t < 40300) {
      // Scene 3: Sleep (7 to 15s)
      if (t < 15000) {
        appShellEl?.classList.add("focus-compose");
        activeCam = t < 7500
          ? blendCam(cam.base, cam.compose, seg(t, 6800, 7500))
          : (t >= 12200 ? blendCam(cam.compose, cam.chat, seg(t, 12200, 12900)) : cam.compose);

        if (t >= 7600 && t < 11000) {
          chipSleepEl?.classList.add("active");
          helperEl?.classList.remove("is-hidden");
        }
        if (t >= 7150 && t < 8080) {
          const p = easeInOut(seg(t, 7150, 7580));
          const pos = getElStagePos(chipSleepEl);
          cursorCfg = { visible: true, x: lerp(pos.x - 100, pos.x, p), y: lerp(pos.y - 60, pos.y, p), pressStartMs: t >= 7600 ? 7600 : null, ms: t };
        }
        if (t >= 8300 && t < 10700) {
          const chars = Math.floor(seg(t, 8300, 10300) * sleepPrompt.length);
          composeText = sleepPrompt.slice(0, chars);
          showCaret = true;
        }
        if (t >= 10350 && t < 11180) {
          const p = easeInOut(seg(t, 10350, 10680));
          const pos = getElStagePos(sendBtnEl);
          cursorCfg = { visible: true, x: lerp(pos.x - 80, pos.x, p), y: lerp(pos.y + 40, pos.y, p), pressStartMs: t >= 10700 ? 10700 : null, ms: t };
          sendBtnEl?.classList.toggle("is-pressed", t >= 10700 && t < 10950);
        }
        if (t >= 10800) {
          chatParts.push(renderUserMsg(sleepPrompt));
          sig = "s_u";
        }
        if (t >= 11000 && t < 12000) {
          chatParts.push(renderTypingDots());
          statusText = "Logging";
          sig = "s_t";
        }
        if (t >= 12000) {
          chatParts.push(renderReplyCard("Action: Sleep logged", [["Item", "Sleep"], ["Duration", "7.5 hours"], ["Quality", "Good"]]));
          sig = "s_r";
          statusText = "Updated";
          weekState.sleep = 5;
          weekState.days = 4;
          weekState.activeDotLimit = 4;
          weekState.updatingRow = t < 14200 ? "sleep" : "";
        }
      } else if (t < 22000) {
        // Scene 4: Workout & Meal (15 to 22s)
        appShellEl?.classList.add("focus-chat");
        activeCam = cam.chat;
        chatParts.push(renderUserMsg(sleepPrompt));
        chatParts.push(renderReplyCard("Action: Sleep logged", [["Item", "Sleep"], ["Duration", "7.5 hours"], ["Quality", "Good"]]));
        weekState.sleep = 5;
        weekState.days = 4;
        weekState.activeDotLimit = 4;

        if (t < 17100) {
          const chars = Math.floor(seg(t, 15250, 16650) * workoutPrompt.length);
          composeText = workoutPrompt.slice(0, chars);
          showCaret = chars < workoutPrompt.length;
          sig = "w_type";
        } else {
          chatParts.push(renderUserMsg(workoutPrompt));
          if (t < 17900) {
            chatParts.push(renderTypingDots());
            statusText = "Logging";
            sig = "w_dots";
          } else {
            chatParts.push(renderReplyCard("Action: Workout logged", [["Item", "Workout"], ["Activity", "Running · 2 km"]]));
            weekState.workouts = 2;
            weekState.days = 5;
            weekState.activeDotLimit = 5;
            weekState.summaryText = "2 workouts, 3 tasks done";
            weekState.updatingRow = t < 19400 ? "workouts" : "";
            sig = "w_reply";
          }
        }

        if (t >= 18400 && t < 20050) {
          const chars = Math.floor(seg(t, 18400, 19750) * mealPrompt.length);
          composeText = mealPrompt.slice(0, chars);
          showCaret = chars < mealPrompt.length;
        }
        if (t >= 20050) {
          chatParts.push(renderUserMsg(mealPrompt));
          if (t < 20750) {
            chatParts.push(renderTypingDots());
            statusText = "Logging";
            sig = "m_dots";
          } else {
            chatParts.push(renderReplyCard("Action: Meal logged", [["Item", "Meal · Lunch"], ["Details", "Dal rice"]]));
            statusText = "Updated";
            sig = "m_reply";
          }
        }
      } else if (t < 27000) {
        // Scene 5: Task (22 to 27s)
        appShellEl?.classList.add("focus-chat");
        activeCam = cam.chat;
        chatParts.push(renderUserMsg(workoutPrompt));
        chatParts.push(renderReplyCard("Action: Workout logged", [["Item", "Workout"], ["Activity", "Running · 2 km"]]));
        chatParts.push(renderUserMsg(mealPrompt));
        chatParts.push(renderReplyCard("Action: Meal logged", [["Item", "Meal · Lunch"], ["Details", "Dal rice"]]));

        weekState.workouts = 2;
        weekState.sleep = 5;
        weekState.days = 5;
        weekState.activeDotLimit = 5;
        weekState.summaryText = "2 workouts, 3 tasks done";

        if (t < 24500) {
          const chars = Math.floor(seg(t, 22300, 24150) * taskPrompt.length);
          composeText = taskPrompt.slice(0, chars);
          showCaret = chars < taskPrompt.length;
          sig = "t_type";
        } else {
          chatParts.push(renderUserMsg(taskPrompt));
          if (t < 25250) {
            chatParts.push(renderTypingDots());
            statusText = "Logging";
            sig = "t_dots";
          } else {
            chatParts.push(renderReplyCard("Action: Task added", [["Item", "Task"], ["Title", "Finish report · High"]]));
            weekState.tasks = 4;
            weekState.summaryText = "2 workouts, 4 tasks done";
            weekState.updatingRow = t < 26700 ? "tasks" : "";
            statusText = "Updated";
            sig = "t_reply";
          }
        }
      } else if (t < 35000) {
        // Scene 6: Week summary request + stream + slow camera push in (27 to 35s)
        appShellEl?.classList.add("focus-chat");
        activeCam = t < 29000
          ? cam.chat
          : blendCam(cam.chat, cam.summaryPush, seg(t, 29000, 34500));

        weekState = {
          workouts: 2,
          sleep: 5,
          tasks: 4,
          days: 5,
          activeDotLimit: 5,
          summaryText: "2 workouts, 4 tasks done",
          updatingRow: "",
          pulseAll: false,
        };

        if (t < 28450) {
          chatParts.push(renderUserMsg(taskPrompt));
          chatParts.push(renderReplyCard("Action: Task added", [["Item", "Task"], ["Title", "Finish report · High"]]));
          chipWeekEl?.classList.toggle("active", t >= 27600);
          chipWeekEl?.classList.toggle("is-pressed", t >= 27600 && t < 27850);
          if (t >= 27100 && t < 28200) {
            const p = easeInOut(seg(t, 27100, 27550));
            const pos = getElStagePos(chipWeekEl);
            cursorCfg = { visible: true, x: lerp(pos.x + 80, pos.x, p), y: lerp(pos.y + 80, pos.y, p), pressStartMs: t >= 27600 ? 27600 : null, ms: t };
          }
          if (t >= 27650) {
            const chars = Math.floor(seg(t, 27650, 28300) * weekPrompt.length);
            composeText = weekPrompt.slice(0, chars);
          }
          sig = "sum_pre";
        } else {
          chatParts.push(renderUserMsg(weekPrompt));
          if (t < 29100) {
            chatParts.push(renderTypingDots());
            statusText = "Reviewing";
            sig = "sum_dots";
          } else {
            const totalChars = 195;
            const streamChars = Math.floor(seg(t, 29100, 33600) * totalChars);
            chatParts.push(renderSummaryStream(streamChars, false));
            statusText = streamChars < totalChars ? "Replying" : "Ready";
            sig = `sum_stream_${streamChars}`;
          }
        }
      } else {
        // Scene 7: Pan to This week card + hover & click See full week summary (35 to 40s)
        appShellEl?.classList.add("focus-week");
        activeCam = blendCam(cam.summaryPush, cam.week, seg(t, 35000, 36200));

        chatParts.push(renderUserMsg(weekPrompt));
        chatParts.push(renderSummaryStream(500, false));
        sig = "week_final";

        weekState = {
          workouts: 2,
          sleep: 5,
          tasks: 4,
          days: 5,
          activeDotLimit: 5,
          summaryText: "2 workouts, 4 tasks done",
          updatingRow: "",
          pulseAll: t >= 36300 && t < 37600,
        };

        if (t >= 37000 && t < 39800) {
          const pos = getElStagePos(summaryBtnEl, 0.52, 0.52);
          const p = easeInOut(seg(t, 37000, 38300));
          cursorCfg = {
            visible: true,
            x: lerp(pos.x - 110, pos.x, p),
            y: lerp(pos.y - 70, pos.y, p),
            pressStartMs: t >= 38600 ? 38600 : null,
            ms: t,
          };
          summaryBtnEl?.classList.toggle("is-pressed", t >= 38600 && t < 38950);
        }
      }
    }

    setChatHtmlIfChanged(sig, chatParts.join(""));
    if (chatStatusEl) chatStatusEl.textContent = statusText;
    setCompose(composeText, showCaret);
    updateWeekCard(weekState);

    if (cameraRigEl) {
      cameraRigEl.style.setProperty("--cam-x", `${activeCam.x.toFixed(1)}px`);
      cameraRigEl.style.setProperty("--cam-y", `${activeCam.y.toFixed(1)}px`);
      cameraRigEl.style.setProperty("--cam-z", activeCam.z.toFixed(3));
    }

    applyCursorState(cursorCfg);

    if (sceneEndEl) {
      const endScale = lerp(0.96, 1.0, easeOutCubic(seg(t, 39900, 41200)));
      sceneEndEl.style.transform = `scale(${endScale.toFixed(3)})`;
    }
  }

  function render15sAt(ms) {
    const cam = CAM_PRESETS[format];
    const t = Math.min(15000, Math.max(0, ms));
    resetInteractiveHighlights();

    // Scene 1: Hook (0 to 2s)
    // Scene 2: Sleep log (2 to 6.2s)
    // Scene 3: Week summary + pan to card (6.2 to 12.2s)
    // Scene 4: End card (12.2 to 15s)
    const hookOp = t < 2000 ? 1 - seg(t, 1750, 2000) : 0;
    const authOp = 0;
    const appOp = t >= 1750 && t < 12350 ? seg(t, 1750, 2100) * (1 - seg(t, 11850, 12350)) : 0;
    const endOp = t >= 11900 ? seg(t, 11900, 12450) : 0;

    if (sceneHookEl) sceneHookEl.style.opacity = hookOp.toFixed(3);
    if (sceneAuthEl) sceneAuthEl.style.opacity = String(authOp);
    if (sceneAppEl) sceneAppEl.style.opacity = appOp.toFixed(3);
    if (sceneEndEl) sceneEndEl.style.opacity = endOp.toFixed(3);

    const r1P = easeOutCubic(seg(t, 120, 580));
    const r2P = easeOutCubic(seg(t, 380, 920));
    const bP = easeOutCubic(seg(t, 60, 420));
    if (hookBadgeEl) {
      hookBadgeEl.style.opacity = bP.toFixed(2);
      hookBadgeEl.style.transform = `translate3d(0, ${(1 - bP) * 14}px, 0)`;
    }
    if (hookRow1El) {
      hookRow1El.style.opacity = r1P.toFixed(2);
      hookRow1El.style.transform = `translate3d(0, ${(1 - r1P) * 24}px, 0)`;
    }
    if (hookRow2El) {
      hookRow2El.style.opacity = r2P.toFixed(2);
      hookRow2El.style.transform = `translate3d(0, ${(1 - r2P) * 24}px, 0)`;
    }
    if (hookSubEl) {
      const sP = easeOutCubic(seg(t, 680, 1180));
      hookSubEl.style.opacity = sP.toFixed(2);
      hookSubEl.style.transform = `translate3d(0, ${(1 - sP) * 14}px, 0)`;
    }

    if (t >= 2050 && t < 6200) setCaption(1, "Type one line. Arc logs it.", true);
    else if (t >= 6200 && t < 11950) setCaption(2, "See your week at a glance", true);
    else setCaption(1, "", false);

    const sleepPrompt = "I slept 7.5 hours last night, good quality.";
    const weekPrompt = "Summarize my complete progress this week across my health and productivity.";

    let chatParts = [];
    let sig = "15_init";
    let statusText = "Ready";
    let composeText = "";
    let showCaret = false;
    let activeCam = cam.base;
    let cursorCfg = { visible: false, x: 960, y: 540, pressStartMs: null, ms: t };
    let weekState = {
      workouts: 1,
      sleep: 4,
      tasks: 3,
      days: 3,
      activeDotLimit: 3,
      summaryText: "1 workout, 3 tasks done",
      updatingRow: "",
      pulseAll: false,
    };

    if (t >= 1750 && t < 12350) {
      if (t < 6200) {
        appShellEl?.classList.add("focus-compose");
        activeCam = blendCam(cam.base, cam.compose, seg(t, 1950, 2600));
        if (t >= 2200 && t < 4450) {
          chipSleepEl?.classList.add("active");
          helperEl?.classList.remove("is-hidden");
        }
        if (t >= 2350 && t < 4150) {
          const chars = Math.floor(seg(t, 2350, 3950) * sleepPrompt.length);
          composeText = sleepPrompt.slice(0, chars);
          showCaret = chars < sleepPrompt.length;
        }
        if (t >= 4200) {
          chatParts.push(renderUserMsg(sleepPrompt));
          sig = "15_s_u";
        }
        if (t >= 4350 && t < 4950) {
          chatParts.push(renderTypingDots());
          statusText = "Logging";
          sig = "15_s_t";
        }
        if (t >= 4950) {
          chatParts.push(renderReplyCard("Action: Sleep logged", [["Item", "Sleep"], ["Duration", "7.5 hours"], ["Quality", "Good"]]));
          weekState.sleep = 5;
          weekState.days = 4;
          weekState.activeDotLimit = 4;
          weekState.updatingRow = "sleep";
          statusText = "Updated";
          sig = "15_s_r";
        }
      } else {
        chatParts.push(renderUserMsg(sleepPrompt));
        chatParts.push(renderReplyCard("Action: Sleep logged", [["Item", "Sleep"], ["Duration", "7.5 hours"], ["Quality", "Good"]]));
        weekState.sleep = 5;
        weekState.days = 4;
        weekState.activeDotLimit = 4;

        if (t < 9650) {
          appShellEl?.classList.add("focus-chat");
          activeCam = blendCam(cam.compose, cam.summaryPush, seg(t, 6200, 9500));
          chatParts.push(renderUserMsg(weekPrompt));
          if (t < 7200) {
            chatParts.push(renderTypingDots());
            statusText = "Reviewing";
            sig = "15_sum_d";
          } else {
            const totalChars = 152;
            const streamChars = Math.floor(seg(t, 7200, 9300) * totalChars);
            chatParts.push(renderSummaryStream(streamChars, true));
            statusText = streamChars < totalChars ? "Replying" : "Ready";
            sig = `15_sum_${streamChars}`;
          }
        } else {
          appShellEl?.classList.add("focus-week");
          activeCam = blendCam(cam.summaryPush, cam.week, seg(t, 9650, 10550));
          chatParts.push(renderUserMsg(weekPrompt));
          chatParts.push(renderSummaryStream(400, true));
          sig = "15_week";
          weekState.pulseAll = t >= 10600 && t < 11400;

          if (t >= 10400 && t < 12000) {
            const pos = getElStagePos(summaryBtnEl, 0.52, 0.52);
            const p = easeInOut(seg(t, 10400, 11100));
            cursorCfg = {
              visible: true,
              x: lerp(pos.x - 90, pos.x, p),
              y: lerp(pos.y - 50, pos.y, p),
              pressStartMs: t >= 11250 ? 11250 : null,
              ms: t,
            };
            summaryBtnEl?.classList.toggle("is-pressed", t >= 11250 && t < 11550);
          }
        }
      }
    }

    setChatHtmlIfChanged(sig, chatParts.join(""));
    if (chatStatusEl) chatStatusEl.textContent = statusText;
    setCompose(composeText, showCaret);
    updateWeekCard(weekState);

    if (cameraRigEl) {
      cameraRigEl.style.setProperty("--cam-x", `${activeCam.x.toFixed(1)}px`);
      cameraRigEl.style.setProperty("--cam-y", `${activeCam.y.toFixed(1)}px`);
      cameraRigEl.style.setProperty("--cam-z", activeCam.z.toFixed(3));
    }

    applyCursorState(cursorCfg);
    if (sceneEndEl) {
      const endScale = lerp(0.96, 1.0, easeOutCubic(seg(t, 11900, 12800)));
      sceneEndEl.style.transform = `scale(${endScale.toFixed(3)})`;
    }
  }

  function renderAt(ms) {
    updateAmbientBlobs(ms);
    if (cutLength === 15) render15sAt(ms);
    else render45sAt(ms);

    const uiMs = Math.min(filmDurationMs(), ms);
    if (ctrlScrubEl) ctrlScrubEl.value = String(Math.round(uiMs));
    if (ctrlTimecodeEl) ctrlTimecodeEl.textContent = formatClock(uiMs);
  }

  function tick(now) {
    if (!playing) {
      rafId = null;
      return;
    }
    if (!lastTick) lastTick = now;
    const delta = Math.min(100, now - lastTick);
    lastTick = now;
    currentMs += delta * playbackSpeed;

    const maxPlay = recordMode ? recordTotalMs() : filmDurationMs();
    if (currentMs >= maxPlay) {
      currentMs = maxPlay;
      renderAt(currentMs);
      playing = false;
      rafId = null;
      if (recordMode && !holdDone) {
        holdDone = true;
        window.__PROMO_DONE__ = true;
        document.documentElement.dataset.promoDone = "true";
      }
      return;
    }

    renderAt(currentMs);
    rafId = requestAnimationFrame(tick);
  }

  function startPlayback() {
    if (playing && rafId) return;
    if (currentMs >= (recordMode ? recordTotalMs() : filmDurationMs())) {
      currentMs = 0;
      holdDone = false;
      window.__PROMO_DONE__ = false;
      delete document.documentElement.dataset.promoDone;
    }
    playing = true;
    lastTick = 0;
    rafId = requestAnimationFrame(tick);
  }

  function pausePlayback() {
    playing = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function updateQueryAndReload(nextOverrides = {}) {
    const next = new URLSearchParams(window.location.search);
    Object.entries(nextOverrides).forEach(([k, v]) => {
      if (v === null) next.delete(k);
      else next.set(k, v);
    });
    window.location.search = next.toString();
  }

  // Controls
  ctrlPlayEl?.addEventListener("click", startPlayback);
  ctrlPauseEl?.addEventListener("click", pausePlayback);
  ctrlRestartEl?.addEventListener("click", () => {
    currentMs = 0;
    renderedMessagesSig = "";
    renderAt(0);
    startPlayback();
  });
  ctrlScrubEl?.addEventListener("input", () => {
    pausePlayback();
    currentMs = Number(ctrlScrubEl.value);
    renderAt(currentMs);
  });
  ctrlSpeedEl?.addEventListener("change", () => {
    playbackSpeed = Number(ctrlSpeedEl.value) || 1;
  });
  ctrlLengthEl?.addEventListener("change", () => {
    updateQueryAndReload({ length: ctrlLengthEl.value });
  });
  ctrlFormatEl?.addEventListener("change", () => {
    updateQueryAndReload({ format: ctrlFormatEl.value });
  });
  ctrlRecordEl?.addEventListener("click", () => {
    updateQueryAndReload({ record: "1" });
  });

  window.addEventListener("resize", updatePreviewScale);

  // Reduced motion: stop auto playback on normal page (record mode always plays the full film)
  applyFormatAndModeClasses();
  if (!recordMode && reduceMotionQuery.matches) {
    playing = false;
    currentMs = cutLength === 15 ? 10800 : 38000;
    renderAt(currentMs);
  } else {
    renderAt(0);
    startPlayback();
  }

  // Deterministic inspection API (offline testing & Playwright record sync)
  window.arcPromo = {
    seek: ms => {
      pausePlayback();
      currentMs = Number(ms);
      renderAt(currentMs);
    },
    play: startPlayback,
    pause: pausePlayback,
    getState: () => ({ currentMs, cutLength, format, recordMode, playing }),
  };
})();
