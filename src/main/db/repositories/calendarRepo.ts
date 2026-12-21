import crypto from 'node:crypto';
import { CalendarEvent, CountdownItem, EventRecurrence } from '@shared/types';
import { DatabaseLike } from '../sqlite';

interface EventRow {
  id: string;
  title: string;
  description: string;
  start_at: number;
  end_at: number | null;
  all_day: number;
  color: string;
  category: string;
  recurrence: EventRecurrence;
  reminder_minutes: number | null;
  reminded_at: number | null;
  created_at: number;
  updated_at: number;
}

function mapEvent(r: EventRow): CalendarEvent {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    startAt: r.start_at,
    endAt: r.end_at,
    allDay: r.all_day === 1,
    color: r.color,
    category: r.category,
    recurrence: r.recurrence,
    reminderMinutes: r.reminder_minutes,
    remindedAt: r.reminded_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class CalendarRepository {
  constructor(private readonly db: DatabaseLike) {}

  listEvents(): CalendarEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM calendar_events ORDER BY start_at ASC')
      .all() as EventRow[];
    return rows.map(mapEvent);
  }

  upsertEvent(input: {
    id?: string;
    title: string;
    description?: string;
    startAt: number;
    endAt?: number | null;
    allDay?: boolean;
    color?: string;
    category?: string;
    recurrence?: EventRecurrence;
    reminderMinutes?: number | null;
  }): CalendarEvent {
    const now = Date.now();
    const existing = input.id
      ? (this.db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(input.id) as EventRow | undefined)
      : undefined;
    const id = existing?.id ?? input.id ?? crypto.randomUUID();

    if (!existing) {
      this.db
        .prepare(`
          INSERT INTO calendar_events (
            id, title, description, start_at, end_at, all_day, color, category,
            recurrence, reminder_minutes, reminded_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)
        `)
        .run(
          id,
          input.title,
          input.description ?? '',
          input.startAt,
          input.endAt ?? null,
          input.allDay ? 1 : 0,
          input.color ?? '#8B5CF6',
          input.category ?? 'General',
          input.recurrence ?? 'none',
          input.reminderMinutes !== undefined ? input.reminderMinutes : 15,
          now,
          now
        );
    } else {
      this.db
        .prepare(`
          UPDATE calendar_events SET
            title = ?, description = ?, start_at = ?, end_at = ?, all_day = ?,
            color = ?, category = ?, recurrence = ?, reminder_minutes = ?,
            reminded_at = CASE WHEN start_at != ? THEN NULL ELSE reminded_at END,
            updated_at = ?
          WHERE id = ?
        `)
        .run(
          input.title,
          input.description ?? existing.description,
          input.startAt,
          input.endAt !== undefined ? input.endAt : existing.end_at,
          (input.allDay ?? existing.all_day === 1) ? 1 : 0,
          input.color ?? existing.color,
          input.category ?? existing.category,
          input.recurrence ?? existing.recurrence,
          input.reminderMinutes !== undefined ? input.reminderMinutes : existing.reminder_minutes,
          input.startAt,
          now,
          id
        );
    }

    const row = this.db.prepare('SELECT * FROM calendar_events WHERE id = ?').get(id) as EventRow;
    return mapEvent(row);
  }

  deleteEvent(id: string): boolean {
    const res = this.db.prepare('DELETE FROM calendar_events WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  findDueReminders(nowMs: number): CalendarEvent[] {
    const events = this.listEvents();
    return events.filter((e) => {
      if (e.reminderMinutes === null || e.remindedAt !== null) return false;
      const remindAt = e.startAt - e.reminderMinutes * 60_000;
      return remindAt <= nowMs && e.startAt >= nowMs - 10 * 60_000;
    });
  }

  markReminded(id: string, nowMs: number): void {
    this.db.prepare('UPDATE calendar_events SET reminded_at = ? WHERE id = ?').run(nowMs, id);
  }

  listCountdowns(): CountdownItem[] {
    const rows = this.db
      .prepare('SELECT * FROM countdowns ORDER BY target_at ASC')
      .all() as Array<{
      id: string;
      title: string;
      category: string;
      target_at: number;
      color: string;
      notes: string;
      created_at: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      targetAt: r.target_at,
      color: r.color,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  }

  upsertCountdown(input: {
    id?: string;
    title: string;
    category?: string;
    targetAt: number;
    color?: string;
    notes?: string;
  }): CountdownItem {
    const id = input.id ?? crypto.randomUUID();
    const now = Date.now();
    this.db
      .prepare(`
        INSERT INTO countdowns (id, title, category, target_at, color, notes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          category = excluded.category,
          target_at = excluded.target_at,
          color = excluded.color,
          notes = excluded.notes
      `)
      .run(
        id,
        input.title,
        input.category ?? 'Milestone',
        input.targetAt,
        input.color ?? '#8B5CF6',
        input.notes ?? '',
        now
      );
    return this.listCountdowns().find((c) => c.id === id)!;
  }

  deleteCountdown(id: string): boolean {
    const res = this.db.prepare('DELETE FROM countdowns WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }
}
