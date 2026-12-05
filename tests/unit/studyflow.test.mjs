import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const ROOT = process.cwd();

function createTestEnvironment() {
  const storageMap = new Map();
  const localStorageMock = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k)
  };

  const sessionMap = new Map();
  const sessionStorageMock = {
    getItem: (k) => (sessionMap.has(k) ? sessionMap.get(k) : null),
    setItem: (k, v) => sessionMap.set(k, String(v)),
    removeItem: (k) => sessionMap.delete(k)
  };

  const sandbox = {
    window: {},
    localStorage: localStorageMock,
    sessionStorage: sessionStorageMock,
    location: { origin: "http://localhost:4173", pathname: "/" },
    document: {},
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Set,
    Map,
    Object,
    JSON,
    Promise,
    URL: { createObjectURL: () => "blob:test", revokeObjectURL: () => {} },
    Blob: function (parts) {
      this.parts = parts;
    }
  };
  sandbox.window = sandbox;

  [
    "js/supabase-config.js",
    "js/supabase-client.js",
    "js/db.js",
    "js/store.js",
    "js/intelligence.js",
    "js/files.js"
  ].forEach((rel) => {
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), sandbox, { filename: rel });
  });

  return sandbox;
}

describe("StudyFlow Phase 1 Architecture & Security Checks", () => {
  it("compiles all JS modules and service worker without syntax errors", () => {
    const scripts = [
      "js/supabase-config.js",
      "js/supabase-client.js",
      "js/db.js",
      "js/store.js",
      "js/charts.js",
      "js/notifications.js",
      "js/intelligence.js",
      "js/files.js",
      "js/productivity.js",
      "js/welcome.js",
      "js/app.js",
      "sw.js"
    ];
    for (const rel of scripts) {
      const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.doesNotThrow(() => new vm.Script(code, { filename: rel }), `Syntax error in ${rel}`);
    }
  });

  it("removes predefined subject suggestions and datalist from Add Assignment page", () => {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const appJs = fs.readFileSync(path.join(ROOT, "js/app.js"), "utf8");

    assert.equal(html.includes("subject-suggestions"), false);
    assert.equal(html.includes("data-quick-subject"), false);
    assert.equal(appJs.includes("data-quick-subject"), false);
    assert.match(html, /<input[^>]*id="assignment-subject"[^>]*required/);
  });

  it("enforces CSP and eliminates unsafe inline scripts or attachment innerHTML XSS", () => {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const filesJs = fs.readFileSync(path.join(ROOT, "js/files.js"), "utf8");
    const appJs = fs.readFileSync(path.join(ROOT, "js/app.js"), "utf8");

    assert.match(html, /http-equiv="Content-Security-Policy"/);
    assert.match(html, /https:\/\/\*\.supabase\.co/);
    assert.equal(filesJs.includes("<script>"), false);
    assert.equal(appJs.includes('info.innerHTML =\n        "<strong>" +\n        att.name'), false);
    assert.equal(appJs.includes('info.innerHTML =\n            "<strong>" +\n            att.name'), false);
  });

  it("defines all 8 color themes, custom accent controls, and complete Supabase Auth UI", () => {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const css = fs.readFileSync(path.join(ROOT, "css/styles.css"), "utf8");
    const themes = [
      "light",
      "dark",
      "midnight-purple",
      "ocean-blue",
      "emerald-green",
      "sunset-orange",
      "rose-pink",
      "lavender"
    ];

    themes.forEach((t) => {
      assert.ok(html.includes(`data-set-theme="${t}"`), `Missing theme button for ${t}`);
      if (t !== "light") {
        assert.ok(css.includes(`[data-theme="${t}"]`), `Missing CSS palette for [data-theme="${t}"]`);
      }
    });

    assert.ok(html.includes('id="accent-color-input"'));
    assert.match(html, /id="auth-oauth-wrap"[^>]*class="hidden"/);
    assert.match(html, /id="google-auth-btn"[^>]*disabled/);
    assert.ok(html.includes('id="signup-form"'));
    assert.ok(html.includes('id="forgot-password-form"'));
    assert.ok(html.includes('id="reset-password-form"'));
    assert.ok(html.includes('id="login-remember"'));
    assert.ok(html.includes('id="toggle-login-password"'));
    assert.ok(html.includes('id="toggle-signup-password"'));
    assert.ok(html.includes('id="toggle-signup-confirm"'));
    assert.ok(html.includes('id="toggle-reset-password"'));
    assert.ok(html.includes('id="toggle-reset-confirm"'));
    assert.ok(html.includes('id="profile-menu-popover"'));
  });

  it("verifies all getElementById calls match index.html IDs", () => {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    const scripts = [
      "js/supabase-config.js",
      "js/supabase-client.js",
      "js/charts.js",
      "js/notifications.js",
      "js/files.js",
      "js/productivity.js",
      "js/welcome.js",
      "js/app.js"
    ];
    for (const rel of scripts) {
      const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
      for (const m of code.matchAll(/getElementById\("([^"]+)"\)/g)) {
        const id = m[1];
        if (id !== "banner-view-urgent-btn") {
          assert.ok(htmlIds.has(id), `Missing HTML ID #${id} referenced in ${rel}`);
        }
      }
    }
  });
});

describe("StudyFlow Store, Manual Subjects, Undo/Redo, Intelligence & Auth", () => {
  it("supports manually entered subjects across CRUD, filtering, and analytics", () => {
    const env = createTestEnvironment();
    const store = env.ScholarStore;

    const customSubject = "Quantum Computing 401";
    const created = store.addAssignment({
      title: "Qubit Gate Simulation",
      subject: customSubject,
      description: "Build Hadamard and CNOT circuits",
      deadline: store.toLocalInputString(new Date(Date.now() + 86400000)),
      priority: "High",
      status: "Pending",
      subtasks: [{ text: "Write test vectors", done: false }]
    });

    assert.equal(created.subject, customSubject);
    assert.ok(store.getUniqueSubjects().includes(customSubject));

    const filtered = store.filterAndSortAssignments({ subject: customSubject });
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, created.id);

    const analytics = store.getAnalyticsData();
    assert.ok(analytics.subjectWorkload.some((s) => s.subject === customSubject && s.total === 1));
  });

  it("handles Undo and Redo across status edits and deletions", () => {
    const env = createTestEnvironment();
    const store = env.ScholarStore;

    const item = store.addAssignment({
      title: "Historiography Paper",
      subject: "Modern World History",
      description: "Primary source critique",
      deadline: store.toLocalInputString(new Date(Date.now() + 172800000)),
      priority: "Medium",
      status: "Pending"
    });

    store.updateAssignment(item.id, { status: "Completed" });
    assert.equal(store.getAssignmentById(item.id).status, "Completed");

    store.undo();
    assert.equal(store.getAssignmentById(item.id).status, "Pending");

    store.redo();
    assert.equal(store.getAssignmentById(item.id).status, "Completed");

    store.deleteAssignment(item.id);
    assert.equal(store.getAssignmentById(item.id), null);

    store.undo();
    assert.ok(store.getAssignmentById(item.id));
  });

  it("isolates per-student settings, theme + accent color, and data workspaces on profile switch", () => {
    const env = createTestEnvironment();
    const store = env.ScholarStore;

    store.saveSettings({ theme: "midnight-purple", accentColor: "#14b8a6" });
    assert.equal(store.getSettings().theme, "midnight-purple");
    assert.equal(store.getSettings().accentColor, "#14b8a6");

    store.saveProfile({ name: "Maya Patel", email: "maya@university.edu" });
    assert.equal(store.getSettings().theme, "light");
    assert.equal(store.getSettings().accentColor, "");

    store.setLoggedIn(false);
    assert.equal(store.getSession().loggedIn, false);
    store.setLoggedIn(true);
    assert.equal(store.getSession().loggedIn, true);
  });

  it("validates current Supabase config and refuses fake authentication when unconfigured", async () => {
    const env = createTestEnvironment();
    const cfg = env.STUDYFLOW_SUPABASE_CONFIG;
    const supa = env.ScholarSupabase;

    // Configured credentials currently in js/supabase-config.js must pass validation
    assert.equal(supa.isConfigured(), true);

    // Clearing credentials must refuse all auth methods without fake logins
    cfg.url = "";
    cfg.anonKey = "";
    assert.equal(supa.isConfigured(), false);
    const loginRes = await supa.signInWithPassword({ email: "a@b.edu", password: "Password123!" });
    assert.equal(loginRes.ok, false);
    assert.match(loginRes.error, /js\/supabase-config\.js/);
    const signupRes = await supa.signUp({ fullName: "Test User", email: "a@b.edu", password: "Password123!" });
    assert.equal(signupRes.ok, false);
    const googleRes = await supa.signInWithGoogle();
    assert.equal(googleRes.ok, false);
    const resetRes = await supa.sendPasswordReset("a@b.edu");
    assert.equal(resetRes.ok, false);

    // Trailing slash and sb_publishable_ key should be accepted and trimmed
    cfg.url = " https://myprojectref.supabase.co/ ";
    cfg.anonKey = " sb_publishable_abcdefghijklmnopqrstuvwxyz ";
    assert.equal(cfg.url, "https://myprojectref.supabase.co");
    assert.equal(cfg.isConfigured(), true);

    // Missing SDK should produce SDK load error instead of config-needed notice
    const missingSdkRes = await supa.signInWithPassword({ email: "a@b.edu", password: "Password123!" });
    assert.equal(missingSdkRes.ok, false);
    assert.match(missingSdkRes.error, /SDK failed to load/i);

    // Placeholder strings must remain rejected
    cfg.url = "https://YOUR_PROJECT.supabase.co";
    assert.equal(cfg.isConfigured(), false);
  });

  it("handles configured Supabase signUp, login Remember Me, Google OAuth, recovery, logout, and profile sync", async () => {
    const env = createTestEnvironment();
    env.STUDYFLOW_SUPABASE_CONFIG.url = "https://demo-project.supabase.co";
    env.STUDYFLOW_SUPABASE_CONFIG.anonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.test_anon_key";
    env.STUDYFLOW_SUPABASE_CONFIG.isConfigured = () => true;

    let capturedStorage = null;
    let authCallback = null;
    let lastOAuthCall = null;
    let lastResetEmail = null;

    const mockSession = {
      user: {
        id: "user-uuid-123",
        email: "sara.khan@university.edu",
        app_metadata: { provider: "google" },
        user_metadata: { full_name: "Sara Khan", avatar_url: "https://lh3.googleusercontent.com/a/avatar" }
      }
    };

    env.supabase = {
      createClient: (_url, _key, opts) => {
        capturedStorage = opts.auth.storage;
        return {
          auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            onAuthStateChange: (cb) => {
              authCallback = cb;
              return { data: { subscription: { unsubscribe: () => {} } } };
            },
            signUp: async ({ email }) => {
              if (email === "existing@university.edu") {
                return { data: { user: { id: "u0", identities: [] }, session: null }, error: null };
              }
              return { data: { user: { id: "u1", email, identities: [{}] }, session: null }, error: null };
            },
            signInWithPassword: async ({ email }) => {
              capturedStorage.setItem("sb-token", "tok_" + email);
              return { data: { session: mockSession, user: mockSession.user }, error: null };
            },
            signInWithOAuth: async (args) => {
              lastOAuthCall = args;
              return { data: {}, error: null };
            },
            resetPasswordForEmail: async (email) => {
              lastResetEmail = email;
              return { data: {}, error: null };
            },
            updateUser: async () => ({ data: { user: mockSession.user }, error: null }),
            signOut: async () => ({ error: null })
          },
          from: (table) => {
            const chain = {
              select: () => chain,
              eq: () => chain,
              order: () => {
                if (table === "assignments") {
                  return Promise.resolve({
                    data: [
                      {
                        id: "a-cloud-1",
                        user_id: "user-uuid-123",
                        title: "Distributed Systems Report",
                        subject: "Operating Systems",
                        description: "",
                        deadline: "2026-12-20T15:30:00.000Z",
                        priority: "High",
                        status: "Pending",
                        subtasks: [],
                        created_at: "2026-12-01T10:00:00.000Z",
                        updated_at: "2026-12-01T10:00:00.000Z"
                      }
                    ],
                    error: null
                  });
                }
                return Promise.resolve({ data: [], error: null });
              },
              maybeSingle: async () => {
                if (table === "profiles") {
                  return {
                    data: {
                      id: "user-uuid-123",
                      full_name: "Sara Khan",
                      major: "B.S. Data Science",
                      theme: "ocean-blue",
                      accent_color: "#0ea5e9",
                      avatar_url: "https://lh3.googleusercontent.com/a/avatar",
                      preferences: { inAppAlerts: true, urgent24h: true, browserNotifications: false, sidebarCollapsed: false }
                    },
                    error: null
                  };
                }
                return { data: null, error: null };
              },
              upsert: async () => ({ error: null }),
              delete: () => chain,
              in: async () => ({ error: null })
            };
            return chain;
          }
        };
      }
    };

    const supa = env.ScholarSupabase;
    assert.equal(supa.isConfigured(), true);
    await supa.initAuth(() => {});

    // Duplicate signUp prevention
    const dupRes = await supa.signUp({ fullName: "Sara", email: "existing@university.edu", password: "Password123!" });
    assert.equal(dupRes.ok, false);

    // Verification-required signUp
    const newSignup = await supa.signUp({ fullName: "Sara Khan", email: "sara.khan@university.edu", password: "Password123!" });
    assert.equal(newSignup.ok, true);
    assert.equal(newSignup.needsEmailVerification, true);

    // Login with Remember Me = false stores session in sessionStorage only
    const loginSessionOnly = await supa.signInWithPassword({ email: "sara.khan@university.edu", password: "Password123!", rememberMe: false });
    assert.equal(loginSessionOnly.ok, true);
    assert.equal(env.sessionStorage.getItem("sb-token"), "tok_sara.khan@university.edu");
    assert.equal(env.localStorage.getItem("sb-token"), null);

    // Login with Remember Me = true stores session in localStorage
    await supa.signInWithPassword({ email: "sara.khan@university.edu", password: "Password123!", rememberMe: true });
    assert.equal(env.localStorage.getItem("sb-token"), "tok_sara.khan@university.edu");

    // Google OAuth request
    const oauthRes = await supa.signInWithGoogle();
    assert.equal(oauthRes.ok, true);
    assert.equal(lastOAuthCall.provider, "google");

    // Forgot Password + PASSWORD_RECOVERY + updatePassword
    const forgotRes = await supa.sendPasswordReset("sara.khan@university.edu");
    assert.equal(forgotRes.ok, true);
    assert.equal(lastResetEmail, "sara.khan@university.edu");
    authCallback("PASSWORD_RECOVERY", mockSession);
    assert.equal(supa.isPasswordRecovery(), true);
    const updRes = await supa.updatePassword("NewStrongPass1!");
    assert.equal(updRes.ok, true);
    assert.equal(supa.isPasswordRecovery(), false);

    // Hydrate workspace from Supabase profile & assignments
    const synced = await env.ScholarStore.syncWithSupabaseUser(mockSession.user);
    assert.equal(synced.ok, true);
    assert.equal(env.ScholarStore.getProfile().major, "B.S. Data Science");
    assert.equal(env.ScholarStore.getSettings().theme, "ocean-blue");
    const pulledAssignment = env.ScholarStore.getAssignmentById("a-cloud-1");
    assert.ok(pulledAssignment);
    assert.match(pulledAssignment.deadline, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);

    // Logout clears active Supabase session
    await supa.signOut();
    assert.equal(supa.getSession(), null);
  });

  it("computes deterministic urgency scores and validates file uploads", () => {
    const env = createTestEnvironment();
    const intel = env.ScholarIntelligence;
    const files = env.ScholarFiles;

    const queue = intel.getRecommendedQueue();
    assert.ok(queue.length > 0 && queue[0].score > 0 && queue[0].reasons.length > 0);

    assert.equal(files.validateFile({ name: "notes.pdf", size: 1024 * 100 }).ok, true);
    assert.equal(files.validateFile({ name: "script.exe", size: 1024 }).ok, false);
  });
});
