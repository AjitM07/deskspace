import crypto from 'node:crypto';
import { FocusSession, TimerMode, TimerPreset } from '@shared/types';
import { DatabaseLike } from '../sqlite';

export class TimerRepository {
  constructor(private readonly db: DatabaseLike) {}

  listPresets(): TimerPreset[] {
    const rows = this.db.prepare('SELECT * FROM timer_presets ORDER BY work_sec ASC').all() as Array<{
      id: string;
      name: string;
      mode: 'countdown' | 'pomodoro';
      work_sec: number;
      break_sec: number;
      long_break_sec: number;
      cycles: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      mode: r.mode,
      workSec: r.work_sec,
      breakSec: r.break_sec,
      longBreakSec: r.long_break_sec,
      cycles: r.cycles,
    }));
  }

  upsertSession(input: {
    id?: string;
    mode: TimerMode;
    label: string;
    taskId?: string | null;
    startedAt: number;
    endedAt: number;
    durationSec: number;
    completed: boolean;
  }): FocusSession {
    const id = input.id ?? crypto.randomUUID();
    const cleanDuration = Math.max(1, Math.round(input.durationSec));
    this.db
      .prepare(`
        INSERT INTO focus_sessions (id, mode, label, task_id, started_at, ended_at, duration_sec, completed)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          label = excluded.label,
          task_id = excluded.task_id,
          ended_at = excluded.ended_at,
          duration_sec = excluded.duration_sec,
          completed = excluded.completed
      `)
      .run(
        id,
        input.mode,
        input.label,
        input.taskId ?? null,
        input.startedAt,
        input.endedAt,
        cleanDuration,
        input.completed ? 1 : 0
      );
    return {
      id,
      mode: input.mode,
      label: input.label,
      taskId: input.taskId ?? null,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      durationSec: cleanDuration,
      completed: input.completed,
    };
  }

  recordSession(input: {
    mode: TimerMode;
    label: string;
    taskId?: string | null;
    startedAt: number;
    endedAt: number;
    durationSec: number;
    completed: boolean;
  }): FocusSession {
    return this.upsertSession(input);
  }

  listSessions(limit = 50): FocusSession[] {
    const rows = this.db
      .prepare('SELECT * FROM focus_sessions ORDER BY ended_at DESC LIMIT ?')
      .all(limit) as Array<{
      id: string;
      mode: TimerMode;
      label: string;
      task_id: string | null;
      started_at: number;
      ended_at: number;
      duration_sec: number;
      completed: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      mode: r.mode,
      label: r.label,
      taskId: r.task_id,
      startedAt: r.started_at,
      endedAt: r.ended_at,
      durationSec: r.duration_sec,
      completed: r.completed === 1,
    }));
  }

  getFocusSecondsBetween(startMs: number, endMs: number): number {
    const row = this.db
      .prepare(
        'SELECT COALESCE(SUM(duration_sec), 0) AS total FROM focus_sessions WHERE ended_at >= ? AND ended_at <= ? AND completed = 1'
      )
      .get(startMs, endMs) as { total: number };
    return Number(row.total) || 0;
  }
}
