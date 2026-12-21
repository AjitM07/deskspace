import { CalendarRepository } from '../db/repositories/calendarRepo';
import { HabitRepository } from '../db/repositories/habitRepo';
import { TaskRepository } from '../db/repositories/taskRepo';
import { toLocalDateKey } from '../utils/dateKey';

export class ReminderService {
  private timer: NodeJS.Timeout | null = null;
  private notifiedHabitToday = new Set<string>();
  private lastHabitDayKey = toLocalDateKey();

  constructor(
    private readonly taskRepo: TaskRepository,
    private readonly calendarRepo: CalendarRepository,
    private readonly habitRepo: HabitRepository,
    private readonly onNotify: (title: string, body: string) => void
  ) {}

  start(): void {
    if (this.timer) return;
    this.check();
    this.timer = setInterval(() => this.check(), 30_000);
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
