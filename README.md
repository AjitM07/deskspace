# DESKSPACE — Personal Desktop Widget Ecosystem for Windows 11

DESKSPACE is a local-first, offline-capable Windows 11 desktop productivity application built with Electron, React, TypeScript, Tailwind CSS, Framer Motion, Recharts, and SQLite.

## Features

- **Windows 11 Desktop Widget Layer**: Independent, transparent glassmorphic widgets with `HWND_BOTTOM` + `WS_EX_NOACTIVATE` + `WS_EX_TOOLWINDOW` layering (plus `Win+D` recovery), optional `Progman`/`WorkerW` pinning, and Floating HUD peek mode.
- **15 Functional Widgets**: Clock & World Time, Calendar & Agenda, To-Do & Subtasks, Autosaving Markdown Notes (with syntax highlighting & file attachments), Epoch-Accurate Stopwatch & Timers, Pomodoro Focus Engine, Habit Tracker, Coding Consistency Heatmap (GitHub/LeetCode sync + manual logging), Developer Launchpad, Genuine Local Windows Screen Time Monitor, Configurable Productivity Score, Real-Time System Monitor, Cached Weather, Countdowns, and Quick Links.
- **Control Centre**: Central dashboard accessible via System Tray or `Ctrl+Shift+Space` with Widget Gallery, Layout Profiles (`Developer`, `Minimal`, `Study`, `Full Productivity`), Appearance & Layering customizer, Analytics & Privacy controls, and SQLite Backup/Export/Restore.

## Development Setup

```powershell
npm install
npm run dev
```

## Production Build & Windows Installer

```powershell
npm run typecheck
npm test
npm run build
npm run dist
```

Installers are generated in `release/`:
- **NSIS Installer (`.exe`)**: Standard Windows 11 installer with Desktop & Start Menu shortcuts.
- **Portable Executable (`.exe`)**: Standalone portable executable.

## Local Data Directory

All user data, SQLite database (`deskspace.db`), note attachments, and automatic backups are stored locally in:

```text
%APPDATA%\deskspace\
```

## Windows Startup, Backup & Uninstall

- **Startup**: Toggle **Launch DESKSPACE automatically at Windows startup** in Control Centre → System & Backups or via the System Tray menu.
- **Backup & Restore**: Automatic SQLite backups run every 6 hours into `%APPDATA%\deskspace\backups\`. You can also export full JSON or Tasks CSV, and restore `.db` or `.json` backups from Control Centre → System & Backups.
- **Uninstall**: Uninstall DESKSPACE from Windows **Settings → Apps → Installed apps**. To remove all local data afterwards, delete `%APPDATA%\deskspace\`.
