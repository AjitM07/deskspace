import { Menu, Tray, app, nativeImage } from 'electron';
import { SettingsRepository } from './db/repositories/settingsRepo';
import { WidgetRepository } from './db/repositories/widgetRepo';
import { BackupService } from './services/backupService';
import { TimerEngine } from './services/timerEngine';
import { WindowManager } from './windows/windowManager';

export class TrayManager {
  private tray: Tray | null = null;

  constructor(
    private readonly iconPath: string,
    private readonly windowManager: WindowManager,
    private readonly settingsRepo: SettingsRepository,
    private readonly widgetRepo: WidgetRepository,
    private readonly timerEngine: TimerEngine,
    private readonly backupService: BackupService,
    private readonly onQuit: () => void
  ) {}

  init(): void {
    const img = nativeImage.createFromPath(this.iconPath);
    this.tray = new Tray(img.isEmpty() ? nativeImage.createEmpty() : img);
    this.tray.setToolTip('DESKSPACE — Desktop Productivity Ecosystem');
    this.tray.on('double-click', () => {
      this.windowManager.openControlCentre('overview');
    });
    this.refreshMenu();
  }

  refreshMenu(): void {
    if (!this.tray) return;
    const settings = this.settingsRepo.get();
    const profiles = this.widgetRepo.listProfiles();

    const menu = Menu.buildFromTemplate([
      {
        label: 'Open Control Centre',
        click: () => this.windowManager.openControlCentre('overview'),
      },
      {
        label: settings.widgetsVisible ? 'Hide All Widgets' : 'Show All Widgets',
        click: () => {
          this.settingsRepo.update({ widgetsVisible: !settings.widgetsVisible });
          this.windowManager.syncAllWidgets();
          this.windowManager.broadcast('settings:changed', this.settingsRepo.get());
          this.refreshMenu();
        },
      },
      {
        label: 'Peek Widgets Over Windows',
        click: () => this.windowManager.peekWidgets(),
      },
      {
        label: 'Auto-Arrange Widgets on Grid',
        click: () => {
          this.windowManager.autoArrangeOnGrid(false);
        },
      },
      { type: 'separator' },
      {
        label: 'Layout Profiles',
        submenu: profiles.map((p) => ({
          label: p.name,
          type: 'radio' as const,
          checked: p.isActive,
          click: () => {
            const nextProfiles = this.widgetRepo.activateProfile(p.id);
            this.windowManager.syncAllWidgets();
            this.windowManager.broadcast('profiles:changed', nextProfiles);
            this.refreshMenu();
          },
        })),
      },
      {
        label: 'Toggle Pomodoro',
        click: () => this.timerEngine.togglePomodoro(),
      },
      { type: 'separator' },
      {
        label: 'Create Backup Now',
        click: () => {
          void this.backupService.createSqliteBackup('manual');
        },
      },
      {
        label: 'Launch at Windows Startup',
        type: 'checkbox',
        checked: settings.launchAtStartup,
        click: (item) => {
          const enabled = item.checked;
          this.settingsRepo.update({ launchAtStartup: enabled });
          if (app.isPackaged) {
            app.setLoginItemSettings({ openAtLogin: enabled });
          }
          this.windowManager.broadcast('settings:changed', this.settingsRepo.get());
        },
      },
      { type: 'separator' },
      {
        label: 'Quit DESKSPACE',
        click: () => this.onQuit(),
      },
    ]);

    this.tray.setContextMenu(menu);
  }

  dispose(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
