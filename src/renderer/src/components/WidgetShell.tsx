import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  EyeOff,
  LayoutGrid,
  Lock,
  Maximize2,
  Minimize2,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  AppSettings,
  isWidgetTheme,
  resolveWidgetTheme,
  WIDGET_THEMES,
  WidgetInstance,
  WidgetSizePreset,
  WidgetTheme,
} from '@shared/types';
import { WIDGET_CATALOG, variantToSizePreset } from '@shared/widgetRegistry';
import { applyThemeCssVars } from '../hooks/useAppSettings';

interface WidgetShellProps {
  widget: WidgetInstance;
  settings: AppSettings;
  children: React.ReactNode;
}

type ResizeDirection = 'e' | 's' | 'w' | 'n' | 'se' | 'sw' | 'ne' | 'nw';

export function dispatchWidgetAction(widgetId: string, action: string, payload?: unknown) {
  window.dispatchEvent(
    new CustomEvent('deskspace:widget-action', { detail: { widgetId, action, payload } })
  );
}

export const WidgetShell: React.FC<WidgetShellProps> = ({ widget, settings, children }) => {
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [menuView, setMenuView] = useState<'main' | 'theme'>('main');
  const [inTopDragZone, setInTopDragZone] = useState(false);

  const TOP_DRAG_ZONE_PX = 44;

  const resolvedTheme = resolveWidgetTheme(widget, settings);
  const hasThemeOverride = isWidgetTheme(widget.config?.theme);
  const resolvedThemeLabel = WIDGET_THEMES.find((t) => t.id === resolvedTheme)?.label ?? 'Dark Glassmorphism';

  useEffect(() => {
    applyThemeCssVars(settings, widget.opacity, widget.accentOverride, resolvedTheme);
  }, [settings, widget.opacity, widget.accentOverride, resolvedTheme]);

  useEffect(() => {
    if (!contextMenu) {
      setMenuView('main');
      return;
    }
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
    };
  }, [contextMenu]);

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, textarea, select, a, [data-no-drag="true"]')) return;

    if (widget.isLocked) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.clientY - rect.top > TOP_DRAG_ZONE_PX) return;

    e.preventDefault();
    void window.deskspace.widgets.beginDrag(widget.id);
  };

  const handleWidgetPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (widget.isLocked) {
      if (inTopDragZone) setInTopDragZone(false);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const target = e.target as HTMLElement;
    const interactive = Boolean(target.closest('button, input, textarea, select, a, [data-no-drag="true"]'));
    const insideTop = e.clientY - rect.top <= TOP_DRAG_ZONE_PX && !interactive;
    if (insideTop !== inTopDragZone) {
      setInTopDragZone(insideTop);
    }
  };

  const startResize = (dir: ResizeDirection) => (e: React.PointerEvent) => {
    if (e.button !== 0 || widget.isLocked) return;
    e.preventDefault();
    e.stopPropagation();
    void window.deskspace.widgets.beginResize(widget.id, dir);
  };

  const handleFocusCapture = (e: React.FocusEvent) => {
    const el = e.target as HTMLElement;
    if (el.matches('input, textarea, select, [contenteditable="true"]')) {
      void window.deskspace.widgets.setFocus(widget.id, true);
    }
  };

  const handleBlurCapture = (e: React.FocusEvent) => {
    const next = e.relatedTarget as HTMLElement | null;
    if (!next || !next.matches('input, textarea, select, [contenteditable="true"]')) {
      void window.deskspace.widgets.setFocus(widget.id, false);
    }
  };

  const activeSize = variantToSizePreset(widget.layoutVariant);
  const sizeCatalog = WIDGET_CATALOG[widget.widgetType].sizes;

  const setSize = (size: WidgetSizePreset) => {
    void window.deskspace.widgets.setSize(widget.id, size);
  };

  const setWidgetTheme = (theme: WidgetTheme | null) => {
    void window.deskspace.widgets.update({
      id: widget.id,
      config: { ...widget.config, theme },
    });
  };

  const updateConfig = (patch: Record<string, unknown>) => {
    void window.deskspace.widgets.update({
      id: widget.id,
      config: { ...widget.config, ...patch },
    });
  };

  const renderWidgetSpecificMenu = () => {
    switch (widget.widgetType) {
      case 'clock': {
        const format24h = (widget.config?.format24h as boolean | undefined) ?? true;
        const showSeconds = (widget.config?.showSeconds as boolean | undefined) ?? false;
        const showAnalogue = (widget.config?.showAnalogue as boolean | undefined) ?? false;
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Clock Options</div>
            <button
              type="button"
              onClick={() => updateConfig({ format24h: !format24h })}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>24-Hour Format</span>
              {format24h && <Check className="h-3 w-3 text-[var(--ds-accent)]" />}
            </button>
            <button
              type="button"
              onClick={() => updateConfig({ showSeconds: !showSeconds })}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Show Seconds</span>
              {showSeconds && <Check className="h-3 w-3 text-[var(--ds-accent)]" />}
            </button>
            <button
              type="button"
              onClick={() => updateConfig({ showAnalogue: !showAnalogue })}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Analogue Dial</span>
              {showAnalogue && <Check className="h-3 w-3 text-[var(--ds-accent)]" />}
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'clock:toggle-tz')}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Change Timezone</span>
            </button>
          </>
        );
      }
      case 'todo': {
        const showCompleted = Boolean(widget.config?.showCompleted ?? false);
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">To-Do&apos;s</div>
            <button
              type="button"
              onClick={() => updateConfig({ showCompleted: !showCompleted })}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Show Completed</span>
              {showCompleted && <Check className="h-3 w-3 text-[var(--ds-accent)]" />}
            </button>
          </>
        );
      }
      case 'calendar':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Calendar</div>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'calendar:toggle-add')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <Plus className="h-3 w-3" /> Add Event
            </button>
            {(['month', 'week', 'agenda'] as const).map((vm) => (
              <button
                key={vm}
                type="button"
                onClick={() => updateConfig({ viewMode: vm })}
                className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left capitalize hover:bg-white/12"
              >
                <span>{vm} View</span>
                {(widget.config?.viewMode ?? 'month') === vm && (
                  <Check className="h-3 w-3 text-[var(--ds-accent)]" />
                )}
              </button>
            ))}
          </>
        );
      case 'notes':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Notes</div>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'notes:new')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <Plus className="h-3 w-3" /> New Note
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'notes:toggle-preview')}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Toggle Markdown Preview</span>
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'notes:toggle-pin')}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Pin / Unpin Note</span>
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'notes:attach')}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Attach Local File...</span>
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'notes:toggle-search')}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <span>Search & Switch Notes</span>
            </button>
          </>
        );
      case 'pomodoro':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Focus</div>
            <button
              type="button"
              onClick={() => void window.deskspace.timer.action('pomo:reset')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <RotateCcw className="h-3 w-3" /> Reset Timer
            </button>
          </>
        );
      case 'coding-heatmap':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">LeetCode</div>
            <button
              type="button"
              onClick={() => void window.deskspace.coding.syncLeetCode()}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <RefreshCw className="h-3 w-3" /> Sync @ajit_m07 Now
            </button>
          </>
        );
      case 'productivity-score':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Productivity</div>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'productivity:sync-leetcode')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <RefreshCw className="h-3 w-3" /> Sync LeetCode (@ajit_m07)
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'productivity:prev-week')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <ArrowLeft className="h-3 w-3" /> Previous Week
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'productivity:next-week')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <ChevronRight className="h-3 w-3" /> Next Week
            </button>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'productivity:this-week')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <RotateCcw className="h-3 w-3" /> Back to This Week
            </button>
          </>
        );
      case 'weather':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Weather</div>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'weather:refresh')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <RefreshCw className="h-3 w-3" /> Refresh Forecast
            </button>
            <button
              type="button"
              onClick={() =>
                void window.deskspace.settings.update({
                  weather: {
                    ...settings.weather,
                    unit: settings.weather.unit === 'celsius' ? 'fahrenheit' : 'celsius',
                  },
                })
              }
              className="flex w-full items-center rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              Switch to {settings.weather.unit === 'celsius' ? '°F' : '°C'}
            </button>
          </>
        );
      case 'dev-quick-access':
      case 'quick-links':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Shortcuts</div>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'links:toggle-add')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <Plus className="h-3 w-3" /> Add Shortcut
            </button>
          </>
        );
      case 'countdown':
        return (
          <>
            <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Countdowns</div>
            <button
              type="button"
              onClick={() => dispatchWidgetAction(widget.id, 'countdown:toggle-add')}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12"
            >
              <Plus className="h-3 w-3" /> Add Countdown
            </button>
          </>
        );
      default:
        return null;
    }
  };

  const specificMenu = renderWidgetSpecificMenu();

  return (
    <div
      className="relative h-full w-full select-none"
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenuView('main');
        setContextMenu({
          x: Math.max(6, Math.min(e.clientX, window.innerWidth - 246)),
          y: Math.max(6, Math.min(e.clientY, window.innerHeight - 300)),
        });
      }}
    >
      {/* Pure borderless glass canvas — drag from top side only like a browser tab */}
      <div
        onPointerDown={startDrag}
        onPointerMove={handleWidgetPointerMove}
        onPointerLeave={() => setInTopDragZone(false)}
        data-widget-theme={resolvedTheme}
        data-dynamic-theme="true"
        className={`ds-glass-widget relative flex h-full w-full flex-col overflow-hidden ${
          !widget.isLocked && inTopDragZone ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        }`}
      >
        <div
          className={`ds-scroll ds-widget-content relative z-10 min-h-0 flex-1 overflow-x-hidden overflow-y-auto ${
            widget.width < 260 || widget.height < 190 ? 'p-3' : 'p-4'
          }`}
        >
          {children}
        </div>
      </div>

      {/* Resize handles when unlocked (horizontal-only for Code Activity) */}
      {!widget.isLocked && (
        <>
          <div onPointerDown={startResize('e')} className="absolute top-3 right-0 bottom-3 z-30 w-2 cursor-ew-resize" />
          <div onPointerDown={startResize('w')} className="absolute top-3 bottom-3 left-0 z-30 w-2 cursor-ew-resize" />
          {widget.widgetType !== 'coding-heatmap' && (
            <>
              <div onPointerDown={startResize('s')} className="absolute right-3 bottom-0 left-3 z-30 h-2 cursor-ns-resize" />
              <div onPointerDown={startResize('n')} className="absolute top-0 right-3 left-3 z-30 h-2 cursor-ns-resize" />
              <div onPointerDown={startResize('se')} className="absolute right-0 bottom-0 z-40 h-4 w-4 cursor-nwse-resize" />
              <div onPointerDown={startResize('sw')} className="absolute bottom-0 left-0 z-40 h-4 w-4 cursor-nesw-resize" />
              <div onPointerDown={startResize('ne')} className="absolute top-0 right-0 z-40 h-4 w-4 cursor-nesw-resize" />
              <div onPointerDown={startResize('nw')} className="absolute top-0 left-0 z-40 h-4 w-4 cursor-nwse-resize" />
            </>
          )}
        </>
      )}

      {/* Right-click context menu holding all options */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="ds-scroll fixed z-50 max-h-[92vh] w-60 overflow-y-auto rounded-2xl border border-white/20 bg-[#141925]/95 p-1.5 text-xs text-slate-100 shadow-2xl backdrop-blur-2xl"
        >
          {menuView === 'theme' ? (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuView('main');
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left font-medium text-slate-300 hover:bg-white/12"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Widget Theme
              </button>
              <div className="my-1 border-t border-white/10" />
              {WIDGET_THEMES.map((t) => {
                const isSelected = resolvedTheme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setWidgetTheme(t.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12 ${
                      isSelected ? 'text-[var(--ds-accent)]' : ''
                    }`}
                  >
                    <span className="truncate">{t.label}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ds-accent)]" />}
                  </button>
                );
              })}
              <div className="my-1 border-t border-white/10" />
              {hasThemeOverride && (
                <button
                  type="button"
                  onClick={() => setWidgetTheme(null)}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-slate-300 hover:bg-white/12"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Use Global Theme
                </button>
              )}
              <button
                type="button"
                onClick={() => void window.deskspace.widgets.applyThemeAll(resolvedTheme)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[var(--ds-accent)] hover:bg-white/12"
              >
                <Sparkles className="h-3.5 w-3.5" /> Apply to All Widgets
              </button>
            </>
          ) : (
            <>
              {specificMenu && (
                <>
                  {specificMenu}
                  <div className="my-1 border-t border-white/10" />
                </>
              )}

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuView('theme');
                }}
                className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Palette className="h-3.5 w-3.5 shrink-0 text-[var(--ds-accent)]" />
                  <span className="truncate">Theme: {resolvedThemeLabel}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </button>

              <button
                type="button"
                onClick={() => void window.deskspace.widgets.update({ id: widget.id, isLocked: !widget.isLocked })}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12"
              >
                {widget.isLocked ? <Unlock className="h-3.5 w-3.5 text-[var(--ds-accent)]" /> : <Lock className="h-3.5 w-3.5" />}
                {widget.isLocked ? 'Unlock Position' : 'Lock Position'}
              </button>

              <div className="my-1 border-t border-white/10" />
              <div className="px-2.5 py-1 text-[12px] tracking-wider text-slate-400 uppercase">Widget Size</div>
              <button
                type="button"
                onClick={() => setSize('small')}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12 ${
                  activeSize === 'small' ? 'text-[var(--ds-accent)]' : ''
                }`}
              >
                <span className="flex items-center gap-2">
                  <Minimize2 className="h-3 w-3" /> Small
                </span>
                <span className="text-[12px] opacity-55">
                  {sizeCatalog.small.width}×{sizeCatalog.small.height}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSize('medium')}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12 ${
                  activeSize === 'medium' ? 'text-[var(--ds-accent)]' : ''
                }`}
              >
                <span className="flex items-center gap-2">
                  <LayoutGrid className="h-3 w-3" /> Medium
                </span>
                <span className="text-[12px] opacity-55">
                  {sizeCatalog.medium.width}×{sizeCatalog.medium.height}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSize('large')}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1 text-left hover:bg-white/12 ${
                  activeSize === 'large' ? 'text-[var(--ds-accent)]' : ''
                }`}
              >
                <span className="flex items-center gap-2">
                  <Maximize2 className="h-3 w-3" /> Large
                </span>
                <span className="text-[12px] opacity-55">
                  {sizeCatalog.large.width}×{sizeCatalog.large.height}
                </span>
              </button>

              <div className="my-1 border-t border-white/10" />
              <button
                type="button"
                onClick={() => void window.deskspace.widgets.duplicate(widget.id)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12"
              >
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </button>
              <button
                type="button"
                onClick={() => void window.deskspace.widgets.update({ id: widget.id, isVisible: false })}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12"
              >
                <EyeOff className="h-3.5 w-3.5" /> Hide Widget
              </button>
              <button
                type="button"
                onClick={() => void window.deskspace.widgets.reset(widget.id)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset Size & Config
              </button>
              <button
                type="button"
                onClick={() => void window.deskspace.widgets.autoArrange(false)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12"
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Auto-Arrange Grid
              </button>
              <button
                type="button"
                onClick={() => void window.deskspace.app.openControlCentre('appearance')}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left hover:bg-white/12"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Open Control Centre
              </button>
              <div className="my-1 border-t border-white/10" />
              <button
                type="button"
                onClick={() => void window.deskspace.widgets.delete(widget.id)}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-slate-300 hover:bg-white/12 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove Widget
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
