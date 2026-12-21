const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export function toLocalDateKey(date: Date | number = new Date()): string {
  const d = typeof date === 'number' ? new Date(date) : date;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + deltaDays);
  return toLocalDateKey(dt);
}

/**
 * Returns the local Monday YYYY-MM-DD key for the week containing `dateKey`.
 */
export function getWeekStartDateKey(dateKey = toLocalDateKey()): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const offsetFromMonday = (dt.getDay() + 6) % 7;
  dt.setDate(dt.getDate() - offsetFromMonday);
  return toLocalDateKey(dt);
}

export function getWeekDays(weekStartKey: string): Array<{ dateKey: string; dayLabel: string }> {
  return WEEKDAY_SHORT.map((dayLabel, idx) => ({
    dateKey: addDaysDateKey(weekStartKey, idx),
    dayLabel,
  }));
}

export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function startOfDayEpoch(date: Date | number = new Date()): number {
  const d = typeof date === 'number' ? new Date(date) : new Date(date.getTime());
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDayEpoch(date: Date | number = new Date()): number {
  const d = typeof date === 'number' ? new Date(date) : new Date(date.getTime());
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}
