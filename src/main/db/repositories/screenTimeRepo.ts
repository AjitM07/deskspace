import { AppCategoryName, AppCategoryRule, ScreenTimeAppRow } from '@shared/types';
import { addDaysDateKey, toLocalDateKey } from '../../utils/dateKey';
import { DatabaseLike } from '../sqlite';

export class ScreenTimeRepository {
  constructor(private readonly db: DatabaseLike) {}

  listCategoryRules(): AppCategoryRule[] {
    const rows = this.db
      .prepare('SELECT app_name, category, is_excluded FROM app_categories ORDER BY app_name ASC')
      .all() as Array<{ app_name: string; category: AppCategoryName; is_excluded: number }>;
    return rows.map((r) => ({
      appName: r.app_name,
      category: r.category,
      isExcluded: r.is_excluded === 1,
    }));
  }

  getRuleForApp(appName: string): AppCategoryRule | null {
    const row = this.db
      .prepare('SELECT app_name, category, is_excluded FROM app_categories WHERE LOWER(app_name) = LOWER(?)')
      .get(appName) as { app_name: string; category: AppCategoryName; is_excluded: number } | undefined;
    if (!row) return null;
    return {
      appName: row.app_name,
      category: row.category,
      isExcluded: row.is_excluded === 1,
    };
  }

  upsertCategoryRule(rule: AppCategoryRule): AppCategoryRule {
    this.db
      .prepare(`
        INSERT INTO app_categories (app_name, category, is_excluded)
        VALUES (?, ?, ?)
        ON CONFLICT(app_name) DO UPDATE SET
          category = excluded.category,
          is_excluded = excluded.is_excluded
      `)
      .run(rule.appName, rule.category, rule.isExcluded ? 1 : 0);
    return rule;
  }

  /**
   * Coalesces usage duration into one row per (date_key, app_name, category, is_idle)
   * like Digital Wellbeing bucket totals, avoiding thousands of per-second rows.
   */
  recordSample(input: {
    dateKey: string;
    appName: string;
    exePath: string;
    windowTitle: string;
    category: AppCategoryName;
    durationSec: number;
    isIdle: boolean;
    recordedAt: number;
  }): void {
    const dur = Math.max(1, Math.round(input.durationSec));
    const idleFlag = input.isIdle ? 1 : 0;
    const title = input.windowTitle.slice(0, 200);

    const existing = this.db
      .prepare(
        `SELECT id FROM screen_time_events
         WHERE date_key = ? AND LOWER(app_name) = LOWER(?) AND category = ? AND is_idle = ?
         LIMIT 1`
      )
      .get(input.dateKey, input.appName, input.category, idleFlag) as { id: number } | undefined;

    if (existing) {
      this.db
        .prepare(
          `UPDATE screen_time_events
           SET duration_sec = duration_sec + ?, window_title = ?, recorded_at = ?
           WHERE id = ?`
        )
        .run(dur, title, input.recordedAt, existing.id);
      return;
    }

    this.db
      .prepare(`
        INSERT INTO screen_time_events (
          date_key, app_name, exe_path, window_title, category, duration_sec, is_idle, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.dateKey,
        input.appName,
        input.exePath,
        title,
        input.category,
        dur,
        idleFlag,
        input.recordedAt
      );
  }

  getDayBreakdown(dateKey = toLocalDateKey()): {
    totalActiveSec: number;
    totalIdleSec: number;
    focusSec: number;
    distractionSec: number;
    apps: ScreenTimeAppRow[];
  } {
    const rows = this.db
      .prepare(`
        SELECT
          app_name,
          category,
          SUM(CASE WHEN is_idle = 0 THEN duration_sec ELSE 0 END) AS active_sec,
          SUM(CASE WHEN is_idle = 1 THEN duration_sec ELSE 0 END) AS idle_sec,
          MAX(window_title) AS last_title
        FROM screen_time_events
        WHERE date_key = ?
        GROUP BY LOWER(app_name), category
      `)
      .all(dateKey) as Array<{
      app_name: string;
      category: AppCategoryName;
      active_sec: number;
      idle_sec: number;
      last_title: string;
    }>;

    const rules = new Map(this.listCategoryRules().map((r) => [r.appName.toLowerCase(), r]));

    let totalActiveSec = 0;
    let totalIdleSec = 0;
    let focusSec = 0;
    let distractionSec = 0;

    const byApp = new Map<
      string,
      {
        appName: string;
        activeSec: number;
        idleSec: number;
        lastTitle: string;
        dominantCat: AppCategoryName;
        dominantCatSec: number;
      }
    >();

    for (const r of rows) {
      const lower = r.app_name.toLowerCase();
      if (lower === 'deskspace.exe') continue;
      const rule = rules.get(lower);
      if (rule?.isExcluded) continue;

      const category = rule && rule.category !== 'Browser' ? rule.category : r.category;
      const activeSec = Number(r.active_sec) || 0;
      const idleSec = Number(r.idle_sec) || 0;

      totalActiveSec += activeSec;
      totalIdleSec += idleSec;

      if (category === 'Development' || category === 'Learning' || category === 'Productivity') {
        focusSec += activeSec;
      } else if (category === 'Entertainment') {
        distractionSec += activeSec;
      }

      const prev = byApp.get(lower);
      if (!prev) {
        byApp.set(lower, {
          appName: r.app_name,
          activeSec,
          idleSec,
          lastTitle: r.last_title || '',
          dominantCat: category,
          dominantCatSec: activeSec,
        });
      } else {
        prev.activeSec += activeSec;
        prev.idleSec += idleSec;
        if (activeSec > prev.dominantCatSec) {
          prev.dominantCat = category;
          prev.dominantCatSec = activeSec;
        }
        if (r.last_title) prev.lastTitle = r.last_title;
      }
    }

    const apps: ScreenTimeAppRow[] = Array.from(byApp.values())
      .map((a) => ({
        appName: a.appName,
        category: a.dominantCat,
        activeSec: a.activeSec,
        idleSec: a.idleSec,
        lastTitle: a.lastTitle,
      }))
      .sort((a, b) => b.activeSec - a.activeSec);

    return { totalActiveSec, totalIdleSec, focusSec, distractionSec, apps };
  }

  getRangeFocusStats(
    startDateKey: string,
    endDateKey: string
  ): { focusSec: number; distractionSec: number; activeSec: number } {
    const rows = this.db
      .prepare(`
        SELECT
          app_name,
          category,
          SUM(CASE WHEN is_idle = 0 THEN duration_sec ELSE 0 END) AS active_sec
        FROM screen_time_events
        WHERE date_key >= ? AND date_key <= ?
        GROUP BY LOWER(app_name), category
      `)
      .all(startDateKey, endDateKey) as Array<{
      app_name: string;
      category: AppCategoryName;
      active_sec: number;
    }>;

    const rules = new Map(this.listCategoryRules().map((r) => [r.appName.toLowerCase(), r]));
    let activeSec = 0;
    let focusSec = 0;
    let distractionSec = 0;

    for (const r of rows) {
      const lower = r.app_name.toLowerCase();
      if (lower === 'deskspace.exe') continue;
      const rule = rules.get(lower);
      if (rule?.isExcluded) continue;
      const category = rule && rule.category !== 'Browser' ? rule.category : r.category;
      const sec = Number(r.active_sec) || 0;
      activeSec += sec;
      if (category === 'Development' || category === 'Learning' || category === 'Productivity') {
        focusSec += sec;
      } else if (category === 'Entertainment') {
        distractionSec += sec;
      }
    }

    return { focusSec, distractionSec, activeSec };
  }

  getWeeklyTotals(todayKey = toLocalDateKey()): { dateKey: string; activeSec: number; idleSec: number; focusSec: number }[] {
    const result: { dateKey: string; activeSec: number; idleSec: number; focusSec: number }[] = [];
    for (let i = -6; i <= 0; i++) {
      const dk = addDaysDateKey(todayKey, i);
      const day = this.getDayBreakdown(dk);
      result.push({
        dateKey: dk,
        activeSec: day.totalActiveSec,
        idleSec: day.totalIdleSec,
        focusSec: day.focusSec,
      });
    }
    return result;
  }

  clearData(): void {
    this.db.prepare('DELETE FROM screen_time_events').run();
  }
}
