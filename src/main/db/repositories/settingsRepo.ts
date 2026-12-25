import { AppSettings } from '@shared/types';
import { DEFAULT_APP_SETTINGS } from '../migrations';
import { DatabaseLike } from '../sqlite';

export class SettingsRepository {
  constructor(private readonly db: DatabaseLike) {}

  get(): AppSettings {
    const row = this.db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get('app_settings') as { value_json: string } | undefined;

    if (!row) {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      return {
        ...DEFAULT_APP_SETTINGS,
        ...parsed,
        glassBlur: 0,
        scoringWeights: {
          ...DEFAULT_APP_SETTINGS.scoringWeights,
          ...(parsed.scoringWeights ?? {}),
        },
        shortcuts: {
          toggleControlCentre:
            parsed.shortcuts?.toggleControlCentre ?? DEFAULT_APP_SETTINGS.shortcuts.toggleControlCentre,
          toggleWidgetsVisibility:
            parsed.shortcuts?.toggleWidgetsVisibility ??
            DEFAULT_APP_SETTINGS.shortcuts.toggleWidgetsVisibility,
          peekWidgets:
            parsed.shortcuts?.peekWidgets ?? DEFAULT_APP_SETTINGS.shortcuts.peekWidgets,
        },
        weather: {
          ...DEFAULT_APP_SETTINGS.weather,
          ...(parsed.weather ?? {}),
        },
        weeklyGoalFocusMinutes:
          parsed.weeklyGoalFocusMinutes ??
          (parsed.dailyGoalFocusMinutes
            ? parsed.dailyGoalFocusMinutes * 5
            : DEFAULT_APP_SETTINGS.weeklyGoalFocusMinutes),
        integrations: {
          githubUsername:
            parsed.integrations?.githubUsername ?? DEFAULT_APP_SETTINGS.integrations.githubUsername,
          leetcodeUsername:
            parsed.integrations?.leetcodeUsername ?? DEFAULT_APP_SETTINGS.integrations.leetcodeUsername,
          hackerrankUsername:
            parsed.integrations?.hackerrankUsername ??
            DEFAULT_APP_SETTINGS.integrations.hackerrankUsername,
        },
      };
    } catch {
      return structuredClone(DEFAULT_APP_SETTINGS);
    }
  }

  update(partial: Partial<AppSettings>): AppSettings {
    const current = this.get();
    const next: AppSettings = {
      ...current,
      ...partial,
      glassBlur: 0,
      scoringWeights: {
        ...current.scoringWeights,
        ...(partial.scoringWeights ?? {}),
      },
      shortcuts: {
        toggleControlCentre:
          partial.shortcuts?.toggleControlCentre ?? current.shortcuts.toggleControlCentre,
        toggleWidgetsVisibility:
          partial.shortcuts?.toggleWidgetsVisibility ?? current.shortcuts.toggleWidgetsVisibility,
        peekWidgets: partial.shortcuts?.peekWidgets ?? current.shortcuts.peekWidgets,
      },
      weather: {
        ...current.weather,
        ...(partial.weather ?? {}),
      },
      integrations: {
        githubUsername: partial.integrations?.githubUsername ?? current.integrations.githubUsername,
        leetcodeUsername:
          partial.integrations?.leetcodeUsername ?? current.integrations.leetcodeUsername,
        hackerrankUsername:
          partial.integrations?.hackerrankUsername ?? current.integrations.hackerrankUsername,
      },
    };
    if (partial.weeklyGoalFocusMinutes !== undefined && partial.dailyGoalFocusMinutes === undefined) {
      next.dailyGoalFocusMinutes = Math.max(15, Math.round(next.weeklyGoalFocusMinutes / 7));
    }
    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
      )
      .run('app_settings', JSON.stringify(next), now);
    return next;
  }
}
