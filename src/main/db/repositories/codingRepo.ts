import crypto from 'node:crypto';
import { CodingLog, CodingStatsSummary, LeetCodeProfileStats } from '@shared/types';
import { addDaysDateKey, toLocalDateKey } from '../../utils/dateKey';
import { DatabaseLike } from '../sqlite';

const LEETCODE_PROFILE_KEY = 'leetcode_profile_stats';

export class CodingRepository {
  constructor(private readonly db: DatabaseLike) {}

  saveLeetCodeProfile(
    profile: Omit<
      LeetCodeProfileStats,
      'currentStreak' | 'activeDaysThisMonth' | 'submissionsThisMonth'
    >
  ): void {
    const now = Date.now();
    this.db
      .prepare(
        'INSERT INTO app_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
      )
      .run(LEETCODE_PROFILE_KEY, JSON.stringify(profile), now);
  }

  private readStoredLeetCodeProfile(): Omit<
    LeetCodeProfileStats,
    'currentStreak' | 'activeDaysThisMonth' | 'submissionsThisMonth'
  > | null {
    const row = this.db
      .prepare('SELECT value_json FROM app_settings WHERE key = ?')
      .get(LEETCODE_PROFILE_KEY) as { value_json: string } | undefined;
    if (!row) return null;
    try {
      return JSON.parse(row.value_json) as Omit<
        LeetCodeProfileStats,
        'currentStreak' | 'activeDaysThisMonth' | 'submissionsThisMonth'
      >;
    } catch {
      return null;
    }
  }

  upsertLog(input: {
    dateKey: string;
    source: 'manual' | 'github' | 'leetcode';
    problemsSolved?: number;
    codingMinutes?: number;
    dsaSessions?: number;
    commits?: number;
    notes?: string;
    accumulate?: boolean;
  }): CodingLog {
    const existing = this.db
      .prepare('SELECT * FROM coding_logs WHERE date_key = ? AND source = ?')
      .get(input.dateKey, input.source) as
      | {
          id: string;
          date_key: string;
          source: 'manual' | 'github' | 'leetcode';
          problems_solved: number;
          coding_minutes: number;
          dsa_sessions: number;
          commits: number;
          notes: string;
        }
      | undefined;

    const id = existing?.id ?? crypto.randomUUID();
    const acc = input.accumulate && existing;

    const problemsSolved = acc
      ? existing.problems_solved + (input.problemsSolved ?? 0)
      : input.problemsSolved ?? existing?.problems_solved ?? 0;
    const codingMinutes = acc
      ? existing.coding_minutes + (input.codingMinutes ?? 0)
      : input.codingMinutes ?? existing?.coding_minutes ?? 0;
    const dsaSessions = acc
      ? existing.dsa_sessions + (input.dsaSessions ?? 0)
      : input.dsaSessions ?? existing?.dsa_sessions ?? 0;
    const commits = acc
      ? existing.commits + (input.commits ?? 0)
      : input.commits ?? existing?.commits ?? 0;
    const notes = input.notes !== undefined ? input.notes : existing?.notes ?? '';

    this.db
      .prepare(`
        INSERT INTO coding_logs (id, date_key, source, problems_solved, coding_minutes, dsa_sessions, commits, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(date_key, source) DO UPDATE SET
          problems_solved = excluded.problems_solved,
          coding_minutes = excluded.coding_minutes,
          dsa_sessions = excluded.dsa_sessions,
          commits = excluded.commits,
          notes = excluded.notes
      `)
      .run(id, input.dateKey, input.source, problemsSolved, codingMinutes, dsaSessions, commits, notes);

    return {
      id,
      dateKey: input.dateKey,
      source: input.source,
      problemsSolved,
      codingMinutes,
      dsaSessions,
      commits,
      notes,
    };
  }

  listLogs(sinceDateKey?: string): CodingLog[] {
    const rows = (
      sinceDateKey
        ? this.db
            .prepare('SELECT * FROM coding_logs WHERE date_key >= ? ORDER BY date_key ASC')
            .all(sinceDateKey)
        : this.db.prepare('SELECT * FROM coding_logs ORDER BY date_key ASC').all()
    ) as Array<{
      id: string;
      date_key: string;
      source: 'manual' | 'github' | 'leetcode';
      problems_solved: number;
      coding_minutes: number;
      dsa_sessions: number;
      commits: number;
      notes: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      dateKey: r.date_key,
      source: r.source,
      problemsSolved: r.problems_solved,
      codingMinutes: r.coding_minutes,
      dsaSessions: r.dsa_sessions,
      commits: r.commits,
      notes: r.notes,
    }));
  }

  private computeStreaks(days: Set<string>, todayKey: string): { currentStreak: number; longestStreak: number } {
    let currentStreak = 0;
    let cursor = days.has(todayKey) ? todayKey : addDaysDateKey(todayKey, -1);
    while (days.has(cursor)) {
      currentStreak++;
      cursor = addDaysDateKey(cursor, -1);
    }

    const sortedDays = Array.from(days).sort();
    let longestStreak = 0;
    let run = 0;
    let prev: string | null = null;
    for (const d of sortedDays) {
      if (prev && addDaysDateKey(prev, 1) === d) {
        run++;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
      prev = d;
    }

    return { currentStreak, longestStreak };
  }

  getSummary(todayKey = toLocalDateKey()): CodingStatsSummary {
    const sinceKey = addDaysDateKey(todayKey, -365);
    const logs = this.listLogs(sinceKey);
    const allLogs = this.listLogs();

    const activeDays = new Set<string>();
    const lcActiveDays = new Set<string>();
    let totalProblems = 0;
    let totalMinutes = 0;
    let totalCommits = 0;
    let monthlyProblems = 0;
    let monthlyMinutes = 0;
    let lcActiveDaysThisMonth = 0;
    let lcSubmissionsThisMonth = 0;
    const monthPrefix = todayKey.slice(0, 7);

    for (const log of allLogs) {
      const hasActivity =
        log.problemsSolved > 0 || log.codingMinutes > 0 || log.dsaSessions > 0 || log.commits > 0;
      if (hasActivity) activeDays.add(log.dateKey);
      if (log.source === 'leetcode' && log.problemsSolved > 0) {
        lcActiveDays.add(log.dateKey);
        if (log.dateKey.startsWith(monthPrefix)) {
          lcActiveDaysThisMonth++;
          lcSubmissionsThisMonth += log.problemsSolved;
        }
      }
      totalProblems += log.problemsSolved;
      totalMinutes += log.codingMinutes;
      totalCommits += log.commits;
      if (log.dateKey.startsWith(monthPrefix)) {
        monthlyProblems += log.problemsSolved;
        monthlyMinutes += log.codingMinutes;
      }
    }

    const { currentStreak, longestStreak } = this.computeStreaks(activeDays, todayKey);
    const storedProfile = this.readStoredLeetCodeProfile();
    const lcStreaks = this.computeStreaks(lcActiveDays, todayKey);

    const leetcodeProfile: LeetCodeProfileStats | null = storedProfile
      ? {
          ...storedProfile,
          currentStreak: lcStreaks.currentStreak,
          streak: Math.max(storedProfile.streak, lcStreaks.longestStreak),
          activeDaysThisMonth: lcActiveDaysThisMonth,
          submissionsThisMonth: lcSubmissionsThisMonth,
        }
      : lcActiveDays.size > 0
        ? {
            username: 'ajit_m07',
            profileUrl: 'https://leetcode.com/u/ajit_m07/',
            ranking: null,
            totalSolved: 0,
            easySolved: 0,
            mediumSolved: 0,
            hardSolved: 0,
            totalSubmissions: 0,
            streak: lcStreaks.longestStreak,
            currentStreak: lcStreaks.currentStreak,
            totalActiveDays: lcActiveDays.size,
            activeDaysThisMonth: lcActiveDaysThisMonth,
            submissionsThisMonth: lcSubmissionsThisMonth,
            syncedAt: 0,
          }
        : null;

    return {
      logs,
      currentStreak,
      longestStreak,
      totalProblems,
      totalMinutes,
      totalCommits,
      monthlyProblems,
      monthlyMinutes,
      leetcodeProfile,
    };
  }
}
