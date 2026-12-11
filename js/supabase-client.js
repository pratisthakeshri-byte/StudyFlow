/* ==========================================================================
   StudyFlow Supabase Client — Authentication, OAuth & RLS Data Sync
   ========================================================================== */

(function (global) {
  "use strict";

  const REMEMBER_KEY = "studyflow_remember_me_v1";
  let clientInstance = null;
  let currentSession = null;
  function getUrlAuthString() {
    try {
      const search = (global.location && global.location.search) || "";
      const hash = (global.location && global.location.hash) || "";
      return String(search + (hash ? (search ? "&" : "") + hash : ""));
    } catch {
      return "";
    }
  }

  function hasUrlParam(pattern) {
    return getUrlAuthString().toLowerCase().includes(String(pattern).toLowerCase());
  }

  function getUrlAuthInfo() {
    let searchParams = null;
    let hashParams = null;
    try {
      if (typeof URLSearchParams === "function") {
        const search = String((global.location && global.location.search) || "").replace(/^\?/, "");
        const hash = String((global.location && global.location.hash) || "").replace(/^#/, "");
        searchParams = new URLSearchParams(search);
        hashParams = new URLSearchParams(hash);
      }
    } catch {
      // Ignore malformed query/hash strings
    }

    const pick = (key) =>
      (hashParams && hashParams.get(key)) || (searchParams && searchParams.get(key)) || "";
    const error = pick("error");
    const errorCode = pick("error_code");
    const errorDescription = pick("error_description").replace(/\+/g, " ");
    const type = pick("type");
    const hasToken = Boolean(pick("access_token") || pick("refresh_token") || pick("code") || pick("token_hash"));
    const isExpired =
      errorCode.toLowerCase() === "otp_expired" ||
      /expired|invalid/i.test(errorDescription);

    return {
      error,
      errorCode,
      errorDescription,
      type,
      isExpired,
      hasCallback: Boolean(hasToken || error || errorCode || errorDescription || type === "recovery" || type === "signup")
    };
  }

  function hasAuthCallbackInUrl() {
    return getUrlAuthInfo().hasCallback;
  }

  function getUrlAuthError() {
    const info = getUrlAuthInfo();
    return info.errorDescription || info.error || "";
  }

  function clearAuthParamsFromUrl() {
    try {
      if (!global.history || !global.history.replaceState || !global.location) return;
      const hash = String(global.location.hash || "");
      const search = String(global.location.search || "");
      const isAuthHash = /(?:access_token=|refresh_token=|error=|error_code=|type=)/i.test(hash);
      const isAuthSearch = /(?:code=|token_hash=|error=|error_code=|type=)/i.test(search);
      if (!isAuthHash && !isAuthSearch) return;
      const cleanPath = global.location.pathname || "/index.html";
      const keepHash = !isAuthHash && hash ? hash : "";
      global.history.replaceState(global.history.state, "", cleanPath + keepHash);
    } catch {
      // Ignore restricted history contexts
    }
  }

  let recoveryPending = hasUrlParam("type=recovery");

  function getRememberPreference() {
    try {
      return localStorage.getItem(REMEMBER_KEY) !== "false";
    } catch {
      return true;
    }
  }

  function setRememberPreference(remember) {
    try {
      localStorage.setItem(REMEMBER_KEY, remember ? "true" : "false");
    } catch {
      // Ignore storage error
    }
  }

  function createAuthStorageAdapter() {
    return {
      getItem: (key) => {
        try {
          return sessionStorage.getItem(key) || localStorage.getItem(key);
        } catch {
          return null;
        }
      },
      setItem: (key, value) => {
        try {
          if (getRememberPreference()) {
            localStorage.setItem(key, value);
            sessionStorage.removeItem(key);
          } else {
            sessionStorage.setItem(key, value);
            localStorage.removeItem(key);
          }
        } catch {
          // Ignore storage error
        }
      },
      removeItem: (key) => {
        try {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        } catch {
          // Ignore
        }
      }
    };
  }

  function isConfigured() {
    return Boolean(
      global.STUDYFLOW_SUPABASE_CONFIG &&
        typeof global.STUDYFLOW_SUPABASE_CONFIG.isConfigured === "function" &&
        global.STUDYFLOW_SUPABASE_CONFIG.isConfigured()
    );
  }

  function isSDKLoaded() {
    return Boolean(global.supabase && typeof global.supabase.createClient === "function");
  }

  function getClient() {
    if (clientInstance) return clientInstance;
    if (!isConfigured() || !isSDKLoaded()) return null;

    const cfg = global.STUDYFLOW_SUPABASE_CONFIG;
    clientInstance = global.supabase.createClient(cfg.url.trim(), cfg.anonKey.trim(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storage: createAuthStorageAdapter()
      }
    });
    return clientInstance;
  }

  function getRedirectUrl() {
    const cfgRedirect =
      (global.STUDYFLOW_SUPABASE_CONFIG && global.STUDYFLOW_SUPABASE_CONFIG.localRedirectUrl) ||
      "http://127.0.0.1:5500/index.html";
    try {
      const loc = global.location;
      if (!loc || loc.protocol === "file:") return cfgRedirect;
      const isLocalHost = loc.hostname === "127.0.0.1" || loc.hostname === "localhost";
      if (isLocalHost && loc.port === "5500") {
        return cfgRedirect;
      }
      const pathName = String(loc.pathname || "/");
      if (pathName === "/" || pathName === "") return loc.origin + "/index.html";
      if (pathName.endsWith("/")) return loc.origin + pathName + "index.html";
      return loc.origin + pathName;
    } catch {
      return cfgRedirect;
    }
  }

  function extractUserProfile(user) {
    if (!user) return null;
    const meta = user.user_metadata || {};
    return {
      id: user.id,
      email: user.email || "",
      name: meta.full_name || meta.name || (user.email ? user.email.split("@")[0] : "Student"),
      avatarUrl: meta.avatar_url || meta.picture || "",
      provider: (user.app_metadata && user.app_metadata.provider) || "email"
    };
  }

  async function initAuth(onAuthEvent) {
    const client = getClient();
    if (!client) {
      return { configured: false, session: null };
    }

    const { data, error } = await client.auth.getSession();
    if (error) {
      console.warn("Supabase getSession warning:", error.message);
    }
    currentSession = (data && data.session) || null;

    client.auth.onAuthStateChange((event, session) => {
      currentSession = session || null;
      if (event === "PASSWORD_RECOVERY") {
        recoveryPending = true;
      } else if (event === "SIGNED_OUT") {
        recoveryPending = false;
      }
      if (typeof onAuthEvent === "function") {
        onAuthEvent(event, currentSession);
      }
    });

    return { configured: true, session: currentSession };
  }

  function getUnavailableClientError() {
    if (!isConfigured()) {
      return "Supabase is not configured yet. Add your Project URL and anon/publishable key in js/supabase-config.js.";
    }
    if (!isSDKLoaded()) {
      return "Supabase Auth SDK failed to load. Check your internet connection and refresh the page.";
    }
    return "Unable to initialize Supabase client.";
  }

  async function signUp({ fullName, email, password }) {
    const client = getClient();
    if (!client) {
      return { ok: false, error: getUnavailableClientError() };
    }

    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: getRedirectUrl(),
        data: {
          full_name: fullName.trim()
        }
      }
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    // Supabase returns an empty identities array when an email already exists with email confirmation enabled
    if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        error: "An account with this email already exists. Please sign in or reset your password."
      };
    }

    return {
      ok: true,
      needsEmailVerification: !(data && data.session),
      user: data ? data.user : null,
      session: data ? data.session : null
    };
  }

  async function resendVerificationEmail(email) {
    const client = getClient();
    if (!client) {
      return { ok: false, error: getUnavailableClientError() };
    }

    const cleanEmail = String(email || "").trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: "Please enter a valid email address." };
    }

    const { error } = await client.auth.resend({
      type: "signup",
      email: cleanEmail,
      options: {
        emailRedirectTo: getRedirectUrl()
      }
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }

  async function signInWithPassword({ email, password, rememberMe = true }) {
    const client = getClient();
    if (!client) {
      return { ok: false, error: getUnavailableClientError() };
    }

    setRememberPreference(rememberMe);
    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    currentSession = data.session;
    return { ok: true, session: data.session, user: data.user };
  }

  async function signInWithGoogle() {
    const client = getClient();
    if (!client) {
      return { ok: false, error: getUnavailableClientError() };
    }

    if (global.location && global.location.protocol === "file:") {
      return {
        ok: false,
        error: "Google OAuth requires serving StudyFlow over http://localhost or https:// (cannot redirect back to file://)."
      };
    }

    setRememberPreference(true);
    const { error } = await client.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: getRedirectUrl(),
        queryParams: {
          access_type: "offline",
          prompt: "select_account"
        }
      }
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }

  async function sendPasswordReset(email) {
    const client = getClient();
    if (!client) {
      return { ok: false, error: getUnavailableClientError() };
    }

    const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: getRedirectUrl()
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }

  async function updatePassword(newPassword) {
    const client = getClient();
    if (!client) {
      return { ok: false, error: getUnavailableClientError() };
    }
    const { error } = await client.auth.updateUser({ password: newPassword });
    if (error) return { ok: false, error: error.message };
    recoveryPending = false;
    return { ok: true };
  }

  async function signOut() {
    const client = getClient();
    currentSession = null;
    recoveryPending = false;
    if (!client) return { ok: true };
    const { error } = await client.auth.signOut();
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  /* ------------------------------------------------------------------------
     RLS-Protected PostgreSQL Sync Helpers
     ------------------------------------------------------------------------ */
  async function pullWorkspace(userId) {
    const client = getClient();
    if (!client || !userId) return { ok: false };

    try {
      const [profRes, asgnRes, planRes, sessRes, goalRes] = await Promise.all([
        client.from("profiles").select("*").eq("id", userId).maybeSingle(),
        client.from("assignments").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
        client.from("study_plans").select("*").eq("user_id", userId).order("date_key", { ascending: true }),
        client.from("study_sessions").select("*").eq("user_id", userId).order("completed_at", { ascending: false }),
        client.from("user_goals").select("*").eq("user_id", userId).maybeSingle()
      ]);

      const queryErr = asgnRes.error || profRes.error || planRes.error || sessRes.error || goalRes.error;
      if (queryErr) {
        console.warn("Supabase pullWorkspace query warning:", queryErr.message);
        return { ok: false, schemaError: queryErr.message };
      }

      return {
        ok: true,
        profile: profRes.data || null,
        assignments: (asgnRes.data || []).map((row) => ({
          id: row.id,
          user_id: row.user_id,
          title: row.title,
          subject: row.subject,
          description: row.description || "",
          deadline: row.deadline,
          priority: row.priority,
          status: row.status,
          subtasks: Array.isArray(row.subtasks) ? row.subtasks : [],
          recurrence: row.recurrence && typeof row.recurrence === "object" ? row.recurrence : { enabled: false },
          attachments: Array.isArray(row.attachments) ? row.attachments : [],
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          completedAt: row.completed_at
        })),
        studyPlans: (planRes.data || []).map((row) => ({
          id: row.id,
          user_id: row.user_id,
          assignmentId: row.assignment_id || "",
          dateKey: row.date_key,
          title: row.title,
          subject: row.subject || "",
          durationMins: row.duration_mins,
          completed: Boolean(row.completed),
          createdAt: row.created_at
        })),
        focusSessions: (sessRes.data || []).map((row) => ({
          id: row.id,
          user_id: row.user_id,
          assignmentId: row.assignment_id || "",
          subject: row.subject || "General Study",
          durationMins: row.duration_mins,
          mode: row.mode || "focus",
          completedAt: row.completed_at
        })),
        goals: goalRes.data
          ? {
              dailyTargetSessions: goalRes.data.daily_target_sessions,
              weeklyTargetAssignments: goalRes.data.weekly_target_assignments
            }
          : null
      };
    } catch (err) {
      console.warn("Supabase workspace pull error:", err);
      return { ok: false, error: err.message };
    }
  }

  async function upsertProfile(userId, profileData, settingsData) {
    const client = getClient();
    if (!client || !userId) return { ok: false };

    const payload = {
      id: userId,
      email: (profileData.email || "").toLowerCase(),
      full_name: profileData.name || "",
      avatar_url: profileData.avatarUrl || "",
      major: profileData.major || "",
      updated_at: new Date().toISOString()
    };

    if (settingsData) {
      payload.theme = settingsData.theme || "light";
      payload.accent_color = settingsData.accentColor || "";
      payload.preferences = {
        inAppAlerts: Boolean(settingsData.inAppAlerts),
        urgent24h: Boolean(settingsData.urgent24h),
        browserNotifications: Boolean(settingsData.browserNotifications),
        sidebarCollapsed: Boolean(settingsData.sidebarCollapsed)
      };
    }

    const { error } = await client.from("profiles").upsert(payload, { onConflict: "id" });
    if (error) {
      console.warn("Supabase profile upsert error:", error.message);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }

  const ATTACHMENT_BUCKET = "assignment-attachments";

  function sanitizeAttachmentMeta(att) {
    return {
      id: att.id,
      name: att.name,
      type: att.type || "application/octet-stream",
      ext: att.ext || "",
      size: Number(att.size) || 0,
      storagePath: att.storagePath || "",
      userId: att.userId || "",
      uploadedAt: att.uploadedAt || new Date().toISOString()
    };
  }

  async function syncAssignments(userId, assignments) {
    const client = getClient();
    if (!client || !userId) return { ok: false };
    try {
      const { data: existing } = await client
        .from("assignments")
        .select("id")
        .eq("user_id", userId);
      const localIds = new Set(assignments.map((a) => a.id));
      const toDelete = (existing || []).map((r) => r.id).filter((id) => !localIds.has(id));

      if (toDelete.length > 0) {
        await client.from("assignments").delete().in("id", toDelete).eq("user_id", userId);
      }

      if (assignments.length > 0) {
        const baseRows = assignments.map((a) => ({
          id: a.id,
          user_id: userId,
          title: a.title,
          subject: a.subject,
          description: a.description || "",
          deadline: new Date(a.deadline).toISOString(),
          priority: a.priority,
          status: a.status,
          subtasks: Array.isArray(a.subtasks) ? a.subtasks : [],
          created_at: a.createdAt || new Date().toISOString(),
          updated_at: a.updatedAt || new Date().toISOString(),
          completed_at: a.completedAt || null
        }));
        const fullRows = baseRows.map((row, idx) => {
          const src = assignments[idx];
          return {
            ...row,
            recurrence: src.recurrence || { enabled: false },
            attachments: Array.isArray(src.attachments)
              ? src.attachments.map(sanitizeAttachmentMeta)
              : []
          };
        });

        const { error } = await client.from("assignments").upsert(fullRows, { onConflict: "id" });
        if (error) {
          if (/column.*(recurrence|attachments)|schema cache/i.test(error.message || "")) {
            const fallback = await client.from("assignments").upsert(baseRows, { onConflict: "id" });
            if (fallback.error) return { ok: false, error: fallback.error.message };
            return { ok: true, migrationWarning: error.message };
          }
          return { ok: false, error: error.message };
        }
      }
      return { ok: true };
    } catch (err) {
      console.warn("Supabase assignments sync warning:", err);
      return { ok: false, error: err.message };
    }
  }

  async function uploadAttachmentFile(userId, scopeId, file, attachmentId) {
    const client = getClient();
    if (!client) return { ok: false, error: getUnavailableClientError() };
    const activeUserId = currentSession && currentSession.user && currentSession.user.id;
    if (!userId || !activeUserId || userId !== activeUserId) {
      return { ok: false, error: "You must be signed in to upload assignment attachments." };
    }
    const safeName = String(file.name || "file")
      .replace(/[^a-zA-Z0-9._-]/g, "_")
      .slice(-80);
    const folder = String(scopeId || "general").replace(/[^a-zA-Z0-9_-]/g, "_");
    const storagePath = userId + "/" + folder + "/" + attachmentId + "_" + safeName;

    const { error } = await client.storage.from(ATTACHMENT_BUCKET).upload(storagePath, file, {
      contentType: file.type || "application/octet-stream",
      upsert: false
    });

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true, storagePath };
  }

  async function createSignedAttachmentUrl(storagePath, expiresSeconds = 300) {
    const client = getClient();
    if (!client) return { ok: false, error: getUnavailableClientError() };
    const activeUserId = currentSession && currentSession.user && currentSession.user.id;
    if (!activeUserId) {
      return { ok: false, error: "Authentication required to access attachments." };
    }
    const path = String(storagePath || "");
    if (!path || !path.startsWith(activeUserId + "/")) {
      return { ok: false, error: "Access denied: attachment belongs to another user." };
    }
    const { data, error } = await client.storage
      .from(ATTACHMENT_BUCKET)
      .createSignedUrl(path, expiresSeconds);

    if (error || !data || !data.signedUrl) {
      return { ok: false, error: (error && error.message) || "Could not create attachment link." };
    }
    return { ok: true, signedUrl: data.signedUrl };
  }

  async function deleteAttachmentFiles(storagePaths) {
    const client = getClient();
    if (!client) return { ok: false };
    const activeUserId = currentSession && currentSession.user && currentSession.user.id;
    if (!activeUserId) return { ok: false, error: "Authentication required." };

    const ownedPaths = (Array.isArray(storagePaths) ? storagePaths : [storagePaths]).filter(
      (p) => typeof p === "string" && p.startsWith(activeUserId + "/")
    );
    if (ownedPaths.length === 0) return { ok: true };

    const { error } = await client.storage.from(ATTACHMENT_BUCKET).remove(ownedPaths);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  async function syncStudyPlans(userId, plans) {
    const client = getClient();
    if (!client || !userId) return { ok: false };
    try {
      const { data: existing } = await client
        .from("study_plans")
        .select("id")
        .eq("user_id", userId);
      const localIds = new Set(plans.map((p) => p.id));
      const toDelete = (existing || []).map((r) => r.id).filter((id) => !localIds.has(id));
      if (toDelete.length > 0) {
        await client.from("study_plans").delete().in("id", toDelete).eq("user_id", userId);
      }
      if (plans.length > 0) {
        const rows = plans.map((p) => ({
          id: p.id,
          user_id: userId,
          assignment_id: p.assignmentId || null,
          date_key: p.dateKey,
          title: p.title,
          subject: p.subject || "",
          duration_mins: p.durationMins || 30,
          completed: Boolean(p.completed),
          created_at: p.createdAt || new Date().toISOString()
        }));
        await client.from("study_plans").upsert(rows, { onConflict: "id" });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  async function syncStudySessions(userId, sessions) {
    const client = getClient();
    if (!client || !userId) {
      return isConfigured() ? { ok: false, error: getUnavailableClientError() } : { ok: true };
    }
    if (!Array.isArray(sessions) || sessions.length === 0) return { ok: true, count: 0 };
    try {
      const deduped = new Map();
      sessions.forEach((s) => {
        if (!s || !s.id) return;
        const duration = Math.max(1, Math.round(Number(s.durationMins) || 25));
        deduped.set(String(s.id), {
          id: String(s.id),
          user_id: userId,
          assignment_id: s.assignmentId || null,
          subject: String(s.subject || "General Study").trim() || "General Study",
          duration_mins: duration,
          mode: s.mode || "focus",
          completed_at: s.completedAt || new Date().toISOString()
        });
      });

      const rows = Array.from(deduped.values());
      if (rows.length === 0) return { ok: true, count: 0 };

      const { error } = await client.from("study_sessions").upsert(rows, { onConflict: "id" });
      if (error) {
        console.warn("Supabase study_sessions sync error:", error.message);
        return { ok: false, error: error.message };
      }
      return { ok: true, count: rows.length };
    } catch (err) {
      return { ok: false, error: (err && err.message) || "Network error while saving study session." };
    }
  }

  async function saveGoals(userId, goals) {
    const client = getClient();
    if (!client || !userId) return { ok: false };
    try {
      await client.from("user_goals").upsert(
        {
          user_id: userId,
          daily_target_sessions: goals.dailyTargetSessions,
          weekly_target_assignments: goals.weeklyTargetAssignments,
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id" }
      );
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  global.ScholarSupabase = {
    isConfigured,
    isSDKLoaded,
    getClient,
    getSession: () => currentSession,
    isPasswordRecovery: () => recoveryPending,
    getRedirectUrl,
    hasAuthCallbackInUrl,
    getUrlAuthInfo,
    getUrlAuthError,
    clearAuthParamsFromUrl,
    getRememberPreference,
    setRememberPreference,
    extractUserProfile,
    initAuth,
    signUp,
    resendVerificationEmail,
    signInWithPassword,
    signInWithGoogle,
    sendPasswordReset,
    updatePassword,
    signOut,
    pullWorkspace,
    upsertProfile,
    syncAssignments,
    uploadAttachmentFile,
    createSignedAttachmentUrl,
    deleteAttachmentFiles,
    syncStudyPlans,
    syncStudySessions,
    saveGoals
  };
})(window);
