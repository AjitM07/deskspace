import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import { CalendarEvent, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { useWidgetAction } from '../hooks/useWidgetAction';
import { toLocalDateKeyClient } from '../utils/formatters';

const EVENT_COLOR_TOKENS = ['accent', 'muted', 'light', 'subtle'] as const;

function resolveEventColor(color?: string | null): string {
  switch (color) {
    case 'muted':
      return 'var(--ds-accent-muted)';
    case 'light':
      return 'rgba(255, 255, 255, 0.85)';
    case 'subtle':
      return 'rgba(255, 255, 255, 0.48)';
    case 'accent':
    case '#8B5CF6':
    case '#3B82F6':
    case '#10B981':
    case '#F59E0B':
    case '#EC4899':
    default:
      return 'var(--ds-accent)';
  }
}

function eventOccursOnDate(ev: CalendarEvent, dayStart: Date): boolean {
  const evDate = new Date(ev.startAt);
  const d0 = new Date(evDate.getFullYear(), evDate.getMonth(), evDate.getDate()).getTime();
  const dTarget = new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate()).getTime();
  if (dTarget < d0) return false;
  if (dTarget === d0) return true;
  if (ev.recurrence === 'daily') return true;
  if (ev.recurrence === 'weekly') return evDate.getDay() === dayStart.getDay();
  if (ev.recurrence === 'monthly') return evDate.getDate() === dayStart.getDate();
  if (ev.recurrence === 'yearly') {
    return evDate.getDate() === dayStart.getDate() && evDate.getMonth() === dayStart.getMonth();
  }
  return false;
}

export const CalendarWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, height } = useElementSize<HTMLDivElement>();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [cursorDate, setCursorDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [showAdd, setShowAdd] = useState(false);

  const [title, setTitle] = useState('');
  const [color, setColor] = useState<string>(EVENT_COLOR_TOKENS[0]);

  const viewMode = (widget.config?.viewMode as 'month' | 'week' | 'agenda') ?? 'month';

  useWidgetAction(widget.id, (action) => {
    if (action === 'calendar:toggle-add') setShowAdd((v) => !v);
  });

  useEffect(() => {
    void window.deskspace.calendar.listEvents().then(setEvents);
    return window.deskspace.calendar.onChange(setEvents);
  }, []);

  const todayKey = toLocalDateKeyClient(new Date());
  const selectedKey = toLocalDateKeyClient(selectedDate);

  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const start = new Date(year, month, 1 - startOffset);
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push(d);
    }
    return cells;
  }, [cursorDate]);

  const weekDays = useMemo(() => {
    const start = new Date(selectedDate);
    start.setDate(selectedDate.getDate() - selectedDate.getDay());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [selectedDate]);

  const selectedDayEvents = useMemo(
    () => events.filter((ev) => eventOccursOnDate(ev, selectedDate)),
    [events, selectedDate]
  );

  const weekEventEntries = useMemo(() => {
    const out: Array<{ ev: CalendarEvent; occDate: Date; key: string }> = [];
    for (const d of weekDays) {
      const dayKey = toLocalDateKeyClient(d);
      const dayMatches = events
        .filter((ev) => eventOccursOnDate(ev, d))
        .sort((a, b) => a.startAt - b.startAt);
      for (const ev of dayMatches) {
        out.push({ ev, occDate: d, key: `${ev.id}:${dayKey}` });
      }
    }
    return out;
  }, [events, weekDays]);

  const upcomingEvents = useMemo(() => {
    const now = Date.now() - 3600_000;
    return events.filter((e) => e.startAt >= now || e.recurrence !== 'none').slice(0, 8);
  }, [events]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const dt = new Date(selectedDate);
    dt.setHours(9, 0, 0, 0);
    await window.deskspace.calendar.upsertEvent({
      title: title.trim(),
      startAt: dt.getTime(),
      allDay: true,
      color,
      recurrence: 'none',
      reminderMinutes: null,
    });
    setTitle('');
    setShowAdd(false);
  };

  const containerH = height || Math.max(205, widget.height - 32);
  const tightCal = containerH < 225;
  const tallCal = containerH >= 285;
  const calCellClass = tightCal ? 'h-5 text-[13px]' : tallCal ? 'h-8 text-sm' : 'h-6 text-[15px]';

  return (
    <div ref={ref} className="flex h-full min-w-0 flex-col gap-1.5 overflow-hidden">
      {/* Header Title & Month / Week Navigation */}
      <div className="flex shrink-0 items-center justify-between gap-1 text-xs">
        <span className="ds-widget-title min-w-0 flex-1 truncate">
          {(viewMode === 'week' ? selectedDate : cursorDate).toLocaleDateString(undefined, {
            month: 'long',
            year: 'numeric',
          })}
        </span>
        <div className="flex shrink-0 items-center gap-0.5">
          {viewMode === 'week' && toLocalDateKeyClient(selectedDate) !== todayKey && (
            <button
              type="button"
              onClick={() => {
                const today = new Date();
                setSelectedDate(today);
                setCursorDate(today);
              }}
              className="mr-0.5 rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/85 transition hover:bg-white/20"
            >
              Today
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'week') {
                const d = new Date(selectedDate);
                d.setDate(d.getDate() - 7);
                setSelectedDate(d);
                setCursorDate(d);
              } else {
                const d = new Date(cursorDate);
                d.setMonth(d.getMonth() - 1);
                setCursorDate(d);
              }
            }}
            title={viewMode === 'week' ? 'Previous week' : 'Previous month'}
            className="rounded-full p-1 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (viewMode === 'week') {
                const d = new Date(selectedDate);
                d.setDate(d.getDate() + 7);
                setSelectedDate(d);
                setCursorDate(d);
              } else {
                const d = new Date(cursorDate);
                d.setMonth(d.getMonth() + 1);
                setCursorDate(d);
              }
            }}
            title={viewMode === 'week' ? 'Next week' : 'Next month'}
            className="rounded-full p-1 opacity-70 hover:bg-white/10 hover:opacity-100"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="ds-glass-card shrink-0 space-y-1.5 p-2 text-xs">
          <input
            type="text"
            placeholder={`Event on ${selectedDate.toLocaleDateString()}...`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full min-w-0 rounded-md border border-white/10 bg-black/35 px-2 py-1 text-xs outline-none"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1">
              {EVENT_COLOR_TOKENS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: resolveEventColor(c) }}
                  className={`h-3 w-3 rounded-full ${color === c ? 'ring-2 ring-white' : 'opacity-65'}`}
                />
              ))}
            </div>
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setTitle('');
                  setShowAdd(false);
                }}
                className="rounded-full bg-white/10 px-2.5 py-0.5 text-[12px] text-white/80 transition hover:bg-white/20 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[var(--ds-accent)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--ds-accent-fg)] transition hover:opacity-90"
              >
                Add
              </button>
            </div>
          </div>
        </form>
      )}

      {viewMode === 'month' && (
        <div className={`grid shrink-0 grid-cols-7 gap-0.5 text-center ${tightCal ? 'text-[13px]' : tallCal ? 'text-sm' : 'text-[15px]'}`}>
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <div key={i} className="pb-0.5 text-[13px] font-medium text-[var(--ds-text-secondary)]">
              {d}
            </div>
          ))}
          {monthDays.map((d) => {
            const dk = toLocalDateKeyClient(d);
            const isCurrentMonth = d.getMonth() === cursorDate.getMonth();
            const isToday = dk === todayKey;
            const isSelected = dk === selectedKey;
            const dayEvents = events.filter((ev) => eventOccursOnDate(ev, d));
            return (
              <button
                key={dk}
                type="button"
                onClick={() => setSelectedDate(d)}
                className={`relative flex ${calCellClass} flex-col items-center justify-center rounded-full transition-colors ${
                  isSelected
                    ? 'bg-[var(--ds-accent)] font-semibold text-[var(--ds-accent-fg)] shadow-sm'
                    : isToday
                    ? 'bg-[var(--ds-accent-soft)] font-semibold text-[var(--ds-accent)]'
                    : isCurrentMonth
                    ? 'hover:bg-white/10'
                    : 'opacity-30 hover:bg-white/5'
                }`}
              >
                <span>{d.getDate()}</span>
                {dayEvents.length > 0 && !isSelected && (
                  <span
                    className="absolute bottom-0.5 h-1 w-1 rounded-full"
                    style={{ backgroundColor: resolveEventColor(dayEvents[0].color) }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {viewMode === 'week' && (
        <div className="grid shrink-0 grid-cols-7 gap-1 text-center text-[13px]">
          {weekDays.map((d) => {
            const dk = toLocalDateKeyClient(d);
            const isToday = dk === todayKey;
            const isSelected = dk === selectedKey;
            const dayEvents = events.filter((ev) => eventOccursOnDate(ev, d));
            return (
              <button
                key={dk}
                type="button"
                onClick={() => setSelectedDate(d)}
                className={`relative flex min-w-0 flex-col items-center rounded-xl px-0.5 py-1.5 transition-colors ${
                  isSelected
                    ? 'bg-[var(--ds-accent)] font-semibold text-[var(--ds-accent-fg)] shadow-sm'
                    : isToday
                      ? 'bg-[var(--ds-accent-soft)] font-semibold text-[var(--ds-accent)]'
                      : 'bg-white/5 hover:bg-white/10'
                }`}
              >
                <span className="w-full truncate text-[11px] opacity-75">
                  {d.toLocaleDateString(undefined, { weekday: 'short' })}
                </span>
                <span className="text-xs font-semibold">{d.getDate()}</span>
                {dayEvents.length > 0 && !isSelected && (
                  <span
                    className="mt-0.5 h-1 w-1 rounded-full"
                    style={{ backgroundColor: resolveEventColor(dayEvents[0].color) }}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="ds-scroll min-h-0 flex-1 divide-y divide-white/[0.08] overflow-y-auto pr-0.5">
        {(() => {
          const displayedEntries =
            viewMode === 'agenda'
              ? upcomingEvents.map((ev) => ({
                  ev,
                  occDate: new Date(ev.startAt),
                  key: ev.id,
                }))
              : viewMode === 'week'
                ? weekEventEntries
                : selectedDayEvents.map((ev) => ({
                    ev,
                    occDate: selectedDate,
                    key: `${ev.id}:${selectedKey}`,
                  }));

          if (displayedEntries.length === 0) {
            return (
              <div className="py-3 text-center text-[13px] text-[var(--ds-text-secondary)]">
                No events
              </div>
            );
          }

          return displayedEntries.map(({ ev, occDate, key }) => (
            <div key={key} className="group flex items-center justify-between gap-2 py-1.5 text-sm">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-1 shrink-0 rounded-full"
                  style={{ backgroundColor: resolveEventColor(ev.color) }}
                />
                <div className="min-w-0">
                  <div className="truncate font-medium">{ev.title}</div>
                  <div className="text-[11px] leading-tight text-[var(--ds-text-secondary)]">
                    {occDate.toLocaleDateString(undefined, {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void window.deskspace.calendar.deleteEvent(ev.id)}
                className="rounded-full p-1 opacity-0 group-hover:opacity-100 hover:bg-white/15 hover:text-[var(--ds-text-primary)]"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ));
        })()}
      </div>
    </div>
  );
};
