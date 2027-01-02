import crypto from 'node:crypto';
import { AppSettings, ProductivityBreakdown, WidgetType } from '@shared/types';
import { UNIFORM_WIDGET_SIZES, WIDGET_CATALOG, variantToSizePreset } from '@shared/widgetRegistry';
import { addDaysDateKey, getWeekDays, getWeekStartDateKey, toLocalDateKey } from '../utils/dateKey';
import { DatabaseLike } from './sqlite';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  themeMode: 'dark',
  widgetTheme: 'dark-glassmorphism',
  accentColor: '#E4E4E7',
  glassOpacity: 0.28,
  glassBlur: 0,
  cornerRadius: 'rounded',
  fontPreset: 'google-sans',
  wallpaperTint: '#090B10',
  layeringMode: 'desktop',
  snapToGrid: true,
  gridSize: 20,
  launchAtStartup: false,
  widgetsVisible: true,
  systemMonitorIntervalMs: 2500,
  screenTimePaused: false,
  idleThresholdSec: 60,
  scoringWeights: {
    tasks: 35,
    coding: 30,
    focus: 25,
    habits: 0,
    goals: 10,
  },
  shortcuts: {
    toggleControlCentre: 'CommandOrControl+Shift+Space',
    toggleWidgetsVisibility: 'CommandOrControl+Shift+H',
    peekWidgets: 'Alt+Shift+Space',
  },
  weather: {
    provider: 'open-meteo',
    city: 'Bengaluru',
    lat: 12.9716,
    lon: 77.5946,
    unit: 'celsius',
    openWeatherApiKey: '',
  },
  integrations: {
    githubUsername: '',
    leetcodeUsername: 'ajit_m07',
    hackerrankUsername: '',
  },
  dailyGoalFocusMinutes: 120,
  weeklyGoalFocusMinutes: 600,
  dailyGoalProblems: 3,
  dailyGoalTasks: 5,
};

const MIGRATION_V1 = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS layout_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS widget_instances (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES layout_profiles(id) ON DELETE CASCADE,
  widget_type TEXT NOT NULL,
  title TEXT NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  layout_variant TEXT NOT NULL DEFAULT 'standard',
  is_visible INTEGER NOT NULL DEFAULT 1,
  is_locked INTEGER NOT NULL DEFAULT 0,
  opacity REAL,
  accent_override TEXT,
  config_json TEXT NOT NULL DEFAULT '{}',
  z_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Personal',
  project TEXT NOT NULL DEFAULT '',
  priority TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'todo',
  due_at INTEGER,
  reminder_at INTEGER,
  reminded INTEGER NOT NULL DEFAULT 0,
  recurrence TEXT NOT NULL DEFAULT 'none',
  is_daily_routine INTEGER NOT NULL DEFAULT 0,
  stay_on_top INTEGER NOT NULL DEFAULT 1,
  routine_template_id TEXT,
  routine_date_key TEXT,
  sync_target TEXT NOT NULL DEFAULT 'none',
  sort_order INTEGER NOT NULL DEFAULT 0,
  completed_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_subtasks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  is_done INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content_md TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  attachments_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS calendar_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  start_at INTEGER NOT NULL,
  end_at INTEGER,
  all_day INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL DEFAULT '#8B5CF6',
  category TEXT NOT NULL DEFAULT 'General',
  recurrence TEXT NOT NULL DEFAULT 'none',
  reminder_minutes INTEGER,
  reminded_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS countdowns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Milestone',
  target_at INTEGER NOT NULL,
  color TEXT NOT NULL DEFAULT '#8B5CF6',
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS habits (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#10B981',
  icon TEXT NOT NULL DEFAULT 'flame',
  target_per_week INTEGER NOT NULL DEFAULT 7,
  reminder_time TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS habit_logs (
  id TEXT PRIMARY KEY,
  habit_id TEXT NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  date_key TEXT NOT NULL,
  completed INTEGER NOT NULL DEFAULT 1,
  note TEXT NOT NULL DEFAULT '',
  UNIQUE(habit_id, date_key)
);

CREATE TABLE IF NOT EXISTS timer_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mode TEXT NOT NULL,
  work_sec INTEGER NOT NULL,
  break_sec INTEGER NOT NULL,
  long_break_sec INTEGER NOT NULL,
  cycles INTEGER NOT NULL DEFAULT 4
);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  duration_sec INTEGER NOT NULL,
  completed INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS coding_logs (
  id TEXT PRIMARY KEY,
  date_key TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  problems_solved INTEGER NOT NULL DEFAULT 0,
  coding_minutes INTEGER NOT NULL DEFAULT 0,
  dsa_sessions INTEGER NOT NULL DEFAULT 0,
  commits INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  UNIQUE(date_key, source)
);

CREATE TABLE IF NOT EXISTS screen_time_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date_key TEXT NOT NULL,
  app_name TEXT NOT NULL,
  exe_path TEXT NOT NULL DEFAULT '',
  window_title TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Other',
  duration_sec INTEGER NOT NULL,
  is_idle INTEGER NOT NULL DEFAULT 0,
  recorded_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_screen_time_date ON screen_time_events(date_key, app_name);

CREATE TABLE IF NOT EXISTS app_categories (
  app_name TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  is_excluded INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS productivity_daily (
  date_key TEXT PRIMARY KEY,
  score REAL NOT NULL,
  breakdown_json TEXT NOT NULL,
  summary_text TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS productivity_weekly (
  week_start TEXT PRIMARY KEY,
  week_end TEXT NOT NULL,
  score REAL NOT NULL,
  daily_scores_json TEXT NOT NULL,
  breakdown_json TEXT NOT NULL,
  summary_text TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS quick_links (
  id TEXT PRIMARY KEY,
  group_name TEXT NOT NULL DEFAULT 'general',
  label TEXT NOT NULL,
  kind TEXT NOT NULL,
  target TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'link',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS weather_cache (
  id TEXT PRIMARY KEY,
  location_name TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  payload_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
`;

interface DefaultWidgetSpec {
  type: WidgetType;
  x: number;
  y: number;
  width?: number;
  height?: number;
  variant?: 'compact' | 'standard' | 'expanded';
}

const PROFILE_LAYOUTS: Array<{
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  widgets: DefaultWidgetSpec[];
}> = [
  {
    id: 'profile-developer',
    name: 'Developer',
    description: 'Balanced developer workspace with Clock, Tasks, Focus, Coding Heatmap & Productivity.',
    isActive: true,
    widgets: [
      { type: 'clock', x: 24, y: 24, width: 340, height: 280, variant: 'standard' },
      { type: 'todo', x: 24, y: 324, width: 340, height: 280, variant: 'standard' },
      { type: 'pomodoro', x: 384, y: 24, width: 340, height: 280, variant: 'standard' },
      { type: 'notes', x: 384, y: 324, width: 340, height: 280, variant: 'standard' },
      { type: 'coding-heatmap', x: 744, y: 24, width: 480, height: 220, variant: 'standard' },
      { type: 'productivity-score', x: 744, y: 264, width: 260, height: 220, variant: 'compact' },
      { type: 'dev-quick-access', x: 1024, y: 264, width: 260, height: 220, variant: 'compact' },
    ],
  },
  {
    id: 'profile-minimal',
    name: 'Minimal',
    description: 'Distraction-free essentials: Clock, To-Do, and Focus.',
    isActive: false,
    widgets: [
      { type: 'clock', x: 24, y: 24, width: 260, height: 220, variant: 'compact' },
      { type: 'todo', x: 24, y: 264, width: 340, height: 280, variant: 'standard' },
      { type: 'pomodoro', x: 304, y: 24, width: 260, height: 220, variant: 'compact' },
    ],
  },
  {
    id: 'profile-study',
    name: 'Study',
    description: 'Focused study setup with Notes, Calendar, Focus, and Countdowns.',
    isActive: false,
    widgets: [
      { type: 'clock', x: 24, y: 24, width: 260, height: 220, variant: 'compact' },
      { type: 'calendar', x: 24, y: 264, width: 340, height: 280, variant: 'standard' },
      { type: 'notes', x: 384, y: 24, width: 340, height: 280, variant: 'standard' },
      { type: 'pomodoro', x: 744, y: 24, width: 340, height: 280, variant: 'standard' },
      { type: 'countdown', x: 744, y: 324, width: 340, height: 280, variant: 'standard' },
    ],
  },
  {
    id: 'profile-full',
    name: 'Full Productivity',
    description: 'Complete desktop command setup with analytics, weather, notes, and quick links.',
    isActive: false,
    widgets: [
      { type: 'clock', x: 24, y: 24, width: 340, height: 280, variant: 'standard' },
      { type: 'weather', x: 24, y: 324, width: 340, height: 280, variant: 'standard' },
      { type: 'quick-links', x: 24, y: 624, width: 260, height: 220, variant: 'compact' },
      { type: 'todo', x: 384, y: 24, width: 340, height: 280, variant: 'standard' },
      { type: 'notes', x: 384, y: 324, width: 340, height: 280, variant: 'standard' },
      { type: 'coding-heatmap', x: 744, y: 24, width: 480, height: 220, variant: 'standard' },
      { type: 'productivity-score', x: 744, y: 264, width: 340, height: 280, variant: 'standard' },
    ],
  },
];

const DEFAULT_APP_CATEGORIES: Array<[string, string, number]> = [
  ['Code.exe', 'Development', 0],
  ['Code - Insiders.exe', 'Development', 0],
  ['Antigravity IDE.exe', 'Development', 0],
  ['DESKSPACE.exe', 'Other', 1],
  ['cursor.exe', 'Development', 0],
  ['idea64.exe', 'Development', 0],
  ['pycharm64.exe', 'Development', 0],
  ['WindowsTerminal.exe', 'Development', 0],
  ['pwsh.exe', 'Development', 0],
  ['powershell.exe', 'Development', 0],
  ['cmd.exe', 'Development', 0],
  ['git-bash.exe', 'Development', 0],
  ['mintty.exe', 'Development', 0],
  ['chrome.exe', 'Browser', 0],
  ['msedge.exe', 'Browser', 0],
  ['firefox.exe', 'Browser', 0],
  ['brave.exe', 'Browser', 0],
  ['Notion.exe', 'Productivity', 0],
  ['Obsidian.exe', 'Learning', 0],
  ['anki.exe', 'Learning', 0],
  ['Discord.exe', 'Communication', 0],
  ['Slack.exe', 'Communication', 0],
  ['Teams.exe', 'Communication', 0],
  ['Spotify.exe', 'Entertainment', 0],
  ['vlc.exe', 'Entertainment', 0],
  ['steam.exe', 'Entertainment', 0],
];

const DEFAULT_QUICK_LINKS: Array<[string, string, string, string, string, number]> = [
  ['developer', 'VS Code', 'command', 'code', 'code', 0],
  ['developer', 'Terminal', 'command', 'wt', 'terminal', 1],
  ['developer', 'Git Bash', 'app', 'C:\\Program Files\\Git\\git-bash.exe', 'git-branch', 2],
  ['developer', 'GitHub', 'url', 'https://github.com', 'github', 3],
  ['developer', 'LeetCode', 'url', 'https://leetcode.com/problemset/', 'cpu', 4],
  ['developer', 'Codeforces', 'url', 'https://codeforces.com', 'trophy', 5],
  ['developer', 'HackerRank', 'url', 'https://www.hackerrank.com', 'award', 6],
  ['developer', 'Localhost :3000', 'url', 'http://localhost:3000', 'globe', 7],
  ['general', 'GitHub', 'url', 'https://github.com', 'github', 0],
  ['general', 'Stack Overflow', 'url', 'https://stackoverflow.com', 'layers', 1],
  ['general', 'MDN Docs', 'url', 'https://developer.mozilla.org', 'book-open', 2],
  ['general', 'Projects Folder', 'folder', process.env.USERPROFILE || 'C:\\Users', 'folder', 3],
];

export function runMigrations(db: DatabaseLike): void {
  db.exec(MIGRATION_V1);

  const existing = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 1')
    .get() as { version: number } | undefined;

  if (!existing) {
    const now = Date.now();
    const seed = db.transaction(() => {
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(1, now);

      db.prepare('INSERT OR IGNORE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)').run(
        'app_settings',
        JSON.stringify(DEFAULT_APP_SETTINGS),
        now
      );

      const insertProfile = db.prepare(
        'INSERT OR IGNORE INTO layout_profiles (id, name, description, is_active, created_at) VALUES (?, ?, ?, ?, ?)'
      );
      const insertWidget = db.prepare(`
        INSERT INTO widget_instances (
          id, profile_id, widget_type, title, x, y, width, height,
          layout_variant, is_visible, is_locked, opacity, accent_override,
          config_json, z_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const profile of PROFILE_LAYOUTS) {
        insertProfile.run(profile.id, profile.name, profile.description, profile.isActive ? 1 : 0, now);
        profile.widgets.forEach((w, idx) => {
          const meta = WIDGET_CATALOG[w.type];
          insertWidget.run(
            `${profile.id}-${w.type}-${idx}`,
            profile.id,
            w.type,
            meta.name,
            w.x,
            w.y,
            w.width ?? meta.defaultWidth,
            w.height ?? meta.defaultHeight,
            w.variant ?? 'standard',
            1,
            0,
            null,
            null,
            JSON.stringify(meta.defaultConfig),
            idx,
            now,
            now
          );
        });
      }

      const insertCategory = db.prepare(
        'INSERT OR IGNORE INTO app_categories (app_name, category, is_excluded) VALUES (?, ?, ?)'
      );
      for (const [appName, cat, excluded] of DEFAULT_APP_CATEGORIES) {
        insertCategory.run(appName, cat, excluded);
      }

      const insertPreset = db.prepare(
        'INSERT OR IGNORE INTO timer_presets (id, name, mode, work_sec, break_sec, long_break_sec, cycles) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      insertPreset.run('preset-classic', 'Classic 25/5', 'pomodoro', 1500, 300, 900, 4);
      insertPreset.run('preset-deep', 'Deep Work 50/10', 'pomodoro', 3000, 600, 1200, 3);
      insertPreset.run('preset-sprint', 'DSA Sprint 45/10', 'pomodoro', 2700, 600, 900, 4);

      const insertLink = db.prepare(
        'INSERT OR IGNORE INTO quick_links (id, group_name, label, kind, target, icon, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const [groupName, label, kind, target, icon, sortOrder] of DEFAULT_QUICK_LINKS) {
        insertLink.run(crypto.randomUUID(), groupName, label, kind, target, icon, sortOrder);
      }

      // Create an initial welcome note so the Notes widget is immediately ready to write in
      db.prepare(
        'INSERT OR IGNORE INTO notes (id, title, content_md, tags_json, is_pinned, attachments_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        'note-welcome',
        'Scratchpad',
        '# Welcome to DESKSPACE\n\nStart writing Markdown notes, checklists, or code snippets here — everything saves automatically to local SQLite.\n\n- [ ] Organize today\'s tasks\n- [ ] Log a coding session\n\n```ts\nconst focus = true;\n```',
        JSON.stringify(['scratchpad']),
        1,
        '[]',
        now,
        now
      );
    });

    seed();
  }

  const v2 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 2')
    .get() as { version: number } | undefined;

  if (!v2) {
    const row = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
        const upgraded: AppSettings = {
          ...DEFAULT_APP_SETTINGS,
          ...parsed,
          glassOpacity: 0.36,
          glassBlur: 22,
          fontPreset: 'google-sans',
        };
        db.prepare('UPDATE app_settings SET value_json = ?, updated_at = ? WHERE key = ?').run(
          JSON.stringify(upgraded),
          Date.now(),
          'app_settings'
        );
      } catch {
        // ignore
      }
    }
    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      2,
      Date.now()
    );
  }

  const v3 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 3')
    .get() as { version: number } | undefined;

  if (!v3) {
    // Re-layout any widgets in profile-developer that overlap each other so desktop is clean
    const existing = db
      .prepare('SELECT id, widget_type, x, y, width, height FROM widget_instances WHERE profile_id = ?')
      .all('profile-developer') as Array<{
      id: string;
      widget_type: WidgetType;
      x: number;
      y: number;
      width: number;
      height: number;
    }>;

    const devDefaults = PROFILE_LAYOUTS[0].widgets;
    for (const w of existing) {
      const def = devDefaults.find((d) => d.type === w.widget_type);
      if (def) {
        db.prepare('UPDATE widget_instances SET x = ?, y = ?, width = ?, height = ? WHERE id = ?').run(
          def.x,
          def.y,
          def.width ?? 300,
          def.height ?? 300,
          w.id
        );
      } else if (w.x < 350 && w.y < 300) {
        // Move extra widgets (e.g. screen-time added earlier at 80,80) cleanly to the right column
        db.prepare('UPDATE widget_instances SET x = ?, y = ? WHERE id = ?').run(1192, 24, w.id);
      }
    }

    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      3,
      Date.now()
    );
  }

  const v4 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 4')
    .get() as { version: number } | undefined;

  if (!v4) {
    const row = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
        const upgraded: AppSettings = {
          ...DEFAULT_APP_SETTINGS,
          ...parsed,
          integrations: {
            ...DEFAULT_APP_SETTINGS.integrations,
            ...(parsed.integrations ?? {}),
            leetcodeUsername: 'ajit_m07',
          },
        };
        db.prepare('UPDATE app_settings SET value_json = ?, updated_at = ? WHERE key = ?').run(
          JSON.stringify(upgraded),
          Date.now(),
          'app_settings'
        );
      } catch {
        // ignore
      }
    }
    db.prepare("DELETE FROM coding_logs WHERE source != 'leetcode'").run();
    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      4,
      Date.now()
    );
  }

  const v5 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 5')
    .get() as { version: number } | undefined;

  if (!v5) {
    const row = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
        const upgraded: AppSettings = {
          ...DEFAULT_APP_SETTINGS,
          ...parsed,
          snapToGrid: true,
          gridSize: 20,
        };
        db.prepare('UPDATE app_settings SET value_json = ?, updated_at = ? WHERE key = ?').run(
          JSON.stringify(upgraded),
          Date.now(),
          'app_settings'
        );
      } catch {
        // ignore
      }
    }

    // Align default developer widgets onto clean 20px grid with 24px outer padding & 20px gutters
    const devDefaults = PROFILE_LAYOUTS[0].widgets;
    const existing = db
      .prepare('SELECT id, widget_type FROM widget_instances WHERE profile_id = ?')
      .all('profile-developer') as Array<{ id: string; widget_type: WidgetType }>;
    for (const w of existing) {
      const def = devDefaults.find((d) => d.type === w.widget_type);
      if (def) {
        db.prepare('UPDATE widget_instances SET x = ?, y = ?, width = ?, height = ? WHERE id = ?').run(
          def.x,
          def.y,
          def.width ?? 300,
          def.height ?? 300,
          w.id
        );
      }
    }

    db.prepare(
      'INSERT OR REPLACE INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?)'
    ).run('needs_grid_arrange', 'true', Date.now());

    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      5,
      Date.now()
    );
  }

  const v6 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 6')
    .get() as { version: number } | undefined;

  if (!v6) {
    const row = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
        const upgraded: AppSettings = {
          ...DEFAULT_APP_SETTINGS,
          ...parsed,
          glassBlur: parsed.glassBlur === 22 || parsed.glassBlur === undefined ? 0 : parsed.glassBlur,
        };
        db.prepare('UPDATE app_settings SET value_json = ?, updated_at = ? WHERE key = ?').run(
          JSON.stringify(upgraded),
          Date.now(),
          'app_settings'
        );
      } catch {
        // ignore
      }
    }
    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      6,
      Date.now()
    );
  }

  const v7 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 7')
    .get() as { version: number } | undefined;

  if (!v7) {
    const row = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
        if (parsed.layeringMode === 'pinned') {
          const upgraded: AppSettings = {
            ...DEFAULT_APP_SETTINGS,
            ...parsed,
            layeringMode: 'desktop',
          };
          db.prepare('UPDATE app_settings SET value_json = ?, updated_at = ? WHERE key = ?').run(
            JSON.stringify(upgraded),
            Date.now(),
            'app_settings'
          );
        }
      } catch {
        // ignore
      }
    }
    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      7,
      Date.now()
    );
  }

  const v8 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 8')
    .get() as { version: number } | undefined;

  if (!v8) {
    const row = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as Record<string, unknown>;
        if (parsed.glassBlur !== 0) {
          parsed.glassBlur = 0;
          db.prepare('UPDATE app_settings SET value_json = ? WHERE key = ?').run(
            JSON.stringify(parsed),
            'app_settings'
          );
        }
      } catch {
        // Ignore malformed settings JSON during migration.
      }
    }
    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      8,
      Date.now()
    );
  }

  const v9 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 9')
    .get() as { version: number } | undefined;

  if (!v9) {
    const rows = db
      .prepare('SELECT id, layout_variant FROM widget_instances')
      .all() as Array<{ id: string; layout_variant: 'compact' | 'standard' | 'expanded' }>;
    const now = Date.now();
    for (const r of rows) {
      const preset = variantToSizePreset(r.layout_variant);
      const dims = UNIFORM_WIDGET_SIZES[preset];
      db.prepare('UPDATE widget_instances SET width = ?, height = ?, updated_at = ? WHERE id = ?').run(
        dims.width,
        dims.height,
        now,
        r.id
      );
    }
    db.prepare(
      'INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
    ).run('needs_grid_arrange', 'force', now);
    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      9,
      now
    );
  }

  const v10 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 10')
    .get() as { version: number } | undefined;

  if (!v10) {
    const now = Date.now();
    const currentWeekStart = getWeekStartDateKey(toLocalDateKey(now));

    db.exec(`
      CREATE TABLE IF NOT EXISTS productivity_weekly (
        week_start TEXT PRIMARY KEY,
        week_end TEXT NOT NULL,
        score REAL NOT NULL,
        daily_scores_json TEXT NOT NULL,
        breakdown_json TEXT NOT NULL,
        summary_text TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    // Archive any prior weeks from productivity_daily into productivity_weekly before resetting current week
    const priorRows = db
      .prepare('SELECT * FROM productivity_daily WHERE date_key < ? ORDER BY date_key ASC')
      .all(currentWeekStart) as Array<{
      date_key: string;
      score: number;
      breakdown_json: string;
      summary_text: string;
      updated_at: number;
    }>;

    const byWeek = new Map<string, typeof priorRows>();
    for (const r of priorRows) {
      const ws = getWeekStartDateKey(r.date_key);
      const list = byWeek.get(ws) ?? [];
      list.push(r);
      byWeek.set(ws, list);
    }

    for (const [ws, rows] of byWeek.entries()) {
      const weekEnd = addDaysDateKey(ws, 6);
      const rowMap = new Map(rows.map((r) => [r.date_key, r]));
      const dailyScores = getWeekDays(ws).map((d) => ({
        dateKey: d.dateKey,
        dayLabel: d.dayLabel,
        score: Math.round(rowMap.get(d.dateKey)?.score ?? 0),
      }));
      const avgScore =
        rows.length > 0 ? Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length) : 0;
      const lastBreakdown = JSON.parse(rows[rows.length - 1].breakdown_json) as ProductivityBreakdown;
      db.prepare(`
        INSERT OR IGNORE INTO productivity_weekly (
          week_start, week_end, score, daily_scores_json, breakdown_json, summary_text, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        ws,
        weekEnd,
        avgScore,
        JSON.stringify(dailyScores),
        JSON.stringify(lastBreakdown),
        rows[rows.length - 1].summary_text,
        now
      );
    }

    // Clear previously created tasks and reset current week's daily entries to start clean at 0
    db.prepare('DELETE FROM task_subtasks').run();
    db.prepare('DELETE FROM tasks').run();
    db.prepare('DELETE FROM productivity_daily WHERE date_key >= ?').run(currentWeekStart);

    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      10,
      now
    );
  }

  const v11 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 11')
    .get() as { version: number } | undefined;

  if (!v11) {
    const now = Date.now();
    const alterStatements = [
      'ALTER TABLE tasks ADD COLUMN is_daily_routine INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE tasks ADD COLUMN routine_template_id TEXT',
      'ALTER TABLE tasks ADD COLUMN routine_date_key TEXT',
      "ALTER TABLE tasks ADD COLUMN sync_target TEXT NOT NULL DEFAULT 'none'",
    ];
    for (const sql of alterStatements) {
      try {
        db.exec(sql);
      } catch {
        // Column already exists on freshly created DBs
      }
    }

    // Rebalance scoring weights with Habits removed from Productivity
    const row = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;
    if (row) {
      try {
        const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
        const upgraded: AppSettings = {
          ...DEFAULT_APP_SETTINGS,
          ...parsed,
          scoringWeights: {
            tasks: parsed.scoringWeights?.tasks ?? 35,
            coding: 30,
            focus: 25,
            habits: 0,
            goals: parsed.scoringWeights?.goals ?? 10,
          },
        };
        db.prepare('UPDATE app_settings SET value_json = ?, updated_at = ? WHERE key = ?').run(
          JSON.stringify(upgraded),
          now,
          'app_settings'
        );
      } catch {
        // ignore
      }
    }

    db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      11,
      now
    );
  }

  const v12 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 12')
    .get() as { version: number } | undefined;

  if (!v12) {
    const now = Date.now();
    db.transaction(() => {
      db.prepare(
        'INSERT OR IGNORE INTO app_categories (app_name, category, is_excluded) VALUES (?, ?, ?)'
      ).run('Antigravity IDE.exe', 'Development', 0);
      db.prepare(
        'INSERT OR IGNORE INTO app_categories (app_name, category, is_excluded) VALUES (?, ?, ?)'
      ).run('DESKSPACE.exe', 'Other', 1);

      db.prepare("DELETE FROM screen_time_events WHERE LOWER(app_name) = 'deskspace.exe'").run();
      db.prepare(
        "UPDATE screen_time_events SET category = 'Development' WHERE LOWER(app_name) = 'antigravity ide.exe'"
      ).run();

      const aggregated = db
        .prepare(`
          SELECT
            date_key,
            MAX(app_name) AS app_name,
            MAX(exe_path) AS exe_path,
            MAX(window_title) AS window_title,
            category,
            SUM(duration_sec) AS duration_sec,
            is_idle,
            MAX(recorded_at) AS recorded_at
          FROM screen_time_events
          GROUP BY date_key, LOWER(app_name), category, is_idle
        `)
        .all() as Array<{
        date_key: string;
        app_name: string;
        exe_path: string;
        window_title: string;
        category: string;
        duration_sec: number;
        is_idle: number;
        recorded_at: number;
      }>;

      db.prepare('DELETE FROM screen_time_events').run();
      const ins = db.prepare(`
        INSERT INTO screen_time_events (
          date_key, app_name, exe_path, window_title, category, duration_sec, is_idle, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of aggregated) {
        ins.run(
          r.date_key,
          r.app_name,
          r.exe_path,
          r.window_title,
          r.category,
          r.duration_sec,
          r.is_idle,
          r.recorded_at
        );
      }

      db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        12,
        now
      );
    })();
  }

  const v13 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 13')
    .get() as { version: number } | undefined;

  if (!v13) {
    const now = Date.now();
    db.transaction(() => {
      db.prepare(
        "DELETE FROM widget_instances WHERE widget_type IN ('timer', 'screen-time', 'system-monitor', 'habit-tracker')"
      ).run();
      db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        13,
        now
      );
    })();
  }

  const v14 = db
    .prepare('SELECT version FROM schema_migrations WHERE version = 14')
    .get() as { version: number } | undefined;

  if (!v14) {
    const now = Date.now();
    db.transaction(() => {
      const cols = db.prepare('PRAGMA table_info(tasks)').all() as Array<{ name: string }>;
      if (!cols.some((c) => c.name === 'stay_on_top')) {
        db.prepare('ALTER TABLE tasks ADD COLUMN stay_on_top INTEGER NOT NULL DEFAULT 1').run();
      }
      db.prepare(
        "UPDATE tasks SET stay_on_top = CASE WHEN is_daily_routine = 1 OR recurrence = 'daily' THEN 1 ELSE 0 END"
      ).run();
      db.prepare('INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
        14,
        now
      );
    })();
  }
}
