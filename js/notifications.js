/* ==========================================================================
   ScholarTrack Notifications — Visual Deadline Warnings & Browser Alerts
   ========================================================================== */

(function (global) {
  "use strict";

  const SESSION_NOTIFIED_KEY = "scholartrack_notified_ids_v1";

  function getUrgentAssignments() {
    const store = global.ScholarStore;
    const settings = store.getSettings();
    const nowMs = Date.now();
    const all = store.getAssignments();

    const overdue = [];
    const due24h = [];

    all.forEach((a) => {
      if (a.status === "Completed") return;
      if (store.isOverdue(a, nowMs)) {
        overdue.push(a);
      } else if (settings.urgent24h && store.isDueWithin24Hours(a, nowMs)) {
        due24h.push(a);
      }
    });

    overdue.sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
    due24h.sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

    return { overdue, due24h, totalAlerts: overdue.length + due24h.length };
  }

  function getDeadlineCountdown(itemOrDeadline, nowMs = Date.now()) {
    const isObj = itemOrDeadline && typeof itemOrDeadline === "object";
    const deadlineStr = isObj ? itemOrDeadline.deadline : itemOrDeadline;
    const status = isObj ? itemOrDeadline.status : "Pending";

    if (status === "Completed") {
      return {
        state: "completed",
        label: "Completed",
        diffMs: 0,
        days: 0,
        hours: 0,
        mins: 0
      };
    }

    const dueMs = new Date(deadlineStr).getTime();
    if (!Number.isFinite(dueMs)) {
      return { state: "upcoming", label: "No deadline", diffMs: 0, days: 0, hours: 0, mins: 0 };
    }

    const diffMs = dueMs - nowMs;
    const absMs = Math.abs(diffMs);
    const totalHours = Math.floor(absMs / (1000 * 60 * 60));
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    const mins = Math.floor((absMs % (1000 * 60 * 60)) / 60000);

    if (diffMs < 0) {
      let label;
      if (days > 0) {
        label = "Overdue by " + days + "d " + hours + "h";
      } else if (hours > 0) {
        label = "Overdue by " + hours + "h";
      } else {
        label = "Overdue by < 1h";
      }
      return { state: "overdue", label, diffMs, days, hours, mins };
    }

    let label;
    if (days > 0) {
      label = "Due in " + days + "d " + hours + "h";
    } else if (hours > 0) {
      label = "Due in " + hours + "h " + mins + "m";
    } else {
      label = "Due in " + Math.max(1, mins) + "m";
    }

    const urgentThresholdMs = 48 * 60 * 60 * 1000;
    const state = diffMs <= urgentThresholdMs ? "urgent" : "upcoming";
    return { state, label, diffMs, days, hours, mins };
  }

  function formatRelativeDeadline(deadlineStr, nowMs = Date.now()) {
    return getDeadlineCountdown({ deadline: deadlineStr, status: "Pending" }, nowMs).label;
  }

  function renderNotifications(onOpenAssignment) {
    const { overdue, due24h, totalAlerts } = getUrgentAssignments();
    const settings = global.ScholarStore.getSettings();

    // Update bell badge
    const badgeEl = document.getElementById("notification-count-badge");
    if (badgeEl) {
      if (totalAlerts > 0) {
        badgeEl.textContent = String(totalAlerts);
        badgeEl.classList.remove("hidden");
      } else {
        badgeEl.classList.add("hidden");
      }
    }

    // Update global warning banner
    const bannerEl = document.getElementById("deadline-alert-banner");
    if (bannerEl) {
      if (settings.inAppAlerts && totalAlerts > 0) {
        const parts = [];
        if (overdue.length > 0) {
          parts.push("<strong>" + overdue.length + " overdue</strong>");
        }
        if (due24h.length > 0) {
          parts.push("<strong>" + due24h.length + " due within 24 hours</strong>");
        }

        bannerEl.innerHTML =
          '<div class="alert-banner-content">' +
          '<span class="alert-banner-icon" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>' +
          '<line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>' +
          "</span>" +
          "<span>Deadline Reminder: You have " +
          parts.join(" and ") +
          " assignment(s) needing attention.</span>" +
          "</div>" +
          '<button type="button" class="btn btn-sm btn-ghost" id="banner-view-urgent-btn">Review Deadlines</button>';

        bannerEl.classList.remove("hidden");
        const reviewBtn = document.getElementById("banner-view-urgent-btn");
        if (reviewBtn) {
          reviewBtn.addEventListener("click", () => {
            if (typeof global.ScholarApp?.navigate === "function") {
              global.ScholarApp.navigate("assignments", { statusFilter: overdue.length > 0 ? "Overdue" : "all" });
            }
          });
        }
      } else {
        bannerEl.classList.add("hidden");
        bannerEl.innerHTML = "";
      }
    }

    // Update notification popover list
    const listEl = document.getElementById("notification-popover-list");
    if (listEl) {
      listEl.innerHTML = "";
      const combined = [
        ...overdue.map((item) => ({ item, type: "overdue" })),
        ...due24h.map((item) => ({ item, type: "soon" }))
      ];

      if (combined.length === 0) {
        listEl.innerHTML =
          '<div class="empty-inline">All caught up! No overdue or 24-hour deadlines right now.</div>';
      } else {
        combined.forEach(({ item, type }) => {
          const row = document.createElement("div");
          row.className = "notif-item " + (type === "overdue" ? "notif-overdue" : "notif-soon");

          const titleEl = document.createElement("div");
          titleEl.className = "notif-title";
          titleEl.textContent = item.title;

          const metaEl = document.createElement("div");
          metaEl.className = "notif-meta";
          metaEl.textContent = item.subject + " • " + formatRelativeDeadline(item.deadline);

          row.appendChild(titleEl);
          row.appendChild(metaEl);
          row.addEventListener("click", () => {
            document.getElementById("notification-popover")?.classList.add("hidden");
            if (typeof onOpenAssignment === "function") {
              onOpenAssignment(item.id);
            }
          });
          listEl.appendChild(row);
        });
      }
    }

    if (typeof global.ScholarStore.saveNotificationRecords === "function") {
      const records = [
        ...overdue.map((a) => ({
          id: "notif_" + a.id,
          assignment_id: a.id,
          type: "overdue",
          title: a.title,
          deadline: a.deadline
        })),
        ...due24h.map((a) => ({
          id: "notif_" + a.id,
          assignment_id: a.id,
          type: "due_24h",
          title: a.title,
          deadline: a.deadline
        }))
      ];
      global.ScholarStore.saveNotificationRecords(records);
    }

    updateBrowserPermissionStatusText();
    dispatchBrowserRemindersIfAllowed(overdue, due24h);
  }

  function updateBrowserPermissionStatusText() {
    const statusEl = document.getElementById("browser-notif-status-text");
    const inlineBtn = document.getElementById("enable-browser-notif-inline");
    if (!("Notification" in global)) {
      if (statusEl) statusEl.textContent = "Browser notifications are not supported in this browser.";
      if (inlineBtn) inlineBtn.classList.add("hidden");
      return;
    }

    const perm = global.Notification.permission;
    const settings = global.ScholarStore.getSettings();

    if (statusEl) {
      if (perm === "granted") {
        statusEl.textContent = settings.browserNotifications
          ? "Permission granted — desktop alerts are active."
          : "Permission granted — toggle on to receive desktop alerts.";
      } else if (perm === "denied") {
        statusEl.textContent = "Permission blocked in browser settings.";
      } else {
        statusEl.textContent = "Ask permission to send desktop deadline alerts.";
      }
    }

    if (inlineBtn) {
      if (perm === "granted" && settings.browserNotifications) {
        inlineBtn.textContent = "Desktop Alerts On";
      } else if (perm === "denied") {
        inlineBtn.textContent = "Alerts Blocked";
      } else {
        inlineBtn.textContent = "Enable Browser Alerts";
      }
    }
  }

  async function requestBrowserNotificationPermission() {
    if (!("Notification" in global)) {
      return { ok: false, reason: "unsupported" };
    }

    if (global.Notification.permission === "granted") {
      global.ScholarStore.saveSettings({ browserNotifications: true });
      updateBrowserPermissionStatusText();
      return { ok: true, permission: "granted" };
    }

    if (global.Notification.permission === "denied") {
      global.ScholarStore.saveSettings({ browserNotifications: false });
      updateBrowserPermissionStatusText();
      return { ok: false, reason: "denied" };
    }

    const permission = await global.Notification.requestPermission();
    const granted = permission === "granted";
    global.ScholarStore.saveSettings({ browserNotifications: granted });
    updateBrowserPermissionStatusText();

    if (granted) {
      new global.Notification("StudyFlow Reminders Enabled", {
        body: "You will be notified about overdue assignments and 24-hour deadlines."
      });
    }

    return { ok: granted, permission };
  }

  function dispatchBrowserRemindersIfAllowed(overdue, due24h) {
    const settings = global.ScholarStore.getSettings();
    if (!settings.browserNotifications) return;
    if (!("Notification" in global) || global.Notification.permission !== "granted") return;

    let notifiedIds = [];
    try {
      notifiedIds = JSON.parse(sessionStorage.getItem(SESSION_NOTIFIED_KEY) || "[]");
    } catch {
      notifiedIds = [];
    }
    const notifiedSet = new Set(notifiedIds);
    let changed = false;

    const toNotify = [...overdue, ...due24h];
    toNotify.slice(0, 3).forEach((item) => {
      if (notifiedSet.has(item.id)) return;
      new global.Notification("Assignment Deadline Alert", {
        body: item.title + " (" + formatRelativeDeadline(item.deadline) + ")"
      });
      notifiedSet.add(item.id);
      changed = true;
    });

    if (changed) {
      try {
        sessionStorage.setItem(SESSION_NOTIFIED_KEY, JSON.stringify(Array.from(notifiedSet)));
      } catch {
        // Ignore storage error
      }
    }
  }

  global.ScholarNotifications = {
    renderNotifications,
    requestBrowserNotificationPermission,
    getDeadlineCountdown,
    formatRelativeDeadline,
    updateBrowserPermissionStatusText
  };
})(window);
