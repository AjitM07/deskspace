import { powerMonitor } from 'electron';
import { CalendarRepository } from '../db/repositories/calendarRepo';
import { HabitRepository } from '../db/repositories/habitRepo';
import { TaskRepository } from '../db/repositories/taskRepo';
import { toLocalDateKey } from '../utils/dateKey';

export class ReminderService {
  private timer: NodeJS.Timeout | null = null;
  private isPaused = false;
  private notifiedHabitToday = new Set<string>();
  private lastHabitDayKey = toLocalDateKey();

  constructor(
    private readonly taskRepo: TaskRepository,
    private readonly calendarRepo: CalendarRepository,
    private readonly habitRepo: HabitRepository,
    private readonly onNotify: (title: string, body: string) => void
  ) {}

  private getPollIntervalMs(): number {
    try {
      return powerMonitor.isOnBatteryPower() ? 60_000 : 30_000;
    } catch {
      return 30_000;
    }
  }

  start(): void {
    if (this.timer || this.isPaused) return;
    this.check();
    this.timer = setInterval(() => this.check(), this.getPollIntervalMs());
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.stop();
    } else {
      this.start();
    }
  }

  refreshPowerPolicy(): void {
    if (this.isPaused || !this.timer) return;
    this.stop();
    this.timer = setInterval(() => this.check(), this.getPollIntervalMs());
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private check(): void {
    const now = Date.now();
    const dueTasks = this.taskRepo.findDueReminders(now);
    for (const t of dueTasks) {
      this.onNotify('Task Reminder', `${t.title} (${t.category})`);
      this.taskRepo.markReminded(t.id);
    }

    const dueEvents = this.calendarRepo.findDueReminders(now);
    for (const e of dueEvents) {
      this.onNotify('Upcoming Event', e.title);
      this.calendarRepo.markReminded(e.id, now);
    }
  }
}
