import { globalShortcut } from 'electron';
import { SettingsRepository } from './db/repositories/settingsRepo';
import { TimerEngine } from './services/timerEngine';
import { WindowManager } from './windows/windowManager';

export class ShortcutsManager {
  constructor(
    private readonly settingsRepo: SettingsRepository,
    private readonly windowManager: WindowManager,
    private readonly timerEngine: TimerEngine
  ) {}

  registerAll(): { registered: string[]; failed: string[] } {
    globalShortcut.unregisterAll();
    const { shortcuts } = this.settingsRepo.get();
    const registered: string[] = [];
    const failed: string[] = [];

    const bind = (accel: string, handler: () => void) => {
      if (!accel || !accel.trim()) return;
      try {
        const ok = globalShortcut.register(accel, handler);
        if (ok) registered.push(accel);
        else failed.push(accel);
      } catch {
        failed.push(accel);
      }
    };

    bind(shortcuts.toggleControlCentre, () => {
      this.windowManager.openControlCentre('overview');
    });

    bind(shortcuts.quickAddTask, () => {
      this.windowManager.openControlCentre('tasks');
      this.windowManager.broadcast('shortcut:action', 'quick-add-task');
    });

    bind(shortcuts.quickCreateNote, () => {
      this.windowManager.openControlCentre('notes');
      this.windowManager.broadcast('shortcut:action', 'quick-create-note');
    });

    bind(shortcuts.togglePomodoro, () => {
      this.timerEngine.togglePomodoro();
    });

    bind(shortcuts.toggleWidgetsVisibility, () => {
      const cur = this.settingsRepo.get();
      this.settingsRepo.update({ widgetsVisible: !cur.widgetsVisible });
      this.windowManager.syncAllWidgets();
      this.windowManager.broadcast('settings:changed', this.settingsRepo.get());
    });

    bind(shortcuts.peekWidgets, () => {
      this.windowManager.peekWidgets();
    });

    return { registered, failed };
  }

  dispose(): void {
    globalShortcut.unregisterAll();
  }
}
