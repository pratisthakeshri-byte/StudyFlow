/* ==========================================================================
   StudyFlow Welcome Intro — Reusable Animated SaaS Introduction Component
   ========================================================================== */

(function (global) {
  "use strict";

  let isDismissed = false;
  let parallaxBound = false;

  function populateLivePreview() {
    const store = global.ScholarStore;
    if (!store) return;

    const stats = store.getStats();
    const totalEl = document.getElementById("wi-stat-total");
    const activeEl = document.getElementById("wi-stat-active");
    const completedEl = document.getElementById("wi-stat-completed");
    const overdueEl = document.getElementById("wi-stat-overdue");
    const pillEl = document.getElementById("wi-preview-completion-pill");
    const pctEl = document.getElementById("wi-preview-progress-pct");
    const barEl = document.getElementById("wi-preview-progress-bar");
    const listEl = document.getElementById("wi-preview-cards");

    if (totalEl) totalEl.textContent = String(stats.total);
    if (activeEl) activeEl.textContent = String(stats.activeNonCompleted);
    if (completedEl) completedEl.textContent = String(stats.completed);
    if (overdueEl) overdueEl.textContent = String(stats.overdue);
    if (pillEl) pillEl.textContent = stats.completionPct + "% Complete";
    if (pctEl) pctEl.textContent = stats.completionPct + "%";
    if (barEl) barEl.style.width = stats.completionPct + "%";

    if (!listEl) return;
    listEl.innerHTML = "";

    const previewItems = store
      .getAssignments()
      .slice()
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
      .slice(0, 3);

    if (previewItems.length === 0) {
      listEl.innerHTML =
        '<div class="wi-preview-empty">Ready for your first assignment. Click Get Started to begin.</div>';
      return;
    }

    previewItems.forEach((item) => {
      const row = document.createElement("div");
      row.className = "wi-preview-task";

      const dotClass =
        item.status === "Completed"
          ? "dot-completed"
          : store.isOverdue(item)
          ? "dot-overdue"
          : store.isDueWithin24Hours(item)
          ? "dot-soon"
          : "dot-upcoming";

      const left = document.createElement("div");
      left.className = "wi-preview-task-left";

      const dot = document.createElement("span");
      dot.className = "wi-task-dot " + dotClass;

      const textWrap = document.createElement("div");
      textWrap.className = "wi-preview-task-text";

      const title = document.createElement("strong");
      title.textContent = item.title;

      const subj = document.createElement("span");
      subj.textContent = item.subject;

      textWrap.appendChild(title);
      textWrap.appendChild(subj);
      left.appendChild(dot);
      left.appendChild(textWrap);

      const badge = document.createElement("span");
      badge.className = "wi-task-badge";
      badge.textContent = store.getEffectiveStatus(item);

      row.appendChild(left);
      row.appendChild(badge);
      listEl.appendChild(row);
    });
  }

  function bindParallax(introEl) {
    if (parallaxBound || !introEl) return;
    parallaxBound = true;

    const prefersReduced =
      global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isFinePointer =
      global.matchMedia && global.matchMedia("(pointer: fine)").matches;
    if (prefersReduced || !isFinePointer) return;

    let rafId = null;
    let targetX = 0;
    let targetY = 0;

    introEl.addEventListener("pointermove", (e) => {
      if (isDismissed) return;
      const rect = introEl.getBoundingClientRect();
      targetX = (e.clientX - rect.left) / rect.width - 0.5;
      targetY = (e.clientY - rect.top) / rect.height - 0.5;

      if (rafId) return;
      rafId = global.requestAnimationFrame(() => {
        rafId = null;
        introEl.querySelectorAll("[data-parallax]").forEach((node) => {
          const depth = Number(node.getAttribute("data-parallax")) || 0;
          const x = (targetX * depth).toFixed(2);
          const y = (targetY * depth).toFixed(2);
          node.style.setProperty("--px", x + "px");
          node.style.setProperty("--py", y + "px");
        });
      });
    });
  }

  function dismiss(immediate = false) {
    if (isDismissed) return;
    isDismissed = true;

    const introEl = document.getElementById("welcome-intro");
    const appShell = document.getElementById("app-shell");
    const authScreen = document.getElementById("auth-screen");

    if (appShell) {
      appShell.classList.remove("app-shell-preenter");
      appShell.classList.add("app-shell-enter");
    }
    if (authScreen && !authScreen.classList.contains("hidden")) {
      authScreen.classList.add("app-shell-enter");
    }

    if (!introEl) return;

    if (immediate) {
      introEl.classList.add("hidden");
      introEl.setAttribute("aria-hidden", "true");
      document.body.classList.remove("intro-active");
      return;
    }

    introEl.classList.add("is-exiting");
    document.body.classList.remove("intro-active");

    global.setTimeout(() => {
      introEl.classList.add("hidden");
      introEl.classList.remove("is-exiting");
      introEl.setAttribute("aria-hidden", "true");
      if (global.ScholarCharts) {
        global.ScholarCharts.renderAllVisibleCharts();
      }
    }, 480);
  }

  function open() {
    const introEl = document.getElementById("welcome-intro");
    const appShell = document.getElementById("app-shell");
    if (!introEl) return;

    isDismissed = false;
    populateLivePreview();
    document.body.classList.add("intro-active");

    if (appShell) {
      appShell.classList.add("app-shell-preenter");
      appShell.classList.remove("app-shell-enter");
    }

    introEl.classList.remove("hidden", "is-exiting");
    introEl.setAttribute("aria-hidden", "false");

    // Restart CSS entrance animation cleanly on replay
    introEl.classList.remove("is-entering");
    void introEl.offsetWidth;
    introEl.classList.add("is-entering");
  }

  function init() {
    const introEl = document.getElementById("welcome-intro");
    const getStartedBtn = document.getElementById("wi-get-started-btn");
    const skipBtn = document.getElementById("wi-skip-btn");

    if (!introEl) return;

    populateLivePreview();
    document.body.classList.add("intro-active");
    introEl.classList.add("is-entering");
    bindParallax(introEl);

    getStartedBtn?.addEventListener("click", () => dismiss(false));
    skipBtn?.addEventListener("click", () => dismiss(false));

    // Allow Escape to skip when intro is open
    document.addEventListener("keydown", (e) => {
      if (!isDismissed && e.key === "Escape") {
        dismiss(false);
      }
    });
  }

  global.ScholarWelcome = {
    init,
    open,
    dismiss,
    isOpen: () => !isDismissed,
    populateLivePreview
  };
})(window);
