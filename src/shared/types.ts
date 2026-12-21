export type WidgetType =
  | 'clock'
  | 'calendar'
  | 'todo'
  | 'notes'
  | 'coding-heatmap'
  | 'productivity-score'
  | 'pomodoro'
  | 'dev-quick-access'
  | 'weather'
  | 'quick-links'
  | 'countdown';

export type LayoutVariant = 'compact' | 'standard' | 'expanded';
export type WidgetSizePreset = 'small' | 'medium' | 'large';
export type ThemeMode = 'dark' | 'light' | 'transparent';
export type WidgetTheme =
  | 'frosted-glass'
  | 'monochrome-minimal'
  | 'dark-glassmorphism'
  | 'liquid-glass'
  | 'neumorphism'
  | 'crystal-glass'
  | 'dark-glass';

export interface WidgetThemeMeta {
  id: WidgetTheme;
  label: string;
  tagline: string;
}

export const WIDGET_THEMES: readonly WidgetThemeMeta[] = [
  { id: 'frosted-glass', label: 'Frosted Glass', tagline: 'Bright icy Sonoma frost veil' },
  { id: 'monochrome-minimal', label: 'Monochrome Minimal', tagline: 'Architectural matte black & silver' },
  { id: 'dark-glassmorphism', label: 'Dark Glassmorphism', tagline: 'Deep layered violet-slate glass' },
  { id: 'liquid-glass', label: 'Liquid Glass', tagline: 'Refractive specular meniscus sheen' },
  { id: 'neumorphism', label: 'Neumorphism', tagline: 'Soft tactile extruded relief' },
  { id: 'crystal-glass', label: 'Crystal Glass', tagline: 'Crisp faceted diamond transparency' },
  { id: 'dark-glass', label: 'Dark Glass', tagline: 'Sleek smoked obsidian stealth tint' },
] as const;

export type LayeringMode = 'desktop' | 'pinned' | 'floating';
export type CornerRadiusPreset = 'sharp' | 'rounded' | 'pill';
export type FontPreset = 'google-sans' | 'inter' | 'geist' | 'jetbrains' | 'system';

export interface ScoringWeights {
  tasks: number; // default 35
  coding: number; // default 25
  focus: number; // default 20
  habits: number; // default 10
  goals: number; // default 10
}

export interface GlobalShortcutsConfig {
  toggleControlCentre: string;
  quickAddTask: string;
  quickCreateNote: string;
  togglePomodoro: string;
  toggleWidgetsVisibility: string;
  peekWidgets: string;
}

export interface WeatherConfig {
  provider: 'open-meteo' | 'openweathermap';
  city: string;
  lat: number;
  lon: number;
  unit: 'celsius' | 'fahrenheit';
  openWeatherApiKey: string;
}

export interface IntegrationsConfig {
  githubUsername: string;
  githubToken: string;
  leetcodeUsername: string;
  codeforcesHandle: string;
  hackerrankUsername: string;
}

export interface AppSettings {
  themeMode: ThemeMode;
  widgetTheme: WidgetTheme;
  accentColor: string;
  glassOpacity: number; // 0.04 - 0.9
  glassBlur: number; // 0 - 32
  cornerRadius: CornerRadiusPreset;
  fontPreset: FontPreset;
  wallpaperTint: string;
  layeringMode: LayeringMode;
  snapToGrid: boolean;
  gridSize: number;
  launchAtStartup: boolean;
  widgetsVisible: boolean;
  systemMonitorIntervalMs: number;
  screenTimePaused: boolean;
  idleThresholdSec: number;
  scoringWeights: ScoringWeights;
  shortcuts: GlobalShortcutsConfig;
  weather: WeatherConfig;
  integrations: IntegrationsConfig;
  dailyGoalFocusMinutes: number;
  dailyGoalProblems: number;
  dailyGoalTasks: number;
}

export interface LayoutProfile {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  createdAt: number;
}

export interface WidgetInstance {
  id: string;
  profileId: string;
  widgetType: WidgetType;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  layoutVariant: LayoutVariant;
  isVisible: boolean;
  isLocked: boolean;
  opacity: number | null;
  accentOverride: string | null;
  config: Record<string, unknown>;
  zOrder: number;
  createdAt: number;
  updatedAt: number;
}

const WIDGET_THEME_SET = new Set<string>(WIDGET_THEMES.map((t) => t.id));

export function isWidgetTheme(value: unknown): value is WidgetTheme {
  return typeof value === 'string' && WIDGET_THEME_SET.has(value);
}

export function resolveWidgetTheme(
  widget: Pick<WidgetInstance, 'config'>,
  settings: Pick<AppSettings, 'widgetTheme'>
): WidgetTheme {
  const custom = widget.config?.theme;
  if (isWidgetTheme(custom)) return custom;
  return isWidgetTheme(settings.widgetTheme) ? settings.widgetTheme : 'dark-glassmorphism';
}

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'done';
export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export type TaskSyncTarget = 'none' | 'habit' | 'coding' | 'focus' | 'all';

export const PREDEFINED_TASK_CATEGORIES = [
  'College',
  'Development',
  'DSA',
  'Machine Learning',
  'Projects',
  'Personal',
  'Miscellaneous',
] as const;

export interface TaskSubtask {
  id: string;
  taskId: string;
  title: string;
  isDone: boolean;
  sortOrder: number;
}

export interface TaskItem {
  id: string;
  title: string;
  description: string;
  category: string;
  project: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt: number | null;
  reminderAt: number | null;
  reminded: boolean;
  recurrence: TaskRecurrence;
  isDailyRoutine: boolean;
  routineTemplateId: string | null;
  routineDateKey: string | null;
  syncTarget: TaskSyncTarget;
  sortOrder: number;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
  subtasks: TaskSubtask[];
}

export interface NoteAttachment {
  id: string;
  name: string;
  path: string;
  size: number;
  addedAt: number;
}

export interface NoteItem {
  id: string;
  title: string;
  contentMd: string;
  tags: string[];
  isPinned: boolean;
  attachments: NoteAttachment[];
  createdAt: number;
  updatedAt: number;
}

export type EventRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  startAt: number;
  endAt: number | null;
  allDay: boolean;
  color: string;
  category: string;
  recurrence: EventRecurrence;
  reminderMinutes: number | null;
  remindedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface CountdownItem {
  id: string;
  title: string;
  category: string;
  targetAt: number;
  color: string;
  notes: string;
  createdAt: number;
}

export interface HabitItem {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  targetPerWeek: number;
  reminderTime: string | null;
  archived: boolean;
  createdAt: number;
}

export interface HabitLog {
  id: string;
  habitId: string;
  dateKey: string; // YYYY-MM-DD
  completed: boolean;
  note: string;
}

export type TimerMode = 'stopwatch' | 'countdown' | 'pomodoro';
export type PomodoroPhase = 'work' | 'short_break' | 'long_break';

export interface TimerPreset {
  id: string;
  name: string;
  mode: 'countdown' | 'pomodoro';
  workSec: number;
  breakSec: number;
  longBreakSec: number;
  cycles: number;
}

export interface NamedCountdown {
  id: string;
  name: string;
  durationSec: number;
  remainingSec: number;
  status: 'idle' | 'running' | 'paused' | 'completed';
  startedAtEpochMs: number | null;
  targetEndEpochMs: number | null;
}

export interface TimerStateSnapshot {
  stopwatch: {
    status: 'idle' | 'running' | 'paused';
    accumulatedMs: number;
    startedAtEpochMs: number | null;
    elapsedMs: number;
    laps: { lapNumber: number; splitMs: number; totalMs: number }[];
  };
  countdowns: NamedCountdown[];
  pomodoro: {
    status: 'idle' | 'running' | 'paused';
    phase: PomodoroPhase;
    cycleIndex: number;
    totalCycles: number;
    workSec: number;
    shortBreakSec: number;
    longBreakSec: number;
    remainingSec: number;
    startedAtEpochMs: number | null;
    targetEndEpochMs: number | null;
    linkedTaskId: string | null;
    linkedTaskTitle: string | null;
    focusMode: boolean;
  };
}

export interface FocusSession {
  id: string;
  mode: TimerMode;
  label: string;
  taskId: string | null;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  completed: boolean;
}

export interface CodingLog {
  id: string;
  dateKey: string;
  source: 'manual' | 'github' | 'leetcode';
  problemsSolved: number;
  codingMinutes: number;
  dsaSessions: number;
  commits: number;
  notes: string;
}

export interface LeetCodeProfileStats {
  username: string;
  profileUrl: string;
  ranking: number | null;
  totalSolved: number;
  easySolved: number;
  mediumSolved: number;
  hardSolved: number;
  totalSubmissions: number;
  streak: number;
  currentStreak: number;
  totalActiveDays: number;
  activeDaysThisMonth: number;
  submissionsThisMonth: number;
  syncedAt: number;
}

export interface CodingStatsSummary {
  logs: CodingLog[];
  currentStreak: number;
  longestStreak: number;
  totalProblems: number;
  totalMinutes: number;
  totalCommits: number;
  monthlyProblems: number;
  monthlyMinutes: number;
  leetcodeProfile?: LeetCodeProfileStats | null;
}

export type AppCategoryName =
  | 'Development'
  | 'Learning'
  | 'Productivity'
  | 'Communication'
  | 'Browser'
  | 'Entertainment'
  | 'Other';

export interface AppCategoryRule {
  appName: string;
  category: AppCategoryName;
  isExcluded: boolean;
}

export interface ScreenTimeAppRow {
  appName: string;
  category: AppCategoryName;
  activeSec: number;
  idleSec: number;
  lastTitle: string;
}

export interface ScreenTimeSummary {
  dateKey: string;
  totalActiveSec: number;
  totalIdleSec: number;
  focusSec: number;
  distractionSec: number;
  apps: ScreenTimeAppRow[];
  weeklyTotals: { dateKey: string; activeSec: number; idleSec: number; focusSec: number }[];
  isPaused: boolean;
  currentApp: string | null;
}

export interface ProductivityBreakdown {
  tasksScore: number;
  codingScore: number;
  focusScore: number;
  habitsScore: number;
  goalsScore: number;
  tasksCompleted: number;
  tasksTotal: number;
  tasksOverdue: number;
  codingMinutes: number;
  problemsSolved: number;
  focusMinutes: number;
  pomodoroMinutes: number;
  screenFocusMinutes: number;
  distractionMinutes: number;
  focusRatioPercent: number;
  habitsCompleted: number;
  habitsTotal: number;
}

export interface ProductivityDaily {
  dateKey: string;
  score: number;
  breakdown: ProductivityBreakdown;
  summaryText: string;
  updatedAt: number;
}

export interface WeeklyGraphPoint {
  dateKey: string;
  dayLabel: string;
  score: number;
}

export interface ProductivityWeekly {
  weekStart: string;
  weekEnd: string;
  score: number;
  dailyScores: WeeklyGraphPoint[];
  breakdown: ProductivityBreakdown;
  summaryText: string;
  updatedAt: number;
}

export interface ProductivityOverview {
  today: ProductivityDaily;
  yesterday: ProductivityDaily | null;
  currentWeek: ProductivityWeekly;
  lastWeek: ProductivityWeekly | null;
  weeklyGraph: WeeklyGraphPoint[];
  weeklyHistory: ProductivityWeekly[];
  weeklyAverage: number;
  monthlyTrend: { dateKey: string; score: number }[];
  streak: number;
  bestDay: { dateKey: string; score: number } | null;
}

export interface SystemStats {
  cpuUsagePercent: number;
  ramTotalBytes: number;
  ramUsedBytes: number;
  ramAvailableBytes: number;
  ramUsagePercent: number;
  disks: { drive: string; totalBytes: number; freeBytes: number; usedPercent: number }[];
  networkRxBytesPerSec: number;
  networkTxBytesPerSec: number;
  batteryPercent: number | null;
  isCharging: boolean | null;
  hasBattery: boolean;
  uptimeSec: number;
  sampledAt: number;
}

export interface WeatherForecastDay {
  dateKey: string;
  tempMax: number;
  tempMin: number;
  conditionCode: number;
  conditionLabel: string;
  precipChance: number;
}

export interface WeatherData {
  locationName: string;
  temperature: number;
  feelsLike: number;
  humidity: number;
  windSpeedKmh: number;
  conditionCode: number;
  conditionLabel: string;
  sunriseIso: string | null;
  sunsetIso: string | null;
  forecast: WeatherForecastDay[];
  fetchedAt: number;
  isCached: boolean;
  unit: 'celsius' | 'fahrenheit';
}

export interface QuickLinkItem {
  id: string;
  groupName: 'general' | 'developer';
  label: string;
  kind: 'url' | 'app' | 'folder' | 'file' | 'command';
  target: string;
  icon: string;
  sortOrder: number;
}

export interface BackupMetadata {
  filename: string;
  path: string;
  sizeBytes: number;
  createdAt: number;
}

export interface WidgetSizeDimensions {
  width: number;
  height: number;
}

export interface WidgetMetadata {
  type: WidgetType;
  name: string;
  description: string;
  category: 'Productivity' | 'Developer' | 'Analytics' | 'Utilities';
  defaultWidth: number;
  defaultHeight: number;
  minWidth: number;
  minHeight: number;
  sizes: Record<WidgetSizePreset, WidgetSizeDimensions>;
  defaultConfig: Record<string, unknown>;
}
