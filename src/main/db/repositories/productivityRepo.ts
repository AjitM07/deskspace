import {
  ProductivityBreakdown,
  ProductivityDaily,
  ProductivityWeekly,
  WeeklyGraphPoint,
} from '@shared/types';
import { DatabaseLike } from '../sqlite';

export class ProductivityRepository {
  constructor(private readonly db: DatabaseLike) {}

  saveDaily(entry: ProductivityDaily): void {
    this.db
      .prepare(`
        INSERT INTO productivity_daily (date_key, score, breakdown_json, summary_text, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(date_key) DO UPDATE SET
          score = excluded.score,
          breakdown_json = excluded.breakdown_json,
          summary_text = excluded.summary_text,
          updated_at = excluded.updated_at
      `)
      .run(
        entry.dateKey,
        entry.score,
        JSON.stringify(entry.breakdown),
        entry.summaryText,
        entry.updatedAt
      );
  }

  getDaily(dateKey: string): ProductivityDaily | null {
    const row = this.db
      .prepare('SELECT * FROM productivity_daily WHERE date_key = ?')
      .get(dateKey) as
      | {
          date_key: string;
          score: number;
          breakdown_json: string;
          summary_text: string;
          updated_at: number;
        }
      | undefined;

    if (!row) return null;
    return {
      dateKey: row.date_key,
      score: row.score,
      breakdown: JSON.parse(row.breakdown_json) as ProductivityBreakdown,
      summaryText: row.summary_text,
      updatedAt: row.updated_at,
    };
  }

  listSince(sinceDateKey: string): ProductivityDaily[] {
    const rows = this.db
      .prepare('SELECT * FROM productivity_daily WHERE date_key >= ? ORDER BY date_key ASC')
      .all(sinceDateKey) as Array<{
      date_key: string;
      score: number;
      breakdown_json: string;
      summary_text: string;
      updated_at: number;
    }>;

    return rows.map((r) => ({
      dateKey: r.date_key,
      score: r.score,
      breakdown: JSON.parse(r.breakdown_json) as ProductivityBreakdown,
      summaryText: r.summary_text,
      updatedAt: r.updated_at,
    }));
  }

  saveWeekly(entry: ProductivityWeekly): void {
    this.db
      .prepare(`
        INSERT INTO productivity_weekly (
          week_start, week_end, score, daily_scores_json, breakdown_json, summary_text, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(week_start) DO UPDATE SET
          week_end = excluded.week_end,
          score = excluded.score,
          daily_scores_json = excluded.daily_scores_json,
          breakdown_json = excluded.breakdown_json,
          summary_text = excluded.summary_text,
          updated_at = excluded.updated_at
      `)
      .run(
        entry.weekStart,
        entry.weekEnd,
        entry.score,
        JSON.stringify(entry.dailyScores),
        JSON.stringify(entry.breakdown),
        entry.summaryText,
        entry.updatedAt
      );
  }

  getWeekly(weekStart: string): ProductivityWeekly | null {
    const row = this.db
      .prepare('SELECT * FROM productivity_weekly WHERE week_start = ?')
      .get(weekStart) as
      | {
          week_start: string;
          week_end: string;
          score: number;
          daily_scores_json: string;
          breakdown_json: string;
          summary_text: string;
          updated_at: number;
        }
      | undefined;

    if (!row) return null;
    return {
      weekStart: row.week_start,
      weekEnd: row.week_end,
      score: row.score,
      dailyScores: JSON.parse(row.daily_scores_json) as WeeklyGraphPoint[],
      breakdown: JSON.parse(row.breakdown_json) as ProductivityBreakdown,
      summaryText: row.summary_text,
      updatedAt: row.updated_at,
    };
  }

  listWeekly(limit = 52): ProductivityWeekly[] {
    const rows = this.db
      .prepare('SELECT * FROM productivity_weekly ORDER BY week_start DESC LIMIT ?')
      .all(limit) as Array<{
      week_start: string;
      week_end: string;
      score: number;
      daily_scores_json: string;
      breakdown_json: string;
      summary_text: string;
      updated_at: number;
    }>;

    return rows.map((r) => ({
      weekStart: r.week_start,
      weekEnd: r.week_end,
      score: r.score,
      dailyScores: JSON.parse(r.daily_scores_json) as WeeklyGraphPoint[],
      breakdown: JSON.parse(r.breakdown_json) as ProductivityBreakdown,
      summaryText: r.summary_text,
      updatedAt: r.updated_at,
    }));
  }
}
