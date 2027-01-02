import React, { useEffect, useMemo, useState } from 'react';
import { Check, Plus, Repeat, Trash2 } from 'lucide-react';
import { TaskItem, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';

export const TodoWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, height } = useElementSize<HTMLDivElement>();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDaily, setQuickDaily] = useState(false);
  const [quickStayOnTop, setQuickStayOnTop] = useState(true);
  const [dragId, setDragId] = useState<string | null>(null);

  const showCompleted = Boolean(widget.config?.showCompleted ?? false);

  useEffect(() => {
    void window.deskspace.tasks.list().then(setTasks);
    return window.deskspace.tasks.onChange(setTasks);
  }, []);

  const visibleTasks = useMemo(() => {
    return tasks.filter((t) => (showCompleted ? true : t.status !== 'done'));
  }, [tasks, showCompleted]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    await window.deskspace.tasks.upsert({
      title: quickTitle.trim(),
      category: 'Personal',
      priority: 'medium',
      dueAt: null,
      recurrence: quickDaily ? 'daily' : 'none',
      isDailyRoutine: quickDaily,
      stayOnTop: quickDaily ? quickStayOnTop : false,
      syncTarget: 'none',
    });
    setQuickTitle('');
    setQuickDaily(false);
    setQuickStayOnTop(true);
  };

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const ids = visibleTasks.map((t) => t.id);
    const fromIdx = ids.indexOf(dragId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, dragId);
    const remainingIds = tasks.filter((t) => !ids.includes(t.id)).map((t) => t.id);
    void window.deskspace.tasks.reorder([...ids, ...remainingIds]);
    setDragId(null);
  };

  const compact = (height || widget.height) < 225;

  return (
    <div ref={ref} className={`flex h-full min-w-0 flex-col overflow-hidden ${compact ? 'gap-1.5' : 'gap-2'}`}>
      {/* Clean Title */}
      <div className="flex shrink-0 items-baseline justify-between gap-2">
        <span className="ds-widget-title min-w-0 truncate">To-Do&apos;s</span>
        <span className="shrink-0 text-sm font-medium text-[var(--ds-text-secondary)] tabular-nums">
          {tasks.filter((t) => t.status === 'todo').length}
        </span>
      </div>

      {/* Quick Add — normal task or toggle Daily (12 AM) */}
      <form onSubmit={handleAdd} className="shrink-0">
        <div className="flex items-center gap-1.5 rounded-full bg-white/[0.08] px-3 py-1.5">
          <input
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.ctrlKey && e.key === 'Enter' && visibleTasks[0]) {
                e.preventDefault();
                void window.deskspace.tasks.toggle(visibleTasks[0].id);
              }
            }}
            placeholder={quickDaily ? 'New daily to-do (12 AM)...' : 'New to-do...'}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--ds-text-secondary)]"
          />
          <button
            type="button"
            onClick={() =>
              setQuickDaily((v) => {
                const next = !v;
                if (next) setQuickStayOnTop(true);
                return next;
              })
            }
            title={quickDaily ? 'Daily at 12:00 AM (click to make one-time)' : 'Make daily (repeats at 12:00 AM)'}
            className={`flex h-5 items-center gap-1 rounded-full px-1.5 text-[12px] font-medium transition ${
              quickDaily
                ? 'bg-[var(--ds-accent-soft)] text-[var(--ds-accent)]'
                : 'text-white/50 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Repeat className="h-3 w-3" />
            {quickDaily && <span>Daily</span>}
          </button>
          <button
            type="submit"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ds-accent)] text-[var(--ds-accent-fg)] hover:opacity-90"
            title="Add task"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        {quickDaily && (
          <label className="mt-1 flex cursor-pointer items-center gap-2 px-3 text-[12px] text-[var(--ds-text-secondary)] hover:text-[var(--ds-text-primary)]">
            <input
              type="checkbox"
              checked={quickStayOnTop}
              onChange={(e) => setQuickStayOnTop(e.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer rounded accent-[var(--ds-accent)]"
            />
            <span>Stay at top</span>
          </label>
        )}
      </form>

      {/* Clean Task List */}
      <div className="ds-scroll min-h-0 flex-1 divide-y divide-white/[0.08] overflow-y-auto pr-0.5">
        {visibleTasks.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--ds-text-secondary)]">
            No to-do&apos;s
          </div>
        ) : (
          visibleTasks.map((task) => {
            const isDaily = task.isDailyRoutine || task.recurrence === 'daily';
            return (
              <div
                key={task.id}
                draggable
                onDragStart={() => setDragId(task.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(task.id)}
                className={`group flex items-center gap-2.5 ${compact ? 'py-1.5 text-xs' : 'py-2 text-sm'}`}
              >
                <button
                  type="button"
                  onClick={() => void window.deskspace.tasks.toggle(task.id)}
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    task.status === 'done'
                      ? 'border-[var(--ds-accent)] bg-[var(--ds-accent)] text-[var(--ds-accent-fg)]'
                      : 'border-white/35 hover:border-white/70'
                  }`}
                >
                  {task.status === 'done' && <Check className="h-2.5 w-2.5" />}
                </button>

                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    className={`min-w-0 flex-1 break-words leading-snug ${
                      task.status === 'done' ? 'text-[var(--ds-text-secondary)] line-through' : 'font-medium'
                    }`}
                  >
                    {task.title}
                  </span>
                  {isDaily && (
                    <span className="flex shrink-0 items-center gap-0.5 rounded-full bg-[var(--ds-accent-soft)] px-1.5 py-0.5 text-[12px] text-[var(--ds-accent)]">
                      <Repeat className="h-2.5 w-2.5" /> Daily
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void window.deskspace.tasks.delete(task.id)}
                  className="shrink-0 rounded-full p-1 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-white/15 hover:text-[var(--ds-text-primary)]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
