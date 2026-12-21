import {
  ProductivityBreakdown,
  ProductivityDaily,
  ProductivityOverview,
  ProductivityWeekly,
  ScoringWeights,
  WeeklyGraphPoint,
} from '@shared/types';
import { CodingRepository } from '../db/repositories/codingRepo';
import { ProductivityRepository } from '../db/repositories/productivityRepo';
import { SettingsRepository } from '../db/repositories/settingsRepo';
import { TaskRepository } from '../db/repositories/taskRepo';
import { TimerRepository } from '../db/repositories/timerRepo';
import {
  addDaysDateKey,
  endOfDayEpoch,
  getWeekDays,
  getWeekStartDateKey,
  parseLocalDateKey,
  startOfDayEpoch,
  toLocalDateKey,
} from '../utils/dateKey';

export function computeWeightedScore(
  breakdown: ProductivityBreakdown,
  weights: ScoringWeights
): number {
  const totalWeight = weights.tasks + weights.coding + weights.focus + weights.goals;
  if (totalWeight <= 0) return 0;

  const raw =
    breakdown.tasksScore * weights.tasks +
    breakdown.codingScore * weights.coding +
    breakdown.focusScore * weights.focus +
    breakdown.goalsScore * weights.goals;

  return Math.max(0, Math.min(100, Math.round(raw / totalWeight)));
}

export function buildDailySummaryText(b: ProductivityBreakdown, scope: 'today' | 'week' = 'today'): string {
  const periodLabel = scope === 'week' ? 'this week' : 'today';
  const insights: string[] = [];
  if (b.tasksCompleted > 0 || b.tasksTotal > 0) {
    insights.push(`You completed ${b.tasksCompleted} of ${b.tasksTotal} tasks ${periodLabel}.`);
  }
  if (b.tasksOverdue > 0) {
    insights.push(
      `You have ${b.tasksOverdue} overdue task${b.tasksOverdue === 1 ? '' : 's'}.`
    );
  }
  if (b.focusMinutes > 0) {
    insights.push(`Focus ${periodLabel}: ${b.focusMinutes}m completed.`);
  }
  if (b.problemsSolved > 0 || b.codingMinutes > 0) {
    insights.push(
      `Coding ${periodLabel}: ${b.problemsSolved} problem${b.problemsSolved === 1 ? '' : 's'} solved and ${b.codingMinutes}m coded.`
    );
  }
  if (insights.length === 0) {
    return scope === 'week'
      ? 'Fresh week started at 0 — complete tasks, code, or run a Focus session to build this week.'
      : 'No tracked tasks, coding, or focus activity logged yet today.';
  }
  return insights.slice(0, 3).join(' ');
}

export class ProductivityService {
  constructor(
    private readonly productivityRepo: ProductivityRepository,
    private readonly taskRepo: TaskRepository,
    private readonly codingRepo: CodingRepository,
    private readonly timerRepo: TimerRepository,
    private readonly settingsRepo: SettingsRepository
  ) {}

  recalculateToday(dateKey = toLocalDateKey()): ProductivityDaily {
    const settings = this.settingsRepo.get();
    const dayDate = parseLocalDateKey(dateKey);
    const dayStart = startOfDayEpoch(dayDate);
    const dayEnd = endOfDayEpoch(dayDate);
    const now = Date.now();

    const tasks = this.taskRepo.list();
    const completedToday = tasks.filter(
      (t) => t.status === 'done' && t.completedAt !== null && t.completedAt >= dayStart && t.completedAt <= dayEnd
    );
    const dueOrActiveToday = tasks.filter(
      (t) =>
        (t.status === 'todo' && (t.dueAt === null || t.dueAt <= dayEnd)) ||
        (t.status === 'done' && t.completedAt !== null && t.completedAt >= dayStart && t.completedAt <= dayEnd)
    );
    const overdue = tasks.filter((t) => t.status === 'todo' && t.dueAt !== null && t.dueAt < now);

    const priorityWeight = { low: 1, medium: 1.5, high: 2.2, urgent: 3 } as const;
    const completedWeight = completedToday.reduce((s, t) => s + priorityWeight[t.priority], 0);
    const totalWeight = dueOrActiveToday.reduce((s, t) => s + priorityWeight[t.priority], 0);
    const baseTaskRatio = totalWeight > 0 ? completedWeight / totalWeight : 0;
    const overduePenalty = Math.min(25, overdue.length * 5);
    const tasksScore =
      completedToday.length === 0
        ? 0
        : Math.max(0, Math.min(100, Math.round(baseTaskRatio * 100 - overduePenalty)));

    const codingLogs = this.codingRepo.listLogs(dateKey).filter((l) => l.dateKey === dateKey);
    const codingMinutes = codingLogs.reduce((s, l) => s + l.codingMinutes, 0);
    const problemsSolved = codingLogs.reduce((s, l) => s + l.problemsSolved, 0);
    const commits = codingLogs.reduce((s, l) => s + l.commits, 0);
    const codingProgress = Math.max(
      problemsSolved / Math.max(1, settings.dailyGoalProblems),
      codingMinutes / 60,
      commits / 3
    );
    const codingScore = Math.min(100, Math.round(codingProgress * 100));

    const pomodoroSec = this.timerRepo.getFocusSecondsBetween(dayStart, dayEnd);
    const pomodoroMinutes = Math.round(pomodoroSec / 60);
    const focusMinutes = pomodoroMinutes;
    const focusScore = Math.min(
      100,
      Math.round((focusMinutes / Math.max(15, settings.dailyGoalFocusMinutes)) * 100)
    );

    const goalTasksRatio = Math.min(1, completedToday.length / Math.max(1, settings.dailyGoalTasks));
    const goalFocusRatio = Math.min(1, focusMinutes / Math.max(15, settings.dailyGoalFocusMinutes));
    const goalCodeRatio = Math.min(1, problemsSolved / Math.max(1, settings.dailyGoalProblems));
    const goalsScore = Math.round(((goalTasksRatio + goalFocusRatio + goalCodeRatio) / 3) * 100);

    const breakdown: ProductivityBreakdown = {
      tasksScore,
      codingScore,
      focusScore,
      habitsScore: 0,
      goalsScore,
      tasksCompleted: completedToday.length,
      tasksTotal: dueOrActiveToday.length,
      tasksOverdue: overdue.length,
      codingMinutes,
      problemsSolved,
      focusMinutes,
      pomodoroMinutes,
      screenFocusMinutes: 0,
      distractionMinutes: 0,
      focusRatioPercent: 0,
      habitsCompleted: 0,
      habitsTotal: 0,
    };

    const score = computeWeightedScore(breakdown, settings.scoringWeights);
    const summaryText = buildDailySummaryText(breakdown, 'today');

    const daily: ProductivityDaily = {
      dateKey,
      score,
      breakdown,
      summaryText,
      updatedAt: now,
    };

    this.productivityRepo.saveDaily(daily);
    return daily;
  }

  recalculateWeek(todayKey = toLocalDateKey()): {
    today: ProductivityDaily;
    currentWeek: ProductivityWeekly;
    weeklyGraph: WeeklyGraphPoint[];
  } {
    const settings = this.settingsRepo.get();
    const weekStart = getWeekStartDateKey(todayKey);
    const weekEnd = addDaysDateKey(weekStart, 6);
    const weekStartMs = startOfDayEpoch(parseLocalDateKey(weekStart));
    const weekEndMs = endOfDayEpoch(parseLocalDateKey(weekEnd));
    const now = Date.now();

    let todayDaily: ProductivityDaily | null = null;
    const weeklyGraph: WeeklyGraphPoint[] = getWeekDays(weekStart).map(({ dateKey, dayLabel }) => {
      if (dateKey <= todayKey) {
        const d = this.recalculateToday(dateKey);
        if (dateKey === todayKey) todayDaily = d;
        return { dateKey, dayLabel, score: d.score };
      }
      return { dateKey, dayLabel, score: 0 };
    });

    const today = todayDaily ?? this.recalculateToday(todayKey);

    const tasks = this.taskRepo.list();
    const completedThisWeek = tasks.filter(
      (t) => t.status === 'done' && t.completedAt !== null && t.completedAt >= weekStartMs && t.completedAt <= weekEndMs
    );
    const dueOrActiveThisWeek = tasks.filter(
      (t) =>
        (t.status === 'todo' && (t.dueAt === null || t.dueAt <= weekEndMs)) ||
        (t.status === 'done' && t.completedAt !== null && t.completedAt >= weekStartMs && t.completedAt <= weekEndMs)
    );
    const overdue = tasks.filter((t) => t.status === 'todo' && t.dueAt !== null && t.dueAt < now);

    const priorityWeight = { low: 1, medium: 1.5, high: 2.2, urgent: 3 } as const;
    const completedWeight = completedThisWeek.reduce((s, t) => s + priorityWeight[t.priority], 0);
    const totalWeight = dueOrActiveThisWeek.reduce((s, t) => s + priorityWeight[t.priority], 0);
    const baseTaskRatio = totalWeight > 0 ? completedWeight / totalWeight : 0;
    const overduePenalty = Math.min(25, overdue.length * 5);
    const tasksScore =
      completedThisWeek.length === 0
        ? 0
        : Math.max(0, Math.min(100, Math.round(baseTaskRatio * 100 - overduePenalty)));

    const codingLogs = this.codingRepo
      .listLogs(weekStart)
      .filter((l) => l.dateKey >= weekStart && l.dateKey <= weekEnd);
    const codingMinutes = codingLogs.reduce((s, l) => s + l.codingMinutes, 0);
    const problemsSolved = codingLogs.reduce((s, l) => s + l.problemsSolved, 0);
    const commits = codingLogs.reduce((s, l) => s + l.commits, 0);
    const codingProgress = Math.max(
      problemsSolved / Math.max(1, settings.dailyGoalProblems * 5),
      codingMinutes / 300,
      commits / 15
    );
    const codingScore = Math.min(100, Math.round(codingProgress * 100));

    const pomodoroSec = this.timerRepo.getFocusSecondsBetween(weekStartMs, weekEndMs);
    const pomodoroMinutes = Math.round(pomodoroSec / 60);
    const focusMinutes = pomodoroMinutes;
    const focusScore = Math.min(
      100,
      Math.round((focusMinutes / Math.max(15, settings.dailyGoalFocusMinutes * 5)) * 100)
    );

    const goalTasksRatio = Math.min(1, completedThisWeek.length / Math.max(1, settings.dailyGoalTasks * 5));
    const goalFocusRatio = Math.min(1, focusMinutes / Math.max(15, settings.dailyGoalFocusMinutes * 5));
    const goalCodeRatio = Math.min(1, problemsSolved / Math.max(1, settings.dailyGoalProblems * 5));
    const goalsScore = Math.round(((goalTasksRatio + goalFocusRatio + goalCodeRatio) / 3) * 100);

    const breakdown: ProductivityBreakdown = {
      tasksScore,
      codingScore,
      focusScore,
      habitsScore: 0,
      goalsScore,
      tasksCompleted: completedThisWeek.length,
      tasksTotal: dueOrActiveThisWeek.length,
      tasksOverdue: overdue.length,
      codingMinutes,
      problemsSolved,
      focusMinutes,
      pomodoroMinutes,
      screenFocusMinutes: 0,
      distractionMinutes: 0,
      focusRatioPercent: 0,
      habitsCompleted: 0,
      habitsTotal: 0,
    };

    const score = computeWeightedScore(breakdown, settings.scoringWeights);
    const summaryText = buildDailySummaryText(breakdown, 'week');

    const currentWeek: ProductivityWeekly = {
      weekStart,
      weekEnd,
      score,
      dailyScores: weeklyGraph,
      breakdown,
      summaryText,
      updatedAt: now,
    };

    this.productivityRepo.saveWeekly(currentWeek);
    return { today, currentWeek, weeklyGraph };
  }

  getOverview(todayKey = toLocalDateKey()): ProductivityOverview {
    const { today, currentWeek, weeklyGraph } = this.recalculateWeek(todayKey);
    const yesterdayKey = addDaysDateKey(todayKey, -1);
    const yesterday = this.productivityRepo.getDaily(yesterdayKey);

    const lastWeekKey = addDaysDateKey(currentWeek.weekStart, -7);
    const lastWeek = this.productivityRepo.getWeekly(lastWeekKey);
    const allStoredWeeks = this.productivityRepo.listWeekly(52);
    const weeklyHistory: ProductivityWeekly[] = [
      currentWeek,
      ...allStoredWeeks.filter((w) => w.weekStart !== currentWeek.weekStart),
    ];

    const scoredWeeks = weeklyHistory.filter((w) => w.score > 0 || w.weekStart === currentWeek.weekStart);
    const weeklyAverage =
      scoredWeeks.length > 0
        ? Math.round(scoredWeeks.reduce((s, w) => s + w.score, 0) / scoredWeeks.length)
        : 0;

    const monthSince = addDaysDateKey(todayKey, -29);
    const monthRows = this.productivityRepo.listSince(monthSince);
    const rowMap = new Map(monthRows.map((r) => [r.dateKey, r.score]));

    const monthlyTrend: { dateKey: string; score: number }[] = [];
    for (let i = -29; i <= 0; i++) {
      const dk = addDaysDateKey(todayKey, i);
      monthlyTrend.push({ dateKey: dk, score: rowMap.get(dk) ?? 0 });
    }

    let streak = 0;
    let cursor = today.score > 0 ? todayKey : yesterdayKey;
    while ((rowMap.get(cursor) ?? 0) >= 40) {
      streak++;
      cursor = addDaysDateKey(cursor, -1);
    }

    const bestDay =
      monthRows.length > 0
        ? monthRows.reduce((best, cur) => (cur.score > best.score ? cur : best), monthRows[0])
        : null;

    return {
      today,
      yesterday,
      currentWeek,
      lastWeek,
      weeklyGraph,
      weeklyHistory,
      weeklyAverage,
      monthlyTrend,
      streak,
      bestDay: bestDay ? { dateKey: bestDay.dateKey, score: bestDay.score } : null,
    };
  }
}
