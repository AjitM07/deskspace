import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/main/db/migrations';
import { CodingRepository } from '../src/main/db/repositories/codingRepo';
import { HabitRepository } from '../src/main/db/repositories/habitRepo';
import { NoteRepository } from '../src/main/db/repositories/noteRepo';
import { ProductivityRepository } from '../src/main/db/repositories/productivityRepo';
import { ScreenTimeRepository } from '../src/main/db/repositories/screenTimeRepo';
import { SettingsRepository } from '../src/main/db/repositories/settingsRepo';
import { TaskRepository } from '../src/main/db/repositories/taskRepo';
import { TimerRepository } from '../src/main/db/repositories/timerRepo';
import { WidgetRepository } from '../src/main/db/repositories/widgetRepo';
import { openDatabase } from '../src/main/db/sqlite';
import { BackupService } from '../src/main/services/backupService';
import { ProductivityService } from '../src/main/services/productivityService';
import { addDaysDateKey, toLocalDateKey } from '../src/main/utils/dateKey';

const tempDirs: string[] = [];

function createTestDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-test-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'test.db');
  const db = openDatabase(dbPath);
  runMigrations(db);
  return { db, dir, dbPath };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!;
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      // ignore locked file cleanup on Windows
    }
  }
});

describe('SQLite Persistence & Repositories', () => {
  it('runs migrations idempotently and seeds profiles and presets', () => {
    const { db } = createTestDb();
    runMigrations(db);
    const widgets = new WidgetRepository(db);
    const profiles = widgets.listProfiles();
    expect(profiles.length).toBeGreaterThanOrEqual(4);
    expect(profiles.some((p) => p.isActive && p.name === 'Developer')).toBe(true);

    const activeWidgets = widgets.listWidgets();
    expect(activeWidgets.length).toBeGreaterThan(0);
    const removedTypes = new Set(['timer', 'screen-time', 'system-monitor', 'habit-tracker']);
    expect(activeWidgets.some((w) => removedTypes.has(w.widgetType))).toBe(false);

    // Verify incremental migrations v1..v13 all ran even after an already-seeded v1 database
    const versions = db
      .prepare('SELECT version FROM schema_migrations ORDER BY version ASC')
      .all() as Array<{ version: number }>;
    expect(versions.map((v) => v.version)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    const settings = new SettingsRepository(db).get();
    expect(settings.integrations.leetcodeUsername).toBe('ajit_m07');
    expect(settings.gridSize).toBe(20);
    db.close();
  });

  it('persists tasks, subtasks, and recurring task generation', () => {
    const { db } = createTestDb();
    const repo = new TaskRepository(db);
    const created = repo.upsert({
      title: 'Solve 3 Graph DP Problems',
      category: 'DSA',
      priority: 'high',
      dueAt: Date.now() + 3600_000,
      recurrence: 'daily',
      subtasks: [{ title: 'LeetCode 329' }, { title: 'LeetCode 133' }],
    });

    expect(created.subtasks).toHaveLength(2);
    const toggled = repo.toggleComplete(created.id);
    expect(toggled?.updated.status).toBe('done');
    expect(toggled?.nextRecurring).toBeDefined();
    expect(toggled?.nextRecurring?.status).toBe('todo');

    // Optional daily 12 AM routine tasks respawn cleanly on the next day
    const routine = repo.upsert({
      title: 'Daily 12 AM DSA',
      category: 'DSA',
      isDailyRoutine: true,
      syncTarget: 'coding',
    });
    expect(routine.isDailyRoutine).toBe(true);
    expect(routine.syncTarget).toBe('coding');
    repo.toggleComplete(routine.id);
    const tomorrow = addDaysDateKey(toLocalDateKey(), 1);
    expect(repo.ensureDailyRoutineTasksForDate(tomorrow)).toBe(true);
    const tomorrowActive = repo.list().filter((x) => x.routineDateKey === tomorrow && x.status === 'todo');
    expect(tomorrowActive).toHaveLength(1);
    expect(tomorrowActive[0].title).toBe('Daily 12 AM DSA');
    // Daily tasks stay at top by default unless stayOnTop is explicitly false
    const regularFirst = repo.upsert({ title: 'Normal Earlier Task', category: 'Personal' });
    const unpinnedDaily = repo.upsert({
      title: 'Unpinned Daily',
      category: 'Personal',
      isDailyRoutine: true,
      stayOnTop: false,
    });
    const pinnedDaily = repo.upsert({
      title: 'Pinned Daily',
      category: 'Personal',
      isDailyRoutine: true,
    });
    expect(pinnedDaily.stayOnTop).toBe(true);
    expect(unpinnedDaily.stayOnTop).toBe(false);
    expect(regularFirst.stayOnTop).toBe(false);

    const activeIds = repo.list().filter((x) => x.status === 'todo').map((x) => x.title);
    expect(activeIds.indexOf('Pinned Daily')).toBeLessThan(activeIds.indexOf('Normal Earlier Task'));
    expect(activeIds.indexOf('Normal Earlier Task')).toBeLessThan(activeIds.indexOf('Unpinned Daily'));
    db.close();
  });

  it('persists notes, search, and widget geometry updates', () => {
    const { db } = createTestDb();
    const noteRepo = new NoteRepository(db);
    const note = noteRepo.upsert({
      title: 'System Design Notes',
      contentMd: '# Consistent Hashing\nRing topology',
      tags: ['architecture', 'cs'],
      isPinned: true,
    });
    expect(noteRepo.list('Consistent')).toHaveLength(1);
    expect(noteRepo.list('architecture')).toHaveLength(1);

    const widgetRepo = new WidgetRepository(db);
    const w = widgetRepo.createWidget({ widgetType: 'notes', x: 120, y: 140, width: 400, height: 350 });
    const small = widgetRepo.setWidgetSize(w.id, 'small');
    expect(small?.width).toBe(260);
    expect(small?.height).toBe(220);
    expect(small?.layoutVariant).toBe('compact');
    const medium = widgetRepo.setWidgetSize(w.id, 'medium');
    expect(medium?.width).toBe(340);
    expect(medium?.height).toBe(280);
    expect(medium?.layoutVariant).toBe('standard');
    const large = widgetRepo.setWidgetSize(w.id, 'large');
    expect(large?.width).toBe(480);
    expect(large?.height).toBe(360);
    expect(large?.layoutVariant).toBe('expanded');
    const updated = widgetRepo.updateWidget(w.id, { x: 240, isLocked: true });
    expect(updated?.x).toBe(240);
    expect(updated?.isLocked).toBe(true);
    db.close();
  });

  it('tracks screen-time rules, exclusions, and daily breakdowns', () => {
    const { db } = createTestDb();
    const repo = new ScreenTimeRepository(db);
    const dk = toLocalDateKey();

    repo.recordSample({
      dateKey: dk,
      appName: 'Code.exe',
      exePath: 'C:\\VSCode\\Code.exe',
      windowTitle: 'DESKSPACE - Visual Studio Code',
      category: 'Development',
      durationSec: 120,
      isIdle: false,
      recordedAt: Date.now(),
    });
    repo.recordSample({
      dateKey: dk,
      appName: 'Spotify.exe',
      exePath: 'C:\\Spotify\\Spotify.exe',
      windowTitle: 'Music',
      category: 'Entertainment',
      durationSec: 60,
      isIdle: false,
      recordedAt: Date.now(),
    });

    let day = repo.getDayBreakdown(dk);
    expect(day.totalActiveSec).toBe(180);
    expect(day.focusSec).toBe(120);
    expect(day.distractionSec).toBe(60);

    repo.upsertCategoryRule({ appName: 'Spotify.exe', category: 'Entertainment', isExcluded: true });
    day = repo.getDayBreakdown(dk);
    expect(day.totalActiveSec).toBe(120);
    expect(day.apps).toHaveLength(1);

    // Mixed browser tabs (Learning vs Entertainment) should stay split accurately instead of MAX(category) collapsing
    repo.recordSample({
      dateKey: dk,
      appName: 'brave.exe',
      exePath: 'C:\\Brave\\brave.exe',
      windowTitle: 'LeetCode',
      category: 'Learning',
      durationSec: 300,
      isIdle: false,
      recordedAt: Date.now(),
    });
    repo.recordSample({
      dateKey: dk,
      appName: 'brave.exe',
      exePath: 'C:\\Brave\\brave.exe',
      windowTitle: 'YouTube',
      category: 'Entertainment',
      durationSec: 600,
      isIdle: false,
      recordedAt: Date.now(),
    });
    const splitDay = repo.getDayBreakdown(dk);
    expect(splitDay.focusSec).toBe(420); // 120s Code.exe + 300s Brave Learning
    expect(splitDay.distractionSec).toBe(600); // 600s Brave Entertainment
    db.close();
  });

  it('computes coding streaks, productivity scores, and JSON backup/restore', () => {
    const { db, dir, dbPath } = createTestDb();
    const today = toLocalDateKey();
    const codingRepo = new CodingRepository(db);
    codingRepo.upsertLog({ dateKey: today, source: 'manual', problemsSolved: 3, codingMinutes: 90, commits: 4 });
    codingRepo.upsertLog({ dateKey: today, source: 'leetcode', problemsSolved: 2 });
    codingRepo.saveLeetCodeProfile({
      username: 'ajit_m07',
      profileUrl: 'https://leetcode.com/u/ajit_m07/',
      ranking: 456690,
      totalSolved: 333,
      easySolved: 149,
      mediumSolved: 142,
      hardSolved: 42,
      totalSubmissions: 550,
      streak: 110,
      totalActiveDays: 166,
      syncedAt: Date.now(),
    });
    const summary = codingRepo.getSummary(today);
    expect(summary.currentStreak).toBe(1);
    expect(summary.totalProblems).toBe(5);
    expect(summary.leetcodeProfile?.totalSolved).toBe(333);
    expect(summary.leetcodeProfile?.currentStreak).toBe(1);
    expect(summary.leetcodeProfile?.streak).toBe(110);

    const taskRepo = new TaskRepository(db);
    const t = taskRepo.upsert({ title: 'Finish API tests', category: 'Development', priority: 'high' });
    taskRepo.toggleComplete(t.id);

    const timerRepo = new TimerRepository(db);
    const nowMs = Date.now();
    timerRepo.recordSession({
      mode: 'pomodoro',
      label: 'Deep Work',
      startedAt: nowMs - 1800_000,
      endedAt: nowMs,
      durationSec: 1800,
      completed: true,
    });

    const prodRepo = new ProductivityRepository(db);
    const prodService = new ProductivityService(
      prodRepo,
      taskRepo,
      codingRepo,
      timerRepo,
      new SettingsRepository(db)
    );
    const overview = prodService.getOverview(today);
    expect(overview.today.score).toBeGreaterThan(50);
    expect(overview.today.breakdown.focusMinutes).toBe(30);
    expect(overview.today.breakdown.habitsScore).toBe(0);
    expect(overview.today.breakdown.codingMinutes).toBe(0);
    expect(overview.today.breakdown.problemsSolved).toBe(2);
    expect(overview.today.summaryText).toContain('completed 1 of 1 tasks');
    expect(overview.today.summaryText).toContain('Problems Solved today : 2');
    expect(overview.today.summaryText).not.toContain('m coded');
    expect(overview.today.summaryText.split('\n').length).toBeGreaterThanOrEqual(2);
    expect(overview.weeklyGraph).toHaveLength(7);
    expect(overview.weeklyGraph.map((d) => d.dayLabel)).toEqual([
      'Mon',
      'Tue',
      'Wed',
      'Thu',
      'Fri',
      'Sat',
      'Sun',
    ]);
    expect(overview.currentWeek.score).toBeGreaterThan(0);

    // Advancing to next Monday resets the active weekly score to 0 while storing prior weeks in DB
    const nextMonday = addDaysDateKey(overview.currentWeek.weekStart, 7);
    const backupService = new BackupService(db, dbPath, path.join(dir, 'backups'));
    const exportPath = path.join(dir, 'export.json');
    backupService.exportFullJson(exportPath);

    taskRepo.delete(t.id);
    expect(taskRepo.list()).toHaveLength(0);

    const nextWeekOverview = prodService.getOverview(nextMonday);
    expect(nextWeekOverview.currentWeek.weekStart).toBe(nextMonday);
    expect(nextWeekOverview.currentWeek.score).toBe(0);
    expect(nextWeekOverview.currentWeek.breakdown.tasksScore).toBe(0);
    expect(nextWeekOverview.currentWeek.breakdown.codingScore).toBe(0);
    expect(nextWeekOverview.currentWeek.breakdown.focusScore).toBe(0);
    expect(nextWeekOverview.currentWeek.breakdown.habitsScore).toBe(0);
    expect(prodRepo.listWeekly(10).length).toBeGreaterThanOrEqual(2);

    backupService.restoreFromBackupFile(exportPath);
    expect(taskRepo.list()).toHaveLength(1);
    expect(prodRepo.listWeekly(10).length).toBeGreaterThanOrEqual(1);
    db.close();
  });

  it('persists global widget theme and per-widget theme overrides', () => {
    const { db } = createTestDb();
    const settingsRepo = new SettingsRepository(db);
    const widgetRepo = new WidgetRepository(db);

    expect(settingsRepo.get().widgetTheme).toBe('dark-glassmorphism');
    const updatedSettings = settingsRepo.update({ widgetTheme: 'liquid-glass' });
    expect(updatedSettings.widgetTheme).toBe('liquid-glass');

    const widgets = widgetRepo.listWidgets();
    const target = widgets[0];
    const overridden = widgetRepo.updateWidget(target.id, {
      config: { ...target.config, theme: 'neumorphism' },
    });
    expect(overridden?.config.theme).toBe('neumorphism');

    const cleared = widgetRepo.clearThemeOverrides();
    expect(cleared.find((w) => w.id === target.id)?.config.theme).toBeUndefined();
    db.close();
  });
});
