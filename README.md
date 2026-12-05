# StudyFlow — Student Assignment Management & Productivity Platform

A modern, responsive SaaS-style Student Assignment Management System built for college students using **HTML5**, **CSS3**, **JavaScript**, **Chart.js**, and **localStorage**.

## Key Capabilities

- **Animated Welcome Intro (`js/welcome.js`)**: Full-screen opening sequence with glowing logo animation, staggered headline reveal, subtle floating academic icons with desktop parallax, live 3D dashboard preview populated from real data, `"Skip Intro"`, and smooth transition into the workspace.
- **Dashboard & Smart Assignment Intelligence (`js/intelligence.js`)**: Time-of-day greeting, global search, 4 stat cards with real trend indicators, Assignment Completion & Weekly Productivity charts, Upcoming Deadlines, Recent Assignments, plus deterministic Urgency Scoring (`0–100`), top recommendation with reasons, workload summary, and suggested daily study blocks.
- **My Assignments**: Status filter tabs with live counts, search/subject/priority/status filters, deadline/priority/recency sorting, Cards & Table view switcher (auto-cards on mobile), subtasks & attachment pills, inline status updates, edit, delete confirmation, and detail inspection modal.
- **Add / Edit Assignment, Subtasks & File Attachments (`js/files.js`)**: Validated form with course chips, deadline quick-picks, Priority selection cards, subtask breakdown builder, and document attachments (PDF, PNG, JPG, TXT, DOCX up to 1.5 MB) with in-app preview, download, and removal.
- **Study Planner & Focus Productivity (`js/productivity.js`)**: Daily/Weekly editable study planner with auto-suggested blocks, persistent Pomodoro Focus Timer (`25m` / `5m` / `15m`) linked to assignments, daily/weekly goals, productivity streak counter, and achievement badges.
- **Academic Calendar & Notifications (`js/notifications.js`)**: Monthly grid with Today highlight, status & priority indicators, daily task inspector, 7-day watchlist, overdue/24-hour visual alerts, and permission-gated browser notifications.
- **Analytics (`js/charts.js`)**: Completion rate, on-time submission rate, active workload, high-priority open count, Completed vs Pending chart, Weekly Productivity chart, and Subject-Wise Workload breakdown.
- **Browser Navigation & Undo/Redo (`js/app.js`, `js/store.js`)**:
  - Browser **Back / Forward** navigation (`pushState` / `popstate`) restoring pages, search queries, filters, and unsaved form confirmation.
  - Separate **Undo / Redo** data history stack (`Ctrl/Cmd + Z`, `Ctrl + Y`, `Ctrl/Cmd + Shift + Z`) for adding, editing, deleting, status/priority changes, and subtask updates.
- **Data Management & Isolation**: Per-student isolated `localStorage` workspaces by email, CSV & PDF report export, JSON backup & restore, Light/Dark mode, and Log Out.

## Keyboard Shortcuts

- `Ctrl + Z` / `Cmd + Z`: Undo last data change
- `Ctrl + Y` / `Ctrl + Shift + Z` / `Cmd + Shift + Z`: Redo undone change
- `/` or `Ctrl/Cmd + K`: Focus search bar
- `Alt + N`: New Assignment
- `Escape`: Close modals, menus, or skip intro

## How to Run

Open `index.html` directly in any modern browser, or serve locally:
```bash
python3 -m http.server 8000
```
