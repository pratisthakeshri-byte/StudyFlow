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
    selectedAssignmentId: ""
  };

  function formatTimer(secs) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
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
      startBtn.textContent = timerState.running ? "Pause" : "Start Focus";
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

  function completeCurrentSession(manual = false) {
    pauseTimer();
    const store = global.ScholarStore;
    const elapsedMins = Math.max(
      1,
      Math.round((timerState.totalSeconds - timerState.secondsLeft) / 60) ||
        Math.round(timerState.totalSeconds / 60)
    );

    if (timerState.mode === "focus") {
      const assignment = timerState.selectedAssignmentId
        ? store.getAssignmentById(timerState.selectedAssignmentId)
        : null;
      store.recordFocusSession({
        assignmentId: assignment ? assignment.id : "",
        subject: assignment ? assignment.subject : "General Study",
        durationMins: manual ? elapsedMins : Math.round(timerState.totalSeconds / 60),
        mode: "focus"
      });
      playCompletionTone();
      if (typeof global.ScholarApp?.showToast === "function") {
        global.ScholarApp.showToast("Focus session recorded! Great work.");
      }
    } else {
      playCompletionTone();
      if (typeof global.ScholarApp?.showToast === "function") {
        global.ScholarApp.showToast("Break finished — ready for the next session!");
      }
    }

    resetTimer();
    renderProductivitySection();
    global.ScholarApp?.refreshAll();
  }

  function startOrPauseTimer() {
    if (timerState.running) {
      pauseTimer();
      updateTimerDisplay();
      return;
    }

    timerState.running = true;
    timerState.intervalId = global.setInterval(() => {
      if (timerState.secondsLeft > 0) {
        timerState.secondsLeft -= 1;
        updateTimerDisplay();
      } else {
        completeCurrentSession(false);
      }
    }, 1000);
    updateTimerDisplay();
  }

  function pauseTimer() {
    timerState.running = false;
    if (timerState.intervalId) {
      global.clearInterval(timerState.intervalId);
      timerState.intervalId = null;
    }
  }

  function resetTimer() {
    pauseTimer();
    timerState.totalSeconds = MODE_DURATIONS[timerState.mode] || MODE_DURATIONS.focus;
    timerState.secondsLeft = timerState.totalSeconds;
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
    if (streakEl) streakEl.textContent = streakDays + (streakDays === 1 ? " day" : " days");
    if (sessionsEl) sessionsEl.textContent = String(totalSessions);
    if (minutesEl) minutesEl.textContent = totalFocusMinutes + " min";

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

    // Recent focus sessions log
    const logEl = document.getElementById("focus-session-log");
    if (logEl) {
      logEl.innerHTML = "";
      const recentSessions = global.ScholarStore.getFocusSessions().slice(0, 5);
      if (recentSessions.length === 0) {
        logEl.innerHTML =
          '<div class="empty-inline">No completed focus sessions yet. Start the timer to log your first session.</div>';
      } else {
        recentSessions.forEach((s) => {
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
            hour: "numeric",
            minute: "2-digit"
          });
          main.appendChild(t);
          main.appendChild(m);
          row.appendChild(main);
          const pill = document.createElement("span");
          pill.className = "badge badge-completed";
          pill.textContent = "Focus";
          row.appendChild(pill);
          logEl.appendChild(row);
        });
      }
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
    renderProductivitySection
  };
})(window);
