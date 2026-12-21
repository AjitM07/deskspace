import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { CountdownItem, WidgetInstance } from '@shared/types';
import { useWidgetAction } from '../hooks/useWidgetAction';

const COUNTDOWN_CATEGORIES = ['Exam', 'Project', 'Hackathon', 'Interview', 'Internship', 'Milestone'];

function formatCountdownRemaining(targetAt: number, nowMs: number): string {
  const diff = targetAt - nowMs;
  if (diff <= 0) return 'Reached';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  const secs = totalSec % 60;
  return `${hrs}h ${mins}m ${secs}s`;
}

export const CountdownWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const [items, setItems] = useState<CountdownItem[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Exam');
  const [dateStr, setDateStr] = useState('');

  useWidgetAction(widget.id, (action) => {
    if (action === 'countdown:toggle-add') setShowAdd((v) => !v);
  });

  useEffect(() => {
    void window.deskspace.countdowns.list().then(setItems);
    return window.deskspace.countdowns.onChange(setItems);
  }, []);

  useEffect(() => {
    let timerId: ReturnType<typeof setInterval> | null = null;

    const stop = () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    const startAdaptiveTick = () => {
      stop();
      if (document.hidden) return;
      const curNow = Date.now();
      const activeDiffs = items.map((i) => i.targetAt - curNow).filter((d) => d > 0);
      if (activeDiffs.length === 0) return;

      // Only wake every 1s when seconds are actually visible (< 24h remaining); otherwise tick once per minute
      const needsSeconds = activeDiffs.some((d) => d < 86_400_000);
      timerId = setInterval(() => setNow(Date.now()), needsSeconds ? 1000 : 60_000);
    };

    const onVis = () => {
      if (document.hidden) {
        stop();
      } else {
        setNow(Date.now());
        startAdaptiveTick();
      }
    };

    startAdaptiveTick();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [items]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dateStr) return;
    await window.deskspace.countdowns.upsert({
      title: title.trim(),
      category,
      targetAt: new Date(`${dateStr}T09:00:00`).getTime(),
      color: 'accent',
    });
    setTitle('');
    setDateStr('');
    setShowAdd(false);
  };

  return (
    <div className="flex h-full min-w-0 flex-col gap-2 overflow-hidden">
      <div className="ds-widget-title shrink-0 truncate">Countdowns</div>

      {showAdd && (
        <form onSubmit={handleAdd} className="ds-glass-card shrink-0 space-y-1.5 p-2 text-xs">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., OS Final Exam..."
            className="w-full min-w-0 rounded bg-black/35 px-2 py-1 text-xs outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              value={category}
              style={{ colorScheme: 'dark' }}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded bg-black/35 px-1.5 py-0.5 text-[13px]"
            >
              {COUNTDOWN_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="min-w-0 flex-1 rounded bg-black/35 px-1.5 py-0.5 text-[13px]"
            />
            <button type="submit" className="shrink-0 rounded-full bg-[var(--ds-accent)] px-2.5 py-0.5 text-[13px] font-semibold text-[var(--ds-accent-fg)]">
              Add
            </button>
          </div>
        </form>
      )}

      <div className="ds-scroll min-h-0 flex-1 divide-y divide-white/[0.08] overflow-y-auto pr-0.5">
        {items.length === 0 ? (
          <div className="py-6 text-center text-xs text-[var(--ds-text-secondary)]">
            Right-click → Add Countdown
          </div>
        ) : (
          items.map((c) => (
            <div key={c.id} className="group flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{c.title}</div>
                <div className="truncate text-xs text-[var(--ds-text-secondary)]">
                  {c.category} · {new Date(c.targetAt).toLocaleDateString()}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <span className="font-mono text-xs font-semibold text-[var(--ds-accent)] tabular-nums">
                  {formatCountdownRemaining(c.targetAt, now)}
                </span>
                <button
                  type="button"
                  onClick={() => void window.deskspace.countdowns.delete(c.id)}
                  className="shrink-0 rounded-full p-1 opacity-0 group-hover:opacity-100 hover:bg-white/15 hover:text-[var(--ds-text-primary)]"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
