import crypto from 'node:crypto';
import {
  TaskItem,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
  TaskSubtask,
  TaskSyncTarget,
} from '@shared/types';
import { parseLocalDateKey, startOfDayEpoch, toLocalDateKey } from '../../utils/dateKey';
import { DatabaseLike } from '../sqlite';

interface TaskRow {
  id: string;
  title: string;
  description: string;
  category: string;
  project: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_at: number | null;
  reminder_at: number | null;
  reminded: number;
  recurrence: TaskRecurrence;
  is_daily_routine: number;
  stay_on_top: number;
  routine_template_id: string | null;
  routine_date_key: string | null;
  sync_target: TaskSyncTarget;
  sort_order: number;
  completed_at: number | null;
  created_at: number;
  updated_at: number;
}

interface SubtaskRow {
  id: string;
  task_id: string;
  title: string;
  is_done: number;
  sort_order: number;
}

function nextRecurrenceEpoch(currentMs: number | null, recurrence: TaskRecurrence): number {
  const base = currentMs ? new Date(currentMs) : new Date();
  if (recurrence === 'daily') base.setDate(base.getDate() + 1);
  else if (recurrence === 'weekly') base.setDate(base.getDate() + 7);
  else if (recurrence === 'monthly') base.setMonth(base.getMonth() + 1);
  return base.getTime();
}

export class TaskRepository {
  constructor(private readonly db: DatabaseLike) {}

  list(): TaskItem[] {
    const taskRows = this.db
      .prepare(
        "SELECT * FROM tasks ORDER BY status ASC, CASE WHEN (is_daily_routine = 1 OR recurrence = 'daily') AND stay_on_top = 1 THEN 0 ELSE 1 END ASC, sort_order ASC, created_at DESC"
      )
      .all() as TaskRow[];
    const subtaskRows = this.db
      .prepare('SELECT * FROM task_subtasks ORDER BY sort_order ASC')
      .all() as SubtaskRow[];

    const byTask = new Map<string, TaskSubtask[]>();
    for (const st of subtaskRows) {
      const list = byTask.get(st.task_id) ?? [];
      list.push({
        id: st.id,
        taskId: st.task_id,
        title: st.title,
        isDone: st.is_done === 1,
        sortOrder: st.sort_order,
      });
      byTask.set(st.task_id, list);
    }

    return taskRows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      category: r.category,
      project: r.project,
      priority: r.priority,
      status: r.status,
      dueAt: r.due_at,
      reminderAt: r.reminder_at,
      reminded: r.reminded === 1,
      recurrence: r.recurrence,
      isDailyRoutine: r.is_daily_routine === 1,
      stayOnTop: r.stay_on_top === 1,
      routineTemplateId: r.routine_template_id ?? null,
      routineDateKey: r.routine_date_key ?? null,
      syncTarget: (r.sync_target || 'none') as TaskSyncTarget,
      sortOrder: r.sort_order,
      completedAt: r.completed_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      subtasks: byTask.get(r.id) ?? [],
    }));
  }

  getById(id: string): TaskItem | null {
    return this.list().find((t) => t.id === id) ?? null;
  }

  upsert(input: {
    id?: string;
    title: string;
    description?: string;
    category?: string;
    project?: string;
    priority?: TaskPriority;
    status?: TaskStatus;
    dueAt?: number | null;
    reminderAt?: number | null;
    recurrence?: TaskRecurrence;
    isDailyRoutine?: boolean;
    stayOnTop?: boolean;
    routineTemplateId?: string | null;
    routineDateKey?: string | null;
    syncTarget?: TaskSyncTarget;
    subtasks?: Array<{ id?: string; title: string; isDone?: boolean }>;
  }): TaskItem {
    const now = Date.now();
    const existing = input.id ? this.getById(input.id) : null;
    const id = existing?.id ?? input.id ?? crypto.randomUUID();
    const isDailyRoutine =
      input.isDailyRoutine !== undefined ? input.isDailyRoutine : existing?.isDailyRoutine ?? false;
    const isDaily = isDailyRoutine || (input.recurrence ?? existing?.recurrence ?? 'none') === 'daily';
    const stayOnTop =
      input.stayOnTop !== undefined
        ? input.stayOnTop
        : existing
          ? existing.stayOnTop
          : isDaily;
    const routineTemplateId = isDailyRoutine
      ? input.routineTemplateId ?? existing?.routineTemplateId ?? id
      : null;
    const routineDateKey = isDailyRoutine
      ? input.routineDateKey ?? existing?.routineDateKey ?? toLocalDateKey(now)
      : null;
    const syncTarget: TaskSyncTarget =
      input.syncTarget ?? existing?.syncTarget ?? 'none';

    this.db.transaction(() => {
      if (!existing) {
        const maxRow = this.db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM tasks').get() as {
          max_order: number;
        };
        const sortOrder = Number(maxRow.max_order) + 1;
        this.db
          .prepare(`
            INSERT INTO tasks (
              id, title, description, category, project, priority, status,
              due_at, reminder_at, reminded, recurrence, is_daily_routine,
              stay_on_top, routine_template_id, routine_date_key, sync_target, sort_order,
              completed_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          .run(
            id,
            input.title,
            input.description ?? '',
            input.category ?? 'Personal',
            input.project ?? '',
            input.priority ?? 'medium',
            input.status ?? 'todo',
            input.dueAt ?? null,
            input.reminderAt ?? null,
            0,
            input.recurrence ?? (isDailyRoutine ? 'daily' : 'none'),
            isDailyRoutine ? 1 : 0,
            stayOnTop ? 1 : 0,
            routineTemplateId,
            routineDateKey,
            syncTarget,
            sortOrder,
            input.status === 'done' ? now : null,
            now,
            now
          );
      } else {
        const nextStatus = input.status ?? existing.status;
        const completedAt =
          nextStatus === 'done'
            ? existing.completedAt ?? now
            : null;
        this.db
          .prepare(`
            UPDATE tasks SET
              title = ?, description = ?, category = ?, project = ?,
              priority = ?, status = ?, due_at = ?, reminder_at = ?,
              reminded = CASE WHEN ? IS NOT NULL AND ? != reminder_at THEN 0 ELSE reminded END,
              recurrence = ?, is_daily_routine = ?, stay_on_top = ?, routine_template_id = ?,
              routine_date_key = ?, sync_target = ?, completed_at = ?, updated_at = ?
            WHERE id = ?
          `)
          .run(
            input.title,
            input.description ?? existing.description,
            input.category ?? existing.category,
            input.project ?? existing.project,
            input.priority ?? existing.priority,
            nextStatus,
            input.dueAt !== undefined ? input.dueAt : existing.dueAt,
            input.reminderAt !== undefined ? input.reminderAt : existing.reminderAt,
            input.reminderAt !== undefined ? input.reminderAt : existing.reminderAt,
            input.reminderAt !== undefined ? input.reminderAt : existing.reminderAt,
            input.recurrence ?? existing.recurrence,
            isDailyRoutine ? 1 : 0,
            stayOnTop ? 1 : 0,
            routineTemplateId,
            routineDateKey,
            syncTarget,
            completedAt,
            now,
            id
          );
      }

      if (input.subtasks !== undefined) {
        this.db.prepare('DELETE FROM task_subtasks WHERE task_id = ?').run(id);
        const insSub = this.db.prepare(
          'INSERT INTO task_subtasks (id, task_id, title, is_done, sort_order) VALUES (?, ?, ?, ?, ?)'
        );
        input.subtasks.forEach((st, idx) => {
          insSub.run(st.id ?? crypto.randomUUID(), id, st.title, st.isDone ? 1 : 0, idx);
        });
      }
    })();

    return this.getById(id)!;
  }

  /**
   * Spawns a fresh instance at 12:00 AM for every enabled daily routine task
   * if one does not yet exist for `todayKey`, and cleans up stale unfinished copies.
   */
  ensureDailyRoutineTasksForDate(todayKey = toLocalDateKey()): boolean {
    const allRoutines = this.list().filter((t) => t.isDailyRoutine);
    if (allRoutines.length === 0) return false;

    const latestByTemplate = new Map<string, TaskItem>();
    for (const t of allRoutines) {
      const tplId = t.routineTemplateId ?? t.id;
      const prev = latestByTemplate.get(tplId);
      if (!prev || t.updatedAt > prev.updatedAt) {
        latestByTemplate.set(tplId, t);
      }
    }

    let createdAny = false;
    const midnightMs = startOfDayEpoch(parseLocalDateKey(todayKey));

    for (const [tplId, tpl] of latestByTemplate.entries()) {
      const hasToday = allRoutines.some(
        (t) => (t.routineTemplateId ?? t.id) === tplId && t.routineDateKey === todayKey
      );
      if (hasToday) continue;

      // Remove uncompleted prior-day instances of this routine so only today's fresh card shows
      this.db
        .prepare(
          `DELETE FROM tasks WHERE (routine_template_id = ? OR id = ?) AND status = 'todo' AND (routine_date_key IS NULL OR routine_date_key < ?)`
        )
        .run(tplId, tplId, todayKey);

      const newId = crypto.randomUUID();
      const maxRow = this.db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM tasks').get() as {
        max_order: number;
      };
      const sortOrder = Number(maxRow.max_order) + 1;

      this.db.transaction(() => {
        this.db
          .prepare(`
            INSERT INTO tasks (
              id, title, description, category, project, priority, status,
              due_at, reminder_at, reminded, recurrence, is_daily_routine,
              stay_on_top, routine_template_id, routine_date_key, sync_target, sort_order,
              completed_at, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'todo', ?, NULL, 0, 'daily', 1, ?, ?, ?, ?, ?, NULL, ?, ?)
          `)
          .run(
            newId,
            tpl.title,
            tpl.description,
            tpl.category,
            tpl.project,
            tpl.priority,
            null,
            tpl.stayOnTop ? 1 : 0,
            tplId,
            todayKey,
            tpl.syncTarget,
            sortOrder,
            midnightMs,
            midnightMs
          );

        if (tpl.subtasks.length > 0) {
          const insSub = this.db.prepare(
            'INSERT INTO task_subtasks (id, task_id, title, is_done, sort_order) VALUES (?, ?, ?, 0, ?)'
          );
          tpl.subtasks.forEach((st, idx) => {
            insSub.run(crypto.randomUUID(), newId, st.title, idx);
          });
        }
      })();
      createdAny = true;
    }

    return createdAny;
  }

  toggleComplete(id: string): { updated: TaskItem; nextRecurring?: TaskItem } | null {
    const task = this.getById(id);
    if (!task) return null;

    const now = Date.now();
    const nextStatus: TaskStatus = task.status === 'done' ? 'todo' : 'done';
    const completedAt = nextStatus === 'done' ? now : null;

    let nextRecurring: TaskItem | undefined;
    this.db.transaction(() => {
      this.db
        .prepare('UPDATE tasks SET status = ?, completed_at = ?, updated_at = ? WHERE id = ?')
        .run(nextStatus, completedAt, now, id);

      // Daily 12 AM routine tasks spawn automatically at 00:00 via ensureDailyRoutineTasksForDate
      if (nextStatus === 'done' && task.recurrence !== 'none' && !task.isDailyRoutine) {
        const nextDue = nextRecurrenceEpoch(task.dueAt, task.recurrence);
        const nextReminder = task.reminderAt ? nextRecurrenceEpoch(task.reminderAt, task.recurrence) : null;
        nextRecurring = this.upsert({
          title: task.title,
          description: task.description,
          category: task.category,
          project: task.project,
          priority: task.priority,
          status: 'todo',
          dueAt: nextDue,
          reminderAt: nextReminder,
          recurrence: task.recurrence,
          stayOnTop: task.stayOnTop,
          syncTarget: task.syncTarget,
          subtasks: task.subtasks.map((s) => ({ title: s.title, isDone: false })),
        });
      }
    })();

    return { updated: this.getById(id)!, nextRecurring };
  }

  toggleSubtask(subtaskId: string): TaskItem | null {
    const row = this.db
      .prepare('SELECT task_id, is_done FROM task_subtasks WHERE id = ?')
      .get(subtaskId) as { task_id: string; is_done: number } | undefined;
    if (!row) return null;
    this.db
      .prepare('UPDATE task_subtasks SET is_done = ? WHERE id = ?')
      .run(row.is_done === 1 ? 0 : 1, subtaskId);
    this.db.prepare('UPDATE tasks SET updated_at = ? WHERE id = ?').run(Date.now(), row.task_id);
    return this.getById(row.task_id);
  }

  reorder(orderedIds: string[]): void {
    const upd = this.db.prepare('UPDATE tasks SET sort_order = ? WHERE id = ?');
    this.db.transaction(() => {
      orderedIds.forEach((id, idx) => upd.run(idx, id));
    })();
  }

  delete(id: string): boolean {
    const target = this.getById(id);
    if (!target) return false;
    if (target.isDailyRoutine && target.routineTemplateId) {
      // Stop future 12 AM repeats while keeping completed historical rows intact
      this.db
        .prepare("UPDATE tasks SET is_daily_routine = 0 WHERE routine_template_id = ? AND status = 'done'")
        .run(target.routineTemplateId);
      const res = this.db
        .prepare("DELETE FROM tasks WHERE id = ? OR (routine_template_id = ? AND status = 'todo')")
        .run(id, target.routineTemplateId);
      return Number(res.changes) > 0;
    }
    const res = this.db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  findDueReminders(nowMs: number): TaskItem[] {
    const rows = this.db
      .prepare(
        'SELECT id FROM tasks WHERE status = ? AND reminder_at IS NOT NULL AND reminder_at <= ? AND reminded = 0'
      )
      .all('todo', nowMs) as Array<{ id: string }>;
    const all = this.list();
    const idSet = new Set(rows.map((r) => r.id));
    return all.filter((t) => idSet.has(t.id));
  }

  markReminded(id: string): void {
    this.db.prepare('UPDATE tasks SET reminded = 1 WHERE id = ?').run(id);
  }
}
