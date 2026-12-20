window.NEXUS_SUPABASE_URL = "https://vcunjtdbwlfkajnwxiut.supabase.co";
window.NEXUS_SUPABASE_ANON_KEY = "sb_publishable_dP5U6QM3wfWg5WsMfMsaLA_Wros51Q8";
// Set your deployed backend origin below when hosting frontend separately (e.g. "https://nexus-api.onrender.com").
// On localhost, "" falls back to "/api" (handled by frontend/server.js).
window.NEXUS_API_BASE = ["127.0.0.1", "localhost"].includes(window.location.hostname)
  ? ""
  : "https://arc-backend.ashyriver-08a97c4f.indonesiacentral.azurecontainerapps.io";
