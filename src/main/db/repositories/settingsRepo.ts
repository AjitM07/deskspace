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
          ...DEFAULT_APP_SETTINGS.shortcuts,
          ...(parsed.shortcuts ?? {}),
        },
        weather: {
          ...DEFAULT_APP_SETTINGS.weather,
          ...(parsed.weather ?? {}),
        },
        integrations: {
          ...DEFAULT_APP_SETTINGS.integrations,
          ...(parsed.integrations ?? {}),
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
        ...current.shortcuts,
        ...(partial.shortcuts ?? {}),
      },
      weather: {
        ...current.weather,
        ...(partial.weather ?? {}),
      },
      integrations: {
        ...current.integrations,
        ...(partial.integrations ?? {}),
      },
    };
    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
      )
      .run('app_settings', JSON.stringify(next), now);
    return next;
  }
}
