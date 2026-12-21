import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  AppCategoryRuleInputSchema,
  CalendarEventInputSchema,
  CodingLogInputSchema,
  CountdownInputSchema,
  CreateWidgetSchema,
  HabitInputSchema,
  MoveResizeDeltaSchema,
  NoteInputSchema,
  OpenTargetSchema,
  QuickLinkInputSchema,
  TaskInputSchema,
  UpdateSettingsSchema,
  UpdateWidgetSchema,
  WidgetSizePresetSchema,
  WidgetThemeSchema,
} from '@shared/schemas';
import { AppSettings } from '@shared/types';
import { CalendarRepository } from '../db/repositories/calendarRepo';
import { CodingRepository } from '../db/repositories/codingRepo';
import { HabitRepository } from '../db/repositories/habitRepo';
import { NoteRepository } from '../db/repositories/noteRepo';
import { QuickLinkRepository } from '../db/repositories/quickLinkRepo';
import { ScreenTimeRepository } from '../db/repositories/screenTimeRepo';
import { SettingsRepository } from '../db/repositories/settingsRepo';
import { TaskRepository } from '../db/repositories/taskRepo';
import { TimerRepository } from '../db/repositories/timerRepo';
import { WidgetRepository } from '../db/repositories/widgetRepo';
import { BackupService } from '../services/backupService';
import { IntegrationsService } from '../services/integrationsService';
import { ProductivityService } from '../services/productivityService';
import { ScreenTimeService } from '../services/screenTimeService';
import { SystemMonitorService } from '../services/systemMonitorService';
import { TimerEngine } from '../services/timerEngine';
import { WallpaperAccentService } from '../services/wallpaperAccentService';
import { ShortcutsManager } from '../shortcuts';
import { TrayManager } from '../tray';
import { toLocalDateKey } from '../utils/dateKey';
import { WindowManager } from '../windows/windowManager';
import { syncWindowsStartup } from '../win32/startupManager';

export interface AppContext {
  dataDir: string;
  attachmentsDir: string;
  settingsRepo: SettingsRepository;
  widgetRepo: WidgetRepository;
  taskRepo: TaskRepository;
  noteRepo: NoteRepository;
  calendarRepo: CalendarRepository;
  habitRepo: HabitRepository;
  timerRepo: TimerRepository;
  codingRepo: CodingRepository;
  screenTimeRepo: ScreenTimeRepository;
  quickLinkRepo: QuickLinkRepository;
  timerEngine: TimerEngine;
  screenTimeService: ScreenTimeService;
  systemMonitorService: SystemMonitorService;
  productivityService: ProductivityService;
  integrationsService: IntegrationsService;
  wallpaperAccentService: WallpaperAccentService;
  backupService: BackupService;
  windowManager: WindowManager;
  trayManager: TrayManager;
  shortcutsManager: ShortcutsManager;
}

const SAFE_COMMANDS = new Set(['code', 'wt', 'cmd', 'powershell', 'pwsh', 'explorer']);

export function registerIpcHandlers(ctx: AppContext): void {
  const broadcastProductivity = () => {
    const overview = ctx.productivityService.getOverview();
    ctx.windowManager.broadcast('productivity:changed', overview);
  };

  const syncedCodingTasks = new Set<string>();
  const syncedFocusTasks = new Set<string>();

  const syncCompletedTaskToWidgets = (task: {
    id: string;
    title: string;
    syncTarget: 'none' | 'habit' | 'coding' | 'focus' | 'all';
  }) => {
    if (task.syncTarget === 'none') return;
    const todayKey = toLocalDateKey();

    if (task.syncTarget === 'habit' || task.syncTarget === 'all') {
      const habits = ctx.habitRepo.listHabits(false);
      let habit = habits.find(
        (h) => h.name.trim().toLowerCase() === task.title.trim().toLowerCase()
      );
      if (!habit) {
        habit = ctx.habitRepo.upsertHabit({ name: task.title.trim() });
      }
      const alreadyDone = ctx.habitRepo
        .listLogs(todayKey)
        .some((l) => l.habitId === habit!.id && l.dateKey === todayKey && l.completed);
      if (!alreadyDone) {
        ctx.habitRepo.toggleLog(habit.id, todayKey);
      }
      ctx.windowManager.broadcast('habits:changed', true);
    }

    if ((task.syncTarget === 'coding' || task.syncTarget === 'all') && !syncedCodingTasks.has(task.id)) {
      syncedCodingTasks.add(task.id);
      ctx.codingRepo.upsertLog({
        dateKey: todayKey,
        source: 'manual',
        problemsSolved: 1,
        dsaSessions: 1,
        accumulate: true,
      });
      ctx.windowManager.broadcast('coding:changed', ctx.codingRepo.getSummary());
    }

    if ((task.syncTarget === 'focus' || task.syncTarget === 'all') && !syncedFocusTasks.has(task.id)) {
      syncedFocusTasks.add(task.id);
      const now = Date.now();
      ctx.timerRepo.recordSession({
        mode: 'pomodoro',
        label: task.title,
        taskId: task.id,
        startedAt: now - 25 * 60_000,
        endedAt: now,
        durationSec: 25 * 60,
        completed: true,
      });
      ctx.windowManager.broadcast('timer:snapshot', ctx.timerEngine.getSnapshot());
    }
  };

  // Window & App Control
  ipcMain.handle('app:open-control-centre', (_e, tab?: string) => {
    ctx.windowManager.openControlCentre(typeof tab === 'string' ? tab : undefined);
    return true;
  });

  ipcMain.handle('app:control-centre-action', (_e, action: 'minimize' | 'maximize' | 'close') => {
    const valid = z.enum(['minimize', 'maximize', 'close']).parse(action);
    ctx.windowManager.controlCentreAction(valid);
    return true;
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    dataDir: ctx.dataDir,
    platform: process.platform,
  }));

  // Settings
  ipcMain.handle('settings:get', () => ctx.settingsRepo.get());
  ipcMain.handle('settings:sync-wallpaper-accent', () => {
    ctx.wallpaperAccentService.syncNow(true);
    const next = ctx.settingsRepo.get();
    ctx.windowManager.broadcast('settings:changed', next);
    return next;
  });
  ipcMain.handle('settings:preview', (_e, partial?: Partial<AppSettings> | null) => {
    if (!partial) {
      return ctx.windowManager.setAppearancePreview(null);
    }
    const validated = UpdateSettingsSchema.pick({
      widgetTheme: true,
      themeMode: true,
      glassOpacity: true,
      cornerRadius: true,
      fontPreset: true,
      layeringMode: true,
      snapToGrid: true,
    }).parse(partial) as Partial<AppSettings>;
    return ctx.windowManager.setAppearancePreview(validated);
  });
  ipcMain.handle('settings:update', (_e, partial: Partial<AppSettings>) => {
    const validated = {
      ...(UpdateSettingsSchema.parse(partial ?? {}) as Partial<AppSettings>),
      glassBlur: 0,
    };
    const prev = ctx.settingsRepo.get();
    const next = ctx.settingsRepo.update(validated);
    ctx.windowManager.setAppearancePreview(null);

    if (prev.launchAtStartup !== next.launchAtStartup && app.isPackaged) {
      syncWindowsStartup(next.launchAtStartup);
    }
    if (
      prev.layeringMode !== next.layeringMode ||
      prev.themeMode !== next.themeMode ||
      prev.widgetTheme !== next.widgetTheme ||
      prev.cornerRadius !== next.cornerRadius ||
      prev.glassOpacity !== next.glassOpacity ||
      prev.fontPreset !== next.fontPreset
    ) {
      ctx.windowManager.reapplyLayeringAll(next);
    }
    if (prev.widgetsVisible !== next.widgetsVisible) {
      ctx.windowManager.syncAllWidgets();
    }
    if (JSON.stringify(prev.shortcuts) !== JSON.stringify(next.shortcuts)) {
      ctx.shortcutsManager.registerAll();
    }

    ctx.trayManager.refreshMenu();
    ctx.windowManager.broadcast('settings:changed', next);
    broadcastProductivity();
    return next;
  });

  // Layout Profiles & Widgets
  ipcMain.handle('profiles:list', () => ctx.widgetRepo.listProfiles());
  ipcMain.handle('profiles:activate', (_e, profileId: string) => {
    const id = z.string().min(1).parse(profileId);
    const profiles = ctx.widgetRepo.activateProfile(id);
    ctx.windowManager.syncAllWidgets();
    ctx.trayManager.refreshMenu();
    ctx.windowManager.broadcast('profiles:changed', profiles);
    return profiles;
  });
  ipcMain.handle('profiles:create', (_e, input: { name: string; description?: string; cloneFromProfileId?: string }) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(60),
        description: z.string().max(200).optional(),
        cloneFromProfileId: z.string().optional(),
      })
      .parse(input);
    const profile = ctx.widgetRepo.createProfile(parsed.name, parsed.description ?? '', parsed.cloneFromProfileId);
    ctx.windowManager.broadcast('profiles:changed', ctx.widgetRepo.listProfiles());
    ctx.trayManager.refreshMenu();
    return profile;
  });
  ipcMain.handle('profiles:delete', (_e, profileId: string) => {
    const id = z.string().min(1).parse(profileId);
    ctx.widgetRepo.deleteProfile(id);
    ctx.windowManager.syncAllWidgets();
    ctx.trayManager.refreshMenu();
    const profiles = ctx.widgetRepo.listProfiles();
    ctx.windowManager.broadcast('profiles:changed', profiles);
    return profiles;
  });

  ipcMain.handle('widgets:list', (_e, profileId?: string) => ctx.widgetRepo.listWidgets(profileId));
  ipcMain.handle('widgets:get', (_e, id: string) => ctx.widgetRepo.getWidget(z.string().min(1).parse(id)));
  ipcMain.handle('widgets:create', (_e, raw) => {
    const input = CreateWidgetSchema.parse(raw);
    const created = ctx.widgetRepo.createWidget(input);
    const placed = ctx.windowManager.ensureWidgetNonOverlapping(created.id) ?? created;
    ctx.windowManager.syncAllWidgets();
    return placed;
  });
  ipcMain.handle('widgets:duplicate', (_e, id: string) => {
    const dup = ctx.widgetRepo.duplicateWidget(z.string().min(1).parse(id));
    const placed = dup ? (ctx.windowManager.ensureWidgetNonOverlapping(dup.id) ?? dup) : null;
    ctx.windowManager.syncAllWidgets();
    return placed;
  });
  ipcMain.handle('widgets:update', (_e, raw) => {
    const input = UpdateWidgetSchema.parse(raw);
    const { id, ...patch } = input;
    const updated = ctx.widgetRepo.updateWidget(id, patch);
    const placed =
      updated && (patch.isVisible === true || patch.x !== undefined || patch.y !== undefined || patch.width !== undefined || patch.height !== undefined)
        ? (ctx.windowManager.ensureWidgetNonOverlapping(updated.id) ?? updated)
        : updated;
    ctx.windowManager.syncAllWidgets();
    return placed;
  });
  ipcMain.handle('widgets:reset', (_e, id: string) => {
    const updated = ctx.widgetRepo.resetWidget(z.string().min(1).parse(id));
    const placed = updated ? (ctx.windowManager.ensureWidgetNonOverlapping(updated.id) ?? updated) : null;
    ctx.windowManager.syncAllWidgets();
    return placed;
  });
  ipcMain.handle('widgets:set-size', (_e, id: string, size: string) => {
    const parsedId = z.string().min(1).parse(id);
    const parsedSize = WidgetSizePresetSchema.parse(size);
    const updated = ctx.widgetRepo.setWidgetSize(parsedId, parsedSize);
    const placed = updated ? (ctx.windowManager.ensureWidgetNonOverlapping(updated.id) ?? updated) : null;
    ctx.windowManager.syncAllWidgets();
    return placed;
  });
  ipcMain.handle('widgets:delete', (_e, id: string) => {
    const ok = ctx.widgetRepo.deleteWidget(z.string().min(1).parse(id));
    ctx.windowManager.syncAllWidgets();
    return ok;
  });
  ipcMain.handle('widgets:move-resize', (_e, raw, commit = false) => {
    const input = MoveResizeDeltaSchema.parse(raw);
    return ctx.windowManager.moveOrResizeWidget({ ...input, commit: Boolean(commit) });
  });
  ipcMain.handle('widgets:begin-drag', (_e, id: string) => {
    ctx.windowManager.beginWidgetDrag(z.string().min(1).parse(id));
    return true;
  });
  ipcMain.handle(
    'widgets:begin-resize',
    (_e, id: string, dir: 'e' | 's' | 'w' | 'n' | 'se' | 'sw' | 'ne' | 'nw') => {
      const validDir = z.enum(['e', 's', 'w', 'n', 'se', 'sw', 'ne', 'nw']).parse(dir);
      ctx.windowManager.beginWidgetResize(z.string().min(1).parse(id), validDir);
      return true;
    }
  );
  ipcMain.handle('widgets:set-focus', (_e, widgetId: string, focused: boolean) => {
    ctx.windowManager.setWidgetInteractiveFocus(z.string().min(1).parse(widgetId), Boolean(focused));
    return true;
  });
  ipcMain.handle('widgets:peek', () => {
    ctx.windowManager.peekWidgets();
    return true;
  });
  ipcMain.handle('widgets:auto-arrange', (_e, includeLocked = false) =>
    ctx.windowManager.autoArrangeOnGrid(Boolean(includeLocked))
  );
  ipcMain.handle('widgets:apply-theme-all', (_e, theme: string) => {
    const validTheme = WidgetThemeSchema.parse(theme);
    const nextSettings = ctx.settingsRepo.update({ widgetTheme: validTheme });
    ctx.widgetRepo.clearThemeOverrides();
    ctx.windowManager.reapplyLayeringAll();
    ctx.windowManager.syncAllWidgets();
    ctx.trayManager.refreshMenu();
    ctx.windowManager.broadcast('settings:changed', nextSettings);
    return nextSettings;
  });

  // Tasks
  ipcMain.handle('tasks:list', () => {
    ctx.taskRepo.ensureDailyRoutineTasksForDate();
    return ctx.taskRepo.list();
  });
  ipcMain.handle('tasks:upsert', (_e, raw) => {
    const input = TaskInputSchema.parse(raw);
    const saved = ctx.taskRepo.upsert(input);
    ctx.windowManager.broadcast('tasks:changed', ctx.taskRepo.list());
    broadcastProductivity();
    return saved;
  });
  ipcMain.handle('tasks:toggle', (_e, id: string) => {
    const res = ctx.taskRepo.toggleComplete(z.string().min(1).parse(id));
    if (res?.updated.status === 'done' && res.updated.syncTarget !== 'none') {
      syncCompletedTaskToWidgets(res.updated);
    }
    ctx.windowManager.broadcast('tasks:changed', ctx.taskRepo.list());
    broadcastProductivity();
    return res;
  });
  ipcMain.handle('tasks:toggle-subtask', (_e, subtaskId: string) => {
    const updated = ctx.taskRepo.toggleSubtask(z.string().min(1).parse(subtaskId));
    ctx.windowManager.broadcast('tasks:changed', ctx.taskRepo.list());
    return updated;
  });
  ipcMain.handle('tasks:reorder', (_e, orderedIds: string[]) => {
    ctx.taskRepo.reorder(z.array(z.string().min(1)).parse(orderedIds));
    ctx.windowManager.broadcast('tasks:changed', ctx.taskRepo.list());
    return true;
  });
  ipcMain.handle('tasks:delete', (_e, id: string) => {
    const ok = ctx.taskRepo.delete(z.string().min(1).parse(id));
    ctx.windowManager.broadcast('tasks:changed', ctx.taskRepo.list());
    broadcastProductivity();
    return ok;
  });

  // Notes
  ipcMain.handle('notes:list', (_e, query?: string) => ctx.noteRepo.list(typeof query === 'string' ? query : undefined));
  ipcMain.handle('notes:upsert', (_e, raw) => {
    const input = NoteInputSchema.parse(raw);
    const saved = ctx.noteRepo.upsert(input);
    ctx.windowManager.broadcast('notes:changed', ctx.noteRepo.list());
    return saved;
  });
  ipcMain.handle('notes:delete', (_e, id: string) => {
    const ok = ctx.noteRepo.delete(z.string().min(1).parse(id));
    ctx.windowManager.broadcast('notes:changed', ctx.noteRepo.list());
    return ok;
  });
  ipcMain.handle('notes:attach-file', async (_e, noteId: string) => {
    const id = z.string().min(1).parse(noteId);
    const res = await dialog.showOpenDialog({
      title: 'Attach file to note',
      properties: ['openFile'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const src = res.filePaths[0];
    const stat = fs.statSync(src);
    const ext = path.extname(src);
    const safeName = path.basename(src).replace(/[^a-zA-Z0-9._-]/g, '_');
    const attId = `${Date.now()}-${safeName}`;
    const destDir = path.join(ctx.attachmentsDir, id);
    fs.mkdirSync(destDir, { recursive: true });
    const dest = path.join(destDir, attId.endsWith(ext) ? attId : `${attId}${ext}`);
    fs.copyFileSync(src, dest);
    const updated = ctx.noteRepo.addAttachment(id, {
      id: attId,
      name: path.basename(src),
      path: dest,
      size: stat.size,
      addedAt: Date.now(),
    });
    ctx.windowManager.broadcast('notes:changed', ctx.noteRepo.list());
    return updated;
  });
  ipcMain.handle('notes:remove-attachment', (_e, noteId: string, attachmentId: string) => {
    const updated = ctx.noteRepo.removeAttachment(
      z.string().min(1).parse(noteId),
      z.string().min(1).parse(attachmentId)
    );
    ctx.windowManager.broadcast('notes:changed', ctx.noteRepo.list());
    return updated;
  });

  // Calendar & Countdowns
  ipcMain.handle('calendar:list-events', () => ctx.calendarRepo.listEvents());
  ipcMain.handle('calendar:upsert-event', (_e, raw) => {
    const input = CalendarEventInputSchema.parse(raw);
    const saved = ctx.calendarRepo.upsertEvent(input);
    ctx.windowManager.broadcast('calendar:changed', ctx.calendarRepo.listEvents());
    return saved;
  });
  ipcMain.handle('calendar:delete-event', (_e, id: string) => {
    const ok = ctx.calendarRepo.deleteEvent(z.string().min(1).parse(id));
    ctx.windowManager.broadcast('calendar:changed', ctx.calendarRepo.listEvents());
    return ok;
  });

  ipcMain.handle('countdowns:list', () => ctx.calendarRepo.listCountdowns());
  ipcMain.handle('countdowns:upsert', (_e, raw) => {
    const input = CountdownInputSchema.parse(raw);
    const saved = ctx.calendarRepo.upsertCountdown(input);
    ctx.windowManager.broadcast('countdowns:changed', ctx.calendarRepo.listCountdowns());
    return saved;
  });
  ipcMain.handle('countdowns:delete', (_e, id: string) => {
    const ok = ctx.calendarRepo.deleteCountdown(z.string().min(1).parse(id));
    ctx.windowManager.broadcast('countdowns:changed', ctx.calendarRepo.listCountdowns());
    return ok;
  });

  // Habits
  ipcMain.handle('habits:list', () => ({
    habits: ctx.habitRepo.listHabits(false),
    logs: ctx.habitRepo.listLogs(),
    streaks: Object.fromEntries(
      ctx.habitRepo.listHabits(false).map((h) => [h.id, ctx.habitRepo.computeHabitStreak(h.id)])
    ),
  }));
  ipcMain.handle('habits:upsert', (_e, raw) => {
    const input = HabitInputSchema.parse(raw);
    const saved = ctx.habitRepo.upsertHabit(input);
    ctx.windowManager.broadcast('habits:changed', true);
    return saved;
  });
  ipcMain.handle('habits:delete', (_e, id: string) => {
    const ok = ctx.habitRepo.deleteHabit(z.string().min(1).parse(id));
    ctx.windowManager.broadcast('habits:changed', true);
    return ok;
  });
  ipcMain.handle('habits:toggle-log', (_e, habitId: string, dateKey: string) => {
    const hId = z.string().min(1).parse(habitId);
    const dk = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).parse(dateKey);
    const completed = ctx.habitRepo.toggleLog(hId, dk);
    ctx.windowManager.broadcast('habits:changed', true);
    return completed;
  });

  // Timers & Pomodoro
  ipcMain.handle('timer:snapshot', () => ctx.timerEngine.getSnapshot());
  ipcMain.handle('timer:presets', () => ctx.timerRepo.listPresets());
  ipcMain.handle('timer:sessions', (_e, limit = 50) => ctx.timerRepo.listSessions(Number(limit) || 50));
  ipcMain.handle('timer:action', (_e, action: string, payload?: Record<string, unknown>) => {
    switch (action) {
      case 'sw:start':
        return ctx.timerEngine.startStopwatch();
      case 'sw:pause':
        return ctx.timerEngine.pauseStopwatch();
      case 'sw:reset':
        return ctx.timerEngine.resetStopwatch();
      case 'sw:lap':
        return ctx.timerEngine.lapStopwatch();
      case 'cd:add':
        return ctx.timerEngine.addCountdown(String(payload?.name ?? 'Timer'), Number(payload?.durationSec ?? 300));
      case 'cd:start':
        return ctx.timerEngine.startCountdown(String(payload?.id ?? ''));
      case 'cd:pause':
        return ctx.timerEngine.pauseCountdown(String(payload?.id ?? ''));
      case 'cd:reset':
        return ctx.timerEngine.resetCountdown(String(payload?.id ?? ''));
      case 'cd:delete':
        return ctx.timerEngine.deleteCountdown(String(payload?.id ?? ''));
      case 'pomo:start':
        return ctx.timerEngine.startPomodoro();
      case 'pomo:pause':
        return ctx.timerEngine.pausePomodoro();
      case 'pomo:toggle':
        return ctx.timerEngine.togglePomodoro();
      case 'pomo:reset':
        return ctx.timerEngine.resetPomodoro();
      case 'pomo:skip':
        return ctx.timerEngine.skipPomodoroPhase();
      case 'pomo:configure':
        return ctx.timerEngine.configurePomodoro({
          workSec: payload?.workSec !== undefined ? Number(payload.workSec) : undefined,
          shortBreakSec: payload?.shortBreakSec !== undefined ? Number(payload.shortBreakSec) : undefined,
          longBreakSec: payload?.longBreakSec !== undefined ? Number(payload.longBreakSec) : undefined,
          totalCycles: payload?.totalCycles !== undefined ? Number(payload.totalCycles) : undefined,
          linkedTaskId: payload?.linkedTaskId !== undefined ? (payload.linkedTaskId as string | null) : undefined,
          linkedTaskTitle:
            payload?.linkedTaskTitle !== undefined ? (payload.linkedTaskTitle as string | null) : undefined,
          focusMode: payload?.focusMode !== undefined ? Boolean(payload.focusMode) : undefined,
        });
      default:
        throw new Error(`Unknown timer action: ${action}`);
    }
  });

  // Coding Consistency & Integrations
  ipcMain.handle('coding:summary', () => ctx.codingRepo.getSummary());
  ipcMain.handle('coding:log', (_e, raw) => {
    const input = CodingLogInputSchema.parse(raw);
    const saved = ctx.codingRepo.upsertLog({ ...input, accumulate: true });
    ctx.windowManager.broadcast('coding:changed', ctx.codingRepo.getSummary());
    broadcastProductivity();
    return saved;
  });
  ipcMain.handle('coding:sync-github', async () => {
    const res = await ctx.integrationsService.syncGitHub();
    ctx.windowManager.broadcast('coding:changed', ctx.codingRepo.getSummary());
    broadcastProductivity();
    return res;
  });
  ipcMain.handle('coding:sync-leetcode', async () => {
    const res = await ctx.integrationsService.syncLeetCode();
    ctx.windowManager.broadcast('coding:changed', ctx.codingRepo.getSummary());
    broadcastProductivity();
    return res;
  });
  ipcMain.handle('coding:open-leetcode-verify', () => {
    const win = new BrowserWindow({
      width: 980,
      height: 740,
      title: 'Verify LeetCode Profile (@ajit_m07)',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    void win.loadURL('https://leetcode.com/u/ajit_m07/');
    const trySync = async () => {
      try {
        await ctx.integrationsService.syncLeetCode();
        ctx.windowManager.broadcast('coding:changed', ctx.codingRepo.getSummary());
        broadcastProductivity();
      } catch {
        // user may still be completing verification
      }
    };
    win.webContents.on('did-finish-load', () => {
      void trySync();
    });
    win.on('closed', () => {
      void trySync();
    });
    return true;
  });

  // Screen Time
  ipcMain.handle('screentime:summary', (_e, dateKey?: string) =>
    ctx.screenTimeService.getSummary(typeof dateKey === 'string' ? dateKey : undefined)
  );
  ipcMain.handle('screentime:rules', () => ctx.screenTimeRepo.listCategoryRules());
  ipcMain.handle('screentime:upsert-rule', (_e, raw) => {
    const rule = AppCategoryRuleInputSchema.parse(raw);
    const saved = ctx.screenTimeRepo.upsertCategoryRule(rule);
    ctx.windowManager.broadcast('screentime:changed', ctx.screenTimeService.getSummary());
    broadcastProductivity();
    return saved;
  });
  ipcMain.handle('screentime:clear', () => {
    ctx.screenTimeRepo.clearData();
    ctx.windowManager.broadcast('screentime:changed', ctx.screenTimeService.getSummary());
    broadcastProductivity();
    return true;
  });

  // Productivity Score
  ipcMain.handle('productivity:overview', () => ctx.productivityService.getOverview());

  // System Monitor
  ipcMain.handle('system:stats', () => ctx.systemMonitorService.getLatest());

  // Weather
  ipcMain.handle('weather:get', (_e, force = false) => ctx.integrationsService.fetchWeather(Boolean(force)));

  // Quick Links & Secure OS Launchers
  ipcMain.handle('links:list', (_e, groupName?: 'general' | 'developer') => ctx.quickLinkRepo.list(groupName));
  ipcMain.handle('links:upsert', (_e, raw) => {
    const input = QuickLinkInputSchema.parse(raw);
    const saved = ctx.quickLinkRepo.upsert(input);
    ctx.windowManager.broadcast('links:changed', ctx.quickLinkRepo.list());
    return saved;
  });
  ipcMain.handle('links:reorder', (_e, orderedIds: string[]) => {
    ctx.quickLinkRepo.reorder(z.array(z.string().min(1)).parse(orderedIds));
    ctx.windowManager.broadcast('links:changed', ctx.quickLinkRepo.list());
    return true;
  });
  ipcMain.handle('links:delete', (_e, id: string) => {
    const ok = ctx.quickLinkRepo.delete(z.string().min(1).parse(id));
    ctx.windowManager.broadcast('links:changed', ctx.quickLinkRepo.list());
    return ok;
  });
  ipcMain.handle('links:open', async (_e, raw) => {
    const { kind, target } = OpenTargetSchema.parse(raw);
    if (kind === 'url') {
      const parsed = new URL(target);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only http and https URLs are permitted');
      }
      await shell.openExternal(parsed.toString());
      return true;
    }
    if (kind === 'folder' || kind === 'file' || kind === 'app') {
      const err = await shell.openPath(target);
      if (err) throw new Error(err);
      return true;
    }
    if (kind === 'command') {
      const cmdName = target.trim().toLowerCase();
      if (!SAFE_COMMANDS.has(cmdName)) {
        throw new Error(`Command "${cmdName}" is not in the allowed launcher list`);
      }
      execFile(cmdName, { windowsHide: true }, () => {
        // detached launch
      });
      return true;
    }
    return false;
  });

  // Backups & Export
  ipcMain.handle('backup:list', () => ctx.backupService.listBackups());
  ipcMain.handle('backup:create', () => ctx.backupService.createSqliteBackup('manual'));
  ipcMain.handle('backup:export-json', async () => {
    const res = await dialog.showSaveDialog({
      title: 'Export DESKSPACE Data (JSON)',
      defaultPath: `deskspace-export-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON Files', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return null;
    return ctx.backupService.exportFullJson(res.filePath);
  });
  ipcMain.handle('backup:export-tasks-csv', async () => {
    const res = await dialog.showSaveDialog({
      title: 'Export Tasks (CSV)',
      defaultPath: `deskspace-tasks-${new Date().toISOString().slice(0, 10)}.csv`,
      filters: [{ name: 'CSV Files', extensions: ['csv'] }],
    });
    if (res.canceled || !res.filePath) return null;
    return ctx.backupService.exportTasksCsv(res.filePath);
  });
  ipcMain.handle('backup:restore-file', async (_e, existingBackupPath?: string) => {
    let sourcePath = existingBackupPath;
    if (!sourcePath) {
      const res = await dialog.showOpenDialog({
        title: 'Restore DESKSPACE Backup',
        filters: [{ name: 'DESKSPACE Backup', extensions: ['json', 'db'] }],
        properties: ['openFile'],
      });
      if (res.canceled || res.filePaths.length === 0) return false;
      sourcePath = res.filePaths[0];
    }
    ctx.backupService.restoreFromBackupFile(sourcePath);
    if (sourcePath.endsWith('.db')) {
      app.relaunch();
      app.exit(0);
    }
    ctx.windowManager.syncAllWidgets();
    ctx.windowManager.broadcast('settings:changed', ctx.settingsRepo.get());
    return true;
  });
}
