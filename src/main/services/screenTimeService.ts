import { AppCategoryName, ScreenTimeSummary } from '@shared/types';
import { ScreenTimeRepository } from '../db/repositories/screenTimeRepo';
import { SettingsRepository } from '../db/repositories/settingsRepo';
import { toLocalDateKey } from '../utils/dateKey';
import { win32Bridge } from '../win32/win32Bridge';

const DEFAULT_BROWSER_PRODUCTIVE_HINTS = [
  'github',
  'stackoverflow',
  'stack overflow',
  'leetcode',
  'codeforces',
  'hackerrank',
  'mdn',
  'docs',
  'localhost',
  'documentation',
  'arxiv',
  'coursera',
  'udemy',
  'kaggle',
];

const DEFAULT_BROWSER_DISTRACTION_HINTS = [
  'youtube',
  'netflix',
  'twitch',
  'reddit',
  'instagram',
  'twitter',
  'x.com',
  'prime video',
  'hotstar',
];

const IGNORED_SYSTEM_APPS = new Set([
  'deskspace.exe',
  'lockapp.exe',
  'shellexperiencehost.exe',
  'searchhost.exe',
  'startmenuexperiencehost.exe',
]);

export function classifyApplication(appName: string, windowTitle: string): AppCategoryName {
  const lowerApp = appName.toLowerCase();
  const lowerTitle = windowTitle.toLowerCase();

  if (
    lowerApp.includes('code') ||
    lowerApp.includes('antigravity') ||
    lowerApp.includes('cursor') ||
    lowerApp.includes('windsurf') ||
    lowerApp.includes('zed') ||
    lowerApp.includes('terminal') ||
    lowerApp.includes('wezterm') ||
    lowerApp.includes('alacritty') ||
    lowerApp.includes('pwsh') ||
    lowerApp.includes('powershell') ||
    lowerApp.includes('cmd') ||
    lowerApp.includes('git') ||
    lowerApp.includes('idea') ||
    lowerApp.includes('pycharm') ||
    lowerApp.includes('devenv') ||
    lowerApp.includes('sublime')
  ) {
    return 'Development';
  }

  if (
    lowerApp.includes('chrome') ||
    lowerApp.includes('msedge') ||
    lowerApp.includes('firefox') ||
    lowerApp.includes('brave') ||
    lowerApp.includes('opera')
  ) {
    if (DEFAULT_BROWSER_PRODUCTIVE_HINTS.some((h) => lowerTitle.includes(h))) {
      return 'Learning';
    }
    if (DEFAULT_BROWSER_DISTRACTION_HINTS.some((h) => lowerTitle.includes(h))) {
      return 'Entertainment';
    }
    return 'Browser';
  }

  if (lowerApp.includes('spotify') || lowerApp.includes('vlc') || lowerApp.includes('steam')) {
    return 'Entertainment';
  }
  if (lowerApp.includes('discord') || lowerApp.includes('slack') || lowerApp.includes('teams')) {
    return 'Communication';
  }
  if (lowerApp.includes('notion') || lowerApp.includes('excel') || lowerApp.includes('winword')) {
    return 'Productivity';
  }
  if (lowerApp.includes('obsidian') || lowerApp.includes('anki')) {
    return 'Learning';
  }
  return 'Other';
}

interface BufferedSession {
  dateKey: string;
  appName: string;
  exePath: string;
  windowTitle: string;
  category: AppCategoryName;
  durationSec: number;
  isIdle: boolean;
  recordedAt: number;
}

/**
 * Battery-friendly Digital Wellbeing-style tracker:
 * - Polls foreground app & idle at 15s (30s while idle) instead of every 2s.
 * - Buffers contiguous usage in RAM and writes coalesced buckets to SQLite only on
 *   app/category switch, idle transition, 5-minute checkpoint, sleep/lock, or query.
 * - Avoids live-streaming IPC broadcasts on every tick.
 */
export class ScreenTimeService {
  private timer: NodeJS.Timeout | null = null;
  private isSuspendedOrLocked = false;
  private lastSampleAt = 0;
  private lastNotifyAt = 0;
  private currentApp: string | null = null;
  private buffered: BufferedSession | null = null;
  private isCurrentlyIdle = false;

  private readonly activePollMs = 15_000;
  private readonly idlePollMs = 30_000;
  private readonly maxElapsedGuardSec = 60;
  private readonly checkpointSec = 300;
  private readonly minNotifyIntervalMs = 60_000;

  constructor(
    private readonly repo: ScreenTimeRepository,
    private readonly settingsRepo: SettingsRepository,
    private readonly onSummaryUpdated: (summary: ScreenTimeSummary) => void
  ) {}

  start(): void {
    if (this.timer) return;
    this.lastSampleAt = Date.now();
    this.scheduleNextTick(this.activePollMs);
  }

  stop(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.flushBuffer();
  }

  private scheduleNextTick(delayMs: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.sampleTick();
      const nextDelay = this.isCurrentlyIdle ? this.idlePollMs : this.activePollMs;
      if (this.timer !== null) {
        this.scheduleNextTick(nextDelay);
      }
    }, delayMs);
  }

  setSystemSuspendedOrLocked(paused: boolean): void {
    this.isSuspendedOrLocked = paused;
    if (paused) {
      this.flushBuffer();
    } else {
      this.lastSampleAt = Date.now();
      this.isCurrentlyIdle = false;
    }
  }

  private flushBuffer(): void {
    if (!this.buffered || this.buffered.durationSec <= 0) {
      this.buffered = null;
      return;
    }
    const b = this.buffered;
    this.buffered = null;
    this.repo.recordSample({
      dateKey: b.dateKey,
      appName: b.appName,
      exePath: b.exePath,
      windowTitle: b.windowTitle,
      category: b.category,
      durationSec: b.durationSec,
      isIdle: b.isIdle,
      recordedAt: b.recordedAt,
    });
  }

  private sampleTick(): void {
    const now = Date.now();
    const elapsedSec = Math.round((now - this.lastSampleAt) / 1000);
    this.lastSampleAt = now;

    if (this.isSuspendedOrLocked) return;

    const settings = this.settingsRepo.get();
    if (settings.screenTimePaused) {
      this.flushBuffer();
      return;
    }

    // Guard against sleep jumps where powerMonitor didn't fire yet
    if (elapsedSec <= 0 || elapsedSec > this.maxElapsedGuardSec) {
      this.flushBuffer();
      return;
    }

    const fg = win32Bridge.getForegroundApp();
    if (!fg) return;

    const lowerName = fg.appName.toLowerCase();
    if (IGNORED_SYSTEM_APPS.has(lowerName)) {
      return;
    }

    const rule = this.repo.getRuleForApp(fg.appName);
    if (rule?.isExcluded) return;

    this.currentApp = fg.appName;
    const idleSec = win32Bridge.getIdleSeconds();
    const isIdle = idleSec >= settings.idleThresholdSec;
    this.isCurrentlyIdle = isIdle;

    const category =
      rule && rule.category !== 'Browser'
        ? rule.category
        : classifyApplication(fg.appName, fg.windowTitle);
    const dateKey = toLocalDateKey(now);

    const sameBucket =
      this.buffered !== null &&
      this.buffered.dateKey === dateKey &&
      this.buffered.appName.toLowerCase() === lowerName &&
      this.buffered.category === category &&
      this.buffered.isIdle === isIdle;

    if (sameBucket && this.buffered) {
      this.buffered.durationSec += elapsedSec;
      this.buffered.windowTitle = fg.windowTitle;
      this.buffered.recordedAt = now;

      if (this.buffered.durationSec >= this.checkpointSec) {
        this.flushBuffer();
        if (now - this.lastNotifyAt >= this.minNotifyIntervalMs) {
          this.lastNotifyAt = now;
          this.onSummaryUpdated(this.getSummary(dateKey));
        }
      }
      return;
    }

    // App, category, day, or idle state changed: commit previous session cleanly to SQLite
    this.flushBuffer();
    this.buffered = {
      dateKey,
      appName: fg.appName,
      exePath: fg.exePath,
      windowTitle: fg.windowTitle,
      category,
      durationSec: elapsedSec,
      isIdle,
      recordedAt: now,
    };
  }

  getSummary(dateKey = toLocalDateKey()): ScreenTimeSummary {
    this.flushBuffer();
    const settings = this.settingsRepo.get();
    const day = this.repo.getDayBreakdown(dateKey);
    const weeklyTotals = this.repo.getWeeklyTotals(dateKey);
    return {
      dateKey,
      totalActiveSec: day.totalActiveSec,
      totalIdleSec: day.totalIdleSec,
      focusSec: day.focusSec,
      distractionSec: day.distractionSec,
      apps: day.apps,
      weeklyTotals,
      isPaused: settings.screenTimePaused,
      currentApp: this.currentApp,
    };
  }
}
