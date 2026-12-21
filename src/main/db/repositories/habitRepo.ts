import crypto from 'node:crypto';
import { HabitItem, HabitLog } from '@shared/types';
import { addDaysDateKey, toLocalDateKey } from '../../utils/dateKey';
import { DatabaseLike } from '../sqlite';

export class HabitRepository {
  constructor(private readonly db: DatabaseLike) {}

  listHabits(includeArchived = false): HabitItem[] {
    const sql = includeArchived
      ? 'SELECT * FROM habits ORDER BY created_at ASC'
      : 'SELECT * FROM habits WHERE archived = 0 ORDER BY created_at ASC';
    const rows = this.db.prepare(sql).all() as Array<{
      id: string;
      name: string;
      description: string;
      color: string;
      icon: string;
      target_per_week: number;
      reminder_time: string | null;
      archived: number;
      created_at: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      color: r.color,
      icon: r.icon,
      targetPerWeek: r.target_per_week,
      reminderTime: r.reminder_time,
      archived: r.archived === 1,
      createdAt: r.created_at,
    }));
  }

  upsertHabit(input: {
    id?: string;
    name: string;
    description?: string;
    color?: string;
    icon?: string;
    targetPerWeek?: number;
    reminderTime?: string | null;
  }): HabitItem {
    const id = input.id ?? crypto.randomUUID();
    const now = Date.now();
    this.db
      .prepare(`
        INSERT INTO habits (id, name, description, color, icon, target_per_week, reminder_time, archived, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          description = excluded.description,
          color = excluded.color,
          icon = excluded.icon,
          target_per_week = excluded.target_per_week,
          reminder_time = excluded.reminder_time
      `)
      .run(
        id,
        input.name,
        input.description ?? '',
        input.color ?? '#10B981',
        input.icon ?? 'flame',
        input.targetPerWeek ?? 7,
        input.reminderTime ?? null,
        now
      );
    return this.listHabits(true).find((h) => h.id === id)!;
  }

  deleteHabit(id: string): boolean {
    const res = this.db.prepare('DELETE FROM habits WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  listLogs(sinceDateKey?: string): HabitLog[] {
    const rows = (
      sinceDateKey
        ? this.db
            .prepare('SELECT * FROM habit_logs WHERE date_key >= ? ORDER BY date_key DESC')
            .all(sinceDateKey)
        : this.db.prepare('SELECT * FROM habit_logs ORDER BY date_key DESC').all()
    ) as Array<{
      id: string;
      habit_id: string;
      date_key: string;
      completed: number;
      note: string;
    }>;
    return rows.map((r) => ({
      id: r.id,
      habitId: r.habit_id,
      dateKey: r.date_key,
      completed: r.completed === 1,
      note: r.note,
    }));
  }

  toggleLog(habitId: string, dateKey: string): boolean {
    const existing = this.db
      .prepare('SELECT id, completed FROM habit_logs WHERE habit_id = ? AND date_key = ?')
      .get(habitId, dateKey) as { id: string; completed: number } | undefined;

    if (!existing) {
      this.db
        .prepare('INSERT INTO habit_logs (id, habit_id, date_key, completed, note) VALUES (?, ?, ?, 1, ?)')
        .run(crypto.randomUUID(), habitId, dateKey, '');
      return true;
    }

    const next = existing.completed === 1 ? 0 : 1;
    this.db.prepare('UPDATE habit_logs SET completed = ? WHERE id = ?').run(next, existing.id);
    return next === 1;
  }

  computeHabitStreak(habitId: string, todayKey = toLocalDateKey()): number {
    const rows = this.db
      .prepare('SELECT date_key FROM habit_logs WHERE habit_id = ? AND completed = 1')
      .all(habitId) as Array<{ date_key: string }>;
    const doneSet = new Set(rows.map((r) => r.date_key));

    let streak = 0;
    let cursor = doneSet.has(todayKey) ? todayKey : addDaysDateKey(todayKey, -1);
    while (doneSet.has(cursor)) {
      streak++;
      cursor = addDaysDateKey(cursor, -1);
    }
    return streak;
  }
}
