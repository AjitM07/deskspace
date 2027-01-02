import { z } from 'zod';

export const WidgetTypeSchema = z.enum([
  'clock',
  'calendar',
  'todo',
  'notes',
  'coding-heatmap',
  'productivity-score',
  'pomodoro',
  'dev-quick-access',
  'weather',
  'quick-links',
  'countdown',
]);

export const LayoutVariantSchema = z.enum(['compact', 'standard', 'expanded']);
export const WidgetSizePresetSchema = z.enum(['small', 'medium', 'large']);
export const WidgetThemeSchema = z.enum([
  'frosted-glass',
  'monochrome-minimal',
  'dark-glassmorphism',
  'liquid-glass',
  'neumorphism',
  'crystal-glass',
  'dark-glass',
]);

export const UpdateSettingsSchema = z
  .object({
    themeMode: z.enum(['dark', 'light', 'transparent']).optional(),
    widgetTheme: WidgetThemeSchema.optional(),
    accentColor: z.string().max(32).optional(),
    glassOpacity: z.number().min(0.02).max(1).optional(),
    glassBlur: z.number().min(0).max(40).optional(),
    cornerRadius: z.enum(['sharp', 'rounded', 'pill']).optional(),
    fontPreset: z.enum(['google-sans', 'inter', 'geist', 'jetbrains', 'system']).optional(),
    wallpaperTint: z.string().max(32).optional(),
    layeringMode: z.enum(['desktop', 'pinned', 'floating']).optional(),
    snapToGrid: z.boolean().optional(),
    gridSize: z.number().int().min(1).max(100).optional(),
    launchAtStartup: z.boolean().optional(),
    widgetsVisible: z.boolean().optional(),
    systemMonitorIntervalMs: z.number().int().min(500).max(60000).optional(),
    screenTimePaused: z.boolean().optional(),
    idleThresholdSec: z.number().int().min(10).max(3600).optional(),
    dailyGoalFocusMinutes: z.number().int().min(1).max(1440).optional(),
    weeklyGoalFocusMinutes: z.number().int().min(15).max(10080).optional(),
    dailyGoalProblems: z.number().int().min(1).max(200).optional(),
    dailyGoalTasks: z.number().int().min(1).max(200).optional(),
  })
  .passthrough();

export const CreateWidgetSchema = z.object({
  widgetType: WidgetTypeSchema,
  profileId: z.string().min(1).optional(),
  x: z.number().int().optional(),
  y: z.number().int().optional(),
  width: z.number().int().min(160).max(2400).optional(),
  height: z.number().int().min(100).max(1800).optional(),
  layoutVariant: LayoutVariantSchema.optional(),
  sizePreset: WidgetSizePresetSchema.optional(),
  config: z.record(z.unknown()).optional(),
});

export const UpdateWidgetSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(80).optional(),
  x: z.number().int().optional(),
  y: z.number().int().optional(),
  width: z.number().int().min(160).max(2400).optional(),
  height: z.number().int().min(100).max(1800).optional(),
  layoutVariant: LayoutVariantSchema.optional(),
  isVisible: z.boolean().optional(),
  isLocked: z.boolean().optional(),
  opacity: z.number().min(0.02).max(1).nullable().optional(),
  accentOverride: z.string().max(32).nullable().optional(),
  config: z.record(z.unknown()).optional(),
});

export const MoveResizeDeltaSchema = z.object({
  id: z.string().min(1),
  x: z.number().int(),
  y: z.number().int(),
  width: z.number().int().min(160).max(2400).optional(),
  height: z.number().int().min(100).max(1800).optional(),
  snap: z.boolean().optional(),
});

export const TaskSyncTargetSchema = z.enum(['none', 'habit', 'coding', 'focus', 'all']);

export const TaskInputSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(5000).default(''),
  category: z.string().trim().min(1).max(60).default('Personal'),
  project: z.string().max(80).default(''),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  status: z.enum(['todo', 'done']).default('todo'),
  dueAt: z.number().int().nullable().default(null),
  reminderAt: z.number().int().nullable().default(null),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']).default('none'),
  isDailyRoutine: z.boolean().optional().default(false),
  stayOnTop: z.boolean().optional(),
  syncTarget: TaskSyncTargetSchema.optional().default('none'),
  subtasks: z
    .array(
      z.object({
        id: z.string().optional(),
        title: z.string().trim().min(1).max(240),
        isDone: z.boolean().default(false),
      })
    )
    .optional(),
});

export const NoteInputSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().max(200).default('Untitled Note'),
  contentMd: z.string().max(200000).default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  isPinned: z.boolean().default(false),
});

export const CalendarEventInputSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).default(''),
  startAt: z.number().int(),
  endAt: z.number().int().nullable().default(null),
  allDay: z.boolean().default(false),
  color: z.string().max(32).default('#8B5CF6'),
  category: z.string().max(60).default('General'),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly', 'yearly']).default('none'),
  reminderMinutes: z.number().int().min(0).max(10080).nullable().default(15),
});

export const CountdownInputSchema = z.object({
  id: z.string().min(1).optional(),
  title: z.string().trim().min(1).max(160),
  category: z.string().max(60).default('Milestone'),
  targetAt: z.number().int(),
  color: z.string().max(32).default('#8B5CF6'),
  notes: z.string().max(500).default(''),
});

export const HabitInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().max(500).default(''),
  color: z.string().max(32).default('#10B981'),
  icon: z.string().max(40).default('flame'),
  targetPerWeek: z.number().int().min(1).max(7).default(7),
  reminderTime: z.string().max(10).nullable().default(null),
});

export const CodingLogInputSchema = z.object({
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source: z.enum(['manual', 'github', 'leetcode']).default('manual'),
  problemsSolved: z.number().int().min(0).max(500).default(0),
  codingMinutes: z.number().int().min(0).max(1440).default(0),
  dsaSessions: z.number().int().min(0).max(100).default(0),
  commits: z.number().int().min(0).max(1000).default(0),
  notes: z.string().max(1000).default(''),
});

export const QuickLinkInputSchema = z.object({
  id: z.string().min(1).optional(),
  groupName: z.enum(['general', 'developer']).default('general'),
  label: z.string().trim().min(1).max(80),
  kind: z.enum(['url', 'app', 'folder', 'file', 'command']),
  target: z.string().trim().min(1).max(500),
  icon: z.string().max(40).default('link'),
});

export const AppCategoryRuleInputSchema = z.object({
  appName: z.string().trim().min(1).max(160),
  category: z.enum([
    'Development',
    'Learning',
    'Productivity',
    'Communication',
    'Browser',
    'Entertainment',
    'Other',
  ]),
  isExcluded: z.boolean(),
});

export const OpenTargetSchema = z.object({
  kind: z.enum(['url', 'app', 'folder', 'file', 'command']),
  target: z.string().trim().min(1).max(500),
});
