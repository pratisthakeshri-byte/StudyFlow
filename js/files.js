/* ==========================================================================
   StudyFlow File Management, Document Preview & PDF/CSV/JSON Data Export
   ========================================================================== */

(function (global) {
  "use strict";

  function getMaxFileBytes() {
    return typeof global.indexedDB !== "undefined" && global.StudyFlowDB
      ? 5 * 1024 * 1024
      : 1.5 * 1024 * 1024;
  }

  const ALLOWED_EXTENSIONS = ["pdf", "png", "jpg", "jpeg", "txt", "doc", "docx"];

  function formatBytes(bytes) {
    if (!bytes || bytes < 1024) return (bytes || 0) + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function validateFile(file) {
    if (!file) return { ok: false, error: "No file selected." };
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return {
        ok: false,
        error: "Unsupported file type. Allowed: PDF, PNG, JPG, TXT, DOC, DOCX."
      };
    }
    const maxBytes = getMaxFileBytes();
    if (file.size > maxBytes) {
      return {
        ok: false,
        error:
          '"' +
          file.name +
          '" exceeds the ' +
          formatBytes(maxBytes) +
          " per-file limit (" +
          formatBytes(file.size) +
          ")."
      };
    }
    return { ok: true, ext };
  }

  async function readFileAsAttachment(file, scopeId = "drafts") {
    const check = validateFile(file);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }

    const attId = "att-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6);
    const supa = global.ScholarSupabase;
    const supaSession = supa && supa.isConfigured && supa.isConfigured() ? supa.getSession() : null;

    let storagePath = "";
    let userId = "";

    if (supaSession && supaSession.user && supaSession.user.id) {
      userId = supaSession.user.id;
      const uploadRes = await supa.uploadAttachmentFile(userId, scopeId, file, attId);
      if (!uploadRes.ok) {
        return {
          ok: false,
          error:
            "Upload failed: " +
            (uploadRes.error || "Ensure Phase 1 Storage migration has been run in Supabase SQL Editor.")
        };
      }
      storagePath = uploadRes.storagePath;
    }

    // Local preview/offline fallback for browsers without cloud storage or <1.5MB local cache
    if (storagePath) {
      return {
        ok: true,
        attachment: {
          id: attId,
          name: file.name,
          type: file.type || "application/octet-stream",
          ext: check.ext,
          size: file.size,
          storagePath,
          userId,
          uploadedAt: new Date().toISOString()
        }
      };
    }

    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve({
          ok: true,
          attachment: {
            id: attId,
            name: file.name,
            type: file.type || "application/octet-stream",
            ext: check.ext,
            size: file.size,
            dataUrl: reader.result,
            uploadedAt: new Date().toISOString()
          }
        });
      };
      reader.onerror = () => {
        resolve({ ok: false, error: 'Failed to read "' + file.name + '".' });
      };
      reader.readAsDataURL(file);
    });
  }

  async function resolveAttachmentUrl(att) {
    if (!att) return { ok: false, error: "Attachment not found." };
    if (att.storagePath) {
      const supa = global.ScholarSupabase;
      if (!supa || !supa.isConfigured()) {
        return { ok: false, error: "Supabase configuration required to access cloud attachment." };
      }
      const res = await supa.createSignedAttachmentUrl(att.storagePath, 300);
      if (!res.ok) return { ok: false, error: res.error || "Access denied." };
      return { ok: true, url: res.signedUrl, isSigned: true };
    }
    if (att.dataUrl) {
      return { ok: true, url: att.dataUrl, isSigned: false };
    }
    return { ok: false, error: "Attachment data is unavailable." };
  }

  async function removeAttachmentFromStorage(att) {
    if (!att || !att.storagePath) return { ok: true };
    const supa = global.ScholarSupabase;
    if (!supa || !supa.isConfigured()) return { ok: true };
    return supa.deleteAttachmentFiles([att.storagePath]);
  }

  async function downloadAttachment(att) {
    const resolved = await resolveAttachmentUrl(att);
    if (!resolved.ok || !resolved.url) {
      global.ScholarApp?.showToast?.(resolved.error || "Unable to download attachment.", "error");
      return;
    }
    const link = document.createElement("a");
    link.href = resolved.url;
    link.download = att.name || "attachment";
    if (resolved.isSigned) {
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    }
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function openPreviewModal(att) {
    const modal = document.getElementById("file-preview-modal");
    const titleEl = document.getElementById("file-preview-title");
    const metaEl = document.getElementById("file-preview-meta");
    const bodyEl = document.getElementById("file-preview-body");
    const dlBtn = document.getElementById("file-preview-download-btn");
    if (!modal || !bodyEl) return;

    titleEl.textContent = att.name;
    metaEl.textContent =
      (att.ext ? att.ext.toUpperCase() : "FILE") +
      " • " +
      formatBytes(att.size) +
      (att.storagePath ? " • Private Cloud Storage" : "");
    bodyEl.innerHTML = '<div class="empty-inline"><p>Loading secure preview...</p></div>';
    modal.classList.remove("hidden");

    const resolved = await resolveAttachmentUrl(att);
    if (!resolved.ok || !resolved.url) {
      bodyEl.innerHTML = "";
      const box = document.createElement("div");
      box.className = "empty-inline";
      const p = document.createElement("p");
      p.textContent = resolved.error || "Unable to load attachment preview.";
      box.appendChild(p);
      bodyEl.appendChild(box);
      return;
    }

    bodyEl.innerHTML = "";
    const srcUrl = resolved.url;
    const ext = (att.ext || att.name.split(".").pop() || "").toLowerCase();
    if (ext === "pdf" || att.type === "application/pdf") {
      const frame = document.createElement("iframe");
      frame.src = srcUrl;
      frame.className = "file-preview-frame";
      frame.title = att.name;
      bodyEl.appendChild(frame);
    } else if (["png", "jpg", "jpeg"].includes(ext) || (att.type && att.type.startsWith("image/"))) {
      const img = document.createElement("img");
      img.src = srcUrl;
      img.alt = att.name;
      img.className = "file-preview-image";
      bodyEl.appendChild(img);
    } else if (ext === "txt" || att.type === "text/plain") {
      const pre = document.createElement("pre");
      pre.className = "file-preview-text";
      if (srcUrl.startsWith("data:")) {
        try {
          const base64 = srcUrl.split(",")[1] || "";
          pre.textContent = atob(base64);
        } catch {
          pre.textContent = "Unable to decode text preview. Use Download to open locally.";
        }
      } else {
        try {
          const resp = await fetch(srcUrl);
          pre.textContent = await resp.text();
        } catch {
          pre.textContent = "Unable to load text preview. Use Download to open locally.";
        }
      }
      bodyEl.appendChild(pre);
    } else {
      const box = document.createElement("div");
      box.className = "empty-inline";
      const p1 = document.createElement("p");
      p1.textContent = "Direct browser preview is not supported for ." + ext + " files.";
      const p2 = document.createElement("p");
      p2.textContent = "Click Download File below to open it.";
      box.appendChild(p1);
      box.appendChild(p2);
      bodyEl.appendChild(box);
    }

    dlBtn.onclick = () => downloadAttachment(att);
  }

  function closePreviewModal() {
    const modal = document.getElementById("file-preview-modal");
    const bodyEl = document.getElementById("file-preview-body");
    if (modal) modal.classList.add("hidden");
    if (bodyEl) bodyEl.innerHTML = "";
  }

  /* CSV Export */
  function escapeCSV(val) {
    const str = String(val == null ? "" : val);
    if (/[",\n\r]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function exportCSV() {
    const store = global.ScholarStore;
    const list = store.getAssignments();
    const headers = [
      "Title",
      "Subject",
      "Deadline",
      "Priority",
      "Status",
      "Effective Status",
      "Subtasks Done",
      "Attachments",
      "Description",
      "Created At",
      "Completed At"
    ];

    const rows = list.map((a) => {
      const subs = Array.isArray(a.subtasks) ? a.subtasks : [];
      const doneSubs = subs.filter((s) => s.done).length;
      const attCount = Array.isArray(a.attachments) ? a.attachments.length : 0;
      return [
        a.title,
        a.subject,
        a.deadline,
        a.priority,
        a.status,
        store.getEffectiveStatus(a),
        subs.length > 0 ? doneSubs + "/" + subs.length : "0/0",
        attCount,
        a.description || "",
        a.createdAt || "",
        a.completedAt || ""
      ]
        .map(escapeCSV)
        .join(",");
    });

    const csv = [headers.join(","), ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "studyflow-assignments-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  /* PDF Report Export via CSP-safe Inline @media print Container */
  function exportPDFReport() {
    const store = global.ScholarStore;
    const profile = store.getProfile();
    const stats = store.getStats();
    const list = store
      .getAssignments()
      .slice()
      .sort((a, b) => new Date(a.deadline) - new Date(b.deadline));

    const root = document.getElementById("print-report-root");
    if (!root || typeof global.print !== "function") {
      return { ok: false, error: "Printing is not available in this environment." };
    }

    root.innerHTML = "";

    const h1 = document.createElement("h1");
    h1.textContent = "StudyFlow — Academic Assignment Report";
    const meta = document.createElement("p");
    meta.className = "print-meta";
    meta.textContent =
      profile.name +
      " (" +
      profile.email +
      ") • Generated " +
      new Date().toLocaleString();

    const kpis = document.createElement("div");
    kpis.className = "print-kpis";
    [
      { label: "Total", value: String(stats.total) },
      { label: "Active", value: String(stats.activeNonCompleted) },
      { label: "Completed", value: stats.completed + " (" + stats.completionPct + "%)" },
      { label: "Overdue", value: String(stats.overdue) }
    ].forEach((k) => {
      const box = document.createElement("div");
      box.className = "print-kpi";
      const sp = document.createElement("span");
      sp.textContent = k.label;
      const st = document.createElement("strong");
      st.textContent = k.value;
      box.appendChild(sp);
      box.appendChild(st);
      kpis.appendChild(box);
    });

    const table = document.createElement("table");
    table.className = "print-table";
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");
    ["Title", "Subject", "Deadline", "Priority", "Status"].forEach((col) => {
      const th = document.createElement("th");
      th.textContent = col;
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);

    const tbody = document.createElement("tbody");
    if (list.length === 0) {
      const emptyRow = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 5;
      td.textContent = "No assignments recorded.";
      emptyRow.appendChild(td);
      tbody.appendChild(emptyRow);
    } else {
      list.forEach((a) => {
        const tr = document.createElement("tr");
        const values = [
          a.title,
          a.subject,
          new Date(a.deadline).toLocaleString(),
          a.priority,
          store.getEffectiveStatus(a)
        ];
        values.forEach((val, idx) => {
          const td = document.createElement("td");
          if (idx === 0) {
            const strong = document.createElement("strong");
            strong.textContent = val;
            td.appendChild(strong);
          } else {
            td.textContent = val;
          }
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
    }

    table.appendChild(thead);
    table.appendChild(tbody);
    root.appendChild(h1);
    root.appendChild(meta);
    root.appendChild(kpis);
    root.appendChild(table);

    document.body.classList.add("is-printing-report");
    global.setTimeout(() => {
      global.print();
      document.body.classList.remove("is-printing-report");
    }, 60);

    return { ok: true };
  }

  /* JSON Backup Download */
  function downloadJSONBackup() {
    const data = global.ScholarStore.exportBackupData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "studyflow-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function restoreFromJSONFile(file) {
    return new Promise((resolve) => {
      if (!file) {
        resolve({ ok: false, error: "No backup file selected." });
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          const res = global.ScholarStore.importBackupData(parsed);
          resolve(res);
        } catch {
          resolve({ ok: false, error: "Invalid JSON syntax in backup file." });
        }
      };
      reader.onerror = () => resolve({ ok: false, error: "Could not read backup file." });
      reader.readAsText(file);
    });
  }

  global.ScholarFiles = {
    formatBytes,
    validateFile,
    readFileAsAttachment,
    resolveAttachmentUrl,
    removeAttachmentFromStorage,
    downloadAttachment,
    openPreviewModal,
    closePreviewModal,
    exportCSV,
    exportPDFReport,
    downloadJSONBackup,
    restoreFromJSONFile
  };
})(window);
