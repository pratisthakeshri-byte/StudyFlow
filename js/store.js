/* ==========================================================================
   ScholarTrack Store — localStorage Data Layer, CRUD & Statistics
   ========================================================================== */

(function (global) {
  "use strict";

  const STORAGE_KEYS = {
    ASSIGNMENTS: "scholartrack_assignments_v1",
    PROFILE: "scholartrack_profile_v1",
    SETTINGS: "scholartrack_settings_v1",
    SESSION: "scholartrack_session_v1",
    INITIALIZED: "scholartrack_initialized_v1"
  };

  const DEFAULT_PROFILE = {
    id: "",
    name: "Alex Morgan",
    email: "alex.morgan@university.edu",
    avatarUrl: "",
    major: "B.S. Computer Science (First Year)"
  };

  const DEFAULT_SETTINGS = {
    theme: "light",
    accentColor: "",
    inAppAlerts: true,
    urgent24h: true,
    browserNotifications: false,
    sidebarCollapsed: false
  };

  function toLocalInputString(date) {
    const pad = (n) => String(n).padStart(2, "0");
    return (
      date.getFullYear() +
      "-" +
      pad(date.getMonth() + 1) +
      "-" +
      pad(date.getDate()) +
      "T" +
      pad(date.getHours()) +
      ":" +
      pad(date.getMinutes())
    );
  }

  function offsetHours(hours, setHour, setMinute) {
    const d = new Date(Date.now() + hours * 3600 * 1000);
    if (typeof setHour === "number") {
      d.setHours(setHour, typeof setMinute === "number" ? setMinute : 59, 0, 0);
    }
    return toLocalInputString(d);
  }

  function createSampleAssignments() {
    const now = Date.now();
    return [
      {
        id: "asgn-" + (now + 1),
        title: "Lab 4: Recursion & Binary Search",
        subject: "Data Structures & Algorithms",
        description:
          "Implement recursive binary search and merge sort in Python. Submit zip file on the campus portal with unit tests.",
        deadline: offsetHours(14),
        priority: "High",
        status: "In Progress",
        createdAt: new Date(now - 3600 * 1000 * 48).toISOString()
      },
      {
        id: "asgn-" + (now + 2),
        title: "Calculus Problem Set #5 (Derivatives)",
        subject: "Differential Calculus",
        description:
          "Complete questions 1–18 from Chapter 3.4 (Chain Rule & Implicit Differentiation). Show all intermediate steps.",
        deadline: offsetHours(-18),
        priority: "High",
        status: "Pending",
        createdAt: new Date(now - 3600 * 1000 * 96).toISOString()
      },
      {
        id: "asgn-" + (now + 3),
        title: "Argumentative Essay Outline & Annotated Sources",
        subject: "Academic Composition",
        description:
          "Draft a 2-page thesis outline with at least 5 peer-reviewed MLA citations from the university library database.",
        deadline: offsetHours(52, 23, 59),
        priority: "Medium",
        status: "Pending",
        createdAt: new Date(now - 3600 * 1000 * 30).toISOString()
      },
      {
        id: "asgn-" + (now + 4),
        title: "Newtonian Mechanics Lab Report",
        subject: "Classical Mechanics",
        description:
          "Plot velocity-time graphs from Friday's air-track experiment and calculate percentage error.",
        deadline: offsetHours(120, 17, 0),
        priority: "Medium",
        status: "In Progress",
        createdAt: new Date(now - 3600 * 1000 * 18).toISOString()
      },
      {
        id: "asgn-" + (now + 5),
        title: "Supply & Demand Equilibrium Quiz Prep",
        subject: "Principles of Microeconomics",
        description:
          "Review lecture slides 4–7 and complete practice worksheet before the weekly quiz.",
        deadline: offsetHours(-48, 23, 59),
        priority: "Low",
        status: "Completed",
        createdAt: new Date(now - 3600 * 1000 * 120).toISOString(),
        completedAt: new Date(now - 3600 * 1000 * 52).toISOString()
      },
      {
        id: "asgn-" + (now + 6),
        title: "Stoichiometry Worksheet & Pre-Lab Safety Check",
        subject: "Organic & General Chemistry",
        description:
          "Balance all 12 chemical equations and pass the online lab safety quiz with 100%.",
        deadline: offsetHours(240, 23, 59),
        priority: "Low",
        status: "Completed",
        createdAt: new Date(now - 3600 * 1000 * 72).toISOString(),
        completedAt: new Date(now - 3600 * 1000 * 12).toISOString()
      }
    ];
  }

  function getNormalizedEmailKey(email) {
    return String(email || DEFAULT_PROFILE.email)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._@-]/g, "_");
  }

  function getActiveUserId() {
    const profile = safeReadJSON(STORAGE_KEYS.PROFILE, DEFAULT_PROFILE);
    return "user_" + getNormalizedEmailKey(profile.email);
  }

  function getScopedKey(baseKey) {
    const profile = safeReadJSON(STORAGE_KEYS.PROFILE, DEFAULT_PROFILE);
    const norm = getNormalizedEmailKey(profile.email);
    if (norm === getNormalizedEmailKey(DEFAULT_PROFILE.email)) {
      return baseKey;
    }
    return baseKey + "__" + norm;
  }

  function safeReadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      console.warn("Failed reading localStorage key:", key, err);
      return fallback;
    }
  }

  function safeWriteJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return { ok: true };
    } catch (err) {
      console.warn("Failed writing localStorage key:", key, err);
      return {
        ok: false,
        error:
          err && err.name === "QuotaExceededError"
            ? "Browser storage limit reached. Try removing large attachments."
            : "Could not save changes to local storage."
      };
    }
  }

  const STUDY_PLAN_KEY = "studyflow_plans_v1";
  const FOCUS_SESSIONS_KEY = "studyflow_focus_sessions_v1";
  const GOALS_KEY = "studyflow_goals_v1";

  const cache = {
    ready: false,
    userId: null,
    assignments: [],
    studyPlans: [],
    focusSessions: [],
    goals: { dailyTargetSessions: 2, weeklyTargetAssignments: 4 },
    notifications: [],
    aiRecommendations: []
  };

  let readyPromise = null;

  function hasIndexedDBAdapter() {
    return Boolean(
      global.StudyFlowDB &&
        global.StudyFlowDB.adapter &&
        typeof global.indexedDB !== "undefined"
    );
  }

  function deriveSubjectsForUser(userId, assignments) {
    const map = new Map();
    assignments.forEach((a) => {
      const name = String(a.subject || "General").trim();
      if (!name || map.has(name)) return;
      map.set(name, {
        id: "subj_" + userId + "_" + name.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
        user_id: userId,
        name
      });
    });
    return Array.from(map.values());
  }

  function splitAttachmentsForDB(userId, assignments) {
    const attachmentRows = [];
    const cleanAssignments = assignments.map((a) => {
      const atts = Array.isArray(a.attachments) ? a.attachments : [];
      atts.forEach((att) => {
        attachmentRows.push({
          ...att,
          assignment_id: a.id,
          user_id: userId
        });
      });
      return {
        ...a,
        user_id: userId,
        attachments: undefined
      };
    });
    return { cleanAssignments, attachmentRows };
  }

  function mergeAttachmentsFromDB(assignments, attachmentRows) {
    const byAssign = new Map();
    (attachmentRows || []).forEach((att) => {
      if (!byAssign.has(att.assignment_id)) byAssign.set(att.assignment_id, []);
      byAssign.get(att.assignment_id).push(att);
    });
    return (assignments || []).map((a) => ({
      ...a,
      attachments: byAssign.get(a.id) || (Array.isArray(a.attachments) ? a.attachments : [])
    }));
  }

  function hydrateCacheFromLocalFallback() {
    cache.userId = getActiveUserId();
    const rawAssignments = safeReadJSON(getScopedKey(STORAGE_KEYS.ASSIGNMENTS), []);
    cache.assignments = Array.isArray(rawAssignments) ? rawAssignments : [];
    const rawPlans = safeReadJSON(getScopedKey(STUDY_PLAN_KEY), []);
    cache.studyPlans = Array.isArray(rawPlans) ? rawPlans : [];
    const rawSessions = safeReadJSON(getScopedKey(FOCUS_SESSIONS_KEY), []);
    cache.focusSessions = Array.isArray(rawSessions) ? rawSessions : [];
    cache.goals = {
      dailyTargetSessions: 2,
      weeklyTargetAssignments: 4,
      ...safeReadJSON(getScopedKey(GOALS_KEY), {})
    };
    cache.notifications = [];
    cache.aiRecommendations = [];
    cache.ready = true;
  }

  function persistWorkspaceToIndexedDB(userId) {
    if (!hasIndexedDBAdapter()) return Promise.resolve({ ok: true });
    const adapter = global.StudyFlowDB.adapter;
    const { cleanAssignments, attachmentRows } = splitAttachmentsForDB(userId, cache.assignments);
    const subjects = deriveSubjectsForUser(userId, cache.assignments);
    const profile = getProfile();

    return Promise.all([
      adapter.saveUser({ id: userId, ...profile, updated_at: new Date().toISOString() }),
      adapter.syncSubjects(userId, subjects),
      adapter.syncAssignments(userId, cleanAssignments),
      adapter.syncAttachments(userId, attachmentRows),
      adapter.syncStudyPlans(userId, cache.studyPlans),
      adapter.syncStudySessions(userId, cache.focusSessions),
      adapter.syncNotifications(userId, cache.notifications),
      adapter.syncAIRecommendations(userId, cache.aiRecommendations),
      adapter.saveGoals(userId, cache.goals)
    ])
      .then(() => ({ ok: true }))
      .catch((err) => {
        console.warn("IndexedDB workspace sync warning:", err);
        return { ok: false, error: "Could not persist changes to IndexedDB." };
      });
  }

  async function hydrateFromIndexedDB() {
    hydrateCacheFromLocalFallback();
    if (!hasIndexedDBAdapter()) return cache;

    const userId = getActiveUserId();
    const adapter = global.StudyFlowDB.adapter;
    await adapter.init();
    const ws = await adapter.loadWorkspace(userId);

    const hasIDBData =
      (ws.assignments && ws.assignments.length > 0) ||
      (ws.studyPlans && ws.studyPlans.length > 0) ||
      (ws.studySessions && ws.studySessions.length > 0) ||
      Boolean(ws.user);

    if (hasIDBData) {
      cache.userId = userId;
      cache.assignments = mergeAttachmentsFromDB(ws.assignments, ws.attachments);
      cache.studyPlans = Array.isArray(ws.studyPlans) ? ws.studyPlans : [];
      cache.focusSessions = Array.isArray(ws.studySessions) ? ws.studySessions : [];
      cache.notifications = Array.isArray(ws.notifications) ? ws.notifications : [];
      cache.aiRecommendations = Array.isArray(ws.aiRecommendations) ? ws.aiRecommendations : [];
      if (ws.goals) {
        cache.goals = {
          dailyTargetSessions: ws.goals.dailyTargetSessions || 2,
          weeklyTargetAssignments: ws.goals.weeklyTargetAssignments || 4
        };
      }
      // Remove legacy large assignment/session payloads from localStorage once safely in IndexedDB
      try {
        localStorage.removeItem(getScopedKey(STORAGE_KEYS.ASSIGNMENTS));
        localStorage.removeItem(getScopedKey(STUDY_PLAN_KEY));
        localStorage.removeItem(getScopedKey(FOCUS_SESSIONS_KEY));
        localStorage.removeItem(getScopedKey(GOALS_KEY));
      } catch {
        // Ignore cleanup errors
      }
    } else {
      // First-time migration from localStorage -> IndexedDB
      await persistWorkspaceToIndexedDB(userId);
      try {
        localStorage.removeItem(getScopedKey(STORAGE_KEYS.ASSIGNMENTS));
        localStorage.removeItem(getScopedKey(STUDY_PLAN_KEY));
        localStorage.removeItem(getScopedKey(FOCUS_SESSIONS_KEY));
        localStorage.removeItem(getScopedKey(GOALS_KEY));
      } catch {
        // Ignore
      }
    }

    cache.ready = true;
    return cache;
  }

  function ready() {
    if (!readyPromise) {
      readyPromise = hydrateFromIndexedDB();
    }
    return readyPromise;
  }

  function initStore() {
    const initialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);
    if (!initialized) {
      safeWriteJSON(STORAGE_KEYS.ASSIGNMENTS, createSampleAssignments());
      safeWriteJSON(STORAGE_KEYS.PROFILE, DEFAULT_PROFILE);
      safeWriteJSON(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
      safeWriteJSON(STORAGE_KEYS.SESSION, { loggedIn: true });
      localStorage.setItem(STORAGE_KEYS.INITIALIZED, "true");
    }
    hydrateCacheFromLocalFallback();
  }

  function getAssignments() {
    return Array.isArray(cache.assignments) ? cache.assignments : [];
  }

  const MAX_HISTORY = 50;
  const historyStack = {
    past: [],
    future: []
  };

  function cloneAssignments(list) {
    return JSON.parse(JSON.stringify(Array.isArray(list) ? list : []));
  }

  function recordHistory(previousList, label, undoMessage, redoMessage) {
    historyStack.past.push({
      snapshot: cloneAssignments(previousList),
      label,
      undoMessage,
      redoMessage
    });
    if (historyStack.past.length > MAX_HISTORY) {
      historyStack.past.shift();
    }
    historyStack.future = [];
  }

  function clearUndoHistory() {
    historyStack.past = [];
    historyStack.future = [];
  }

  function getSupabaseSessionUserId() {
    const sess = global.ScholarSupabase && global.ScholarSupabase.getSession && global.ScholarSupabase.getSession();
    return sess && sess.user && sess.user.id ? sess.user.id : null;
  }

  function saveAssignments(list) {
    cache.assignments = Array.isArray(list) ? list : [];
    const supaUserId = getSupabaseSessionUserId();
    if (supaUserId && global.ScholarSupabase) {
      global.ScholarSupabase.syncAssignments(supaUserId, cache.assignments);
    }
    if (hasIndexedDBAdapter()) {
      const userId = getActiveUserId();
      const { cleanAssignments, attachmentRows } = splitAttachmentsForDB(userId, cache.assignments);
      const subjects = deriveSubjectsForUser(userId, cache.assignments);
      const adapter = global.StudyFlowDB.adapter;
      adapter.syncAssignments(userId, cleanAssignments);
      adapter.syncAttachments(userId, attachmentRows);
      adapter.syncSubjects(userId, subjects);
      return { ok: true };
    }
    return safeWriteJSON(getScopedKey(STORAGE_KEYS.ASSIGNMENTS), cache.assignments);
  }

  function canUndo() {
    return historyStack.past.length > 0;
  }

  function canRedo() {
    return historyStack.future.length > 0;
  }

  function getHistoryInfo() {
    const nextUndo = historyStack.past[historyStack.past.length - 1] || null;
    const nextRedo = historyStack.future[historyStack.future.length - 1] || null;
    return {
      canUndo: canUndo(),
      canRedo: canRedo(),
      undoLabel: nextUndo ? nextUndo.label : null,
      redoLabel: nextRedo ? nextRedo.label : null
    };
  }

  function undo() {
    if (!canUndo()) return null;
    const entry = historyStack.past.pop();
    const current = getAssignments();
    historyStack.future.push({
      snapshot: cloneAssignments(current),
      label: entry.label,
      undoMessage: entry.undoMessage,
      redoMessage: entry.redoMessage
    });
    saveAssignments(cloneAssignments(entry.snapshot));
    return {
      ok: true,
      label: entry.label,
      message: entry.undoMessage || "Changes undone"
    };
  }

  function redo() {
    if (!canRedo()) return null;
    const entry = historyStack.future.pop();
    const current = getAssignments();
    historyStack.past.push({
      snapshot: cloneAssignments(current),
      label: entry.label,
      undoMessage: entry.undoMessage,
      redoMessage: entry.redoMessage
    });
    saveAssignments(cloneAssignments(entry.snapshot));
    return {
      ok: true,
      label: entry.label,
      message: entry.redoMessage || "Changes restored"
    };
  }

  function normalizeSubtasks(subtasks) {
    if (!Array.isArray(subtasks)) return [];
    return subtasks
      .filter((s) => s && String(s.text || "").trim())
      .map((s) => ({
        id: s.id || "sub-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        text: String(s.text).trim(),
        done: Boolean(s.done)
      }));
  }

  function normalizeRecurrence(rec) {
    if (!rec || !rec.enabled) {
      return {
        enabled: false,
        interval: "weekly",
        everyDays: 7,
        endDate: null,
        seriesId: null,
        spawnedNext: false
      };
    }
    const validIntervals = ["daily", "weekly", "biweekly", "monthly", "custom"];
    const interval = validIntervals.includes(rec.interval) ? rec.interval : "weekly";
    const defaultDays =
      interval === "daily" ? 1 : interval === "weekly" ? 7 : interval === "biweekly" ? 14 : 30;
    const everyDays =
      interval === "custom"
        ? Math.max(1, Math.min(365, parseInt(rec.everyDays, 10) || 7))
        : defaultDays;
    const endDate =
      rec.endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(rec.endDate).trim())
        ? String(rec.endDate).trim()
        : null;
    const seriesId =
      rec.seriesId || "series-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);

    return {
      enabled: true,
      interval,
      everyDays,
      endDate,
      seriesId,
      spawnedNext: Boolean(rec.spawnedNext)
    };
  }

  function computeNextOccurrenceDeadline(deadlineStr, recurrence) {
    const rec = normalizeRecurrence(recurrence);
    if (!rec.enabled) return null;
    const base = new Date(deadlineStr);
    if (Number.isNaN(base.getTime())) return null;

    const next = new Date(base.getTime());
    if (rec.interval === "daily") {
      next.setDate(next.getDate() + 1);
    } else if (rec.interval === "weekly") {
      next.setDate(next.getDate() + 7);
    } else if (rec.interval === "biweekly") {
      next.setDate(next.getDate() + 14);
    } else if (rec.interval === "monthly") {
      next.setMonth(next.getMonth() + 1);
    } else {
      next.setDate(next.getDate() + rec.everyDays);
    }

    if (rec.endDate) {
      const endCutoff = new Date(rec.endDate + "T23:59:59").getTime();
      if (Number.isFinite(endCutoff) && next.getTime() > endCutoff) {
        return null;
      }
    }
    return toLocalInputString(next);
  }

  function buildNextRecurringAssignment(completedItem, existingList, nowIso) {
    const rec = normalizeRecurrence(completedItem.recurrence);
    if (!rec.enabled || rec.spawnedNext) return null;

    const nextDeadline = computeNextOccurrenceDeadline(completedItem.deadline, rec);
    if (!nextDeadline) return null;

    const duplicate = existingList.some(
      (a) =>
        a.recurrence &&
        a.recurrence.seriesId === rec.seriesId &&
        String(a.deadline) === String(nextDeadline)
    );
    if (duplicate) return null;

    const resetSubs = (Array.isArray(completedItem.subtasks) ? completedItem.subtasks : []).map(
      (s, idx) => ({
        id: "sub-" + Date.now() + "-" + idx + "-" + Math.random().toString(36).slice(2, 5),
        text: s.text,
        done: false
      })
    );

    return {
      id: "asgn-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      title: completedItem.title,
      subject: completedItem.subject,
      description: completedItem.description || "",
      deadline: nextDeadline,
      priority: completedItem.priority,
      status: "Pending",
      subtasks: resetSubs,
      recurrence: {
        ...rec,
        spawnedNext: false
      },
      attachments: [],
      createdAt: nowIso,
      completedAt: null
    };
  }

  function addAssignment(data) {
    const list = getAssignments();
    recordHistory(
      list,
      "Add assignment",
      "Added assignment undone",
      "Assignment restored"
    );
    const nowIso = new Date().toISOString();
    const item = {
      id: "asgn-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      title: data.title.trim(),
      subject: data.subject.trim(),
      description: (data.description || "").trim(),
      deadline: data.deadline,
      priority: data.priority,
      status: data.status,
      subtasks: normalizeSubtasks(data.subtasks),
      recurrence: normalizeRecurrence(data.recurrence),
      attachments: Array.isArray(data.attachments) ? data.attachments : [],
      createdAt: nowIso,
      completedAt: data.status === "Completed" ? nowIso : null
    };
    list.unshift(item);
    const writeRes = saveAssignments(list);
    if (!writeRes.ok) {
      historyStack.past.pop();
      return { error: writeRes.error };
    }
    return item;
  }

  function updateAssignment(id, updates) {
    const list = getAssignments();
    const idx = list.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    const prev = list[idx];

    const keys = Object.keys(updates);
    let label = "Edit assignment";
    let undoMessage = "Assignment changes undone";
    let redoMessage = "Assignment edits restored";
    if (keys.length === 1 && keys[0] === "status") {
      label = "Change status";
      undoMessage = 'Status reverted to "' + prev.status + '"';
      redoMessage = 'Status changed back to "' + updates.status + '"';
    } else if (keys.length === 1 && keys[0] === "priority") {
      label = "Change priority";
      undoMessage = 'Priority reverted to "' + prev.priority + '"';
      redoMessage = 'Priority changed back to "' + updates.priority + '"';
    }

    recordHistory(list, label, undoMessage, redoMessage);

    const nowIso = new Date().toISOString();
    const becomingCompleted = updates.status === "Completed" && prev.status !== "Completed";
    let completedAt = prev.completedAt || null;
    if (becomingCompleted) {
      completedAt = nowIso;
    } else if (updates.status && updates.status !== "Completed") {
      completedAt = null;
    }

    const nextRecurrence =
      updates.recurrence !== undefined
        ? normalizeRecurrence(updates.recurrence)
        : normalizeRecurrence(prev.recurrence);

    const nextItem = {
      ...prev,
      ...updates,
      subtasks:
        updates.subtasks !== undefined
          ? normalizeSubtasks(updates.subtasks)
          : Array.isArray(prev.subtasks)
          ? prev.subtasks
          : [],
      recurrence: nextRecurrence,
      attachments:
        updates.attachments !== undefined
          ? updates.attachments
          : Array.isArray(prev.attachments)
          ? prev.attachments
          : [],
      completedAt,
      updatedAt: nowIso
    };

    let spawnedNextItem = null;
    if (becomingCompleted && nextItem.recurrence.enabled && !nextItem.recurrence.spawnedNext) {
      spawnedNextItem = buildNextRecurringAssignment(nextItem, list, nowIso);
      if (spawnedNextItem) {
        nextItem.recurrence = { ...nextItem.recurrence, spawnedNext: true };
      }
    }

    list[idx] = nextItem;
    if (spawnedNextItem) {
      list.unshift(spawnedNextItem);
    }

    const writeRes = saveAssignments(list);
    if (!writeRes.ok) {
      historyStack.past.pop();
      return { error: writeRes.error };
    }
    return { ...nextItem, spawnedNextItem };
  }

  function deleteAssignment(id) {
    const list = getAssignments();
    const target = list.find((a) => a.id === id);
    if (!target) return list;
    recordHistory(
      list,
      "Delete assignment",
      "Assignment restored",
      'Deleted "' + target.title + '"'
    );
    const cloudPaths = (Array.isArray(target.attachments) ? target.attachments : [])
      .map((att) => att && att.storagePath)
      .filter(Boolean);
    if (cloudPaths.length > 0 && global.ScholarSupabase?.deleteAttachmentFiles) {
      global.ScholarSupabase.deleteAttachmentFiles(cloudPaths);
    }
    const filtered = list.filter((a) => a.id !== id);
    saveAssignments(filtered);
    return filtered;
  }

  function bulkUpdateStatus(ids, nextStatus) {
    const idSet = new Set(Array.isArray(ids) ? ids : []);
    if (idSet.size === 0 || !["Pending", "In Progress", "Completed"].includes(nextStatus)) {
      return { updatedCount: 0, spawnedCount: 0 };
    }
    const list = getAssignments();
    const matched = list.filter((a) => idSet.has(a.id));
    if (matched.length === 0) return { updatedCount: 0, spawnedCount: 0 };

    recordHistory(
      list,
      "Bulk status update",
      "Reverted status of " + matched.length + " assignment(s)",
      'Marked ' + matched.length + ' assignment(s) as "' + nextStatus + '"'
    );

    const nowIso = new Date().toISOString();
    let updatedCount = 0;
    const spawned = [];

    const nextList = list.map((item) => {
      if (!idSet.has(item.id)) return item;
      updatedCount += 1;
      const becomingCompleted = nextStatus === "Completed" && item.status !== "Completed";
      const nextRec = normalizeRecurrence(item.recurrence);
      const updated = {
        ...item,
        status: nextStatus,
        recurrence: nextRec,
        completedAt: becomingCompleted
          ? nowIso
          : nextStatus === "Completed"
          ? item.completedAt || nowIso
          : null,
        updatedAt: nowIso
      };
      if (becomingCompleted && updated.recurrence.enabled && !updated.recurrence.spawnedNext) {
        const nextOcc = buildNextRecurringAssignment(updated, list.concat(spawned), nowIso);
        if (nextOcc) {
          updated.recurrence = { ...updated.recurrence, spawnedNext: true };
          spawned.push(nextOcc);
        }
      }
      return updated;
    });

    spawned.forEach((occ) => nextList.unshift(occ));
    saveAssignments(nextList);
    return { updatedCount, spawnedCount: spawned.length };
  }

  function bulkDeleteAssignments(ids) {
    const idSet = new Set(Array.isArray(ids) ? ids : []);
    if (idSet.size === 0) return { deletedCount: 0 };
    const list = getAssignments();
    const toDelete = list.filter((a) => idSet.has(a.id));
    if (toDelete.length === 0) return { deletedCount: 0 };

    recordHistory(
      list,
      "Bulk delete",
      "Restored " + toDelete.length + " deleted assignment(s)",
      "Deleted " + toDelete.length + " assignment(s)"
    );

    const cloudPaths = [];
    toDelete.forEach((item) => {
      (Array.isArray(item.attachments) ? item.attachments : []).forEach((att) => {
        if (att && att.storagePath) cloudPaths.push(att.storagePath);
      });
    });
    if (cloudPaths.length > 0 && global.ScholarSupabase?.deleteAttachmentFiles) {
      global.ScholarSupabase.deleteAttachmentFiles(cloudPaths);
    }

    const remaining = list.filter((a) => !idSet.has(a.id));
    saveAssignments(remaining);
    return { deletedCount: toDelete.length };
  }

  function clearAllAssignments() {
    const list = getAssignments();
    if (list.length === 0) return;
    recordHistory(
      list,
      "Clear assignments",
      "All assignments restored",
      "Cleared all assignments"
    );
    saveAssignments([]);
  }

  function loadSampleData() {
    const list = getAssignments();
    recordHistory(
      list,
      "Load sample data",
      "Previous assignments restored",
      "Sample assignments restored"
    );
    const samples = createSampleAssignments();
    saveAssignments(samples);
    return samples;
  }

  function getAssignmentById(id) {
    return getAssignments().find((a) => a.id === id) || null;
  }

  function isOverdue(assignment, nowMs = Date.now()) {
    if (!assignment || assignment.status === "Completed") return false;
    const due = new Date(assignment.deadline).getTime();
    return Number.isFinite(due) && due < nowMs;
  }

  function isDueWithin24Hours(assignment, nowMs = Date.now()) {
    if (!assignment || assignment.status === "Completed") return false;
    const due = new Date(assignment.deadline).getTime();
    if (!Number.isFinite(due)) return false;
    const diff = due - nowMs;
    return diff >= 0 && diff <= 24 * 60 * 60 * 1000;
  }

  function isDueWithinDays(assignment, days = 7, nowMs = Date.now()) {
    if (!assignment || assignment.status === "Completed") return false;
    const due = new Date(assignment.deadline).getTime();
    if (!Number.isFinite(due)) return false;
    const diff = due - nowMs;
    return diff >= 0 && diff <= days * 24 * 60 * 60 * 1000;
  }

  function getEffectiveStatus(assignment, nowMs = Date.now()) {
    if (isOverdue(assignment, nowMs)) return "Overdue";
    return assignment.status;
  }

  function getStats() {
    const list = getAssignments();
    const nowMs = Date.now();

    let pending = 0;
    let inProgress = 0;
    let completed = 0;
    let overdue = 0;
    let dueSoon24h = 0;

    list.forEach((a) => {
      if (a.status === "Completed") {
        completed += 1;
      } else {
        if (isOverdue(a, nowMs)) {
          overdue += 1;
        }
        if (a.status === "In Progress") {
          inProgress += 1;
        } else {
          pending += 1;
        }
        if (isDueWithin24Hours(a, nowMs)) {
          dueSoon24h += 1;
        }
      }
    });

    const total = list.length;
    const activeNonCompleted = total - completed;
    const completionPct = total === 0 ? 0 : Math.round((completed / total) * 100);

    // For chart segments that sum cleanly to total:
    // Completed, In Progress (not overdue), Pending (not overdue), Overdue
    let chartPending = 0;
    let chartInProgress = 0;
    let chartCompleted = 0;
    let chartOverdue = 0;

    list.forEach((a) => {
      if (a.status === "Completed") {
        chartCompleted += 1;
      } else if (isOverdue(a, nowMs)) {
        chartOverdue += 1;
      } else if (a.status === "In Progress") {
        chartInProgress += 1;
      } else {
        chartPending += 1;
      }
    });

    return {
      total,
      pending,
      inProgress,
      activeNonCompleted,
      completed,
      overdue,
      dueSoon24h,
      completionPct,
      chartStatusBreakdown: {
        Completed: chartCompleted,
        "In Progress": chartInProgress,
        Pending: chartPending,
        Overdue: chartOverdue
      }
    };
  }

  function getUniqueSubjects() {
    const subjects = new Set();
    getAssignments().forEach((a) => {
      if (a.subject) subjects.add(a.subject);
    });
    return Array.from(subjects).sort((a, b) => a.localeCompare(b));
  }

  function filterAndSortAssignments({
    search = "",
    subject = "all",
    priority = "all",
    status = "all",
    deadline = "all",
    sort = "deadline-asc"
  } = {}) {
    const nowMs = Date.now();
    const todayKey = toDayKey(new Date(nowMs));
    const q = search.trim().toLowerCase();

    let result = getAssignments().filter((a) => {
      if (q) {
        const matchTitle = a.title.toLowerCase().includes(q);
        const matchSubject = a.subject.toLowerCase().includes(q);
        if (!matchTitle && !matchSubject) return false;
      }
      if (subject !== "all" && a.subject !== subject) return false;
      if (priority !== "all" && a.priority !== priority) return false;

      if (status !== "all") {
        if (status === "Overdue") {
          if (!isOverdue(a, nowMs)) return false;
        } else if (a.status !== status) {
          return false;
        }
      }

      if (deadline !== "all") {
        if (deadline === "overdue") {
          if (!isOverdue(a, nowMs)) return false;
        } else if (deadline === "today") {
          if (a.status === "Completed") return false;
          const d = new Date(a.deadline);
          if (Number.isNaN(d.getTime()) || toDayKey(d) !== todayKey) return false;
        } else if (deadline === "week") {
          if (!isDueWithinDays(a, 7, nowMs)) return false;
        } else if (deadline === "upcoming") {
          if (a.status === "Completed") return false;
          const dueMs = new Date(a.deadline).getTime();
          if (!Number.isFinite(dueMs) || dueMs < nowMs) return false;
        }
      }
      return true;
    });

    const priorityRank = { High: 3, Medium: 2, Low: 1 };

    result.sort((a, b) => {
      if (sort === "deadline-asc") {
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sort === "deadline-desc") {
        return new Date(b.deadline).getTime() - new Date(a.deadline).getTime();
      }
      if (sort === "priority-desc") {
        const diff = (priorityRank[b.priority] || 0) - (priorityRank[a.priority] || 0);
        if (diff !== 0) return diff;
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sort === "priority-asc") {
        const diff = (priorityRank[a.priority] || 0) - (priorityRank[b.priority] || 0);
        if (diff !== 0) return diff;
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      }
      if (sort === "recent-desc") {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (sort === "created-asc") {
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return 0;
    });

    return result;
  }

  function getProfile() {
    return { ...DEFAULT_PROFILE, ...safeReadJSON(STORAGE_KEYS.PROFILE, DEFAULT_PROFILE) };
  }

  function saveProfile(profile) {
    const prev = getProfile();
    const updated = { ...prev, ...profile };
    const emailChanged =
      getNormalizedEmailKey(prev.email) !== getNormalizedEmailKey(updated.email);
    safeWriteJSON(STORAGE_KEYS.PROFILE, updated);
    if (emailChanged) {
      clearUndoHistory();
      hydrateCacheFromLocalFallback();
      readyPromise = hydrateFromIndexedDB();
    } else if (hasIndexedDBAdapter()) {
      global.StudyFlowDB.adapter.saveUser({
        id: getActiveUserId(),
        ...updated,
        updated_at: new Date().toISOString()
      });
    }
    const supaUserId = getSupabaseSessionUserId();
    if (supaUserId && global.ScholarSupabase) {
      global.ScholarSupabase.upsertProfile(supaUserId, updated, getSettings());
    }
    return updated;
  }

  function getSettings() {
    const key = getScopedKey(STORAGE_KEYS.SETTINGS);
    return { ...DEFAULT_SETTINGS, ...safeReadJSON(key, DEFAULT_SETTINGS) };
  }

  function saveSettings(settings) {
    const updated = { ...getSettings(), ...settings };
    safeWriteJSON(getScopedKey(STORAGE_KEYS.SETTINGS), updated);
    const supaUserId = getSupabaseSessionUserId();
    if (supaUserId && global.ScholarSupabase) {
      global.ScholarSupabase.upsertProfile(supaUserId, getProfile(), updated);
    }
    return updated;
  }

  function getSession() {
    return safeReadJSON(STORAGE_KEYS.SESSION, { loggedIn: true });
  }

  function setLoggedIn(loggedIn) {
    safeWriteJSON(STORAGE_KEYS.SESSION, { loggedIn: Boolean(loggedIn) });
  }

  /* Subtasks & Attachments Helpers */
  function toggleSubtask(assignmentId, subtaskId) {
    const item = getAssignmentById(assignmentId);
    if (!item || !Array.isArray(item.subtasks)) return null;
    const nextSubs = item.subtasks.map((s) =>
      s.id === subtaskId ? { ...s, done: !s.done } : s
    );
    return updateAssignment(assignmentId, { subtasks: nextSubs });
  }

  function addAttachmentToAssignment(assignmentId, attachment) {
    const item = getAssignmentById(assignmentId);
    if (!item) return null;
    const existing = Array.isArray(item.attachments) ? item.attachments : [];
    const next = [...existing, attachment];
    return updateAssignment(assignmentId, { attachments: next });
  }

  function removeAttachmentFromAssignment(assignmentId, attachmentId) {
    const item = getAssignmentById(assignmentId);
    if (!item) return null;
    const existing = Array.isArray(item.attachments) ? item.attachments : [];
    const target = existing.find((f) => f.id === attachmentId);
    if (target && target.storagePath && global.ScholarFiles?.removeAttachmentFromStorage) {
      global.ScholarFiles.removeAttachmentFromStorage(target);
    }
    const next = existing.filter((f) => f.id !== attachmentId);
    return updateAssignment(assignmentId, { attachments: next });
  }

  /* Study Planner CRUD */
  function getStudyPlans() {
    return Array.isArray(cache.studyPlans) ? cache.studyPlans : [];
  }

  function saveStudyPlans(list) {
    cache.studyPlans = Array.isArray(list) ? list : [];
    const supaUserId = getSupabaseSessionUserId();
    if (supaUserId && global.ScholarSupabase) {
      global.ScholarSupabase.syncStudyPlans(supaUserId, cache.studyPlans);
    }
    if (hasIndexedDBAdapter()) {
      global.StudyFlowDB.adapter.syncStudyPlans(getActiveUserId(), cache.studyPlans);
      return { ok: true };
    }
    return safeWriteJSON(getScopedKey(STUDY_PLAN_KEY), cache.studyPlans);
  }

  function addStudyPlanItem(data) {
    const list = getStudyPlans().slice();
    const item = {
      id: "plan-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      user_id: getActiveUserId(),
      dateKey: data.dateKey,
      assignmentId: data.assignmentId || "",
      title: String(data.title || "").trim(),
      subject: String(data.subject || "").trim(),
      durationMins: Math.max(5, Math.min(480, Number(data.durationMins) || 30)),
      completed: Boolean(data.completed),
      createdAt: new Date().toISOString()
    };
    list.push(item);
    saveStudyPlans(list);
    return item;
  }

  function updateStudyPlanItem(id, updates) {
    const list = getStudyPlans().slice();
    const idx = list.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates };
    saveStudyPlans(list);
    return list[idx];
  }

  function deleteStudyPlanItem(id) {
    const list = getStudyPlans().filter((p) => p.id !== id);
    saveStudyPlans(list);
    return list;
  }

  function getStudyPlanForDate(dateKey) {
    return getStudyPlans().filter((p) => p.dateKey === dateKey);
  }

  /* Focus Timer & Productivity Goals / Streaks / Badges */
  function deduplicateSessionsList(list) {
    const map = new Map();
    (Array.isArray(list) ? list : []).forEach((s) => {
      if (!s || !s.id) return;
      map.set(String(s.id), s);
    });
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
    );
  }

  function getFocusSessions() {
    const activeLocalId = getActiveUserId();
    const supaUserId = getSupabaseSessionUserId();
    const raw = Array.isArray(cache.focusSessions) ? cache.focusSessions : [];
    const scoped = raw.filter(
      (s) => s && (!s.user_id || s.user_id === activeLocalId || (supaUserId && s.user_id === supaUserId))
    );
    return deduplicateSessionsList(scoped);
  }

  function persistLocalFocusSessions(list) {
    if (hasIndexedDBAdapter()) {
      global.StudyFlowDB.adapter.syncStudySessions(getActiveUserId(), list);
      return { ok: true };
    }
    return safeWriteJSON(getScopedKey(FOCUS_SESSIONS_KEY), list);
  }

  function saveFocusSessions(list) {
    cache.focusSessions = deduplicateSessionsList(list);
    const supaUserId = getSupabaseSessionUserId();
    let syncPromise = Promise.resolve({ ok: true });

    if (supaUserId && global.ScholarSupabase) {
      syncPromise = global.ScholarSupabase.syncStudySessions(supaUserId, cache.focusSessions).then(
        (res) => {
          if (res && res.ok) {
            cache.focusSessions = cache.focusSessions.map((s) => ({ ...s, syncPending: false }));
            persistLocalFocusSessions(cache.focusSessions);
          }
          return res || { ok: false, error: "Could not sync study sessions." };
        }
      );
    }

    const localRes = persistLocalFocusSessions(cache.focusSessions);
    return { ...localRes, syncPromise };
  }

  function recordFocusSession({
    id = "",
    assignmentId = "",
    subject = "General Study",
    durationMins = 25,
    mode = "focus",
    completedAt = ""
  } = {}) {
    const cleanDuration = Math.max(1, Math.round(Number(durationMins) || 25));
    const list = getFocusSessions().slice();
    const sessionId =
      String(id || "").trim() ||
      "sess-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);

    const existing = list.find((s) => String(s.id) === sessionId);
    if (existing) {
      return {
        ...existing,
        duplicate: true,
        syncPromise: Promise.resolve({ ok: true })
      };
    }

    const supaUserId = getSupabaseSessionUserId();
    const entry = {
      id: sessionId,
      user_id: supaUserId || getActiveUserId(),
      assignmentId: assignmentId || "",
      subject: String(subject || "General Study").trim() || "General Study",
      durationMins: cleanDuration,
      mode: mode || "focus",
      completedAt: completedAt || new Date().toISOString(),
      syncPending: Boolean(supaUserId)
    };
    list.unshift(entry);
    const saveRes = saveFocusSessions(list);
    return {
      ...entry,
      duplicate: false,
      syncPromise: saveRes.syncPromise
    };
  }

  async function retryFocusSessionSync() {
    const supaUserId = getSupabaseSessionUserId();
    if (!supaUserId || !global.ScholarSupabase) return { ok: true };
    const list = getFocusSessions();
    const res = await global.ScholarSupabase.syncStudySessions(supaUserId, list);
    if (res && res.ok) {
      cache.focusSessions = list.map((s) => ({ ...s, syncPending: false }));
      persistLocalFocusSessions(cache.focusSessions);
    }
    return res || { ok: false, error: "Could not sync sessions." };
  }

  function getGoals() {
    return {
      dailyTargetSessions: 2,
      weeklyTargetAssignments: 4,
      ...(cache.goals || {})
    };
  }

  function saveGoals(goals) {
    const updated = {
      dailyTargetSessions: Math.max(1, Math.min(20, Number(goals.dailyTargetSessions) || 2)),
      weeklyTargetAssignments: Math.max(1, Math.min(30, Number(goals.weeklyTargetAssignments) || 4))
    };
    cache.goals = updated;
    const supaUserId = getSupabaseSessionUserId();
    if (supaUserId && global.ScholarSupabase) {
      global.ScholarSupabase.saveGoals(supaUserId, updated);
    }
    if (hasIndexedDBAdapter()) {
      global.StudyFlowDB.adapter.saveGoals(getActiveUserId(), updated);
    } else {
      safeWriteJSON(getScopedKey(GOALS_KEY), updated);
    }
    return updated;
  }

  async function syncWithSupabaseUser(supaUser) {
    if (!supaUser || !global.ScholarSupabase) return { ok: false };
    const extracted = global.ScholarSupabase.extractUserProfile(supaUser);
    if (!extracted || !extracted.email) return { ok: false };

    const curProfile = getProfile();
    const emailChanged = getNormalizedEmailKey(curProfile.email) !== getNormalizedEmailKey(extracted.email);
    const mergedInitial = {
      ...curProfile,
      id: extracted.id || curProfile.id,
      email: extracted.email,
      name: extracted.name || (emailChanged ? extracted.email.split("@")[0] : curProfile.name),
      avatarUrl: extracted.avatarUrl || (emailChanged ? "" : curProfile.avatarUrl)
    };
    safeWriteJSON(STORAGE_KEYS.PROFILE, mergedInitial);
    if (emailChanged) {
      clearUndoHistory();
      hydrateCacheFromLocalFallback();
      readyPromise = hydrateFromIndexedDB();
    }
    await ready();
    setLoggedIn(true);

    const ws = await global.ScholarSupabase.pullWorkspace(extracted.id);
    if (ws && ws.ok) {
      if (ws.profile) {
        const nextProfile = {
          ...getProfile(),
          id: extracted.id,
          email: extracted.email,
          name: ws.profile.full_name || mergedInitial.name,
          major: ws.profile.major || (emailChanged ? DEFAULT_PROFILE.major : getProfile().major),
          avatarUrl: extracted.avatarUrl || ws.profile.avatar_url || ""
        };
        safeWriteJSON(STORAGE_KEYS.PROFILE, nextProfile);
        if (hasIndexedDBAdapter()) {
          global.StudyFlowDB.adapter.saveUser({
            id: getActiveUserId(),
            ...nextProfile,
            updated_at: new Date().toISOString()
          });
        }
        const prefs = ws.profile.preferences || {};
        const nextSettings = {
          ...getSettings(),
          ...prefs,
          theme: ws.profile.theme || getSettings().theme,
          accentColor: ws.profile.accent_color !== undefined ? ws.profile.accent_color : (getSettings().accentColor || "")
        };
        safeWriteJSON(getScopedKey(STORAGE_KEYS.SETTINGS), nextSettings);
      } else {
        global.ScholarSupabase.upsertProfile(extracted.id, getProfile(), getSettings());
      }

      if (Array.isArray(ws.assignments) && ws.assignments.length > 0) {
        cache.assignments = ws.assignments.map((a) => {
          const parsed = new Date(a.deadline);
          return {
            ...a,
            deadline: Number.isNaN(parsed.getTime()) ? a.deadline : toLocalInputString(parsed)
          };
        });
      } else if (cache.assignments.length > 0) {
        global.ScholarSupabase.syncAssignments(extracted.id, cache.assignments);
      }

      if (Array.isArray(ws.studyPlans) && ws.studyPlans.length > 0) {
        cache.studyPlans = ws.studyPlans;
      } else if (cache.studyPlans.length > 0) {
        global.ScholarSupabase.syncStudyPlans(extracted.id, cache.studyPlans);
      }

      const cloudSessions = Array.isArray(ws.focusSessions) ? ws.focusSessions : [];
      const activeLocalId = getActiveUserId();
      const pendingLocalSessions = (Array.isArray(cache.focusSessions) ? cache.focusSessions : []).filter(
        (s) => s && s.id && (s.user_id === extracted.id || s.user_id === activeLocalId)
      );
      if (cloudSessions.length > 0 || pendingLocalSessions.length > 0) {
        const mergedMap = new Map();
        cloudSessions.forEach((s) => {
          if (s && s.id) mergedMap.set(String(s.id), { ...s, syncPending: false });
        });
        let hasUnsyncedLocal = false;
        pendingLocalSessions.forEach((s) => {
          const sid = String(s.id);
          if (!mergedMap.has(sid)) {
            mergedMap.set(sid, { ...s, user_id: extracted.id });
            hasUnsyncedLocal = true;
          }
        });
        cache.focusSessions = Array.from(mergedMap.values()).sort(
          (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime()
        );
        if (hasUnsyncedLocal) {
          const pushRes = await global.ScholarSupabase.syncStudySessions(extracted.id, cache.focusSessions);
          if (pushRes && pushRes.ok) {
            cache.focusSessions = cache.focusSessions.map((s) => ({ ...s, syncPending: false }));
          }
        }
      }

      if (ws.goals) {
        cache.goals = ws.goals;
      } else {
        global.ScholarSupabase.saveGoals(extracted.id, getGoals());
      }

      await persistWorkspaceToIndexedDB(getActiveUserId());
    }

    return {
      ok: true,
      schemaError: ws && ws.schemaError ? ws.schemaError : "",
      profile: getProfile(),
      settings: getSettings()
    };
  }

  function saveNotificationRecords(records) {
    cache.notifications = Array.isArray(records) ? records : [];
    if (hasIndexedDBAdapter()) {
      global.StudyFlowDB.adapter.syncNotifications(getActiveUserId(), cache.notifications);
    }
  }

  function saveAIRecommendations(records) {
    cache.aiRecommendations = Array.isArray(records) ? records : [];
    if (hasIndexedDBAdapter()) {
      global.StudyFlowDB.adapter.syncAIRecommendations(getActiveUserId(), cache.aiRecommendations);
    }
  }

  function toDayKey(d) {
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function getProductivityStats() {
    const assignments = getAssignments();
    const sessions = getFocusSessions().filter((s) => s.mode === "focus");
    const goals = getGoals();

    const todayKey = toDayKey(new Date());
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    const todaySessions = sessions.filter((s) => {
      const d = new Date(s.completedAt);
      return !Number.isNaN(d.getTime()) && toDayKey(d) === todayKey;
    }).length;

    const totalFocusMinutes = sessions.reduce((sum, s) => sum + (Number(s.durationMins) || 0), 0);

    const weeklyCompletedAssignments = assignments.filter((a) => {
      if (a.status !== "Completed" || !a.completedAt) return false;
      return new Date(a.completedAt).getTime() >= sevenDaysAgo;
    }).length;

    // Active days set from real completed assignments & focus sessions
    const activeDays = new Set();
    assignments.forEach((a) => {
      if (a.status === "Completed" && a.completedAt) {
        const d = new Date(a.completedAt);
        if (!Number.isNaN(d.getTime())) activeDays.add(toDayKey(d));
      }
    });
    sessions.forEach((s) => {
      const d = new Date(s.completedAt);
      if (!Number.isNaN(d.getTime())) activeDays.add(toDayKey(d));
    });

    // Calculate consecutive streak ending today or yesterday
    let streakDays = 0;
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    if (!activeDays.has(toDayKey(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (activeDays.has(toDayKey(cursor))) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    const totalCompleted = assignments.filter((a) => a.status === "Completed").length;
    const onTimeCount = assignments.filter((a) => {
      if (a.status !== "Completed") return false;
      const dueMs = new Date(a.deadline).getTime();
      const doneMs = a.completedAt ? new Date(a.completedAt).getTime() : dueMs;
      return Number.isFinite(dueMs) && Number.isFinite(doneMs) && doneMs <= dueMs;
    }).length;

    const badges = [
      {
        id: "first-step",
        name: "First Step",
        desc: "Complete your 1st assignment",
        unlocked: totalCompleted >= 1
      },
      {
        id: "focus-starter",
        name: "Focus Starter",
        desc: "Finish 1 Pomodoro focus session",
        unlocked: sessions.length >= 1
      },
      {
        id: "deep-work",
        name: "Deep Work",
        desc: "Complete 5 focus sessions",
        unlocked: sessions.length >= 5
      },
      {
        id: "streak-3",
        name: "3-Day Streak",
        desc: "Stay productive 3 days in a row",
        unlocked: streakDays >= 3
      },
      {
        id: "ontime-pro",
        name: "On-Time Pro",
        desc: "Submit 3+ assignments on time",
        unlocked: onTimeCount >= 3
      },
      {
        id: "course-master",
        name: "Course Master",
        desc: "Complete 10 total assignments",
        unlocked: totalCompleted >= 10
      }
    ];

    return {
      todaySessions,
      totalSessions: sessions.length,
      totalFocusMinutes,
      weeklyCompletedAssignments,
      goals,
      streakDays,
      badges
    };
  }

  /* Backup & Restore */
  function exportBackupData() {
    return {
      app: "StudyFlow",
      version: 2,
      exportedAt: new Date().toISOString(),
      profile: getProfile(),
      settings: getSettings(),
      assignments: getAssignments(),
      studyPlans: getStudyPlans(),
      focusSessions: getFocusSessions(),
      goals: getGoals()
    };
  }

  function importBackupData(payload) {
    if (!payload || typeof payload !== "object") {
      return { ok: false, error: "Invalid backup file format." };
    }
    if (!Array.isArray(payload.assignments)) {
      return { ok: false, error: "Backup file is missing a valid assignments array." };
    }

    const sanitizedAssignments = payload.assignments
      .filter((a) => a && typeof a.title === "string" && typeof a.deadline === "string")
      .map((a) => ({
        id: a.id || "asgn-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
        title: String(a.title).trim(),
        subject: String(a.subject || "General").trim(),
        description: String(a.description || "").trim(),
        deadline: a.deadline,
        priority: ["High", "Medium", "Low"].includes(a.priority) ? a.priority : "Medium",
        status: ["Pending", "In Progress", "Completed"].includes(a.status) ? a.status : "Pending",
        subtasks: normalizeSubtasks(a.subtasks),
        attachments: Array.isArray(a.attachments) ? a.attachments : [],
        createdAt: a.createdAt || new Date().toISOString(),
        completedAt: a.completedAt || null
      }));

    recordHistory(
      getAssignments(),
      "Restore backup",
      "Restored pre-backup assignments",
      "Backup assignments restored"
    );

    const writeRes = saveAssignments(sanitizedAssignments);
    if (!writeRes.ok) {
      historyStack.past.pop();
      return { ok: false, error: writeRes.error };
    }

    if (Array.isArray(payload.studyPlans)) {
      saveStudyPlans(payload.studyPlans);
    }
    if (Array.isArray(payload.focusSessions)) {
      saveFocusSessions(payload.focusSessions);
    }
    if (payload.goals && typeof payload.goals === "object") {
      saveGoals(payload.goals);
    }

    return { ok: true, count: sanitizedAssignments.length };
  }

  function getStatusCounts() {
    const list = getAssignments();
    const nowMs = Date.now();
    const counts = {
      all: list.length,
      Pending: 0,
      "In Progress": 0,
      Completed: 0,
      Overdue: 0
    };
    list.forEach((a) => {
      if (counts[a.status] !== undefined) counts[a.status] += 1;
      if (isOverdue(a, nowMs)) counts.Overdue += 1;
    });
    return counts;
  }

  function getAnalyticsData() {
    const list = getAssignments();
    const nowMs = Date.now();
    const stats = getStats();

    // On-time submission rate among completed assignments
    let completedWithTimestamp = 0;
    let onTimeCompleted = 0;
    list.forEach((a) => {
      if (a.status === "Completed") {
        const dueMs = new Date(a.deadline).getTime();
        const doneMs = a.completedAt ? new Date(a.completedAt).getTime() : dueMs;
        if (Number.isFinite(dueMs) && Number.isFinite(doneMs)) {
          completedWithTimestamp += 1;
          if (doneMs <= dueMs) onTimeCompleted += 1;
        }
      }
    });

    const onTimeRate =
      completedWithTimestamp === 0
        ? null
        : Math.round((onTimeCompleted / completedWithTimestamp) * 100);

    // Added in last 7 days
    const sevenDaysAgo = nowMs - 7 * 24 * 60 * 60 * 1000;
    const addedThisWeek = list.filter((a) => new Date(a.createdAt).getTime() >= sevenDaysAgo).length;

    // Open high-priority tasks
    const highPriorityOpen = list.filter(
      (a) => a.status !== "Completed" && a.priority === "High"
    ).length;

    // Subject-wise workload
    const subjectMap = {};
    list.forEach((a) => {
      const subj = a.subject || "General";
      if (!subjectMap[subj]) {
        subjectMap[subj] = { subject: subj, completed: 0, active: 0, overdue: 0, total: 0 };
      }
      subjectMap[subj].total += 1;
      if (a.status === "Completed") {
        subjectMap[subj].completed += 1;
      } else if (isOverdue(a, nowMs)) {
        subjectMap[subj].overdue += 1;
      } else {
        subjectMap[subj].active += 1;
      }
    });
    const subjectWorkload = Object.values(subjectMap).sort((a, b) => b.total - a.total);

    // Weekly productivity (last 7 days including today)
    const weeklyProductivity = [];
    const dayFormatter = (d) =>
      d.toLocaleDateString(undefined, { weekday: "short" });
    const toKey = (d) =>
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0");

    const focusList = getFocusSessions().filter((s) => s.mode === "focus");

    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const key = toKey(d);

      let completedCount = 0;
      let dueCount = 0;
      let addedCount = 0;
      let focusSessionsCount = 0;
      let focusMinutes = 0;

      list.forEach((a) => {
        if (a.completedAt) {
          const cDate = new Date(a.completedAt);
          if (!Number.isNaN(cDate.getTime()) && toKey(cDate) === key) completedCount += 1;
        }
        const dueDate = new Date(a.deadline);
        if (!Number.isNaN(dueDate.getTime()) && toKey(dueDate) === key) dueCount += 1;

        const crDate = new Date(a.createdAt);
        if (!Number.isNaN(crDate.getTime()) && toKey(crDate) === key) addedCount += 1;
      });

      focusList.forEach((s) => {
        const sDate = new Date(s.completedAt);
        if (!Number.isNaN(sDate.getTime()) && toKey(sDate) === key) {
          focusSessionsCount += 1;
          focusMinutes += Number(s.durationMins) || 0;
        }
      });

      weeklyProductivity.push({
        label: dayFormatter(d),
        dateKey: key,
        completedCount,
        dueCount,
        addedCount,
        focusSessionsCount,
        focusMinutes
      });
    }

    const focusStats = getProductivityStats();

    return {
      stats,
      onTimeRate,
      onTimeCompleted,
      completedCount: stats.completed,
      addedThisWeek,
      highPriorityOpen,
      subjectWorkload,
      weeklyProductivity,
      focusStats
    };
  }

  initStore();

  global.ScholarStore = {
    ready,
    getActiveUserId,
    getAssignments,
    getAssignmentById,
    addAssignment,
    updateAssignment,
    deleteAssignment,
    clearAllAssignments,
    loadSampleData,
    toggleSubtask,
    addAttachmentToAssignment,
    removeAttachmentFromAssignment,
    getStudyPlans,
    addStudyPlanItem,
    updateStudyPlanItem,
    deleteStudyPlanItem,
    getStudyPlanForDate,
    getFocusSessions,
    recordFocusSession,
    retryFocusSessionSync,
    getGoals,
    saveGoals,
    saveNotificationRecords,
    saveAIRecommendations,
    getProductivityStats,
    exportBackupData,
    importBackupData,
    canUndo,
    canRedo,
    undo,
    redo,
    getHistoryInfo,
    isOverdue,
    isDueWithin24Hours,
    isDueWithinDays,
    getEffectiveStatus,
    getStats,
    getStatusCounts,
    getAnalyticsData,
    getUniqueSubjects,
    filterAndSortAssignments,
    bulkUpdateStatus,
    bulkDeleteAssignments,
    normalizeRecurrence,
    computeNextOccurrenceDeadline,
    getProfile,
    saveProfile,
    getSettings,
    saveSettings,
    getSession,
    setLoggedIn,
    syncWithSupabaseUser,
    toLocalInputString
  };
})(window);
