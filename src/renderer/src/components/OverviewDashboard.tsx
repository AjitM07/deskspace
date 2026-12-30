import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  EyeOff,
  Flame,
  Layers,
  LayoutGrid,
  Lock,
  Monitor,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AppSettings,
  CodingStatsSummary,
  isWidgetTheme,
  LayoutProfile,
  ProductivityOverview,
  WIDGET_THEMES,
  WidgetInstance,
} from '@shared/types';
import { variantToSizePreset } from '@shared/widgetRegistry';
import { WidgetPreviewThumbnail } from './WidgetPreviewCard';

interface OverviewDashboardProps {
  settings: AppSettings;
  activeProfile: LayoutProfile | undefined;
  widgets: WidgetInstance[];
  productivity: ProductivityOverview | null;
  coding: CodingStatsSummary | null;
  onNavigate: (tab: 'widgets' | 'layouts' | 'analytics' | 'appearance' | 'system') => void;
  onNotify: (msg: string) => void;
}

const SURFACE =
  'rounded-2xl border border-white/[0.07] bg-[#111319] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]';
const SUBSURFACE = 'rounded-xl border border-white/[0.06] bg-[#0B0D12]';
const BTN_PRIMARY =
  'inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200';
const BTN_GLASS =
  'inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-white/[0.18] hover:bg-white/[0.09]';

function formatMinutesCompact(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes));
  if (m < 60) return `${m}m`;
  const hrs = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

function formatShortDateRange(startKey?: string, endKey?: string): string {
  if (!startKey || !endKey) return 'Monday – Sunday';
  const formatOne = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    if (!y || !m || !d) return key;
    return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  };
  return `${formatOne(startKey)} – ${formatOne(endKey)}`;
}

const LAYERING_LABELS: Record<AppSettings['layeringMode'], string> = {
  desktop: 'Desktop Layer',
  pinned: 'WorkerW Pinned',
  floating: 'Floating HUD',
};

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  settings,
  activeProfile,
  widgets,
  productivity,
  coding,
  onNavigate,
  onNotify,
}) => {
  const [historyOffset, setHistoryOffset] = useState(0);
  const [hoveredWidgetId, setHoveredWidgetId] = useState<string | null>(null);
  const [syncingLeetCode, setSyncingLeetCode] = useState(false);
  const [leetCodeNeedsVerify, setLeetCodeNeedsVerify] = useState(false);
  const [editingFocusTarget, setEditingFocusTarget] = useState(false);
  const [targetHours, setTargetHours] = useState(
    Math.floor((settings.weeklyGoalFocusMinutes || 600) / 60)
  );
  const [targetMins, setTargetMins] = useState((settings.weeklyGoalFocusMinutes || 600) % 60);

  useEffect(() => {
    const total = settings.weeklyGoalFocusMinutes || 600;
    setTargetHours(Math.floor(total / 60));
    setTargetMins(total % 60);
  }, [settings.weeklyGoalFocusMinutes]);

  const lcProfile = coding?.leetcodeProfile ?? null;

  const triggerLeetCodeSync = async (announce = false) => {
    setSyncingLeetCode(true);
    try {
      const res = await window.deskspace.coding.syncLeetCode();
      setLeetCodeNeedsVerify(false);
      if (announce) {
        onNotify(res.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('LEETCODE_CHALLENGE_REQUIRED')) {
        setLeetCodeNeedsVerify(true);
      }
    } finally {
      setSyncingLeetCode(false);
    }
  };

  useEffect(() => {
    const stale = !lcProfile || !lcProfile.syncedAt || Date.now() - lcProfile.syncedAt > 10 * 60_000;
    if (stale) {
      void triggerLeetCodeSync(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const historyList = useMemo(() => {
    if (!productivity) return [];
    const list = productivity.weeklyHistory ?? [];
    if (list.length > 0) return list;
    return productivity.currentWeek ? [productivity.currentWeek] : [];
  }, [productivity]);

  const clampedOffset = Math.min(Math.max(0, historyOffset), Math.max(0, historyList.length - 1));
  const selectedWeek =
    historyList.length > 0
      ? historyList[clampedOffset]
      : productivity?.currentWeek ?? null;

  const currentScore = productivity?.currentWeek.score ?? 0;
  const lastWeekScore = productivity?.lastWeek?.score ?? null;
  const weekDelta = lastWeekScore !== null ? currentScore - lastWeekScore : null;

  const focusMinutes = productivity?.currentWeek.breakdown.focusMinutes ?? 0;
  const weeklyFocusTarget = Math.max(15, settings.weeklyGoalFocusMinutes || settings.dailyGoalFocusMinutes * 5);
  const tasksCompleted = productivity?.currentWeek.breakdown.tasksCompleted ?? 0;
  const tasksTotal = productivity?.currentWeek.breakdown.tasksTotal ?? 0;
  const taskCompletionPct = tasksTotal > 0 ? Math.min(100, Math.round((tasksCompleted / tasksTotal) * 100)) : 0;

  const visibleCount = widgets.filter((w) => w.isVisible).length;
  const lockedCount = widgets.filter((w) => w.isLocked).length;

  const globalThemeLabel =
    WIDGET_THEMES.find((t) => t.id === settings.widgetTheme)?.label ?? 'Dark Glassmorphism';

  // Compute normalized desktop bounds for the spatial minimap so multi-monitor or high-DPI workspaces fit cleanly.
  const canvasBounds = useMemo(() => {
    let minX = 0;
    let minY = 0;
    let maxX = 1920;
    let maxY = 1080;
    for (const w of widgets) {
      if (w.x < minX) minX = w.x;
      if (w.y < minY) minY = w.y;
      if (w.x + w.width + 24 > maxX) maxX = w.x + w.width + 24;
      if (w.y + w.height + 48 > maxY) maxY = w.y + w.height + 48;
    }
    return {
      minX,
      minY,
      width: Math.max(640, maxX - minX),
      height: Math.max(360, maxY - minY),
    };
  }, [widgets]);

  const pillars = [
    {
      key: 'tasks',
      label: 'Tasks',
      value: Math.round(selectedWeek?.breakdown.tasksScore ?? 0),
    },
    {
      key: 'coding',
      label: 'Coding',
      value: Math.round(selectedWeek?.breakdown.codingScore ?? 0),
    },
    {
      key: 'focus',
      label: 'Focus',
      value: Math.round(selectedWeek?.breakdown.focusScore ?? 0),
    },
    {
      key: 'goals',
      label: 'Goals',
      value: Math.round(selectedWeek?.breakdown.goalsScore ?? 0),
    },
  ];

  const chartData = useMemo(() => {
    const todayKey = productivity?.today.dateKey ?? '9999-99-99';
    return (selectedWeek?.dailyScores ?? []).map((pt) => ({
      day: pt.dayLabel,
      score: pt.dateKey > todayKey ? null : Math.round(pt.score),
      dateKey: pt.dateKey,
    }));
  }, [selectedWeek, productivity?.today.dateKey]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-5"
    >
      {/* Top Executive Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-white">Overview</h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={async () => {
              await window.deskspace.widgets.autoArrange(false);
              onNotify('Arranged unlocked widgets onto the desktop grid.');
            }}
            className={BTN_GLASS}
          >
            <LayoutGrid className="h-3.5 w-3.5 text-zinc-300" />
            Auto-Arrange Grid
          </button>
          <button type="button" onClick={() => onNavigate('widgets')} className={BTN_PRIMARY}>
            <Plus className="h-3.5 w-3.5" />
            Add Widget
          </button>
        </div>
      </div>

      {/* 4-Card Telemetry Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* Weekly Productivity */}
        <div className={`${SURFACE} flex flex-col justify-between p-4`}>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-zinc-400">Weekly Score</span>
            <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300">
              <Activity className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="text-2xl font-semibold tracking-tight text-white tabular-nums">
              {currentScore}
              <span className="ml-1 text-xs font-normal text-zinc-500">/ 100</span>
            </div>
            {weekDelta !== null && (
              <span
                className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[12px] font-medium tabular-nums ${weekDelta >= 0
                  ? 'bg-emerald-500/10 text-emerald-300'
                  : 'bg-rose-500/10 text-rose-300'
                  }`}
              >
                {weekDelta >= 0 ? (
                  <ArrowUpRight className="h-3 w-3" />
                ) : (
                  <ArrowDownRight className="h-3 w-3" />
                )}
                {weekDelta >= 0 ? `+${weekDelta}` : weekDelta}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-[13px] text-zinc-500 tabular-nums">

          </div>
        </div>

        {/* Focus & Tasks */}
        <div className={`${SURFACE} flex flex-col justify-between p-4`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-zinc-400">Focus &amp; Tasks</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setEditingFocusTarget((v) => !v)}
                className="flex h-6 items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 text-[11px] font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
                title="Edit weekly focus target"
              >
                {editingFocusTarget ? <X className="h-3 w-3" /> : <Pencil className="h-3 w-3" />}
                <span>{editingFocusTarget ? 'Cancel' : 'Target'}</span>
              </button>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300">
                <Clock3 className="h-3.5 w-3.5" />
              </span>
            </div>
          </div>

          {editingFocusTarget ? (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const total = Math.max(
                  15,
                  Math.min(10080, Math.floor(targetHours) * 60 + Math.floor(targetMins))
                );
                await window.deskspace.settings.update({ weeklyGoalFocusMinutes: total });
                setEditingFocusTarget(false);
                onNotify(`Weekly focus target saved (${Math.floor(total / 60)}h ${total % 60}m).`);
              }}
              className="mt-2 flex items-end gap-1.5"
            >
              <label className="min-w-0 flex-1 text-[11px] text-zinc-400">
                Hrs
                <input
                  type="number"
                  min={0}
                  max={168}
                  value={targetHours}
                  onChange={(e) =>
                    setTargetHours(Math.max(0, Math.min(168, Number(e.target.value) || 0)))
                  }
                  className="mt-0.5 w-full rounded-md border border-white/[0.1] bg-[#0A0C10] px-2 py-1 text-xs text-white outline-none focus:border-white/30"
                />
              </label>
              <label className="min-w-0 flex-1 text-[11px] text-zinc-400">
                Min
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={targetMins}
                  onChange={(e) =>
                    setTargetMins(Math.max(0, Math.min(59, Number(e.target.value) || 0)))
                  }
                  className="mt-0.5 w-full rounded-md border border-white/[0.1] bg-[#0A0C10] px-2 py-1 text-xs text-white outline-none focus:border-white/30"
                />
              </label>
              <button
                type="submit"
                className="inline-flex h-[28px] shrink-0 items-center gap-1 rounded-md bg-white px-2.5 text-[11px] font-semibold text-zinc-950 transition hover:bg-zinc-200"
              >
                <Check className="h-3 w-3" /> Save
              </button>
            </form>
          ) : (
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <div className="text-2xl font-semibold tracking-tight text-white tabular-nums">
                {formatMinutesCompact(focusMinutes)}
                <span className="ml-1.5 text-xs font-normal text-zinc-500">
                  / {formatMinutesCompact(weeklyFocusTarget)}
                </span>
              </div>
              <span className="text-[13px] font-medium text-zinc-300 tabular-nums">
                {tasksCompleted}/{tasksTotal} tasks
              </span>
            </div>
          )}

          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className="h-full rounded-full bg-white/80 transition-all"
              style={{ width: `${taskCompletionPct}%` }}
            />
          </div>
        </div>

        {/* LeetCode Consistency */}
        <div className={`${SURFACE} flex flex-col justify-between p-4`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="text-[13px] font-medium text-zinc-400">LeetCode Streak</span>
              <button
                type="button"
                onClick={() =>
                  void window.deskspace.links.open(
                    'url',
                    lcProfile?.profileUrl ?? 'https://leetcode.com/u/ajit_m07/'
                  )
                }
                className="truncate rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[12px] text-zinc-400 transition hover:border-white/20 hover:text-white"
                title="Open LeetCode profile"
              >
                @{lcProfile?.username ?? 'ajit_m07'}
              </button>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={syncingLeetCode}
                onClick={() => void triggerLeetCodeSync(true)}
                className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300 transition hover:border-white/20 hover:text-white disabled:opacity-50"
                title="Sync live stats from LeetCode"
              >
                <RefreshCw className={`h-3 w-3 ${syncingLeetCode ? 'animate-spin' : ''}`} />
              </button>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300">
                <Flame className="h-3.5 w-3.5" />
              </span>
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="text-2xl font-semibold tracking-tight text-white tabular-nums">
              {lcProfile ? lcProfile.currentStreak : coding?.currentStreak ?? 0}d
            </div>
            <span className="text-[13px] text-zinc-400 tabular-nums">
              Max {lcProfile ? lcProfile.streak : coding?.longestStreak ?? 0}d
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-1 text-[13px] text-zinc-500 tabular-nums">
            {leetCodeNeedsVerify ? (
              <button
                type="button"
                onClick={() => void window.deskspace.coding.openLeetCodeVerify()}
                className="font-medium text-amber-300 hover:underline"
              >
                Verify LeetCode session →
              </button>
            ) : lcProfile && lcProfile.totalSolved > 0 ? (
              <>
                <span className="text-zinc-300">{lcProfile.totalSolved} solved</span>
              </>
            ) : (
              <>
                <span>{lcProfile?.totalActiveDays ?? 0} active days</span>
                <span>{lcProfile?.submissionsThisMonth ?? coding?.monthlyProblems ?? 0} subs mo</span>
              </>
            )}
          </div>
        </div>

        {/* Desktop Layer */}
        <div className={`${SURFACE} flex flex-col justify-between p-4`}>
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-zinc-400">Desktop Surface</span>
            <span className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300">
              <Monitor className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <div className="text-2xl font-semibold tracking-tight text-white tabular-nums">
              {visibleCount}
              <span className="ml-1 text-xs font-normal text-zinc-500">/ {widgets.length}</span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('appearance')}
              className="rounded-md border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[12px] font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              {LAYERING_LABELS[settings.layeringMode]}
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between text-[13px] text-zinc-500">
            <span>{lockedCount} locked</span>
            <span>{settings.snapToGrid ? `${settings.gridSize}px grid` : 'Free placement'}</span>
          </div>
        </div>
      </div>

      {/* Asymmetric Command Bento: Productivity Trajectory (Left) + Desktop Spatial Minimap (Right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Weekly Productivity Trajectory & Breakdown */}
        <div className={`${SURFACE} flex flex-col justify-between p-4 lg:col-span-7`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-white">Weekly Trajectory</h2>
                <span className="rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 text-[12px] font-medium text-zinc-400 tabular-nums">
                  {formatShortDateRange(selectedWeek?.weekStart, selectedWeek?.weekEnd)}
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-zinc-500">
                Monday–Sunday normalized score progression &amp; pillar weights
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/[0.07] bg-[#0B0D12] p-0.5 text-[13px]">
              <button
                type="button"
                disabled={clampedOffset >= historyList.length - 1}
                onClick={() => setHistoryOffset((v) => v + 1)}
                className="rounded-md p-1 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
                title="Previous week"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setHistoryOffset(0)}
                className="px-2 py-0.5 text-[12px] font-medium text-zinc-200 transition hover:text-white"
              >
                {clampedOffset === 0
                  ? 'This Week'
                  : clampedOffset === 1
                    ? 'Last Week'
                    : `${clampedOffset}w ago`}
              </button>
              <button
                type="button"
                disabled={clampedOffset === 0}
                onClick={() => setHistoryOffset((v) => Math.max(0, v - 1))}
                className="rounded-md p-1 text-zinc-400 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-30"
                title="Next week"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 h-36 w-full">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 6, right: 8, left: -26, bottom: 0 }}>
                  <defs>
                    <linearGradient id="overviewScoreGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--ds-accent)" stopOpacity={0.30} />
                      <stop offset="100%" stopColor="var(--ds-accent)" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="day"
                    tick={{ fill: '#71717a', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 50, 100]}
                    tick={{ fill: '#52525b', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ stroke: 'var(--ds-accent-border)', strokeWidth: 1 }}
                    contentStyle={{
                      backgroundColor: '#0B0D12',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      fontSize: '13px',
                      color: '#f4f4f5',
                      padding: '6px 10px',
                    }}
                    formatter={(val: number) => [`${val} / 100`, 'Score']}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    connectNulls={false}
                    stroke="var(--ds-accent)"
                    strokeWidth={2}
                    strokeLinecap="round"
                    fill="url(#overviewScoreGrad)"
                    dot={{ r: 2.5, fill: 'var(--ds-accent)', strokeWidth: 0 }}
                    activeDot={{ r: 4.5, fill: '#ffffff', stroke: 'var(--ds-accent)', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-white/[0.07] text-xs text-zinc-500">
                Complete tasks or focus sessions to populate weekly trajectory.
              </div>
            )}
          </div>

          {/* 4-pillar breakdown + integrated insight */}
          <div className="mt-3 space-y-3 border-t border-white/[0.06] pt-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {pillars.map((p) => (
                <div key={p.key} className={`${SUBSURFACE} px-2.5 py-2`}>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-zinc-400">{p.label}</span>
                    <span className="font-semibold text-zinc-200 tabular-nums">{p.value}%</span>
                  </div>
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-white/75 transition-all"
                      style={{ width: `${Math.min(100, Math.max(0, p.value))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-start gap-2 text-xs text-zinc-300">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <div className="space-y-0.5 whitespace-pre-line leading-relaxed">
                {selectedWeek?.summaryText ?? 'Productivity starts fresh at zero every Monday morning.'}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Desktop Spatial Minimap */}
        <div className={`${SURFACE} flex flex-col justify-between p-4 lg:col-span-5`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Desktop Canvas</h2>
              <p className="mt-0.5 text-[13px] text-zinc-500">
                Spatial map of {activeProfile?.name ?? 'current'} layout
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('layouts')}
              className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-[12px] font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              <Layers className="h-3 w-3" /> Profiles
            </button>
          </div>

          <div className="relative my-3 aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/[0.08] bg-[radial-gradient(circle_at_25%_20%,rgba(255,255,255,0.06),transparent_55%),linear-gradient(155deg,#131621_0%,#080A0F_100%)] shadow-inner">
            {/* Subtle desktop grid dots */}
            <div
              className="pointer-events-none absolute inset-0 opacity-20"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(255,255,255,0.22) 1px, transparent 1px)',
                backgroundSize: '14px 14px',
              }}
            />

            {widgets.length === 0 ? (
              <div className="relative z-10 flex h-full flex-col items-center justify-center gap-2 text-center">
                <span className="text-xs text-zinc-500">No widgets placed on desktop</span>
                <button type="button" onClick={() => onNavigate('widgets')} className={BTN_GLASS}>
                  <Plus className="h-3 w-3" /> Browse Gallery
                </button>
              </div>
            ) : (
              widgets.map((w) => {
                const leftPct = ((w.x - canvasBounds.minX) / canvasBounds.width) * 100;
                const topPct = ((w.y - canvasBounds.minY) / canvasBounds.height) * 100;
                const widthPct = (w.width / canvasBounds.width) * 100;
                const heightPct = (w.height / canvasBounds.height) * 100;
                const isHovered = hoveredWidgetId === w.id;

                return (
                  <button
                    key={w.id}
                    type="button"
                    onMouseEnter={() => setHoveredWidgetId(w.id)}
                    onMouseLeave={() => setHoveredWidgetId(null)}
                    onClick={() =>
                      void window.deskspace.widgets.update({ id: w.id, isVisible: !w.isVisible })
                    }
                    title={`${w.title} (${w.width}×${w.height}) — Click to ${w.isVisible ? 'hide' : 'show'
                      }`}
                    style={{
                      left: `${Math.max(0, Math.min(96, leftPct))}%`,
                      top: `${Math.max(0, Math.min(94, topPct))}%`,
                      width: `${Math.max(5, Math.min(100 - leftPct, widthPct))}%`,
                      height: `${Math.max(7, Math.min(100 - topPct, heightPct))}%`,
                    }}
                    className={`absolute flex flex-col justify-between overflow-hidden rounded-md border px-1.5 py-1 text-left transition ${w.isVisible
                      ? isHovered
                        ? 'z-20 border-white/55 bg-white/[0.18] shadow-[0_4px_14px_rgba(0,0,0,0.5)]'
                        : 'z-10 border-white/25 bg-white/[0.09] backdrop-blur-sm hover:border-white/45'
                      : 'z-0 border-dashed border-white/15 bg-white/[0.02] opacity-45 hover:opacity-75'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-medium leading-none text-white/90">
                        {w.title}
                      </span>
                      <span
                        className={`h-1 w-1 shrink-0 rounded-full ${w.isLocked
                          ? 'bg-amber-400'
                          : w.isVisible
                            ? 'bg-emerald-400'
                            : 'bg-zinc-500'
                          }`}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-[13px] text-zinc-400">
            <span>Click any tile to toggle visibility</span>
            <button
              type="button"
              onClick={() => void window.deskspace.widgets.peek()}
              className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[12px] font-medium text-zinc-200 transition hover:border-white/20"
            >
              Peek
            </button>
          </div>
        </div>
      </div>

      {/* Active Profile Widgets — Visual Glass Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-200">
              Active Desktop Widgets ({activeProfile?.name ?? 'Default'})
            </h2>
            <p className="text-[13px] text-zinc-500">
              Adjust widget sizes, visibility, position locks, or per-widget glass themes.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('appearance')}
            className="text-[13px] font-medium text-zinc-400 transition hover:text-white"
          >
            Configure Global Theme →
          </button>
        </div>

        {widgets.length === 0 ? (
          <div className={`${SURFACE} flex items-center justify-between p-5 text-xs text-zinc-400`}>
            <span>This profile currently has no desktop widgets.</span>
            <button type="button" onClick={() => onNavigate('widgets')} className={BTN_PRIMARY}>
              <Plus className="h-3.5 w-3.5" /> Add from Widget Gallery
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-x-5 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
            {widgets.map((w) => {
              const activeSz = variantToSizePreset(w.layoutVariant);
              const customTheme = isWidgetTheme(w.config?.theme) ? w.config.theme : '';
              const highlighted = hoveredWidgetId === w.id;

              return (
                <div
                  key={w.id}
                  onMouseEnter={() => setHoveredWidgetId(w.id)}
                  onMouseLeave={() => setHoveredWidgetId(null)}
                  className="flex flex-col gap-2.5 text-xs"
                >
                  {/* Standalone Glass Desktop Widget */}
                  <WidgetPreviewThumbnail
                    type={w.widgetType}
                    compact
                    highlighted={highlighted}
                    dimmed={!w.isVisible}
                  />

                  {/* Actions directly below the widget */}
                  <div className="space-y-2 px-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${w.isVisible ? 'bg-emerald-400' : 'bg-zinc-500'
                            }`}
                        />
                        <span className="truncate font-semibold text-white">{w.title}</span>
                        <span className="shrink-0 text-[12px] text-zinc-500 tabular-nums">
                          {w.width}×{w.height}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await window.deskspace.widgets.update({ id: w.id, isVisible: !w.isVisible });
                            onNotify(`${w.isVisible ? 'Hidden' : 'Shown'} ${w.title}.`);
                          }}
                          className="rounded-lg border border-white/[0.07] bg-[#0B0D12] p-1 text-zinc-400 transition hover:border-white/[0.16] hover:text-white"
                          title={w.isVisible ? 'Hide widget' : 'Show widget'}
                        >
                          {w.isVisible ? (
                            <Eye className="h-3.5 w-3.5" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5 opacity-55" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await window.deskspace.widgets.update({ id: w.id, isLocked: !w.isLocked });
                            onNotify(`${w.isLocked ? 'Unlocked' : 'Locked'} ${w.title}.`);
                          }}
                          className="rounded-lg border border-white/[0.07] bg-[#0B0D12] p-1 text-zinc-400 transition hover:border-white/[0.16] hover:text-white"
                          title={w.isLocked ? 'Unlock position' : 'Lock position'}
                        >
                          {w.isLocked ? (
                            <Lock className="h-3.5 w-3.5 text-amber-400" />
                          ) : (
                            <Unlock className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex shrink-0 rounded-lg border border-white/[0.07] bg-[#0A0C10] p-0.5 text-[12px]">
                        {(['small', 'medium', 'large'] as const).map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={async () => {
                              await window.deskspace.widgets.setSize(w.id, sz);
                              onNotify(`Resized ${w.title} to ${sz}.`);
                            }}
                            className={`rounded-md px-2 py-0.5 uppercase transition ${activeSz === sz
                              ? 'bg-white font-semibold text-zinc-950'
                              : 'text-zinc-400 hover:text-white'
                              }`}
                          >
                            {sz[0]}
                          </button>
                        ))}
                      </div>

                      <div className="relative min-w-0 flex-1">
                        <select
                          aria-label={`Theme for ${w.title}`}
                          value={customTheme}
                          style={{ colorScheme: 'dark' }}
                          onChange={async (e) => {
                            const val = e.target.value;
                            await window.deskspace.widgets.update({
                              id: w.id,
                              config: { ...w.config, theme: isWidgetTheme(val) ? val : null },
                            });
                            const themeLabel = isWidgetTheme(val)
                              ? WIDGET_THEMES.find((t) => t.id === val)?.label ?? val
                              : `Global (${globalThemeLabel})`;
                            onNotify(`${w.title} theme updated to ${themeLabel}.`);
                          }}
                          className="w-full appearance-none truncate rounded-lg border border-white/[0.08] bg-[#0A0C10] py-1 pl-2.5 pr-6 text-[13px] text-zinc-200 outline-none transition hover:border-white/[0.16] focus:border-white/25"
                        >
                          <option value="">Global ({globalThemeLabel})</option>
                          {WIDGET_THEMES.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-500" />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
};
