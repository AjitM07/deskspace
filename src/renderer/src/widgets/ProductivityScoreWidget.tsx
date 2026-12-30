import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, ChevronLeft, ChevronRight, Flame, RefreshCw, TrendingUp } from 'lucide-react';
import { ProductivityOverview, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { useWidgetAction } from '../hooks/useWidgetAction';

function buildSmoothSvgPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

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
  const [syncingLeetCode, setSyncingLeetCode] = useState(false);

  const handleSyncLeetCode = async () => {
    if (syncingLeetCode) return;
    setSyncingLeetCode(true);
    try {
      await window.deskspace.coding.syncLeetCode();
      const fresh = await window.deskspace.productivity.overview();
      setOverview(fresh);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('LEETCODE_CHALLENGE_REQUIRED')) {
        void window.deskspace.coding.openLeetCodeVerify();
      }
    } finally {
      setSyncingLeetCode(false);
    }
  };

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
    } else if (action === 'productivity:sync-leetcode') {
      void handleSyncLeetCode();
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
      className={`flex h-full min-w-0 flex-col overflow-hidden ${tight ? 'gap-1' : 'gap-2'}`}
    >
      <div className="min-w-0 shrink-0">
        <div className="flex items-center justify-between gap-1.5">
          <div className="ds-widget-title min-w-0 flex-1 truncate">Productivity</div>
          <div data-no-drag="true" className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={syncingLeetCode}
              onClick={() => void handleSyncLeetCode()}
              title="Sync LeetCode (@ajit_m07)"
              className="flex h-6 w-6 items-center justify-center rounded-full bg-white/[0.08] text-white/80 transition hover:bg-white/15 hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${syncingLeetCode ? 'animate-spin' : ''}`} />
            </button>
            <div className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.08] px-1 py-0.5 text-[12px] font-medium text-white/85">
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
        <div className="shrink-0 space-y-0.5 text-[12px] leading-snug whitespace-pre-line text-[var(--ds-text-secondary)]">
          {selectedWeek.summaryText}
        </div>
      )}

      <div className={`grid shrink-0 grid-cols-3 border-t border-white/10 pt-1.5 ${tight ? 'gap-x-1.5 gap-y-0.5 text-[12px]' : 'gap-x-2.5 gap-y-1 text-xs'}`}>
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

      {(() => {
        const chartData = selectedWeek.dailyScores.map((entry) => ({
          ...entry,
          plotScore: entry.dateKey > overview.today.dateKey ? null : Math.round(entry.score),
        }));

        const activeVals = chartData
          .map((d) => d.plotScore)
          .filter((v): v is number => v !== null);
        const minVal = activeVals.length > 0 ? Math.min(...activeVals) : 0;
        const maxVal = activeVals.length > 0 ? Math.max(...activeVals) : 10;
        const span = maxVal - minVal;
        const yMin = maxVal <= 25 || span < 12 ? Math.max(0, minVal - 5) : 0;
        const yMax = Math.min(100, Math.max(yMin + 12, Math.ceil(maxVal + Math.max(4, span * 0.28))));

        if (showFullChart) {
          const gradId = `prod-line-grad-${widget.id}`;
          return (
            <div className="relative min-h-[56px] w-full flex-1">
              <div className="absolute inset-0">
                <ResponsiveContainer width="100%" height="100%" debounce={40}>
                <AreaChart data={chartData} margin={{ top: 8, right: 12, left: 12, bottom: 2 }}>
                  <defs>
                    <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ds-accent)" stopOpacity={0.38} />
                      <stop offset="78%" stopColor="var(--ds-accent)" stopOpacity={0.08} />
                      <stop offset="100%" stopColor="var(--ds-accent)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    stroke="rgba(255,255,255,0.06)"
                    strokeDasharray="3 3"
                    vertical={false}
                  />
                  <XAxis
                    dataKey="dayLabel"
                    height={18}
                    padding={{ left: 4, right: 4 }}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: 'rgba(255,255,255,0.65)' }}
                    interval={0}
                  />
                  <YAxis hide domain={[yMin, yMax]} />
                  <Tooltip
                    cursor={{ stroke: 'var(--ds-accent-border)', strokeWidth: 1 }}
                    contentStyle={{
                      background: 'rgba(11, 14, 22, 0.92)',
                      border: '1px solid rgba(255,255,255,0.14)',
                      borderRadius: 12,
                      fontSize: 12,
                      padding: '5px 9px',
                    }}
                    formatter={(value: number) => [`${value} / 100`, 'Score']}
                  />
                  <Area
                    type="monotone"
                    dataKey="plotScore"
                    connectNulls={false}
                    isAnimationActive={false}
                    stroke="var(--ds-accent)"
                    strokeWidth={2.4}
                    strokeLinecap="round"
                    fill={`url(#${gradId})`}
                    dot={(dotProps: {
                      cx?: number;
                      cy?: number;
                      index?: number;
                      payload?: { dateKey?: string; plotScore?: number | null };
                    }) => {
                      const { cx, cy, index, payload } = dotProps;
                      if (
                        cx === undefined ||
                        cy === undefined ||
                        payload?.plotScore === null ||
                        payload?.plotScore === undefined
                      ) {
                        return <g key={index} />;
                      }
                      const isToday = payload.dateKey === overview.today.dateKey;
                      if (isToday) {
                        return (
                          <g key={index}>
                            <circle cx={cx} cy={cy} r={6} fill="var(--ds-accent-soft)" />
                            <circle
                              cx={cx}
                              cy={cy}
                              r={3.2}
                              fill="#FFFFFF"
                              stroke="var(--ds-accent)"
                              strokeWidth={1.8}
                            />
                          </g>
                        );
                      }
                      return (
                        <circle
                          key={index}
                          cx={cx}
                          cy={cy}
                          r={2.4}
                          fill="var(--ds-accent)"
                          stroke="rgba(9,11,16,0.65)"
                          strokeWidth={1}
                        />
                      );
                    }}
                    activeDot={{
                      r: 4.5,
                      fill: '#FFFFFF',
                      stroke: 'var(--ds-accent)',
                      strokeWidth: 2,
                    }}
                  />
                </AreaChart>
              </ResponsiveContainer>
              </div>
            </div>
          );
        }

        // Compact smooth SVG sparkline synced with --ds-accent & adaptive scaling
        const ySpan = Math.max(1, yMax - yMin);
        const pts = chartData
          .map((entry, idx) =>
            entry.plotScore === null
              ? null
              : {
                  x: 10 + (idx / Math.max(1, chartData.length - 1)) * 180,
                  y: 26 - (Math.max(0, entry.plotScore - yMin) / ySpan) * 20,
                  isToday: entry.dateKey === overview.today.dateKey,
                }
          )
          .filter((p): p is { x: number; y: number; isToday: boolean } => p !== null);

        const linePath = buildSmoothSvgPath(pts);
        const areaPath =
          pts.length >= 2
            ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} 30 L ${pts[0].x.toFixed(1)} 30 Z`
            : '';
        const miniGradId = `prod-mini-grad-${widget.id}`;

        return (
          <div className="flex min-h-[36px] w-full flex-1 flex-col justify-end pt-0.5">
            <svg viewBox="0 0 200 32" preserveAspectRatio="none" className="min-h-[22px] w-full flex-1 overflow-visible">
              <defs>
                <linearGradient id={miniGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--ds-accent)" stopOpacity={0.36} />
                  <stop offset="100%" stopColor="var(--ds-accent)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <line x1="8" y1="28" x2="192" y2="28" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
              {areaPath && <path d={areaPath} fill={`url(#${miniGradId})`} />}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="var(--ds-accent)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              )}
              {pts.map((pt, idx) =>
                pt.isToday ? (
                  <g key={idx}>
                    <circle cx={pt.x} cy={pt.y} r="4.5" fill="var(--ds-accent-soft)" />
                    <circle cx={pt.x} cy={pt.y} r="2.3" fill="#FFFFFF" stroke="var(--ds-accent)" strokeWidth="1.25" />
                  </g>
                ) : (
                  <circle key={idx} cx={pt.x} cy={pt.y} r="1.7" fill="var(--ds-accent)" />
                )
              )}
            </svg>
            <div className="flex justify-between px-1.5 text-[10px] leading-none text-white/60">
              {selectedWeek.dailyScores.map((entry) => (
                <span key={entry.dateKey}>{entry.dayLabel[0]}</span>
              ))}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
