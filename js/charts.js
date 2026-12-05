/* ==========================================================================
   StudyFlow Charts — Interactive Chart.js Suite with Theme Sync & Fallbacks
   ========================================================================== */

(function (global) {
  "use strict";

  const instances = {};
  let currentMode = "status";

  function hexToRgba(hex, alpha) {
    const clean = String(hex || "").trim().replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(99, 91, 255, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function getThemeColors() {
    const cs = global.getComputedStyle(document.documentElement);
    const readVar = (name, fallback) => (cs.getPropertyValue(name) || "").trim() || fallback;
    const activeTheme = document.documentElement.getAttribute("data-theme") || "light";
    const isDarkLike = activeTheme === "dark" || activeTheme === "midnight-purple";
    const primary = readVar("--primary", "#635BFF");
    const secondary = readVar("--secondary", "#8B5CF6");
    return {
      primary,
      secondary,
      secondarySoft: hexToRgba(secondary, 0.35),
      text: readVar("--text-secondary", isDarkLike ? "#b4b7d2" : "#565872"),
      title: readVar("--text-primary", isDarkLike ? "#f4f5fb" : "#17172e"),
      surface: readVar("--bg-surface", isDarkLike ? "#15182b" : "#ffffff"),
      grid: isDarkLike ? "rgba(180, 183, 210, 0.12)" : "rgba(23, 23, 46, 0.08)"
    };
  }

  function destroyChart(key) {
    if (instances[key]) {
      instances[key].destroy();
      instances[key] = null;
    }
  }

  function drawFallbackDoughnut(canvas, labels, values, colors, theme, centerText) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.parentElement.clientWidth || 340;
    const height = 240;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const total = values.reduce((a, b) => a + b, 0);
    if (total === 0) return;

    const cx = Math.min(width * 0.34, 120);
    const cy = height / 2;
    const radius = Math.min(cx - 14, 82);
    const inner = radius * 0.62;

    let start = -Math.PI / 2;
    values.forEach((val, idx) => {
      if (val <= 0) return;
      const slice = (val / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, start, start + slice);
      ctx.arc(cx, cy, inner, start + slice, start, true);
      ctx.closePath();
      ctx.fillStyle = colors[idx];
      ctx.fill();
      start += slice;
    });

    ctx.fillStyle = theme.title;
    ctx.font = "bold 19px Plus Jakarta Sans, Inter, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(centerText || String(total), cx, cy - 6);
    ctx.fillStyle = theme.text;
    ctx.font = "11px Inter, sans-serif";
    ctx.fillText(centerText ? "Complete" : "Tasks", cx, cy + 13);

    const lx = cx + radius + 24;
    let ly = cy - ((labels.length - 1) * 24) / 2;
    ctx.textAlign = "left";
    ctx.font = "12px Inter, sans-serif";
    labels.forEach((label, idx) => {
      ctx.fillStyle = colors[idx];
      ctx.beginPath();
      ctx.arc(lx, ly, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = theme.text;
      ctx.fillText(label + " (" + values[idx] + ")", lx + 12, ly + 1);
      ly += 25;
    });
  }

  function drawFallbackBars(canvas, labels, seriesList, theme) {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.parentElement.clientWidth || 360;
    const height = 240;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const maxVal = Math.max(
      1,
      ...seriesList.flatMap((s) => s.data)
    );
    const padL = 28;
    const padR = 12;
    const padT = 26;
    const padB = 34;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const groupW = plotW / Math.max(1, labels.length);
    const barW = Math.max(8, Math.min(20, (groupW - 10) / seriesList.length));

    labels.forEach((label, i) => {
      const gx = padL + i * groupW + (groupW - barW * seriesList.length) / 2;
      seriesList.forEach((s, si) => {
        const val = s.data[i] || 0;
        const bh = (val / maxVal) * plotH;
        ctx.fillStyle = s.color;
        ctx.fillRect(gx + si * (barW + 2), padT + plotH - bh, barW, bh);
      });

      ctx.fillStyle = theme.text;
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(label.slice(0, 8), padL + i * groupW + groupW / 2, height - 12);
    });
  }

  function getStatusDataset(mode) {
    const assignments = global.ScholarStore.getAssignments();
    const stats = global.ScholarStore.getStats();
    const theme = getThemeColors();

    if (mode === "priority") {
      const counts = { High: 0, Medium: 0, Low: 0 };
      assignments.forEach((a) => {
        if (counts[a.priority] !== undefined) counts[a.priority] += 1;
      });
      return {
        labels: ["High", "Medium", "Low"],
        values: [counts.High, counts.Medium, counts.Low],
        colors: ["#EF4444", "#F59E0B", theme.primary]
      };
    }

    const b = stats.chartStatusBreakdown;
    return {
      labels: ["Completed", "In Progress", "Pending", "Overdue"],
      values: [b.Completed, b["In Progress"], b.Pending, b.Overdue],
      colors: ["#10B981", theme.secondary, theme.primary, "#EF4444"]
    };
  }

  function renderStatusChart(mode) {
    if (mode) currentMode = mode;

    const canvas = document.getElementById("assignment-status-chart");
    const emptyEl = document.getElementById("chart-empty-state");
    if (!canvas || !emptyEl) return;

    const dataset = getStatusDataset(currentMode);
    const total = dataset.values.reduce((s, n) => s + n, 0);

    if (total === 0) {
      destroyChart("status");
      canvas.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      return;
    }

    canvas.classList.remove("hidden");
    emptyEl.classList.add("hidden");
    const theme = getThemeColors();
    const stats = global.ScholarStore.getStats();

    if (typeof global.Chart !== "function") {
      drawFallbackDoughnut(
        canvas,
        dataset.labels,
        dataset.values,
        dataset.colors,
        theme,
        currentMode === "status" ? stats.completionPct + "%" : null
      );
      return;
    }

    destroyChart("status");
    instances.status = new global.Chart(canvas, {
      type: currentMode === "priority" ? "bar" : "doughnut",
      data: {
        labels: dataset.labels,
        datasets: [
          {
            label: "Assignments",
            data: dataset.values,
            backgroundColor: dataset.colors,
            borderColor: currentMode === "priority" ? dataset.colors : theme.surface,
            borderWidth: currentMode === "priority" ? 0 : 3,
            borderRadius: currentMode === "priority" ? 8 : 0,
            hoverOffset: currentMode === "priority" ? 0 : 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550 },
        cutout: currentMode === "priority" ? undefined : "66%",
        plugins: {
          legend: {
            display: currentMode !== "priority",
            position: "right",
            labels: {
              color: theme.text,
              usePointStyle: true,
              pointStyle: "circle",
              padding: 14,
              font: { family: "Inter, sans-serif", size: 12, weight: "600" }
            }
          },
          tooltip: { padding: 10, cornerRadius: 8 }
        },
        scales:
          currentMode === "priority"
            ? {
                y: {
                  beginAtZero: true,
                  ticks: { stepSize: 1, color: theme.text },
                  grid: { color: theme.grid }
                },
                x: {
                  ticks: { color: theme.text },
                  grid: { display: false }
                }
              }
            : undefined
      }
    });
  }

  function renderWeeklyChart(canvasId, emptyId, key) {
    const canvas = document.getElementById(canvasId);
    const emptyEl = document.getElementById(emptyId);
    if (!canvas || !emptyEl) return;

    const analytics = global.ScholarStore.getAnalyticsData();
    const days = analytics.weeklyProductivity;
    const hasActivity = days.some((d) => d.completedCount > 0 || d.dueCount > 0);

    if (!hasActivity) {
      destroyChart(key);
      canvas.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      return;
    }

    canvas.classList.remove("hidden");
    emptyEl.classList.add("hidden");

    const labels = days.map((d) => d.label);
    const completedData = days.map((d) => d.completedCount);
    const dueData = days.map((d) => d.dueCount);
    const theme = getThemeColors();

    if (typeof global.Chart !== "function") {
      drawFallbackBars(
        canvas,
        labels,
        [
          { color: theme.primary, data: completedData },
          { color: theme.secondarySoft, data: dueData }
        ],
        theme
      );
      return;
    }

    destroyChart(key);
    instances[key] = new global.Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          {
            label: "Completed",
            data: completedData,
            backgroundColor: theme.primary,
            borderRadius: 6,
            barPercentage: 0.72
          },
          {
            label: "Scheduled Due",
            data: dueData,
            backgroundColor: theme.secondarySoft,
            borderRadius: 6,
            barPercentage: 0.72
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550 },
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: {
              color: theme.text,
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              font: { family: "Inter, sans-serif", size: 12, weight: "600" }
            }
          }
        },
        scales: {
          y: {
            beginAtZero: true,
            ticks: { stepSize: 1, color: theme.text },
            grid: { color: theme.grid }
          },
          x: {
            ticks: { color: theme.text },
            grid: { display: false }
          }
        }
      }
    });
  }

  function renderAnalyticsComparisonChart() {
    const canvas = document.getElementById("analytics-comparison-chart");
    const emptyEl = document.getElementById("analytics-comparison-empty");
    if (!canvas || !emptyEl) return;

    const stats = global.ScholarStore.getStats();
    const b = stats.chartStatusBreakdown;
    const values = [b.Completed, b["In Progress"], b.Pending, b.Overdue];
    const total = values.reduce((s, n) => s + n, 0);

    if (total === 0) {
      destroyChart("analyticsComparison");
      canvas.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      return;
    }

    canvas.classList.remove("hidden");
    emptyEl.classList.add("hidden");
    const theme = getThemeColors();
    const labels = ["Completed", "In Progress", "Pending", "Overdue"];
    const colors = ["#10B981", theme.secondary, theme.primary, "#EF4444"];

    if (typeof global.Chart !== "function") {
      drawFallbackDoughnut(canvas, labels, values, colors, theme, stats.completionPct + "%");
      return;
    }

    destroyChart("analyticsComparison");
    instances.analyticsComparison = new global.Chart(canvas, {
      type: "doughnut",
      data: {
        labels,
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderColor: theme.surface,
            borderWidth: 3,
            hoverOffset: 6
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "66%",
        plugins: {
          legend: {
            position: "right",
            labels: {
              color: theme.text,
              usePointStyle: true,
              pointStyle: "circle",
              padding: 14,
              font: { family: "Inter, sans-serif", size: 12, weight: "600" }
            }
          }
        }
      }
    });
  }

  function renderAnalyticsSubjectChart() {
    const canvas = document.getElementById("analytics-subject-chart");
    const emptyEl = document.getElementById("analytics-subject-empty");
    if (!canvas || !emptyEl) return;

    const { subjectWorkload } = global.ScholarStore.getAnalyticsData();
    if (subjectWorkload.length === 0) {
      destroyChart("analyticsSubject");
      canvas.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      return;
    }

    canvas.classList.remove("hidden");
    emptyEl.classList.add("hidden");
    const theme = getThemeColors();
    const labels = subjectWorkload.map((s) =>
      s.subject.length > 26 ? s.subject.slice(0, 24) + "..." : s.subject
    );
    const completed = subjectWorkload.map((s) => s.completed);
    const active = subjectWorkload.map((s) => s.active);
    const overdue = subjectWorkload.map((s) => s.overdue);

    if (typeof global.Chart !== "function") {
      drawFallbackBars(
        canvas,
        labels,
        [
          { color: "#10B981", data: completed },
          { color: theme.primary, data: active },
          { color: "#EF4444", data: overdue }
        ],
        theme
      );
      return;
    }

    destroyChart("analyticsSubject");
    instances.analyticsSubject = new global.Chart(canvas, {
      type: "bar",
      data: {
        labels,
        datasets: [
          { label: "Completed", data: completed, backgroundColor: "#10B981", borderRadius: 4 },
          { label: "Active", data: active, backgroundColor: theme.primary, borderRadius: 4 },
          { label: "Overdue", data: overdue, backgroundColor: "#EF4444", borderRadius: 4 }
        ]
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        animation: { duration: 550 },
        plugins: {
          legend: {
            position: "top",
            align: "end",
            labels: {
              color: theme.text,
              usePointStyle: true,
              pointStyle: "circle",
              font: { family: "Inter, sans-serif", size: 12, weight: "600" }
            }
          }
        },
        scales: {
          x: {
            stacked: true,
            beginAtZero: true,
            ticks: { stepSize: 1, color: theme.text },
            grid: { color: theme.grid }
          },
          y: {
            stacked: true,
            ticks: { color: theme.text },
            grid: { display: false }
          }
        }
      }
    });
  }

  function renderDashboardCharts() {
    renderStatusChart();
    renderWeeklyChart("weekly-productivity-chart", "weekly-chart-empty-state", "dashboardWeekly");
  }

  function renderAnalyticsCharts() {
    renderAnalyticsComparisonChart();
    renderWeeklyChart("analytics-weekly-chart", "analytics-weekly-empty", "analyticsWeekly");
    renderAnalyticsSubjectChart();
  }

  function renderAllVisibleCharts() {
    renderDashboardCharts();
    renderAnalyticsCharts();
  }

  global.ScholarCharts = {
    renderStatusChart,
    renderDashboardCharts,
    renderAnalyticsCharts,
    renderAllVisibleCharts,
    getMode: () => currentMode
  };
})(window);
