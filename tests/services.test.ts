import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runMigrations } from '../src/main/db/migrations';
import { TimerRepository } from '../src/main/db/repositories/timerRepo';
import { openDatabase } from '../src/main/db/sqlite';
import { extractLeetCodeUsername } from '../src/main/services/integrationsService';
import { classifyApplication } from '../src/main/services/screenTimeService';
import { TimerEngine } from '../src/main/services/timerEngine';
import { extractHarmonicAccentFromBgra } from '../src/main/services/wallpaperAccentService';
import {
  clampResizeBoundsWithGap,
  rectsOverlapWithGap,
  resolveNonOverlappingPosition,
} from '../src/main/windows/layoutGeometry';
import {
  TaskInputSchema,
  UpdateWidgetSchema,
  WidgetThemeSchema,
} from '../src/shared/schemas';

const tempDirs: string[] = [];

afterEach(() => {
  vi.useRealTimers();
  while (tempDirs.length > 0) {
    const d = tempDirs.pop()!;
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
});

describe('TimerEngine, Classifier & Validation', () => {
  it('tracks stopwatch and countdown using wall-clock epochs even across sleep/jumps', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-19T10:00:00.000Z'));

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deskspace-timer-'));
    tempDirs.push(dir);
    const db = openDatabase(path.join(dir, 'timer.db'));
    runMigrations(db);

    const notifyMock = vi.fn();
    const repo = new TimerRepository(db);
    const engine = new TimerEngine(repo, () => {}, notifyMock, () => {});

    engine.startStopwatch();
    vi.setSystemTime(new Date('2026-12-19T10:01:15.000Z'));
    engine.lapStopwatch();
    const snap1 = engine.getSnapshot();
    expect(snap1.stopwatch.elapsedMs).toBe(75_000);
    expect(snap1.stopwatch.laps).toHaveLength(1);

    // Add 5-minute countdown and simulate system sleep beyond 5 minutes
    const cdSnap = engine.addCountdown('DSA Sprint', 300);
    const added = cdSnap.countdowns.find((c) => c.name === 'DSA Sprint')!;
    engine.startCountdown(added.id);

    vi.setSystemTime(new Date('2026-12-19T10:06:20.000Z'));
    engine.recomputeClockValues(true);
    const snap2 = engine.getSnapshot();
    const done = snap2.countdowns.find((c) => c.id === added.id)!;
    expect(done.status).toBe('completed');
    expect(done.remainingSec).toBe(0);
    expect(notifyMock).toHaveBeenCalledWith('Timer Complete', 'DSA Sprint finished.');
    expect(repo.listSessions()).toHaveLength(1);

    // Custom H:M:S focus timer logs elapsed time continuously & on reset/pause without needing 0:00 or double-counting
    engine.configurePomodoro({ workSec: 310 });
    engine.startPomodoro();
    expect(engine.getSnapshot().pomodoro.status).toBe('running');

    // After 75s elapsed while still running, recompute commits progress immediately
    vi.setSystemTime(new Date('2026-12-19T10:07:35.000Z'));
    engine.recomputeClockValues(true);
    let sessions = repo.listSessions();
    expect(sessions).toHaveLength(2);
    expect(sessions[0].durationSec).toBe(75);

    // Pausing at 120s updates that SAME session row in place (no duplicate row)
    vi.setSystemTime(new Date('2026-12-19T10:08:20.000Z'));
    engine.pausePomodoro();
    sessions = repo.listSessions();
    expect(sessions).toHaveLength(2);
    expect(sessions[0].durationSec).toBe(120);

    // Resuming and resetting early preserves 150s of elapsed focus time
    engine.startPomodoro();
    vi.setSystemTime(new Date('2026-12-19T10:08:50.000Z'));
    engine.resetPomodoro();
    sessions = repo.listSessions();
    expect(sessions).toHaveLength(2);
    expect(sessions[0].durationSec).toBe(150);

    // Starting a new session and running to 0:00 logs the full 310s cleanly
    engine.startPomodoro();
    vi.setSystemTime(new Date('2026-12-19T10:14:10.000Z'));
    engine.recomputeClockValues(true);
    const pomoDone = engine.getSnapshot().pomodoro;
    expect(pomoDone.status).toBe('idle');
    expect(pomoDone.remainingSec).toBe(310);
    sessions = repo.listSessions();
    expect(sessions).toHaveLength(3);
    expect(sessions[0].durationSec).toBe(310);

    engine.dispose();
    db.close();
  });

  it('classifies Windows apps and browser titles accurately', () => {
    expect(classifyApplication('Code.exe', 'index.ts - DESKSPACE')).toBe('Development');
    expect(classifyApplication('Antigravity IDE.exe', 'DESKSPACE')).toBe('Development');
    expect(classifyApplication('WindowsTerminal.exe', 'PowerShell')).toBe('Development');
    expect(classifyApplication('chrome.exe', 'Two Sum - LeetCode')).toBe('Learning');
    expect(classifyApplication('chrome.exe', 'YouTube - Music')).toBe('Entertainment');
    expect(classifyApplication('Spotify.exe', 'Lo-Fi Beats')).toBe('Entertainment');
  });

  it('extracts LeetCode usernames from full profile URLs or raw handles', () => {
    expect(extractLeetCodeUsername('https://leetcode.com/u/ajit_dev/')).toBe('ajit_dev');
    expect(extractLeetCodeUsername('https://leetcode.com/ajit_dev?tab=submissions')).toBe('ajit_dev');
    expect(extractLeetCodeUsername('@ajit_dev')).toBe('ajit_dev');
  });

  it('validates IPC schemas strictly', () => {
    expect(() => TaskInputSchema.parse({ title: '   ' })).toThrow();
    expect(() => UpdateWidgetSchema.parse({ id: 'w1', width: 20 })).toThrow();
    expect(() => WidgetThemeSchema.parse('invalid-theme')).toThrow();
    expect(WidgetThemeSchema.parse('crystal-glass')).toBe('crystal-glass');
    const valid = TaskInputSchema.parse({ title: 'Build installer', category: 'Development' });
    expect(valid.priority).toBe('medium');
  });

  it('prevents overlapping widgets and maintains a 20px gap during drag and resize', () => {
    const workArea = { x: 0, y: 0, width: 1920, height: 1040 };
    const neighbor = { x: 384, y: 64, width: 340, height: 280 };

    // Dragging directly into neighbor pushes cleanly to maintain >= 20px gap
    const moved = resolveNonOverlappingPosition(120, 80, 340, 280, [neighbor], workArea, {
      gap: 20,
      outerPad: 24,
      gridSize: 20,
    });
    expect(rectsOverlapWithGap({ ...moved, width: 340, height: 280 }, neighbor, 20)).toBe(false);
    expect(moved.x + 340 + 20).toBeLessThanOrEqual(neighbor.x);

    // Resizing east stops cleanly 20px before neighbor
    const orig = { x: 24, y: 64, width: 300, height: 280 };
    const resized = clampResizeBoundsWithGap(
      { x: 24, y: 64, width: 420, height: 280 },
      orig,
      'e',
      220,
      160,
      [neighbor],
      20
    );
    expect(resized.x + resized.width + 20).toBeLessThanOrEqual(neighbor.x);
    expect(resized.width).toBe(340);
  });

  it('extracts harmonious wallpaper accents and falls back to neutral for grayscale wallpapers', () => {
    // 4 grayscale BGRA pixels -> crisp silver neutral fallback
    const gray = Buffer.from([
      40, 40, 40, 255,
      80, 80, 80, 255,
      120, 120, 120, 255,
      160, 160, 160, 255,
    ]);
    expect(extractHarmonicAccentFromBgra(gray, 4)).toBe('#E4E4E7');

    // Warm golden-amber wallpaper (BGRA: B=40, G=160, R=230) -> muted luminous gold (R > G > B)
    const warm = Buffer.alloc(16);
    for (let i = 0; i < 4; i++) {
      warm[i * 4] = 40;
      warm[i * 4 + 1] = 160;
      warm[i * 4 + 2] = 230;
      warm[i * 4 + 3] = 255;
    }
    const warmHex = extractHarmonicAccentFromBgra(warm, 4);
    expect(warmHex).toMatch(/^#[0-9A-F]{6}$/);
    const wr = parseInt(warmHex.slice(1, 3), 16);
    const wg = parseInt(warmHex.slice(3, 5), 16);
    const wb = parseInt(warmHex.slice(5, 7), 16);
    expect(wr).toBeGreaterThan(wg);
    expect(wg).toBeGreaterThan(wb);
  });
});
