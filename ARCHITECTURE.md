# DESKSPACE — Technical Feasibility, Architecture, Database Schema & Roadmap

## 1. Technical Feasibility Analysis (Windows 11)

| Capability | Windows 11 Mechanism | Feasibility | Notes |
|---|---|---|---|
| **Desktop Widget Layering** | Win32 `user32.dll` (`SetWindowLongPtrW`, `SetWindowPos` with `HWND_BOTTOM`, `WS_EX_NOACTIVATE`, `WS_EX_TOOLWINDOW`, plus optional `Progman`/`WorkerW` parenting) via `koffi` FFI | **High** | Dual-mode layering: Default `Desktop Layer` (`HWND_BOTTOM` + `WS_EX_NOACTIVATE` + `Win+D` restore watch) preserves full Chromium DWM acrylic/glass transparency and clean input; optional `Pinned to Desktop` (`Progman`/`WorkerW`) and `Floating Overlay` fallback modes. |
| **No-Focus-Steal & Selective Typing** | `WS_EX_NOACTIVATE` by default; renderer signals main when an `<input>`/`<textarea>`/`contenteditable` is focused to temporarily enable activation, restoring `WS_EX_NOACTIVATE` on blur | **High** | Prevents dragging or button clicks from stealing focus from VS Code/browsers, while still allowing inline editing in Notes, To-Do, and Calendar. |
| **Local SQLite Persistence** | `better-sqlite3` (or Node/Electron built-in `node:sqlite` `DatabaseSync` fallback if native ABI build tools are absent) + typed lightweight repository layer + versioned SQL migrations | **High** | Stored in `%APPDATA%\DESKSPACE\data\deskspace.db` with WAL mode, automatic backups, JSON/CSV export, and restore. |
| **Genuine Screen-Time & Idle Tracking** | Win32 `GetForegroundWindow`, `GetWindowThreadProcessId`, `QueryFullProcessImageNameW`, `GetWindowTextW`, `GetLastInputInfo`, plus Electron `powerMonitor` (`suspend`/`resume`/`lock-screen`) | **High** | Zero-subprocess in-process polling every 2s via `koffi`. Accurately distinguishes active vs. idle (>60s no input) and sleep/lock periods, excludes user-blacklisted apps, and extracts browser window titles locally. |
| **Real System Metrics** | Win32 `GetSystemTimes` (CPU%), `GlobalMemoryStatusEx` (RAM), `GetSystemPowerStatus` (Battery/AC), `GetTickCount64` (Uptime), `GetDiskFreeSpaceExW` (Disk), `iphlpapi.dll` `GetIfTable2` (Network Rx/Tx) via `koffi` | **High** | <1ms per sample with zero child process spawning. |
| **Windows Startup, Tray, Shortcuts, Notifications** | Electron `app.setLoginItemSettings`, `Tray`, `globalShortcut`, `Notification` (with AppUserModelID for Windows 11 Action Center) | **High** | Native Windows 11 toast notifications, tray quick menu, customizable global hotkeys. |
| **Accurate Background Timers & Sleep Recovery** | Main-process monotonic + wall-clock epoch persistence (`startedAtEpochMs`, `targetEndEpochMs`, `accumulatedMs`) + `powerMonitor` hooks | **High** | Timers never drift when widgets are hidden or minimized; survives system sleep/wake and restarts. |
| **GitHub / LeetCode / Weather Integrations** | Node `fetch` in main process with local SQLite caching and offline fallback | **High** | GitHub GraphQL/REST (with optional PAT for private contributions) + LeetCode public GraphQL (`matchedUser` submission calendar, cached locally, with full manual logging fallback) + Open-Meteo (zero-API-key default) / configurable OpenWeatherMap. |
| **Packaging & Installer** | `electron-builder` NSIS installer (`.exe`) + Portable target | **High** | Unattended local installation with automatic `%APPDATA%\DESKSPACE` initialization. |

---

## 2. Windows-Specific Limitations & Mitigations

1. **Windows 11 `24H2`/`26H2` `Progman` / `WorkerW` Composition Changes**:
   - *Limitation*: In Windows 11 24H2+ (including build 26300), Microsoft refactored `Progman` and `WorkerW` layering so `SetParent` onto `WorkerW` can place Chromium transparent windows behind `SHELLDLL_DefView` (blocking mouse clicks) or break DWM per-pixel alpha transparency.
   - *Mitigation*: DESKSPACE defaults to **Desktop Layer Mode** (`HWND_BOTTOM` + `WS_EX_NOACTIVATE` + `WS_EX_TOOLWINDOW`), which sits above the desktop wallpaper and desktop icons (preserving full glassmorphism and mouse interaction) and stays strictly beneath all normal app windows. A lightweight `Win+D` watchdog detects when Windows minimizes desktop-layer windows (`IsIconic`) and restores them via `ShowWindow(SW_SHOWNOACTIVATE)` + `SetWindowPos(HWND_BOTTOM)`. Users can also switch to **Pinned Worker Mode** (`Progman`/`WorkerW`) or **Floating HUD Mode** per profile.
2. **Chromium `backdrop-filter` Transparency on Frameless Windows**:
   - *Limitation*: CSS `backdrop-filter: blur(...)` in a transparent Electron `BrowserWindow` only blurs content *inside* the same Chromium window, not the desktop wallpaper behind it, unless Windows DWM Acrylic/Mica is enabled.
   - *Mitigation*: Combine Electron `backgroundMaterial` / Win32 `SetWindowCompositionAttribute` (DWM blur/acrylic where supported) with finely tuned translucent dark/light surfaces, subtle noise/gradient highlights, and fallback opacity controls.
3. **Browser Tab URL Extraction**:
   - *Limitation*: Windows Win32 APIs cannot read full URLs inside Chrome/Edge/Firefox without UI Automation or a browser extension.
   - *Mitigation*: DESKSPACE reads the active window title (`GetWindowTextW`) locally to classify major sites (e.g., `GitHub`, `LeetCode`, `Stack Overflow`, `YouTube`, `ChatGPT`) and aggregates per-browser totals without requiring invasive browser extensions.
4. **Windows Startup & AppUserModelID**:
   - *Limitation*: Windows 11 notifications require a valid `appId` (`app.setAppUserModelId`), and packaged vs. dev startup paths differ.
   - *Mitigation*: Register `com.deskspace.app` AppUserModelID in main, and only configure `app.setLoginItemSettings` pointing to `process.execPath` when packaged (with clear UI status in dev mode).

---

## 3. System Architecture

```text
+-------------------------------------------------------------------+
|                   ELECTRON MAIN PROCESS (Node.js)                 |
|                                                                   |
|  +------------------+  +------------------+  +-----------------+  |
|  | WindowManager    |  | Win32LayerBridge |  | Tray & Hotkeys  |  |
|  | - ControlCentre  |  | - koffi FFI      |  | - Tray Menu     |  |
|  | - WidgetWindows  |  | - HWND_BOTTOM    |  | - GlobalKeys    |  |
|  | - Grid Snapping  |  | - Win+D Watchdog |  | - Auto-Launch   |  |
|  +--------+---------+  +------------------+  +-----------------+  |
|           |                                                       |
|  +--------v----------------------------------------------------+  |
|  | Central Event Bus & Scheduler                               |  |
|  | - TimerEngine (epoch-based Pomodoro/Countdown/Stopwatch)    |  |
|  | - ScreenTimeService (2s foreground + idle + lock-screen)    |  |
|  | - SystemMonitorService (CPU/RAM/Disk/Net/Battery sampler)   |  |
|  | - ReminderService (Tasks, Events, Habits -> Notifications)  |  |
|  | - ProductivityEngine (Configurable weighted daily score)    |  |
|  +--------+----------------------------------------------------+  |
|           |                                                       |
|  +--------v----------------------------------------------------+  |
|  | Persistence Layer (SQLite WAL + Migrations + Auto-Backup)   |  |
|  | %APPDATA%\DESKSPACE\data\deskspace.db + attachments + backups |
|  +-------------------------------------------------------------+  |
+-----------------------------^-------------------------------------+
                              | Secure contextBridge IPC (Zod-validated)
+-----------------------------v-------------------------------------+
|               RENDERER PROCESSES (React + Vite + TS)              |
|                                                                   |
|  [Control Centre Window]          [N x Transparent Widget Windows]|
|  - Widget Gallery & Profiles      - /#/widget/:instanceId         |
|  - Analytics & Screen-Time        - Independent drag/resize/lock  |
|  - Theme & Design Customizer      - Context menu & quick settings |
|  - Backup / Export / Settings     - Focus-on-edit IPC handshake   |
+-------------------------------------------------------------------+
```

### Security Model
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` on all `BrowserWindow` instances.
- Preload exposes a typed, whitelisted `window.deskspace` API.
- Every IPC handler validates payloads with Zod schemas before touching SQLite, filesystem, or OS shell launchers (`shell.openExternal` restricted to `http:`/`https:`, `shell.openPath` restricted to validated user shortcuts).

---

## 4. Database Schema (SQLite)

Located at `%APPDATA%\DESKSPACE\data\deskspace.db` (WAL mode, foreign keys enabled, versioned migrations in `schema_migrations`):

1. `app_settings`: `key TEXT PRIMARY KEY`, `value_json TEXT NOT NULL`, `updated_at INTEGER NOT NULL` (theme mode, accent color, opacity, blur, radius, font, layering mode, global shortcuts, scoring weights, weather config, excluded apps, tracking paused flag).
2. `layout_profiles`: `id TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `description TEXT`, `is_active INTEGER NOT NULL DEFAULT 0`, `created_at INTEGER NOT NULL`.
3. `widget_instances`: `id TEXT PRIMARY KEY`, `profile_id TEXT NOT NULL`, `widget_type TEXT NOT NULL`, `title TEXT`, `x INTEGER`, `y INTEGER`, `width INTEGER`, `height INTEGER`, `layout_variant TEXT` (`compact`|`standard`|`expanded`), `is_visible INTEGER`, `is_locked INTEGER`, `opacity REAL`, `accent_override TEXT`, `config_json TEXT`, `z_order INTEGER`, `created_at INTEGER`, `updated_at INTEGER`.
4. `tasks`: `id TEXT PRIMARY KEY`, `title TEXT NOT NULL`, `description TEXT`, `category TEXT NOT NULL`, `project TEXT`, `priority TEXT` (`low`|`medium`|`high`|`urgent`), `status TEXT` (`todo`|`done`), `due_at INTEGER`, `reminder_at INTEGER`, `reminded INTEGER DEFAULT 0`, `recurrence TEXT` (`none`|`daily`|`weekly`|`monthly`), `sort_order INTEGER NOT NULL`, `completed_at INTEGER`, `created_at INTEGER NOT NULL`, `updated_at INTEGER NOT NULL`.
5. `task_subtasks`: `id TEXT PRIMARY KEY`, `task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE`, `title TEXT NOT NULL`, `is_done INTEGER NOT NULL DEFAULT 0`, `sort_order INTEGER NOT NULL`.
6. `notes`: `id TEXT PRIMARY KEY`, `title TEXT NOT NULL`, `content_md TEXT NOT NULL`, `tags_json TEXT NOT NULL`, `is_pinned INTEGER NOT NULL DEFAULT 0`, `attachments_json TEXT NOT NULL`, `created_at INTEGER NOT NULL`, `updated_at INTEGER NOT NULL`.
7. `calendar_events`: `id TEXT PRIMARY KEY`, `title TEXT NOT NULL`, `description TEXT`, `start_at INTEGER NOT NULL`, `end_at INTEGER`, `all_day INTEGER NOT NULL DEFAULT 0`, `color TEXT NOT NULL`, `category TEXT NOT NULL`, `recurrence TEXT` (`none`|`daily`|`weekly`|`monthly`|`yearly`), `reminder_minutes INTEGER`, `reminded_at INTEGER`, `created_at INTEGER NOT NULL`, `updated_at INTEGER NOT NULL`.
8. `countdowns`: `id TEXT PRIMARY KEY`, `title TEXT NOT NULL`, `category TEXT NOT NULL`, `target_at INTEGER NOT NULL`, `color TEXT NOT NULL`, `notes TEXT`, `created_at INTEGER NOT NULL`.
9. `habits`: `id TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `description TEXT`, `color TEXT NOT NULL`, `icon TEXT`, `target_per_week INTEGER DEFAULT 7`, `reminder_time TEXT`, `archived INTEGER DEFAULT 0`, `created_at INTEGER NOT NULL`.
10. `habit_logs`: `id TEXT PRIMARY KEY`, `habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE`, `date_key TEXT NOT NULL` (`YYYY-MM-DD`), `completed INTEGER NOT NULL DEFAULT 1`, `note TEXT`, `UNIQUE(habit_id, date_key)`.
11. `timer_presets`: `id TEXT PRIMARY KEY`, `name TEXT NOT NULL`, `mode TEXT NOT NULL` (`countdown`|`pomodoro`), `work_sec INTEGER NOT NULL`, `break_sec INTEGER NOT NULL`, `long_break_sec INTEGER NOT NULL`, `cycles INTEGER NOT NULL DEFAULT 4`.
12. `focus_sessions`: `id TEXT PRIMARY KEY`, `mode TEXT NOT NULL` (`pomodoro`|`timer`|`stopwatch`), `label TEXT`, `task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL`, `started_at INTEGER NOT NULL`, `ended_at INTEGER NOT NULL`, `duration_sec INTEGER NOT NULL`, `completed INTEGER NOT NULL DEFAULT 1`.
13. `coding_logs`: `id TEXT PRIMARY KEY`, `date_key TEXT NOT NULL`, `source TEXT NOT NULL` (`manual`|`github`|`leetcode`), `problems_solved INTEGER NOT NULL DEFAULT 0`, `coding_minutes INTEGER NOT NULL DEFAULT 0`, `dsa_sessions INTEGER NOT NULL DEFAULT 0`, `commits INTEGER NOT NULL DEFAULT 0`, `notes TEXT`, `UNIQUE(date_key, source)`.
14. `screen_time_events`: `id INTEGER PRIMARY KEY AUTOINCREMENT`, `date_key TEXT NOT NULL`, `app_name TEXT NOT NULL`, `exe_path TEXT`, `window_title TEXT`, `category TEXT NOT NULL`, `duration_sec INTEGER NOT NULL`, `is_idle INTEGER NOT NULL DEFAULT 0`, `recorded_at INTEGER NOT NULL`.
15. `app_categories`: `app_name TEXT PRIMARY KEY`, `category TEXT NOT NULL` (`Development`|`Learning`|`Productivity`|`Communication`|`Browser`|`Entertainment`|`Other`), `is_excluded INTEGER NOT NULL DEFAULT 0`.
16. `productivity_daily`: `date_key TEXT PRIMARY KEY`, `score REAL NOT NULL`, `breakdown_json TEXT NOT NULL`, `summary_text TEXT NOT NULL`, `updated_at INTEGER NOT NULL`.
17. `quick_links`: `id TEXT PRIMARY KEY`, `group_name TEXT NOT NULL` (`general`|`developer`), `label TEXT NOT NULL`, `kind TEXT NOT NULL` (`url`|`app`|`folder`|`file`|`command`), `target TEXT NOT NULL`, `icon TEXT`, `sort_order INTEGER NOT NULL`.
18. `weather_cache`: `id TEXT PRIMARY KEY`, `location_name TEXT NOT NULL`, `lat REAL`, `lon REAL`, `payload_json TEXT NOT NULL`, `fetched_at INTEGER NOT NULL`.

---

## 5. Phased Implementation Roadmap

- **Phase 1 — Foundation**: Electron + Vite + React + TypeScript + Tailwind + Framer Motion setup; secure preload/IPC with Zod; SQLite WAL database + migrations + auto-backup; Win32 desktop layering (`koffi`), multi-window widget host with drag/resize/grid-snap/lock/hide/context-menu; System Tray + Startup integration + Global Shortcuts; Design System & Control Centre shell.
- **Phase 2 — Core Productivity**: Clock (digital/analog, multi-TZ, sunrise/sunset), Calendar (month/week/agenda, recurring, reminders), To-Do (subtasks, priorities, drag-reorder, categories, quick-add shortcuts), Notes (Markdown + live preview + syntax-highlighted code blocks + checklists + pins + attachments + autosave), Stopwatch & Timer + Pomodoro (epoch-accurate main-process engine + focus mode + task linking), Habit Tracker (streaks, weekly/monthly heatmap, reminders).
- **Phase 3 — Developer Ecosystem**: Coding Consistency Heatmap (GitHub API + LeetCode public GraphQL + manual logging, streaks & monthly stats) & Developer Quick Access (VS Code, Terminal, Git Bash, project folders, local dev servers, GitHub/LeetCode/Codeforces shortcuts).
- **Phase 4 — Analytics & Monitoring**: Genuine Windows Screen-Time tracking (Win32 foreground + idle + categories + exclusions + privacy controls), Productivity Score engine (configurable weights + rule-based daily summaries + trends), System Monitor (real CPU, RAM, Disk, Network Rx/Tx, Battery, Uptime via Win32).
- **Phase 5 — Additional Widgets**: Weather (Open-Meteo + OpenWeatherMap option, cached offline), Countdowns (exams, deadlines, hackathons), Quick Links (customizable drag-reorder launcher).
- **Phase 6 — Polish, Testing & Packaging**: Custom themes/opacity/blur/corner radii/typography, layout profiles (`Minimal`, `Developer`, `Study`, `Full Productivity`), backup/restore/JSON+CSV export, comprehensive unit + integration tests, `electron-builder` NSIS `.exe` + portable `.exe`, documentation.
