/* ==========================================================================
   StudyFlowDB — Local-First IndexedDB Persistence & Migration-Ready Adapter
   Mirrors future Supabase/PostgreSQL schema:
   users, subjects, assignments, attachments, study_plans, study_sessions,
   notifications, ai_recommendations, user_goals
   ========================================================================== */

(function (global) {
  "use strict";

  const DB_NAME = "studyflow_db_v1";
  const DB_VERSION = 1;

  const STORES = {
    USERS: "users",
    SUBJECTS: "subjects",
    ASSIGNMENTS: "assignments",
    ATTACHMENTS: "attachments",
    STUDY_PLANS: "study_plans",
    STUDY_SESSIONS: "study_sessions",
    NOTIFICATIONS: "notifications",
    AI_RECOMMENDATIONS: "ai_recommendations",
    USER_GOALS: "user_goals"
  };

  let dbPromise = null;

  function isIndexedDBAvailable() {
    return typeof global.indexedDB !== "undefined" && global.indexedDB !== null;
  }

  function openDatabase() {
    if (!isIndexedDBAvailable()) {
      return Promise.resolve(null);
    }
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve) => {
      try {
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);

        req.onupgradeneeded = (event) => {
          const db = event.target.result;

          if (!db.objectStoreNames.contains(STORES.USERS)) {
            const s = db.createObjectStore(STORES.USERS, { keyPath: "id" });
            s.createIndex("email", "email", { unique: true });
          }
          if (!db.objectStoreNames.contains(STORES.SUBJECTS)) {
            const s = db.createObjectStore(STORES.SUBJECTS, { keyPath: "id" });
            s.createIndex("user_id", "user_id", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.ASSIGNMENTS)) {
            const s = db.createObjectStore(STORES.ASSIGNMENTS, { keyPath: "id" });
            s.createIndex("user_id", "user_id", { unique: false });
            s.createIndex("deadline", "deadline", { unique: false });
            s.createIndex("status", "status", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.ATTACHMENTS)) {
            const s = db.createObjectStore(STORES.ATTACHMENTS, { keyPath: "id" });
            s.createIndex("assignment_id", "assignment_id", { unique: false });
            s.createIndex("user_id", "user_id", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.STUDY_PLANS)) {
            const s = db.createObjectStore(STORES.STUDY_PLANS, { keyPath: "id" });
            s.createIndex("user_id", "user_id", { unique: false });
            s.createIndex("plan_date", "dateKey", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.STUDY_SESSIONS)) {
            const s = db.createObjectStore(STORES.STUDY_SESSIONS, { keyPath: "id" });
            s.createIndex("user_id", "user_id", { unique: false });
            s.createIndex("completed_at", "completedAt", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.NOTIFICATIONS)) {
            const s = db.createObjectStore(STORES.NOTIFICATIONS, { keyPath: "id" });
            s.createIndex("user_id", "user_id", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.AI_RECOMMENDATIONS)) {
            const s = db.createObjectStore(STORES.AI_RECOMMENDATIONS, { keyPath: "id" });
            s.createIndex("user_id", "user_id", { unique: false });
          }
          if (!db.objectStoreNames.contains(STORES.USER_GOALS)) {
            db.createObjectStore(STORES.USER_GOALS, { keyPath: "user_id" });
          }
        };

        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          console.warn("IndexedDB open failed, falling back to memory/local cache:", req.error);
          resolve(null);
        };
      } catch (err) {
        console.warn("IndexedDB unavailable:", err);
        resolve(null);
      }
    });

    return dbPromise;
  }

  async function getAllByIndex(storeName, indexName, keyValue) {
    const db = await openDatabase();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const store = tx.objectStore(storeName);
        if (!indexName) {
          const req = store.getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        } else {
          const index = store.index(indexName);
          const req = index.getAll(keyValue);
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        }
      } catch {
        resolve([]);
      }
    });
  }

  async function getRecord(storeName, key) {
    const db = await openDatabase();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readonly");
        const req = tx.objectStore(storeName).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function putRecord(storeName, record) {
    const db = await openDatabase();
    if (!db) return { ok: true, memoryOnly: true };
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).put(record);
        tx.oncomplete = () => resolve({ ok: true });
        tx.onerror = () =>
          resolve({ ok: false, error: tx.error ? tx.error.message : "IndexedDB write failed" });
      } catch (err) {
        resolve({ ok: false, error: err.message });
      }
    });
  }

  async function replaceUserCollection(storeName, userId, records) {
    const db = await openDatabase();
    if (!db) return { ok: true, memoryOnly: true };
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        const store = tx.objectStore(storeName);
        const index = store.index("user_id");
        const cursorReq = index.openKeyCursor(global.IDBKeyRange ? global.IDBKeyRange.only(userId) : userId);

        cursorReq.onsuccess = (e) => {
          const cursor = e.target.result;
          if (cursor) {
            store.delete(cursor.primaryKey);
            cursor.continue();
          } else {
            records.forEach((rec) => {
              store.put({ ...rec, user_id: userId });
            });
          }
        };

        tx.oncomplete = () => resolve({ ok: true });
        tx.onerror = () =>
          resolve({ ok: false, error: tx.error ? tx.error.message : "IndexedDB sync failed" });
      } catch (err) {
        resolve({ ok: false, error: err.message });
      }
    });
  }

  async function deleteRecord(storeName, key) {
    const db = await openDatabase();
    if (!db) return { ok: true };
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(storeName, "readwrite");
        tx.objectStore(storeName).delete(key);
        tx.oncomplete = () => resolve({ ok: true });
        tx.onerror = () => resolve({ ok: false });
      } catch {
        resolve({ ok: false });
      }
    });
  }

  /* ------------------------------------------------------------------------
     Storage Service Adapter Interface (Local IndexedDB -> Future Supabase)
     ------------------------------------------------------------------------ */
  const IndexedDBAdapter = {
    name: "indexeddb-local",
    STORES,
    init: openDatabase,
    async loadWorkspace(userId) {
      const [
        user,
        subjects,
        assignments,
        attachments,
        studyPlans,
        studySessions,
        notifications,
        aiRecommendations,
        goalsRecord
      ] = await Promise.all([
        getRecord(STORES.USERS, userId),
        getAllByIndex(STORES.SUBJECTS, "user_id", userId),
        getAllByIndex(STORES.ASSIGNMENTS, "user_id", userId),
        getAllByIndex(STORES.ATTACHMENTS, "user_id", userId),
        getAllByIndex(STORES.STUDY_PLANS, "user_id", userId),
        getAllByIndex(STORES.STUDY_SESSIONS, "user_id", userId),
        getAllByIndex(STORES.NOTIFICATIONS, "user_id", userId),
        getAllByIndex(STORES.AI_RECOMMENDATIONS, "user_id", userId),
        getRecord(STORES.USER_GOALS, userId)
      ]);

      return {
        user,
        subjects,
        assignments,
        attachments,
        studyPlans,
        studySessions,
        notifications,
        aiRecommendations,
        goals: goalsRecord || null
      };
    },
    saveUser: (user) => putRecord(STORES.USERS, user),
    syncSubjects: (userId, rows) => replaceUserCollection(STORES.SUBJECTS, userId, rows),
    syncAssignments: (userId, rows) => replaceUserCollection(STORES.ASSIGNMENTS, userId, rows),
    syncAttachments: (userId, rows) => replaceUserCollection(STORES.ATTACHMENTS, userId, rows),
    saveAttachment: (att) => putRecord(STORES.ATTACHMENTS, att),
    deleteAttachment: (attId) => deleteRecord(STORES.ATTACHMENTS, attId),
    syncStudyPlans: (userId, rows) => replaceUserCollection(STORES.STUDY_PLANS, userId, rows),
    syncStudySessions: (userId, rows) => replaceUserCollection(STORES.STUDY_SESSIONS, userId, rows),
    syncNotifications: (userId, rows) => replaceUserCollection(STORES.NOTIFICATIONS, userId, rows),
    syncAIRecommendations: (userId, rows) =>
      replaceUserCollection(STORES.AI_RECOMMENDATIONS, userId, rows),
    saveGoals: (userId, goals) => putRecord(STORES.USER_GOALS, { user_id: userId, ...goals })
  };

  global.StudyFlowDB = {
    STORES,
    adapter: IndexedDBAdapter,
    openDatabase,
    getAllByIndex,
    getRecord,
    putRecord,
    deleteRecord,
    replaceUserCollection
  };
})(window);
