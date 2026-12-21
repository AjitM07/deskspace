import { Notification, app, powerMonitor } from 'electron';
import path from 'node:path';
import { runMigrations } from './db/migrations';
import { CalendarRepository } from './db/repositories/calendarRepo';
import { CodingRepository } from './db/repositories/codingRepo';
import { HabitRepository } from './db/repositories/habitRepo';
import { NoteRepository } from './db/repositories/noteRepo';
import { ProductivityRepository } from './db/repositories/productivityRepo';
import { QuickLinkRepository } from './db/repositories/quickLinkRepo';
import { ScreenTimeRepository } from './db/repositories/screenTimeRepo';
import { SettingsRepository } from './db/repositories/settingsRepo';
import { TaskRepository } from './db/repositories/taskRepo';
import { TimerRepository } from './db/repositories/timerRepo';
import { WeatherRepository } from './db/repositories/weatherRepo';
import { WidgetRepository } from './db/repositories/widgetRepo';
import { openDatabase } from './db/sqlite';
import { AppContext, registerIpcHandlers } from './ipc/registerHandlers';
import { BackupService } from './services/backupService';
import { IntegrationsService } from './services/integrationsService';
import { ProductivityService } from './services/productivityService';
import { ReminderService } from './services/reminderService';
import { ScreenTimeService } from './services/screenTimeService';
import { SystemMonitorService } from './services/systemMonitorService';
import { TimerEngine } from './services/timerEngine';
import { WallpaperAccentService } from './services/wallpaperAccentService';
import { ShortcutsManager } from './shortcuts';
import { TrayManager } from './tray';
import { toLocalDateKey } from './utils/dateKey';
import { WindowManager, resolvePreloadAndRendererPaths } from './windows/windowManager';
import { syncWindowsStartup } from './win32/startupManager';
import { win32Bridge } from './win32/win32Bridge';

let isQuitting = false;

function showNativeNotification(title: string, body: string, iconPath: string): void {
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: iconPath });
    n.show();
  } catch (err) {
    console.warn('[DESKSPACE Notification]', err);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.setAppUserModelId('com.deskspace.app');
  // Coalesce same-origin widget windows into shared renderer processes (~500 MB RAM savings)
  app.commandLine.appendSwitch('renderer-process-limit', '2');

  let context: AppContext | null = null;
  let reminderService: ReminderService | null = null;
  let autoBackupTimer: NodeJS.Timeout | null = null;
  let autoSyncTimer: NodeJS.Timeout | null = null;
  let dayRolloverTimer: NodeJS.Timeout | null = null;

  app.on('second-instance', (_event, commandLine) => {
    context?.windowManager.syncAllWidgets();
    context?.windowManager.reapplyLayeringAll();
    if (!commandLine.includes('--startup')) {
      context?.windowManager.openControlCentre('overview');
    }
  });

  app.on('window-all-closed', () => {
    // Keep DESKSPACE running persistently in the system tray
  });

  app.whenReady().then(async () => {
    const userDataDir = app.getPath('userData');
    const dataDir = path.join(userDataDir, 'data');
    const attachmentsDir = path.join(userDataDir, 'attachments');
    const backupDir = path.join(userDataDir, 'backups');
    const dbPath = path.join(dataDir, 'deskspace.db');

    const db = openDatabase(dbPath);
    runMigrations(db);

    const settingsRepo = new SettingsRepository(db);
    const widgetRepo = new WidgetRepository(db);
    const taskRepo = new TaskRepository(db);
    const noteRepo = new NoteRepository(db);
    const calendarRepo = new CalendarRepository(db);
    const habitRepo = new HabitRepository(db);
    const timerRepo = new TimerRepository(db);
    const codingRepo = new CodingRepository(db);
    const screenTimeRepo = new ScreenTimeRepository(db);
    const productivityRepo = new ProductivityRepository(db);
    const quickLinkRepo = new QuickLinkRepository(db);
    const weatherRepo = new WeatherRepository(db);

    const paths = resolvePreloadAndRendererPaths();
    const windowManager = new WindowManager(
      paths.preloadPath,
      { devUrl: paths.devUrl, htmlPath: paths.htmlPath },
      paths.iconPath,
      widgetRepo,
      settingsRepo
    );

    const notify = (title: string, body: string) => showNativeNotification(title, body, paths.iconPath);

    const productivityService = new ProductivityService(
      productivityRepo,
      taskRepo,
      codingRepo,
      timerRepo,
      settingsRepo
    );

    // Spawn any enabled daily 12:00 AM routine tasks for today on startup
    taskRepo.ensureDailyRoutineTasksForDate();

    const timerEngine = new TimerEngine(
      timerRepo,
      (snap) => windowManager.broadcast('timer:snapshot', snap),
      notify,
      () => windowManager.broadcast('productivity:changed', productivityService.getOverview())
    );

    const screenTimeService = new ScreenTimeService(screenTimeRepo, settingsRepo, (summary) => {
      windowManager.broadcast('screentime:changed', summary);
    });

    const systemMonitorService = new SystemMonitorService((stats) => {
      windowManager.broadcast('system:stats', stats);
    });

    const integrationsService = new IntegrationsService(settingsRepo, weatherRepo, codingRepo);
    const backupService = new BackupService(db, dbPath, backupDir);
    const shortcutsManager = new ShortcutsManager(settingsRepo, windowManager);
    const wallpaperAccentService = new WallpaperAccentService(settingsRepo, () => {
      windowManager.broadcast('settings:changed', settingsRepo.get());
    });

    const shutdown = () => {
      if (isQuitting) return;
      isQuitting = true;
      if (autoBackupTimer) clearInterval(autoBackupTimer);
      if (autoSyncTimer) clearInterval(autoSyncTimer);
      if (dayRolloverTimer) clearInterval(dayRolloverTimer);
      reminderService?.stop();
      screenTimeService.stop();
      systemMonitorService.stop();
      wallpaperAccentService.stop();
      timerEngine.dispose();
      shortcutsManager.dispose();
      trayManager.dispose();
      windowManager.dispose();
      try {
        db.close();
      } catch {
        // ignore
      }
      app.quit();
    };

    const trayManager = new TrayManager(
      paths.iconPath,
      windowManager,
      settingsRepo,
      widgetRepo,
      timerEngine,
      backupService,
      shutdown
    );

    reminderService = new ReminderService(taskRepo, calendarRepo, habitRepo, notify);

    context = {
      dataDir,
      attachmentsDir,
      settingsRepo,
      widgetRepo,
      taskRepo,
      noteRepo,
      calendarRepo,
      habitRepo,
      timerRepo,
      codingRepo,
      screenTimeRepo,
      quickLinkRepo,
      timerEngine,
      screenTimeService,
      systemMonitorService,
      productivityService,
      integrationsService,
      wallpaperAccentService,
      backupService,
      windowManager,
      trayManager,
      shortcutsManager,
    };

    registerIpcHandlers(context);

    const settings = settingsRepo.get();
    syncWindowsStartup(settings.launchAtStartup);

    trayManager.init();
    shortcutsManager.registerAll();

    // Create & show desktop widgets FIRST before any heavy wallpaper/network startup work
    const arrangeFlag = db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('needs_grid_arrange') as { value_json: string } | undefined;
    if (arrangeFlag?.value_json === 'force') {
      db.prepare('DELETE FROM app_settings WHERE key = ?').run('needs_grid_arrange');
      windowManager.autoArrangeOnGrid(true);
    } else if (arrangeFlag?.value_json === 'true') {
      db.prepare('DELETE FROM app_settings WHERE key = ?').run('needs_grid_arrange');
      windowManager.autoArrangeOnGrid(false);
    } else {
      windowManager.syncAllWidgets();
    }
    windowManager.scheduleStartupStabilization();

    // Open Control Centre on explicit manual launch (not during Windows startup)
    if (
      (process.argv.includes('--open-control-centre') || !app.isPackaged) &&
      !process.argv.includes('--startup')
    ) {
      windowManager.openControlCentre('overview');
    }

    // Defer secondary background tasks slightly so Windows login widget rendering gets immediate priority
    setTimeout(() => {
      wallpaperAccentService.start();
      reminderService?.start();
    }, 1500);

    if (process.argv.includes('--smoke-test')) {
      setTimeout(() => {
        const mem = win32Bridge.getMemoryStats();
        const disks = win32Bridge.getDiskStats();
        const fg = win32Bridge.getForegroundApp();
        const report = {
          smokeTest: 'ok',
          dbEngine: db.engine,
          dbPath,
          profiles: widgetRepo.listProfiles().length,
          activeWidgets: widgetRepo.listWidgets().length,
          ramTotalBytes: mem.totalBytes,
          disksCount: disks.length,
          foregroundApp: fg?.appName ?? null,
        };
        const outArg = process.argv.find((a) => a.startsWith('--smoke-out='));
        if (outArg) {
          const outFile = outArg.slice('--smoke-out='.length);
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          require('node:fs').writeFileSync(outFile, JSON.stringify(report, null, 2), 'utf8');
        }
        console.log(JSON.stringify(report));
        shutdown();
      }, 3000);
    }

    // Auto-sync LeetCode (@ajit_m07) & GitHub heatmap every 30 minutes
    const autoSyncCoding = async () => {
      const cfg = settingsRepo.get().integrations;
      let updated = false;
      try {
        await integrationsService.syncLeetCode();
        updated = true;
      } catch {
        // offline or Cloudflare challenge; cached local SQLite profile remains intact
      }
      try {
        if (cfg.githubUsername.trim()) {
          await integrationsService.syncGitHub();
          updated = true;
        }
      } catch {
        // offline or transient network error; cached local SQLite heatmap remains intact
      }
      if (updated) {
        windowManager.broadcast('coding:changed', codingRepo.getSummary());
        windowManager.broadcast('productivity:changed', productivityService.getOverview());
      }
    };

    // Defer periodic initial backup & coding sync slightly so widget windows finish rendering first
    setTimeout(() => {
      if (isQuitting) return;
      if (backupService.listBackups().length === 0) {
        void backupService.createSqliteBackup('auto');
      }
      void autoSyncCoding();
    }, 2500);
    autoBackupTimer = setInterval(() => {
      void backupService.createSqliteBackup('auto');
    }, 6 * 60 * 60 * 1000);
    autoSyncTimer = setInterval(() => void autoSyncCoding(), 30 * 60_000);

    // Detect midnight / Monday rollover so daily 12 AM tasks, weekly productivity & coding reset at 00:00
    let lastDateKey = toLocalDateKey();
    const checkDayRollover = () => {
      const nowKey = toLocalDateKey();
      if (nowKey !== lastDateKey) {
        lastDateKey = nowKey;
        taskRepo.ensureDailyRoutineTasksForDate(nowKey);
        windowManager.broadcast('coding:changed', codingRepo.getSummary(nowKey));
        windowManager.broadcast('habits:changed', true);
        windowManager.broadcast('tasks:changed', taskRepo.list());
        windowManager.broadcast('productivity:changed', productivityService.getOverview(nowKey));
      }
    };
    dayRolloverTimer = setInterval(checkDayRollover, 60_000);

    powerMonitor.on('suspend', () => {
      screenTimeService.setSystemSuspendedOrLocked(true);
      windowManager.setPowerPaused(true);
      reminderService?.setPaused(true);
      wallpaperAccentService.setPaused(true);
    });
    powerMonitor.on('lock-screen', () => {
      screenTimeService.setSystemSuspendedOrLocked(true);
      windowManager.setPowerPaused(true);
      reminderService?.setPaused(true);
      wallpaperAccentService.setPaused(true);
    });
    powerMonitor.on('resume', () => {
      screenTimeService.setSystemSuspendedOrLocked(false);
      windowManager.setPowerPaused(false);
      reminderService?.setPaused(false);
      wallpaperAccentService.setPaused(false);
      timerEngine.recomputeClockValues(true);
      windowManager.broadcast('timer:snapshot', timerEngine.getSnapshot());
      windowManager.reapplyLayeringAll();
      wallpaperAccentService.syncNow(false);
      checkDayRollover();
    });
    powerMonitor.on('unlock-screen', () => {
      screenTimeService.setSystemSuspendedOrLocked(false);
      windowManager.setPowerPaused(false);
      reminderService?.setPaused(false);
      wallpaperAccentService.setPaused(false);
      windowManager.reapplyLayeringAll();
      wallpaperAccentService.syncNow(false);
      checkDayRollover();
    });
    powerMonitor.on('on-battery', () => {
      windowManager.refreshPowerPolicy();
      reminderService?.refreshPowerPolicy();
      wallpaperAccentService.refreshPowerPolicy();
    });
    powerMonitor.on('on-ac', () => {
      windowManager.refreshPowerPolicy();
      reminderService?.refreshPowerPolicy();
      wallpaperAccentService.refreshPowerPolicy();
    });

    app.on('before-quit', () => {
      if (!isQuitting) shutdown();
    });
  });
}
