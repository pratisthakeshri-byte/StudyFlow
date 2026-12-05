/* ==========================================================================
   StudyFlow Supabase Configuration
   --------------------------------------------------------------------------
   Enter your Supabase Project URL and public anon/publishable key below:
     1. Open Supabase Dashboard -> Project Settings -> API
     2. Copy "Project URL" (e.g. https://abcdefghijklmnop.supabase.co) -> url
     3. Copy "anon" / "publishable" key -> anonKey
   NEVER put your Supabase service_role or secret key in frontend code.
   ========================================================================== */

(function (global) {
  "use strict";

  const config = {
    url: "https://fjkgcbhgixzvmoxmyitd.supabase.co",
    anonKey: "sb_publishable_aw7hkMAtiY79S94hy-80tA_hvUMqcE2",
    localRedirectUrl: "http://127.0.0.1:5500/index.html"
  };

  function normalizeUrl(raw) {
    return String(raw || "").trim().replace(/\/+$/, "");
  }

  function isConfigured() {
    const u = normalizeUrl(config.url);
    const k = String(config.anonKey || "").trim();
    if (!u || !k) return false;
    if (/your[_-]|example|<|>/i.test(u) || /your[_-]|example|<|>/i.test(k)) return false;

    const validUrl =
      /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?::\d+)?$/i.test(u) ||
      /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(u);
    return validUrl && k.length >= 20;
  }

  global.STUDYFLOW_SUPABASE_CONFIG = {
    get url() {
      return normalizeUrl(config.url);
    },
    set url(val) {
      config.url = val;
    },
    get anonKey() {
      return String(config.anonKey || "").trim();
    },
    set anonKey(val) {
      config.anonKey = val;
    },
    get localRedirectUrl() {
      return String(config.localRedirectUrl || "http://127.0.0.1:5500/index.html").trim();
    },
    set localRedirectUrl(val) {
      config.localRedirectUrl = val;
    },
    isConfigured
  };
})(window);
