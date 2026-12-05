/* ==========================================================================
   StudyFlow Smart Assignment Intelligence — Transparent Urgency & Study Plans
   ========================================================================== */

(function (global) {
  "use strict";

  function formatDurationReason(hoursDiff) {
    const absH = Math.abs(hoursDiff);
    if (hoursDiff < 0) {
      if (absH < 1) return "Overdue by less than 1 hour";
      if (absH < 24) return "Overdue by " + Math.round(absH) + " hour(s)";
      const days = Math.floor(absH / 24);
      return "Overdue by " + days + (days === 1 ? " day" : " days");
    }
    if (hoursDiff <= 1) return "Due within 1 hour";
    if (hoursDiff <= 24) return "Due in " + Math.round(hoursDiff) + " hour(s)";
    const days = Math.ceil(hoursDiff / 24);
    return "Due in " + days + (days === 1 ? " day" : " days");
  }

  function calculateUrgency(assignment, nowMs = Date.now()) {
    if (!assignment || assignment.status === "Completed") {
      return {
        score: 0,
        tier: "completed",
        reasons: ["Completed"]
      };
    }

    const dueMs = new Date(assignment.deadline).getTime();
    const hoursDiff = Number.isFinite(dueMs) ? (dueMs - nowMs) / (1000 * 60 * 60) : 168;
    const reasons = [];
    let score = 0;

    // 1. Deadline proximity / overdue
    if (hoursDiff < 0) {
      score += 65 + Math.min(15, Math.round(Math.abs(hoursDiff) / 6));
      reasons.push(formatDurationReason(hoursDiff));
    } else if (hoursDiff <= 24) {
      score += 58;
      reasons.push(formatDurationReason(hoursDiff));
    } else if (hoursDiff <= 48) {
      score += 46;
      reasons.push(formatDurationReason(hoursDiff));
    } else if (hoursDiff <= 72) {
      score += 36;
      reasons.push(formatDurationReason(hoursDiff));
    } else if (hoursDiff <= 168) {
      score += 24;
      reasons.push(formatDurationReason(hoursDiff));
    } else {
      score += 10;
      reasons.push(formatDurationReason(hoursDiff));
    }

    // 2. Priority weighting
    if (assignment.priority === "High") {
      score += 22;
      reasons.push("Marked High priority");
    } else if (assignment.priority === "Medium") {
      score += 12;
      reasons.push("Medium priority");
    } else {
      score += 4;
    }

    // 3. Status factor
    if (assignment.status === "Pending") {
      score += 6;
      reasons.push("Not started yet");
    } else if (assignment.status === "In Progress") {
      score += 2;
    }

    // 4. Incomplete subtasks factor
    const subtasks = Array.isArray(assignment.subtasks) ? assignment.subtasks : [];
    const remainingSubs = subtasks.filter((s) => !s.done).length;
    if (remainingSubs > 0) {
      score += Math.min(7, remainingSubs * 2);
      reasons.push(remainingSubs + (remainingSubs === 1 ? " subtask left" : " subtasks left"));
    }

    const clamped = Math.min(100, Math.max(1, score));
    const tier = clamped >= 75 ? "critical" : clamped >= 50 ? "high" : clamped >= 30 ? "moderate" : "low";

    return {
      score: clamped,
      tier,
      reasons
    };
  }

  function getRecommendedQueue() {
    const store = global.ScholarStore;
    if (!store) return [];
    const nowMs = Date.now();

    const queue = store
      .getAssignments()
      .filter((a) => a.status !== "Completed")
      .map((a) => {
        const intel = calculateUrgency(a, nowMs);
        return {
          assignment: a,
          score: intel.score,
          tier: intel.tier,
          reasons: intel.reasons
        };
      })
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return new Date(a.assignment.deadline) - new Date(b.assignment.deadline);
      });

    if (typeof store.saveAIRecommendations === "function") {
      store.saveAIRecommendations(
        queue.slice(0, 5).map((q, idx) => ({
          id: "rec_" + q.assignment.id,
          assignment_id: q.assignment.id,
          rank: idx + 1,
          urgency_score: q.score,
          tier: q.tier,
          reasons: q.reasons,
          computed_at: new Date().toISOString()
        }))
      );
    }

    return queue;
  }

  function getWorkloadSummary() {
    const store = global.ScholarStore;
    if (!store) {
      return { overdue: 0, due24h: 0, due3Days: 0, due7Days: 0, totalOpen: 0, estimatedMinutes: 0 };
    }
    const nowMs = Date.now();
    const open = store.getAssignments().filter((a) => a.status !== "Completed");

    let overdue = 0;
    let due24h = 0;
    let due3Days = 0;
    let due7Days = 0;
    let estimatedMinutes = 0;

    open.forEach((a) => {
      const diffHours = (new Date(a.deadline).getTime() - nowMs) / (1000 * 60 * 60);
      if (diffHours < 0) overdue += 1;
      else if (diffHours <= 24) due24h += 1;
      if (diffHours >= 0 && diffHours <= 72) due3Days += 1;
      if (diffHours >= 0 && diffHours <= 168) due7Days += 1;

      const subs = Array.isArray(a.subtasks) ? a.subtasks.filter((s) => !s.done).length : 0;
      const baseMins = a.priority === "High" ? 50 : a.priority === "Medium" ? 35 : 25;
      estimatedMinutes += baseMins + subs * 15;
    });

    return {
      overdue,
      due24h,
      due3Days,
      due7Days,
      totalOpen: open.length,
      estimatedMinutes
    };
  }

  function generateSuggestedDailyPlan(dateKey) {
    const queue = getRecommendedQueue();
    if (queue.length === 0) return [];

    return queue.slice(0, 4).map((entry) => {
      const a = entry.assignment;
      const durationMins = a.priority === "High" ? 50 : a.priority === "Medium" ? 35 : 25;
      const firstOpenSub = Array.isArray(a.subtasks)
        ? a.subtasks.find((s) => !s.done)
        : null;
      return {
        dateKey,
        assignmentId: a.id,
        title: firstOpenSub ? a.title + " — " + firstOpenSub.text : "Focus on: " + a.title,
        subject: a.subject,
        durationMins,
        urgencyScore: entry.score,
        reason: entry.reasons.slice(0, 2).join(" • ")
      };
    });
  }

  global.ScholarIntelligence = {
    calculateUrgency,
    getRecommendedQueue,
    getWorkloadSummary,
    generateSuggestedDailyPlan
  };
})(window);
