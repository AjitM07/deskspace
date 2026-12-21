import crypto from 'node:crypto';
import { NamedCountdown, PomodoroPhase, TimerStateSnapshot } from '@shared/types';
import { TimerRepository } from '../db/repositories/timerRepo';

export class TimerEngine {
  private tickInterval: NodeJS.Timeout | null = null;
  private snapshot: TimerStateSnapshot;

  constructor(
    private readonly timerRepo: TimerRepository,
    private readonly onUpdate: (snapshot: TimerStateSnapshot) => void,
    private readonly onNotify: (title: string, body: string) => void,
    private readonly onFocusRecorded: () => void
  ) {
    this.snapshot = {
      stopwatch: {
        status: 'idle',
        accumulatedMs: 0,
        startedAtEpochMs: null,
        elapsedMs: 0,
        laps: [],
      },
      countdowns: [
        {
          id: 'default-timer',
          name: 'Quick 10m',
          durationSec: 600,
          remainingSec: 600,
          status: 'idle',
          startedAtEpochMs: null,
          targetEndEpochMs: null,
        },
      ],
      pomodoro: {
        status: 'idle',
        phase: 'work',
        cycleIndex: 1,
        totalCycles: 4,
        workSec: 1500,
        shortBreakSec: 300,
        longBreakSec: 900,
        remainingSec: 1500,
        startedAtEpochMs: null,
        targetEndEpochMs: null,
        linkedTaskId: null,
        linkedTaskTitle: null,
        focusMode: false,
      },
    };
  }

  getSnapshot(): TimerStateSnapshot {
    this.recomputeClockValues(false);
    return structuredClone(this.snapshot);
  }

  private hasActiveRunner(): boolean {
    if (this.snapshot.stopwatch.status === 'running') return true;
    if (this.snapshot.pomodoro.status === 'running') return true;
    return this.snapshot.countdowns.some((c) => c.status === 'running');
  }

  private syncTicker(): void {
    const active = this.hasActiveRunner();
    if (active && !this.tickInterval) {
      this.tickInterval = setInterval(() => {
        this.recomputeClockValues(true);
        this.onUpdate(this.getSnapshot());
        if (!this.hasActiveRunner() && this.tickInterval) {
          clearInterval(this.tickInterval);
          this.tickInterval = null;
        }
      }, 1000);
    } else if (!active && this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  private emit(): void {
    this.syncTicker();
    this.onUpdate(this.getSnapshot());
  }

  recomputeClockValues(allowCompletions: boolean): void {
    const now = Date.now();

    // Stopwatch
    const sw = this.snapshot.stopwatch;
    if (sw.status === 'running' && sw.startedAtEpochMs !== null) {
      sw.elapsedMs = Math.max(0, sw.accumulatedMs + (now - sw.startedAtEpochMs));
    } else {
      sw.elapsedMs = sw.accumulatedMs;
    }

    // Named Countdowns
    for (const c of this.snapshot.countdowns) {
      if (c.status === 'running' && c.targetEndEpochMs !== null) {
        const remMs = c.targetEndEpochMs - now;
        if (remMs <= 0) {
          c.remainingSec = 0;
          if (allowCompletions) {
            c.status = 'completed';
            const startedAt = c.startedAtEpochMs ?? now - c.durationSec * 1000;
            c.startedAtEpochMs = null;
            c.targetEndEpochMs = null;
            this.timerRepo.recordSession({
              mode: 'countdown',
              label: c.name,
              startedAt,
              endedAt: now,
              durationSec: c.durationSec,
              completed: true,
            });
            this.onNotify('Timer Complete', `${c.name} finished.`);
            this.onFocusRecorded();
          }
        } else {
          c.remainingSec = Math.ceil(remMs / 1000);
        }
      }
    }

    // Pomodoro
    const p = this.snapshot.pomodoro;
    if (p.status === 'running' && p.targetEndEpochMs !== null) {
      const remMs = p.targetEndEpochMs - now;
      if (remMs <= 0) {
        p.remainingSec = 0;
        if (allowCompletions) {
          this.handlePomodoroPhaseComplete(now);
        }
      } else {
        p.remainingSec = Math.ceil(remMs / 1000);
      }
    }
  }

  private handlePomodoroPhaseComplete(now: number): void {
    const p = this.snapshot.pomodoro;
    const phaseDuration =
      p.phase === 'work' ? p.workSec : p.phase === 'short_break' ? p.shortBreakSec : p.longBreakSec;
    const startedAt = p.startedAtEpochMs ?? now - phaseDuration * 1000;

    if (p.phase === 'work') {
      this.timerRepo.recordSession({
        mode: 'pomodoro',
        label: p.linkedTaskTitle ? `Focus: ${p.linkedTaskTitle}` : 'Focus Session',
        taskId: p.linkedTaskId,
        startedAt,
        endedAt: now,
        durationSec: phaseDuration,
        completed: true,
      });
      this.onFocusRecorded();
      p.phase = 'work';
      p.remainingSec = p.workSec;
      this.onNotify('Focus Complete', 'Your focus timer finished.');
    } else {
      p.phase = 'work';
      p.remainingSec = p.workSec;
      this.onNotify('Timer Complete', 'Ready for your next focus session.');
    }

    p.status = 'idle';
    p.startedAtEpochMs = null;
    p.targetEndEpochMs = null;
  }

  // Stopwatch controls
  startStopwatch(): TimerStateSnapshot {
    const sw = this.snapshot.stopwatch;
    if (sw.status !== 'running') {
      sw.startedAtEpochMs = Date.now();
      sw.status = 'running';
      this.emit();
    }
    return this.getSnapshot();
  }

  pauseStopwatch(): TimerStateSnapshot {
    const sw = this.snapshot.stopwatch;
    if (sw.status === 'running' && sw.startedAtEpochMs !== null) {
      sw.accumulatedMs += Math.max(0, Date.now() - sw.startedAtEpochMs);
      sw.startedAtEpochMs = null;
      sw.status = 'paused';
      sw.elapsedMs = sw.accumulatedMs;
      this.emit();
    }
    return this.getSnapshot();
  }

  resetStopwatch(): TimerStateSnapshot {
    const sw = this.snapshot.stopwatch;
    if (sw.elapsedMs >= 5000) {
      this.timerRepo.recordSession({
        mode: 'stopwatch',
        label: 'Stopwatch Session',
        startedAt: Date.now() - sw.elapsedMs,
        endedAt: Date.now(),
        durationSec: Math.round(sw.elapsedMs / 1000),
        completed: true,
      });
    }
    this.snapshot.stopwatch = {
      status: 'idle',
      accumulatedMs: 0,
      startedAtEpochMs: null,
      elapsedMs: 0,
      laps: [],
    };
    this.emit();
    return this.getSnapshot();
  }

  lapStopwatch(): TimerStateSnapshot {
    this.recomputeClockValues(false);
    const sw = this.snapshot.stopwatch;
    const prevTotal = sw.laps.length > 0 ? sw.laps[0].totalMs : 0;
    const totalMs = sw.elapsedMs;
    sw.laps.unshift({
      lapNumber: sw.laps.length + 1,
      splitMs: Math.max(0, totalMs - prevTotal),
      totalMs,
    });
    this.emit();
    return this.getSnapshot();
  }

  // Countdown controls
  addCountdown(name: string, durationSec: number): TimerStateSnapshot {
    const cleanDuration = Math.max(5, Math.min(86400, Math.round(durationSec)));
    const item: NamedCountdown = {
      id: crypto.randomUUID(),
      name: name.trim() || 'Timer',
      durationSec: cleanDuration,
      remainingSec: cleanDuration,
      status: 'idle',
      startedAtEpochMs: null,
      targetEndEpochMs: null,
    };
    this.snapshot.countdowns.push(item);
    this.emit();
    return this.getSnapshot();
  }

  startCountdown(id: string): TimerStateSnapshot {
    const c = this.snapshot.countdowns.find((x) => x.id === id);
    if (!c) return this.getSnapshot();
    if (c.status === 'completed' || c.remainingSec <= 0) {
      c.remainingSec = c.durationSec;
    }
    const now = Date.now();
    c.startedAtEpochMs = now;
    c.targetEndEpochMs = now + c.remainingSec * 1000;
    c.status = 'running';
    this.emit();
    return this.getSnapshot();
  }

  pauseCountdown(id: string): TimerStateSnapshot {
    this.recomputeClockValues(false);
    const c = this.snapshot.countdowns.find((x) => x.id === id);
    if (c && c.status === 'running') {
      c.status = 'paused';
      c.startedAtEpochMs = null;
      c.targetEndEpochMs = null;
      this.emit();
    }
    return this.getSnapshot();
  }

  resetCountdown(id: string): TimerStateSnapshot {
    const c = this.snapshot.countdowns.find((x) => x.id === id);
    if (c) {
      c.status = 'idle';
      c.remainingSec = c.durationSec;
      c.startedAtEpochMs = null;
      c.targetEndEpochMs = null;
      this.emit();
    }
    return this.getSnapshot();
  }

  deleteCountdown(id: string): TimerStateSnapshot {
    this.snapshot.countdowns = this.snapshot.countdowns.filter((x) => x.id !== id);
    this.emit();
    return this.getSnapshot();
  }

  // Pomodoro controls
  startPomodoro(): TimerStateSnapshot {
    const p = this.snapshot.pomodoro;
    if (p.status !== 'running') {
      if (p.remainingSec <= 0) {
        p.remainingSec =
          p.phase === 'work' ? p.workSec : p.phase === 'short_break' ? p.shortBreakSec : p.longBreakSec;
      }
      const now = Date.now();
      p.startedAtEpochMs = now;
      p.targetEndEpochMs = now + p.remainingSec * 1000;
      p.status = 'running';
      this.emit();
    }
    return this.getSnapshot();
  }

  pausePomodoro(): TimerStateSnapshot {
    this.recomputeClockValues(false);
    const p = this.snapshot.pomodoro;
    if (p.status === 'running') {
      p.status = 'paused';
      p.startedAtEpochMs = null;
      p.targetEndEpochMs = null;
      this.emit();
    }
    return this.getSnapshot();
  }

  togglePomodoro(): TimerStateSnapshot {
    return this.snapshot.pomodoro.status === 'running' ? this.pausePomodoro() : this.startPomodoro();
  }

  resetPomodoro(): TimerStateSnapshot {
    const p = this.snapshot.pomodoro;
    p.status = 'idle';
    p.phase = 'work';
    p.cycleIndex = 1;
    p.remainingSec = p.workSec;
    p.startedAtEpochMs = null;
    p.targetEndEpochMs = null;
    this.emit();
    return this.getSnapshot();
  }

  skipPomodoroPhase(): TimerStateSnapshot {
    const p = this.snapshot.pomodoro;
    if (p.phase === 'work') {
      p.phase = p.cycleIndex >= p.totalCycles ? 'long_break' : 'short_break';
      p.remainingSec = p.phase === 'long_break' ? p.longBreakSec : p.shortBreakSec;
    } else {
      p.cycleIndex = p.phase === 'long_break' ? 1 : Math.min(p.totalCycles, p.cycleIndex + 1);
      p.phase = 'work';
      p.remainingSec = p.workSec;
    }
    p.status = 'idle';
    p.startedAtEpochMs = null;
    p.targetEndEpochMs = null;
    this.emit();
    return this.getSnapshot();
  }

  configurePomodoro(opts: {
    workSec?: number;
    shortBreakSec?: number;
    longBreakSec?: number;
    totalCycles?: number;
    linkedTaskId?: string | null;
    linkedTaskTitle?: string | null;
    focusMode?: boolean;
  }): TimerStateSnapshot {
    const p = this.snapshot.pomodoro;
    if (opts.workSec !== undefined) {
      p.workSec = Math.max(1, Math.min(359999, Math.round(opts.workSec)));
      p.phase = 'work';
    }
    if (opts.shortBreakSec !== undefined) p.shortBreakSec = Math.max(1, Math.min(3600, Math.round(opts.shortBreakSec)));
    if (opts.longBreakSec !== undefined) p.longBreakSec = Math.max(1, Math.min(5400, Math.round(opts.longBreakSec)));
    if (opts.totalCycles !== undefined) p.totalCycles = Math.max(1, Math.min(12, Math.round(opts.totalCycles)));
    if (opts.linkedTaskId !== undefined) p.linkedTaskId = opts.linkedTaskId;
    if (opts.linkedTaskTitle !== undefined) p.linkedTaskTitle = opts.linkedTaskTitle;
    if (opts.focusMode !== undefined) p.focusMode = opts.focusMode;

    if (p.status !== 'running') {
      p.status = 'idle';
      p.startedAtEpochMs = null;
      p.targetEndEpochMs = null;
      p.remainingSec =
        p.phase === 'work' ? p.workSec : p.phase === 'short_break' ? p.shortBreakSec : p.longBreakSec;
    }
    this.emit();
    return this.getSnapshot();
  }

  dispose(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }
}
