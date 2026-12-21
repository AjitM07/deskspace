import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppCategoryRule,
  AppSettings,
  BackupMetadata,
  CalendarEvent,
  CodingLog,
  CodingStatsSummary,
  CountdownItem,
  FocusSession,
  HabitItem,
  HabitLog,
  LayoutProfile,
  NoteItem,
  ProductivityOverview,
  QuickLinkItem,
  ScreenTimeSummary,
  SystemStats,
  TaskItem,
  TimerPreset,
  TimerStateSnapshot,
  WeatherData,
  WidgetInstance,
  WidgetSizePreset,
  WidgetTheme,
  WidgetType,
} from '@shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, data: T) => cb(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api = {
  app: {
    openControlCentre: (tab?: string): Promise<boolean> =>
      ipcRenderer.invoke('app:open-control-centre', tab),
    controlCentreAction: (action: 'minimize' | 'maximize' | 'close'): Promise<boolean> =>
      ipcRenderer.invoke('app:control-centre-action', action),
    info: (): Promise<{ version: string; isPackaged: boolean; dataDir: string; platform: string }> =>
      ipcRenderer.invoke('app:info'),
    onNavTab: (cb: (tab: string) => void) => subscribe<string>('nav:tab', cb),
    onShortcutAction: (cb: (action: string) => void) => subscribe<string>('shortcut:action', cb),
  },
  settings: {
    get: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
    update: (partial: Partial<AppSettings>): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:update', partial),
    preview: (partial: Partial<AppSettings> | null): Promise<AppSettings> =>
      ipcRenderer.invoke('settings:preview', partial),
    onChange: (cb: (s: AppSettings) => void) => subscribe<AppSettings>('settings:changed', cb),
    onPreview: (cb: (s: AppSettings) => void) => subscribe<AppSettings>('settings:preview', cb),
  },
  profiles: {
    list: (): Promise<LayoutProfile[]> => ipcRenderer.invoke('profiles:list'),
    activate: (id: string): Promise<LayoutProfile[]> => ipcRenderer.invoke('profiles:activate', id),
    create: (input: { name: string; description?: string; cloneFromProfileId?: string }): Promise<LayoutProfile> =>
      ipcRenderer.invoke('profiles:create', input),
    delete: (id: string): Promise<LayoutProfile[]> => ipcRenderer.invoke('profiles:delete', id),
    onChange: (cb: (profiles: LayoutProfile[]) => void) => subscribe<LayoutProfile[]>('profiles:changed', cb),
  },
  widgets: {
    list: (profileId?: string): Promise<WidgetInstance[]> => ipcRenderer.invoke('widgets:list', profileId),
    get: (id: string): Promise<WidgetInstance | null> => ipcRenderer.invoke('widgets:get', id),
    create: (input: {
      widgetType: WidgetType;
      profileId?: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
      sizePreset?: WidgetSizePreset;
    }): Promise<WidgetInstance> => ipcRenderer.invoke('widgets:create', input),
    duplicate: (id: string): Promise<WidgetInstance | null> => ipcRenderer.invoke('widgets:duplicate', id),
    update: (input: { id: string } & Partial<WidgetInstance>): Promise<WidgetInstance | null> =>
      ipcRenderer.invoke('widgets:update', input),
    setSize: (id: string, size: WidgetSizePreset): Promise<WidgetInstance | null> =>
      ipcRenderer.invoke('widgets:set-size', id, size),
    reset: (id: string): Promise<WidgetInstance | null> => ipcRenderer.invoke('widgets:reset', id),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('widgets:delete', id),
    moveResize: (
      input: { id: string; x: number; y: number; width?: number; height?: number },
      commit = false
    ): Promise<WidgetInstance | null> => ipcRenderer.invoke('widgets:move-resize', input, commit),
    beginDrag: (id: string): Promise<boolean> => ipcRenderer.invoke('widgets:begin-drag', id),
    beginResize: (
      id: string,
      dir: 'e' | 's' | 'w' | 'n' | 'se' | 'sw' | 'ne' | 'nw'
    ): Promise<boolean> => ipcRenderer.invoke('widgets:begin-resize', id, dir),
    setFocus: (widgetId: string, focused: boolean): Promise<boolean> =>
      ipcRenderer.invoke('widgets:set-focus', widgetId, focused),
    peek: (): Promise<boolean> => ipcRenderer.invoke('widgets:peek'),
    autoArrange: (includeLocked = false): Promise<WidgetInstance[]> =>
      ipcRenderer.invoke('widgets:auto-arrange', includeLocked),
    applyThemeAll: (theme: WidgetTheme): Promise<AppSettings> =>
      ipcRenderer.invoke('widgets:apply-theme-all', theme),
    onChange: (cb: (widgets: WidgetInstance[]) => void) => subscribe<WidgetInstance[]>('widgets:changed', cb),
  },
  tasks: {
    list: (): Promise<TaskItem[]> => ipcRenderer.invoke('tasks:list'),
    upsert: (input: Record<string, unknown>): Promise<TaskItem> => ipcRenderer.invoke('tasks:upsert', input),
    toggle: (id: string): Promise<{ updated: TaskItem; nextRecurring?: TaskItem } | null> =>
      ipcRenderer.invoke('tasks:toggle', id),
    toggleSubtask: (subtaskId: string): Promise<TaskItem | null> =>
      ipcRenderer.invoke('tasks:toggle-subtask', subtaskId),
    reorder: (orderedIds: string[]): Promise<boolean> => ipcRenderer.invoke('tasks:reorder', orderedIds),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('tasks:delete', id),
    onChange: (cb: (tasks: TaskItem[]) => void) => subscribe<TaskItem[]>('tasks:changed', cb),
  },
  notes: {
    list: (query?: string): Promise<NoteItem[]> => ipcRenderer.invoke('notes:list', query),
    upsert: (input: Record<string, unknown>): Promise<NoteItem> => ipcRenderer.invoke('notes:upsert', input),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('notes:delete', id),
    attachFile: (noteId: string): Promise<NoteItem | null> => ipcRenderer.invoke('notes:attach-file', noteId),
    removeAttachment: (noteId: string, attachmentId: string): Promise<NoteItem | null> =>
      ipcRenderer.invoke('notes:remove-attachment', noteId, attachmentId),
    onChange: (cb: (notes: NoteItem[]) => void) => subscribe<NoteItem[]>('notes:changed', cb),
  },
  calendar: {
    listEvents: (): Promise<CalendarEvent[]> => ipcRenderer.invoke('calendar:list-events'),
    upsertEvent: (input: Record<string, unknown>): Promise<CalendarEvent> =>
      ipcRenderer.invoke('calendar:upsert-event', input),
    deleteEvent: (id: string): Promise<boolean> => ipcRenderer.invoke('calendar:delete-event', id),
    onChange: (cb: (events: CalendarEvent[]) => void) => subscribe<CalendarEvent[]>('calendar:changed', cb),
  },
  countdowns: {
    list: (): Promise<CountdownItem[]> => ipcRenderer.invoke('countdowns:list'),
    upsert: (input: Record<string, unknown>): Promise<CountdownItem> =>
      ipcRenderer.invoke('countdowns:upsert', input),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('countdowns:delete', id),
    onChange: (cb: (items: CountdownItem[]) => void) => subscribe<CountdownItem[]>('countdowns:changed', cb),
  },
  habits: {
    list: (): Promise<{ habits: HabitItem[]; logs: HabitLog[]; streaks: Record<string, number> }> =>
      ipcRenderer.invoke('habits:list'),
    upsert: (input: Record<string, unknown>): Promise<HabitItem> => ipcRenderer.invoke('habits:upsert', input),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('habits:delete', id),
    toggleLog: (habitId: string, dateKey: string): Promise<boolean> =>
      ipcRenderer.invoke('habits:toggle-log', habitId, dateKey),
    onChange: (cb: () => void) => subscribe<boolean>('habits:changed', cb),
  },
  timer: {
    snapshot: (): Promise<TimerStateSnapshot> => ipcRenderer.invoke('timer:snapshot'),
    presets: (): Promise<TimerPreset[]> => ipcRenderer.invoke('timer:presets'),
    sessions: (limit?: number): Promise<FocusSession[]> => ipcRenderer.invoke('timer:sessions', limit),
    action: (action: string, payload?: Record<string, unknown>): Promise<TimerStateSnapshot> =>
      ipcRenderer.invoke('timer:action', action, payload),
    onSnapshot: (cb: (snap: TimerStateSnapshot) => void) =>
      subscribe<TimerStateSnapshot>('timer:snapshot', cb),
  },
  coding: {
    summary: (): Promise<CodingStatsSummary> => ipcRenderer.invoke('coding:summary'),
    log: (input: Record<string, unknown>): Promise<CodingLog> => ipcRenderer.invoke('coding:log', input),
    syncGitHub: (): Promise<{ syncedDays: number; message: string }> => ipcRenderer.invoke('coding:sync-github'),
    syncLeetCode: (): Promise<{ syncedDays: number; username: string; message: string }> =>
      ipcRenderer.invoke('coding:sync-leetcode'),
    openLeetCodeVerify: (): Promise<boolean> => ipcRenderer.invoke('coding:open-leetcode-verify'),
    onChange: (cb: (summary: CodingStatsSummary) => void) =>
      subscribe<CodingStatsSummary>('coding:changed', cb),
  },
  screenTime: {
    summary: (dateKey?: string): Promise<ScreenTimeSummary> =>
      ipcRenderer.invoke('screentime:summary', dateKey),
    rules: (): Promise<AppCategoryRule[]> => ipcRenderer.invoke('screentime:rules'),
    upsertRule: (rule: AppCategoryRule): Promise<AppCategoryRule> =>
      ipcRenderer.invoke('screentime:upsert-rule', rule),
    clear: (): Promise<boolean> => ipcRenderer.invoke('screentime:clear'),
    onChange: (cb: (summary: ScreenTimeSummary) => void) =>
      subscribe<ScreenTimeSummary>('screentime:changed', cb),
  },
  productivity: {
    overview: (): Promise<ProductivityOverview> => ipcRenderer.invoke('productivity:overview'),
    onChange: (cb: (overview: ProductivityOverview) => void) =>
      subscribe<ProductivityOverview>('productivity:changed', cb),
  },
  system: {
    stats: (): Promise<SystemStats> => ipcRenderer.invoke('system:stats'),
    onStats: (cb: (stats: SystemStats) => void) => subscribe<SystemStats>('system:stats', cb),
  },
  weather: {
    get: (force = false): Promise<WeatherData | null> => ipcRenderer.invoke('weather:get', force),
    searchCity: (q: string): Promise<Array<{ name: string; country: string; lat: number; lon: number }>> =>
      ipcRenderer.invoke('weather:search-city', q),
  },
  links: {
    list: (groupName?: 'general' | 'developer'): Promise<QuickLinkItem[]> =>
      ipcRenderer.invoke('links:list', groupName),
    upsert: (input: Record<string, unknown>): Promise<QuickLinkItem> =>
      ipcRenderer.invoke('links:upsert', input),
    reorder: (orderedIds: string[]): Promise<boolean> => ipcRenderer.invoke('links:reorder', orderedIds),
    delete: (id: string): Promise<boolean> => ipcRenderer.invoke('links:delete', id),
    open: (kind: QuickLinkItem['kind'], target: string): Promise<boolean> =>
      ipcRenderer.invoke('links:open', { kind, target }),
    onChange: (cb: (links: QuickLinkItem[]) => void) => subscribe<QuickLinkItem[]>('links:changed', cb),
  },
  backup: {
    list: (): Promise<BackupMetadata[]> => ipcRenderer.invoke('backup:list'),
    create: (): Promise<BackupMetadata> => ipcRenderer.invoke('backup:create'),
    exportJson: (): Promise<string | null> => ipcRenderer.invoke('backup:export-json'),
    exportTasksCsv: (): Promise<string | null> => ipcRenderer.invoke('backup:export-tasks-csv'),
    restoreFile: (existingPath?: string): Promise<boolean> =>
      ipcRenderer.invoke('backup:restore-file', existingPath),
  },
};

contextBridge.exposeInMainWorld('deskspace', api);

export type DeskspaceApi = typeof api;
