const STORAGE_KEY = "nexus.ui.v1";
const API_BASE = window.NEXUS_API_BASE || "/api";
const SUPABASE_URL = window.NEXUS_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = window.NEXUS_SUPABASE_ANON_KEY || "";
const supabaseClient = window.supabase && SUPABASE_URL && SUPABASE_ANON_KEY
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const initialData = {
  messages: [{
    role: "assistant",
    text: "Hey, I’m Arc. Log your day in a line or ask how your week went.",
    time: Date.now(),
  }],
  workouts: [],
  meals: [],
  sleep: [],
  tasks: [],
  habits: [],
  reflections: [],
  activityDates: [],
  hiddenThreadIds: [],
  threadTitles: {},
  activeThreadId: null,
};

let data = loadData();
let currentView = "chat";
let historyFilters = { domain: "all", range: "all", search: "" };
let healthTab = "workouts";
let productivityTab = "tasks";
let toastTimer;
let session = null;
let currentThreadId = null;
let sessionUserId = null;
let threads = [];
let openThreadMenuId = null;
let backendLogs = { health: [], productivity: [] };
let authMode = "signin";
let isStreamingReply = false;
let chatDraft = "";
let activeIntent = "";
let selectedTreeNode = "weekly";
let progressRange = "week";
let showAllStats = false;
let logsLoading = false;
let moreMenuOpen = false;
let insightsDrawerOpen = false;
let profileMenuOpen = false;
let backdrop = null;
let drawerBackdrop = null;
let creditsState = {
  used: 0,
  limit: 10,
  remaining: 10,
  limitEnabled: false,
  loaded: false,
};

/* Uniform inline line SVG icons (no emoji or mixed icon glyphs) */
const ICON_PATHS = {
  activity: `<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>`,
  utensils: `<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>`,
  moon: `<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>`,
  checkSquare: `<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>`,
  repeat: `<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>`,
  pen: `<path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/>`,
  sparkles: `<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>`,
  calendar: `<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>`,
  clock: `<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>`,
  chat: `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>`,
  send: `<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>`,
  arrowUpRight: `<line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>`,
  chevronDown: `<polyline points="6 9 12 15 18 9"/>`,
  chevronRight: `<polyline points="9 18 15 12 9 6"/>`,
  moreHorizontal: `<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>`,
  x: `<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>`,
  plus: `<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>`,
  search: `<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>`,
  helpCircle: `<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>`,
};

function icon(name, extraClass = "") {
  const path = ICON_PATHS[name] || ICON_PATHS.sparkles;
  return `<svg viewBox="0 0 24 24" class="line-icon ${extraClass}" aria-hidden="true">${path}</svg>`;
}

const PRIMARY_CHIPS = [
  {
    id: "overview",
    label: "How does this app work?",
    icon: "helpCircle",
    autoSend: true,
    summary: "See what Arc helps you log and review.",
    template: "How does this app work?",
  },
  {
    id: "weekly",
    label: "Week progress",
    icon: "sparkles",
    summary: "See your past 7 days across workouts, meals, sleep, tasks and habits.",
    template: "Summarize my complete progress this week across my health and productivity.",
  },
  {
    id: "workouts",
    label: "Log workout",
    icon: "activity",
    summary: "Share what workout you did (duration, calories, or day are optional).",
    template: "I ran for 30 minutes today",
  },
  {
    id: "meals",
    label: "Log meal",
    icon: "utensils",
    summary: "Share which meal (breakfast, lunch, dinner, or snack) and what you ate.",
    template: "For lunch today, I had ",
  },
  {
    id: "sleep",
    label: "Log sleep",
    icon: "moon",
    summary: "Include hours slept (quality like good or tired is optional).",
    template: "I slept 7.5 hours last night, good quality",
  },
];

const MORE_CHIPS = [
  {
    id: "tasks",
    label: "Task",
    icon: "checkSquare",
    summary: "Say the task name to add it, or say 'Mark <task> done' to complete one.",
    template: "Add a task: ",
  },
  {
    id: "habits",
    label: "Habit",
    icon: "repeat",
    summary: "Say 'I completed <habit>' to grow your streak, or create a new daily/weekly habit.",
    template: "I completed my habit today: ",
  },
  {
    id: "reflections",
    label: "Reflect",
    icon: "pen",
    summary: "Ask Arc to save a reflection plus your thought (mood is optional).",
    template: "Save a reflection for today: ",
  },
  {
    id: "monthly",
    label: "Month progress",
    icon: "calendar",
    summary: "Get your 30-day overview across health, habits, and completed work.",
    template: "Show my overall progress this month across health and productivity.",
  },
];

const QUICK_INTENTS = [...PRIMARY_CHIPS, ...MORE_CHIPS];

const EMPTY_EXAMPLE_NOTES = [
  {
    text: "Slept 6 hrs, skipped gym, finished the report",
    tag: "Fill note",
  },
  {
    text: "Had dal rice, 20 min walk, 2 tasks done",
    tag: "Fill note",
  },
  {
    text: "How did my week go?",
    tag: "Fill prompt",
  },
];

const TREE_BRANCHES = [
  {
    id: "progress",
    label: "Review",
    tone: "sync",
    leaves: [
      { id: "weekly", icon: "sparkles", title: "Week summary" },
      { id: "monthly", icon: "calendar", title: "Month summary" },
      { id: "insights", icon: "repeat", title: "Patterns" },
    ],
  },
  {
    id: "health",
    label: "Health",
    tone: "health",
    leaves: [
      { id: "workouts", icon: "activity", title: "Workouts" },
      { id: "meals", icon: "utensils", title: "Meals" },
      { id: "sleep", icon: "moon", title: "Sleep" },
    ],
  },
  {
    id: "productivity",
    label: "Work",
    tone: "prod",
    leaves: [
      { id: "tasks", icon: "checkSquare", title: "Tasks" },
      { id: "habits", icon: "repeat", title: "Habits" },
      { id: "reflections", icon: "pen", title: "Reflect" },
    ],
  },
];

const GUIDE_NODES = {
  weekly: {
    title: "Week summary",
    entryType: null,
    need: ["Timeframe (this week)"],
    optional: ["Area focus"],
    outcomeBadge: "Combines Health + Work",
    outcomeMain: "7-day overview in 1 reply",
    outcomeSub: "Pulls workouts, sleep, meals, tasks & habits together",
    defaults: { focus: "Everything (Health + Work)" },
  },
  monthly: {
    title: "Month summary",
    entryType: null,
    need: ["Timeframe (this month)"],
    optional: ["Trend focus"],
    outcomeBadge: "30-day review",
    outcomeMain: "Monthly trends & streaks",
    outcomeSub: "Shows consistency across all 6 logs",
    defaults: { focus: "Full month overview" },
  },
  insights: {
    title: "Patterns",
    entryType: null,
    need: ["Question connecting 2 areas"],
    optional: ["Timeframe"],
    outcomeBadge: "Cross-sync AI",
    outcomeMain: "Rest vs productivity link",
    outcomeSub: "Finds how sleep or workouts affect focus",
    defaults: { preset: "How does my sleep affect my tasks and focus?" },
  },
  workouts: {
    title: "Workouts",
    entryType: "workouts",
    need: ["Activity"],
    optional: ["Duration", "Calories", "Day"],
    outcomeBadge: "Saved to Health",
    outcomeMain: "Workouts +1",
    outcomeSub: "Updates This week & 7-day dot strip",
    defaults: { activity: "Running", duration: "30 min", when: "today", calories: "" },
  },
  meals: {
    title: "Meals",
    entryType: "meals",
    need: ["Meal type"],
    optional: ["Food", "Calories", "Day"],
    outcomeBadge: "Saved to Health",
    outcomeMain: "Meals +1",
    outcomeSub: "Shown under Show all & Health tab",
    defaults: { mealType: "Lunch", food: "dal rice", calories: "", when: "today" },
  },
  sleep: {
    title: "Sleep",
    entryType: "sleep",
    need: ["Hours slept"],
    optional: ["Quality", "Day"],
    outcomeBadge: "Saved to Health",
    outcomeMain: "Sleep nights +1",
    outcomeSub: "Updates sleep nights in This week",
    defaults: { hours: "7.5", quality: "Good", when: "last night" },
  },
  tasks: {
    title: "Tasks",
    entryType: "tasks",
    need: ["Task title"],
    optional: ["Priority", "Due date"],
    outcomeBadge: "Saved to Work",
    outcomeMain: "Task added / updated",
    outcomeSub: "Say 'Mark done' later to tick it off",
    defaults: { mode: "Add task", title: "Finish report", priority: "high", due: "today" },
  },
  habits: {
    title: "Habits",
    entryType: "habits",
    need: ["Habit + unit", "Frequency", "Target"],
    optional: ["Say 'I finished' for streak"],
    outcomeBadge: "Saved to Habits",
    outcomeMain: "Streak tracked",
    outcomeSub: "Increments current & longest streak",
    defaults: { mode: "Create habit", name: "Drink water (L)", frequency: "daily", target: "2.5" },
  },
  reflections: {
    title: "Reflect",
    entryType: "reflections",
    need: ["Ask to save reflection", "Note"],
    optional: ["Mood", "Day"],
    outcomeBadge: "Saved to Journal",
    outcomeMain: "Reflection kept",
    outcomeSub: "Only saved when you ask to store it",
    defaults: { note: "Felt focused after morning walk", mood: "Good", when: "today" },
  },
};

const builderDrafts = Object.fromEntries(
  Object.entries(GUIDE_NODES).map(([key, cfg]) => [key, { ...cfg.defaults }])
);

function localDateIso(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function buildTreePrompt(nodeId) {
  const d = builderDrafts[nodeId] || {};
  if (nodeId === "weekly") {
    if (d.focus === "Sleep & Workouts") return "How did my sleep and workouts go this week?";
    if (d.focus === "Tasks & Habits") return "Summarize my tasks and habit streaks for this week.";
    return "Give me my complete progress summary for this week across health and productivity.";
  }
  if (nodeId === "monthly") {
    if (d.focus === "Sleep & Fitness trends") return "Show my monthly sleep and workout trends over the past 30 days.";
    if (d.focus === "Productivity & Streaks") return "Summarize my monthly tasks, habit streaks, and reflections.";
    return "Show my complete progress for this month across health and productivity.";
  }
  if (nodeId === "workouts") {
    const act = (d.activity || "workout").trim();
    const dur = d.duration && d.duration !== "Skip" ? ` for ${d.duration}` : "";
    const cal = String(d.calories || "").trim();
    const calText = cal ? `, burned ${cal} kcal` : "";
    return `Log a ${act} session${dur} ${d.when || "today"}${calText}.`;
  }
  if (nodeId === "meals") {
    const meal = (d.mealType || "Lunch").toLowerCase();
    const food = (d.food || "").trim();
    const cal = String(d.calories || "").trim();
    const foodText = food ? `: ${food}` : "";
    const calText = cal ? ` (${cal} kcal)` : "";
    return `Log ${meal} ${d.when || "today"}${foodText}${calText}.`;
  }
  if (nodeId === "sleep") {
    const hours = String(d.hours || "7.5").trim();
    const qual = d.quality && d.quality !== "Skip" ? `, ${d.quality.toLowerCase()} quality` : "";
    return `I slept ${hours} hours ${d.when || "last night"}${qual}.`;
  }
  if (nodeId === "tasks") {
    if (d.mode === "View open tasks") return "What open tasks do I have right now?";
    if (d.mode === "Mark task done") {
      return `Mark my task "${(d.title || "Finish project presentation").trim()}" as completed.`;
    }
    const prio = d.priority ? `, ${d.priority} priority` : "";
    const due = d.due ? `, due ${d.due}` : "";
    return `Add task: ${(d.title || "Finish project presentation").trim()}${prio}${due}.`;
  }
  if (nodeId === "habits") {
    const name = (d.name || "Drink water (L)").trim();
    if (d.mode === "Log today's streak") return `I completed my "${name}" habit today.`;
    if (d.mode === "Deactivate habit") return `Deactivate my "${name}" habit.`;
    return `Create a ${d.frequency || "daily"} habit "${name}" with target ${d.target || "1"}.`;
  }
  if (nodeId === "reflections") {
    const mood = d.mood && d.mood !== "Skip" ? ` (mood: ${d.mood})` : "";
    return `Save a reflection for ${d.when || "today"}: ${(d.note || "Felt focused today").trim()}${mood}.`;
  }
  return (d.preset || "How does my sleep affect my tasks and focus?").trim();
}

function setAuthStatus(message, isError = false) {
  const status = document.querySelector("#auth-status");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("has-message", Boolean(message));
  status.classList.toggle("error", Boolean(isError && message));
}

function setFieldError(inputSelector, errorSelector, message = "") {
  const input = document.querySelector(inputSelector);
  const errorEl = document.querySelector(errorSelector);
  if (input) {
    input.classList.toggle("is-invalid", Boolean(message));
    input.setAttribute("aria-invalid", message ? "true" : "false");
  }
  if (errorEl) errorEl.textContent = message;
}

function validateAuthField(field) {
  if (field === "email") {
    const email = document.querySelector("#auth-email")?.value.trim() || "";
    if (!email) {
      setFieldError("#auth-email", "#auth-email-error", "Enter your email address.");
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setFieldError("#auth-email", "#auth-email-error", "Enter a valid email address.");
      return false;
    }
    setFieldError("#auth-email", "#auth-email-error", "");
    return true;
  }

  const password = document.querySelector("#auth-password")?.value || "";
  if (!password) {
    setFieldError("#auth-password", "#auth-password-error", "Enter your password.");
    return false;
  }
  if (password.length < 6) {
    setFieldError("#auth-password", "#auth-password-error", "Password must be at least 6 characters.");
    return false;
  }
  setFieldError("#auth-password", "#auth-password-error", "");
  return true;
}

function updateAuthScreen() {
  const gate = document.querySelector("#auth-gate");
  const shell = document.querySelector(".app-shell");
  gate?.classList.toggle("is-hidden", Boolean(session));
  shell?.classList.toggle("is-hidden", !session);
  document.body.classList.toggle("auth-open", !session);
  window.nexusLanding?.syncVisibility?.();
}

function updateAuthMode() {
  const signup = authMode === "signup";
  document.querySelector("#auth-kicker").textContent = signup ? "New account" : "Sign in";
  document.querySelector("#auth-title").textContent = signup ? "Create your account" : "Welcome back";
  document.querySelector("#auth-copy").textContent = signup
    ? "Start logging your health and work in one line."
    : "Sign in to your personal chief of staff.";

  const submitLabel = document.querySelector("#auth-submit-label");
  if (submitLabel) submitLabel.textContent = signup ? "Create account" : "Sign in";
  else document.querySelector("#auth-submit").textContent = signup ? "Create account" : "Sign in";

  document.querySelector("#auth-toggle").textContent = signup
    ? "Already have an account? Sign in"
    : "Need an account? Sign up";
  const passwordEl = document.querySelector("#auth-password");
  if (passwordEl) {
    passwordEl.autocomplete = signup ? "new-password" : "current-password";
    passwordEl.placeholder = signup ? "At least 6 characters" : "Your password";
  }

  const reassuranceEl = document.querySelector("#auth-reassurance");
  if (reassuranceEl) {
    reassuranceEl.textContent = signup
      ? "Create your account with email or Google. Daily AI credits are tracked in your workspace."
      : "Sign in with email or Google. Daily AI credits are tracked in your workspace.";
  }

  const segmented = document.querySelector("#auth-segmented");
  segmented?.classList.toggle("is-signup", signup);
  segmented?.querySelectorAll("[data-auth-tab]").forEach(tab => {
    const active = tab.dataset.authTab === authMode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
  });

  const headerCopy = document.querySelector("#auth-mode-copy");
  if (headerCopy) {
    headerCopy.classList.remove("is-entering");
    void headerCopy.offsetWidth;
    headerCopy.classList.add("is-entering");
  }
}

function setAuthMode(nextMode) {
  const normalized = nextMode === "signup" ? "signup" : "signin";
  if (authMode !== normalized) {
    authMode = normalized;
    updateAuthMode();
    setAuthStatus("");
  } else {
    updateAuthMode();
  }
  setFieldError("#auth-email", "#auth-email-error", "");
  setFieldError("#auth-password", "#auth-password-error", "");
}

window.setNexusAuthMode = setAuthMode;

function togglePasswordVisibility() {
  const input = document.querySelector("#auth-password");
  const btn = document.querySelector("#auth-password-toggle");
  if (!input || !btn) return;
  const showing = input.type === "text";
  input.type = showing ? "password" : "text";
  btn.setAttribute("aria-pressed", String(!showing));
  btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
  btn.title = showing ? "Show password" : "Hide password";
  btn.querySelector(".eye-open")?.classList.toggle("is-hidden", !showing);
  btn.querySelector(".eye-closed")?.classList.toggle("is-hidden", showing);
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  const emailValid = validateAuthField("email");
  const passwordValid = validateAuthField("password");
  if (!emailValid || !passwordValid) {
    document.querySelector(!emailValid ? "#auth-email" : "#auth-password")?.focus();
    return;
  }

  if (!supabaseClient) {
    setAuthStatus("Add your Supabase URL and anon key in config.js first.", true);
    return;
  }

  const email = document.querySelector("#auth-email").value.trim();
  const password = document.querySelector("#auth-password").value;
  const submit = document.querySelector("#auth-submit");
  const submitLabel = document.querySelector("#auth-submit-label");
  submit.disabled = true;
  submit.classList.add("is-loading");
  submit.setAttribute("aria-busy", "true");
  if (submitLabel) submitLabel.textContent = authMode === "signup" ? "Creating account..." : "Signing in...";
  setAuthStatus(authMode === "signup" ? "Creating your account..." : "Signing you in...");

  const result = authMode === "signup"
    ? await supabaseClient.auth.signUp({ email, password })
    : await supabaseClient.auth.signInWithPassword({ email, password });

  submit.disabled = false;
  submit.classList.remove("is-loading");
  submit.removeAttribute("aria-busy");
  updateAuthMode();

  if (result.error) {
    setAuthStatus(result.error.message, true);
    return;
  }

  if (authMode === "signup" && !result.data.session) {
    setAuthStatus("Check your email to confirm your account, then sign in.");
    return;
  }

  setAuthStatus("");
}

async function signInWithGoogle() {
  if (!supabaseClient) {
    setAuthStatus("Add your Supabase URL and anon key in config.js first.", true);
    return;
  }
  const googleBtn = document.querySelector("#auth-google");
  const googleLabel = document.querySelector("#auth-google-label");
  if (googleBtn) googleBtn.disabled = true;
  if (googleLabel) googleLabel.textContent = "Opening Google...";
  setAuthStatus("Opening Google sign in...");
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  });
  if (error) {
    if (googleBtn) googleBtn.disabled = false;
    if (googleLabel) googleLabel.textContent = "Continue with Google";
    setAuthStatus(error.message, true);
  }
}

async function signOut() {
  closeProfileMenu();
  if (!supabaseClient) return;
  const { error } = await supabaseClient.auth.signOut();
  if (error) toast(error.message);
}

function updateCreditsFromPayload(credits) {
  if (!credits || typeof credits !== "object") return;
  const limit = Number(credits.limit ?? creditsState.limit ?? 10);
  const used = Number(credits.used ?? 0);
  const remaining = Number(credits.remaining ?? Math.max(0, limit - used));
  creditsState = {
    used,
    limit,
    remaining: Math.max(0, remaining),
    limitEnabled: Boolean(credits.limit_enabled),
    loaded: true,
  };
  renderCreditsBadge();
}

function renderCreditsBadge() {
  const pill = document.querySelector("#credit-pill");
  const text = document.querySelector("#credit-pill-text");
  if (!pill || !text) return;

  if (!creditsState.loaded) {
    text.textContent = `— of ${creditsState.limit} credits`;
    pill.classList.remove("low", "empty");
    return;
  }

  text.textContent = `${creditsState.remaining} of ${creditsState.limit} credits`;
  pill.classList.toggle("empty", creditsState.remaining === 0);
  pill.classList.toggle("low", creditsState.remaining > 0 && creditsState.remaining <= 2);
  pill.title = creditsState.limitEnabled
    ? `${creditsState.used} used of ${creditsState.limit} daily AI credits`
    : `${creditsState.used} used of ${creditsState.limit} daily AI credits (soft counter — enforcement off)`;
}

async function loadAccountProfile() {
  if (!session) return;
  const response = await authenticatedFetch("/me");
  if (!response.ok) return;
  const payload = await response.json();
  if (payload.credits) {
    updateCreditsFromPayload(payload.credits);
    const stripHost = document.querySelector("#week-strip-host");
    if (stripHost) stripHost.innerHTML = renderWeekDotsStrip();
  }
  const avatar = document.querySelector("#profile-avatar");
  const profileName = document.querySelector("#profile-name");
  const profileEmail = document.querySelector("#profile-email");
  const profileButton = document.querySelector("#profile-button");
  if (payload.email) {
    const cleanEmail = String(payload.email).trim();
    const handle = cleanEmail.split("@")[0] || "Account";
    if (avatar) avatar.textContent = cleanEmail[0]?.toUpperCase() || "A";
    if (profileName) profileName.textContent = handle;
    if (profileEmail) profileEmail.textContent = cleanEmail;
    if (profileButton) profileButton.title = `${cleanEmail} — Account menu`;
  }
}

async function boot() {
  document.querySelector("#auth-form").addEventListener("submit", handleAuthSubmit);
  document.querySelector("#auth-google").addEventListener("click", signInWithGoogle);
  document.querySelector("#logout-button").addEventListener("click", signOut);
  document.querySelector("#auth-toggle").addEventListener("click", () => {
    setAuthMode(authMode === "signin" ? "signup" : "signin");
  });
  document.querySelector("#auth-password-toggle")?.addEventListener("click", togglePasswordVisibility);

  const emailInput = document.querySelector("#auth-email");
  const passwordInput = document.querySelector("#auth-password");
  emailInput?.addEventListener("blur", () => {
    if (emailInput.value.trim()) validateAuthField("email");
  });
  emailInput?.addEventListener("input", () => {
    if (emailInput.classList.contains("is-invalid")) validateAuthField("email");
  });
  passwordInput?.addEventListener("blur", () => {
    if (passwordInput.value) validateAuthField("password");
  });
  passwordInput?.addEventListener("input", () => {
    if (passwordInput.classList.contains("is-invalid")) validateAuthField("password");
  });

  const segTabs = Array.from(document.querySelectorAll("[data-auth-tab]"));
  segTabs.forEach((tab, index) => {
    tab.addEventListener("click", () => setAuthMode(tab.dataset.authTab));
    tab.addEventListener("keydown", event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const nextTab = segTabs[(index + (event.key === "ArrowRight" ? 1 : -1) + segTabs.length) % segTabs.length];
      setAuthMode(nextTab.dataset.authTab);
      nextTab.focus();
    });
  });

  updateAuthMode();

  if (!supabaseClient) {
    updateAuthScreen();
    setAuthStatus("Add your Supabase URL and anon key in config.js first.", true);
    return;
  }

  const { data: sessionData } = await supabaseClient.auth.getSession();
  session = sessionData.session;
  sessionUserId = session?.user?.id || null;
  updateAuthScreen();
  if (session) {
    beginNewAppChat();
    setView("chat");
    loadAccountProfile().catch(() => { });
    loadThreads().catch(() => { });
    loadBackendLogs().catch(error => toast(error.message));
  }

  supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
    const nextUserId = nextSession?.user?.id || null;
    const userChanged = nextUserId !== sessionUserId;
    session = nextSession;
    sessionUserId = nextUserId;
    if (userChanged) {
      data.activityDates = [];
      beginNewAppChat();
    }
    updateAuthScreen();
    if (session) {
      render();
      loadAccountProfile().catch(() => { });
      loadThreads().catch(() => { });
      loadBackendLogs().catch(error => toast(error.message));
    }
  });
}

async function authenticatedFetch(path, options = {}) {
  if (!supabaseClient) throw new Error("Supabase client is not configured");
  const { data: sessionData } = await supabaseClient.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error("No authenticated session");

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${accessToken}`);
  return fetch(`${API_BASE}${path}`, { ...options, headers });
}

async function loadThreads() {
  if (!session) return;
  const response = await authenticatedFetch("/threads");
  if (!response.ok) throw new Error(`Thread request failed (${response.status})`);
  const payload = await response.json();
  threads = payload.threads || [];
  renderRecentChats();
  const stripHost = document.querySelector("#week-strip-host");
  if (stripHost) stripHost.innerHTML = renderWeekDotsStrip();
  if (currentView === "history") render();
}

function cleanNoneDetail(text) {
  return String(text || "")
    .replace(/\b(?:Duration|Calories Burned|Calories|Notes|Description|Mood):\s*None\.?\s*/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeBackendLog(item, index) {
  const sourceType = item.source_type || item.sourceType || "memory";
  const sourceId = item.source_id ?? item.sourceId ?? index;
  const labels = {
    workouts: "Workout",
    meals: "Meal",
    sleep_logs: "Sleep",
    tasks: "Task",
    habits: "Habit",
    reflections: "Reflection",
  };
  const raw = typeof item.content === "string" ? item.content : "";
  let parsed = null;
  if (raw.trim().startsWith("{")) {
    try { parsed = JSON.parse(raw); } catch { }
  }

  let title = labels[sourceType] || "Saved entry";
  let detail = cleanNoneDetail(raw) || "Saved by Arc";
  let status = parsed?.status || item.status || "";
  let frequency = parsed?.frequency || "";
  let due = parsed?.due_date || item.due_date || "";
  let eventDate = parsed?.workout_date || parsed?.meal_date || parsed?.sleep_date || parsed?.reflection_date || "";
  let sleepHours = parsed?.sleep_hours != null ? Number(parsed.sleep_hours) : null;

  if (parsed) {
    if (sourceType === "workouts") {
      title = parsed.workout_type || "Workout";
      detail = [parsed.duration_minutes ? `${parsed.duration_minutes} min` : "", parsed.calories_burned ? `${parsed.calories_burned} kcal` : "", parsed.notes].filter(Boolean).join(" · ") || "Workout logged";
    } else if (sourceType === "meals") {
      title = parsed.meal_type || "Meal";
      detail = [parsed.description, parsed.calories ? `${parsed.calories} kcal` : ""].filter(Boolean).join(" · ") || "Meal logged";
    } else if (sourceType === "sleep_logs") {
      title = parsed.sleep_hours != null ? `${parsed.sleep_hours}h sleep` : "Sleep";
      detail = [parsed.sleep_quality ? `Quality: ${parsed.sleep_quality}` : "", parsed.notes].filter(Boolean).join(" · ") || "Sleep logged";
    } else if (sourceType === "tasks") {
      title = parsed.title || "Task";
      detail = parsed.description || (parsed.priority ? `${parsed.priority} priority` : "Task");
    } else if (sourceType === "habits") {
      title = parsed.name || "Habit";
      detail = [parsed.description, parsed.target_count ? `Target: ${parsed.target_count}` : "", parsed.current_streak != null ? `Streak: ${parsed.current_streak}` : ""].filter(Boolean).join(" · ");
    } else if (sourceType === "reflections") {
      title = parsed.mood ? `Reflection (${parsed.mood})` : "Reflection";
      detail = parsed.content || "Reflection";
    }
  } else if (raw) {
    const dateMatch = raw.match(/(?:Due\s+)?Date:\s*(\d{4}-\d{2}-\d{2})/i);
    if (dateMatch) eventDate = dateMatch[1];

    if (sourceType === "workouts") {
      const m = raw.match(/^Workout:\s*(.*?)(?:\.\s*(?:Duration|Calories|Notes|Date):|$)/i);
      if (m?.[1]) title = m[1].trim();
    } else if (sourceType === "meals") {
      const m = raw.match(/^Meal:\s*(.*?)(?:\.\s*(?:Description|Calories|Date):|$)/i);
      if (m?.[1]) title = m[1].trim();
    } else if (sourceType === "sleep_logs") {
      const m = raw.match(/^Sleep:\s*(.*?)(?:\.\s*(?:Quality|Notes|Date):|$)/i);
      if (m?.[1]) title = m[1].trim();
      const hrs = raw.match(/Sleep:\s*(\d+(?:\.\d+)?)\s*hours?/i);
      if (hrs?.[1]) sleepHours = Number(hrs[1]);
    } else if (sourceType === "tasks") {
      const m = raw.match(/^Task:\s*(.*?)(?:\.\s*(?:Description|Status|Priority|Due date):|$)/i);
      if (m?.[1]) title = m[1].trim();
      const s = raw.match(/Status:\s*([^.]+)/i);
      if (s?.[1]) status = s[1].trim().toLowerCase();
      const d = raw.match(/Due date:\s*(\d{4}-\d{2}-\d{2})/i);
      if (d?.[1]) due = d[1];
    } else if (sourceType === "habits") {
      const m = raw.match(/^Habit:\s*(.*?)(?:\.\s*(?:Description|Frequency|Target|Current|Active):|$)/i);
      if (m?.[1]) title = m[1].trim();
      const f = raw.match(/Frequency:\s*([^.]+)/i);
      if (f?.[1]) frequency = f[1].trim();
    } else if (sourceType === "reflections") {
      const m = raw.match(/^Reflection:\s*(.*?)(?:\.\s*(?:Mood|Date):|$)/i);
      if (m?.[1]) detail = m[1].trim();
      const mood = raw.match(/Mood:\s*([^.]+)/i);
      if (mood?.[1] && !/not specified/i.test(mood[1])) title = `Reflection (${mood[1].trim()})`;
    }
  }

  /* Do NOT fabricate createdAt = today when match_memories omits created_at */
  const realCreatedAt = item.created_at || item.createdAt || (eventDate ? `${eventDate}T12:00:00.000Z` : "");

  return {
    id: `backend-${sourceType}-${sourceId}`,
    title,
    detail,
    status,
    frequency,
    due,
    eventDate,
    sleepHours: Number.isFinite(sleepHours) ? sleepHours : null,
    createdAt: realCreatedAt,
    sourceType,
  };
}

function mergeBackendRecords(existing, incoming) {
  const records = new Map(existing.map(item => [String(item.id), item]));
  incoming.forEach(item => records.set(String(item.id), item));
  return [...records.values()];
}

async function loadBackendLogs() {
  if (!session) return;
  logsLoading = true;
  render();
  try {
    const [healthResponse, productivityResponse] = await Promise.all([
      authenticatedFetch("/logs?domain=health&query=recent%20activities&limit=20"),
      authenticatedFetch("/logs?domain=productivity&query=recent%20activities&limit=20"),
    ]);
    if (!healthResponse.ok || !productivityResponse.ok) {
      throw new Error("Backend logs could not be loaded");
    }

    const healthPayload = await healthResponse.json();
    const productivityPayload = await productivityResponse.json();
    const healthLogs = (healthPayload.logs || []).map(normalizeBackendLog);
    const productivityLogs = (productivityPayload.logs || []).map(normalizeBackendLog);

    backendLogs = { health: healthLogs, productivity: productivityLogs };
    data.workouts = mergeBackendRecords(data.workouts, healthLogs.filter(item => item.sourceType === "workouts"));
    data.meals = mergeBackendRecords(data.meals, healthLogs.filter(item => item.sourceType === "meals"));
    data.sleep = mergeBackendRecords(data.sleep, healthLogs.filter(item => item.sourceType === "sleep_logs"));
    data.tasks = mergeBackendRecords(data.tasks, productivityLogs.filter(item => item.sourceType === "tasks"));
    data.habits = mergeBackendRecords(data.habits, productivityLogs.filter(item => item.sourceType === "habits"));
    data.reflections = mergeBackendRecords(data.reflections, productivityLogs.filter(item => item.sourceType === "reflections"));
    saveData();
  } finally {
    logsLoading = false;
    render();
  }
}

async function openThread(threadId) {
  const response = await authenticatedFetch(`/threads/${encodeURIComponent(threadId)}/messages`);
  if (!response.ok) throw new Error(`Message request failed (${response.status})`);
  const payload = await response.json();
  currentThreadId = payload.thread_id;
  data.activeThreadId = currentThreadId;
  openThreadMenuId = null;
  data.messages = (payload.messages || []).map(message => ({
    role: message.role === "human" ? "user" : message.role === "ai" ? "assistant" : message.role,
    text: message.content,
    time: Date.now(),
    timeLabel: timeNow(),
  }));
  saveData();
  setView("chat");
  renderRecentChats();
}

function visibleThreads() {
  const hiddenThreadIds = new Set(data.hiddenThreadIds || []);
  return threads.filter(thread => !hiddenThreadIds.has(String(thread.id)));
}

function getThreadTitle(thread) {
  return thread.title || data.threadTitles?.[String(thread.id)] || "Untitled conversation";
}

function renderRecentChats() {
  const list = document.querySelector("#recent-chats");
  if (!list) return;

  const recentThreads = visibleThreads().slice(0, 8);
  list.innerHTML = recentThreads.length
    ? recentThreads.map(thread => {
      const threadId = String(thread.id);
      const isActive = threadId === String(currentThreadId);
      const menuIsOpen = threadId === openThreadMenuId;
      const title = getThreadTitle(thread);
      return `<div class="recent-chat-item ${isActive ? "active" : ""}">
          <button class="recent-chat-open" type="button" data-sidebar-thread-id="${esc(threadId)}" title="${esc(title)}">${icon("chat")}<strong>${esc(title)}</strong></button>
          <button class="thread-more-button" type="button" data-thread-menu="${esc(threadId)}" aria-label="Options for ${esc(title)}" aria-expanded="${menuIsOpen}">${icon("moreHorizontal")}</button>
          ${menuIsOpen ? `<div class="thread-menu" role="menu"><button type="button" role="menuitem" data-hide-thread="${esc(threadId)}">Delete chat</button></div>` : ""}
        </div>`;
    }).join("")
    : `<p class="recent-chat-empty">Your recent chats will appear here.</p>`;

  list.querySelectorAll("[data-sidebar-thread-id]").forEach(button => {
    button.addEventListener("click", () => openThread(button.dataset.sidebarThreadId).catch(error => toast(error.message)));
  });
  list.querySelectorAll("[data-thread-menu]").forEach(button => {
    button.addEventListener("click", event => {
      event.stopPropagation();
      openThreadMenuId = openThreadMenuId === button.dataset.threadMenu ? null : button.dataset.threadMenu;
      renderRecentChats();
    });
  });
  list.querySelectorAll("[data-hide-thread]").forEach(button => {
    button.addEventListener("click", () => hideThreadFromSidebar(button.dataset.hideThread));
  });
}

function hideThreadFromSidebar(threadId) {
  data.hiddenThreadIds = [...new Set([...(data.hiddenThreadIds || []), String(threadId)])];
  openThreadMenuId = null;

  if (String(currentThreadId) === String(threadId)) {
    currentThreadId = null;
    data.activeThreadId = null;
    data.messages = structuredClone(initialData.messages);
    setView("chat");
  }

  saveData();
  renderRecentChats();
  if (currentView === "history") render();
  toast("Chat removed from this browser.");
}

function loadData() {
  try { return { ...structuredClone(initialData), ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") }; }
  catch { return structuredClone(initialData); }
}

function saveData() { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }
function esc(value = "") { return String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function fmtDate(value, options = { month: "short", day: "numeric" }) {
  if (!value) return "Saved";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Saved" : new Intl.DateTimeFormat(undefined, options).format(d);
}
function timeNow() { return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date()); }
function id() { return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`; }

function toast(message) {
  const el = document.querySelector("#toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function setView(view) {
  const existingInput = document.querySelector("#chat-input");
  if (existingInput) chatDraft = existingInput.value;
  currentView = view;
  const titles = { chat: "Chat", health: "Health", productivity: "Productivity", history: "History" };
  document.body.classList.toggle("view-chat", view === "chat");
  document.querySelectorAll(".nav-link").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  const titleEl = document.querySelector("#current-section");
  if (titleEl) titleEl.textContent = titles[view] || view;
  const drawerBtn = document.querySelector("#insights-drawer-toggle");
  if (drawerBtn) drawerBtn.classList.toggle("is-hidden", view !== "chat");
  setInsightsDrawer(false);
  closeProfileMenu();
  render();
  document.querySelector("#sidebar")?.classList.remove("open");
  document.querySelector(".mobile-backdrop")?.classList.remove("open");
}

function header(eyebrow, title, subtitle, action = "") {
  return `<div class="page-heading"><div><span class="hero-eyebrow">${eyebrow}</span><h1>${title}</h1><p>${subtitle}</p></div>${action ? `<div class="page-actions">${action}</div>` : ""}</div>`;
}

function addMenuButton(label, domain) {
  return `<button class="button button-primary" data-add-menu="${domain}">${icon("plus")}<span>${label}</span></button>`;
}

function emptyState(iconName, title, detail) {
  return `<div class="empty-state"><div class="empty-icon">${icon(iconName)}</div><strong>${title}</strong><span>${detail}</span></div>`;
}

function sorted(items) {
  return [...items].sort((a, b) => itemTimestamp(b) - itemTimestamp(a));
}

function recordActivityToday() {
  const today = localDateIso();
  data.activityDates = [...new Set([...(data.activityDates || []), today])];
  saveData();
}

function render() {
  const root = document.querySelector("#view-host");
  if (!root) return;
  root.innerHTML = currentView === "chat"
    ? renderChat()
    : currentView === "health"
      ? renderHealth()
      : currentView === "productivity"
        ? renderProductivity()
        : renderHistory();
  bindViewEvents();
  renderCreditsBadge();
  if (currentView === "chat") requestAnimationFrame(scrollChatToLatest);
}

function scrollChatToLatest() {
  const messages = document.querySelector("#chat-messages");
  if (messages) messages.scrollTop = messages.scrollHeight;
}

function parseStructuredActionBlock(blockText) {
  const rawLines = String(blockText || "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  if (!rawLines.length) return null;

  const firstClean = rawLines[0].replace(/^[-*•]\s*/, "");
  const actionMatch = firstClean.match(/^(?:\*\*)?Action(?:\*\*)?\s*:\s*(.+)$/i);
  if (!actionMatch) return null;

  const actionTitle = actionMatch[1].replace(/\*\*/g, "").trim();
  const rows = [];
  for (let i = 1; i < rawLines.length; i += 1) {
    const line = rawLines[i].replace(/^[-*•]\s*/, "");
    const kvMatch = line.match(/^(?:\*\*)?([^:*\n]{1,40})(?:\*\*)?\s*:\s*(.*)$/);
    if (!kvMatch) {
      if (isStreamingReply && i === rawLines.length - 1 && !line.includes(" ")) {
        continue;
      }
      return null;
    }
    const key = kvMatch[1].trim();
    const val = kvMatch[2].replace(/\*\*/g, "").trim();
    if (key && val) rows.push({ key, val });
  }

  return `<div class="reply-structured-card"><div class="reply-action-pill">Action: ${esc(actionTitle)}</div>${rows.length ? `<div class="reply-kv-list">${rows.map(r => `<div class="reply-kv-row"><span class="reply-kv-key">${esc(r.key)}</span><strong class="reply-kv-val">${esc(r.val)}</strong></div>`).join("")}</div>` : ""}</div>`;
}

function renderAssistantMarkdown(text) {
  const raw = String(text || "");
  // Separate markdown headings and Action: headers so mixed synthesis replies parse dynamically
  const normalized = raw
    .replace(/\r\n/g, "\n")
    .replace(/(^|\n)(#{1,4}\s+[^\n]+)\n(?![\n#])/g, "$1$2\n\n")
    .replace(/(^|\n)(?=(?:[-*•]\s*)?(?:\*\*)?Action(?:\*\*)?\s*:)/gi, "$1\n")
    .trim();

  const blocks = normalized.split(/\n{2,}/).filter(Boolean);
  const renderedBlocks = blocks.map(block => {
    const cardHtml = parseStructuredActionBlock(block);
    if (cardHtml) return cardHtml;
    if (!window.marked || !window.DOMPurify) return `<p>${esc(block)}</p>`;
    return window.DOMPurify.sanitize(window.marked.parse(block, { breaks: true }));
  });

  return renderedBlocks.join("");
}

function itemRealDateIso(item) {
  const rawDate = item.eventDate || item.workout_date || item.meal_date || item.sleep_date || item.reflection_date || item.due || "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return rawDate;
  if (item.createdAt) {
    const d = new Date(item.createdAt);
    if (!Number.isNaN(d.getTime())) return localDateIso(d);
  }
  return "";
}

function isItemLoggedToday(item) {
  const today = localDateIso();
  const explicitDate = item.eventDate || item.workout_date || item.meal_date || item.sleep_date || item.reflection_date || "";
  if (explicitDate) return explicitDate === today;
  if (!item.createdAt) return false;
  const d = new Date(item.createdAt);
  return !Number.isNaN(d.getTime()) && localDateIso(d) === today;
}

function itemTimestamp(item) {
  const rawDate = item.eventDate || item.workout_date || item.meal_date || item.sleep_date || item.reflection_date || "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return new Date(`${rawDate}T12:00:00`).getTime();
  }
  if (!item.createdAt) return 0;
  const ts = new Date(item.createdAt).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

function inRangeDays(items, days) {
  const cutoff = Date.now() - days * 864e5;
  return items.filter(item => itemTimestamp(item) >= cutoff);
}

function isFreshChat() {
  return !data.messages.some(msg => msg.role === "user");
}

function renderWeekDotsStrip() {
  /* Track only days the user actually used Nexus (threads, daily credits, or client actions today),
     NOT past event dates mentioned inside logged entries (e.g. logging Friday sleep on Sunday). */
  const usedDates = new Set();
  threads.forEach(thread => {
    [thread.created_at, thread.updated_at].forEach(ts => {
      if (!ts) return;
      const d = new Date(ts);
      if (!Number.isNaN(d.getTime())) usedDates.add(localDateIso(d));
    });
  });
  if (creditsState.loaded && creditsState.used > 0) {
    usedDates.add(localDateIso());
  }
  (data.activityDates || []).forEach(iso => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) usedDates.add(iso);
  });

  const todayIso = localDateIso();
  const days = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const iso = localDateIso(d);
    const shortLabel = new Intl.DateTimeFormat(undefined, { weekday: "narrow" }).format(d);
    const fullLabel = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(d);
    const hasUsed = usedDates.has(iso);
    days.push({ iso, shortLabel, fullLabel, hasUsed, isToday: iso === todayIso });
  }

  return `<div class="week-strip-box">
    <div class="week-strip-head">
      <span>Last 7 days used</span>
      <span class="num-mono">${days.filter(d => d.hasUsed).length}/7 days</span>
    </div>
    <div class="week-dots-row" role="list" aria-label="7 day usage dots">
      ${days.map(d => `<div class="day-dot-cell" role="listitem" title="${esc(d.fullLabel)}: ${d.hasUsed ? "Active" : "No activity"}" aria-label="${esc(d.fullLabel)}: ${d.hasUsed ? "Active" : "No activity"}">
        <span class="day-dot ${d.hasUsed ? "has-log" : ""} ${d.isToday ? "is-today" : ""}"></span>
        <span class="day-dot-label">${esc(d.shortLabel)}</span>
      </div>`).join("")}
    </div>
  </div>`;
}

function renderProgressCard() {
  const isMonth = progressRange === "month";
  const days = isMonth ? 30 : 7;
  const headingTitle = isMonth ? "This month" : "This week";
  const summaryPrompt = isMonth
    ? "Show my complete progress for this month across health and productivity."
    : "Give me my complete progress summary for this week across health and productivity.";

  if (logsLoading && !data.workouts.length && !data.sleep.length && !data.meals.length && !data.tasks.length) {
    return `<section class="progress-card" aria-label="This week summary" aria-busy="true">
      <div class="progress-head">
        <div>
          <h3 class="progress-title">${headingTitle}</h3>
          <div class="skeleton-block" style="width:150px;height:16px;margin-top:6px"></div>
        </div>
        <div class="range-toggle" role="group" aria-label="Progress timeframe">
          <button class="range-btn ${progressRange === "week" ? "active" : ""}" type="button" data-progress-range="week">7D</button>
          <button class="range-btn ${progressRange === "month" ? "active" : ""}" type="button" data-progress-range="month">30D</button>
        </div>
      </div>
      <div class="key-stats-list">
        <div class="skeleton-block" style="height:44px"></div>
        <div class="skeleton-block" style="height:44px"></div>
        <div class="skeleton-block" style="height:44px"></div>
      </div>
      <div class="skeleton-block" style="height:64px"></div>
      <div class="skeleton-block" style="height:38px"></div>
    </section>`;
  }

  const workouts = inRangeDays(data.workouts, days);
  const meals = inRangeDays(data.meals, days);
  const sleepEntries = inRangeDays(data.sleep, days);
  const reflections = inRangeDays(data.reflections, days);
  const openTasks = data.tasks.filter(isPendingTask).length;
  const completedTasks = data.tasks.length - openTasks;
  const activeHabits = data.habits.length;

  const isAllZero =
    workouts.length === 0 &&
    sleepEntries.length === 0 &&
    meals.length === 0 &&
    completedTasks === 0 &&
    openTasks === 0 &&
    activeHabits === 0 &&
    reflections.length === 0;

  const summaryParts = [];
  if (workouts.length > 0) summaryParts.push(`${workouts.length} ${workouts.length === 1 ? "workout" : "workouts"}`);
  if (completedTasks > 0) summaryParts.push(`${completedTasks} ${completedTasks === 1 ? "task" : "tasks"} done`);
  if (sleepEntries.length > 0) summaryParts.push(`${sleepEntries.length} sleep ${sleepEntries.length === 1 ? "night" : "nights"}`);
  if (summaryParts.length === 0 && openTasks > 0) summaryParts.push(`${openTasks} open ${openTasks === 1 ? "task" : "tasks"}`);
  const summaryLine = isAllZero
    ? "Start with one quick note in chat."
    : summaryParts.length > 0
      ? summaryParts.slice(0, 2).join(", ")
      : `${meals.length + activeHabits + reflections.length} items tracked`;

  const bodyContent = isAllZero
    ? `<div class="progress-zero-state">Nothing logged yet. Send your first note to start your week.</div>`
    : `<div class="key-stats-list">
        <button class="key-stat-row" type="button" data-open-guide="workouts">
          <span class="key-stat-left">${icon("activity")}<span>Workouts</span></span>
          <span class="key-stat-val">${workouts.length}</span>
        </button>
        <button class="key-stat-row" type="button" data-open-guide="sleep">
          <span class="key-stat-left">${icon("moon")}<span>Sleep nights logged</span></span>
          <span class="key-stat-val">${sleepEntries.length}</span>
        </button>
        <button class="key-stat-row" type="button" data-open-guide="tasks">
          <span class="key-stat-left">${icon("checkSquare")}<span>Tasks done</span></span>
          <span class="key-stat-val">${completedTasks}</span>
        </button>
      </div>
      <div id="week-strip-host">${renderWeekDotsStrip()}</div>
      <div>
        <button class="show-all-btn" id="show-all-btn" type="button" aria-expanded="${showAllStats}" aria-controls="extra-stats-panel">
          <span>Show all</span>
          ${icon(showAllStats ? "chevronDown" : "chevronRight")}
        </button>
        ${showAllStats ? `<div class="extra-stats-grid" id="extra-stats-panel" style="margin-top:8px">
          <button class="extra-stat-chip" type="button" data-open-guide="meals"><span>Meals</span><strong>${meals.length}</strong></button>
          <button class="extra-stat-chip" type="button" data-open-guide="habits"><span>Habits</span><strong>${activeHabits}</strong></button>
          <button class="extra-stat-chip" type="button" data-open-guide="reflections"><span>Reflections</span><strong>${reflections.length}</strong></button>
        </div>` : ""}
      </div>`;

  /* Hidden Today strip preserved cleanly per Safety Rule #4 & user decision A3 */
  const hiddenLegacyToday = `<div class="today-strip" hidden aria-hidden="true"></div>`;

  return `<section class="progress-card" aria-label="${headingTitle} progress summary">
    <div class="progress-head">
      <div>
        <h3 class="progress-title">${headingTitle}</h3>
        <p class="progress-summary-line">${esc(summaryLine)}</p>
      </div>
      <div class="range-toggle" role="group" aria-label="Progress timeframe">
        <button class="range-btn ${progressRange === "week" ? "active" : ""}" type="button" data-progress-range="week">7D</button>
        <button class="range-btn ${progressRange === "month" ? "active" : ""}" type="button" data-progress-range="month">30D</button>
      </div>
    </div>

    ${bodyContent}
    ${hiddenLegacyToday}

    <button class="button button-primary progress-review-btn" type="button" data-prompt="${esc(summaryPrompt)}">
      <span>${isMonth ? "See full month summary" : "See full week summary"}</span>
      ${icon("arrowUpRight")}
    </button>
  </section>`;
}

function renderChatEmptyState() {
  const tryAskingPrompts = [
    "How does my sleep affect my tasks?",
    "What should I focus on today?",
    "Review my open tasks and habit streaks",
  ];

  return `<div class="chat-empty-state" aria-label="Examples and getting started">
    <div class="empty-block">
      <div class="empty-block-label">Click an example to try it</div>
      <div class="example-note-grid">
        ${EMPTY_EXAMPLE_NOTES.map(ex => `<button class="example-note-card" type="button" data-prefill="${esc(ex.text)}">
          <span>“${esc(ex.text)}”</span>
          <span class="example-note-action">${ex.tag} ${icon("arrowUpRight")}</span>
        </button>`).join("")}
      </div>
    </div>

    <div class="sample-insight-card" aria-label="Sample weekly insight preview">
      <div class="sample-insight-head">
        <span class="sample-insight-title">${icon("sparkles")} Weekly insight</span>
        <span class="sample-badge">Example</span>
      </div>
      <p class="sample-insight-copy">On days you logged 7+ hrs of sleep and a short walk, you finished twice as many tasks and kept your water habit intact. 2 workouts logged so far—one more session hits your weekly rhythm.</p>
    </div>

    <div class="empty-block">
      <div class="empty-block-label">Try asking</div>
      <div class="try-asking-pills">
        ${tryAskingPrompts.map(p => `<button class="suggestion-pill" type="button" data-prompt="${esc(p)}"><span>${esc(p)}</span>${icon("arrowUpRight")}</button>`).join("")}
      </div>
    </div>
  </div>`;
}

function renderChat() {
  /* Empty-state example/sample cards kept in renderChatEmptyState() but omitted from #chat-messages per user feedback so chat stays roomy and uncluttered */
  const messagesHtml = data.messages.map(message =>
    `<article class="message ${message.role}">${message.role === "assistant" && message.meta ? `<div class="message-meta">${message.icon ? `<span class="material-symbols-outlined">${esc(message.icon)}</span>` : icon("sparkles")} ${esc(message.meta)}</div>` : ""}<div class="message-bubble">${message.role === "assistant" ? renderAssistantMarkdown(message.text) : esc(message.text)}</div><span class="message-time">${esc(message.timeLabel || timeNow())}</span></article>`
  ).join("");

  const activeIntentMeta = QUICK_INTENTS.find(intent => intent.id === activeIntent);
  const intentHelperHtml = activeIntentMeta
    ? `<div class="intent-helper"><span><strong>${esc(activeIntentMeta.label)}</strong> · ${esc(activeIntentMeta.summary)}</span><span class="intent-helper-actions"><button class="text-link" type="button" data-open-guide="${esc(activeIntentMeta.id)}">Guide</button><button class="text-link" type="button" id="clear-intent-btn">Hide</button></span></div>`
    : "";

  return `${header(
    "Your personal chief of staff",
    `Log your day in a line. See your week <span class="heading-accent">at a glance.</span>`,
    "Tell Arc what you did. It connects your health and work and shows how your week went."
  )}
    <div class="chat-layout">
      <section class="chat-panel">
        <div class="chat-topline">
          <div class="chat-agent"><span class="online-dot"></span>Arc assistant</div>
          <span class="caption">${isStreamingReply ? "Replying..." : "Ready"}</span>
        </div>
        <div class="chat-messages" id="chat-messages">${messagesHtml}</div>
        <form class="chat-compose" id="chat-form">
          <div class="intent-bar" role="toolbar" aria-label="Quick actions">
            ${PRIMARY_CHIPS.map(intent => `<button class="intent-chip ${activeIntent === intent.id ? "active" : ""}" type="button" data-intent-id="${esc(intent.id)}">${icon(intent.icon)}<span>${esc(intent.label)}</span></button>`).join("")}
            <div class="more-intents-wrap">
              <button class="intent-chip" id="more-intents-btn" type="button" aria-haspopup="menu" aria-expanded="${moreMenuOpen}" aria-controls="more-intents-menu">
                <span>More</span>
                ${icon("chevronDown")}
              </button>
              <div class="more-intents-menu ${moreMenuOpen ? "" : "is-hidden"}" id="more-intents-menu" role="menu" aria-labelledby="more-intents-btn">
                ${MORE_CHIPS.map(intent => `<button class="more-menu-item" type="button" role="menuitem" data-intent-id="${esc(intent.id)}">${icon(intent.icon)}<span>${esc(intent.label)}</span></button>`).join("")}
              </div>
            </div>
          </div>
          ${intentHelperHtml}
          <div class="compose-box">
            <textarea id="chat-input" rows="1" placeholder="Tell Arc what you did today, or ask how your week went..." aria-label="Message Arc"></textarea>
            <button class="send-button" type="submit" aria-label="Send message">${icon("send")}<span>Send</span></button>
          </div>
          <div class="compose-hint"><span>Enter to send, Shift Enter for new line</span><span></span></div>
        </form>
      </section>

      <aside class="suggestion-panel ${insightsDrawerOpen ? "drawer-open" : ""}" id="insights-panel" aria-label="Weekly summary panel">
        <div class="drawer-header-bar">
          <span>Summary</span>
          <button class="icon-button" id="drawer-close-btn" type="button" aria-label="Close summary drawer">${icon("x")}</button>
        </div>
        ${renderProgressCard()}
      </aside>
    </div>`;
}

function renderHealth() {
  const tabs = [["workouts", "Workouts"], ["meals", "Meals"], ["sleep", "Sleep"]];
  const config = { workouts: ["Workout", "activity"], meals: ["Meal", "utensils"], sleep: ["Sleep", "moon"] };
  const all = data[healthTab] || [];
  const latest = sorted(all);
  const stats = [
    ["Workouts this month", data.workouts.filter(x => isCurrentMonth(x.createdAt)).length, "Move at your own pace", "activity"],
    ["Meals logged", data.meals.filter(x => isCurrentMonth(x.createdAt)).length, "Small notes add up", "utensils"],
    ["Sleep entries", data.sleep.filter(x => isCurrentMonth(x.createdAt)).length, "Rest is part of progress", "moon"],
  ];
  const rows = latest.length
    ? latest.map(item => `<div class="entry-row"><div class="entry-glyph">${icon(config[healthTab][1])}</div><div class="entry-copy"><div class="entry-title">${esc(item.title)}</div><div class="entry-detail">${esc(item.detail || "Added to your health log")}</div></div><span class="entry-date">${fmtDate(item.eventDate || item.createdAt)}</span></div>`).join("")
    : emptyState(config[healthTab][1], `No ${healthTab} logged yet`, "Add your first entry to start building a picture.");
  return `${header("Health / Your log", `Take care of <span class="heading-accent">you.</span>`, "A simple place to keep track of movement, meals, and rest.", addMenuButton("Add health entry", "health"))}
    <div class="stat-grid">${stats.map(([label, value, foot, mark]) => `<article class="stat-card"><span class="stat-mark">${icon(mark)}</span><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></article>`).join("")}</div>
    <section class="section-card"><div class="section-card-head"><div class="tabs">${tabs.map(([key, label]) => `<button class="tab-button ${healthTab === key ? "active" : ""}" data-health-tab="${key}">${label}</button>`).join("")}</div><span>${all.length} ${all.length === 1 ? "entry" : "entries"}</span></div><div class="card-body"><div class="entry-list">${rows}</div></div></section>`;
}

function isCurrentMonth(value) {
  if (!value) return false;
  const d = new Date(value), now = new Date();
  return !Number.isNaN(d.getTime()) && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

function isPendingTask(task) {
  return task.status !== "completed" && !task.done;
}

function renderProductivity() {
  const tabs = [["tasks", "Tasks"], ["habits", "Habits"], ["reflections", "Reflections"]];
  const all = data[productivityTab] || [];
  let body = "";
  if (productivityTab === "tasks") {
    const pendingTasks = all.filter(isPendingTask);
    body = pendingTasks.length
      ? sorted(pendingTasks).map(task => `<div class="entry-row"><div class="entry-glyph">${icon("checkSquare")}</div><div class="entry-copy"><div class="entry-title">${esc(task.title)}</div><div class="entry-detail">${esc(task.detail || (task.due ? `Due ${fmtDate(task.due, { month: "short", day: "numeric" })}` : "Pending"))}</div></div><span class="entry-date">${fmtDate(task.due || task.createdAt)}</span></div>`).join("")
      : emptyState("checkSquare", "No pending tasks", "Your current task list is clear.");
  }
  if (productivityTab === "habits") {
    body = all.length
      ? sorted(all).map(habit => `<div class="entry-row"><div class="entry-glyph">${icon("repeat")}</div><div class="entry-copy"><div class="entry-title">${esc(habit.title)}</div><div class="entry-detail">${esc(habit.detail || "A small practice, repeated")}</div><span class="habit-streak">${esc(habit.frequency || "Daily")}</span></div><span class="entry-date">${fmtDate(habit.createdAt)}</span></div>`).join("")
      : emptyState("repeat", "No habits yet", "Choose one small thing you’d like to make a regular part of your day.");
  }
  if (productivityTab === "reflections") {
    body = all.length
      ? sorted(all).map(note => `<div class="entry-row"><div class="entry-glyph">${icon("pen")}</div><div class="entry-copy"><div class="reflection-box">${esc(note.detail || note.title)}</div></div><span class="entry-date">${fmtDate(note.eventDate || note.createdAt)}</span></div>`).join("")
      : emptyState("pen", "A little space to reflect", "Save a thought, a win, or something you want to remember.");
  }
  const taskCount = data.tasks.filter(isPendingTask).length;
  return `${header("Productivity / Your flow", `Make room for <span class="heading-accent">what matters.</span>`, "Tasks, habits, and reflections to help you find your rhythm.", addMenuButton("Add productivity entry", "productivity"))}
    <div class="stat-grid"><article class="stat-card"><span class="stat-mark">${icon("checkSquare")}</span><div class="stat-label">Open tasks</div><div class="stat-value">${taskCount}</div><div class="stat-foot">One step at a time</div></article><article class="stat-card"><span class="stat-mark">${icon("repeat")}</span><div class="stat-label">Active habits</div><div class="stat-value">${data.habits.length}</div><div class="stat-foot">Consistency over intensity</div></article><article class="stat-card"><span class="stat-mark">${icon("pen")}</span><div class="stat-label">Reflections</div><div class="stat-value">${data.reflections.length}</div><div class="stat-foot">Your thoughts, kept safe</div></article></div>
    <section class="section-card"><div class="section-card-head"><div class="tabs">${tabs.map(([key, label]) => `<button class="tab-button ${productivityTab === key ? "active" : ""}" data-productivity-tab="${key}">${label}</button>`).join("")}</div><span>${all.length} ${all.length === 1 ? "item" : "items"}</span></div><div class="card-body"><div class="entry-list">${body}</div></div></section>`;
}

function historyRows() {
  const records = [
    ...data.workouts.map(x => ({ ...x, domain: "health", kind: "Workout", icon: "activity" })),
    ...data.meals.map(x => ({ ...x, domain: "health", kind: "Meal", icon: "utensils" })),
    ...data.sleep.map(x => ({ ...x, domain: "health", kind: "Sleep", icon: "moon" })),
    ...data.tasks.map(x => ({ ...x, domain: "productivity", kind: "Task", icon: "checkSquare" })),
    ...data.habits.map(x => ({ ...x, domain: "productivity", kind: "Habit", icon: "repeat" })),
    ...data.reflections.map(x => ({ ...x, domain: "productivity", kind: "Reflection", icon: "pen" })),
  ];
  const cutoff = historyFilters.range === "week" ? Date.now() - 7 * 864e5 : historyFilters.range === "month" ? Date.now() - 30 * 864e5 : 0;
  const query = historyFilters.search.toLowerCase();
  return sorted(records).filter(x => (historyFilters.domain === "all" || x.domain === historyFilters.domain) && (cutoff === 0 || itemTimestamp(x) >= cutoff) && (!query || `${x.title} ${x.detail} ${x.kind}`.toLowerCase().includes(query)));
}

function renderHistory() {
  const records = historyRows();
  const rows = records.length
    ? records.map(item => `<tr><td><span class="tag ${item.domain}">${item.domain}</span></td><td><span class="history-title">${icon(item.icon)} ${esc(item.title)}</span><span class="history-detail">${esc(item.detail || item.kind)}</span></td><td>${fmtDate(item.eventDate || item.createdAt, { month: "short", day: "numeric", year: "numeric" })}</td></tr>`).join("")
    : `<tr><td colspan="3">${emptyState("clock", "No matching activity", "Try another filter or add a new entry.")}</td></tr>`;
  const visibleThreadItems = visibleThreads();
  const threadRows = visibleThreadItems.length
    ? visibleThreadItems.map(thread => `<button class="thread-row" type="button" data-thread-id="${esc(thread.id)}"><span class="thread-icon">${icon("clock")}</span><span class="thread-copy"><strong>${esc(getThreadTitle(thread))}</strong><small>${thread.updated_at ? fmtDate(thread.updated_at, { month: "short", day: "numeric", year: "numeric" }) : "Conversation"}</small></span>${icon("arrowUpRight")}</button>`).join("")
    : emptyState("clock", "No saved conversations yet", "Send a chat message to create your first thread.");
  return `${header("History / The through line", `Your days, <span class="heading-accent">in view.</span>`, "A combined timeline of the things you’ve logged and worked on.")}
    <section class="section-card thread-card"><div class="section-card-head"><h2>Conversations</h2><span>${visibleThreadItems.length} ${visibleThreadItems.length === 1 ? "thread" : "threads"}</span></div><div class="thread-list">${threadRows}</div></section>
    <div class="filters"><input class="search-control" id="history-search" type="search" placeholder="Search your history..." value="${esc(historyFilters.search)}" aria-label="Search history"><select class="control" id="history-domain" aria-label="Filter by category"><option value="all">All activity</option><option value="health" ${historyFilters.domain === "health" ? "selected" : ""}>Health</option><option value="productivity" ${historyFilters.domain === "productivity" ? "selected" : ""}>Productivity</option></select><select class="control" id="history-range" aria-label="Filter by date"><option value="all">Any time</option><option value="week" ${historyFilters.range === "week" ? "selected" : ""}>Past 7 days</option><option value="month" ${historyFilters.range === "month" ? "selected" : ""}>Past 30 days</option></select></div>
    <section class="section-card"><div class="section-card-head"><h2>Recent activity</h2><span>${records.length} ${records.length === 1 ? "record" : "records"}</span></div><div class="card-body" style="padding:0"><table class="history-table"><thead><tr><th>Area</th><th>Activity</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function autoResizeInput(textarea) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, 120)}px`;
}

function applyChatPrefill(text, intentId = "") {
  if (intentId) activeIntent = intentId;
  chatDraft = text;
  moreMenuOpen = false;
  if (currentView !== "chat") setView("chat");
  else render();

  const input = document.querySelector("#chat-input");
  if (!input) return;
  input.value = chatDraft;
  autoResizeInput(input);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

function renderBuilderControls(nodeId) {
  const d = builderDrafts[nodeId] || {};
  const chipsRow = (key, title, options) => `<div class="builder-row">
    <span class="builder-row-title">${title}</span>
    <div class="builder-chips">${options.map(opt => `<button class="builder-chip ${d[key] === opt ? "active" : ""}" type="button" data-builder-chip="${key}" data-chip-val="${esc(opt)}">${esc(opt)}</button>`).join("")}</div>
  </div>`;
  const inputRow = (key, title, placeholder) => `<div class="builder-row">
    <span class="builder-row-title">${title}</span>
    <input class="builder-input" type="text" data-builder-input="${key}" value="${esc(d[key] || "")}" placeholder="${esc(placeholder)}" />
  </div>`;

  if (nodeId === "weekly") {
    return chipsRow("focus", "Focus", ["Everything (Health + Work)", "Sleep & Workouts", "Tasks & Habits"]);
  }
  if (nodeId === "monthly") {
    return chipsRow("focus", "Focus", ["Full month overview", "Sleep & Fitness trends", "Productivity & Streaks"]);
  }
  if (nodeId === "workouts") {
    return [
      chipsRow("activity", "Activity", ["Running", "Gym workout", "Yoga", "Swimming"]),
      chipsRow("duration", "Duration", ["20 min", "30 min", "45 min", "Skip"]),
      chipsRow("when", "Day", ["today", "yesterday"]),
    ].join("");
  }
  if (nodeId === "meals") {
    return [
      chipsRow("mealType", "Meal", ["Breakfast", "Lunch", "Dinner", "Snack"]),
      inputRow("food", "Food", "e.g. dal rice, oats"),
      chipsRow("when", "Day", ["today", "yesterday"]),
    ].join("");
  }
  if (nodeId === "sleep") {
    return [
      chipsRow("hours", "Hours", ["6", "7", "7.5", "8"]),
      chipsRow("quality", "Quality", ["Poor", "Okay", "Good", "Excellent"]),
      chipsRow("when", "When", ["last night", "2 nights ago"]),
    ].join("");
  }
  if (nodeId === "tasks") {
    const modeRow = chipsRow("mode", "Action", ["Add task", "View open tasks", "Mark task done"]);
    if (d.mode === "View open tasks") return modeRow;
    if (d.mode === "Mark task done") return modeRow + inputRow("title", "Task", "Finish report");
    return [
      modeRow,
      inputRow("title", "Task", "Finish report"),
      chipsRow("priority", "Priority", ["low", "medium", "high"]),
    ].join("");
  }
  if (nodeId === "habits") {
    const modeRow = chipsRow("mode", "Action", ["Create habit", "Log today's streak", "Deactivate habit"]);
    const nameRow = inputRow("name", "Habit", "Drink water (L)");
    if (d.mode !== "Create habit") return modeRow + nameRow;
    return [
      modeRow,
      nameRow,
      chipsRow("frequency", "How often", ["daily", "weekly"]),
      inputRow("target", "Target", "2.5"),
    ].join("");
  }
  if (nodeId === "reflections") {
    return [
      inputRow("note", "Thought", "Felt focused after morning walk"),
      chipsRow("mood", "Mood", ["Calm", "Good", "Tired", "Stressed", "Skip"]),
    ].join("");
  }
  return chipsRow("preset", "Pick a question", [
    "How does my sleep affect my tasks and focus?",
    "Summarize my workouts, meals, and habits this week",
    "What should I prioritize today based on my energy?",
  ]);
}

function renderGuideModalBody() {
  const host = document.querySelector("#guide-modal-body");
  if (!host) return;
  const cfg = GUIDE_NODES[selectedTreeNode] || GUIDE_NODES.weekly;
  const previewText = buildTreePrompt(selectedTreeNode);

  host.innerHTML = `
    <div class="tree-canvas" aria-label="Interactive Arc tree">
      <div class="tree-root"><span class="tree-root-badge"><img src="./arc-logo.png" alt="" class="brand-logo-img" /></span><span>Arc</span></div>
      <div class="tree-trunk" aria-hidden="true"></div>
      <div class="tree-branches">
        ${TREE_BRANCHES.map(branch => `
          <div class="tree-branch-col ${branch.tone}">
            <div class="tree-branch-header"><i></i><span>${branch.label}</span></div>
            <div class="tree-leaves">
              ${branch.leaves.map(leaf => `
                <button class="tree-leaf ${selectedTreeNode === leaf.id ? "active" : ""}" type="button" data-tree-leaf="${leaf.id}">
                  <span class="tree-leaf-label">${icon(leaf.icon)}<span>${leaf.title}</span></span>
                  ${icon("chevronRight")}
                </button>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    </div>

    <section class="guide-stage-card" aria-label="Interactive message builder">
      <div class="stage-top-row">
        <div class="stage-tags">
          <span class="stage-tag-group"><span>Need:</span>${cfg.need.map(r => `<span class="schema-pill">${esc(r)}</span>`).join("")}</span>
          <span class="stage-tag-group"><span>Optional:</span>${cfg.optional.map(o => `<span class="schema-pill optional">${esc(o)}</span>`).join("")}</span>
        </div>
        ${cfg.entryType ? `<button class="text-link" type="button" data-guide-form="${cfg.entryType}">Use form</button>` : ""}
      </div>

      <div class="builder-controls">${renderBuilderControls(selectedTreeNode)}</div>

      <div class="stage-io-grid">
        <div class="stage-io-box input-box">
          <span class="caption">You type (edit anytime)</span>
          <textarea class="stage-prompt-input" id="guide-prompt-preview" rows="2" aria-label="Editable message preview">${esc(previewText)}</textarea>
        </div>
        <div class="stage-io-arrow" aria-hidden="true">${icon("chevronRight")}</div>
        <div class="stage-io-box output-box">
          <span class="outcome-pill">${esc(cfg.outcomeBadge)}</span>
          <div class="outcome-main">${esc(cfg.outcomeMain)}</div>
          <div class="outcome-sub">${esc(cfg.outcomeSub)}</div>
        </div>
      </div>

      <div class="stage-actions">
        <div class="stage-actions-right">
          <button class="button button-quiet button-sm" type="button" id="guide-prefill-btn">Put in Chat</button>
          <button class="button button-primary button-sm" type="button" id="guide-send-btn">Try in Chat ${icon("arrowUpRight")}</button>
        </div>
      </div>
    </section>`;

  host.querySelectorAll("[data-tree-leaf]").forEach(btn => {
    btn.addEventListener("click", () => {
      selectedTreeNode = btn.dataset.treeLeaf;
      renderGuideModalBody();
    });
  });

  host.querySelectorAll("[data-builder-chip]").forEach(btn => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.builderChip;
      builderDrafts[selectedTreeNode][key] = btn.dataset.chipVal;
      renderGuideModalBody();
    });
  });

  host.querySelectorAll("[data-builder-input]").forEach(input => {
    input.addEventListener("input", () => {
      builderDrafts[selectedTreeNode][input.dataset.builderInput] = input.value;
      const previewEl = host.querySelector("#guide-prompt-preview");
      if (previewEl) previewEl.value = buildTreePrompt(selectedTreeNode);
    });
  });

  host.querySelector("[data-guide-form]")?.addEventListener("click", btnEvent => {
    const entryType = btnEvent.currentTarget.dataset.guideForm;
    document.querySelector("#guide-modal")?.close();
    openEntry(entryType);
  });

  const getActivePrompt = () => (host.querySelector("#guide-prompt-preview")?.value ?? buildTreePrompt(selectedTreeNode)).trim();

  host.querySelector("#guide-prefill-btn")?.addEventListener("click", () => {
    const prompt = getActivePrompt();
    document.querySelector("#guide-modal")?.close();
    applyChatPrefill(prompt, selectedTreeNode);
  });

  host.querySelector("#guide-send-btn")?.addEventListener("click", () => {
    const prompt = getActivePrompt();
    if (!prompt) return;
    document.querySelector("#guide-modal")?.close();
    if (currentView !== "chat") setView("chat");
    sendMessage(prompt);
  });
}

function openGuideModal(nodeId = selectedTreeNode) {
  if (nodeId && GUIDE_NODES[nodeId]) selectedTreeNode = nodeId;
  renderGuideModalBody();
  document.querySelector("#guide-modal")?.showModal();
}

function setInsightsDrawer(open) {
  insightsDrawerOpen = Boolean(open);
  const panel = document.querySelector("#insights-panel");
  const toggleBtn = document.querySelector("#insights-drawer-toggle");
  panel?.classList.toggle("drawer-open", insightsDrawerOpen);
  drawerBackdrop?.classList.toggle("open", insightsDrawerOpen);
  if (toggleBtn) toggleBtn.setAttribute("aria-expanded", String(insightsDrawerOpen));
}

function closeProfileMenu() {
  profileMenuOpen = false;
  const menu = document.querySelector("#profile-menu");
  const btn = document.querySelector("#profile-button");
  menu?.classList.add("is-hidden");
  btn?.setAttribute("aria-expanded", "false");
}

function toggleProfileMenu() {
  profileMenuOpen = !profileMenuOpen;
  const menu = document.querySelector("#profile-menu");
  const btn = document.querySelector("#profile-button");
  menu?.classList.toggle("is-hidden", !profileMenuOpen);
  btn?.setAttribute("aria-expanded", String(profileMenuOpen));
  if (profileMenuOpen) menu?.querySelector("[role='menuitem']")?.focus();
}

function setupMenuKeyboardNavigation(menuEl, closeFn, triggerEl) {
  if (!menuEl) return;
  menuEl.addEventListener("keydown", event => {
    const items = [...menuEl.querySelectorAll("[role='menuitem']")];
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      items[(idx + 1) % items.length].focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      items[(idx - 1 + items.length) % items.length].focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeFn();
      triggerEl?.focus();
    }
  });
}

function bindViewEvents() {
  document.querySelectorAll("[data-add]").forEach(button => button.addEventListener("click", () => openEntry(button.dataset.add)));
  document.querySelectorAll("[data-add-menu]").forEach(button => button.addEventListener("click", () => openEntryChooser(button.dataset.addMenu)));
  document.querySelectorAll("[data-health-tab]").forEach(button => button.addEventListener("click", () => { healthTab = button.dataset.healthTab; render(); }));
  document.querySelectorAll("[data-productivity-tab]").forEach(button => button.addEventListener("click", () => { productivityTab = button.dataset.productivityTab; render(); }));
  document.querySelectorAll("[data-prompt]").forEach(button => button.addEventListener("click", () => {
    setInsightsDrawer(false);
    sendMessage(button.dataset.prompt);
  }));
  document.querySelectorAll("[data-prefill]").forEach(button => button.addEventListener("click", () => {
    applyChatPrefill(button.dataset.prefill);
  }));
  document.querySelectorAll("[data-thread-id]").forEach(button => button.addEventListener("click", () => openThread(button.dataset.threadId).catch(error => toast(error.message))));
  document.querySelectorAll("[data-open-guide]").forEach(button => button.addEventListener("click", () => {
    setInsightsDrawer(false);
    openGuideModal(button.dataset.openGuide);
  }));
  document.querySelectorAll("[data-jump-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.jumpView)));
  document.querySelectorAll("[data-progress-range]").forEach(button => button.addEventListener("click", () => {
    progressRange = button.dataset.progressRange;
    render();
  }));
  document.querySelector("#show-all-btn")?.addEventListener("click", () => {
    showAllStats = !showAllStats;
    render();
  });
  document.querySelector("#drawer-close-btn")?.addEventListener("click", () => setInsightsDrawer(false));

  const moreBtn = document.querySelector("#more-intents-btn");
  const moreMenu = document.querySelector("#more-intents-menu");
  moreBtn?.addEventListener("click", event => {
    event.stopPropagation();
    moreMenuOpen = !moreMenuOpen;
    moreMenu?.classList.toggle("is-hidden", !moreMenuOpen);
    moreBtn.setAttribute("aria-expanded", String(moreMenuOpen));
    if (moreMenuOpen) moreMenu?.querySelector("[role='menuitem']")?.focus();
  });
  setupMenuKeyboardNavigation(moreMenu, () => {
    moreMenuOpen = false;
    moreMenu?.classList.add("is-hidden");
    moreBtn?.setAttribute("aria-expanded", "false");
  }, moreBtn);

  document.querySelectorAll("[data-intent-id]").forEach(button => button.addEventListener("click", () => {
    const intent = QUICK_INTENTS.find(i => i.id === button.dataset.intentId);
    if (!intent) return;
    if (intent.autoSend) sendMessage(intent.template);
    else applyChatPrefill(intent.template, intent.id);
  }));
  document.querySelector("#clear-intent-btn")?.addEventListener("click", () => {
    activeIntent = "";
    render();
  });
  document.querySelector("[data-new-chat]")?.addEventListener("click", startNewChat);

  const form = document.querySelector("#chat-form");
  if (form) {
    form.addEventListener("submit", event => {
      event.preventDefault();
      const input = document.querySelector("#chat-input");
      sendMessage(input.value);
    });

    const input = document.querySelector("#chat-input");
    if (input) {
      input.value = chatDraft;
      autoResizeInput(input);
      input.addEventListener("input", () => {
        chatDraft = input.value;
        autoResizeInput(input);
      });
      input.addEventListener("keydown", event => {
        if (event.key === "Enter" && !event.shiftKey) {
          event.preventDefault();
          form.requestSubmit();
        }
      });
    }
  }

  const search = document.querySelector("#history-search");
  if (search) {
    search.addEventListener("input", () => {
      historyFilters.search = search.value;
      const pos = search.selectionStart;
      render();
      const next = document.querySelector("#history-search");
      next.focus();
      next.setSelectionRange(pos, pos);
    });
  }
  const domain = document.querySelector("#history-domain");
  if (domain) domain.addEventListener("change", () => { historyFilters.domain = domain.value; render(); });
  const range = document.querySelector("#history-range");
  if (range) range.addEventListener("change", () => { historyFilters.range = range.value; render(); });
}

function startNewChat() {
  currentThreadId = null;
  data.activeThreadId = null;
  openThreadMenuId = null;
  activeIntent = "";
  chatDraft = "";
  moreMenuOpen = false;
  data.messages = structuredClone(initialData.messages);
  saveData();
  if (currentView !== "chat") setView("chat");
  else render();
  renderRecentChats();
  toast("New chat ready.");
}

async function sendMessage(text) {
  const value = text.trim();
  if (!value || isStreamingReply) return;
  if (value.length > 1000) {
    data.messages.push({ role: "assistant", text: "Your message is too long. Please keep it under 1,000 characters.", meta: "Message too long", time: Date.now(), timeLabel: timeNow() });
    saveData();
    render();
    return;
  }

  isStreamingReply = true;
  activeIntent = "";
  chatDraft = "";
  moreMenuOpen = false;
  recordActivityToday();
  const threadIdForRequest = currentThreadId || data.activeThreadId || null;
  data.messages.push({ role: "user", text: value, time: Date.now(), timeLabel: timeNow() });
  saveData();
  render();

  const box = document.querySelector("#chat-messages");
  box.insertAdjacentHTML(
    "beforeend",
    `<article class="message assistant" id="streaming-message"><div class="message-bubble" id="streaming-bubble"><div class="typing"><span></span><span></span><span></span></div></div></article>`
  );
  box.scrollTop = box.scrollHeight;

  let targetText = "";
  let shownLen = 0;
  let drainResolve = null;

  const paintStreaming = partialText => {
    const bubbleEl = document.querySelector("#streaming-bubble");
    const chatBox = document.querySelector("#chat-messages");
    if (bubbleEl) bubbleEl.innerHTML = renderAssistantMarkdown(partialText);
    if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
  };

  const revealTimer = setInterval(() => {
    if (shownLen >= targetText.length) {
      if (drainResolve) {
        const done = drainResolve;
        drainResolve = null;
        done();
      }
      return;
    }
    const match = targetText.slice(shownLen).match(/^\s*\S+\s*/);
    shownLen = match ? shownLen + match[0].length : targetText.length;
    paintStreaming(targetText.slice(0, shownLen));
  }, 40);

  try {
    const answer = await requestAssistantReplyStream(value, threadIdForRequest, {
      onDelta(accumulatedText) {
        targetText = accumulatedText;
      },
    });
    if (answer.text !== targetText) {
      targetText = answer.text || "";
      shownLen = Math.min(shownLen, targetText.length);
    }
    if (shownLen < targetText.length) {
      await new Promise(resolve => { drainResolve = resolve; });
    }
    clearInterval(revealTimer);

    if (answer.credits) updateCreditsFromPayload(answer.credits);
    const resolvedThreadId = answer.threadId || threadIdForRequest;
    if (resolvedThreadId && !data.threadTitles?.[String(resolvedThreadId)]) {
      data.threadTitles = data.threadTitles || {};
      data.threadTitles[String(resolvedThreadId)] = value.slice(0, 56);
    }
    currentThreadId = resolvedThreadId;
    data.activeThreadId = currentThreadId;
    document.querySelector("#streaming-message")?.remove();
    data.messages.push({ role: "assistant", text: answer.text, meta: answer.meta, time: Date.now(), timeLabel: timeNow() });
    saveData();
    render();
    loadThreads().catch(() => { });
    loadBackendLogs().catch(() => { });
    document.querySelector("#chat-messages")?.scrollTo(0, document.querySelector("#chat-messages").scrollHeight);
  } catch (error) {
    document.querySelector("#streaming-message")?.remove();
    const isHttpError = Number.isInteger(error?.status);
    const isTooLong = error?.status === 422 && value.length > 1000;
    data.messages.push({
      role: "assistant",
      text: isTooLong
        ? "Your message is too long. Please keep it under 1,000 characters."
        : isHttpError
          ? error.message
          : "Try again, service under maintenance.",
      meta: isHttpError ? "Request could not be completed" : "Connection needed",
      ...(!isHttpError ? { icon: "engineering" } : {}),
      time: Date.now(),
      timeLabel: timeNow(),
    });
    saveData();
    render();
  } finally {
    clearInterval(revealTimer);
    isStreamingReply = false;
  }
}

function beginNewAppChat() {
  currentThreadId = null;
  data.activeThreadId = null;
  activeIntent = "";
  chatDraft = "";
  moreMenuOpen = false;
  data.messages = structuredClone(initialData.messages);
  saveData();
}

async function _postChat(path, message, threadId, extraHeaders = {}) {
  return authenticatedFetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify({
      message,
      thread_id: threadId,
    }),
  });
}

async function _readHttpError(response) {
  const payload = await response.json().catch(() => ({}));
  const error = new Error(
    typeof payload.detail === "string"
      ? payload.detail
      : `Request failed (${response.status}).`
  );
  error.status = response.status;
  return error;
}

async function requestAssistantReply(message, threadId) {
  const response = await _postChat("/chat", message, threadId);
  if (!response.ok) throw await _readHttpError(response);
  const payload = await response.json();
  return {
    text: payload.response,
    threadId: payload.thread_id,
    credits: payload.credits || null,
    meta: "Arc",
  };
}

async function requestAssistantReplyStream(message, threadId, { onDelta } = {}) {
  const response = await _postChat("/chat/stream", message, threadId, { Accept: "text/event-stream" });

  if (response.status === 404 || response.status === 405) {
    return requestAssistantReply(message, threadId);
  }
  if (!response.ok) throw await _readHttpError(response);
  if (!response.body) return requestAssistantReply(message, threadId);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";
  let finalPayload = null;

  const processEvents = events => {
    for (const rawEvent of events) {
      const dataLines = rawEvent
        .split(/\r?\n/)
        .filter(line => line.startsWith("data:"))
        .map(line => line.slice(5).trimStart());
      if (!dataLines.length) continue;

      const event = JSON.parse(dataLines.join("\n"));
      if (event.type === "delta") {
        accumulated += event.content || "";
        onDelta?.(accumulated);
      } else if (event.type === "done") {
        finalPayload = event;
      } else if (event.type === "error") {
        throw new Error(event.detail || "Try again, service under maintenance.");
      }
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split(/\r?\n\r?\n/);
    buffer = events.pop() || "";
    processEvents(events);
  }

  buffer += decoder.decode();
  if (buffer.trim()) processEvents([buffer]);

  if (!finalPayload && !accumulated) {
    throw new Error("Empty response from stream.");
  }

  return {
    text: finalPayload?.response ?? accumulated,
    threadId: finalPayload?.thread_id || threadId,
    credits: finalPayload?.credits || null,
    meta: "Arc",
  };
}

const entryConfig = {
  workouts: { kicker: "Health / Movement", title: "Log a workout", fields: [["workout_type", "Activity", "text", "e.g. Run, strength training"], ["duration_minutes", "Duration in minutes", "number", "e.g. 30"], ["calories_burned", "Calories burned (optional)", "number", "e.g. 250"], ["workout_date", "Workout date", "date", ""], ["notes", "Notes (optional)", "textarea", "How did it feel?"]] },
  meals: { kicker: "Health / Nutrition", title: "Log a meal", fields: [["meal_type", "Meal type", "text", "e.g. Breakfast, lunch, snack"], ["description", "What did you eat?", "textarea", "Describe your meal"], ["calories", "Calories (optional)", "number", "e.g. 500"], ["meal_date", "Meal date", "date", ""]] },
  sleep: { kicker: "Health / Rest", title: "Log your sleep", fields: [["sleep_date", "Sleep date", "date", ""], ["sleep_hours", "Hours slept", "number", "e.g. 7.5"], ["sleep_quality", "Sleep quality", "select", "Poor|Okay|Good|Excellent"], ["notes", "Notes (optional)", "textarea", "How rested do you feel?"]] },
  tasks: { kicker: "Productivity / Tasks", title: "Add a task", fields: [["title", "What needs doing?", "text", "A clear, small next step"], ["description", "Description (optional)", "textarea", "Add a little context"], ["status", "Status", "select", "pending|in progress|completed"], ["priority", "Priority", "select", "low|medium|high"], ["due_date", "Due date", "date", ""]] },
  habits: { kicker: "Productivity / Habits", title: "Start a habit", fields: [["name", "What would you like to practice?", "text", "e.g. Drink water (L)"], ["description", "Description (optional)", "textarea", "Make it easy to begin"], ["frequency", "How often?", "select", "Daily|A few times a week|Weekly"], ["target_count", "Target count", "number", "e.g. 3"], ["current_streak", "Current streak", "number", "e.g. 0"], ["longest_streak", "Longest streak", "number", "e.g. 0"], ["is_active", "Active habit", "checkbox", ""]] },
  reflections: { kicker: "Productivity / Reflection", title: "Save a reflection", fields: [["content", "What’s on your mind?", "textarea", "A small win, a thought, or something you learned"], ["mood", "Mood (optional)", "select", "Calm|Good|Tired|Stressed|Excited"], ["reflection_date", "Reflection date", "date", ""]] },
};

let activeEntryType = "";

function openEntryChooser(domain) {
  const choices = domain === "health"
    ? [["workouts", "Workout", "Movement, duration, calories, and notes", "activity"], ["meals", "Meal", "Food, calories, and meal notes", "utensils"], ["sleep", "Sleep", "Sleep duration, quality, and notes", "moon"]]
    : [["tasks", "Task", "Title, status, priority, and due date", "checkSquare"], ["habits", "Habit", "Frequency, targets, and streak details", "repeat"], ["reflections", "Reflection", "Thoughts, mood, and reflection date", "pen"]];

  activeEntryType = "";
  document.querySelector("#modal-kicker").textContent = domain === "health" ? "Health / Add to log" : "Productivity / Add to flow";
  document.querySelector("#modal-title").textContent = "What would you like to add?";
  document.querySelector("#modal-fields").innerHTML = `<div class="entry-choice-list">${choices.map(([type, title, detail, iconName]) => `<button class="entry-choice" type="button" data-entry-choice="${type}"><span class="entry-choice-icon">${icon(iconName)}</span><span><strong>${title}</strong><small>${detail}</small></span>${icon("arrowUpRight")}</button>`).join("")}</div>`;
  document.querySelector("#modal-submit").hidden = true;
  document.querySelector("#entry-modal").showModal();
  document.querySelectorAll("[data-entry-choice]").forEach(button => button.addEventListener("click", () => {
    document.querySelector("#entry-modal").close();
    openEntry(button.dataset.entryChoice);
  }));
}

function openEntry(type) {
  activeEntryType = type;
  const config = entryConfig[type];
  if (!config) return;
  const today = localDateIso();
  document.querySelector("#modal-submit").hidden = false;
  document.querySelector("#modal-kicker").textContent = config.kicker;
  document.querySelector("#modal-title").textContent = config.title;
  document.querySelector("#modal-fields").innerHTML = config.fields.map(([name, label, kind, placeholder]) => {
    const fieldId = `field-${name}`;
    const required = {
      workouts: ["workout_type", "workout_date"],
      meals: ["meal_type", "meal_date"],
      sleep: ["sleep_date", "sleep_hours"],
      tasks: ["title", "due_date"],
      habits: ["name", "frequency"],
      reflections: ["content", "reflection_date"],
    }[activeEntryType]?.includes(name) ? " required" : "";

    if (kind === "select") {
      return `<label class="form-field"><span class="field-label">${label}</span><select class="form-input" name="${name}" id="${fieldId}"${required}>${placeholder.split("|").map(x => `<option>${x}</option>`).join("")}</select></label>`;
    }
    if (kind === "textarea") {
      return `<label class="form-field"><span class="field-label">${label}</span><textarea class="form-input" name="${name}" id="${fieldId}" rows="3" placeholder="${placeholder}"${required}></textarea></label>`;
    }
    if (kind === "checkbox") {
      return `<label class="form-field" style="display:flex;align-items:center;gap:10px"><input name="${name}" id="${fieldId}" type="checkbox" checked /><span class="field-label" style="margin:0">${label}</span></label>`;
    }
    const defaultValue = kind === "date" ? ` value="${today}"` : "";
    const stepAttr = name === "sleep_hours" || name === "target_count" ? ` step="any"` : "";
    return `<label class="form-field"><span class="field-label">${label}</span><input class="form-input" name="${name}" id="${fieldId}" type="${kind}" placeholder="${placeholder}"${defaultValue}${stepAttr}${required} /></label>`;
  }).join("");
  document.querySelector("#entry-modal").showModal();
}

function numberOrNull(value) {
  return value === "" || value == null ? null : Number(value);
}

function buildLogPayload(record) {
  if (activeEntryType === "workouts") return { type: "workout", workout_type: record.workout_type, duration_minutes: numberOrNull(record.duration_minutes), calories_burned: numberOrNull(record.calories_burned), notes: record.notes || null, workout_date: record.workout_date };
  if (activeEntryType === "meals") return { type: "meal", meal_type: record.meal_type, description: record.description || null, calories: numberOrNull(record.calories), meal_date: record.meal_date };
  if (activeEntryType === "sleep") return { type: "sleep", sleep_date: record.sleep_date, sleep_hours: Number(record.sleep_hours), sleep_quality: record.sleep_quality || null, notes: record.notes || null };
  if (activeEntryType === "tasks") return { type: "task", title: record.title, description: record.description || null, status: record.status, priority: record.priority, due_date: record.due_date };
  if (activeEntryType === "habits") return { type: "habit", name: record.name, description: record.description || null, frequency: record.frequency, target_count: Number(record.target_count || 1), current_streak: Number(record.current_streak || 0), longest_streak: Number(record.longest_streak || 0), is_active: record.is_active === "on" };
  return { type: "reflection", content: record.content, mood: record.mood || null, reflection_date: record.reflection_date };
}

async function saveStructuredEntry(record) {
  const response = await authenticatedFetch("/logs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildLogPayload(record)),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || `Could not save ${activeEntryType}`);
  }
  return response.json();
}

document.querySelector("#entry-form").addEventListener("submit", async event => {
  if (event.submitter?.value === "cancel") return;
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const record = Object.fromEntries(form.entries());
  const title = record.title || record.name || record.workout_type || record.meal_type || record.content || record.sleep_date || "New entry";
  const detail = record.detail || record.description || record.notes || record.content || record.duration_minutes || record.sleep_hours || "";
  try {
    await saveStructuredEntry(record);
    const item = { id: id(), title, detail, createdAt: new Date().toISOString(), ...record, done: false };
    data[activeEntryType].push(item);
    recordActivityToday();
    document.querySelector("#entry-modal").close();
    render();
    loadBackendLogs().catch(() => { });
    toast("Saved to your Arc account.");
  } catch (error) {
    toast(error.message);
  }
});

document.querySelectorAll(".nav-link").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date());
document.querySelector("#mobile-menu").addEventListener("click", () => {
  document.querySelector("#sidebar").classList.add("open");
  document.querySelector(".mobile-backdrop")?.classList.add("open");
});

backdrop = document.createElement("div");
backdrop.className = "mobile-backdrop";
backdrop.addEventListener("click", () => {
  document.querySelector("#sidebar").classList.remove("open");
  backdrop.classList.remove("open");
});
document.body.append(backdrop);

drawerBackdrop = document.createElement("div");
drawerBackdrop.className = "drawer-backdrop";
drawerBackdrop.addEventListener("click", () => setInsightsDrawer(false));
document.body.append(drawerBackdrop);

document.querySelector(".brand")?.addEventListener("click", event => {
  event.preventDefault();
  setView("chat");
});
document.querySelector("#about-button")?.addEventListener("click", () => openGuideModal());
document.querySelector("#open-guide-btn").addEventListener("click", () => openGuideModal());
document.querySelector("#insights-drawer-toggle")?.addEventListener("click", () => setInsightsDrawer(!insightsDrawerOpen));

const profileBtn = document.querySelector("#profile-button");
const profileMenu = document.querySelector("#profile-menu");
profileBtn?.addEventListener("click", event => {
  event.stopPropagation();
  toggleProfileMenu();
});
setupMenuKeyboardNavigation(profileMenu, closeProfileMenu, profileBtn);

document.querySelector("#guide-close-btn").addEventListener("click", () => document.querySelector("#guide-modal")?.close());
document.querySelector("#entry-modal")?.addEventListener("click", event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
document.querySelector("#guide-modal")?.addEventListener("click", event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
document.querySelector("#credit-pill")?.addEventListener("click", () => {
  const modeNote = creditsState.limitEnabled ? "daily cap enforced" : "soft counter (cap currently off)";
  toast(`${creditsState.remaining} of ${creditsState.limit} daily AI credits remaining (${modeNote}).`);
});

document.addEventListener("click", event => {
  if (openThreadMenuId && !event.target.closest(".recent-chat-item")) {
    openThreadMenuId = null;
    renderRecentChats();
  }
  if (profileMenuOpen && !event.target.closest(".profile-wrap")) {
    closeProfileMenu();
  }
  if (moreMenuOpen && !event.target.closest(".more-intents-wrap")) {
    moreMenuOpen = false;
    document.querySelector("#more-intents-menu")?.classList.add("is-hidden");
    document.querySelector("#more-intents-btn")?.setAttribute("aria-expanded", "false");
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && insightsDrawerOpen) {
    setInsightsDrawer(false);
    document.querySelector("#insights-drawer-toggle")?.focus();
  }
});

boot();
