import React, { useEffect, useState } from 'react';
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { Award, ChevronLeft, ChevronRight, Flame, TrendingUp } from 'lucide-react';
import { ProductivityOverview, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { useWidgetAction } from '../hooks/useWidgetAction';

function formatWeekRangeLabel(weekStart: string, weekEnd: string, index: number): string {
  if (index === 0) return 'This Week';
  if (index === 1) return 'Last Week';
  const [, m1, d1] = weekStart.split('-').map(Number);
  const [, m2, d2] = weekEnd.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (m1 === m2) return `${months[m1 - 1]} ${d1}–${d2}`;
  return `${months[m1 - 1]} ${d1}–${months[m2 - 1]} ${d2}`;
}

export const ProductivityScoreWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const [overview, setOverview] = useState<ProductivityOverview | null>(null);
  const [weekIndex, setWeekIndex] = useState(0);

  useEffect(() => {
    void window.deskspace.productivity.overview().then(setOverview);
    return window.deskspace.productivity.onChange(setOverview);
  }, []);

  useWidgetAction(widget.id, (action) => {
    if (action === 'productivity:prev-week') {
      setWeekIndex((prev) => {
        const maxIdx = Math.max(0, (overview?.weeklyHistory.length ?? 1) - 1);
        return Math.min(maxIdx, prev + 1);
      });
    } else if (action === 'productivity:next-week') {
      setWeekIndex((prev) => Math.max(0, prev - 1));
    } else if (action === 'productivity:this-week') {
      setWeekIndex(0);
    }
  });

  if (!overview) return <div className="text-xs opacity-60">Computing score...</div>;

  const history = overview.weeklyHistory?.length ? overview.weeklyHistory : [overview.currentWeek];
  const clampedIdx = Math.max(0, Math.min(weekIndex, history.length - 1));
  const selectedWeek = history[clampedIdx] ?? overview.currentWeek;
  const previousStoredWeek = history[clampedIdx + 1] ?? null;

  const canGoPrev = clampedIdx < history.length - 1;
  const canGoNext = clampedIdx > 0;

  const delta = previousStoredWeek
    ? Math.round(selectedWeek.score - previousStoredWeek.score)
    : null;
  const b = selectedWeek.breakdown;
  const bestValue = overview.bestDay?.score ?? selectedWeek.score;
  const screenTotal = (b.focusMinutes ?? 0) + (b.distractionMinutes ?? 0);

  const metrics = [
    { label: 'Tasks', score: b.tasksScore },
    { label: 'Coding', score: b.codingScore },
    { label: 'Focus', score: b.focusScore },
  ];

  const containerW = width || Math.max(200, widget.width - 32);
  const containerH = height || Math.max(185, widget.height - 32);
  const tight = containerH < 215 || containerW < 225;
  const showFullChart = widget.layoutVariant !== 'compact' && containerH >= 215 && containerW >= 210;
  const weekLabel = formatWeekRangeLabel(selectedWeek.weekStart, selectedWeek.weekEnd, clampedIdx);

  return (
    <div
      ref={ref}
      className={`flex h-full min-w-0 flex-col justify-between overflow-hidden ${tight ? 'gap-1' : 'gap-2'}`}
    >
      <div className="min-w-0">
        <div className="flex items-center justify-between gap-1.5">
          <div className="ds-widget-title truncate">Productivity</div>
          <div
            data-no-drag="true"
            className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.08] px-1 py-0.5 text-[12px] font-medium text-white/85"
          >
            <button
              type="button"
              disabled={!canGoPrev}
              onClick={() => setWeekIndex((i) => Math.min(history.length - 1, i + 1))}
              title="Previous stored week"
              className="rounded-full p-0.5 transition hover:bg-white/15 disabled:opacity-30"
            >
              <ChevronLeft className="h-3 w-3" />
            </button>
            <span className="px-1 whitespace-nowrap">{weekLabel}</span>
            <button
              type="button"
              disabled={!canGoNext}
              onClick={() => setWeekIndex((i) => Math.max(0, i - 1))}
              title="Next week"
              className="rounded-full p-0.5 transition hover:bg-white/15 disabled:opacity-30"
            >
              <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div className="mt-0.5 flex items-baseline gap-2">
          <span className="text-[calc(clamp(1.6rem,12cqw,2.15rem)+2px)] font-medium tracking-tight tabular-nums leading-none">
            {selectedWeek.score}
          </span>
          <span className="text-xs text-[var(--ds-text-secondary)]">/ 100</span>
          {delta !== null && (
            <span className={`text-xs font-medium ${delta >= 0 ? 'text-[var(--ds-accent)]' : 'text-[var(--ds-text-secondary)]'}`}>
              {delta >= 0 ? `+${delta}` : delta}
            </span>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-[var(--ds-text-secondary)]">
          <span className="flex shrink-0 items-center gap-0.5">
            <TrendingUp className="h-3.5 w-3.5 text-[var(--ds-accent)]" /> Avg {overview.weeklyAverage}
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            <Flame className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-85" /> {overview.streak}d
          </span>
          <span className="flex shrink-0 items-center gap-0.5">
            <Award className="h-3.5 w-3.5 text-[var(--ds-accent)]" /> Best {bestValue}
          </span>
          {screenTotal > 0 && (
            <span className="shrink-0 text-[12px] text-[var(--ds-accent)] opacity-90">
              · {b.focusRatioPercent ?? 0}% focus
            </span>
          )}
        </div>
      </div>

      {!tight && (
        <div className="space-y-0.5 text-[12px] leading-snug whitespace-pre-line text-[var(--ds-text-secondary)]">
          {selectedWeek.summaryText}
        </div>
      )}

      <div className={`grid grid-cols-3 border-t border-white/10 pt-1.5 ${tight ? 'gap-x-1.5 gap-y-0.5 text-[12px]' : 'gap-x-2.5 gap-y-1 text-xs'}`}>
        {metrics.map((m) => (
          <div key={m.label} className="min-w-0">
            <div className="flex items-center justify-between gap-1">
              <span className="truncate text-[var(--ds-text-secondary)]">{m.label}</span>
              <span className="shrink-0 font-semibold tabular-nums">{m.score}%</span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/15">
              <div className="h-full rounded-full bg-[var(--ds-accent)]" style={{ width: `${m.score}%` }} />
            </div>
          </div>
        ))}
      </div>

      {showFullChart ? (
        <div className={`${containerH >= 285 ? 'h-20' : 'h-12'} w-full shrink-0`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={selectedWeek.dailyScores} margin={{ top: 2, right: 2, left: 2, bottom: 0 }}>
              <XAxis
                dataKey="dayLabel"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 12, fill: 'rgba(255,255,255,0.62)' }}
                interval={0}
              />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.06)' }}
                contentStyle={{
                  background: 'rgba(15, 20, 32, 0.92)',
                  border: '1px solid rgba(255,255,255,0.16)',
                  borderRadius: 12,
                  fontSize: 13,
                }}
              />
              <Bar dataKey="score" radius={[4, 4, 2, 2]} maxBarSize={22}>
                {selectedWeek.dailyScores.map((entry) => (
                  <Cell
                    key={entry.dateKey}
                    fill={
                      entry.dateKey === overview.today.dateKey
                        ? 'var(--ds-accent)'
                        : entry.score > 0
                          ? 'var(--ds-accent-muted)'
                          : 'rgba(255, 255, 255, 0.14)'
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex h-7 w-full shrink-0 items-end justify-between gap-1 pt-0.5">
          {selectedWeek.dailyScores.map((entry) => {
            const barH = entry.score > 0 ? Math.max(4, Math.round((entry.score / 100) * 16)) : 3;
            const isToday = entry.dateKey === overview.today.dateKey;
            return (
              <div
                key={entry.dateKey}
                title={`${entry.dayLabel} (${entry.dateKey}): ${entry.score}/100`}
                className="flex flex-1 flex-col items-center justify-end gap-0.5"
              >
                <div
                  className="w-full max-w-[16px] rounded-t"
                  style={{
                    height: `${barH}px`,
                    backgroundColor: isToday
                      ? 'var(--ds-accent)'
                      : entry.score > 0
                        ? 'var(--ds-accent-muted)'
                        : 'rgba(255, 255, 255, 0.16)',
                  }}
                />
                <span className="text-[11px] leading-none text-white/55">{entry.dayLabel[0]}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
