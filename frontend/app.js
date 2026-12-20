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
    text: "Hey, I’m Nexus. Drop quick notes on your day or ask me for your whole week or month progress at once—health and work combined.",
    time: Date.now(),
  }],
  workouts: [],
  meals: [],
  sleep: [],
  tasks: [],
  habits: [],
  reflections: [],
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
let activeIntent = "";
let selectedTreeNode = "weekly";
let progressRange = "week";
let creditsState = {
  used: 0,
  limit: 10,
  remaining: 10,
  limitEnabled: false,
  loaded: false,
};

const QUICK_INTENTS = [
  {
    id: "weekly",
    label: "Week progress",
    glyph: "✦",
    domain: "sync",
    summary: "See your past 7 days across workouts, meals, sleep, tasks & habits in one summary",
    template: "Summarize my complete progress this week across my health and productivity.",
  },
  {
    id: "monthly",
    label: "Month progress",
    glyph: "◷",
    domain: "sync",
    summary: "Get your 30-day big picture across health, habits, and completed work",
    template: "Show my overall progress this month across health and productivity.",
  },
  {
    id: "workouts",
    label: "Workout",
    glyph: "◉",
    domain: "health",
    summary: "Just say what workout you did (duration, calories, or 'yesterday' are optional)",
    template: "I ran for 30 minutes today",
  },
  {
    id: "meals",
    label: "Meal",
    glyph: "◌",
    domain: "health",
    summary: "Say which meal (breakfast, lunch, dinner, or snack) and what you ate",
    template: "For lunch today, I had ",
  },
  {
    id: "sleep",
    label: "Sleep",
    glyph: "☾",
    domain: "health",
    summary: "Always mention how many hours you slept (quality like good/tired is optional)",
    template: "I slept 7.5 hours last night, good quality",
  },
  {
    id: "tasks",
    label: "Task",
    glyph: "⌘",
    domain: "prod",
    summary: "Say the task name to add it, or say 'Mark <task> done' to finish one",
    template: "Add a task: ",
  },
  {
    id: "habits",
    label: "Habit",
    glyph: "✳",
    domain: "prod",
    summary: "Say 'I completed <habit>' to grow your streak, or create a new daily/weekly habit",
    template: "I completed my habit today: ",
  },
  {
    id: "reflections",
    label: "Reflect",
    glyph: "✎",
    domain: "prod",
    summary: "Ask Nexus to save a reflection plus your thought (mood is optional)",
    template: "Save a reflection for today: ",
  },
];

const TREE_BRANCHES = [
  {
    id: "progress",
    label: "See Progress",
    tag: "MAIN BENEFIT",
    tone: "sync",
    leaves: [
      { id: "weekly", glyph: "✦", title: "Weekly Progress", hint: "Last 7 days in one summary" },
      { id: "monthly", glyph: "◷", title: "Monthly Progress", hint: "30-day trends & streaks" },
      { id: "insights", glyph: "⇄", title: "Health ↔ Work", hint: "How sleep & exercise affect focus" },
    ],
  },
  {
    id: "health",
    label: "Health Notes",
    tag: "3 AREAS",
    tone: "health",
    leaves: [
      { id: "workouts", glyph: "◉", title: "Workouts", hint: "Just say what workout you did" },
      { id: "meals", glyph: "◌", title: "Meals", hint: "Say breakfast, lunch, dinner..." },
      { id: "sleep", glyph: "☾", title: "Sleep", hint: "Say how many hours you slept" },
    ],
  },
  {
    id: "productivity",
    label: "Work & Habits",
    tag: "3 AREAS",
    tone: "prod",
    leaves: [
      { id: "tasks", glyph: "⌘", title: "Tasks", hint: "Add to-dos or mark them done" },
      { id: "habits", glyph: "✳", title: "Habits", hint: "Start habits & log streaks" },
      { id: "reflections", glyph: "✎", title: "Reflections", hint: "Ask to save a quick note" },
    ],
  },
];

const GUIDE_NODES = {
  weekly: {
    domain: "SEE PROGRESS / 7-DAY REVIEW",
    title: "Weekly Progress",
    entryType: null,
    description: "Instead of digging through separate trackers, ask Nexus once to summarize your entire week—workouts, sleep, meals, tasks, and habits together.",
    required: ["Ask about your week or past 7 days"],
    optional: ["Focus on workouts, sleep, tasks, or everything"],
    example: "Give me my full week summary—how did my sleep, workouts, and tasks go?",
    tip: "Nexus pulls your saved notes from both Health and Productivity at the same time and spots what went well.",
    defaults: {
      focus: "Everything (Health + Work)",
      period: "this week",
    },
  },
  monthly: {
    domain: "SEE PROGRESS / 30-DAY REVIEW",
    title: "Monthly Progress",
    entryType: null,
    description: "Zoom out across the whole month to see consistency, habit streaks, sleep patterns, and completed work in one view.",
    required: ["Ask about your month or past 30 days"],
    optional: ["Mention a specific goal or trend you want checked"],
    example: "Show my monthly progress across workouts, sleep average, habits, and tasks.",
    tip: "Use the 7D / 30D toggle on the right panel anytime to check your counts first, then generate a full AI review.",
    defaults: {
      focus: "Full month overview",
    },
  },
  insights: {
    domain: "SEE PROGRESS / CONNECTIONS",
    title: "Health ↔ Work Patterns",
    entryType: null,
    description: "Ask Nexus to connect the dots between how you treat your body and how much you get done.",
    required: ["Ask a question combining two areas"],
    optional: ["Mention a timeframe like 'lately' or 'this week'"],
    example: "How does my sleep affect my task focus and mood?",
    tip: "You can also ask Nexus what to prioritize today based on your recent energy and open tasks.",
    defaults: {
      preset: "How does my sleep affect my tasks and focus?",
    },
  },
  workouts: {
    domain: "HEALTH NOTES / MOVEMENT",
    title: "Workouts",
    entryType: "workouts",
    description: "Drop a quick workout note in plain English so it shows up in your weekly & monthly totals.",
    required: ["What workout you did (e.g. run, gym, yoga)"],
    optional: ["How long (mins)", "Calories burned", "Notes", "Day (e.g. 'yesterday')"],
    example: "I went for a 30 min run today and burned around 260 kcal.",
    tip: "If you worked out yesterday or 2 days ago, just say so—Nexus picks the exact calendar date automatically.",
    defaults: {
      activity: "Running",
      duration: "30 min",
      when: "today",
      calories: "",
    },
  },
  meals: {
    domain: "HEALTH NOTES / NUTRITION",
    title: "Meals",
    entryType: "meals",
    description: "Log meals casually without filling out calorie spreadsheets.",
    required: ["Which meal (breakfast, lunch, dinner, or snack)"],
    optional: ["What you ate", "Approximate calories", "Day (defaults to today)"],
    example: "Had oatmeal and two boiled eggs for breakfast, around 420 calories.",
    tip: "You only need the meal type to start; add food details or calories whenever you know them.",
    defaults: {
      mealType: "Lunch",
      food: "grilled chicken bowl with rice",
      calories: "",
      when: "today",
    },
  },
  sleep: {
    domain: "HEALTH NOTES / REST",
    title: "Sleep",
    entryType: "sleep",
    description: "Record last night's sleep in one sentence so your weekly sleep average stays accurate.",
    required: ["Hours you slept (between 0.5 and 24)"],
    optional: ["How you slept (Poor / Okay / Good / Excellent)", "Notes", "Day"],
    example: "I slept 7.5 hours last night, felt pretty good.",
    tip: "Always mention the number of hours so Nexus logs it immediately without asking back.",
    defaults: {
      hours: "7.5",
      quality: "Good",
      when: "last night",
    },
  },
  tasks: {
    domain: "WORK & HABITS / TASKS",
    title: "Tasks",
    entryType: "tasks",
    description: "Add tasks, check what's left for the week, or mark things completed just by naming them.",
    required: ["Task name (when adding or marking done)"],
    optional: ["Priority (low / medium / high)", "Due date (defaults to today)", "Notes"],
    example: "Add a high-priority task: Finish project presentation by Friday.",
    tip: "Say \"What tasks are pending?\" or \"Mark Finish project presentation as done\" anytime.",
    defaults: {
      mode: "Add task",
      title: "Finish project presentation",
      priority: "high",
      due: "today",
    },
  },
  habits: {
    domain: "WORK & HABITS / HABITS",
    title: "Habits",
    entryType: "habits",
    description: "Start daily or weekly habits, log completions to grow streaks, or pause a habit cleanly.",
    required: ["Habit name (+ unit like '(L)' if measurable)", "How often (daily / weekly)", "Target count (default 1)"],
    optional: ["Say 'I completed <habit>' later to grow your streak"],
    example: "Create a daily habit: Drink water (L), target 2.5.",
    tip: "Once created, just say \"I finished my Drink water habit today\" to bump your current & longest streak.",
    defaults: {
      mode: "Create habit",
      name: "Drink water (L)",
      frequency: "daily",
      target: "2.5",
    },
  },
  reflections: {
    domain: "WORK & HABITS / JOURNAL",
    title: "Reflections",
    entryType: "reflections",
    description: "Save short wins, thoughts, or mood notes when you explicitly tell Nexus to store a reflection.",
    required: ["Say you want to save/log a reflection", "Your note"],
    optional: ["Mood (Calm / Good / Tired / Stressed / Excited)", "Day (defaults to today)"],
    example: "Save a reflection for today: Felt energized after finishing morning work, mood good.",
    tip: "Normal chat won't accidentally save into your journal—just say \"Save a reflection...\" whenever you want it kept.",
    defaults: {
      note: "Focused well after an early morning walk",
      mood: "Good",
      when: "today",
    },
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
    if (d.focus === "Sleep & Workouts") {
      return "How did my sleep and workouts go this week?";
    }
    if (d.focus === "Tasks & Habits") {
      return "Summarize my tasks and habit streaks for this week.";
    }
    return "Give me my complete progress summary for this week across health and productivity.";
  }
  if (nodeId === "monthly") {
    if (d.focus === "Sleep & Fitness trends") {
      return "Show my monthly sleep and workout trends over the past 30 days.";
    }
    if (d.focus === "Productivity & Streaks") {
      return "Summarize my monthly tasks, habit streaks, and reflections.";
    }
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
  return (d.preset || "How do my sleep and workouts affect my productivity?").trim();
}

function setAuthStatus(message, isError = false) {
  const status = document.querySelector("#auth-status");
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function updateAuthScreen() {
  const gate = document.querySelector("#auth-gate");
  const shell = document.querySelector(".app-shell");
  gate?.classList.toggle("is-hidden", Boolean(session));
  shell?.classList.toggle("is-hidden", !session);
}

function updateAuthMode() {
  const signup = authMode === "signup";
  document.querySelector("#auth-kicker").textContent = signup ? "CREATE YOUR ACCOUNT" : "WELCOME BACK";
  document.querySelector("#auth-title").textContent = signup ? "Start with Nexus." : "Your day, connected.";
  document.querySelector("#auth-copy").textContent = signup ? "Create your account to keep your personal assistant in sync." : "Sign in to continue to your personal chief of staff.";
  document.querySelector("#auth-submit").innerHTML = signup ? "Sign up <span>↗</span>" : "Sign in <span>↗</span>";
  document.querySelector("#auth-toggle").textContent = signup ? "Already have an account? Sign in" : "Need an account? Sign up";
  document.querySelector("#auth-password").autocomplete = signup ? "new-password" : "current-password";
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (!supabaseClient) {
    setAuthStatus("Add your Supabase URL and anon key in config.js first.", true);
    return;
  }

  const email = document.querySelector("#auth-email").value.trim();
  const password = document.querySelector("#auth-password").value;
  const submit = document.querySelector("#auth-submit");
  submit.disabled = true;
  setAuthStatus(authMode === "signup" ? "Creating your account..." : "Signing you in...");

  const result = authMode === "signup"
    ? await supabaseClient.auth.signUp({ email, password })
    : await supabaseClient.auth.signInWithPassword({ email, password });

  submit.disabled = false;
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
  setAuthStatus("Opening Google sign in...");
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  });
  if (error) setAuthStatus(error.message, true);
}

async function signOut() {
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
    text.textContent = `— / ${creditsState.limit} credits left`;
    pill.classList.remove("low", "empty");
    return;
  }

  text.textContent = `${creditsState.remaining} / ${creditsState.limit} credits left`;
  pill.classList.toggle("empty", creditsState.remaining === 0);
  pill.classList.toggle("low", creditsState.remaining > 0 && creditsState.remaining <= 2);
  pill.title = creditsState.limitEnabled
    ? `${creditsState.used} used of ${creditsState.limit} daily AI messages`
    : `${creditsState.used} used of ${creditsState.limit} daily AI messages (soft counter — enforcement off)`;
}

async function loadAccountProfile() {
  if (!session) return;
  const response = await authenticatedFetch("/me");
  if (!response.ok) return;
  const payload = await response.json();
  if (payload.credits) updateCreditsFromPayload(payload.credits);
  const avatar = document.querySelector("#profile-avatar");
  const profileName = document.querySelector("#profile-name");
  const profileButton = document.querySelector("#profile-button");
  if (payload.email) {
    const cleanEmail = String(payload.email).trim();
    const handle = cleanEmail.split("@")[0] || "Profile";
    if (avatar) avatar.textContent = cleanEmail[0]?.toUpperCase() || "N";
    if (profileName) profileName.textContent = handle;
    if (profileButton) profileButton.title = `${cleanEmail} — click to see how Nexus works`;
  }
}

async function boot() {
  document.querySelector("#auth-form").addEventListener("submit", handleAuthSubmit);
  document.querySelector("#auth-google").addEventListener("click", signInWithGoogle);
  document.querySelector("#logout-button").addEventListener("click", signOut);
  document.querySelector("#auth-toggle").addEventListener("click", () => {
    authMode = authMode === "signin" ? "signup" : "signin";
    updateAuthMode();
    setAuthStatus("");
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
    if (userChanged) beginNewAppChat();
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
  let detail = cleanNoneDetail(raw) || "Saved by Nexus";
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

  return {
    id: `backend-${sourceType}-${sourceId}`,
    title,
    detail,
    status,
    frequency,
    due,
    eventDate,
    sleepHours: Number.isFinite(sleepHours) ? sleepHours : null,
    createdAt: item.created_at || item.createdAt || new Date().toISOString(),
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
  render();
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
          <button class="recent-chat-open" type="button" data-sidebar-thread-id="${esc(threadId)}" title="${esc(title)}"><span>◷</span><strong>${esc(title)}</strong></button>
          <button class="thread-more-button" type="button" data-thread-menu="${esc(threadId)}" aria-label="Chat options">•••</button>
          ${menuIsOpen ? `<div class="thread-menu"><button type="button" data-hide-thread="${esc(threadId)}">Delete chat</button></div>` : ""}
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
function fmtDate(value, options = { month: "short", day: "numeric" }) { return new Intl.DateTimeFormat(undefined, options).format(new Date(value)); }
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
  currentView = view;
  document.body.classList.toggle("view-chat", view === "chat");
  document.querySelectorAll(".nav-link").forEach(button => button.classList.toggle("active", button.dataset.view === view));
  document.querySelector("#current-section").textContent = view.toUpperCase();
  render();
  document.querySelector("#sidebar")?.classList.remove("open");
  document.querySelector(".mobile-backdrop")?.classList.remove("open");
}

function header(eyebrow, title, subtitle, action = "") {
  return `<div class="page-heading"><div><span class="eyebrow">${eyebrow}</span><h1>${title}</h1><p>${subtitle}</p></div>${action ? `<div class="page-actions">${action}</div>` : ""}</div>`;
}

function addMenuButton(label, domain) {
  return `<button class="button button-dark" data-add-menu="${domain}">${label}<span>+</span></button>`;
}

function emptyState(icon, title, detail) {
  return `<div class="empty-state"><div class="empty-icon">${icon}</div><strong>${title}</strong><span>${detail}</span></div>`;
}

function sorted(items) {
  return [...items].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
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

function renderAssistantMarkdown(text) {
  if (!window.marked || !window.DOMPurify) return esc(text);
  const html = window.marked.parse(String(text), { breaks: true });
  return window.DOMPurify.sanitize(html);
}

function isItemLoggedToday(item) {
  const today = localDateIso();
  if (item.eventDate && item.eventDate === today) return true;
  if (item.workout_date === today || item.meal_date === today || item.sleep_date === today || item.reflection_date === today) {
    return true;
  }
  if (!item.createdAt) return false;
  return localDateIso(new Date(item.createdAt)) === today;
}

function itemTimestamp(item) {
  const rawDate = item.eventDate || item.workout_date || item.meal_date || item.sleep_date || item.reflection_date || "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
    return new Date(`${rawDate}T12:00:00`).getTime();
  }
  const ts = new Date(item.createdAt || 0).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

function inRangeDays(items, days) {
  const cutoff = Date.now() - days * 864e5;
  return items.filter(item => itemTimestamp(item) >= cutoff);
}

function renderProgressCard() {
  const days = progressRange === "month" ? 30 : 7;
  const workouts = inRangeDays(data.workouts, days);
  const meals = inRangeDays(data.meals, days);
  const sleepEntries = inRangeDays(data.sleep, days);
  const reflections = inRangeDays(data.reflections, days);
  const sleepNums = sleepEntries.map(s => Number(s.sleepHours ?? s.sleep_hours)).filter(n => Number.isFinite(n) && n > 0);
  const avgSleep = sleepNums.length ? `${(sleepNums.reduce((a, b) => a + b, 0) / sleepNums.length).toFixed(1)}h avg` : `${sleepEntries.length} logged`;

  const openTasks = data.tasks.filter(isPendingTask).length;
  const completedTasks = data.tasks.length - openTasks;
  const activeHabits = data.habits.length;

  const sleepToday = data.sleep.some(isItemLoggedToday);
  const workoutToday = data.workouts.some(isItemLoggedToday);
  const mealToday = data.meals.some(isItemLoggedToday);
  const reviewPrompt = progressRange === "month"
    ? "Show my complete progress for this month across health and productivity."
    : "Give me my complete progress summary for this week across health and productivity.";

  return `<section class="progress-card" aria-label="Progress at a glance">
    <div class="progress-head">
      <span class="eyebrow">${progressRange === "month" ? "30-DAY PROGRESS" : "7-DAY PROGRESS"}</span>
      <div class="range-toggle" role="group" aria-label="Progress timeframe">
        <button class="range-btn ${progressRange === "week" ? "active" : ""}" type="button" data-progress-range="week">7D</button>
        <button class="range-btn ${progressRange === "month" ? "active" : ""}" type="button" data-progress-range="month">30D</button>
      </div>
    </div>

    <div class="progress-grid">
      <button class="progress-tile" type="button" data-open-guide="workouts">
        <span class="progress-tile-label"><i>◉</i>Workouts</span>
        <strong>${workouts.length} ${workouts.length === 1 ? "session" : "sessions"}</strong>
        <small>Last ${days} days</small>
      </button>
      <button class="progress-tile" type="button" data-open-guide="sleep">
        <span class="progress-tile-label"><i>☾</i>Sleep</span>
        <strong>${avgSleep}</strong>
        <small>${sleepEntries.length} ${sleepEntries.length === 1 ? "night" : "nights"}</small>
      </button>
      <button class="progress-tile" type="button" data-open-guide="meals">
        <span class="progress-tile-label"><i>◌</i>Meals</span>
        <strong>${meals.length} logged</strong>
        <small>Last ${days} days</small>
      </button>
      <button class="progress-tile prod" type="button" data-open-guide="tasks">
        <span class="progress-tile-label"><i>⌘</i>Tasks</span>
        <strong>${openTasks} open</strong>
        <small>${completedTasks} completed</small>
      </button>
      <button class="progress-tile prod" type="button" data-open-guide="habits">
        <span class="progress-tile-label"><i>✳</i>Habits</span>
        <strong>${activeHabits} tracked</strong>
        <small>Tap to log streak</small>
      </button>
      <button class="progress-tile prod" type="button" data-open-guide="reflections">
        <span class="progress-tile-label"><i>✎</i>Reflections</span>
        <strong>${reflections.length} notes</strong>
        <small>Last ${days} days</small>
      </button>
    </div>

    <div class="today-strip">
      <span>Today:</span>
      <div class="today-pills">
        <button class="today-dot-pill ${sleepToday ? "done" : ""}" type="button" data-open-guide="sleep">${sleepToday ? "✓" : "+"} Sleep</button>
        <button class="today-dot-pill ${workoutToday ? "done" : ""}" type="button" data-open-guide="workouts">${workoutToday ? "✓" : "+"} Move</button>
        <button class="today-dot-pill ${mealToday ? "done" : ""}" type="button" data-open-guide="meals">${mealToday ? "✓" : "+"} Meal</button>
      </div>
    </div>

    <button class="button button-dark button-sm progress-review-btn" type="button" data-prompt="${esc(reviewPrompt)}">
      See full ${days}-day AI summary <span>↗</span>
    </button>
  </section>`;
}

function renderChat() {
  const suggestions = [
    "How does my sleep affect my tasks?",
    "What should I focus on today?",
    "Review my open tasks and habit streaks",
  ];

  const messagesHtml = data.messages.map(message =>
    `<article class="message ${message.role}">${message.role === "assistant" && message.meta ? `<div class="message-meta">${message.icon ? `<span class="material-symbols-outlined">${esc(message.icon)}</span>` : "✦"} ${esc(message.meta)}</div>` : ""}<div class="message-bubble">${message.role === "assistant" ? renderAssistantMarkdown(message.text) : esc(message.text)}</div><span class="message-time">${esc(message.timeLabel || timeNow())}</span></article>`
  ).join("");

  const activeIntentMeta = QUICK_INTENTS.find(intent => intent.id === activeIntent);
  const intentHelperHtml = activeIntentMeta
    ? `<div class="intent-helper"><span><strong>${esc(activeIntentMeta.label)}</strong> · ${esc(activeIntentMeta.summary)}</span><span class="intent-helper-actions"><button class="text-link" type="button" data-open-guide="${esc(activeIntentMeta.id)}">Customize ↗</button><button class="text-link" type="button" id="clear-intent-btn">Hide</button></span></div>`
    : "";

  const healthCount = data.workouts.length + data.meals.length + data.sleep.length;
  const prodCount = data.tasks.length + data.habits.length + data.reflections.length;

  return `${header(
    "YOUR PERSONAL CHIEF OF STAFF",
    `A little more <span class="heading-accent">in sync.</span>`,
    "See your whole week or month across health and work—just ask, or drop quick notes as you go.",
    `<button class="button button-quiet button-sm" type="button" data-open-guide="weekly">How Nexus works ↗</button>`
  )}
    <div class="chat-layout">
      <section class="chat-panel">
        <div class="chat-topline">
          <div class="chat-agent"><span class="online-dot"></span>Nexus assistant</div>
          <span class="eyebrow">READY WHEN YOU ARE</span>
        </div>
        <div class="chat-messages" id="chat-messages">${messagesHtml}</div>
        <form class="chat-compose" id="chat-form">
          <div class="intent-bar" role="toolbar" aria-label="Quick prompts">
            ${QUICK_INTENTS.map(intent => `<button class="intent-chip ${intent.domain} ${activeIntent === intent.id ? "active" : ""}" type="button" data-intent-id="${esc(intent.id)}"><span class="chip-glyph">${intent.glyph}</span><span>${esc(intent.label)}</span></button>`).join("")}
          </div>
          ${intentHelperHtml}
          <div class="compose-box">
            <textarea id="chat-input" rows="1" placeholder="Ask about your week/month progress, or tell Nexus what you did today…" aria-label="Message Nexus"></textarea>
            <button class="send-button" type="submit" aria-label="Send message">↗</button>
          </div>
          <div class="compose-hint"><span>ENTER TO SEND · SHIFT + ENTER FOR NEW LINE</span><span>SYNCED WITH NEXUS</span></div>
        </form>
      </section>

      <aside class="suggestion-panel">
        ${renderProgressCard()}
        <section class="suggestion-section">
          <span class="eyebrow">ASK ANYTHING</span>
          <h3>Try asking</h3>
          <div class="suggestion-list">
            ${suggestions.map(s => `<button class="suggestion" type="button" data-prompt="${esc(s)}">${esc(s)} <span aria-hidden="true">↗</span></button>`).join("")}
          </div>
        </section>
        <div class="mini-summary">
          <p>All saved logs (click to browse)</p>
          <div class="domain-dots">
            <button class="domain-link" type="button" data-jump-view="health"><i></i>${healthCount} health</button>
            <button class="domain-link prod" type="button" data-jump-view="productivity"><i></i>${prodCount} productivity</button>
          </div>
        </div>
      </aside>
    </div>`;
}

function renderHealth() {
  const tabs = [["workouts", "Workouts"], ["meals", "Meals"], ["sleep", "Sleep"]];
  const config = { workouts: ["Workout", "◉"], meals: ["Meal", "◌"], sleep: ["Sleep", "☾"] };
  const all = data[healthTab] || [];
  const latest = sorted(all);
  const stats = [
    ["WORKOUTS THIS MONTH", data.workouts.filter(x => isCurrentMonth(x.createdAt)).length, "Move at your own pace", "↗"],
    ["MEALS LOGGED", data.meals.filter(x => isCurrentMonth(x.createdAt)).length, "Small notes add up", "✳"],
    ["SLEEP ENTRIES", data.sleep.filter(x => isCurrentMonth(x.createdAt)).length, "Rest is part of progress", "☾"],
  ];
  const rows = latest.length
    ? latest.map(item => `<div class="entry-row"><div class="entry-glyph">${config[healthTab][1]}</div><div class="entry-copy"><div class="entry-title">${esc(item.title)}</div><div class="entry-detail">${esc(item.detail || "Added to your health log")}</div></div><span class="entry-date">${fmtDate(item.createdAt)}</span></div>`).join("")
    : emptyState(config[healthTab][1], `No ${healthTab} logged yet`, "Add your first entry to start building a picture.");
  return `${header("HEALTH / YOUR LOG", `Take care of <span class="heading-accent">you.</span>`, "A simple place to keep track of movement, meals, and rest.", addMenuButton("Add health entry", "health"))}
    <div class="stat-grid">${stats.map(([label, value, foot, mark]) => `<article class="stat-card"><span class="stat-mark">${mark}</span><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-foot">${foot}</div></article>`).join("")}</div>
    <section class="section-card"><div class="section-card-head"><div class="tabs">${tabs.map(([key, label]) => `<button class="tab-button ${healthTab === key ? "active" : ""}" data-health-tab="${key}">${label}</button>`).join("")}</div><span>${all.length} ${all.length === 1 ? "ENTRY" : "ENTRIES"}</span></div><div class="card-body"><div class="entry-list">${rows}</div></div></section>`;
}

function isCurrentMonth(value) {
  const d = new Date(value), now = new Date();
  return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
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
      ? sorted(pendingTasks).map(task => `<div class="entry-row"><div class="entry-glyph">⌘</div><div class="entry-copy"><div class="entry-title">${esc(task.title)}</div><div class="entry-detail">${esc(task.detail || (task.due ? `Due ${fmtDate(task.due, { month: "short", day: "numeric" })}` : "Pending"))}</div></div><span class="entry-date">${fmtDate(task.createdAt)}</span></div>`).join("")
      : emptyState("⌘", "No pending tasks", "Your current task list is clear.");
  }
  if (productivityTab === "habits") {
    body = all.length
      ? sorted(all).map(habit => `<div class="entry-row"><div class="entry-glyph">✳</div><div class="entry-copy"><div class="entry-title">${esc(habit.title)}</div><div class="entry-detail">${esc(habit.detail || "A small practice, repeated")}</div><span class="habit-streak">${esc(habit.frequency || "DAILY").toUpperCase()}</span></div><span class="entry-date">${fmtDate(habit.createdAt)}</span></div>`).join("")
      : emptyState("✳", "No habits yet", "Choose one small thing you’d like to make a regular part of your day.");
  }
  if (productivityTab === "reflections") {
    body = all.length
      ? sorted(all).map(note => `<div class="entry-row"><div class="entry-glyph">✎</div><div class="entry-copy"><div class="reflection-box">${esc(note.detail || note.title)}</div></div><span class="entry-date">${fmtDate(note.createdAt)}</span></div>`).join("")
      : emptyState("✎", "A little space to reflect", "Save a thought, a win, or something you want to remember.");
  }
  const taskCount = data.tasks.filter(isPendingTask).length;
  return `${header("PRODUCTIVITY / YOUR FLOW", `Make room for <span class="heading-accent">what matters.</span>`, "Tasks, habits, and reflections to help you find your rhythm.", addMenuButton("Add productivity entry", "productivity"))}
    <div class="stat-grid"><article class="stat-card"><span class="stat-mark">⌘</span><div class="stat-label">OPEN TASKS</div><div class="stat-value">${taskCount}</div><div class="stat-foot">One step at a time</div></article><article class="stat-card"><span class="stat-mark">✳</span><div class="stat-label">ACTIVE HABITS</div><div class="stat-value">${data.habits.length}</div><div class="stat-foot">Consistency over intensity</div></article><article class="stat-card"><span class="stat-mark">✎</span><div class="stat-label">REFLECTIONS</div><div class="stat-value">${data.reflections.length}</div><div class="stat-foot">Your thoughts, kept safe</div></article></div>
    <section class="section-card"><div class="section-card-head"><div class="tabs">${tabs.map(([key, label]) => `<button class="tab-button ${productivityTab === key ? "active" : ""}" data-productivity-tab="${key}">${label}</button>`).join("")}</div><span>${all.length} ${all.length === 1 ? "ITEM" : "ITEMS"}</span></div><div class="card-body"><div class="entry-list">${body}</div></div></section>`;
}

function historyRows() {
  const records = [
    ...data.workouts.map(x => ({ ...x, domain: "health", kind: "Workout", glyph: "◉" })),
    ...data.meals.map(x => ({ ...x, domain: "health", kind: "Meal", glyph: "◌" })),
    ...data.sleep.map(x => ({ ...x, domain: "health", kind: "Sleep", glyph: "☾" })),
    ...data.tasks.map(x => ({ ...x, domain: "productivity", kind: "Task", glyph: "⌘" })),
    ...data.habits.map(x => ({ ...x, domain: "productivity", kind: "Habit", glyph: "✳" })),
    ...data.reflections.map(x => ({ ...x, domain: "productivity", kind: "Reflection", glyph: "✎" })),
  ];
  const cutoff = historyFilters.range === "week" ? Date.now() - 7 * 864e5 : historyFilters.range === "month" ? Date.now() - 30 * 864e5 : 0;
  const query = historyFilters.search.toLowerCase();
  return sorted(records).filter(x => (historyFilters.domain === "all" || x.domain === historyFilters.domain) && new Date(x.createdAt).getTime() >= cutoff && (!query || `${x.title} ${x.detail} ${x.kind}`.toLowerCase().includes(query)));
}

function renderHistory() {
  const records = historyRows();
  const rows = records.length
    ? records.map(item => `<tr><td><span class="tag ${item.domain}">${item.domain}</span></td><td><span class="history-title">${item.glyph} &nbsp;${esc(item.title)}</span><span class="history-detail">${esc(item.detail || item.kind)}</span></td><td>${fmtDate(item.createdAt, { month: "short", day: "numeric", year: "numeric" })}</td></tr>`).join("")
    : `<tr><td colspan="3">${emptyState("◷", "No matching activity", "Try another filter or add a new entry.")}</td></tr>`;
  const visibleThreadItems = visibleThreads();
  const threadRows = visibleThreadItems.length
    ? visibleThreadItems.map(thread => `<button class="thread-row" type="button" data-thread-id="${esc(thread.id)}"><span class="thread-icon">◷</span><span class="thread-copy"><strong>${esc(getThreadTitle(thread))}</strong><small>${thread.updated_at ? fmtDate(thread.updated_at, { month: "short", day: "numeric", year: "numeric" }) : "Conversation"}</small></span><span>↗</span></button>`).join("")
    : emptyState("◷", "No saved conversations yet", "Send a chat message to create your first thread.");
  return `${header("HISTORY / THE THROUGH LINE", `Your days, <span class="heading-accent">in view.</span>`, "A combined timeline of the things you’ve logged and worked on.")}
    <section class="section-card thread-card"><div class="section-card-head"><h2>Conversations</h2><span>${visibleThreadItems.length} ${visibleThreadItems.length === 1 ? "THREAD" : "THREADS"}</span></div><div class="thread-list">${threadRows}</div></section>
    <div class="filters"><input class="search-control" id="history-search" type="search" placeholder="⌕  Search your history…" value="${esc(historyFilters.search)}" aria-label="Search history"><select class="control" id="history-domain" aria-label="Filter by category"><option value="all">All activity</option><option value="health" ${historyFilters.domain === "health" ? "selected" : ""}>Health</option><option value="productivity" ${historyFilters.domain === "productivity" ? "selected" : ""}>Productivity</option></select><select class="control" id="history-range" aria-label="Filter by date"><option value="all">Any time</option><option value="week" ${historyFilters.range === "week" ? "selected" : ""}>Past 7 days</option><option value="month" ${historyFilters.range === "month" ? "selected" : ""}>Past 30 days</option></select></div>
    <section class="section-card"><div class="section-card-head"><h2>Recent activity</h2><span>${records.length} ${records.length === 1 ? "RECORD" : "RECORDS"}</span></div><div class="card-body" style="padding:0"><table class="history-table"><thead><tr><th>Area</th><th>Activity</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

function autoResizeInput(textarea) {
  if (!textarea) return;
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, 96)}px`;
}

function applyChatPrefill(text, intentId = "") {
  if (intentId) activeIntent = intentId;
  if (currentView !== "chat") setView("chat");
  else render();

  const input = document.querySelector("#chat-input");
  if (!input) return;
  input.value = text;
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
    return chipsRow("focus", "What to include in your 7-day review", [
      "Everything (Health + Work)",
      "Sleep & Workouts",
      "Tasks & Habits",
    ]);
  }
  if (nodeId === "monthly") {
    return chipsRow("focus", "What to include in your 30-day review", [
      "Full month overview",
      "Sleep & Fitness trends",
      "Productivity & Streaks",
    ]);
  }
  if (nodeId === "workouts") {
    return [
      chipsRow("activity", "Activity (Required)", ["Running", "Gym workout", "Yoga", "Swimming", "Cycling"]),
      chipsRow("duration", "Duration (Optional)", ["20 min", "30 min", "45 min", "60 min", "Skip"]),
      chipsRow("when", "Date (Defaults to today)", ["today", "yesterday", "2 days ago"]),
      inputRow("calories", "Calories burned (Optional)", "e.g. 280"),
    ].join("");
  }
  if (nodeId === "meals") {
    return [
      chipsRow("mealType", "Meal type (Required)", ["Breakfast", "Lunch", "Dinner", "Snack"]),
      inputRow("food", "What did you eat? (Optional)", "e.g. oatmeal with banana and almonds"),
      inputRow("calories", "Calories (Optional)", "e.g. 420"),
      chipsRow("when", "Date (Defaults to today)", ["today", "yesterday"]),
    ].join("");
  }
  if (nodeId === "sleep") {
    return [
      chipsRow("hours", "Hours slept (Required)", ["6", "7", "7.5", "8", "9"]),
      chipsRow("quality", "Sleep quality (Optional)", ["Poor", "Okay", "Good", "Excellent", "Skip"]),
      chipsRow("when", "When (Defaults to today)", ["last night", "2 nights ago"]),
    ].join("");
  }
  if (nodeId === "tasks") {
    const modeRow = chipsRow("mode", "Action", ["Add task", "View open tasks", "Mark task done"]);
    if (d.mode === "View open tasks") return modeRow;
    if (d.mode === "Mark task done") {
      return modeRow + inputRow("title", "Task title (Required)", "e.g. Finish project presentation");
    }
    return [
      modeRow,
      inputRow("title", "Task title (Required)", "e.g. Submit weekly report"),
      chipsRow("priority", "Priority (Optional)", ["low", "medium", "high"]),
      chipsRow("due", "Due date (Defaults to today)", ["today", "tomorrow", "this Friday"]),
    ].join("");
  }
  if (nodeId === "habits") {
    const modeRow = chipsRow("mode", "Action", ["Create habit", "Log today's streak", "Deactivate habit"]);
    const nameRow = inputRow("name", "Habit name (Include unit in parentheses if measurable)", "e.g. Drink water (L)");
    if (d.mode !== "Create habit") return modeRow + nameRow;
    return [
      modeRow,
      nameRow,
      chipsRow("frequency", "Frequency (Required)", ["daily", "weekly"]),
      inputRow("target", "Target count (Required, default 1)", "e.g. 2.5"),
    ].join("");
  }
  if (nodeId === "reflections") {
    return [
      inputRow("note", "Reflection note (Required)", "e.g. Felt energized after morning walk"),
      chipsRow("mood", "Mood (Optional)", ["Calm", "Good", "Tired", "Stressed", "Excited", "Skip"]),
      chipsRow("when", "Date (Defaults to today)", ["today", "yesterday"]),
    ].join("");
  }
  return [
    chipsRow("preset", "Pick a combined question", [
      "How does my sleep affect my tasks and focus?",
      "Summarize my workouts, meals, and habits this week",
      "What should I prioritize today based on my energy?",
    ]),
    inputRow("preset", "Or customize your question", "Ask Nexus anything across health & productivity"),
  ].join("");
}

function renderGuideModalBody() {
  const host = document.querySelector("#guide-modal-body");
  if (!host) return;
  const cfg = GUIDE_NODES[selectedTreeNode] || GUIDE_NODES.weekly;
  const previewText = buildTreePrompt(selectedTreeNode);

  host.innerHTML = `
    <div class="how-steps" aria-label="How Nexus works in 3 steps">
      <div class="how-step">
        <span class="how-step-num">01 · QUICK NOTES</span>
        <strong>Text naturally</strong>
        <span>Tell Nexus about a meal, workout, sleep, task, or habit in 1 casual sentence.</span>
      </div>
      <div class="how-step">
        <span class="how-step-num">02 · NO RIGID FORMS</span>
        <strong>Nexus organizes it</strong>
        <span>Your notes automatically update your Health and Productivity logs.</span>
      </div>
      <div class="how-step">
        <span class="how-step-num">03 · THE BIG PICTURE</span>
        <strong>See your week or month at once</strong>
        <span>Ask once to get your full 7-day or 30-day progress &amp; patterns combined.</span>
      </div>
    </div>

    <div class="tree-canvas" aria-label="Interactive Nexus Tracking Tree">
      <div class="tree-root">
        <strong><span>✦</span> Nexus — Your Personal Chief of Staff</strong>
        <small>Click any item below to see what details to share and test it in chat</small>
      </div>
      <div class="tree-trunk" aria-hidden="true"></div>
      <div class="tree-branches">
        ${TREE_BRANCHES.map(branch => `
          <div class="tree-branch-col ${branch.tone}">
            <div class="tree-branch-header">
              <div style="display:flex;align-items:center;gap:7px"><i></i><strong>${branch.label}</strong></div>
              <span>${branch.tag}</span>
            </div>
            <div class="tree-leaves">
              ${branch.leaves.map(leaf => `
                <button class="tree-leaf ${selectedTreeNode === leaf.id ? "active" : ""}" type="button" data-tree-leaf="${leaf.id}">
                  <span class="tree-leaf-title"><span>${leaf.glyph} ${leaf.title}</span><span>→</span></span>
                  <span class="tree-leaf-hint">${leaf.hint}</span>
                </button>
              `).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    </div>

    <div class="inspector-grid">
      <section class="inspector-card" aria-label="Details to share">
        <div class="inspector-head">
          <div>
            <span class="eyebrow">${cfg.domain}</span>
            <h3>${cfg.title}</h3>
          </div>
          ${cfg.entryType ? `<button class="button button-quiet button-sm" type="button" data-guide-form="${cfg.entryType}">Quick Form +</button>` : ""}
        </div>
        <p style="margin:0;color:var(--muted);font-size:12.5px;line-height:1.45">${cfg.description}</p>
        <div class="example-callout">
          <span class="eyebrow">SAY IT LIKE THIS</span>
          “${esc(cfg.example)}”
        </div>
        <div class="schema-group">
          <span class="schema-label">Just mention</span>
          <div class="schema-pills">${cfg.required.map(r => `<span class="schema-pill">${esc(r)}</span>`).join("")}</div>
        </div>
        <div class="schema-group">
          <span class="schema-label">Nice extras (optional)</span>
          <div class="schema-pills">${cfg.optional.map(o => `<span class="schema-pill optional">${esc(o)}</span>`).join("")}</div>
        </div>
        <div class="inspector-tip"><strong>Good to know:</strong> ${esc(cfg.tip)}</div>
      </section>

      <section class="builder-card" aria-label="Try it now">
        <div>
          <span class="eyebrow">TEST IT RIGHT NOW</span>
          <h3 style="margin:2px 0 0;font-size:15px">Build a quick message</h3>
        </div>
        <div class="builder-controls">${renderBuilderControls(selectedTreeNode)}</div>
        <div class="prompt-preview">
          <span class="eyebrow">YOUR MESSAGE</span>
          <span id="guide-prompt-preview">${esc(previewText)}</span>
        </div>
        <div class="builder-actions">
          <button class="button button-quiet" type="button" id="guide-prefill-btn">Put in Chat</button>
          <button class="button button-dark" type="button" id="guide-send-btn">Ask Nexus now <span>↗</span></button>
        </div>
      </section>
    </div>`;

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
      if (previewEl) previewEl.textContent = buildTreePrompt(selectedTreeNode);
    });
  });

  host.querySelector("[data-guide-form]")?.addEventListener("click", btnEvent => {
    const entryType = btnEvent.currentTarget.dataset.guideForm;
    document.querySelector("#guide-modal")?.close();
    openEntry(entryType);
  });

  host.querySelector("#guide-prefill-btn")?.addEventListener("click", () => {
    const prompt = buildTreePrompt(selectedTreeNode);
    document.querySelector("#guide-modal")?.close();
    applyChatPrefill(prompt, selectedTreeNode);
  });

  host.querySelector("#guide-send-btn")?.addEventListener("click", () => {
    const prompt = buildTreePrompt(selectedTreeNode);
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

function bindViewEvents() {
  document.querySelectorAll("[data-add]").forEach(button => button.addEventListener("click", () => openEntry(button.dataset.add)));
  document.querySelectorAll("[data-add-menu]").forEach(button => button.addEventListener("click", () => openEntryChooser(button.dataset.addMenu)));
  document.querySelectorAll("[data-health-tab]").forEach(button => button.addEventListener("click", () => { healthTab = button.dataset.healthTab; render(); }));
  document.querySelectorAll("[data-productivity-tab]").forEach(button => button.addEventListener("click", () => { productivityTab = button.dataset.productivityTab; render(); }));
  document.querySelectorAll("[data-prompt]").forEach(button => button.addEventListener("click", () => sendMessage(button.dataset.prompt)));
  document.querySelectorAll("[data-thread-id]").forEach(button => button.addEventListener("click", () => openThread(button.dataset.threadId).catch(error => toast(error.message))));
  document.querySelectorAll("[data-open-guide]").forEach(button => button.addEventListener("click", () => openGuideModal(button.dataset.openGuide)));
  document.querySelectorAll("[data-jump-view]").forEach(button => button.addEventListener("click", () => setView(button.dataset.jumpView)));
  document.querySelectorAll("[data-progress-range]").forEach(button => button.addEventListener("click", () => {
    progressRange = button.dataset.progressRange;
    render();
  }));
  document.querySelectorAll("[data-intent-id]").forEach(button => button.addEventListener("click", () => {
    const intent = QUICK_INTENTS.find(i => i.id === button.dataset.intentId);
    if (intent) applyChatPrefill(intent.template, intent.id);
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
    input?.addEventListener("input", () => autoResizeInput(input));
    input?.addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });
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
    data.messages.push({ role: "assistant", text: "Your message is too long. Please keep it under 1,000 characters.", meta: "MESSAGE TOO LONG", time: Date.now(), timeLabel: timeNow() });
    saveData();
    render();
    return;
  }

  isStreamingReply = true;
  activeIntent = "";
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
      meta: isHttpError ? "REQUEST COULD NOT BE COMPLETED" : "CONNECTION NEEDED",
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
    meta: "NEXUS RESPONSE",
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
    meta: "NEXUS RESPONSE",
  };
}

const entryConfig = {
  workouts: { kicker: "HEALTH / MOVEMENT", title: "Log a workout", fields: [["workout_type", "Activity", "text", "e.g. Run, strength training"], ["duration_minutes", "Duration in minutes", "number", "e.g. 30"], ["calories_burned", "Calories burned (optional)", "number", "e.g. 250"], ["workout_date", "Workout date", "date", ""], ["notes", "Notes (optional)", "textarea", "How did it feel?"]] },
  meals: { kicker: "HEALTH / NUTRITION", title: "Log a meal", fields: [["meal_type", "Meal type", "text", "e.g. Breakfast, lunch, snack"], ["description", "What did you eat?", "textarea", "Describe your meal"], ["calories", "Calories (optional)", "number", "e.g. 500"], ["meal_date", "Meal date", "date", ""]] },
  sleep: { kicker: "HEALTH / REST", title: "Log your sleep", fields: [["sleep_date", "Sleep date", "date", ""], ["sleep_hours", "Hours slept", "number", "e.g. 7.5"], ["sleep_quality", "Sleep quality", "select", "Poor|Okay|Good|Excellent"], ["notes", "Notes (optional)", "textarea", "How rested do you feel?"]] },
  tasks: { kicker: "PRODUCTIVITY / TASKS", title: "Add a task", fields: [["title", "What needs doing?", "text", "A clear, small next step"], ["description", "Description (optional)", "textarea", "Add a little context"], ["status", "Status", "select", "pending|in progress|completed"], ["priority", "Priority", "select", "low|medium|high"], ["due_date", "Due date", "date", ""]] },
  habits: { kicker: "PRODUCTIVITY / HABITS", title: "Start a habit", fields: [["name", "What would you like to practice?", "text", "e.g. Drink water (L)"], ["description", "Description (optional)", "textarea", "Make it easy to begin"], ["frequency", "How often?", "select", "Daily|A few times a week|Weekly"], ["target_count", "Target count", "number", "e.g. 3"], ["current_streak", "Current streak", "number", "e.g. 0"], ["longest_streak", "Longest streak", "number", "e.g. 0"], ["is_active", "Active habit", "checkbox", ""]] },
  reflections: { kicker: "PRODUCTIVITY / REFLECTION", title: "Save a reflection", fields: [["content", "What’s on your mind?", "textarea", "A small win, a thought, or something you learned"], ["mood", "Mood (optional)", "select", "Calm|Good|Tired|Stressed|Excited"], ["reflection_date", "Reflection date", "date", ""]] },
};

let activeEntryType = "";

function openEntryChooser(domain) {
  const choices = domain === "health"
    ? [["workouts", "Workout", "Movement, duration, calories, and notes", "◉"], ["meals", "Meal", "Food, calories, and meal notes", "◌"], ["sleep", "Sleep", "Sleep duration, quality, and notes", "☾"]]
    : [["tasks", "Task", "Title, status, priority, and due date", "⌘"], ["habits", "Habit", "Frequency, targets, and streak details", "✳"], ["reflections", "Reflection", "Thoughts, mood, and reflection date", "✎"]];

  activeEntryType = "";
  document.querySelector("#modal-kicker").textContent = domain === "health" ? "HEALTH / ADD TO YOUR LOG" : "PRODUCTIVITY / ADD TO YOUR FLOW";
  document.querySelector("#modal-title").textContent = "What would you like to add?";
  document.querySelector("#modal-fields").innerHTML = `<div class="entry-choice-list">${choices.map(([type, title, detail, icon]) => `<button class="entry-choice" type="button" data-entry-choice="${type}"><span class="entry-choice-icon">${icon}</span><span><strong>${title}</strong><small>${detail}</small></span><span>↗</span></button>`).join("")}</div>`;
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
    saveData();
    document.querySelector("#entry-modal").close();
    render();
    loadBackendLogs().catch(() => { });
    toast("Saved to your Nexus account.");
  } catch (error) {
    toast(error.message);
  }
});

document.querySelectorAll(".nav-link").forEach(button => button.addEventListener("click", () => setView(button.dataset.view)));
document.querySelector("#today-label").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date()).toUpperCase();
document.querySelector("#mobile-menu").addEventListener("click", () => {
  document.querySelector("#sidebar").classList.add("open");
  document.querySelector(".mobile-backdrop")?.classList.add("open");
});

const backdrop = document.createElement("div");
backdrop.className = "mobile-backdrop";
backdrop.addEventListener("click", () => {
  document.querySelector("#sidebar").classList.remove("open");
  backdrop.classList.remove("open");
});
document.body.append(backdrop);

document.querySelector(".brand")?.addEventListener("click", event => {
  event.preventDefault();
  setView("chat");
});
document.querySelector("#about-button").addEventListener("click", () => openGuideModal());
document.querySelector("#open-guide-btn").addEventListener("click", () => openGuideModal());
document.querySelector("#profile-button")?.addEventListener("click", () => openGuideModal());
document.querySelector("#guide-close-btn").addEventListener("click", () => document.querySelector("#guide-modal")?.close());
document.querySelector("#guide-modal")?.addEventListener("click", event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
document.querySelector("#credit-pill")?.addEventListener("click", () => {
  const modeNote = creditsState.limitEnabled ? "daily cap enforced" : "soft counter (cap currently off)";
  toast(`${creditsState.remaining} of ${creditsState.limit} daily AI credits left today (${modeNote}).`);
});
document.addEventListener("click", event => {
  if (openThreadMenuId && !event.target.closest(".recent-chat-item")) {
    openThreadMenuId = null;
    renderRecentChats();
  }
});

boot();
