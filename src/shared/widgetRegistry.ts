import { LayoutVariant, WidgetMetadata, WidgetSizePreset, WidgetType } from './types';

export const UNIFORM_WIDGET_SIZES: Record<WidgetSizePreset, { width: number; height: number }> = {
  small: { width: 260, height: 220 },
  medium: { width: 340, height: 280 },
  large: { width: 480, height: 360 },
};

export function sizePresetToVariant(size: WidgetSizePreset): LayoutVariant {
  if (size === 'small') return 'compact';
  if (size === 'large') return 'expanded';
  return 'standard';
}

export function variantToSizePreset(variant: LayoutVariant): WidgetSizePreset {
  if (variant === 'compact') return 'small';
  if (variant === 'expanded') return 'large';
  return 'medium';
}

export const WIDGET_CATALOG: Record<WidgetType, WidgetMetadata> = {
  clock: {
    type: 'clock',
    name: 'Clock & World Time',
    description: 'Digital & analogue clock with timezones, sunrise/sunset, and ambient typography.',
    category: 'Utilities',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 220,
    minHeight: 160,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {
      mode: 'digital',
      format24h: true,
      showSeconds: false,
      showAnalogue: false,
      primaryTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      worldTimezones: ['UTC', 'America/New_York', 'Europe/London'],
      ambientPulse: true,
    },
  },
  calendar: {
    type: 'calendar',
    name: 'Calendar & Agenda',
    description: 'Monthly/weekly views, daily agenda, recurring events, and reminders.',
    category: 'Productivity',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 240,
    minHeight: 200,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {
      viewMode: 'month',
    },
  },
  todo: {
    type: 'todo',
    name: "To-Do's",
    description: 'Tasks with subtasks, categories, due dates, recurrence, and drag order.',
    category: 'Productivity',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 240,
    minHeight: 200,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {
      filterCategory: 'All',
      showCompleted: false,
    },
  },
  notes: {
    type: 'notes',
    name: 'Markdown Notes',
    description: 'Autosaving notes with Markdown, checklists, syntax-highlighted code, pins, and files.',
    category: 'Productivity',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 240,
    minHeight: 200,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {
      selectedNoteId: null,
      previewMode: false,
    },
  },
  pomodoro: {
    type: 'pomodoro',
    name: 'Focus Timer',
    description: 'Custom hours, minutes, and seconds focus countdown with smooth progress ring.',
    category: 'Productivity',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 240,
    minHeight: 200,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {},
  },
  'coding-heatmap': {
    type: 'coding-heatmap',
    name: 'Code Activity',
    description: 'LeetCode submission heatmap synced automatically from your profile.',
    category: 'Developer',
    defaultWidth: 480,
    defaultHeight: UNIFORM_WIDGET_SIZES.small.height,
    minWidth: 260,
    minHeight: UNIFORM_WIDGET_SIZES.small.height,
    sizes: {
      small: { width: 260, height: UNIFORM_WIDGET_SIZES.small.height },
      medium: { width: 480, height: UNIFORM_WIDGET_SIZES.small.height },
      large: { width: 760, height: UNIFORM_WIDGET_SIZES.small.height },
    },
    defaultConfig: {},
  },
  'dev-quick-access': {
    type: 'dev-quick-access',
    name: 'Developer Launchpad',
    description: 'VS Code, Terminal, Git Bash, repos, coding profiles, and project folders.',
    category: 'Developer',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 220,
    minHeight: 180,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {},
  },
  'productivity-score': {
    type: 'productivity-score',
    name: 'Productivity Score',
    description: 'Weekly resetting score, stored history graphs, and rule-based insights.',
    category: 'Analytics',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 240,
    minHeight: 200,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {},
  },
  weather: {
    type: 'weather',
    name: 'Weather & Daylight',
    description: 'Local weather conditions, multi-day forecast, and offline caching.',
    category: 'Utilities',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 220,
    minHeight: 160,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {},
  },
  'quick-links': {
    type: 'quick-links',
    name: 'Quick Links',
    description: 'Customizable launcher for websites, apps, files, and project folders.',
    category: 'Utilities',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 220,
    minHeight: 180,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {},
  },
  countdown: {
    type: 'countdown',
    name: 'Countdowns',
    description: 'Track exams, hackathons, interviews, and project deadlines.',
    category: 'Productivity',
    defaultWidth: UNIFORM_WIDGET_SIZES.medium.width,
    defaultHeight: UNIFORM_WIDGET_SIZES.medium.height,
    minWidth: 220,
    minHeight: 180,
    sizes: UNIFORM_WIDGET_SIZES,
    defaultConfig: {},
  },
};
