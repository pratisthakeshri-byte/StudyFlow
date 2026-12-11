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
    URLSearchParams,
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

  it("uses Live Server http://127.0.0.1:5500/index.html redirect, handles expired OTPs, and resends verification emails", async () => {
    const env = createTestEnvironment();
    env.location = {
      protocol: "http:",
      hostname: "localhost",
      port: "5500",
      origin: "http://localhost:5500",
      pathname: "/",
      search: "?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
      hash: ""
    };

    const supa = env.ScholarSupabase;
    assert.equal(supa.getRedirectUrl(), "http://127.0.0.1:5500/index.html");
    const urlInfo = supa.getUrlAuthInfo();
    assert.equal(urlInfo.isExpired, true);
    assert.equal(urlInfo.errorCode, "otp_expired");
    assert.match(urlInfo.errorDescription, /expired/i);

    let lastResend = null;
    let lastSignupOpts = null;
    env.supabase = {
      createClient: () => ({
        auth: {
          signUp: async ({ options }) => {
            lastSignupOpts = options;
            return { data: { user: { id: "u99", identities: [{}] }, session: null }, error: null };
          },
          resend: async (payload) => {
            lastResend = payload;
            return { error: null };
          }
        }
      })
    };

    const sRes = await supa.signUp({ fullName: "Ada Lovelace", email: "ada@university.edu", password: "Password123!" });
    assert.equal(sRes.ok, true);
    assert.equal(lastSignupOpts.emailRedirectTo, "http://127.0.0.1:5500/index.html");

    const rRes = await supa.resendVerificationEmail("ada@university.edu");
    assert.equal(rRes.ok, true);
    assert.equal(lastResend.type, "signup");
    assert.equal(lastResend.email, "ada@university.edu");
    assert.equal(lastResend.options.emailRedirectTo, "http://127.0.0.1:5500/index.html");
  });

  it("updates dashboard greeting dynamically across all four local-time hour ranges", () => {
    const env = createTestEnvironment();
    env.document = {
      addEventListener: () => {}
    };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "js/app.js"), "utf8"), env, {
      filename: "js/app.js"
    });

    const getGreeting = env.ScholarApp.getGreetingPrefix;
    const cases = [
      [0, "Good night 🌙"],
      [4, "Good night 🌙"],
      [5, "Good morning ☀️"],
      [11, "Good morning ☀️"],
      [12, "Good afternoon 🌤️"],
      [16, "Good afternoon 🌤️"],
      [17, "Good evening 🌆"],
      [23, "Good evening 🌆"]
    ];

    cases.forEach(([hour, expected]) => {
      assert.equal(getGreeting(hour), expected, `Hour ${hour} should yield "${expected}"`);
    });

    // Verify default call uses live device local Date.prototype.getHours()
    const realHour = new Date().getHours();
    const expectedLive = cases.find(([h]) => h === realHour)
      ? getGreeting(realHour)
      : realHour >= 5 && realHour < 12
        ? "Good morning ☀️"
        : realHour >= 12 && realHour < 17
          ? "Good afternoon 🌤️"
          : realHour >= 17
            ? "Good evening 🌆"
            : "Good night 🌙";
    assert.equal(getGreeting(), expectedLive);
  });

  it("renders welcome screen without Skip Intro button and transitions cleanly on Get Started", () => {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const css = fs.readFileSync(path.join(ROOT, "css/styles.css"), "utf8");
    const welcomeJs = fs.readFileSync(path.join(ROOT, "js/welcome.js"), "utf8");

    assert.equal(html.includes("wi-skip-btn"), false);
    assert.equal(html.includes("Skip Intro"), false);
    assert.equal(welcomeJs.includes("wi-skip-btn"), false);
    assert.equal(css.includes(".wi-skip-btn"), false);
    assert.ok(html.includes('id="wi-get-started-btn"'));

    const env = createTestEnvironment();
    const makeClassList = (initial = []) => {
      const set = new Set(initial);
      return {
        add: (...cls) => cls.forEach((c) => set.add(c)),
        remove: (...cls) => cls.forEach((c) => set.delete(c)),
        contains: (c) => set.has(c)
      };
    };

    const getStartedListeners = [];
    const elements = {
      "welcome-intro": {
        classList: makeClassList(["welcome-intro"]),
        attributes: {},
        setAttribute(k, v) {
          this.attributes[k] = String(v);
        },
        querySelectorAll: () => []
      },
      "wi-get-started-btn": {
        addEventListener: (ev, fn) => {
          if (ev === "click") getStartedListeners.push(fn);
        }
      },
      "app-shell": {
        classList: makeClassList(["app-shell", "app-shell-preenter", "hidden"])
      },
      "auth-screen": {
        classList: makeClassList(["auth-screen"])
      }
    };

    let timeoutCb = null;
    env.setTimeout = (fn) => {
      timeoutCb = fn;
      return 1;
    };
    env.document = {
      body: { classList: makeClassList() },
      getElementById: (id) => elements[id] || null,
      addEventListener: () => {}
    };
    env.matchMedia = () => ({ matches: false });

    vm.runInNewContext(welcomeJs, env, { filename: "js/welcome.js" });
    env.ScholarWelcome.init();

    assert.equal(env.ScholarWelcome.isOpen(), true);
    assert.ok(elements["welcome-intro"].classList.contains("is-entering"));
    assert.equal(getStartedListeners.length, 1);

    // Click Get Started -> animates out and transitions cleanly to login/signup screen
    getStartedListeners[0]();
    assert.equal(env.ScholarWelcome.isOpen(), false);
    assert.ok(elements["welcome-intro"].classList.contains("is-exiting"));
    assert.ok(elements["auth-screen"].classList.contains("app-shell-enter"));
    assert.equal(typeof timeoutCb, "function");
    timeoutCb();
    assert.ok(elements["welcome-intro"].classList.contains("hidden"));
    assert.equal(elements["welcome-intro"].attributes["aria-hidden"], "true");
  });
});

describe("StudyFlow Pomodoro Focus Timer & Session History", () => {
  function setupPomodoroEnv(sharedDb, activeUser) {
    const env = createTestEnvironment();
    const elementsMap = new Map();
    const getOrCreateEl = (id) => {
      if (!elementsMap.has(id)) {
        const classes = new Set();
        const el = {
          id,
          value: "",
          textContent: "",
          _innerHTML: "",
          className: "",
          style: {},
          dataset: {},
          children: [],
          attributes: {},
          classList: {
            add: (...c) => c.forEach((x) => classes.add(x)),
            remove: (...c) => c.forEach((x) => classes.delete(x)),
            toggle: (c, force) => {
              if (force === undefined) {
                classes.has(c) ? classes.delete(c) : classes.add(c);
              } else if (force) {
                classes.add(c);
              } else {
                classes.delete(c);
              }
            },
            contains: (c) => classes.has(c)
          },
          _listeners: {},
          appendChild: function (child) {
            this.children.push(child);
            return child;
          },
          addEventListener: function (ev, fn) {
            this._listeners[ev] = this._listeners[ev] || [];
            this._listeners[ev].push(fn);
          }
        };
        Object.defineProperty(el, "innerHTML", {
          get: () => el._innerHTML,
          set: (val) => {
            el._innerHTML = String(val);
            el.children = [];
          }
        });
        elementsMap.set(id, el);
      }
      return elementsMap.get(id);
    };

    const mockDoc = {
      activeElement: null,
      getElementById: (id) => getOrCreateEl(id),
      querySelectorAll: () => [],
      createElement: (tag) => {
        const classes = new Set();
        return {
          tagName: tag.toUpperCase(),
          className: "",
          textContent: "",
          innerHTML: "",
          value: "",
          style: {},
          children: [],
          classList: {
            add: (...c) => c.forEach((x) => classes.add(x)),
            remove: (...c) => c.forEach((x) => classes.delete(x)),
            contains: (c) => classes.has(c)
          },
          appendChild: function (child) {
            this.children.push(child);
            return child;
          }
        };
      }
    };

    const toasts = [];
    let refreshCount = 0;
    env.document = mockDoc;
    env.setInterval = () => 101;
    env.clearInterval = () => {};
    env.AudioContext = undefined;
    env.webkitAudioContext = undefined;
    env.ScholarApp = {
      showToast: (msg, type) => toasts.push({ msg, type }),
      refreshAll: () => {
        refreshCount += 1;
      }
    };

    const fakeClient = {
      auth: {
        getSession: async () => ({
          data: { session: activeUser ? { user: activeUser } : null },
          error: null
        }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } })
      },
      from(table) {
        const filters = [];
        let isMaybeSingle = false;
        const api = {
          select: () => api,
          eq: (col, val) => {
            filters.push((row) => row[col] === val);
            return api;
          },
          in: (col, vals) => {
            const set = new Set(vals);
            filters.push((row) => set.has(row[col]));
            return api;
          },
          order: (col, opts = {}) => {
            filters._order = { col, ascending: opts.ascending !== false };
            return api;
          },
          maybeSingle: () => {
            isMaybeSingle = true;
            return api;
          },
          then: (resolve, reject) => {
            Promise.resolve().then(() => {
              let rows = (sharedDb[table] || []).slice();
              rows = rows.filter((r) => filters.every((fn) => fn(r)));
              if (filters._order) {
                const { col, ascending } = filters._order;
                rows.sort((a, b) => {
                  const av = String(a[col] || "");
                  const bv = String(b[col] || "");
                  return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
                });
              }
              resolve({ data: isMaybeSingle ? rows[0] || null : rows, error: null });
            }).catch(reject);
          },
          upsert: async (rows) => {
            if (table === "study_sessions" && sharedDb._failSessionUpsert) {
              return { error: { message: sharedDb._failSessionUpsert } };
            }
            const list = Array.isArray(rows) ? rows : [rows];
            sharedDb[table] = sharedDb[table] || [];
            list.forEach((row) => {
              const key = table === "user_goals" ? "user_id" : "id";
              const idx = sharedDb[table].findIndex((r) => r[key] === row[key]);
              if (idx >= 0) sharedDb[table][idx] = { ...sharedDb[table][idx], ...row };
              else sharedDb[table].push({ ...row });
            });
            return { data: list, error: null };
          },
          delete: () => ({
            in: () => ({ eq: async () => ({ error: null }) })
          })
        };
        return api;
      }
    };

    env.supabase = { createClient: () => fakeClient };
    const prodJs = fs.readFileSync(path.join(ROOT, "js/productivity.js"), "utf8");
    vm.runInNewContext(prodJs, env, { filename: "js/productivity.js" });

    return { env, elementsMap, toasts, getRefreshCount: () => refreshCount };
  }

  it("blocks incomplete/cancelled sessions, records completed session once to Supabase, preserves across refresh, isolates users, and handles DB errors", async () => {
    const sharedDb = {
      profiles: [{ id: "user-pomo-1", full_name: "Student One", email: "one@college.edu" }],
      assignments: [],
      study_plans: [],
      study_sessions: [],
      user_goals: [],
      _failSessionUpsert: null
    };

    const user1 = { id: "user-pomo-1", email: "one@college.edu", user_metadata: { full_name: "Student One" } };
    const ctx1 = setupPomodoroEnv(sharedDb, user1);
    const { env } = ctx1;

    await env.ScholarSupabase.initAuth();
    await env.ScholarStore.syncWithSupabaseUser(user1);
    env.ScholarProductivity.bindEvents();

    // 1. Incomplete attempt before starting should NOT record
    const beforeStart = await env.ScholarProductivity.completeCurrentSession(true);
    assert.equal(beforeStart.ok, false);
    assert.equal(beforeStart.incomplete, true);
    assert.equal(sharedDb.study_sessions.length, 0);

    // 2. Cancelled session via resetTimer or setTimerMode should NOT record
    env.ScholarProductivity.startOrPauseTimer();
    env.ScholarProductivity.resetTimer();
    const afterReset = await env.ScholarProductivity.completeCurrentSession(true);
    assert.equal(afterReset.ok, false);
    assert.equal(sharedDb.study_sessions.length, 0);

    env.ScholarProductivity.startOrPauseTimer();
    env.ScholarProductivity.setTimerMode("short");
    assert.equal(env.ScholarStore.getFocusSessions().length, 0);
    assert.equal(sharedDb.study_sessions.length, 0);

    // Switch back to focus, start timer, and verify <60s manual completion is blocked
    env.ScholarProductivity.setTimerMode("focus");
    env.ScholarProductivity.startOrPauseTimer();
    const tooShort = await env.ScholarProductivity.completeCurrentSession(true);
    assert.equal(tooShort.ok, false);
    assert.equal(tooShort.incomplete, true);
    assert.equal(sharedDb.study_sessions.length, 0);

    // 3. Natural completion logs exactly 1 record with authenticated user_id, subject, duration, timestamp
    env.ScholarStore.addAssignment({
      title: "Linear Algebra Problem Set",
      subject: "MATH201",
      description: "Eigenvalues",
      deadline: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
      priority: "High",
      status: "In Progress"
    });
    const assignmentId = env.ScholarStore.getAssignments()[0].id;
    const selectEl = ctx1.elementsMap.get("pomodoro-assignment-select");
    env.ScholarProductivity.renderProductivitySection();
    selectEl.value = assignmentId;
    (selectEl._listeners.change || []).forEach((fn) => fn({ target: selectEl }));

    const firstDone = await env.ScholarProductivity.completeCurrentSession(false);
    assert.equal(firstDone.ok, true);
    assert.equal(firstDone.syncRes.ok, true);
    assert.equal(sharedDb.study_sessions.length, 1);

    const savedRow = sharedDb.study_sessions[0];
    assert.equal(savedRow.user_id, "user-pomo-1");
    assert.equal(savedRow.subject, "MATH201");
    assert.equal(savedRow.duration_mins, 25);
    assert.equal(savedRow.mode, "focus");
    assert.ok(savedRow.completed_at);

    // 4. Duplicate guard: second completion trigger & direct duplicate recordFocusSession leave count at 1
    const duplicateTrigger = await env.ScholarProductivity.completeCurrentSession(false);
    assert.equal(duplicateTrigger.ok, false);
    const duplicateRecord = env.ScholarStore.recordFocusSession({
      id: savedRow.id,
      subject: savedRow.subject,
      durationMins: 25,
      mode: "focus"
    });
    assert.equal(duplicateRecord.duplicate, true);
    assert.equal(sharedDb.study_sessions.length, 1);

    // Productivity stats & analytics reflect the real completed session
    const stats = env.ScholarStore.getProductivityStats();
    assert.equal(stats.totalSessions, 1);
    assert.equal(stats.totalFocusMinutes, 25);
    const analytics = env.ScholarStore.getAnalyticsData();
    assert.equal(analytics.focusStats.totalSessions, 1);
    assert.equal(
      analytics.weeklyProductivity.reduce((sum, d) => sum + d.focusMinutes, 0),
      25
    );
    assert.equal(ctx1.elementsMap.get("focus-session-count-badge").textContent, "1");
    assert.equal(ctx1.elementsMap.get("focus-session-log").children.length, 1);

    // 5. Simulate page refresh: fresh environment pulls from Supabase study_sessions cleanly
    const ctxRefresh = setupPomodoroEnv(sharedDb, user1);
    await ctxRefresh.env.ScholarSupabase.initAuth();
    await ctxRefresh.env.ScholarStore.syncWithSupabaseUser(user1);
    ctxRefresh.env.ScholarProductivity.renderProductivitySection();

    const restored = ctxRefresh.env.ScholarStore.getFocusSessions();
    assert.equal(restored.length, 1);
    assert.equal(restored[0].id, savedRow.id);
    assert.equal(restored[0].subject, "MATH201");
    assert.equal(restored[0].durationMins, 25);
    assert.equal(ctxRefresh.elementsMap.get("focus-session-log").children.length, 1);

    // 6. User isolation: User 2 sees 0 sessions from User 1
    const user2 = { id: "user-pomo-2", email: "two@college.edu", user_metadata: { full_name: "Student Two" } };
    sharedDb.profiles.push({ id: "user-pomo-2", full_name: "Student Two", email: "two@college.edu" });
    const ctx2 = setupPomodoroEnv(sharedDb, user2);
    await ctx2.env.ScholarSupabase.initAuth();
    await ctx2.env.ScholarStore.syncWithSupabaseUser(user2);
    assert.equal(ctx2.env.ScholarStore.getFocusSessions().length, 0);

    // 7. Database/network failure handling & retry recovery
    sharedDb._failSessionUpsert = "RLS permission denied or offline";
    ctxRefresh.env.ScholarProductivity.startOrPauseTimer();
    const failedSync = await ctxRefresh.env.ScholarProductivity.completeCurrentSession(false);
    assert.equal(failedSync.ok, true);
    assert.equal(failedSync.syncRes.ok, false);
    assert.match(ctxRefresh.elementsMap.get("focus-session-status").textContent, /RLS permission denied or offline/);
    assert.equal(
      ctxRefresh.env.ScholarStore.getFocusSessions().some((s) => s.syncPending === true),
      true
    );

    // Retry once DB recovers
    sharedDb._failSessionUpsert = null;
    const retried = await ctxRefresh.env.ScholarStore.retryFocusSessionSync();
    assert.equal(retried.ok, true);
    assert.equal(sharedDb.study_sessions.length, 2);
    assert.equal(
      ctxRefresh.env.ScholarStore.getFocusSessions().every((s) => !s.syncPending),
      true
    );
  });
});

describe("StudyFlow Dashboard Header", () => {
  it("removes Quick Add button from header while preserving Dark Mode, Add Assignment buttons, and responsive alignment", () => {
    const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
    const appJs = fs.readFileSync(path.join(ROOT, "js/app.js"), "utf8");
    const css = fs.readFileSync(path.join(ROOT, "css/styles.css"), "utf8");

    // 1. Header Quick Add button and listener completely removed
    assert.equal(html.includes('id="quick-add-btn"'), false);
    assert.equal(appJs.includes("quick-add-btn"), false);
    assert.equal(css.includes("#quick-add-btn"), false);

    // 2. Remaining topbar header controls stay present
    assert.ok(html.includes('id="undo-btn"'));
    assert.ok(html.includes('id="redo-btn"'));
    assert.ok(html.includes('id="theme-toggle-btn"'));
    assert.ok(html.includes('id="notification-bell-btn"'));
    assert.ok(html.includes('id="topbar-avatar-btn"'));

    // 3. Main Add Assignment buttons remain intact
    assert.ok(html.includes('data-page="add-assignment"'));
    assert.ok(html.includes('id="dash-add-btn"'));
    assert.ok(html.includes('id="assignments-add-new-btn"'));
    assert.ok(html.includes('id="assignment-form"'));

    // 4. Desktop & mobile header alignment rules stay properly configured
    assert.match(css, /\.topbar\s*\{[\s\S]*display:\s*flex;[\s\S]*align-items:\s*center;[\s\S]*justify-content:\s*space-between;/);
    assert.match(css, /\.topbar-actions\s*\{[\s\S]*flex-shrink:\s*0;/);
    assert.match(css, /\.topbar-left\s*\{[\s\S]*min-width:\s*0;/);
  });
});


