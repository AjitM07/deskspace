import { app, BrowserWindow, powerMonitor, screen } from 'electron';
import path from 'node:path';
import { AppSettings, resolveWidgetTheme, WidgetInstance } from '@shared/types';
import { WIDGET_CATALOG } from '@shared/widgetRegistry';
import { SettingsRepository } from '../db/repositories/settingsRepo';
import { WidgetRepository } from '../db/repositories/widgetRepo';
import { win32Bridge } from '../win32/win32Bridge';
import {
  clampRectToWorkArea,
  clampResizeBoundsWithGap,
  Rect,
  resolveNonOverlappingPosition,
} from './layoutGeometry';

export class WindowManager {
  private controlCentreWindow: BrowserWindow | null = null;
  private widgetWindows = new Map<string, BrowserWindow>();
  private zWatchdog: NodeJS.Timeout | null = null;
  private isPowerPaused = false;
  private startupStabilizeTimers: NodeJS.Timeout[] = [];
  private activeInteractionTimer: NodeJS.Timeout | null = null;
  private isPeeking = false;
  private peekTimer: NodeJS.Timeout | null = null;
  private previewAppearanceOverride: Partial<AppSettings> | null = null;

  getEffectiveSettings(): AppSettings {
    const saved = this.settingsRepo.get();
    if (!this.previewAppearanceOverride) return saved;
    return { ...saved, ...this.previewAppearanceOverride, glassBlur: 0 };
  }

  setAppearancePreview(partial: Partial<AppSettings> | null): AppSettings {
    this.previewAppearanceOverride = partial ? { ...partial, glassBlur: 0 } : null;
    const effective = this.getEffectiveSettings();
    this.reapplyLayeringAll(effective);
    this.broadcast('settings:preview', effective);
    return effective;
  }

  constructor(
    private readonly preloadPath: string,
    private readonly rendererEntry: { devUrl?: string; htmlPath: string },
    private readonly iconPath: string,
    private readonly widgetRepo: WidgetRepository,
    private readonly settingsRepo: SettingsRepository
  ) {}

  private getRendererUrl(hashRoute: string): string {
    if (this.rendererEntry.devUrl) {
      return `${this.rendererEntry.devUrl}/#${hashRoute}`;
    }
    const fileUrl = new URL(`file://${this.rendererEntry.htmlPath.replace(/\\/g, '/')}`);
    fileUrl.hash = hashRoute;
    return fileUrl.toString();
  }

  openControlCentre(initialTab?: string): BrowserWindow {
    if (this.controlCentreWindow && !this.controlCentreWindow.isDestroyed()) {
      if (this.controlCentreWindow.isMinimized()) this.controlCentreWindow.restore();
      this.controlCentreWindow.show();
      this.controlCentreWindow.focus();
      if (initialTab) {
        this.controlCentreWindow.webContents.send('nav:tab', initialTab);
      }
      return this.controlCentreWindow;
    }

    const workArea = screen.getPrimaryDisplay().workAreaSize;
    const initialWidth = Math.min(1220, Math.max(420, workArea.width - 48));
    const initialHeight = Math.min(800, Math.max(420, workArea.height - 48));

    const win = new BrowserWindow({
      width: initialWidth,
      height: initialHeight,
      minWidth: 380,
      minHeight: 420,
      title: 'DESKSPACE',
      icon: this.iconPath,
      backgroundColor: '#090B10',
      frame: false,
      titleBarStyle: 'hidden',
      show: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true,
        enableWebSQL: false,
      },
    });

    win.once('ready-to-show', () => {
      win.show();
      if (initialTab) {
        win.webContents.send('nav:tab', initialTab);
      }
    });

    win.on('closed', () => {
      this.controlCentreWindow = null;
      this.previewAppearanceOverride = null;
      const saved = this.settingsRepo.get();
      this.reapplyLayeringAll(saved);
      this.broadcast('settings:preview', saved);
    });

    void win.loadURL(this.getRendererUrl('/control-centre'));
    this.controlCentreWindow = win;
    return win;
  }

  controlCentreAction(action: 'minimize' | 'maximize' | 'close'): void {
    const win = this.controlCentreWindow;
    if (!win || win.isDestroyed()) return;
    if (action === 'minimize') win.minimize();
    else if (action === 'maximize') {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    } else if (action === 'close') {
      win.close();
    }
  }

  syncAllWidgets(): void {
    const settings = this.getEffectiveSettings();
    const activeProfile = this.widgetRepo.getActiveProfile();
    const widgets = this.widgetRepo.listWidgets(activeProfile.id);

    const desiredIds = new Set(widgets.filter((w) => w.isVisible && settings.widgetsVisible).map((w) => w.id));

    // Close widgets no longer active/visible
    for (const [id, win] of this.widgetWindows.entries()) {
      if (!desiredIds.has(id)) {
        if (!win.isDestroyed()) {
          win32Bridge.removeFramelessSubclass(win.getNativeWindowHandle());
          win.destroy();
        }
        this.widgetWindows.delete(id);
      }
    }

    // Create or update desired widgets
    for (const widget of widgets) {
      if (!desiredIds.has(widget.id)) continue;
      const existing = this.widgetWindows.get(widget.id);
      if (!existing || existing.isDestroyed()) {
        if (existing && !existing.isDestroyed()) {
          win32Bridge.removeFramelessSubclass(existing.getNativeWindowHandle());
          existing.destroy();
          this.widgetWindows.delete(widget.id);
        }
        this.createWidgetWindow(widget, settings);
      } else {
        const curBounds = existing.getBounds();
        const boundsChanged =
          Math.abs(curBounds.x - widget.x) > 1 ||
          Math.abs(curBounds.y - widget.y) > 1 ||
          Math.abs(curBounds.width - widget.width) > 1 ||
          Math.abs(curBounds.height - widget.height) > 1;
        if (boundsChanged) {
          if (process.platform === 'win32') {
            const phys = screen.dipToScreenRect(existing, {
              x: widget.x,
              y: widget.y,
              width: widget.width,
              height: widget.height,
            });
            win32Bridge.setWindowRectPhysical(
              existing.getNativeWindowHandle(),
              phys.x,
              phys.y,
              phys.width,
              phys.height
            );
          } else {
            existing.setBounds({
              x: widget.x,
              y: widget.y,
              width: widget.width,
              height: widget.height,
            });
          }
        }
        this.applyLayeringToWindow(existing, settings);
        this.applyGlassToWindow(existing, settings, widget);
      }
    }

    this.syncZWatchdog(settings);
    this.broadcast('widgets:changed', widgets);
  }

  private static readonly GRID_OUTER_PAD = 24;
  private static readonly GRID_GUTTER = 20;
  private static readonly DRAG_OUTER_PAD = 8;
  private static readonly DRAG_GAP = 10;

  private snapCoordinateToGrid(val: number, origin: number, gridSize: number): number {
    if (gridSize <= 1) return Math.round(val);
    return origin + Math.round((val - origin) / gridSize) * gridSize;
  }

  private clampBoundsToDisplays(x: number, y: number, width: number, height: number, outerPad = WindowManager.DRAG_OUTER_PAD) {
    const target = screen.getDisplayMatching({ x, y, width, height }) ?? screen.getPrimaryDisplay();
    return clampRectToWorkArea({ x, y, width, height }, target.workArea, outerPad);
  }

  private getSiblingRects(excludeId: string): Rect[] {
    const activeProfile = this.widgetRepo.getActiveProfile();
    const visible = this.widgetRepo.listWidgets(activeProfile.id).filter((w) => w.isVisible && w.id !== excludeId);
    return visible.map((w) => {
      const siblingWin = this.widgetWindows.get(w.id);
      if (siblingWin && !siblingWin.isDestroyed()) {
        const b = siblingWin.getBounds();
        return { x: b.x, y: b.y, width: b.width, height: b.height };
      }
      return { x: w.x, y: w.y, width: w.width, height: w.height };
    });
  }

  /**
   * Ensures a widget has at least GRID_GUTTER (20px) clearance from all visible siblings
   * after creation, duplication, or preset size changes.
   */
  ensureWidgetNonOverlapping(id: string): WidgetInstance | null {
    const widget = this.widgetRepo.getWidget(id);
    if (!widget || !widget.isVisible) return widget;

    const settings = this.settingsRepo.get();
    const siblings = this.getSiblingRects(id);
    const targetWa =
      screen.getDisplayMatching({ x: widget.x, y: widget.y, width: widget.width, height: widget.height })
        ?.workArea ?? screen.getPrimaryDisplay().workArea;

    const pos = resolveNonOverlappingPosition(
      widget.x,
      widget.y,
      widget.width,
      widget.height,
      siblings,
      targetWa,
      {
        gap: WindowManager.DRAG_GAP,
        outerPad: WindowManager.DRAG_OUTER_PAD,
        gridSize: settings.gridSize || 20,
      }
    );

    if (pos.x !== widget.x || pos.y !== widget.y) {
      return this.widgetRepo.updateWidget(id, { x: pos.x, y: pos.y });
    }
    return widget;
  }

  /**
   * Arranges visible widgets into an invisible, evenly-spaced desktop grid
   * respecting outer screen margins (24px), inter-widget gutters (20px), and locked positions.
   */
  autoArrangeOnGrid(includeLocked = false): WidgetInstance[] {
    const settings = this.settingsRepo.get();
    const activeProfile = this.widgetRepo.getActiveProfile();
    const allWidgets = this.widgetRepo.listWidgets(activeProfile.id);
    const visible = allWidgets.filter((w) => w.isVisible);
    if (visible.length === 0) return allWidgets;

    const wa = screen.getPrimaryDisplay().workArea;
    const pad = WindowManager.GRID_OUTER_PAD;
    const gap = WindowManager.GRID_GUTTER;
    const step = Math.max(10, settings.gridSize || 20);

    const minX = wa.x + pad;
    const minY = wa.y + pad;
    const maxRight = wa.x + wa.width - pad;
    const maxBottom = wa.y + wa.height - pad;

    const lockedRects = includeLocked
      ? []
      : visible
          .filter((w) => w.isLocked)
          .map((w) => this.clampBoundsToDisplays(w.x, w.y, w.width, w.height));

    const toPlace = (includeLocked ? visible : visible.filter((w) => !w.isLocked))
      .slice()
      .sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));

    const placed: Array<{ x: number; y: number; width: number; height: number }> = [...lockedRects];

    const collides = (cx: number, cy: number, w: number, h: number) =>
      placed.some(
        (p) =>
          cx < p.x + p.width + gap &&
          cx + w + gap > p.x &&
          cy < p.y + p.height + gap &&
          cy + h + gap > p.y
      );

    for (const widget of toPlace) {
      const w = Math.min(widget.width, Math.max(180, wa.width - pad * 2));
      const h = Math.min(widget.height, Math.max(120, wa.height - pad * 2));
      let chosen: { x: number; y: number } | null = null;

      // Column-major scan snaps cleanly to invisible grid tracks from left to right
      for (let cx = minX; cx + w <= maxRight && !chosen; cx += step) {
        for (let cy = minY; cy + h <= maxBottom && !chosen; cy += step) {
          if (!collides(cx, cy, w, h)) {
            chosen = { x: cx, y: cy };
          }
        }
      }

      const finalPos = chosen ?? this.clampBoundsToDisplays(widget.x, widget.y, w, h);
      placed.push({ x: finalPos.x, y: finalPos.y, width: w, height: h });
      this.widgetRepo.updateWidget(widget.id, { x: finalPos.x, y: finalPos.y, width: w, height: h });
    }

    this.syncAllWidgets();
    return this.widgetRepo.listWidgets(activeProfile.id);
  }

  private applyGlassToWindow(win: BrowserWindow, settings: AppSettings, widget?: WidgetInstance): void {
    if (win.isDestroyed()) return;
    const cornerPreference = settings.cornerRadius === 'sharp' ? 'small' : 'round';
    const widgetTheme = widget ? resolveWidgetTheme(widget, settings) : settings.widgetTheme;
    win32Bridge.applyGlassEffect(win.getNativeWindowHandle(), {
      cornerPreference,
      themeMode: settings.themeMode,
      widgetTheme,
      blurEnabled: false,
    });
  }

  private createWidgetWindow(widget: WidgetInstance, settings: AppSettings): void {
    const meta = WIDGET_CATALOG[widget.widgetType];
    if (!meta) return;
    const bounds = this.clampBoundsToDisplays(
      widget.x,
      widget.y,
      Math.max(meta.minWidth, widget.width),
      Math.max(meta.minHeight, widget.height)
    );

    const win = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      minWidth: meta.minWidth,
      minHeight: meta.minHeight,
      title: '',
      frame: false,
      transparent: true,
      thickFrame: false,
      autoHideMenuBar: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      backgroundColor: '#00000000',
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        backgroundThrottling: true,
        enableWebSQL: false,
      },
    }) as BrowserWindow & { __dsIsFloating?: boolean };

    win.__dsIsFloating = false;
    win32Bridge.installFramelessSubclass(win.getNativeWindowHandle());
    win.setTitle('');

    win.on('page-title-updated', (e) => {
      e.preventDefault();
      if (!win.isDestroyed()) {
        win.setTitle('');
      }
    });

    let shown = false;
    let fallbackTimer: NodeJS.Timeout | null = null;

    const showAndLayer = () => {
      if (shown || win.isDestroyed()) return;
      shown = true;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      win32Bridge.installFramelessSubclass(win.getNativeWindowHandle());
      this.applyLayeringToWindow(win, settings);
      this.applyGlassToWindow(win, settings, widget);
      win.showInactive();
      this.applyLayeringToWindow(win, settings);
      this.applyGlassToWindow(win, settings, widget);
    };

    win.once('ready-to-show', showAndLayer);

    // Ensure slow startup font/bundle initialization never leaves a widget invisible
    fallbackTimer = setTimeout(showAndLayer, 1400);

    win.on('blur', () => {
      // Restore WS_EX_NOACTIVATE after user finishes typing in an input inside a widget
      if (!win.isDestroyed()) {
        const currentSettings = this.getEffectiveSettings();
        win32Bridge.setNoActivate(win.getNativeWindowHandle(), true);
        if (currentSettings.layeringMode === 'desktop' && !this.isPeeking) {
          win32Bridge.ensureDesktopZOrderAndRestoreIfMinimized(win.getNativeWindowHandle());
        }
      }
    });

    win.webContents.on('did-finish-load', () => {
      setTimeout(showAndLayer, 120);
      if (this.previewAppearanceOverride && !win.isDestroyed()) {
        win.webContents.send('settings:preview', this.getEffectiveSettings());
      }
    });

    win.on('closed', () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      this.widgetWindows.delete(widget.id);
    });

    void win.loadURL(this.getRendererUrl(`/widget/${widget.id}`));
    this.widgetWindows.set(widget.id, win);
  }

  scheduleStartupStabilization(): void {
    this.clearStartupStabilization();
    for (const delay of [600, 1800, 4000]) {
      const t = setTimeout(() => {
        const settings = this.getEffectiveSettings();
        if (!settings.widgetsVisible) return;
        for (const win of this.widgetWindows.values()) {
          if (!win.isDestroyed()) {
            if (!win.isVisible()) win.showInactive();
            this.applyLayeringToWindow(win, settings);
          }
        }
      }, delay);
      this.startupStabilizeTimers.push(t);
    }
  }

  private clearStartupStabilization(): void {
    for (const t of this.startupStabilizeTimers) clearTimeout(t);
    this.startupStabilizeTimers = [];
  }

  private applyLayeringToWindow(win: BrowserWindow, settings: AppSettings): void {
    if (win.isDestroyed()) return;
    const mode = this.isPeeking ? 'floating' : settings.layeringMode;
    const tracked = win as BrowserWindow & { __dsIsFloating?: boolean };
    const wantFloating = mode === 'floating';
    if (tracked.__dsIsFloating !== wantFloating) {
      win.setAlwaysOnTop(wantFloating, wantFloating ? 'floating' : 'normal');
      tracked.__dsIsFloating = wantFloating;
    }
    win32Bridge.configureDesktopWidgetWindow(win.getNativeWindowHandle(), {
      mode,
      allowActivate: false,
      forcePopup: true,
    });
  }

  reapplyLayeringAll(overrideSettings?: AppSettings): void {
    const settings = overrideSettings ?? this.getEffectiveSettings();
    const widgets = this.widgetRepo.listWidgets();
    const widgetsById = new Map(widgets.map((w) => [w.id, w]));
    for (const [id, win] of this.widgetWindows.entries()) {
      const widget = widgetsById.get(id);
      this.applyLayeringToWindow(win, settings);
      this.applyGlassToWindow(win, settings, widget);
    }
    this.syncZWatchdog(settings);
  }

  setPowerPaused(paused: boolean): void {
    this.isPowerPaused = paused;
    this.syncZWatchdog(this.getEffectiveSettings());
  }

  refreshPowerPolicy(): void {
    this.syncZWatchdog(this.getEffectiveSettings());
  }

  private syncZWatchdog(settings: AppSettings): void {
    if (this.zWatchdog) {
      clearInterval(this.zWatchdog);
      this.zWatchdog = null;
    }
    if (!this.isPowerPaused && settings.layeringMode === 'desktop' && settings.widgetsVisible) {
      let intervalMs = 3000;
      try {
        if (powerMonitor.isOnBatteryPower()) intervalMs = 5000;
      } catch {
        // ignore if called before ready
      }
      this.zWatchdog = setInterval(() => {
        if (this.isPowerPaused || this.isPeeking || this.activeInteractionTimer) return;
        for (const win of this.widgetWindows.values()) {
          if (!win.isDestroyed()) {
            win32Bridge.ensureDesktopZOrderAndRestoreIfMinimized(win.getNativeWindowHandle());
          }
        }
      }, intervalMs);
    }
  }

  peekWidgets(durationMs = 6000): void {
    if (this.peekTimer) {
      clearTimeout(this.peekTimer);
      this.peekTimer = null;
    }
    this.isPeeking = !this.isPeeking;
    this.reapplyLayeringAll();

    if (this.isPeeking) {
      this.peekTimer = setTimeout(() => {
        this.isPeeking = false;
        this.reapplyLayeringAll();
      }, durationMs);
    }
  }

  setWidgetInteractiveFocus(widgetId: string, focused: boolean): void {
    const win = this.widgetWindows.get(widgetId);
    if (!win || win.isDestroyed()) return;
    const handle = win.getNativeWindowHandle();
    if (focused) {
      win32Bridge.setNoActivate(handle, false);
      win.focus();
    } else {
      win32Bridge.setNoActivate(handle, true);
    }
  }

  beginWidgetDrag(id: string): void {
    if (this.activeInteractionTimer) {
      clearInterval(this.activeInteractionTimer);
      this.activeInteractionTimer = null;
    }
    const widget = this.widgetRepo.getWidget(id);
    const win = this.widgetWindows.get(id);
    if (!widget || widget.isLocked || !win || win.isDestroyed()) return;

    const startCursor = screen.getCursorScreenPoint();
    const actualBounds = win.getBounds();
    const startX = actualBounds.x;
    const startY = actualBounds.y;
    const fixedW = widget.width;
    const fixedH = widget.height;
    const siblings = this.getSiblingRects(id);
    let curX = startX;
    let curY = startY;

    this.activeInteractionTimer = setInterval(() => {
      if (win.isDestroyed()) {
        if (this.activeInteractionTimer) clearInterval(this.activeInteractionTimer);
        this.activeInteractionTimer = null;
        return;
      }

      if (!win32Bridge.isLeftMouseButtonDown()) {
        if (this.activeInteractionTimer) clearInterval(this.activeInteractionTimer);
        this.activeInteractionTimer = null;

        const settings = this.getEffectiveSettings();
        const targetWa =
          screen.getDisplayMatching({ x: curX, y: curY, width: fixedW, height: fixedH })?.workArea ??
          screen.getPrimaryDisplay().workArea;
        let finalX = curX;
        let finalY = curY;
        if (settings.snapToGrid && settings.gridSize > 1) {
          const originX = targetWa.x + WindowManager.DRAG_OUTER_PAD;
          const originY = targetWa.y + WindowManager.DRAG_OUTER_PAD;
          const snappedX = this.snapCoordinateToGrid(curX, originX, settings.gridSize);
          const snappedY = this.snapCoordinateToGrid(curY, originY, settings.gridSize);
          const snappedResolved = resolveNonOverlappingPosition(
            snappedX,
            snappedY,
            fixedW,
            fixedH,
            siblings,
            targetWa,
            {
              gap: WindowManager.DRAG_GAP,
              outerPad: WindowManager.DRAG_OUTER_PAD,
              gridSize: settings.gridSize,
              fallback: { x: curX, y: curY },
            }
          );
          // Only adopt grid snap if it stays close to where the user dropped it (doesn't bounce out of a tight pocket)
          if (Math.abs(snappedResolved.x - snappedX) <= 4 && Math.abs(snappedResolved.y - snappedY) <= 4) {
            finalX = snappedResolved.x;
            finalY = snappedResolved.y;
          }
        }
        const resolved = resolveNonOverlappingPosition(finalX, finalY, fixedW, fixedH, siblings, targetWa, {
          gap: WindowManager.DRAG_GAP,
          outerPad: WindowManager.DRAG_OUTER_PAD,
          gridSize: settings.gridSize || 20,
          fallback: { x: curX, y: curY },
        });
        const phys = screen.dipToScreenPoint({ x: resolved.x, y: resolved.y });
        win32Bridge.moveWindowPositionOnly(win.getNativeWindowHandle(), phys.x, phys.y);
        this.widgetRepo.updateWidget(id, { x: resolved.x, y: resolved.y });
        this.broadcast('widgets:changed', this.widgetRepo.listWidgets());
        return;
      }

      const cur = screen.getCursorScreenPoint();
      const rawX = Math.round(startX + (cur.x - startCursor.x));
      const rawY = Math.round(startY + (cur.y - startCursor.y));
      const targetWa =
        screen.getDisplayMatching({ x: rawX, y: rawY, width: fixedW, height: fixedH })?.workArea ??
        screen.getPrimaryDisplay().workArea;
      const resolved = resolveNonOverlappingPosition(rawX, rawY, fixedW, fixedH, siblings, targetWa, {
        gap: WindowManager.DRAG_GAP,
        outerPad: WindowManager.DRAG_OUTER_PAD,
        gridSize: 10,
        fallback: { x: curX, y: curY },
      });
      if (resolved.x !== curX || resolved.y !== curY) {
        curX = resolved.x;
        curY = resolved.y;
        const phys = screen.dipToScreenPoint({ x: curX, y: curY });
        win32Bridge.moveWindowPositionOnly(win.getNativeWindowHandle(), phys.x, phys.y);
      }
    }, 16);
  }

  beginWidgetResize(
    id: string,
    dir: 'e' | 's' | 'w' | 'n' | 'se' | 'sw' | 'ne' | 'nw'
  ): void {
    if (this.activeInteractionTimer) {
      clearInterval(this.activeInteractionTimer);
      this.activeInteractionTimer = null;
    }
    const widget = this.widgetRepo.getWidget(id);
    const win = this.widgetWindows.get(id);
    if (!widget || widget.isLocked || !win || win.isDestroyed()) return;

    const horizontalOnly = widget.widgetType === 'coding-heatmap';
    if (horizontalOnly && (dir === 'n' || dir === 's')) return;

    const meta = WIDGET_CATALOG[widget.widgetType];
    const startCursor = screen.getCursorScreenPoint();
    const actualBounds = win.getBounds();
    const ox = actualBounds.x;
    const oy = actualBounds.y;
    const ow = widget.width;
    const oh = widget.height;
    const siblings = this.getSiblingRects(id);
    let curBounds = { x: ox, y: oy, width: ow, height: oh };

    this.activeInteractionTimer = setInterval(() => {
      if (win.isDestroyed()) {
        if (this.activeInteractionTimer) clearInterval(this.activeInteractionTimer);
        this.activeInteractionTimer = null;
        return;
      }

      if (!win32Bridge.isLeftMouseButtonDown()) {
        if (this.activeInteractionTimer) clearInterval(this.activeInteractionTimer);
        this.activeInteractionTimer = null;

        const settings = this.getEffectiveSettings();
        let { x, y, width, height } = curBounds;
        if (settings.snapToGrid && settings.gridSize > 1) {
          const g = settings.gridSize;
          const targetWa =
            screen.getDisplayMatching({ x, y, width, height })?.workArea ??
            screen.getPrimaryDisplay().workArea;
          x = this.snapCoordinateToGrid(x, targetWa.x + WindowManager.DRAG_OUTER_PAD, g);
          if (!horizontalOnly) {
            y = this.snapCoordinateToGrid(y, targetWa.y + WindowManager.DRAG_OUTER_PAD, g);
            height = Math.max(meta.minHeight, Math.round(height / g) * g);
          }
          width = Math.max(meta.minWidth, Math.round(width / g) * g);
        }
        const safe = clampResizeBoundsWithGap(
          { x, y, width, height },
          { x: ox, y: oy, width: ow, height: oh },
          dir,
          meta.minWidth,
          meta.minHeight,
          siblings,
          WindowManager.DRAG_GAP
        );
        const clamped = this.clampBoundsToDisplays(safe.x, safe.y, safe.width, safe.height);
        const phys = screen.dipToScreenRect(win, clamped);
        win32Bridge.setWindowRectPhysical(
          win.getNativeWindowHandle(),
          phys.x,
          phys.y,
          phys.width,
          phys.height
        );
        this.widgetRepo.updateWidget(id, clamped);
        this.broadcast('widgets:changed', this.widgetRepo.listWidgets());
        return;
      }

      const cur = screen.getCursorScreenPoint();
      const dx = cur.x - startCursor.x;
      const dy = cur.y - startCursor.y;
      let x = ox;
      let y = oy;
      let width = ow;
      let height = oh;

      if (dir.includes('e')) width = Math.max(meta.minWidth, Math.round(ow + dx));
      if (!horizontalOnly && dir.includes('s')) height = Math.max(meta.minHeight, Math.round(oh + dy));
      if (dir.includes('w')) {
        const nextW = Math.max(meta.minWidth, Math.round(ow - dx));
        x = ox + (ow - nextW);
        width = nextW;
      }
      if (!horizontalOnly && dir.includes('n')) {
        const nextH = Math.max(meta.minHeight, Math.round(oh - dy));
        y = oy + (oh - nextH);
        height = nextH;
      }

      const safe = clampResizeBoundsWithGap(
        { x, y, width, height },
        { x: ox, y: oy, width: ow, height: oh },
        dir,
        meta.minWidth,
        meta.minHeight,
        siblings,
        WindowManager.DRAG_GAP
      );
      const clamped = this.clampBoundsToDisplays(safe.x, safe.y, safe.width, safe.height);
      if (
        clamped.x !== curBounds.x ||
        clamped.y !== curBounds.y ||
        clamped.width !== curBounds.width ||
        clamped.height !== curBounds.height
      ) {
        curBounds = clamped;
        const phys = screen.dipToScreenRect(win, clamped);
        win32Bridge.setWindowRectPhysical(
          win.getNativeWindowHandle(),
          phys.x,
          phys.y,
          phys.width,
          phys.height
        );
      }
    }, 16);
  }

  moveOrResizeWidget(input: {
    id: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    commit?: boolean;
  }): WidgetInstance | null {
    const settings = this.settingsRepo.get();
    const widget = this.widgetRepo.getWidget(input.id);
    if (!widget || widget.isLocked) return widget;

    const meta = WIDGET_CATALOG[widget.widgetType];
    const horizontalOnly = widget.widgetType === 'coding-heatmap';
    let nextX = input.x;
    let nextY = input.y;
    let nextW = Math.max(meta.minWidth, input.width ?? widget.width);
    let nextH = horizontalOnly ? widget.height : Math.max(meta.minHeight, input.height ?? widget.height);

    if (input.commit && settings.snapToGrid && settings.gridSize > 1) {
      const g = settings.gridSize;
      nextX = Math.round(nextX / g) * g;
      nextY = Math.round(nextY / g) * g;
      if (input.width !== undefined) nextW = Math.max(meta.minWidth, Math.round(nextW / g) * g);
      if (!horizontalOnly && input.height !== undefined) {
        nextH = Math.max(meta.minHeight, Math.round(nextH / g) * g);
      }
    }

    const siblings = this.getSiblingRects(input.id);
    const targetWa =
      screen.getDisplayMatching({ x: nextX, y: nextY, width: nextW, height: nextH })?.workArea ??
      screen.getPrimaryDisplay().workArea;
    const resolved = resolveNonOverlappingPosition(nextX, nextY, nextW, nextH, siblings, targetWa, {
      gap: WindowManager.DRAG_GAP,
      outerPad: WindowManager.DRAG_OUTER_PAD,
      gridSize: settings.gridSize || 20,
      fallback: { x: widget.x, y: widget.y },
    });
    nextX = resolved.x;
    nextY = resolved.y;

    const win = this.widgetWindows.get(input.id);
    if (win && !win.isDestroyed()) {
      win.setBounds({ x: nextX, y: nextY, width: nextW, height: nextH });
      if (input.width !== undefined || input.height !== undefined) {
        this.applyGlassToWindow(win, settings);
      }
    }

    if (input.commit) {
      const updated = this.widgetRepo.updateWidget(input.id, {
        x: nextX,
        y: nextY,
        width: nextW,
        height: nextH,
      });
      this.broadcast('widgets:changed', this.widgetRepo.listWidgets());
      return updated;
    }
    return { ...widget, x: nextX, y: nextY, width: nextW, height: nextH };
  }

  broadcast(channel: string, payload: unknown): void {
    if (this.controlCentreWindow && !this.controlCentreWindow.isDestroyed()) {
      this.controlCentreWindow.webContents.send(channel, payload);
    }
    for (const win of this.widgetWindows.values()) {
      if (!win.isDestroyed()) {
        win.webContents.send(channel, payload);
      }
    }
  }

  dispose(): void {
    this.clearStartupStabilization();
    if (this.activeInteractionTimer) {
      clearInterval(this.activeInteractionTimer);
      this.activeInteractionTimer = null;
    }
    if (this.zWatchdog) {
      clearInterval(this.zWatchdog);
      this.zWatchdog = null;
    }
    if (this.peekTimer) {
      clearTimeout(this.peekTimer);
      this.peekTimer = null;
    }
    for (const win of this.widgetWindows.values()) {
      if (!win.isDestroyed()) {
        win32Bridge.removeFramelessSubclass(win.getNativeWindowHandle());
        win.destroy();
      }
    }
    this.widgetWindows.clear();
    if (this.controlCentreWindow && !this.controlCentreWindow.isDestroyed()) {
      this.controlCentreWindow.destroy();
      this.controlCentreWindow = null;
    }
  }
}

export function resolvePreloadAndRendererPaths() {
  const isDev = Boolean(process.env.DESKSPACE_DEV_URL);
  const appRoot = app.getAppPath();
  return {
    preloadPath: path.join(appRoot, 'dist/preload/index.js'),
    devUrl: isDev ? process.env.DESKSPACE_DEV_URL : undefined,
    htmlPath: path.join(appRoot, 'dist/renderer/index.html'),
    iconPath: path.join(appRoot, 'resources/icon.png'),
  };
}
