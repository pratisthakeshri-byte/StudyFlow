/* ==========================================================================
   StudyFlow Productivity System — Pomodoro Timer, Goals, Streaks & Badges
   ========================================================================== */

(function (global) {
  "use strict";

  const MODE_DURATIONS = {
    focus: 25 * 60,
    short: 5 * 60,
    long: 15 * 60
  };

  const timerState = {
    mode: "focus",
    secondsLeft: MODE_DURATIONS.focus,
    totalSeconds: MODE_DURATIONS.focus,
    running: false,
    intervalId: null,
    selectedAssignmentId: "",
    activeSessionId: null,
    hasStarted: false,
    elapsedSeconds: 0,
    endAtMs: null,
    isCompleting: false,
    syncError: ""
  };

  function formatTimer(secs) {
    const safe = Math.max(0, Math.floor(secs));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function playCompletionTone() {
    try {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch {
      // Audio playback optional
    }
  }

  function updateSessionSyncBanner(message = "", isError = false) {
    const el = document.getElementById("focus-session-status");
    if (!el) return;
    if (!message) {
      el.textContent = "";
      el.className = "upload-status-text hidden";
      return;
    }
    el.textContent = message;
    el.className = "upload-status-text";
    el.style.color = isError ? "var(--danger)" : "var(--primary)";
  }

  function updateTimerDisplay() {
    const clockEl = document.getElementById("pomodoro-clock");
    const ringEl = document.getElementById("pomodoro-progress-bar");
    const startBtn = document.getElementById("pomodoro-start-btn");
    const statusEl = document.getElementById("pomodoro-status-label");

    if (clockEl) clockEl.textContent = formatTimer(timerState.secondsLeft);

    if (ringEl) {
      const pct =
        timerState.totalSeconds > 0
          ? Math.round(
              ((timerState.totalSeconds - timerState.secondsLeft) / timerState.totalSeconds) * 100
            )
          : 0;
      ringEl.style.width = Math.min(100, Math.max(0, pct)) + "%";
    }

    if (startBtn) {
      startBtn.textContent = timerState.running ? "Pause" : timerState.hasStarted ? "Resume Focus" : "Start Focus";
    }

    if (statusEl) {
      const label =
        timerState.mode === "focus"
          ? "Deep Focus Session"
          : timerState.mode === "short"
          ? "Short Break"
          : "Long Break";
      statusEl.textContent = timerState.running ? label + " • Running" : label;
    }

    document.querySelectorAll("[data-timer-mode]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.timerMode === timerState.mode);
    });
  }

  async function completeCurrentSession(manual = false) {
    if (timerState.isCompleting) return { ok: false, duplicateBlocked: true };

    if (timerState.mode !== "focus") {
      pauseTimer();
      playCompletionTone();
      global.ScholarApp?.showToast?.("Break finished — ready for the next session!");
      resetTimer();
      renderProductivitySection();
      return { ok: true, mode: timerState.mode };
    }

    const currentElapsed =
      timerState.running && timerState.endAtMs
        ? Math.max(
            timerState.elapsedSeconds,
            timerState.totalSeconds - Math.max(0, Math.ceil((timerState.endAtMs - Date.now()) / 1000))
          )
        : timerState.elapsedSeconds;

    if (!timerState.hasStarted || !timerState.activeSessionId) {
      global.ScholarApp?.showToast?.("Start the focus timer first before logging a session.", "error");
      return { ok: false, incomplete: true };
    }

    if (manual && currentElapsed < 60) {
      global.ScholarApp?.showToast?.(
        "Run a focus session for at least 1 minute before logging it.",
        "error"
      );
      return { ok: false, incomplete: true };
    }

    timerState.isCompleting = true;
    pauseTimer();

    const sessionId = timerState.activeSessionId;
    timerState.activeSessionId = null;
    timerState.hasStarted = false;

    const durationMins = manual
      ? Math.max(1, Math.round(currentElapsed / 60))
      : Math.max(1, Math.round(timerState.totalSeconds / 60));

    const store = global.ScholarStore;
    const assignment = timerState.selectedAssignmentId
      ? store.getAssignmentById(timerState.selectedAssignmentId)
      : null;

    updateSessionSyncBanner("Saving completed focus session...", false);
    const recorded = store.recordFocusSession({
      id: sessionId,
      assignmentId: assignment ? assignment.id : "",
      subject: assignment ? assignment.subject : "General Study",
      durationMins,
      mode: "focus"
    });

    playCompletionTone();
    resetTimer();
    renderProductivitySection();
    global.ScholarApp?.refreshAll?.();

    let syncRes = { ok: true };
    try {
      if (recorded && recorded.syncPromise) {
        syncRes = await recorded.syncPromise;
      }
    } catch (err) {
      syncRes = { ok: false, error: (err && err.message) || "Failed to save session to Supabase." };
    }

    if (syncRes && !syncRes.ok) {
      timerState.syncError = syncRes.error || "Database sync failed.";
      updateSessionSyncBanner("Saved locally, but Supabase sync failed: " + timerState.syncError, true);
      global.ScholarApp?.showToast?.("Session saved locally — cloud sync failed: " + timerState.syncError, "error");
    } else {
      timerState.syncError = "";
      updateSessionSyncBanner("", false);
      if (!recorded?.duplicate) {
        global.ScholarApp?.showToast?.("Focus session saved to history!");
      }
    }

    renderProductivitySection();
    return { ok: true, entry: recorded, syncRes };
  }

  function startOrPauseTimer() {
    if (timerState.running) {
      if (timerState.endAtMs) {
        const remaining = Math.max(0, Math.ceil((timerState.endAtMs - Date.now()) / 1000));
        timerState.secondsLeft = remaining;
        timerState.elapsedSeconds = Math.max(
          timerState.elapsedSeconds,
          timerState.totalSeconds - remaining
        );
      }
      pauseTimer();
      updateTimerDisplay();
      return;
    }

    if (!timerState.hasStarted && timerState.mode === "focus") {
      timerState.activeSessionId =
        "sess-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
      timerState.hasStarted = true;
      timerState.elapsedSeconds = 0;
    } else if (!timerState.hasStarted) {
      timerState.hasStarted = true;
    }

    timerState.isCompleting = false;
    timerState.running = true;
    timerState.endAtMs = Date.now() + timerState.secondsLeft * 1000;
    timerState.intervalId = global.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((timerState.endAtMs - Date.now()) / 1000));
      timerState.secondsLeft = remaining;
      timerState.elapsedSeconds = Math.max(
        timerState.elapsedSeconds,
        timerState.totalSeconds - remaining
      );
      updateTimerDisplay();
      if (remaining <= 0) {
        completeCurrentSession(false);
      }
    }, 1000);
    updateTimerDisplay();
  }

  function pauseTimer() {
    timerState.running = false;
    timerState.endAtMs = null;
    if (timerState.intervalId) {
      global.clearInterval(timerState.intervalId);
      timerState.intervalId = null;
    }
  }

  function resetTimer() {
    pauseTimer();
    timerState.totalSeconds = MODE_DURATIONS[timerState.mode] || MODE_DURATIONS.focus;
    timerState.secondsLeft = timerState.totalSeconds;
    timerState.activeSessionId = null;
    timerState.hasStarted = false;
    timerState.elapsedSeconds = 0;
    timerState.isCompleting = false;
    updateTimerDisplay();
  }

  function setTimerMode(mode) {
    if (!MODE_DURATIONS[mode]) return;
    timerState.mode = mode;
    resetTimer();
  }

  function populateFocusAssignments() {
    const sel = document.getElementById("pomodoro-assignment-select");
    if (!sel) return;
    const prev = timerState.selectedAssignmentId || sel.value;
    const open = global.ScholarStore
      .getAssignments()
      .filter((a) => a.status !== "Completed");

    sel.innerHTML = '<option value="">General Study (No specific assignment)</option>';
    open.forEach((a) => {
      const opt = document.createElement("option");
      opt.value = a.id;
      opt.textContent = a.title + " (" + a.subject + ")";
      sel.appendChild(opt);
    });

    if (open.some((a) => a.id === prev)) {
      sel.value = prev;
      timerState.selectedAssignmentId = prev;
    } else {
      sel.value = "";
      timerState.selectedAssignmentId = "";
    }
  }

  function renderProductivitySection() {
    populateFocusAssignments();
    updateTimerDisplay();

    const pStats = global.ScholarStore.getProductivityStats();
    const { todaySessions, totalSessions, totalFocusMinutes, weeklyCompletedAssignments, goals, streakDays, badges } = pStats;

    const streakEl = document.getElementById("productivity-streak-count");
    const sessionsEl = document.getElementById("productivity-sessions-count");
    const minutesEl = document.getElementById("productivity-focus-minutes");
    const badgeCountEl = document.getElementById("focus-session-count-badge");
    if (streakEl) streakEl.textContent = streakDays + (streakDays === 1 ? " day" : " days");
    if (sessionsEl) sessionsEl.textContent = String(totalSessions);
    if (minutesEl) minutesEl.textContent = totalFocusMinutes + " min";
    if (badgeCountEl) badgeCountEl.textContent = String(totalSessions);

    // Daily & weekly goal progress
    const dailyPct = Math.min(100, Math.round((todaySessions / goals.dailyTargetSessions) * 100));
    const weeklyPct = Math.min(
      100,
      Math.round((weeklyCompletedAssignments / goals.weeklyTargetAssignments) * 100)
    );

    const dailyText = document.getElementById("goal-daily-text");
    const dailyBar = document.getElementById("goal-daily-bar");
    const weeklyText = document.getElementById("goal-weekly-text");
    const weeklyBar = document.getElementById("goal-weekly-bar");
    const dailyInput = document.getElementById("goal-daily-input");
    const weeklyInput = document.getElementById("goal-weekly-input");

    if (dailyText) dailyText.textContent = todaySessions + " / " + goals.dailyTargetSessions + " sessions today";
    if (dailyBar) dailyBar.style.width = dailyPct + "%";
    if (weeklyText) weeklyText.textContent = weeklyCompletedAssignments + " / " + goals.weeklyTargetAssignments + " completed this week";
    if (weeklyBar) weeklyBar.style.width = weeklyPct + "%";
    if (dailyInput && document.activeElement !== dailyInput) dailyInput.value = String(goals.dailyTargetSessions);
    if (weeklyInput && document.activeElement !== weeklyInput) weeklyInput.value = String(goals.weeklyTargetAssignments);

    // Badges grid
    const badgesEl = document.getElementById("achievement-badges-grid");
    if (badgesEl) {
      badgesEl.innerHTML = "";
      badges.forEach((b) => {
        const card = document.createElement("div");
        card.className = "achievement-badge " + (b.unlocked ? "unlocked" : "locked");
        card.innerHTML =
          '<span class="achievement-icon" aria-hidden="true">' +
          (b.unlocked ? "★" : "☆") +
          "</span>" +
          "<div><strong>" +
          b.name +
          "</strong><small>" +
          b.desc +
          "</small></div>";
        badgesEl.appendChild(card);
      });
    }

    // Focus sessions history log
    const logEl = document.getElementById("focus-session-log");
    if (logEl) {
      logEl.innerHTML = "";
      const focusSessions = global.ScholarStore
        .getFocusSessions()
        .filter((s) => s.mode === "focus")
        .slice(0, 20);

      if (focusSessions.length === 0) {
        logEl.innerHTML =
          '<div class="empty-inline">No completed focus sessions yet. Start the timer to log your first session.</div>';
      } else {
        focusSessions.forEach((s) => {
          const row = document.createElement("div");
          row.className = "compact-item";
          row.style.cursor = "default";
          const main = document.createElement("div");
          main.className = "compact-item-main";
          const t = document.createElement("div");
          t.className = "compact-item-title";
          t.textContent = s.subject + " (" + s.durationMins + " min)";
          const m = document.createElement("div");
          m.className = "compact-item-meta";
          m.textContent = new Date(s.completedAt).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
          });
          main.appendChild(t);
          main.appendChild(m);
          row.appendChild(main);

          const pill = document.createElement("span");
          pill.className = s.syncPending ? "badge badge-soon" : "badge badge-completed";
          pill.textContent = s.syncPending ? "Sync Pending" : "Completed";
          row.appendChild(pill);
          logEl.appendChild(row);
        });
      }
    }

    if (timerState.syncError) {
      updateSessionSyncBanner("Saved locally, but Supabase sync failed: " + timerState.syncError, true);
    }
  }

  function bindEvents() {
    document.querySelectorAll("[data-timer-mode]").forEach((btn) => {
      btn.addEventListener("click", () => setTimerMode(btn.dataset.timerMode));
    });

    document.getElementById("pomodoro-start-btn")?.addEventListener("click", startOrPauseTimer);
    document.getElementById("pomodoro-reset-btn")?.addEventListener("click", resetTimer);
    document.getElementById("pomodoro-complete-btn")?.addEventListener("click", () =>
      completeCurrentSession(true)
    );

    document.getElementById("pomodoro-assignment-select")?.addEventListener("change", (e) => {
      timerState.selectedAssignmentId = e.target.value;
    });

    document.getElementById("goals-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const daily = document.getElementById("goal-daily-input")?.value;
      const weekly = document.getElementById("goal-weekly-input")?.value;
      global.ScholarStore.saveGoals({
        dailyTargetSessions: daily,
        weeklyTargetAssignments: weekly
      });
      renderProductivitySection();
      if (typeof global.ScholarApp?.showToast === "function") {
        global.ScholarApp.showToast("Productivity goals updated!");
      }
    });
  }

  global.ScholarProductivity = {
    bindEvents,
    renderProductivitySection,
    startOrPauseTimer,
    resetTimer,
    setTimerMode,
    completeCurrentSession,
    getTimerState: () => ({ ...timerState })
  };
})(window);
