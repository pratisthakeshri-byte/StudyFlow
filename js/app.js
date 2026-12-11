/* ==========================================================================
   StudyFlow App Controller — History Routing, Undo/Redo, Intelligence, Planner & Files
   ========================================================================== */

(function (global) {
  "use strict";

  const PAGE_META = {
    dashboard: {
      title: "Dashboard",
      subtitle: "Your academic overview at a glance"
    },
    assignments: {
      title: "My Assignments",
      subtitle: "Search, filter, update, and organize all coursework"
    },
    "add-assignment": {
      title: "Add Assignment",
      subtitle: "Create or update an assignment with deadline tracking"
    },
    calendar: {
      title: "Calendar & Deadlines",
      subtitle: "Visualize due dates and spot upcoming or overdue work"
    },
    planner: {
      title: "Study & Focus Hub",
      subtitle: "Plan daily study blocks, run Pomodoro timers, and track streaks"
    },
    analytics: {
      title: "Analytics",
      subtitle: "Measure completion progress, weekly velocity, and course workload"
    },
    settings: {
      title: "Settings & Profile",
      subtitle: "Manage student profile, theme, exports, and backup preferences"
    }
  };

  const state = {
    currentPage: "dashboard",
    editingAssignmentId: null,
    assignmentsLayout: "cards",
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),
    selectedDateKey: formatDateKey(new Date()),
    plannerScope: "daily",
    plannerDateKey: formatDateKey(new Date()),
    confirmCallback: null,
    detailAssignmentId: null,
    formSubtasks: [],
    formAttachments: [],
    formDirty: false,
    editingPlanId: null
  };

  let supaBootCompleted = false;

  function formatDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function parseDateKey(dateKey) {
    const [y, m, d] = dateKey.split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function formatReadableDateTime(dateStr) {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return "Invalid date";
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  }

  function getGreetingPrefix(hourOverride) {
    const hour = typeof hourOverride === "number" ? hourOverride : new Date().getHours();
    if (hour >= 5 && hour < 12) return "Good morning ☀️";
    if (hour >= 12 && hour < 17) return "Good afternoon 🌤️";
    if (hour >= 17 && hour <= 23) return "Good evening 🌆";
    return "Good night 🌙";
  }

  function getInitials(name) {
    const parts = (name || "ST").trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function showToast(message, type = "success") {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = "toast toast-" + type;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  /* --------------------------------------------------------------------------
     Undo / Redo UI & Execution
     -------------------------------------------------------------------------- */
  function syncUndoRedoUI() {
    const info = global.ScholarStore.getHistoryInfo();
    const undoBtn = document.getElementById("undo-btn");
    const redoBtn = document.getElementById("redo-btn");

    if (undoBtn) {
      undoBtn.disabled = !info.canUndo;
      undoBtn.title = info.canUndo
        ? "Undo: " + info.undoLabel + " (Ctrl+Z / Cmd+Z)"
        : "Nothing to undo";
    }
    if (redoBtn) {
      redoBtn.disabled = !info.canRedo;
      redoBtn.title = info.canRedo
        ? "Redo: " + info.redoLabel + " (Ctrl+Y / Cmd+Shift+Z)"
        : "Nothing to redo";
    }
  }

  function performUndo() {
    const res = global.ScholarStore.undo();
    if (!res) return;
    showToast(res.message);
    refreshAll();
    if (state.detailAssignmentId) {
      if (global.ScholarStore.getAssignmentById(state.detailAssignmentId)) {
        openDetailModal(state.detailAssignmentId);
      } else {
        closeDetailModal();
      }
    }
  }

  function performRedo() {
    const res = global.ScholarStore.redo();
    if (!res) return;
    showToast(res.message);
    refreshAll();
    if (state.detailAssignmentId) {
      if (global.ScholarStore.getAssignmentById(state.detailAssignmentId)) {
        openDetailModal(state.detailAssignmentId);
      } else {
        closeDetailModal();
      }
    }
  }

  /* --------------------------------------------------------------------------
     Browser History API (Back / Forward) & Filter State Snapshots
     -------------------------------------------------------------------------- */
  function readCurrentFilters() {
    return {
      search: document.getElementById("search-assignments")?.value || "",
      subject: document.getElementById("filter-subject")?.value || "all",
      priority: document.getElementById("filter-priority")?.value || "all",
      status: document.getElementById("filter-status")?.value || "all",
      sort: document.getElementById("sort-assignments")?.value || "deadline-asc",
      layout: state.assignmentsLayout
    };
  }

  function applyFiltersFromState(filters) {
    if (!filters) return;
    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.value = val;
    };
    setVal("search-assignments", filters.search || "");
    setVal("global-search-input", filters.search || "");
    setVal("filter-subject", filters.subject || "all");
    setVal("filter-priority", filters.priority || "all");
    setVal("filter-status", filters.status || "all");
    setVal("sort-assignments", filters.sort || "deadline-asc");
    if (filters.layout === "table" || filters.layout === "cards") {
      state.assignmentsLayout = filters.layout;
      document.querySelectorAll("[data-layout-mode]").forEach((b) => {
        b.classList.toggle("active", b.dataset.layoutMode === filters.layout);
      });
    }
  }

  function buildHistorySnapshot(page, extra = {}) {
    return {
      page,
      filters: extra.filters || readCurrentFilters(),
      editingAssignmentId:
        extra.assignmentId !== undefined ? extra.assignmentId : state.editingAssignmentId,
      presetDateKey: extra.presetDateKey || null,
      calendarYear:
        typeof extra.calendarYear === "number" ? extra.calendarYear : state.calendarYear,
      calendarMonth:
        typeof extra.calendarMonth === "number" ? extra.calendarMonth : state.calendarMonth,
      selectedDateKey: extra.selectedDateKey || state.selectedDateKey
    };
  }

  function replaceCurrentHistoryState() {
    if (!global.history || !global.history.replaceState) return;
    const snap = buildHistorySnapshot(state.currentPage);
    try {
      global.history.replaceState(snap, "", "#" + state.currentPage);
    } catch {
      // Ignore restricted history environments
    }
  }

  function isSameRoute(a, b) {
    if (!a || !b) return false;
    return (
      a.page === b.page &&
      (a.editingAssignmentId || null) === (b.editingAssignmentId || null) &&
      (a.presetDateKey || null) === (b.presetDateKey || null)
    );
  }

  /* --------------------------------------------------------------------------
     Theme Studio (8 Themes + Custom Accent), Sidebar Collapse & Profile Sync
     -------------------------------------------------------------------------- */
  const THEMES_META = {
    light: { label: "Light", darkLike: false, themeColor: "#635bff" },
    dark: { label: "Dark", darkLike: true, themeColor: "#0e101d" },
    "midnight-purple": { label: "Midnight Purple", darkLike: true, themeColor: "#8b5cf6" },
    "ocean-blue": { label: "Ocean Blue", darkLike: false, themeColor: "#0284c7" },
    "emerald-green": { label: "Emerald Green", darkLike: false, themeColor: "#059669" },
    "sunset-orange": { label: "Sunset Orange", darkLike: false, themeColor: "#ea580c" },
    "rose-pink": { label: "Rose Pink", darkLike: false, themeColor: "#e11d48" },
    lavender: { label: "Lavender", darkLike: false, themeColor: "#7c3aed" }
  };

  function adjustHexBrightness(hex, amount) {
    const clean = String(hex || "").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return hex;
    const clamp = (n) => Math.max(0, Math.min(255, n));
    const r = clamp(parseInt(clean.slice(0, 2), 16) + amount);
    const g = clamp(parseInt(clean.slice(2, 4), 16) + amount);
    const b = clamp(parseInt(clean.slice(4, 6), 16) + amount);
    return (
      "#" +
      [r, g, b]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("")
    );
  }

  function hexToRgbaStr(hex, alpha) {
    const clean = String(hex || "").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "rgba(99, 91, 255, " + alpha + ")";
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
  }

  function syncThemeControls(activeTheme, customAccent) {
    const theme = THEMES_META[activeTheme] ? activeTheme : "light";
    const meta = THEMES_META[theme];

    const sun = document.getElementById("theme-icon-sun");
    const moon = document.getElementById("theme-icon-moon");
    if (sun && moon) {
      sun.classList.toggle("hidden", !meta.darkLike);
      moon.classList.toggle("hidden", meta.darkLike);
    }

    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      const isMatch = btn.dataset.setTheme === theme;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-checked", String(isMatch));
    });

    const badge = document.getElementById("menu-active-theme-badge");
    if (badge) badge.textContent = meta.label;

    const accentInput = document.getElementById("accent-color-input");
    const accentHexEl = document.getElementById("accent-color-hex");
    const computedPrimary =
      (global.getComputedStyle(document.documentElement).getPropertyValue("--primary") || "").trim() ||
      meta.themeColor;
    if (accentInput && /^#[0-9a-fA-F]{6}$/.test(customAccent || computedPrimary)) {
      accentInput.value = (customAccent || computedPrimary).toLowerCase();
    }
    if (accentHexEl) {
      accentHexEl.textContent = customAccent ? customAccent.toUpperCase() : "Default";
    }
  }

  function applyTheme(theme, accentColor) {
    const next = THEMES_META[theme] ? theme : "light";
    const meta = THEMES_META[next];
    const storedAccent = global.ScholarStore.getSettings().accentColor || "";
    const resolvedAccent = accentColor !== undefined ? accentColor : storedAccent;
    const validAccent = /^#[0-9a-fA-F]{6}$/.test(resolvedAccent || "") ? resolvedAccent : "";

    document.documentElement.setAttribute("data-theme", next);
    const rootStyle = document.documentElement.style;
    if (validAccent) {
      rootStyle.setProperty("--primary", validAccent);
      rootStyle.setProperty("--primary-hover", adjustHexBrightness(validAccent, meta.darkLike ? 14 : -18));
      rootStyle.setProperty("--primary-soft", hexToRgbaStr(validAccent, meta.darkLike ? 0.24 : 0.12));
    } else {
      rootStyle.removeProperty("--primary");
      rootStyle.removeProperty("--primary-hover");
      rootStyle.removeProperty("--primary-soft");
    }

    const themeMetaEl = document.querySelector('meta[name="theme-color"]');
    if (themeMetaEl) themeMetaEl.setAttribute("content", validAccent || meta.themeColor);

    global.ScholarStore.saveSettings({ theme: next, accentColor: validAccent });
    syncThemeControls(next, validAccent);
    global.ScholarCharts.renderAllVisibleCharts();
  }

  function applySidebarCollapsed(collapsed) {
    const shell = document.getElementById("app-shell");
    const btn = document.getElementById("sidebar-collapse-btn");
    if (shell) shell.classList.toggle("sidebar-collapsed", Boolean(collapsed));
    if (btn) {
      btn.setAttribute("aria-label", collapsed ? "Expand sidebar" : "Collapse sidebar");
      btn.setAttribute("title", collapsed ? "Expand sidebar" : "Collapse sidebar");
    }
    global.ScholarStore.saveSettings({ sidebarCollapsed: Boolean(collapsed) });
  }

  function applyAvatarVisual(imgId, initialsId, avatarUrl, initials) {
    const imgEl = document.getElementById(imgId);
    const initEl = document.getElementById(initialsId);
    if (initEl) initEl.textContent = initials;
    if (!imgEl) return;

    const safeUrl =
      typeof avatarUrl === "string" && /^https:\/\/|^data:image\//i.test(avatarUrl)
        ? avatarUrl
        : "";

    if (safeUrl) {
      imgEl.onload = () => {
        imgEl.classList.remove("hidden");
        initEl?.classList.add("hidden");
      };
      imgEl.onerror = () => {
        imgEl.classList.add("hidden");
        initEl?.classList.remove("hidden");
      };
      imgEl.src = safeUrl;
    } else {
      imgEl.removeAttribute("src");
      imgEl.classList.add("hidden");
      initEl?.classList.remove("hidden");
    }
  }

  function syncProfileUI() {
    const profile = global.ScholarStore.getProfile();
    const firstName = (profile.name || "Student").trim().split(/\s+/)[0] || "Student";
    const initials = getInitials(profile.name);
    const greeting = getGreetingPrefix() + ", " + firstName + "!";
    const formattedToday = new Date().toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });

    document.getElementById("sidebar-user-name").textContent = profile.name;
    document.getElementById("sidebar-user-email").textContent = profile.email;
    const menuName = document.getElementById("menu-user-name");
    const menuEmail = document.getElementById("menu-user-email");
    if (menuName) menuName.textContent = profile.name;
    if (menuEmail) menuEmail.textContent = profile.email;

    applyAvatarVisual("sidebar-avatar-img", "sidebar-avatar-initials", profile.avatarUrl, initials);
    applyAvatarVisual("topbar-avatar-img", "topbar-avatar-initials", profile.avatarUrl, initials);
    applyAvatarVisual("menu-avatar-img", "menu-avatar-initials", profile.avatarUrl, initials);

    const welcomeHeading = document.getElementById("dashboard-welcome-heading");
    if (welcomeHeading) welcomeHeading.textContent = greeting;

    const todayEl = document.getElementById("dashboard-today-date");
    if (todayEl) todayEl.textContent = formattedToday;

    if (state.currentPage === "dashboard") {
      document.getElementById("page-title").textContent = greeting;
      document.getElementById("page-subtitle").textContent = formattedToday;
    }
  }

  function syncSidebarStats() {
    const stats = global.ScholarStore.getStats();
    document.getElementById("nav-badge-assignments").textContent = String(stats.activeNonCompleted);
    document.getElementById("sidebar-completion-pct").textContent = stats.completionPct + "%";
    document.getElementById("sidebar-completion-bar").style.width = stats.completionPct + "%";
    document.getElementById("sidebar-completion-text").textContent =
      stats.completed + " of " + stats.total + " completed";
  }

  /* --------------------------------------------------------------------------
     Badge Builders
     -------------------------------------------------------------------------- */
  function createStatusBadge(assignment) {
    const store = global.ScholarStore;
    const overdue = store.isOverdue(assignment);
    const due24 = store.isDueWithin24Hours(assignment);

    const span = document.createElement("span");
    if (overdue) {
      span.className = "badge badge-overdue";
      span.textContent = "Overdue";
    } else if (assignment.status === "Completed") {
      span.className = "badge badge-completed";
      span.textContent = "Completed";
    } else if (due24) {
      span.className = "badge badge-soon";
      span.textContent = assignment.status + " • Due Soon";
    } else if (assignment.status === "In Progress") {
      span.className = "badge badge-progress";
      span.textContent = "In Progress";
    } else {
      span.className = "badge badge-pending";
      span.textContent = "Pending";
    }
    return span;
  }

  function createPriorityBadge(priority) {
    const span = document.createElement("span");
    const cls =
      priority === "High"
        ? "badge-high"
        : priority === "Low"
        ? "badge-low"
        : "badge-medium";
    span.className = "badge " + cls;
    span.textContent = priority + " Priority";
    return span;
  }

  /* --------------------------------------------------------------------------
     Navigation, Mobile Drawer & History Sync
     -------------------------------------------------------------------------- */
  function closeMobileSidebar() {
    document.getElementById("sidebar")?.classList.remove("open");
    document.getElementById("sidebar-backdrop")?.classList.remove("open");
  }

  function openMobileSidebar() {
    document.getElementById("sidebar")?.classList.add("open");
    document.getElementById("sidebar-backdrop")?.classList.add("open");
  }

  function performNavigation(page, options = {}) {
    if (!PAGE_META[page]) page = "dashboard";

    // Preserve current route's filter/calendar state before pushing a new history entry
    if (!options.fromPopstate && !options.skipHistory) {
      replaceCurrentHistoryState();
    }

    state.currentPage = page;

    if (typeof options.calendarYear === "number") state.calendarYear = options.calendarYear;
    if (typeof options.calendarMonth === "number") state.calendarMonth = options.calendarMonth;
    if (options.selectedDateKey) state.selectedDateKey = options.selectedDateKey;

    document.querySelectorAll(".nav-item[data-page], .bottom-nav-item[data-page]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.page === page);
    });

    document.querySelectorAll(".view").forEach((view) => {
      view.classList.toggle("active", view.id === "view-" + page);
    });

    if (page === "assignments") {
      if (options.filters) {
        applyFiltersFromState(options.filters);
      } else if (options.statusFilter) {
        const statusSel = document.getElementById("filter-status");
        if (statusSel) statusSel.value = options.statusFilter;
      }
    }

    if (page === "add-assignment" && !options.keepForm) {
      prepareAssignmentForm(options.assignmentId || null, options.presetDateKey || null);
    } else if (page !== "add-assignment") {
      state.editingAssignmentId = null;
      state.formDirty = false;
    }

    const meta = PAGE_META[page];
    const pageTitleEl = document.getElementById("page-title");
    const pageSubtitleEl = document.getElementById("page-subtitle");

    if (page === "add-assignment" && state.editingAssignmentId) {
      pageTitleEl.textContent = "Edit Assignment";
      pageSubtitleEl.textContent = "Update assignment details, status, or deadline";
    } else if (page !== "dashboard") {
      pageTitleEl.textContent = meta.title;
      pageSubtitleEl.textContent = meta.subtitle;
    }

    if (!options.fromPopstate && !options.skipHistory && global.history && global.history.pushState) {
      const nextSnap = buildHistorySnapshot(page, options);
      if (!isSameRoute(global.history.state, nextSnap)) {
        try {
          global.history.pushState(nextSnap, "", "#" + page);
        } catch {
          // Ignore restricted history environments
        }
      }
    }

    closeMobileSidebar();
    renderCurrentPage();
  }

  function navigate(page, options = {}) {
    if (global.ScholarSupabase?.isConfigured() && !global.ScholarSupabase.getSession()) {
      global.ScholarStore.setLoggedIn(false);
      syncAuthVisibility();
      return;
    }
    if (
      state.currentPage === "add-assignment" &&
      state.formDirty &&
      page !== "add-assignment" &&
      !options.forceDiscard &&
      !options.fromPopstate
    ) {
      openConfirmModal({
        title: "Discard Unsaved Changes?",
        message: "You have unsaved edits in the assignment form. Leave without saving?",
        confirmLabel: "Discard",
        onConfirm: () => {
          state.formDirty = false;
          performNavigation(page, { ...options, forceDiscard: true });
        }
      });
      return;
    }
    performNavigation(page, options);
  }

  function renderCurrentPage() {
    syncProfileUI();
    syncSidebarStats();
    syncUndoRedoUI();
    global.ScholarNotifications.renderNotifications(openDetailModal);

    if (state.currentPage === "dashboard") renderDashboard();
    if (state.currentPage === "assignments") renderAssignmentsPage();
    if (state.currentPage === "calendar") renderCalendarPage();
    if (state.currentPage === "planner") renderPlannerPage();
    if (state.currentPage === "analytics") renderAnalyticsPage();
    if (state.currentPage === "settings") renderSettingsPage();
  }

  function refreshAll() {
    syncProfileUI();
    syncSidebarStats();
    syncUndoRedoUI();
    global.ScholarNotifications.renderNotifications(openDetailModal);
    global.ScholarWelcome?.populateLivePreview();
    renderDashboard();
    if (state.currentPage === "assignments") renderAssignmentsPage();
    if (state.currentPage === "calendar") renderCalendarPage();
    if (state.currentPage === "planner") renderPlannerPage();
    if (state.currentPage === "analytics") renderAnalyticsPage();
    if (state.currentPage === "settings") renderSettingsPage();
  }

  /* --------------------------------------------------------------------------
     1. Dashboard & Smart Assignment Intelligence
     -------------------------------------------------------------------------- */
  function animateStatValue(el, nextVal) {
    if (!el) return;
    const target = Number(nextVal) || 0;
    const prev = Number(el.dataset.lastVal);
    el.dataset.lastVal = String(target);

    if (Number.isNaN(prev) || prev === target || typeof global.requestAnimationFrame !== "function") {
      el.textContent = String(target);
      return;
    }

    const start = performance.now();
    const duration = 360;
    el.classList.remove("stat-value-pop");
    void el.offsetWidth;
    el.classList.add("stat-value-pop");

    function step(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(prev + (target - prev) * eased);
      el.textContent = String(current);
      if (progress < 1) {
        global.requestAnimationFrame(step);
      } else {
        el.textContent = String(target);
      }
    }
    global.requestAnimationFrame(step);
  }

  function triggerCompletionPulse() {
    const completedCard = document.getElementById("stat-completed")?.closest(".stat-card");
    if (!completedCard) return;
    completedCard.classList.remove("completion-pop");
    void completedCard.offsetWidth;
    completedCard.classList.add("completion-pop");
  }

  function renderDashboard() {
    const store = global.ScholarStore;
    const stats = store.getStats();
    const analytics = store.getAnalyticsData();

    animateStatValue(document.getElementById("stat-total"), stats.total);
    animateStatValue(document.getElementById("stat-pending"), stats.activeNonCompleted);
    animateStatValue(document.getElementById("stat-completed"), stats.completed);
    animateStatValue(document.getElementById("stat-overdue"), stats.overdue);

    document.getElementById("stat-trend-total").textContent =
      analytics.addedThisWeek + " added this week";
    document.getElementById("stat-trend-pending").textContent =
      stats.inProgress + " currently in progress";
    document.getElementById("stat-trend-completed").textContent =
      stats.completionPct + "% overall completion";

    const overdueTrendEl = document.getElementById("stat-trend-overdue");
    if (stats.overdue > 0) {
      overdueTrendEl.className = "stat-trend trend-danger";
      overdueTrendEl.textContent = stats.dueSoon24h + " more due in 24h";
    } else if (stats.dueSoon24h > 0) {
      overdueTrendEl.className = "stat-trend trend-warning";
      overdueTrendEl.textContent = stats.dueSoon24h + " due within 24h";
    } else {
      overdueTrendEl.className = "stat-trend trend-positive";
      overdueTrendEl.textContent = "All deadlines on track";
    }

    const welcomeSub = document.getElementById("dashboard-welcome-sub");
    if (stats.total === 0) {
      welcomeSub.textContent = "Add your first college assignment to start tracking deadlines.";
    } else if (stats.overdue > 0) {
      welcomeSub.textContent =
        "You have " +
        stats.overdue +
        " overdue assignment(s) and " +
        stats.dueSoon24h +
        " due within 24 hours.";
    } else if (stats.dueSoon24h > 0) {
      welcomeSub.textContent =
        "Heads up: " + stats.dueSoon24h + " assignment(s) due in the next 24 hours!";
    } else {
      welcomeSub.textContent =
        "You're on track! " + stats.completed + " of " + stats.total + " assignments completed.";
    }

    global.ScholarCharts.renderDashboardCharts();
    renderDashboardUpcoming();
    renderDashboardRecent();
    renderSmartIntelligence();
  }

  function renderSmartIntelligence() {
    const intel = global.ScholarIntelligence;
    if (!intel) return;

    const recEl = document.getElementById("intel-top-recommendation");
    const workloadEl = document.getElementById("intel-workload-summary");
    const planEl = document.getElementById("intel-suggested-plan");
    if (!recEl || !workloadEl || !planEl) return;

    const queue = intel.getRecommendedQueue();
    const workload = intel.getWorkloadSummary();
    const suggested = intel.generateSuggestedDailyPlan(formatDateKey(new Date()));

    // Top Recommendation
    recEl.innerHTML = "";
    if (queue.length === 0) {
      recEl.innerHTML =
        '<div class="empty-inline">All assignments are completed! No urgent recommendations right now.</div>';
    } else {
      const top = queue[0];
      const a = top.assignment;
      const box = document.createElement("div");
      box.className = "intel-top-inner";

      const head = document.createElement("div");
      head.className = "badge-row";
      const pill = document.createElement("span");
      pill.className = "badge badge-soon";
      pill.textContent = "Recommended First • Urgency " + top.score + "/100";
      head.appendChild(pill);
      head.appendChild(createPriorityBadge(a.priority));

      const title = document.createElement("h4");
      title.textContent = a.title;

      const subj = document.createElement("p");
      subj.className = "muted-text";
      subj.textContent = a.subject + " • Due " + formatReadableDateTime(a.deadline);

      const reasonsTitle = document.createElement("div");
      reasonsTitle.className = "intel-why-label";
      reasonsTitle.textContent = "Why this is recommended:";

      const reasonsList = document.createElement("ul");
      reasonsList.className = "intel-reasons-list";
      top.reasons.forEach((r) => {
        const li = document.createElement("li");
        li.textContent = r;
        reasonsList.appendChild(li);
      });

      const actions = document.createElement("div");
      actions.className = "intel-rec-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn btn-primary btn-sm";
      openBtn.textContent = "Inspect Task";
      openBtn.addEventListener("click", () => openDetailModal(a.id));

      const focusBtn = document.createElement("button");
      focusBtn.type = "button";
      focusBtn.className = "btn btn-secondary btn-sm";
      focusBtn.textContent = "Focus Timer";
      focusBtn.addEventListener("click", () => {
        const sel = document.getElementById("pomodoro-assignment-select");
        if (sel) {
          sel.value = a.id;
          sel.dispatchEvent(new Event("change"));
        }
        navigate("planner");
      });

      actions.appendChild(openBtn);
      actions.appendChild(focusBtn);

      box.appendChild(head);
      box.appendChild(title);
      box.appendChild(subj);
      box.appendChild(reasonsTitle);
      box.appendChild(reasonsList);
      box.appendChild(actions);
      recEl.appendChild(box);
    }

    // Workload summary
    const estHours = (workload.estimatedMinutes / 60).toFixed(1);
    workloadEl.innerHTML =
      '<div class="intel-w-item"><span>Overdue</span><strong class="' +
      (workload.overdue > 0 ? "overdue-text" : "") +
      '">' +
      workload.overdue +
      "</strong></div>" +
      '<div class="intel-w-item"><span>Next 24h</span><strong>' +
      workload.due24h +
      "</strong></div>" +
      '<div class="intel-w-item"><span>Next 7 Days</span><strong>' +
      workload.due7Days +
      "</strong></div>" +
      '<div class="intel-w-item"><span>Est. Focus</span><strong>' +
      estHours +
      "h</strong></div>";

    // Suggested Daily Plan
    planEl.innerHTML = "";
    if (suggested.length === 0) {
      planEl.innerHTML = '<div class="empty-inline">No open tasks to schedule today.</div>';
    } else {
      suggested.forEach((block) => {
        const row = document.createElement("div");
        row.className = "compact-item";
        row.addEventListener("click", () => openDetailModal(block.assignmentId));

        const main = document.createElement("div");
        main.className = "compact-item-main";
        const t = document.createElement("div");
        t.className = "compact-item-title";
        t.textContent = block.title;
        const m = document.createElement("div");
        m.className = "compact-item-meta";
        m.textContent = block.durationMins + " min • " + block.reason;
        main.appendChild(t);
        main.appendChild(m);

        const pill = document.createElement("span");
        pill.className = "badge badge-pending";
        pill.textContent = block.durationMins + "m";

        row.appendChild(main);
        row.appendChild(pill);
        planEl.appendChild(row);
      });
    }
  }

  function renderDashboardUpcoming() {
    const container = document.getElementById("dashboard-upcoming-list");
    if (!container) return;
    container.innerHTML = "";

    const store = global.ScholarStore;
    const upcoming = store
      .getAssignments()
      .filter((a) => a.status !== "Completed")
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
      .slice(0, 5);

    if (upcoming.length === 0) {
      container.innerHTML =
        '<div class="empty-inline">No upcoming deadlines. Enjoy your free time!</div>';
      return;
    }

    upcoming.forEach((item) => {
      const row = document.createElement("div");
      row.className = "compact-item";
      row.addEventListener("click", () => openDetailModal(item.id));

      const main = document.createElement("div");
      main.className = "compact-item-main";

      const title = document.createElement("div");
      title.className = "compact-item-title";
      title.textContent = item.title;

      const meta = document.createElement("div");
      meta.className = "compact-item-meta";
      meta.textContent =
        item.subject + " • " + global.ScholarNotifications.formatRelativeDeadline(item.deadline);

      main.appendChild(title);
      main.appendChild(meta);
      row.appendChild(main);
      row.appendChild(createStatusBadge(item));
      container.appendChild(row);
    });
  }

  function renderDashboardRecent() {
    const container = document.getElementById("dashboard-recent-list");
    if (!container) return;
    container.innerHTML = "";

    const recent = global.ScholarStore.getAssignments()
      .slice()
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 4);

    if (recent.length === 0) {
      container.innerHTML =
        '<div class="empty-inline">No assignments added yet. Click "Quick Add Assignment" to begin.</div>';
      return;
    }

    recent.forEach((item) => {
      const card = document.createElement("article");
      card.className = "compact-item compact-item-stacked";
      card.addEventListener("click", () => openDetailModal(item.id));

      const top = document.createElement("div");
      top.className = "badge-row";
      top.style.width = "100%";
      top.style.justifyContent = "space-between";

      const subj = document.createElement("span");
      subj.className = "subject-pill";
      subj.textContent = item.subject;

      top.appendChild(subj);
      top.appendChild(createStatusBadge(item));

      const title = document.createElement("div");
      title.className = "compact-item-title";
      title.style.width = "100%";
      title.textContent = item.title;

      const meta = document.createElement("div");
      meta.className = "compact-item-meta";
      meta.textContent = "Due: " + formatReadableDateTime(item.deadline);

      card.appendChild(top);
      card.appendChild(title);
      card.appendChild(meta);
      container.appendChild(card);
    });
  }

  /* --------------------------------------------------------------------------
     2. My Assignments View (Tabs + Responsive Cards / Desktop Table)
     -------------------------------------------------------------------------- */
  function populateSubjectFilter() {
    const select = document.getElementById("filter-subject");
    if (!select) return;
    const current = select.value;
    const subjects = global.ScholarStore.getUniqueSubjects();

    select.innerHTML = '<option value="all">All Subjects</option>';
    subjects.forEach((subj) => {
      const opt = document.createElement("option");
      opt.value = subj;
      opt.textContent = subj;
      select.appendChild(opt);
    });

    select.value = subjects.includes(current) ? current : "all";
  }

  function syncStatusTabs(activeStatus) {
    const counts = global.ScholarStore.getStatusCounts();
    document.getElementById("tab-count-all").textContent = String(counts.all);
    document.getElementById("tab-count-pending").textContent = String(counts.Pending);
    document.getElementById("tab-count-progress").textContent = String(counts["In Progress"]);
    document.getElementById("tab-count-completed").textContent = String(counts.Completed);
    document.getElementById("tab-count-overdue").textContent = String(counts.Overdue);

    document.querySelectorAll(".status-tab[data-status-tab]").forEach((tab) => {
      const isMatch = tab.dataset.statusTab === activeStatus;
      tab.classList.toggle("active", isMatch);
      tab.setAttribute("aria-selected", String(isMatch));
    });
  }

  function buildStatusSelect(item) {
    const statusSelect = document.createElement("select");
    statusSelect.className = "status-inline-select";
    statusSelect.setAttribute("aria-label", "Change status for " + item.title);
    ["Pending", "In Progress", "Completed"].forEach((st) => {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st;
      if (item.status === st) opt.selected = true;
      statusSelect.appendChild(opt);
    });
    statusSelect.addEventListener("change", (e) => {
      const nextStatus = e.target.value;
      global.ScholarStore.updateAssignment(item.id, { status: nextStatus });
      showToast(nextStatus === "Completed" ? "Nice work! Assignment completed." : 'Status updated to "' + nextStatus + '"');
      refreshAll();
      if (nextStatus === "Completed") triggerCompletionPulse();
    });
    return statusSelect;
  }

  function renderAssignmentsPage() {
    populateSubjectFilter();

    const search = document.getElementById("search-assignments")?.value || "";
    const subject = document.getElementById("filter-subject")?.value || "all";
    const priority = document.getElementById("filter-priority")?.value || "all";
    const status = document.getElementById("filter-status")?.value || "all";
    const sort = document.getElementById("sort-assignments")?.value || "deadline-asc";

    syncStatusTabs(status);

    const items = global.ScholarStore.filterAndSortAssignments({
      search,
      subject,
      priority,
      status,
      sort
    });

    const countLabel = document.getElementById("assignments-count-label");
    if (countLabel) {
      countLabel.textContent =
        "Showing " + items.length + (items.length === 1 ? " assignment" : " assignments");
    }

    const cardsContainer = document.getElementById("assignments-list");
    const tableWrap = document.getElementById("assignments-table-wrap");
    const tableBody = document.getElementById("assignments-table-body");
    if (!cardsContainer || !tableWrap || !tableBody) return;

    cardsContainer.innerHTML = "";
    tableBody.innerHTML = "";

    if (items.length === 0) {
      tableWrap.classList.add("hidden");
      cardsContainer.classList.remove("hidden");

      const hasAny = global.ScholarStore.getAssignments().length > 0;
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.gridColumn = "1 / -1";
      empty.innerHTML = hasAny
        ? "<h4>No matching assignments</h4><p>Try adjusting your search, status tab, or filter criteria.</p>"
        : "<h4>No assignments yet</h4><p>Create your first assignment to organize your semester.</p>";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary btn-sm";
      btn.textContent = hasAny ? "Clear Filters" : "+ Add Assignment";
      btn.addEventListener("click", () => {
        if (hasAny) {
          resetAssignmentFilters();
        } else {
          navigate("add-assignment");
        }
      });
      empty.appendChild(btn);
      cardsContainer.appendChild(empty);
      return;
    }

    // Automatically use responsive cards on mobile/tablet widths <= 860px
    const isMobileViewport = global.innerWidth <= 860;
    const isTable = state.assignmentsLayout === "table" && !isMobileViewport;
    cardsContainer.classList.toggle("hidden", isTable);
    tableWrap.classList.toggle("hidden", !isTable);

    items.forEach((item) => {
      const isOverdue = global.ScholarStore.isOverdue(item);
      const isCompleted = item.status === "Completed";
      const isProgress = item.status === "In Progress" && !isOverdue;
      const subs = Array.isArray(item.subtasks) ? item.subtasks : [];
      const doneSubs = subs.filter((s) => s.done).length;
      const atts = Array.isArray(item.attachments) ? item.attachments : [];

      if (!isTable) {
        const card = document.createElement("article");
        card.className =
          "assignment-card" +
          (isOverdue
            ? " is-overdue"
            : isCompleted
            ? " is-completed"
            : isProgress
            ? " is-in-progress"
            : " is-pending");

        const top = document.createElement("div");
        top.className = "assignment-card-top";

        const subj = document.createElement("span");
        subj.className = "subject-pill";
        subj.textContent = item.subject;

        top.appendChild(subj);
        top.appendChild(createPriorityBadge(item.priority));

        const title = document.createElement("h3");
        title.className = "assignment-card-title";
        title.textContent = item.title;
        title.addEventListener("click", () => openDetailModal(item.id));

        const badges = document.createElement("div");
        badges.className = "badge-row";
        badges.appendChild(createStatusBadge(item));

        if (subs.length > 0) {
          const subPill = document.createElement("span");
          subPill.className = "badge badge-neutral";
          subPill.textContent = doneSubs + "/" + subs.length + " steps";
          badges.appendChild(subPill);
        }
        if (atts.length > 0) {
          const attPill = document.createElement("span");
          attPill.className = "badge badge-neutral";
          attPill.textContent = atts.length + (atts.length === 1 ? " file" : " files");
          badges.appendChild(attPill);
        }

        const desc = document.createElement("p");
        desc.className = "assignment-card-desc";
        desc.textContent = item.description || "No additional notes provided.";

        const deadlineRow = document.createElement("div");
        deadlineRow.className = "assignment-deadline-row" + (isOverdue ? " overdue-text" : "");
        deadlineRow.innerHTML =
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
          '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
        const deadlineText = document.createElement("span");
        deadlineText.textContent =
          formatReadableDateTime(item.deadline) +
          " (" +
          global.ScholarNotifications.formatRelativeDeadline(item.deadline) +
          ")";
        deadlineRow.appendChild(deadlineText);

        const footer = document.createElement("div");
        footer.className = "assignment-card-footer";

        const actions = document.createElement("div");
        actions.className = "card-icon-actions";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "mini-btn";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => navigate("add-assignment", { assignmentId: item.id }));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mini-btn mini-btn-danger";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => confirmDeleteAssignment(item));

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
        footer.appendChild(buildStatusSelect(item));
        footer.appendChild(actions);

        card.appendChild(top);
        card.appendChild(title);
        card.appendChild(badges);
        card.appendChild(desc);
        card.appendChild(deadlineRow);
        card.appendChild(footer);
        cardsContainer.appendChild(card);
      } else {
        const tr = document.createElement("tr");
        if (isOverdue) tr.className = "row-overdue";
        if (isCompleted) tr.className = "row-completed";

        const tdTitle = document.createElement("td");
        const titleBtn = document.createElement("button");
        titleBtn.type = "button";
        titleBtn.className = "table-title-btn";
        titleBtn.textContent = item.title;
        titleBtn.addEventListener("click", () => openDetailModal(item.id));
        tdTitle.appendChild(titleBtn);

        const tdSubject = document.createElement("td");
        const subj = document.createElement("span");
        subj.className = "subject-pill";
        subj.textContent = item.subject;
        tdSubject.appendChild(subj);

        const tdDeadline = document.createElement("td");
        tdDeadline.className = isOverdue ? "overdue-text" : "muted-text";
        tdDeadline.textContent = formatReadableDateTime(item.deadline);

        const tdPriority = document.createElement("td");
        tdPriority.appendChild(createPriorityBadge(item.priority));

        const tdStatus = document.createElement("td");
        const statusStack = document.createElement("div");
        statusStack.className = "table-status-cell";
        statusStack.appendChild(buildStatusSelect(item));
        if (isOverdue) statusStack.appendChild(createStatusBadge(item));
        tdStatus.appendChild(statusStack);

        const tdActions = document.createElement("td");
        tdActions.className = "text-right";
        const actions = document.createElement("div");
        actions.className = "card-icon-actions";
        actions.style.justifyContent = "flex-end";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "mini-btn";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => navigate("add-assignment", { assignmentId: item.id }));

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mini-btn mini-btn-danger";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => confirmDeleteAssignment(item));

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);
        tdActions.appendChild(actions);

        tr.appendChild(tdTitle);
        tr.appendChild(tdSubject);
        tr.appendChild(tdDeadline);
        tr.appendChild(tdPriority);
        tr.appendChild(tdStatus);
        tr.appendChild(tdActions);
        tableBody.appendChild(tr);
      }
    });
  }

  function resetAssignmentFilters() {
    document.getElementById("search-assignments").value = "";
    document.getElementById("global-search-input").value = "";
    document.getElementById("filter-subject").value = "all";
    document.getElementById("filter-priority").value = "all";
    document.getElementById("filter-status").value = "all";
    document.getElementById("sort-assignments").value = "deadline-asc";
    replaceCurrentHistoryState();
    renderAssignmentsPage();
  }

  /* --------------------------------------------------------------------------
     3. Add / Edit Assignment View, Subtasks & File Attachments
     -------------------------------------------------------------------------- */
  function setPrioritySelection(priority) {
    const val = ["High", "Medium", "Low"].includes(priority) ? priority : "Medium";
    document.getElementById("assignment-priority").value = val;
    document.querySelectorAll(".priority-card[data-priority-option]").forEach((card) => {
      card.classList.toggle("active", card.dataset.priorityOption === val);
    });
  }

  function renderFormSubtasks() {
    const listEl = document.getElementById("form-subtasks-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    state.formSubtasks.forEach((sub, idx) => {
      const row = document.createElement("div");
      row.className = "subtask-item";

      const left = document.createElement("label");
      left.className = "subtask-check-label";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = Boolean(sub.done);
      cb.addEventListener("change", () => {
        state.formSubtasks[idx].done = cb.checked;
        state.formDirty = true;
      });
      const text = document.createElement("span");
      text.textContent = sub.text;
      left.appendChild(cb);
      left.appendChild(text);

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "mini-btn mini-btn-danger";
      rmBtn.textContent = "Remove";
      rmBtn.addEventListener("click", () => {
        state.formSubtasks.splice(idx, 1);
        state.formDirty = true;
        renderFormSubtasks();
      });

      row.appendChild(left);
      row.appendChild(rmBtn);
      listEl.appendChild(row);
    });
  }

  function renderFormAttachments() {
    const listEl = document.getElementById("form-attachments-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    state.formAttachments.forEach((att, idx) => {
      const row = document.createElement("div");
      row.className = "attachment-item";

      const info = document.createElement("div");
      info.className = "attachment-info";
      const fileTitle = document.createElement("strong");
      fileTitle.textContent = att.name;
      const fileSize = document.createElement("small");
      fileSize.textContent = global.ScholarFiles.formatBytes(att.size);
      info.appendChild(fileTitle);
      info.appendChild(fileSize);

      const actions = document.createElement("div");
      actions.className = "card-icon-actions";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "mini-btn";
      prevBtn.textContent = "Preview";
      prevBtn.addEventListener("click", () => global.ScholarFiles.openPreviewModal(att));

      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "mini-btn mini-btn-danger";
      rmBtn.textContent = "Remove";
      rmBtn.addEventListener("click", () => {
        state.formAttachments.splice(idx, 1);
        state.formDirty = true;
        renderFormAttachments();
      });

      actions.appendChild(prevBtn);
      actions.appendChild(rmBtn);
      row.appendChild(info);
      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  function clearFormErrors() {
    ["title", "subject", "deadline", "priority", "status", "description"].forEach((field) => {
      const errEl = document.getElementById("error-" + field);
      const inputEl = document.getElementById("assignment-" + field);
      if (errEl) errEl.textContent = "";
      if (inputEl) inputEl.classList.remove("input-invalid");
    });
  }

  function setFieldError(field, msg) {
    const errEl = document.getElementById("error-" + field);
    const inputEl = document.getElementById("assignment-" + field);
    if (errEl) errEl.textContent = msg;
    if (inputEl) inputEl.classList.add("input-invalid");
  }

  function prepareAssignmentForm(assignmentId = null, presetDateKey = null) {
    clearFormErrors();
    const form = document.getElementById("assignment-form");
    form.reset();

    state.editingAssignmentId = assignmentId;
    state.formDirty = false;
    state.formSubtasks = [];
    state.formAttachments = [];
    document.getElementById("assignment-id").value = assignmentId || "";

    const heading = document.getElementById("form-page-heading");
    const submitLabel = document.getElementById("form-submit-label");

    if (assignmentId) {
      const existing = global.ScholarStore.getAssignmentById(assignmentId);
      if (existing) {
        heading.textContent = "Edit Assignment";
        submitLabel.textContent = "Update Assignment";
        document.getElementById("assignment-title").value = existing.title;
        document.getElementById("assignment-subject").value = existing.subject;
        document.getElementById("assignment-description").value = existing.description || "";
        const parsedDl = new Date(existing.deadline);
        document.getElementById("assignment-deadline").value = Number.isNaN(parsedDl.getTime())
          ? existing.deadline
          : global.ScholarStore.toLocalInputString(parsedDl);
        setPrioritySelection(existing.priority);
        document.getElementById("assignment-status").value = existing.status;
        state.formSubtasks = JSON.parse(JSON.stringify(existing.subtasks || []));
        state.formAttachments = JSON.parse(JSON.stringify(existing.attachments || []));
        renderFormSubtasks();
        renderFormAttachments();
        return;
      }
    }

    heading.textContent = "Add New Assignment";
    submitLabel.textContent = "Save Assignment";
    setPrioritySelection("Medium");
    renderFormSubtasks();
    renderFormAttachments();

    const defaultDate = presetDateKey ? parseDateKey(presetDateKey) : new Date(Date.now() + 86400000);
    defaultDate.setHours(23, 59, 0, 0);
    document.getElementById("assignment-deadline").value =
      global.ScholarStore.toLocalInputString(defaultDate);
  }

  function handleAssignmentFormSubmit(e) {
    e.preventDefault();
    clearFormErrors();

    const title = document.getElementById("assignment-title").value.trim();
    const subject = document.getElementById("assignment-subject").value.trim();
    const description = document.getElementById("assignment-description").value.trim();
    const deadline = document.getElementById("assignment-deadline").value;
    const priority = document.getElementById("assignment-priority").value;
    const status = document.getElementById("assignment-status").value;

    let valid = true;

    if (!title || title.length < 2) {
      setFieldError("title", "Please enter an assignment title (at least 2 characters).");
      valid = false;
    }
    if (!subject || subject.length < 2) {
      setFieldError("subject", "Please enter a subject name or course code.");
      valid = false;
    }
    if (!deadline || Number.isNaN(new Date(deadline).getTime())) {
      setFieldError("deadline", "Please select a valid deadline date and time.");
      valid = false;
    }
    if (!["High", "Medium", "Low"].includes(priority)) {
      setFieldError("priority", "Please choose a valid priority.");
      valid = false;
    }
    if (!["Pending", "In Progress", "Completed"].includes(status)) {
      setFieldError("status", "Please choose a valid status.");
      valid = false;
    }

    if (!valid) {
      showToast("Please fix the highlighted form fields.", "error");
      return;
    }

    const payload = {
      title,
      subject,
      description,
      deadline,
      priority,
      status,
      subtasks: state.formSubtasks,
      attachments: state.formAttachments
    };

    let result;
    if (state.editingAssignmentId) {
      result = global.ScholarStore.updateAssignment(state.editingAssignmentId, payload);
      if (result && result.error) {
        showToast(result.error, "error");
        return;
      }
      showToast("Assignment updated successfully!");
      state.editingAssignmentId = null;
    } else {
      result = global.ScholarStore.addAssignment(payload);
      if (result && result.error) {
        showToast(result.error, "error");
        return;
      }
      showToast("Assignment added to your schedule!");
    }

    state.formDirty = false;
    refreshAll();
    navigate("assignments", { forceDiscard: true });
  }

  /* --------------------------------------------------------------------------
     4. Calendar & Deadline Management View
     -------------------------------------------------------------------------- */
  function getDateStatusClass(item) {
    if (item.status === "Completed") return "completed";
    if (global.ScholarStore.isOverdue(item)) return "overdue";
    if (global.ScholarStore.isDueWithin24Hours(item)) return "soon";
    return "upcoming";
  }

  function renderCalendarPage() {
    const monthLabel = document.getElementById("calendar-month-label");
    const grid = document.getElementById("calendar-grid");
    if (!monthLabel || !grid) return;

    const firstOfMonth = new Date(state.calendarYear, state.calendarMonth, 1);
    monthLabel.textContent = firstOfMonth.toLocaleDateString(undefined, {
      month: "long",
      year: "numeric"
    });

    const assignmentsByDate = {};
    global.ScholarStore.getAssignments().forEach((a) => {
      const d = new Date(a.deadline);
      if (Number.isNaN(d.getTime())) return;
      const key = formatDateKey(d);
      if (!assignmentsByDate[key]) assignmentsByDate[key] = [];
      assignmentsByDate[key].push(a);
    });

    const startDayOfWeek = firstOfMonth.getDay();
    const startDate = new Date(state.calendarYear, state.calendarMonth, 1 - startDayOfWeek);
    const todayKey = formatDateKey(new Date());

    grid.innerHTML = "";
    for (let i = 0; i < 42; i++) {
      const cellDate = new Date(startDate);
      cellDate.setDate(startDate.getDate() + i);
      const cellKey = formatDateKey(cellDate);
      const isOtherMonth = cellDate.getMonth() !== state.calendarMonth;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "cal-day" +
        (isOtherMonth ? " other-month" : "") +
        (cellKey === todayKey ? " is-today" : "") +
        (cellKey === state.selectedDateKey ? " is-selected" : "");

      const num = document.createElement("span");
      num.className = "cal-day-num";
      num.textContent = String(cellDate.getDate());
      btn.appendChild(num);

      const dayItems = assignmentsByDate[cellKey] || [];
      if (dayItems.length > 0) {
        const dots = document.createElement("div");
        dots.className = "cal-dots";
        dayItems.slice(0, 2).forEach((item) => {
          const pill = document.createElement("span");
          const priorityTag = item.priority === "High" ? "★ " : "";
          pill.className =
            "cal-pill cal-pill-" +
            getDateStatusClass(item) +
            (item.priority === "High" ? " cal-pill-high" : "");
          pill.textContent = priorityTag + item.title;
          dots.appendChild(pill);
        });
        if (dayItems.length > 2) {
          const more = document.createElement("span");
          more.className = "muted-text";
          more.style.fontSize = "0.66rem";
          more.textContent = "+" + (dayItems.length - 2) + " more";
          dots.appendChild(more);
        }
        btn.appendChild(dots);
      }

      btn.addEventListener("click", () => {
        state.selectedDateKey = cellKey;
        replaceCurrentHistoryState();
        renderCalendarPage();
      });

      grid.appendChild(btn);
    }

    renderSelectedDatePanel(assignmentsByDate);
    renderCalendarWatchlist();
  }

  function renderSelectedDatePanel(assignmentsByDate) {
    const heading = document.getElementById("selected-date-heading");
    const sub = document.getElementById("selected-date-sub");
    const list = document.getElementById("calendar-selected-list");
    if (!heading || !sub || !list) return;

    const selectedDateObj = parseDateKey(state.selectedDateKey);
    heading.textContent = selectedDateObj.toLocaleDateString(undefined, {
      weekday: "short",
      month: "long",
      day: "numeric"
    });

    const dayItems = (assignmentsByDate[state.selectedDateKey] || [])
      .slice()
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

    sub.textContent =
      dayItems.length === 0
        ? "No deadlines scheduled"
        : dayItems.length + (dayItems.length === 1 ? " assignment due" : " assignments due");

    list.innerHTML = "";
    if (dayItems.length === 0) {
      list.innerHTML =
        '<div class="empty-inline">No assignments due on this date. Click "+ Add" to schedule one.</div>';
      return;
    }

    dayItems.forEach((item) => {
      const row = document.createElement("div");
      row.className = "compact-item";
      row.addEventListener("click", () => openDetailModal(item.id));

      const main = document.createElement("div");
      main.className = "compact-item-main";

      const title = document.createElement("div");
      title.className = "compact-item-title";
      title.textContent = item.title;

      const meta = document.createElement("div");
      meta.className = "compact-item-meta";
      meta.textContent =
        item.subject +
        " • " +
        item.priority +
        " • " +
        new Date(item.deadline).toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit"
        });

      main.appendChild(title);
      main.appendChild(meta);
      row.appendChild(main);
      row.appendChild(createStatusBadge(item));
      list.appendChild(row);
    });
  }

  function renderCalendarWatchlist() {
    const list = document.getElementById("calendar-watchlist");
    if (!list) return;
    list.innerHTML = "";

    const store = global.ScholarStore;
    const items = store
      .getAssignments()
      .filter((a) => a.status !== "Completed" && (store.isOverdue(a) || store.isDueWithinDays(a, 7)))
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

    if (items.length === 0) {
      list.innerHTML =
        '<div class="empty-inline">Nothing overdue or due in the next 7 days.</div>';
      return;
    }

    items.forEach((item) => {
      const row = document.createElement("div");
      row.className = "compact-item";
      row.addEventListener("click", () => openDetailModal(item.id));

      const main = document.createElement("div");
      main.className = "compact-item-main";

      const title = document.createElement("div");
      title.className = "compact-item-title";
      title.textContent = item.title;

      const meta = document.createElement("div");
      meta.className = "compact-item-meta";
      meta.textContent =
        item.subject + " • " + global.ScholarNotifications.formatRelativeDeadline(item.deadline);

      main.appendChild(title);
      main.appendChild(meta);
      row.appendChild(main);
      row.appendChild(createStatusBadge(item));
      list.appendChild(row);
    });
  }

  /* --------------------------------------------------------------------------
     5. Study Planner & Focus Productivity View
     -------------------------------------------------------------------------- */
  function populatePlannerAssignmentSelect() {
    const sel = document.getElementById("planner-assignment-select");
    if (!sel) return;
    const prev = sel.value;
    const open = global.ScholarStore
      .getAssignments()
      .filter((a) => a.status !== "Completed");

    sel.innerHTML = '<option value="">Link assignment (optional)</option>';
    open.forEach((a) => {
      const opt = document.createElement("option");
      opt.value = a.id;
      opt.textContent = a.title;
      sel.appendChild(opt);
    });
    if (open.some((a) => a.id === prev)) sel.value = prev;
  }

  function getWeekDateKeys(anchorKey) {
    const base = parseDateKey(anchorKey);
    const day = base.getDay();
    const start = new Date(base);
    start.setDate(base.getDate() - day);
    const keys = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      keys.push(formatDateKey(d));
    }
    return keys;
  }

  function renderPlannerPage() {
    populatePlannerAssignmentSelect();

    const dateInput = document.getElementById("planner-date-input");
    if (dateInput && dateInput.value !== state.plannerDateKey) {
      dateInput.value = state.plannerDateKey;
    }

    const allPlans = global.ScholarStore.getStudyPlans();
    const weekKeys = new Set(getWeekDateKeys(state.plannerDateKey));
    const items = allPlans.filter((p) =>
      state.plannerScope === "weekly" ? weekKeys.has(p.dateKey) : p.dateKey === state.plannerDateKey
    );

    items.sort((a, b) => a.dateKey.localeCompare(b.dateKey));

    const completedCount = items.filter((i) => i.completed).length;
    const pct = items.length === 0 ? 0 : Math.round((completedCount / items.length) * 100);
    document.getElementById("planner-progress-label").textContent =
      completedCount + " of " + items.length + " blocks completed";
    document.getElementById("planner-progress-pct").textContent = pct + "%";
    document.getElementById("planner-progress-bar").style.width = pct + "%";

    const listEl = document.getElementById("planner-list");
    if (listEl) {
      listEl.innerHTML = "";
      if (items.length === 0) {
        listEl.innerHTML =
          '<div class="empty-inline">No study blocks planned yet. Add one above or click "Auto-Suggest Plan".</div>';
      } else {
        items.forEach((plan) => {
          const row = document.createElement("div");
          row.className = "planner-item" + (plan.completed ? " is-done" : "");

          const left = document.createElement("label");
          left.className = "planner-item-check";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = Boolean(plan.completed);
          cb.addEventListener("change", () => {
            global.ScholarStore.updateStudyPlanItem(plan.id, { completed: cb.checked });
            renderPlannerPage();
          });

          const textWrap = document.createElement("div");
          textWrap.className = "planner-item-text";
          const title = document.createElement("strong");
          title.textContent = plan.title;
          const meta = document.createElement("small");
          meta.textContent =
            (plan.subject ? plan.subject + " • " : "") +
            plan.durationMins +
            " min" +
            (state.plannerScope === "weekly" ? " • " + plan.dateKey : "");
          textWrap.appendChild(title);
          textWrap.appendChild(meta);
          left.appendChild(cb);
          left.appendChild(textWrap);

          const actions = document.createElement("div");
          actions.className = "card-icon-actions";

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "mini-btn";
          editBtn.textContent = "Edit";
          editBtn.addEventListener("click", () => {
            state.editingPlanId = plan.id;
            document.getElementById("planner-title-input").value = plan.title;
            document.getElementById("planner-duration-input").value = String(plan.durationMins);
            document.getElementById("planner-assignment-select").value = plan.assignmentId || "";
            document.getElementById("planner-date-input").value = plan.dateKey;
            state.plannerDateKey = plan.dateKey;
            document.getElementById("planner-title-input").focus();
            showToast("Editing study block — submit form to save.");
          });

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "mini-btn mini-btn-danger";
          delBtn.textContent = "Delete";
          delBtn.addEventListener("click", () => {
            global.ScholarStore.deleteStudyPlanItem(plan.id);
            showToast("Study block removed.");
            renderPlannerPage();
          });

          actions.appendChild(editBtn);
          actions.appendChild(delBtn);
          row.appendChild(left);
          row.appendChild(actions);
          listEl.appendChild(row);
        });
      }
    }

    global.ScholarProductivity?.renderProductivitySection();
  }

  /* --------------------------------------------------------------------------
     6. Analytics View
     -------------------------------------------------------------------------- */
  function renderAnalyticsPage() {
    const data = global.ScholarStore.getAnalyticsData();
    const { stats, onTimeRate, onTimeCompleted, completedCount, highPriorityOpen } = data;

    document.getElementById("analytics-completion-pct").textContent = stats.completionPct + "%";
    document.getElementById("analytics-completion-sub").textContent =
      stats.completed + " of " + stats.total + " tasks completed";

    const onTimeEl = document.getElementById("analytics-ontime-pct");
    const onTimeSubEl = document.getElementById("analytics-ontime-sub");
    if (onTimeRate === null) {
      onTimeEl.textContent = "—";
      onTimeSubEl.textContent = "Complete tasks to track rate";
    } else {
      onTimeEl.textContent = onTimeRate + "%";
      onTimeSubEl.textContent =
        onTimeCompleted + " of " + completedCount + " submitted on time";
    }

    document.getElementById("analytics-active-count").textContent = String(
      stats.activeNonCompleted
    );
    document.getElementById("analytics-high-open").textContent = String(highPriorityOpen);

    global.ScholarCharts.renderAnalyticsCharts();
  }

  /* --------------------------------------------------------------------------
     7. Settings & Profile View
     -------------------------------------------------------------------------- */
  function renderSettingsPage() {
    const profile = global.ScholarStore.getProfile();
    const settings = global.ScholarStore.getSettings();

    document.getElementById("settings-name").value = profile.name;
    document.getElementById("settings-email").value = profile.email;
    document.getElementById("settings-major").value = profile.major || "";

    syncThemeControls(settings.theme, settings.accentColor || "");

    document.getElementById("pref-inapp-alerts").checked = Boolean(settings.inAppAlerts);
    document.getElementById("pref-urgent-24h").checked = Boolean(settings.urgent24h);
    document.getElementById("pref-browser-notif").checked = Boolean(settings.browserNotifications);

    global.ScholarNotifications.updateBrowserPermissionStatusText();
  }

  async function handleProfileSave(e) {
    e.preventDefault();
    const nameInput = document.getElementById("settings-name");
    const emailInput = document.getElementById("settings-email");
    const majorInput = document.getElementById("settings-major");
    const nameErr = document.getElementById("error-settings-name");
    const emailErr = document.getElementById("error-settings-email");

    nameErr.textContent = "";
    emailErr.textContent = "";
    nameInput.classList.remove("input-invalid");
    emailInput.classList.remove("input-invalid");

    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const major = majorInput.value.trim();

    let valid = true;
    if (!name || name.length < 2) {
      nameErr.textContent = "Please enter your name.";
      nameInput.classList.add("input-invalid");
      valid = false;
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      emailErr.textContent = "Please enter a valid college email address.";
      emailInput.classList.add("input-invalid");
      valid = false;
    }

    if (!valid) return;

    global.ScholarStore.saveProfile({ name, email, major });
    await global.ScholarStore.ready();
    applyTheme(global.ScholarStore.getSettings().theme);
    refreshAll();
    showToast("Profile updated!");
  }

  /* --------------------------------------------------------------------------
     Modals (Confirm Delete / Assignment Detail with Subtasks & Attachments)
     -------------------------------------------------------------------------- */
  function openConfirmModal({ title, message, confirmLabel = "Confirm", onConfirm }) {
    document.getElementById("confirm-modal-title").textContent = title;
    document.getElementById("confirm-modal-message").textContent = message;
    document.getElementById("confirm-ok-btn").textContent = confirmLabel;
    state.confirmCallback = onConfirm;
    document.getElementById("confirm-modal").classList.remove("hidden");
  }

  function closeConfirmModal() {
    state.confirmCallback = null;
    document.getElementById("confirm-modal").classList.add("hidden");
  }

  function confirmDeleteAssignment(item) {
    openConfirmModal({
      title: "Delete Assignment",
      message: 'Are you sure you want to delete "' + item.title + '"? You can undo this anytime.',
      confirmLabel: "Delete",
      onConfirm: () => {
        global.ScholarStore.deleteAssignment(item.id);
        showToast("Assignment deleted (Ctrl+Z to undo).");
        refreshAll();
      }
    });
  }

  function openDetailModal(id) {
    const item = global.ScholarStore.getAssignmentById(id);
    if (!item) return;
    state.detailAssignmentId = id;

    document.getElementById("detail-subject-badge").textContent = item.subject;
    document.getElementById("detail-modal-title").textContent = item.title;

    const badgesEl = document.getElementById("detail-badges");
    badgesEl.innerHTML = "";
    badgesEl.appendChild(createStatusBadge(item));
    badgesEl.appendChild(createPriorityBadge(item.priority));

    document.getElementById("detail-deadline").textContent =
      "Deadline: " +
      formatReadableDateTime(item.deadline) +
      " (" +
      global.ScholarNotifications.formatRelativeDeadline(item.deadline) +
      ")";

    document.getElementById("detail-description").textContent =
      item.description || "No description provided.";

    // Subtasks inside Detail Modal
    const subListEl = document.getElementById("detail-subtasks-list");
    if (subListEl) {
      subListEl.innerHTML = "";
      const subs = Array.isArray(item.subtasks) ? item.subtasks : [];
      if (subs.length === 0) {
        subListEl.innerHTML = '<div class="muted-text" style="font-size:0.82rem;">No subtasks added yet. Edit assignment to break it down.</div>';
      } else {
        subs.forEach((sub) => {
          const row = document.createElement("div");
          row.className = "subtask-item";
          const label = document.createElement("label");
          label.className = "subtask-check-label";
          const cb = document.createElement("input");
          cb.type = "checkbox";
          cb.checked = Boolean(sub.done);
          cb.addEventListener("change", () => {
            global.ScholarStore.toggleSubtask(item.id, sub.id);
            refreshAll();
            openDetailModal(item.id);
          });
          const span = document.createElement("span");
          span.textContent = sub.text;
          if (sub.done) span.style.textDecoration = "line-through";
          label.appendChild(cb);
          label.appendChild(span);
          row.appendChild(label);
          subListEl.appendChild(row);
        });
      }
    }

    // Attachments inside Detail Modal
    const attListEl = document.getElementById("detail-attachments-list");
    if (attListEl) {
      attListEl.innerHTML = "";
      const atts = Array.isArray(item.attachments) ? item.attachments : [];
      if (atts.length === 0) {
        attListEl.innerHTML = '<div class="muted-text" style="font-size:0.82rem;">No files attached.</div>';
      } else {
        atts.forEach((att) => {
          const row = document.createElement("div");
          row.className = "attachment-item";

          const info = document.createElement("div");
          info.className = "attachment-info";
          const attNameEl = document.createElement("strong");
          attNameEl.textContent = att.name;
          const attSizeEl = document.createElement("small");
          attSizeEl.textContent = global.ScholarFiles.formatBytes(att.size);
          info.appendChild(attNameEl);
          info.appendChild(attSizeEl);

          const actions = document.createElement("div");
          actions.className = "card-icon-actions";

          const prevBtn = document.createElement("button");
          prevBtn.type = "button";
          prevBtn.className = "mini-btn";
          prevBtn.textContent = "Preview";
          prevBtn.addEventListener("click", () => global.ScholarFiles.openPreviewModal(att));

          const dlBtn = document.createElement("button");
          dlBtn.type = "button";
          dlBtn.className = "mini-btn";
          dlBtn.textContent = "Download";
          dlBtn.addEventListener("click", () => global.ScholarFiles.downloadAttachment(att));

          const rmBtn = document.createElement("button");
          rmBtn.type = "button";
          rmBtn.className = "mini-btn mini-btn-danger";
          rmBtn.textContent = "Remove";
          rmBtn.addEventListener("click", () => {
            global.ScholarStore.removeAttachmentFromAssignment(item.id, att.id);
            showToast("Attachment removed.");
            refreshAll();
            openDetailModal(item.id);
          });

          actions.appendChild(prevBtn);
          actions.appendChild(dlBtn);
          actions.appendChild(rmBtn);
          row.appendChild(info);
          row.appendChild(actions);
          attListEl.appendChild(row);
        });
      }
    }

    const toggleBtn = document.getElementById("detail-toggle-complete-btn");
    toggleBtn.textContent =
      item.status === "Completed" ? "Reopen as Pending" : "Mark Completed";

    document.getElementById("detail-modal").classList.remove("hidden");
  }

  function closeDetailModal() {
    state.detailAssignmentId = null;
    document.getElementById("detail-modal").classList.add("hidden");
  }

  /* --------------------------------------------------------------------------
     Auth, Session Protection & Supabase Recovery Flow
     -------------------------------------------------------------------------- */
  function showResendBox(email = "", visible = true) {
    const box = document.getElementById("auth-resend-wrap");
    const emailInput = document.getElementById("resend-verification-email");
    if (!box) return;
    box.classList.toggle("hidden", !visible);
    if (visible && emailInput && email) {
      emailInput.value = email;
    }
  }

  function showAuthBanner(message, variant = "info") {
    const banner = document.getElementById("auth-status-banner");
    if (!banner) return;
    if (!message) {
      banner.textContent = "";
      banner.className = "auth-notice hidden";
      return;
    }
    const variantClass =
      variant === "error"
        ? "auth-notice-error"
        : variant === "success"
          ? "auth-notice-success"
          : variant === "warn"
            ? "auth-notice-warn"
            : "";
    banner.textContent = message;
    banner.className = "auth-notice" + (variantClass ? " " + variantClass : "");
  }

  function showAuthPanel(panelName) {
    const panels = {
      login: document.getElementById("login-form"),
      signup: document.getElementById("signup-form"),
      forgot: document.getElementById("forgot-password-form"),
      reset: document.getElementById("reset-password-form")
    };
    Object.entries(panels).forEach(([key, el]) => {
      el?.classList.toggle("hidden", key !== panelName);
    });

    const showTabs = panelName === "login" || panelName === "signup";
    document.getElementById("auth-tabs")?.classList.toggle("hidden", !showTabs);
    document.getElementById("auth-oauth-wrap")?.classList.add("hidden");
    document.getElementById("auth-tab-login")?.classList.toggle("active", panelName === "login");
    document.getElementById("auth-tab-signup")?.classList.toggle("active", panelName === "signup");
    document.getElementById("auth-tab-login")?.setAttribute("aria-selected", String(panelName === "login"));
    document.getElementById("auth-tab-signup")?.setAttribute("aria-selected", String(panelName === "signup"));
  }

  function evaluatePasswordStrength(password) {
    const pw = String(password || "");
    let score = 0;
    if (pw.length >= 8) score += 1;
    if (pw.length >= 12) score += 1;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
    if (/[0-9]/.test(pw)) score += 1;
    if (/[^A-Za-z0-9]/.test(pw)) score += 1;

    if (!pw) return { score: 0, pct: 0, label: "Use 8+ chars, uppercase, number & symbol", color: "var(--danger)" };
    if (score <= 2) return { score: 1, pct: 32, label: "Weak — add uppercase, numbers, or symbols", color: "var(--danger)" };
    if (score === 3) return { score: 2, pct: 64, label: "Fair — stronger with symbols or length", color: "var(--warning)" };
    if (score === 4) return { score: 3, pct: 84, label: "Good password strength", color: "var(--success)" };
    return { score: 4, pct: 100, label: "Strong password", color: "var(--success)" };
  }

  function updatePasswordStrengthUI(password) {
    const bar = document.getElementById("password-strength-bar");
    const label = document.getElementById("password-strength-text");
    const info = evaluatePasswordStrength(password);
    if (bar) {
      bar.style.width = info.pct + "%";
      bar.style.backgroundColor = info.color;
    }
    if (label) {
      label.textContent = info.label;
      label.style.color = info.pct >= 80 ? "var(--success)" : info.pct > 0 ? "var(--text-secondary)" : "var(--text-muted)";
    }
  }

  async function completeAuthenticatedEntry(supaUser, toastMsg) {
    const shell = document.getElementById("app-shell");
    shell?.classList.add("is-loading-workspace");
    let syncRes = null;
    if (supaUser) {
      syncRes = await global.ScholarStore.syncWithSupabaseUser(supaUser);
    } else {
      global.ScholarStore.setLoggedIn(true);
    }
    shell?.classList.remove("is-loading-workspace");

    const settings = global.ScholarStore.getSettings();
    applyTheme(settings.theme, settings.accentColor || "");
    syncAuthVisibility();
    refreshAll();
    navigate("dashboard", { forceDiscard: true });
    if (toastMsg) showToast(toastMsg);
    if (syncRes && syncRes.schemaError) {
      showToast("Database tables missing in Supabase. Run supabase/schema.sql in SQL Editor.", "error");
    }
  }

  async function performLogout() {
    closeProfileMenu();
    const supa = global.ScholarSupabase;
    if (supa && supa.isConfigured()) {
      await supa.signOut();
    }
    global.ScholarStore.setLoggedIn(false);
    showAuthPanel("login");
    showAuthBanner("");
    syncAuthVisibility();
    showToast("You have been logged out.");
  }

  async function handleSupabaseAuthEvent(event, session) {
    if (event === "PASSWORD_RECOVERY") {
      global.ScholarStore.setLoggedIn(false);
      syncAuthVisibility();
      global.ScholarWelcome?.dismiss(true);
      showAuthPanel("reset");
      showAuthBanner("Recovery link verified. Enter a new password below.", "info");
      return;
    }
    if (!supaBootCompleted) return;
    if (event === "SIGNED_IN" && session && session.user) {
      global.ScholarWelcome?.dismiss(true);
      await completeAuthenticatedEntry(session.user, "Signed in as " + (session.user.email || "student"));
      return;
    }
    if (event === "SIGNED_OUT") {
      global.ScholarStore.setLoggedIn(false);
      showAuthPanel("login");
      syncAuthVisibility();
    }
  }

  function closeProfileMenu() {
    document.getElementById("profile-menu-popover")?.classList.add("hidden");
    document.getElementById("topbar-avatar-btn")?.setAttribute("aria-expanded", "false");
  }

  function syncAuthVisibility() {
    const supa = global.ScholarSupabase;
    const supaConfigured = Boolean(supa && supa.isConfigured());
    const hasVerifiedSession = supaConfigured ? Boolean(supa.getSession()) : true;
    const loggedIn = Boolean(global.ScholarStore.getSession().loggedIn) && hasVerifiedSession;

    if (supaConfigured && !hasVerifiedSession && global.ScholarStore.getSession().loggedIn) {
      global.ScholarStore.setLoggedIn(false);
    }

    const authScreen = document.getElementById("auth-screen");
    const appShell = document.getElementById("app-shell");
    document.getElementById("auth-config-notice")?.classList.toggle("hidden", supaConfigured);
    document.getElementById("local-fallback-auth-wrap")?.classList.toggle("hidden", supaConfigured);

    if (loggedIn) {
      authScreen.classList.add("hidden");
      authScreen.setAttribute("aria-hidden", "true");
      appShell.classList.remove("hidden");
    } else {
      const profile = global.ScholarStore.getProfile();
      const loginEmailEl = document.getElementById("login-email");
      if (loginEmailEl && !loginEmailEl.value && profile.email) {
        loginEmailEl.value = profile.email;
      }
      authScreen.classList.remove("hidden");
      authScreen.setAttribute("aria-hidden", "false");
      appShell.classList.add("hidden");
    }
  }

  /* --------------------------------------------------------------------------
     Event Binding & Initialization
     -------------------------------------------------------------------------- */
  function bindEvents() {
    // Sidebar + Bottom nav navigation
    document
      .querySelectorAll(".nav-item[data-page], .bottom-nav-item[data-page], .sidebar-user[data-page]")
      .forEach((el) => {
        el.addEventListener("click", () => navigate(el.dataset.page));
      });

    document.querySelectorAll("[data-nav-target]").forEach((el) => {
      el.addEventListener("click", () => navigate(el.dataset.navTarget));
    });

    // Interactive Topbar Profile Dropdown Menu
    document.getElementById("topbar-avatar-btn")?.addEventListener("click", (e) => {
      e.stopPropagation();
      const pop = document.getElementById("profile-menu-popover");
      const btn = document.getElementById("topbar-avatar-btn");
      if (!pop) return;
      const opening = pop.classList.contains("hidden");
      pop.classList.toggle("hidden", !opening);
      btn?.setAttribute("aria-expanded", String(opening));
    });

    document.getElementById("menu-open-settings-btn")?.addEventListener("click", () => {
      closeProfileMenu();
      navigate("settings");
    });

    document.getElementById("menu-open-analytics-btn")?.addEventListener("click", () => {
      closeProfileMenu();
      navigate("analytics");
    });

    document.addEventListener("click", (e) => {
      const wrapper = document.getElementById("profile-menu-wrapper");
      if (wrapper && !wrapper.contains(e.target)) {
        closeProfileMenu();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeProfileMenu();
    });

    document.getElementById("sidebar-collapse-btn")?.addEventListener("click", () => {
      const current = global.ScholarStore.getSettings().sidebarCollapsed;
      applySidebarCollapsed(!current);
    });

    document.getElementById("sidebar-open-btn")?.addEventListener("click", openMobileSidebar);
    document.getElementById("sidebar-close-btn")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebar-backdrop")?.addEventListener("click", closeMobileSidebar);

    // Undo & Redo toolbar buttons
    document.getElementById("undo-btn")?.addEventListener("click", performUndo);
    document.getElementById("redo-btn")?.addEventListener("click", performRedo);

    // Quick navigation buttons
    document.getElementById("dash-add-btn")?.addEventListener("click", () => navigate("add-assignment"));
    document.getElementById("dash-manage-btn")?.addEventListener("click", () => navigate("assignments"));
    document.getElementById("assignments-add-new-btn")?.addEventListener("click", () => navigate("add-assignment"));

    // Smart Intelligence -> Send to Today's Study Plan
    document.getElementById("intel-import-plan-btn")?.addEventListener("click", () => {
      const todayKey = formatDateKey(new Date());
      const suggestions = global.ScholarIntelligence.generateSuggestedDailyPlan(todayKey);
      if (suggestions.length === 0) {
        showToast("No open assignments to schedule.", "error");
        return;
      }
      const existing = global.ScholarStore.getStudyPlanForDate(todayKey);
      const existingTitles = new Set(existing.map((e) => e.title));
      let added = 0;
      suggestions.forEach((s) => {
        if (!existingTitles.has(s.title)) {
          global.ScholarStore.addStudyPlanItem(s);
          added += 1;
        }
      });
      state.plannerDateKey = todayKey;
      showToast(
        added > 0
          ? "Added " + added + " study block(s) to Today's Plan!"
          : "Today's suggested blocks are already in your Study Planner."
      );
      navigate("planner");
    });

    // Global Search bar in Topbar
    const globalSearch = document.getElementById("global-search-input");
    globalSearch?.addEventListener("input", (e) => {
      const searchBox = document.getElementById("search-assignments");
      if (searchBox) searchBox.value = e.target.value;
      if (state.currentPage === "assignments") {
        replaceCurrentHistoryState();
        renderAssignmentsPage();
      }
    });
    globalSearch?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const searchBox = document.getElementById("search-assignments");
        if (searchBox) searchBox.value = globalSearch.value;
        navigate("assignments");
      }
    });

    // Theme toggle & Color Theme Studio
    document.getElementById("theme-toggle-btn")?.addEventListener("click", () => {
      const current = global.ScholarStore.getSettings().theme || "light";
      const darkLike = THEMES_META[current]?.darkLike;
      applyTheme(darkLike ? "light" : "dark");
    });

    document.querySelectorAll("[data-set-theme]").forEach((btn) => {
      btn.addEventListener("click", () => applyTheme(btn.dataset.setTheme));
    });

    document.getElementById("accent-color-input")?.addEventListener("input", (e) => {
      const currentTheme = global.ScholarStore.getSettings().theme || "light";
      applyTheme(currentTheme, e.target.value);
    });

    document.getElementById("accent-reset-btn")?.addEventListener("click", () => {
      const currentTheme = global.ScholarStore.getSettings().theme || "light";
      applyTheme(currentTheme, "");
      showToast("Accent color reset to theme default.");
    });

    // Chart mode toggle
    document.querySelectorAll("[data-chart-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-chart-mode]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        global.ScholarCharts.renderStatusChart(btn.dataset.chartMode);
      });
    });

    // Assignments layout toggle (Cards vs Table)
    document.querySelectorAll("[data-layout-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-layout-mode]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.assignmentsLayout = btn.dataset.layoutMode;
        replaceCurrentHistoryState();
        renderAssignmentsPage();
      });
    });

    // Status Filter Tabs
    document.querySelectorAll(".status-tab[data-status-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        const statusSel = document.getElementById("filter-status");
        if (statusSel) statusSel.value = tab.dataset.statusTab;
        replaceCurrentHistoryState();
        renderAssignmentsPage();
      });
    });

    // Notification popover
    const bellBtn = document.getElementById("notification-bell-btn");
    const popover = document.getElementById("notification-popover");
    bellBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = popover.classList.contains("hidden");
      popover.classList.toggle("hidden", !willOpen);
      bellBtn.setAttribute("aria-expanded", String(willOpen));
    });

    document.addEventListener("click", (e) => {
      if (popover && !popover.contains(e.target) && !bellBtn.contains(e.target)) {
        popover.classList.add("hidden");
        bellBtn?.setAttribute("aria-expanded", "false");
      }
    });

    document.getElementById("view-calendar-from-notif")?.addEventListener("click", () => {
      popover?.classList.add("hidden");
      navigate("calendar");
    });

    document.getElementById("enable-browser-notif-inline")?.addEventListener("click", async () => {
      const res = await global.ScholarNotifications.requestBrowserNotificationPermission();
      if (res.ok) {
        showToast("Browser notifications enabled!");
      } else if (res.reason === "denied") {
        showToast("Notifications are blocked in your browser settings.", "error");
      } else if (res.reason === "unsupported") {
        showToast("This browser does not support desktop notifications.", "error");
      } else {
        showToast("Notification permission was not granted.", "error");
      }
      if (state.currentPage === "settings") renderSettingsPage();
    });

    // Assignments filters
    ["search-assignments", "filter-subject", "filter-priority", "filter-status", "sort-assignments"].forEach(
      (id) => {
        const handler = () => {
          if (id === "search-assignments" && globalSearch) {
            globalSearch.value = document.getElementById(id).value;
          }
          replaceCurrentHistoryState();
          renderAssignmentsPage();
        };
        document.getElementById(id)?.addEventListener("input", handler);
        document.getElementById(id)?.addEventListener("change", handler);
      }
    );
    document.getElementById("clear-filters-btn")?.addEventListener("click", resetAssignmentFilters);

    // Add/Edit Assignment form & dirty tracking
    const assignmentForm = document.getElementById("assignment-form");
    assignmentForm?.addEventListener("submit", handleAssignmentFormSubmit);
    assignmentForm?.addEventListener("input", () => {
      state.formDirty = true;
    });
    assignmentForm?.addEventListener("change", () => {
      state.formDirty = true;
    });

    document.getElementById("form-cancel-btn")?.addEventListener("click", () => {
      navigate("assignments");
    });

    document.querySelectorAll(".priority-card[data-priority-option]").forEach((card) => {
      card.addEventListener("click", () => {
        setPrioritySelection(card.dataset.priorityOption);
        state.formDirty = true;
      });
    });

    document.querySelectorAll("[data-quick-days]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const days = Number(chip.dataset.quickDays);
        const d = new Date();
        d.setDate(d.getDate() + days);
        d.setHours(23, 59, 0, 0);
        document.getElementById("assignment-deadline").value =
          global.ScholarStore.toLocalInputString(d);
        state.formDirty = true;
      });
    });

    // Subtask add inside Form
    const addSubtaskFromInput = () => {
      const input = document.getElementById("form-subtask-input");
      const text = input?.value.trim();
      if (!text) return;
      state.formSubtasks.push({
        id: "sub-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        text,
        done: false
      });
      input.value = "";
      state.formDirty = true;
      renderFormSubtasks();
    };
    document.getElementById("form-add-subtask-btn")?.addEventListener("click", addSubtaskFromInput);
    document.getElementById("form-subtask-input")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        addSubtaskFromInput();
      }
    });

    // File attachments inside Form
    document.getElementById("form-file-input")?.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      for (const file of files) {
        const res = await global.ScholarFiles.readFileAsAttachment(file);
        if (!res.ok) {
          showToast(res.error, "error");
        } else {
          state.formAttachments.push(res.attachment);
          state.formDirty = true;
        }
      }
      e.target.value = "";
      renderFormAttachments();
    });

    // File attachments inside Detail Modal
    document.getElementById("detail-file-input")?.addEventListener("change", async (e) => {
      const id = state.detailAssignmentId;
      if (!id) return;
      const files = Array.from(e.target.files || []);
      for (const file of files) {
        const res = await global.ScholarFiles.readFileAsAttachment(file);
        if (!res.ok) {
          showToast(res.error, "error");
        } else {
          const updated = global.ScholarStore.addAttachmentToAssignment(id, res.attachment);
          if (updated && updated.error) {
            showToast(updated.error, "error");
          } else {
            showToast('Attached "' + file.name + '"');
          }
        }
      }
      e.target.value = "";
      refreshAll();
      openDetailModal(id);
    });

    // Study Planner events
    document.querySelectorAll("[data-planner-scope]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-planner-scope]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.plannerScope = btn.dataset.plannerScope;
        renderPlannerPage();
      });
    });

    document.getElementById("planner-date-input")?.addEventListener("change", (e) => {
      if (e.target.value) {
        state.plannerDateKey = e.target.value;
        renderPlannerPage();
      }
    });

    document.getElementById("planner-suggest-btn")?.addEventListener("click", () => {
      const suggestions = global.ScholarIntelligence.generateSuggestedDailyPlan(state.plannerDateKey);
      if (suggestions.length === 0) {
        showToast("No open assignments available to suggest.", "error");
        return;
      }
      const existing = global.ScholarStore.getStudyPlanForDate(state.plannerDateKey);
      const titles = new Set(existing.map((p) => p.title));
      let added = 0;
      suggestions.forEach((s) => {
        if (!titles.has(s.title)) {
          global.ScholarStore.addStudyPlanItem(s);
          added += 1;
        }
      });
      showToast(added > 0 ? "Added " + added + " suggested study block(s)!" : "Suggested blocks already added.");
      renderPlannerPage();
    });

    document.getElementById("planner-add-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const titleInput = document.getElementById("planner-title-input");
      const assignSel = document.getElementById("planner-assignment-select");
      const durInput = document.getElementById("planner-duration-input");
      const title = titleInput.value.trim();
      if (!title) {
        showToast("Please enter a study block title.", "error");
        return;
      }
      const linked = assignSel.value
        ? global.ScholarStore.getAssignmentById(assignSel.value)
        : null;

      if (state.editingPlanId) {
        global.ScholarStore.updateStudyPlanItem(state.editingPlanId, {
          dateKey: state.plannerDateKey,
          assignmentId: assignSel.value,
          title,
          subject: linked ? linked.subject : "",
          durationMins: Number(durInput.value) || 30
        });
        state.editingPlanId = null;
        showToast("Study block updated!");
      } else {
        global.ScholarStore.addStudyPlanItem({
          dateKey: state.plannerDateKey,
          assignmentId: assignSel.value,
          title,
          subject: linked ? linked.subject : "",
          durationMins: Number(durInput.value) || 30
        });
        showToast("Study block added!");
      }
      titleInput.value = "";
      renderPlannerPage();
    });

    // Calendar navigation
    document.getElementById("cal-prev-btn")?.addEventListener("click", () => {
      state.calendarMonth -= 1;
      if (state.calendarMonth < 0) {
        state.calendarMonth = 11;
        state.calendarYear -= 1;
      }
      replaceCurrentHistoryState();
      renderCalendarPage();
    });

    document.getElementById("cal-next-btn")?.addEventListener("click", () => {
      state.calendarMonth += 1;
      if (state.calendarMonth > 11) {
        state.calendarMonth = 0;
        state.calendarYear += 1;
      }
      replaceCurrentHistoryState();
      renderCalendarPage();
    });

    document.getElementById("cal-today-btn")?.addEventListener("click", () => {
      const now = new Date();
      state.calendarYear = now.getFullYear();
      state.calendarMonth = now.getMonth();
      state.selectedDateKey = formatDateKey(now);
      replaceCurrentHistoryState();
      renderCalendarPage();
    });

    document.getElementById("cal-add-on-date-btn")?.addEventListener("click", () => {
      navigate("add-assignment", { presetDateKey: state.selectedDateKey });
    });

    // Settings
    document.getElementById("profile-form")?.addEventListener("submit", handleProfileSave);

    document.getElementById("pref-inapp-alerts")?.addEventListener("change", (e) => {
      global.ScholarStore.saveSettings({ inAppAlerts: e.target.checked });
      global.ScholarNotifications.renderNotifications(openDetailModal);
      showToast("Notification preference saved.");
    });

    document.getElementById("pref-urgent-24h")?.addEventListener("change", (e) => {
      global.ScholarStore.saveSettings({ urgent24h: e.target.checked });
      global.ScholarNotifications.renderNotifications(openDetailModal);
      showToast("24-hour reminder preference saved.");
    });

    document.getElementById("pref-browser-notif")?.addEventListener("change", async (e) => {
      if (e.target.checked) {
        const res = await global.ScholarNotifications.requestBrowserNotificationPermission();
        if (!res.ok) {
          e.target.checked = false;
          showToast("Permission required to enable browser alerts.", "error");
        } else {
          showToast("Browser notifications enabled!");
        }
      } else {
        global.ScholarStore.saveSettings({ browserNotifications: false });
        global.ScholarNotifications.updateBrowserPermissionStatusText();
        showToast("Browser notifications turned off.");
      }
    });

    document.getElementById("test-browser-notif-btn")?.addEventListener("click", async () => {
      const res = await global.ScholarNotifications.requestBrowserNotificationPermission();
      if (res.ok) {
        new global.Notification("StudyFlow Test Reminder", {
          body: "Your deadline alerts are working properly!"
        });
        document.getElementById("pref-browser-notif").checked = true;
        showToast("Test notification sent!");
      } else {
        showToast("Could not send browser notification. Check permission.", "error");
      }
    });

    // Data Export & Backup / Restore
    document.getElementById("export-csv-btn")?.addEventListener("click", () => {
      global.ScholarFiles.exportCSV();
      showToast("CSV exported!");
    });

    document.getElementById("export-pdf-btn")?.addEventListener("click", () => {
      const res = global.ScholarFiles.exportPDFReport();
      if (!res.ok) showToast(res.error, "error");
    });

    document.getElementById("backup-json-btn")?.addEventListener("click", () => {
      global.ScholarFiles.downloadJSONBackup();
      showToast("JSON backup downloaded!");
    });

    document.getElementById("restore-json-input")?.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const res = await global.ScholarFiles.restoreFromJSONFile(file);
      e.target.value = "";
      if (!res.ok) {
        showToast(res.error, "error");
      } else {
        showToast("Restored " + res.count + " assignment(s) from backup!");
        refreshAll();
      }
    });

    document.getElementById("replay-intro-btn")?.addEventListener("click", () => {
      global.ScholarWelcome?.open();
    });

    document.getElementById("load-sample-data-btn")?.addEventListener("click", () => {
      openConfirmModal({
        title: "Load Sample Assignments",
        message: "This will replace your current assignment list with sample college coursework.",
        confirmLabel: "Load Samples",
        onConfirm: () => {
          global.ScholarStore.loadSampleData();
          showToast("Sample assignments loaded!");
          refreshAll();
        }
      });
    });

    document.getElementById("clear-all-data-btn")?.addEventListener("click", () => {
      openConfirmModal({
        title: "Clear All Assignments",
        message: "Are you sure you want to delete every assignment? You can undo with Ctrl+Z.",
        confirmLabel: "Clear All",
        onConfirm: () => {
          global.ScholarStore.clearAllAssignments();
          showToast("All assignments cleared.");
          refreshAll();
        }
      });
    });

    document.getElementById("logout-btn")?.addEventListener("click", performLogout);
    document.getElementById("menu-logout-btn")?.addEventListener("click", performLogout);

    // Auth Tabs (Log In vs Sign Up)
    document.querySelectorAll("[data-auth-tab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        showAuthBanner("");
        showAuthPanel(tab.dataset.authTab);
      });
    });

    document.getElementById("open-forgot-password-btn")?.addEventListener("click", () => {
      showAuthBanner("");
      const loginEmail = document.getElementById("login-email")?.value.trim();
      const forgotEmail = document.getElementById("forgot-email");
      if (loginEmail && forgotEmail) forgotEmail.value = loginEmail;
      showAuthPanel("forgot");
    });

    document.getElementById("back-to-login-from-forgot-btn")?.addEventListener("click", () => {
      showAuthBanner("");
      showAuthPanel("login");
    });

    document.getElementById("open-resend-verification-btn")?.addEventListener("click", () => {
      const loginEmail = document.getElementById("login-email")?.value.trim();
      showResendBox(loginEmail || "", true);
    });

    document.getElementById("close-resend-wrap-btn")?.addEventListener("click", () => {
      showResendBox("", false);
    });

    document.getElementById("resend-verification-btn")?.addEventListener("click", async () => {
      const btn = document.getElementById("resend-verification-btn");
      const emailInput = document.getElementById("resend-verification-email");
      const email = emailInput?.value.trim() || "";
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showAuthBanner("Please enter a valid email address in the resend box.", "error");
        emailInput?.focus();
        return;
      }
      const supa = global.ScholarSupabase;
      if (!supa || !supa.isConfigured()) {
        showAuthBanner("Supabase Auth must be configured to resend verification emails.", "warn");
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Sending...";
      }
      const res = await supa.resendVerificationEmail(email);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Resend Verification";
      }
      if (!res.ok) {
        showAuthBanner(res.error || "Could not resend verification email.", "error");
        return;
      }
      showAuthBanner(
        "Verification email resent to " + email + ". Open the newest link in your inbox.",
        "success"
      );
    });

    // Show / Hide Password toggles
    document.querySelectorAll("[data-toggle-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = document.getElementById(btn.dataset.toggleTarget);
        if (!input) return;
        const showing = input.type === "text";
        input.type = showing ? "password" : "text";
        btn.textContent = showing ? "Show" : "Hide";
        btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
      });
    });

    // Live Password Strength Meter on Sign Up
    document.getElementById("signup-password")?.addEventListener("input", (e) => {
      updatePasswordStrengthUI(e.target.value);
    });

    // Google OAuth Button
    document.getElementById("google-auth-btn")?.addEventListener("click", async () => {
      const btn = document.getElementById("google-auth-btn");
      showAuthBanner("");
      const supa = global.ScholarSupabase;
      if (!supa || !supa.isConfigured()) {
        showAuthBanner(
          "Google OAuth requires your Supabase URL & Anon Key in js/supabase-config.js and Google provider enabled in Supabase Dashboard.",
          "warn"
        );
        return;
      }
      if (btn) {
        btn.disabled = true;
        btn.dataset.origText = btn.innerHTML;
        btn.textContent = "Redirecting to Google...";
      }
      const res = await supa.signInWithGoogle();
      if (!res.ok) {
        if (btn) {
          btn.disabled = false;
          if (btn.dataset.origText) btn.innerHTML = btn.dataset.origText;
        }
        showAuthBanner(res.error || "Could not start Google sign-in.", "error");
      }
    });

    // Supabase Email & Password Login Form
    document.getElementById("login-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthBanner("");
      const emailEl = document.getElementById("login-email");
      const passEl = document.getElementById("login-password");
      const emailErr = document.getElementById("login-email-error");
      const passErr = document.getElementById("login-password-error");
      const submitBtn = document.getElementById("login-submit-btn");
      emailErr.textContent = "";
      passErr.textContent = "";

      const email = emailEl?.value.trim() || "";
      const password = passEl?.value || "";
      const rememberMe = document.getElementById("login-remember")?.checked ?? true;
      let ok = true;

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        emailErr.textContent = "Please enter a valid email address.";
        ok = false;
      }
      if (!password) {
        passErr.textContent = "Please enter your password.";
        ok = false;
      }
      if (!ok) return;

      const supa = global.ScholarSupabase;
      if (!supa || !supa.isConfigured()) {
        showAuthBanner(
          "Supabase Auth is not configured yet. Add your URL and Anon Key to js/supabase-config.js, or use Local Workspace below.",
          "warn"
        );
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Signing in...";
      }
      const res = await supa.signInWithPassword({ email, password, rememberMe });
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Sign In to StudyFlow";
      }

      if (!res.ok) {
        const msg = res.error || "Sign-in failed. Please verify your credentials.";
        if (/not confirmed|confirm your email/i.test(msg)) {
          showAuthBanner(
            "Email not verified yet. Check your inbox or click Resend Verification below.",
            "warn"
          );
          showResendBox(email, true);
        } else {
          showAuthBanner(msg, "error");
        }
        return;
      }

      if (res.session && res.session.user) {
        showResendBox("", false);
        await completeAuthenticatedEntry(res.session.user, "Signed in successfully.");
      }
    });

    // Supabase Email Sign Up Form
    document.getElementById("signup-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthBanner("");
      const name = document.getElementById("signup-name")?.value.trim() || "";
      const email = document.getElementById("signup-email")?.value.trim() || "";
      const password = document.getElementById("signup-password")?.value || "";
      const confirmPassword = document.getElementById("signup-confirm-password")?.value || "";
      const nameErr = document.getElementById("signup-name-error");
      const emailErr = document.getElementById("signup-email-error");
      const passErr = document.getElementById("signup-password-error");
      const confirmErr = document.getElementById("signup-confirm-error");
      const submitBtn = document.getElementById("signup-submit-btn");
      nameErr.textContent = "";
      emailErr.textContent = "";
      passErr.textContent = "";
      confirmErr.textContent = "";

      let ok = true;
      if (!name || name.length < 2) {
        nameErr.textContent = "Please enter your full name (at least 2 characters).";
        ok = false;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        emailErr.textContent = "Please enter a valid email address.";
        ok = false;
      }
      const strength = evaluatePasswordStrength(password);
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        passErr.textContent = "Use at least 8 characters including letters and numbers.";
        ok = false;
      } else if (strength.score < 2) {
        passErr.textContent = "Please choose a stronger password.";
        ok = false;
      }
      if (confirmPassword !== password) {
        confirmErr.textContent = "Passwords do not match.";
        ok = false;
      }
      if (!ok) return;

      const supa = global.ScholarSupabase;
      if (!supa || !supa.isConfigured()) {
        showAuthBanner(
          "Supabase Auth is not configured yet. Add your URL and Anon Key to js/supabase-config.js, or use Local Workspace below.",
          "warn"
        );
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Creating account...";
      }
      const res = await supa.signUp({ fullName: name, email, password });
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Create Student Account";
      }

      if (!res.ok) {
        showAuthBanner(res.error || "Sign-up failed.", "error");
        return;
      }

      if (res.needsEmailVerification) {
        document.getElementById("signup-form")?.reset();
        updatePasswordStrengthUI("");
        showAuthBanner(
          "Account created! We sent a verification link to " + email + ". Verify your email, then log in.",
          "success"
        );
        showResendBox(email, true);
        showAuthPanel("login");
        const loginEmailEl = document.getElementById("login-email");
        if (loginEmailEl) loginEmailEl.value = email;
        return;
      }

      if (res.session && res.session.user) {
        showResendBox("", false);
        await completeAuthenticatedEntry(res.session.user, "Account created! Welcome to StudyFlow.");
      }
    });

    // Forgot Password Form
    document.getElementById("forgot-password-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthBanner("");
      const email = document.getElementById("forgot-email")?.value.trim() || "";
      const emailErr = document.getElementById("forgot-email-error");
      const submitBtn = document.getElementById("forgot-submit-btn");
      emailErr.textContent = "";

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        emailErr.textContent = "Please enter the email associated with your account.";
        return;
      }

      const supa = global.ScholarSupabase;
      if (!supa || !supa.isConfigured()) {
        showAuthBanner(
          "Password recovery requires Supabase Auth to be configured in js/supabase-config.js.",
          "warn"
        );
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending link...";
      }
      const res = await supa.sendPasswordReset(email);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Send Recovery Email";
      }
      if (!res.ok) {
        showAuthBanner(res.error || "Could not send password reset email.", "error");
        return;
      }
      showAuthBanner(
        "Password reset link sent to " + email + ". Check your inbox and spam folder.",
        "success"
      );
    });

    // Password Recovery Update Form
    document.getElementById("reset-password-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthBanner("");
      const newPassword = document.getElementById("reset-new-password")?.value || "";
      const confirmPassword = document.getElementById("reset-confirm-password")?.value || "";
      const passErr = document.getElementById("reset-password-error");
      const confirmErr = document.getElementById("reset-confirm-error");
      const submitBtn = document.getElementById("reset-submit-btn");
      passErr.textContent = "";
      confirmErr.textContent = "";

      let ok = true;
      if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
        passErr.textContent = "Use at least 8 characters including letters and numbers.";
        ok = false;
      }
      if (confirmPassword !== newPassword) {
        confirmErr.textContent = "Passwords do not match.";
        ok = false;
      }
      if (!ok) return;

      const supa = global.ScholarSupabase;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Updating password...";
      }
      const res = await supa?.updatePassword(newPassword);
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Update Password";
      }
      if (!res || !res.ok) {
        showAuthBanner(res?.error || "Could not update password.", "error");
        return;
      }

      document.getElementById("reset-password-form")?.reset();
      showToast("Password updated! Signing you in...");
      const sess = supa.getSession();
      if (sess && sess.user) {
        await completeAuthenticatedEntry(sess.user, "Password updated successfully.");
      } else {
        showAuthPanel("login");
        showAuthBanner("Password updated! Please log in with your new password.", "success");
      }
    });

    // Explicit Local Preview Entry (shown only when Supabase credentials are not configured)
    document.getElementById("local-offline-continue-btn")?.addEventListener("click", () => {
      if (global.ScholarSupabase?.isConfigured()) return;
      global.ScholarStore.setLoggedIn(true);
      syncAuthVisibility();
      refreshAll();
      navigate("dashboard", { forceDiscard: true });
      showToast("Entered local browser workspace.");
    });

    // Confirm Modal
    document.getElementById("confirm-cancel-btn")?.addEventListener("click", closeConfirmModal);
    document.getElementById("confirm-ok-btn")?.addEventListener("click", () => {
      const cb = state.confirmCallback;
      closeConfirmModal();
      if (typeof cb === "function") cb();
    });
    document.getElementById("confirm-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "confirm-modal") closeConfirmModal();
    });

    // Detail Modal
    document.getElementById("detail-close-btn")?.addEventListener("click", closeDetailModal);
    document.getElementById("detail-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "detail-modal") closeDetailModal();
    });
    document.getElementById("detail-edit-btn")?.addEventListener("click", () => {
      const id = state.detailAssignmentId;
      closeDetailModal();
      if (id) navigate("add-assignment", { assignmentId: id });
    });
    document.getElementById("detail-toggle-complete-btn")?.addEventListener("click", () => {
      const id = state.detailAssignmentId;
      const item = global.ScholarStore.getAssignmentById(id);
      if (!item) return;
      const nextStatus = item.status === "Completed" ? "Pending" : "Completed";
      global.ScholarStore.updateAssignment(id, { status: nextStatus });
      closeDetailModal();
      showToast(nextStatus === "Completed" ? "Nice work! Assignment completed." : 'Assignment marked as "' + nextStatus + '"');
      refreshAll();
      if (nextStatus === "Completed") triggerCompletionPulse();
    });

    // File Preview Modal
    document.getElementById("file-preview-close-btn")?.addEventListener("click", () =>
      global.ScholarFiles.closePreviewModal()
    );
    document.getElementById("file-preview-modal")?.addEventListener("click", (e) => {
      if (e.target.id === "file-preview-modal") global.ScholarFiles.closePreviewModal();
    });

    // Browser Back / Forward Popstate Handler
    global.addEventListener("popstate", (e) => {
      if (global.ScholarWelcome?.isOpen()) {
        global.ScholarWelcome.dismiss(true);
      }
      const hashPage = (global.location.hash || "").replace("#", "");
      const targetState = e.state && e.state.page ? e.state : { page: PAGE_META[hashPage] ? hashPage : "dashboard" };

      if (state.currentPage === "add-assignment" && state.formDirty) {
        try {
          global.history.pushState(buildHistorySnapshot("add-assignment"), "", "#add-assignment");
        } catch {
          // Ignore
        }
        openConfirmModal({
          title: "Discard Unsaved Changes?",
          message: "You have unsaved edits in the assignment form. Leave without saving?",
          confirmLabel: "Discard",
          onConfirm: () => {
            state.formDirty = false;
            performNavigation(targetState.page, { ...targetState, fromPopstate: true, forceDiscard: true });
          }
        });
        return;
      }

      performNavigation(targetState.page, {
        ...targetState,
        assignmentId: targetState.editingAssignmentId || null,
        fromPopstate: true
      });
    });

    // Responsive re-render on viewport resize across desktop/mobile threshold
    let wasMobile = global.innerWidth <= 860;
    global.addEventListener("resize", () => {
      const isNowMobile = global.innerWidth <= 860;
      if (isNowMobile !== wasMobile) {
        wasMobile = isNowMobile;
        if (state.currentPage === "assignments") renderAssignmentsPage();
      }
    });

    // Keyboard Shortcuts (Undo, Redo, Quick Search, New Assignment, Escape)
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        global.ScholarFiles.closePreviewModal();
        closeConfirmModal();
        closeDetailModal();
        popover?.classList.add("hidden");
        closeMobileSidebar();
        return;
      }

      if (global.ScholarWelcome?.isOpen()) return;
      if (!global.ScholarStore.getSession().loggedIn) return;

      const active = document.activeElement;
      const isTyping =
        active &&
        (active.tagName === "INPUT" ||
          active.tagName === "TEXTAREA" ||
          active.tagName === "SELECT" ||
          active.isContentEditable);

      if (isTyping) return;

      const key = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;

      if (mod && key === "z" && !e.shiftKey) {
        e.preventDefault();
        performUndo();
        return;
      }
      if ((mod && key === "y") || (mod && e.shiftKey && key === "z")) {
        e.preventDefault();
        performRedo();
        return;
      }
      if ((mod && key === "k") || (!mod && !e.altKey && key === "/")) {
        e.preventDefault();
        const target =
          state.currentPage === "assignments"
            ? document.getElementById("search-assignments")
            : document.getElementById("global-search-input") ||
              document.getElementById("search-assignments");
        target?.focus();
        return;
      }
      if (e.altKey && key === "n") {
        e.preventDefault();
        navigate("add-assignment");
      }
    });
  }

  function registerPWA() {
    let deferredPrompt = null;
    const installBtn = document.getElementById("install-pwa-btn");

    global.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault();
      deferredPrompt = e;
      installBtn?.classList.remove("hidden");
    });

    installBtn?.addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      installBtn.classList.add("hidden");
    });

    if (
      "serviceWorker" in global.navigator &&
      (global.location.protocol === "http:" || global.location.protocol === "https:")
    ) {
      global.navigator.serviceWorker
        .register("./sw.js")
        .then((reg) => {
          const banner = document.getElementById("pwa-update-banner");
          const refreshBtn = document.getElementById("pwa-update-refresh-btn");

          const showUpdatePrompt = (worker) => {
            if (!banner || !refreshBtn || !worker) return;
            banner.classList.remove("hidden");
            refreshBtn.onclick = () => {
              worker.postMessage({ type: "SKIP_WAITING" });
              banner.classList.add("hidden");
            };
          };

          if (reg.waiting) showUpdatePrompt(reg.waiting);

          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && global.navigator.serviceWorker.controller) {
                showUpdatePrompt(installing);
              }
            });
          });
        })
        .catch((err) => console.warn("Service worker registration skipped:", err));

      let refreshing = false;
      global.navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        global.location.reload();
      });
    }
  }

  async function init() {
    await global.ScholarStore.ready();

    const supa = global.ScholarSupabase;
    let isRecoveryFlow = false;
    let urlInfo = { hasCallback: false, isExpired: false, type: "", error: "", errorDescription: "" };

    if (supa) {
      urlInfo = supa.getUrlAuthInfo();
      await supa.initAuth(handleSupabaseAuthEvent);
      supaBootCompleted = true;
      isRecoveryFlow = supa.isPasswordRecovery();

      const supaSession = supa.getSession();
      if (supa.isConfigured()) {
        if (isRecoveryFlow) {
          global.ScholarStore.setLoggedIn(false);
        } else if (supaSession && supaSession.user) {
          const shell = document.getElementById("app-shell");
          shell?.classList.add("is-loading-workspace");
          await global.ScholarStore.syncWithSupabaseUser(supaSession.user);
          shell?.classList.remove("is-loading-workspace");
        } else {
          global.ScholarStore.setLoggedIn(false);
        }
      }
      if (urlInfo.hasCallback) {
        supa.clearAuthParamsFromUrl();
      }
    }

    const settings = global.ScholarStore.getSettings();
    applyTheme(settings.theme, settings.accentColor || "");
    applySidebarCollapsed(settings.sidebarCollapsed);
    syncAuthVisibility();
    bindEvents();
    global.ScholarProductivity?.bindEvents();
    registerPWA();

    if (isRecoveryFlow) {
      showAuthPanel("reset");
      showAuthBanner("Recovery link verified. Enter a new password below.", "info");
    } else if (urlInfo.isExpired) {
      showAuthPanel("login");
      showAuthBanner(
        "Your verification or login link has expired or is invalid. Enter your email below and click Resend Verification.",
        "error"
      );
      showResendBox(global.ScholarStore.getProfile().email || "", true);
    } else if (urlInfo.errorDescription || urlInfo.error) {
      showAuthPanel("login");
      showAuthBanner(urlInfo.errorDescription || urlInfo.error, "error");
    }

    const initialHash = (global.location.hash || "").replace("#", "");
    const startPage = PAGE_META[initialHash] ? initialHash : "dashboard";

    if (global.ScholarStore.getSession().loggedIn) {
      performNavigation(startPage, { skipHistory: true });
      replaceCurrentHistoryState();
      if (urlInfo.hasCallback && (urlInfo.type === "signup" || urlInfo.type === "email")) {
        showToast("Email verified! Welcome to StudyFlow.");
      }
    }
    global.ScholarWelcome?.init();
    if (isRecoveryFlow || urlInfo.hasCallback || (supa?.isConfigured() && supa.getSession())) {
      global.ScholarWelcome?.dismiss(true);
    }

    // Keep local-time greeting fresh across midnight/hour boundaries
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && global.ScholarStore.getSession().loggedIn) {
        syncProfileUI();
      }
    });
    global.setInterval(() => {
      if (global.ScholarStore.getSession().loggedIn) {
        syncProfileUI();
      }
    }, 60000);
  }

  global.ScholarApp = {
    navigate,
    refreshAll,
    showToast,
    getGreetingPrefix
  };

  document.addEventListener("DOMContentLoaded", init);
})(window);
