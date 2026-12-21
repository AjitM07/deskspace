import path from 'node:path';
import os from 'node:os';
import type { WidgetTheme } from '@shared/types';

export interface ForegroundAppInfo {
  appName: string;
  exePath: string;
  windowTitle: string;
  pid: number;
}

export interface MemoryStats {
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  usagePercent: number;
}

export interface PowerStats {
  hasBattery: boolean;
  batteryPercent: number | null;
  isCharging: boolean | null;
}

export interface DiskStats {
  drive: string;
  totalBytes: number;
  freeBytes: number;
  usedPercent: number;
}

const GWL_STYLE = -16;
const GWL_EXSTYLE = -20;
const WS_POPUP = 0x80000000;
const WS_FRAME_BITS = 0x00cf0000;
const WS_EX_TOOLWINDOW = 0x00000080;
const WS_EX_APPWINDOW = 0x00040000;
const WS_EX_NOACTIVATE = 0x08000000;

const HWND_TOP = 0;
const HWND_BOTTOM = 1;
const HWND_TOPMOST = -1;
const HWND_NOTOPMOST = -2;
const GW_HWNDNEXT = 2;
const GW_HWNDPREV = 3;

const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOZORDER = 0x0004;
const SWP_NOREDRAW = 0x0008;
const SWP_NOACTIVATE = 0x0010;
const SWP_FRAMECHANGED = 0x0020;
const SWP_NOSENDCHANGING = 0x0400;

const WM_ACTIVATEAPP = 0x001c;
const WM_NCDESTROY = 0x0082;
const WM_NCCALCSIZE = 0x0083;
const WM_NCPAINT = 0x0085;
const WM_NCACTIVATE = 0x0086;
const WM_NCUAHDRAWCAPTION = 0x00ae;
const WM_NCUAHDRAWFRAME = 0x00af;
const FRAMELESS_SUBCLASS_ID = 0x44535731;

const SW_SHOWNOACTIVATE = 4;
const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const DRIVE_FIXED = 3;

interface KoffiBindings {
  GetWindowLongPtrW: (hwnd: number, nIndex: number) => number;
  SetWindowLongPtrW: (hwnd: number, nIndex: number, dwNewLong: number) => number;
  SetWindowPos: (
    hwnd: number,
    hwndInsertAfter: number,
    x: number,
    y: number,
    cx: number,
    cy: number,
    uFlags: number
  ) => boolean;
  ShowWindow: (hwnd: number, nCmdShow: number) => boolean;
  IsIconic: (hwnd: number) => boolean;
  IsWindowVisible: (hwnd: number) => boolean;
  GetWindow: (hwnd: number, uCmd: number) => number;
  GetWindowRect: (hwnd: number, rectOut: { left: number; top: number; right: number; bottom: number }) => boolean;
  FindWindowW: (cls: string | null, title: string | null) => number;
  FindWindowExW: (
    parent: number,
    childAfter: number,
    cls: string | null,
    title: string | null
  ) => number;
  SendMessageTimeoutW: (
    hwnd: number,
    msg: number,
    wParam: number,
    lParam: number,
    flags: number,
    timeout: number,
    resultOut: [number]
  ) => number;
  SetParent: (child: number, newParent: number) => number;
  GetForegroundWindow: () => number;
  GetWindowThreadProcessId: (hwnd: number, pidOut: [number]) => number;
  GetWindowTextW: (hwnd: number, buf: Buffer, maxCount: number) => number;
  GetLastInputInfo: (plii: { cbSize: number; dwTime: number }) => boolean;
  GetAsyncKeyState: (vKey: number) => number;
  GetSystemMetrics: (nIndex: number) => number;
  OpenProcess: (access: number, inherit: boolean, pid: number) => Buffer | null;
  CloseHandle: (handle: Buffer) => boolean;
  QueryFullProcessImageNameW: (
    hProcess: Buffer,
    flags: number,
    buf: Buffer,
    sizeInOut: [number]
  ) => boolean;
  GetTickCount64: () => number;
  GetSystemTimes: (
    idle: { dwLowDateTime: number; dwHighDateTime: number },
    kernel: { dwLowDateTime: number; dwHighDateTime: number },
    user: { dwLowDateTime: number; dwHighDateTime: number }
  ) => boolean;
  GlobalMemoryStatusEx: (stat: Record<string, number>) => boolean;
  GetSystemPowerStatus: (stat: Record<string, number>) => boolean;
  GetDiskFreeSpaceExW: (
    dir: string,
    freeCaller: [number],
    totalBytes: [number],
    totalFree: [number]
  ) => boolean;
  GetLogicalDriveStringsW: (len: number, buf: Buffer) => number;
  GetDriveTypeW: (root: string) => number;
  DwmSetWindowAttribute: (hwnd: number, attr: number, pvAttr: [number], cbAttr: number) => number;
  DwmExtendFrameIntoClientArea: (hwnd: number, margins: Record<string, number>) => number;
  SetWindowCompositionAttribute: (
    hwnd: number,
    data: { Attribute: number; Data: { AccentState: number; AccentFlags: number; GradientColor: number; AnimationId: number }; SizeOfData: number }
  ) => boolean;
  SetWindowSubclass: (hwnd: number, pfnSubclass: unknown, uIdSubclass: number, dwRefData: number) => boolean;
  RemoveWindowSubclass: (hwnd: number, pfnSubclass: unknown, uIdSubclass: number) => boolean;
  DefSubclassProc: (hwnd: number, uMsg: number, wParam: number, lParam: number) => number;
  accentPolicySize: number;
}

class Win32Bridge {
  private api: KoffiBindings | null = null;
  private initialized = false;
  private prevCpuIdle = 0n;
  private prevCpuKernel = 0n;
  private prevCpuUser = 0n;
  private sharedSubclassCb: unknown | null = null;
  private subclassedHwnds = new Set<number>();

  private ensureInit(): KoffiBindings | null {
    if (this.initialized) return this.api;
    this.initialized = true;
    if (process.platform !== 'win32') return null;

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const koffi = require('koffi');

      koffi.struct('RECT', {
        left: 'int32',
        top: 'int32',
        right: 'int32',
        bottom: 'int32',
      });

      koffi.struct('LASTINPUTINFO', {
        cbSize: 'uint32',
        dwTime: 'uint32',
      });

      koffi.struct('FILETIME', {
        dwLowDateTime: 'uint32',
        dwHighDateTime: 'uint32',
      });

      koffi.struct('MEMORYSTATUSEX', {
        dwLength: 'uint32',
        dwMemoryLoad: 'uint32',
        ullTotalPhys: 'uint64',
        ullAvailPhys: 'uint64',
        ullTotalPageFile: 'uint64',
        ullAvailPageFile: 'uint64',
        ullTotalVirtual: 'uint64',
        ullAvailVirtual: 'uint64',
        ullAvailExtendedVirtual: 'uint64',
      });

      koffi.struct('SYSTEM_POWER_STATUS', {
        ACLineStatus: 'uint8',
        BatteryFlag: 'uint8',
        BatteryLifePercent: 'uint8',
        SystemStatusFlag: 'uint8',
        BatteryLifeTime: 'uint32',
        BatteryFullLifeTime: 'uint32',
      });

      koffi.struct('MARGINS', {
        cxLeftWidth: 'int32',
        cxRightWidth: 'int32',
        cyTopHeight: 'int32',
        cyBottomHeight: 'int32',
      });

      const ACCENT_POLICY = koffi.struct('ACCENT_POLICY', {
        AccentState: 'uint32',
        AccentFlags: 'uint32',
        GradientColor: 'uint32',
        AnimationId: 'uint32',
      });

      koffi.struct('WINCOMPATTRDATA', {
        Attribute: 'uint32',
        Data: 'ACCENT_POLICY*',
        SizeOfData: 'uint32',
      });

      const user32 = koffi.load('user32.dll');
      const kernel32 = koffi.load('kernel32.dll');
      const dwmapi = koffi.load('dwmapi.dll');
      const comctl32 = koffi.load('comctl32.dll');

      const SUBCLASSPROC = koffi.proto(
        'intptr __stdcall SUBCLASSPROC(uintptr hWnd, uint32 uMsg, uintptr wParam, intptr lParam, uintptr uIdSubclass, uintptr dwRefData)'
      );

      this.api = {
        GetWindowLongPtrW: user32.func('intptr __stdcall GetWindowLongPtrW(uintptr hWnd, int nIndex)'),
        SetWindowLongPtrW: user32.func('intptr __stdcall SetWindowLongPtrW(uintptr hWnd, int nIndex, intptr dwNewLong)'),
        SetWindowPos: user32.func(
          'bool __stdcall SetWindowPos(uintptr hWnd, intptr hWndInsertAfter, int X, int Y, int cx, int cy, uint32 uFlags)'
        ),
        ShowWindow: user32.func('bool __stdcall ShowWindow(uintptr hWnd, int nCmdShow)'),
        IsIconic: user32.func('bool __stdcall IsIconic(uintptr hWnd)'),
        IsWindowVisible: user32.func('bool __stdcall IsWindowVisible(uintptr hWnd)'),
        GetWindow: user32.func('uintptr __stdcall GetWindow(uintptr hWnd, uint32 uCmd)'),
        GetWindowRect: user32.func('bool __stdcall GetWindowRect(uintptr hWnd, _Out_ RECT* lpRect)'),
        FindWindowW: user32.func('uintptr __stdcall FindWindowW(str16 lpClassName, str16 lpWindowName)'),
        FindWindowExW: user32.func(
          'uintptr __stdcall FindWindowExW(uintptr hWndParent, uintptr hWndChildAfter, str16 lpszClass, str16 lpszWindow)'
        ),
        SendMessageTimeoutW: user32.func(
          'intptr __stdcall SendMessageTimeoutW(uintptr hWnd, uint32 Msg, uintptr wParam, intptr lParam, uint32 fuFlags, uint32 uTimeout, _Out_ uintptr* lpdwResult)'
        ),
        SetParent: user32.func('uintptr __stdcall SetParent(uintptr hWndChild, uintptr hWndNewParent)'),
        GetForegroundWindow: user32.func('uintptr __stdcall GetForegroundWindow()'),
        GetWindowThreadProcessId: user32.func(
          'uint32 __stdcall GetWindowThreadProcessId(uintptr hWnd, _Out_ uint32* lpdwProcessId)'
        ),
        GetWindowTextW: user32.func('int __stdcall GetWindowTextW(uintptr hWnd, _Out_ void* lpString, int nMaxCount)'),
        GetLastInputInfo: user32.func('bool __stdcall GetLastInputInfo(_Inout_ LASTINPUTINFO* plii)'),
        GetAsyncKeyState: user32.func('int16 __stdcall GetAsyncKeyState(int vKey)'),
        GetSystemMetrics: user32.func('int __stdcall GetSystemMetrics(int nIndex)'),

        OpenProcess: kernel32.func(
          'void* __stdcall OpenProcess(uint32 dwDesiredAccess, bool bInheritHandle, uint32 dwProcessId)'
        ),
        CloseHandle: kernel32.func('bool __stdcall CloseHandle(void* hObject)'),
        QueryFullProcessImageNameW: kernel32.func(
          'bool __stdcall QueryFullProcessImageNameW(void* hProcess, uint32 dwFlags, _Out_ void* lpExeName, _Inout_ uint32* lpdwSize)'
        ),
        GetTickCount64: kernel32.func('uint64 __stdcall GetTickCount64()'),
        GetSystemTimes: kernel32.func(
          'bool __stdcall GetSystemTimes(_Out_ FILETIME* lpIdleTime, _Out_ FILETIME* lpKernelTime, _Out_ FILETIME* lpUserTime)'
        ),
        GlobalMemoryStatusEx: kernel32.func('bool __stdcall GlobalMemoryStatusEx(_Inout_ MEMORYSTATUSEX* lpBuffer)'),
        GetSystemPowerStatus: user32.func ? kernel32.func('bool __stdcall GetSystemPowerStatus(_Out_ SYSTEM_POWER_STATUS* lpSystemPowerStatus)') : (() => false),
        GetDiskFreeSpaceExW: kernel32.func(
          'bool __stdcall GetDiskFreeSpaceExW(str16 lpDirectoryName, _Out_ uint64* lpFreeBytesAvailableToCaller, _Out_ uint64* lpTotalNumberOfBytes, _Out_ uint64* lpTotalNumberOfFreeBytes)'
        ),
        GetLogicalDriveStringsW: kernel32.func('uint32 __stdcall GetLogicalDriveStringsW(uint32 nBufferLength, _Out_ void* lpBuffer)'),
        GetDriveTypeW: kernel32.func('uint32 __stdcall GetDriveTypeW(str16 lpRootPathName)'),
        DwmSetWindowAttribute: dwmapi.func(
          'int32 __stdcall DwmSetWindowAttribute(uintptr hwnd, uint32 dwAttribute, _In_ uint32* pvAttribute, uint32 cbAttribute)'
        ),
        DwmExtendFrameIntoClientArea: dwmapi.func(
          'int32 __stdcall DwmExtendFrameIntoClientArea(uintptr hWnd, MARGINS* pMarInset)'
        ),
        SetWindowCompositionAttribute: user32.func(
          'bool __stdcall SetWindowCompositionAttribute(uintptr hwnd, WINCOMPATTRDATA* data)'
        ),
        SetWindowSubclass: comctl32.func(
          'bool __stdcall SetWindowSubclass(uintptr hWnd, SUBCLASSPROC* pfnSubclass, uintptr uIdSubclass, uintptr dwRefData)'
        ),
        RemoveWindowSubclass: comctl32.func(
          'bool __stdcall RemoveWindowSubclass(uintptr hWnd, SUBCLASSPROC* pfnSubclass, uintptr uIdSubclass)'
        ),
        DefSubclassProc: comctl32.func(
          'intptr __stdcall DefSubclassProc(uintptr hWnd, uint32 uMsg, uintptr wParam, intptr lParam)'
        ),
        accentPolicySize: koffi.sizeof(ACCENT_POLICY),
      };

      const apiRef = this.api;
      this.sharedSubclassCb = koffi.register(
        (
          hWnd: number,
          uMsg: number,
          wParam: number,
          lParam: number,
          uIdSubclass: number
        ): number => {
          if (uMsg === WM_NCCALCSIZE && wParam !== 0) {
            return 0;
          }
          if (uMsg === WM_NCPAINT || uMsg === WM_NCUAHDRAWCAPTION || uMsg === WM_NCUAHDRAWFRAME) {
            return 0;
          }
          if (uMsg === WM_NCACTIVATE) {
            return 1;
          }
          // Chromium's OnActivateApp calls C++ DefWindowProc(WM_NCACTIVATE) directly when the desktop or another window takes focus,
          // painting a 22px fallback caption + 1px border into the widget's GDI DC unless intercepted here.
          if (uMsg === WM_ACTIVATEAPP) {
            return 0;
          }
          if (uMsg === WM_NCDESTROY) {
            const key = Number(hWnd);
            if (this.sharedSubclassCb) {
              apiRef.RemoveWindowSubclass(key, this.sharedSubclassCb, uIdSubclass);
            }
            this.subclassedHwnds.delete(key);
          }
          return apiRef.DefSubclassProc(hWnd, uMsg, wParam, lParam);
        },
        koffi.pointer(SUBCLASSPROC)
      );

      return this.api;
    } catch (err) {
      console.warn('[DESKSPACE Win32] Failed to load koffi Win32 bindings:', err);
      this.api = null;
      return null;
    }
  }

  /**
   * Electron's BrowserWindow.getNativeWindowHandle() returns an OS-endian buffer
   * containing the integer HWND (8 bytes on x64, 4 bytes on x86).
   */
  private bufToHwnd(nativeHandle: Buffer): number {
    if (nativeHandle.length >= 8) {
      return Number(nativeHandle.readBigUInt64LE(0));
    }
    return nativeHandle.readUInt32LE(0);
  }

  installFramelessSubclass(nativeHandle: Buffer): boolean {
    const api = this.ensureInit();
    if (!api || !this.sharedSubclassCb) return false;

    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd) return false;
    if (this.subclassedHwnds.has(hwnd)) return true;

    try {
      const ok = api.SetWindowSubclass(hwnd, this.sharedSubclassCb, FRAMELESS_SUBCLASS_ID, 0);
      if (ok) {
        this.subclassedHwnds.add(hwnd);
      }
      return ok;
    } catch (err) {
      console.warn('[DESKSPACE Win32] installFramelessSubclass failed:', err);
      return false;
    }
  }

  removeFramelessSubclass(nativeHandle: Buffer): void {
    if (!this.api || !this.sharedSubclassCb) return;
    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd || !this.subclassedHwnds.has(hwnd)) return;

    try {
      this.api.RemoveWindowSubclass(hwnd, this.sharedSubclassCb, FRAMELESS_SUBCLASS_ID);
    } catch {
      // Window may already be tearing down.
    } finally {
      this.subclassedHwnds.delete(hwnd);
    }
  }

  configureDesktopWidgetWindow(
    nativeHandle: Buffer,
    options: { mode: 'desktop' | 'pinned' | 'floating'; allowActivate?: boolean; forcePopup?: boolean }
  ): boolean {
    const api = this.ensureInit();
    if (!api) return false;

    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd) return false;

    try {
      let styleChanged = false;
      if (options.forcePopup) {
        const style = api.GetWindowLongPtrW(hwnd, GWL_STYLE) >>> 0;
        const popupStyle = ((style & ~WS_FRAME_BITS) | WS_POPUP) >>> 0;
        if (popupStyle !== style) {
          api.SetWindowLongPtrW(hwnd, GWL_STYLE, popupStyle);
          styleChanged = true;
        }
      }

      const exStyle = api.GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
      let nextExStyle = (exStyle | WS_EX_TOOLWINDOW) & ~WS_EX_APPWINDOW;
      if (options.allowActivate) {
        nextExStyle &= ~WS_EX_NOACTIVATE;
      } else {
        nextExStyle |= WS_EX_NOACTIVATE;
      }
      if (nextExStyle !== exStyle) {
        api.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, nextExStyle);
        styleChanged = true;
      }
      if (styleChanged) {
        api.SetWindowPos(
          hwnd,
          0,
          0,
          0,
          0,
          0,
          SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED
        );
      }

      if (options.mode === 'pinned') {
        const attached = this.attachToDesktopWorker(hwnd);
        if (!attached) {
          this.detachFromDesktopWorker(hwnd);
          api.SetWindowPos(
            hwnd,
            HWND_BOTTOM,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOREDRAW | SWP_NOSENDCHANGING
          );
          return false;
        }
        api.SetWindowPos(hwnd, 0, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOZORDER);
        return true;
      }

      this.detachFromDesktopWorker(hwnd);

      if (options.mode === 'floating') {
        api.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        return true;
      }

      // Default 'desktop' mode: place directly above Progman / below normal app windows
      this.placeInDesktopBand(api, hwnd, true);
      return true;
    } catch (err) {
      console.warn('[DESKSPACE Win32] configureDesktopWidgetWindow failed:', err);
      return false;
    }
  }

  private placeInDesktopBand(api: KoffiBindings, hwnd: number, allowRedraw = false): void {
    const progman = api.FindWindowW('Progman', null);
    if (!progman || progman === hwnd) {
      api.SetWindowPos(
        hwnd,
        HWND_BOTTOM,
        0,
        0,
        0,
        0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING | (allowRedraw ? 0 : SWP_NOREDRAW)
      );
      return;
    }

    // Verify if hwnd is already sitting strictly above Progman with only sibling widgets / hidden HWNDs between them
    let inDesktopBand = false;
    let cur = api.GetWindow(hwnd, GW_HWNDNEXT);
    for (let i = 0; i < 256 && cur; i++) {
      if (cur === progman) {
        inDesktopBand = true;
        break;
      }
      if (api.IsWindowVisible(cur) && !this.subclassedHwnds.has(cur)) {
        break;
      }
      cur = api.GetWindow(cur, GW_HWNDNEXT);
    }

    if (inDesktopBand) return;

    // Walk up from Progman to find the lowest visible non-widget window and insert directly below it
    let anchor = api.GetWindow(progman, GW_HWNDPREV);
    for (let i = 0; i < 256 && anchor; i++) {
      if (anchor !== hwnd && !this.subclassedHwnds.has(anchor) && api.IsWindowVisible(anchor)) {
        break;
      }
      anchor = api.GetWindow(anchor, GW_HWNDPREV);
    }

    const insertAfter = anchor || HWND_TOP;
    api.SetWindowPos(
      hwnd,
      insertAfter,
      0,
      0,
      0,
      0,
      SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING | (allowRedraw ? 0 : SWP_NOREDRAW)
    );
  }

  applyGlassEffect(
    nativeHandle: Buffer,
    options: {
      cornerPreference?: 'round' | 'small' | 'none';
      themeMode?: 'dark' | 'light' | 'transparent';
      widgetTheme?: WidgetTheme;
      blurEnabled?: boolean;
    } = {}
  ): boolean {
    const api = this.ensureInit();
    if (!api) return false;

    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd) return false;

    try {
      if (!options.blurEnabled) {
        // Pure transparent:true DirectComposition mode: do not call DWM frame APIs that trigger GDI caption repaints
        return true;
      }

      // Acrylic mode: extend DWM sheet-of-glass frame across entire client area
      api.DwmExtendFrameIntoClientArea(hwnd, {
        cxLeftWidth: -1,
        cxRightWidth: -1,
        cyTopHeight: -1,
        cyBottomHeight: -1,
      });

      // DWMWA_WINDOW_CORNER_PREFERENCE = 33: 1 = DONOTROUND, 2 = ROUND, 3 = ROUNDSMALL
      const cornerVal = options.cornerPreference === 'none' ? 1 : options.cornerPreference === 'small' ? 3 : 2;
      api.DwmSetWindowAttribute(hwnd, 33, [cornerVal], 4);

      // DWMWA_BORDER_COLOR = 34 (ABGR)
      const borderByTheme: Record<WidgetTheme, number> = {
        'frosted-glass': 0x62ffffff,
        'monochrome-minimal': options.themeMode === 'light' ? 0x33000000 : 0x2cffffff,
        'dark-glassmorphism': 0x38ffffff,
        'liquid-glass': 0x70ffffff,
        neumorphism: options.themeMode === 'light' ? 0x2294a3b8 : 0x18ffffff,
        'crystal-glass': 0x7affffff,
        'dark-glass': 0x22ffffff,
      };
      const borderCol = options.widgetTheme
        ? borderByTheme[options.widgetTheme]
        : options.themeMode === 'light'
          ? 0x66ffffff
          : 0x38ffffff;
      api.DwmSetWindowAttribute(hwnd, 34, [borderCol], 4);
      return true;
    } catch (err) {
      console.warn('[DESKSPACE Win32] applyGlassEffect failed:', err);
      return false;
    }
  }

  setNoActivate(nativeHandle: Buffer, noActivate: boolean): void {
    const api = this.ensureInit();
    if (!api) return;
    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd) return;
    try {
      const exStyle = api.GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
      const next = noActivate ? exStyle | WS_EX_NOACTIVATE : exStyle & ~WS_EX_NOACTIVATE;
      if (next !== exStyle) {
        api.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
      }
    } catch {
      // ignore
    }
  }

  moveWindowPositionOnly(nativeHandle: Buffer, physX: number, physY: number): void {
    const api = this.ensureInit();
    if (!api) return;
    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd) return;
    try {
      api.SetWindowPos(
        hwnd,
        0,
        Math.round(physX),
        Math.round(physY),
        0,
        0,
        SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE
      );
    } catch {
      // ignore
    }
  }

  setWindowRectPhysical(
    nativeHandle: Buffer,
    physX: number,
    physY: number,
    physW: number,
    physH: number
  ): void {
    const api = this.ensureInit();
    if (!api) return;
    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd) return;
    try {
      api.SetWindowPos(
        hwnd,
        0,
        Math.round(physX),
        Math.round(physY),
        Math.max(50, Math.round(physW)),
        Math.max(50, Math.round(physH)),
        SWP_NOZORDER | SWP_NOACTIVATE
      );
    } catch {
      // ignore
    }
  }

  ensureDesktopZOrderAndRestoreIfMinimized(nativeHandle: Buffer): void {
    const api = this.ensureInit();
    if (!api) return;
    const hwnd = this.bufToHwnd(nativeHandle);
    if (!hwnd) return;
    try {
      if (api.IsIconic(hwnd)) {
        api.ShowWindow(hwnd, SW_SHOWNOACTIVATE);
      }
      this.placeInDesktopBand(api, hwnd, true);
    } catch {
      // ignore
    }
  }

  private attachToDesktopWorker(hwnd: number): boolean {
    const api = this.ensureInit();
    if (!api) return false;
    try {
      const progman = api.FindWindowW('Progman', null);
      if (!progman) return false;

      const res: [number] = [0];
      api.SendMessageTimeoutW(progman, 0x052c, 0, 0, 0, 1000, res);

      const defViewInProgman = api.FindWindowExW(progman, 0, 'SHELLDLL_DefView', null);
      if (defViewInProgman) {
        // On Windows 11 24H2/25H2+, Progman hosts SHELLDLL_DefView directly instead of a WorkerW sibling.
        // Reparenting via SetParent(hwnd, progman) traps widgets behind SHELLDLL_DefView and blocks mouse drag/clicks,
        // so return false to fall back cleanly to HWND_BOTTOM Desktop Layer.
        return false;
      }

      let worker = 0;
      let targetWorker = 0;
      for (let i = 0; i < 64; i++) {
        worker = api.FindWindowExW(0, worker, 'WorkerW', null);
        if (!worker) break;
        const defView = api.FindWindowExW(worker, 0, 'SHELLDLL_DefView', null);
        if (defView) {
          targetWorker = api.FindWindowExW(0, worker, 'WorkerW', null);
          break;
        }
      }
      if (targetWorker) {
        api.SetParent(hwnd, targetWorker);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  private detachFromDesktopWorker(hwnd: number): void {
    const api = this.ensureInit();
    if (!api) return;
    try {
      api.SetParent(hwnd, 0);
    } catch {
      // ignore
    }
  }

  getForegroundApp(): ForegroundAppInfo | null {
    const api = this.ensureInit();
    if (!api) return null;
    try {
      const hwnd = api.GetForegroundWindow();
      if (!hwnd) return null;

      const pidOut: [number] = [0];
      api.GetWindowThreadProcessId(hwnd, pidOut);
      const pid = pidOut[0];
      if (!pid) return null;

      const titleBuf = Buffer.alloc(512 * 2);
      const titleLen = api.GetWindowTextW(hwnd, titleBuf, 512);
      const windowTitle = titleLen > 0 ? titleBuf.toString('utf16le', 0, titleLen * 2) : '';

      let exePath = '';
      let appName = '';
      const hProc = api.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
      if (hProc) {
        try {
          const pathBuf = Buffer.alloc(1024 * 2);
          const sizeInOut: [number] = [1024];
          if (api.QueryFullProcessImageNameW(hProc, 0, pathBuf, sizeInOut)) {
            exePath = pathBuf.toString('utf16le', 0, sizeInOut[0] * 2);
            appName = path.basename(exePath);
          }
        } finally {
          api.CloseHandle(hProc);
        }
      }

      if (!appName) return null;
      return { appName, exePath, windowTitle, pid };
    } catch {
      return null;
    }
  }

  isLeftMouseButtonDown(): boolean {
    const api = this.ensureInit();
    if (!api) return false;
    try {
      const swapped = api.GetSystemMetrics(23) !== 0; // SM_SWAPBUTTON
      const vKey = swapped ? 0x02 : 0x01;
      return (api.GetAsyncKeyState(vKey) & 0x8000) !== 0;
    } catch {
      return false;
    }
  }

  getIdleSeconds(): number {
    const api = this.ensureInit();
    if (!api) return 0;
    try {
      const lii = { cbSize: 8, dwTime: 0 };
      if (!api.GetLastInputInfo(lii)) return 0;
      const tick64 = api.GetTickCount64();
      const tick32 = tick64 % 0x100000000;
      const diffMs = tick32 >= lii.dwTime ? tick32 - lii.dwTime : 0x100000000 - lii.dwTime + tick32;
      return Math.max(0, Math.floor(diffMs / 1000));
    } catch {
      return 0;
    }
  }

  getCpuUsagePercent(): number {
    const api = this.ensureInit();
    if (!api) {
      return 0;
    }
    try {
      const idle = { dwLowDateTime: 0, dwHighDateTime: 0 };
      const kernel = { dwLowDateTime: 0, dwHighDateTime: 0 };
      const user = { dwLowDateTime: 0, dwHighDateTime: 0 };
      if (!api.GetSystemTimes(idle, kernel, user)) return 0;

      const toBig = (ft: { dwLowDateTime: number; dwHighDateTime: number }) =>
        (BigInt(ft.dwHighDateTime >>> 0) << 32n) | BigInt(ft.dwLowDateTime >>> 0);

      const curIdle = toBig(idle);
      const curKernel = toBig(kernel);
      const curUser = toBig(user);

      if (this.prevCpuKernel === 0n && this.prevCpuUser === 0n) {
        this.prevCpuIdle = curIdle;
        this.prevCpuKernel = curKernel;
        this.prevCpuUser = curUser;
        return 0;
      }

      const dIdle = curIdle - this.prevCpuIdle;
      const dKernel = curKernel - this.prevCpuKernel;
      const dUser = curUser - this.prevCpuUser;

      this.prevCpuIdle = curIdle;
      this.prevCpuKernel = curKernel;
      this.prevCpuUser = curUser;

      const total = dKernel + dUser;
      if (total <= 0n) return 0;
      const busy = total - dIdle;
      const pct = Number((busy * 1000n) / total) / 10;
      return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
    } catch {
      return 0;
    }
  }

  getMemoryStats(): MemoryStats {
    const api = this.ensureInit();
    if (api) {
      try {
        const mem = {
          dwLength: 64,
          dwMemoryLoad: 0,
          ullTotalPhys: 0,
          ullAvailPhys: 0,
          ullTotalPageFile: 0,
          ullAvailPageFile: 0,
          ullTotalVirtual: 0,
          ullAvailVirtual: 0,
          ullAvailExtendedVirtual: 0,
        };
        if (api.GlobalMemoryStatusEx(mem)) {
          const totalBytes = Number(mem.ullTotalPhys);
          const availableBytes = Number(mem.ullAvailPhys);
          const usedBytes = Math.max(0, totalBytes - availableBytes);
          const usagePercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0;
          return { totalBytes, availableBytes, usedBytes, usagePercent };
        }
      } catch {
        // fallback below
      }
    }
    const totalBytes = os.totalmem();
    const availableBytes = os.freemem();
    const usedBytes = Math.max(0, totalBytes - availableBytes);
    return {
      totalBytes,
      availableBytes,
      usedBytes,
      usagePercent: totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 1000) / 10 : 0,
    };
  }

  getPowerStats(): PowerStats {
    const api = this.ensureInit();
    if (!api) return { hasBattery: false, batteryPercent: null, isCharging: null };
    try {
      const pwr = {
        ACLineStatus: 255,
        BatteryFlag: 0,
        BatteryLifePercent: 255,
        SystemStatusFlag: 0,
        BatteryLifeTime: 0,
        BatteryFullLifeTime: 0,
      };
      if (!api.GetSystemPowerStatus(pwr)) {
        return { hasBattery: false, batteryPercent: null, isCharging: null };
      }
      const noBattery = (pwr.BatteryFlag & 128) !== 0 || pwr.BatteryLifePercent === 255;
      if (noBattery) {
        return { hasBattery: false, batteryPercent: null, isCharging: null };
      }
      return {
        hasBattery: true,
        batteryPercent: Math.min(100, Math.max(0, pwr.BatteryLifePercent)),
        isCharging: pwr.ACLineStatus === 1 || (pwr.BatteryFlag & 8) !== 0,
      };
    } catch {
      return { hasBattery: false, batteryPercent: null, isCharging: null };
    }
  }

  getDiskStats(): DiskStats[] {
    const api = this.ensureInit();
    if (!api) return [];
    try {
      const buf = Buffer.alloc(512 * 2);
      const len = api.GetLogicalDriveStringsW(512, buf);
      if (!len) return [];
      const raw = buf.toString('utf16le', 0, len * 2);
      const drives = raw.split('\0').filter((d) => d.length >= 2);
      const disks: DiskStats[] = [];

      for (const drive of drives) {
        if (api.GetDriveTypeW(drive) !== DRIVE_FIXED) continue;
        const freeCaller: [number] = [0];
        const totalBytes: [number] = [0];
        const totalFree: [number] = [0];
        if (api.GetDiskFreeSpaceExW(drive, freeCaller, totalBytes, totalFree)) {
          const total = Number(totalBytes[0]);
          const free = Number(totalFree[0]);
          const usedPct = total > 0 ? Math.round(((total - free) / total) * 1000) / 10 : 0;
          disks.push({
            drive: drive.replace(/\\$/, ''),
            totalBytes: total,
            freeBytes: free,
            usedPercent: usedPct,
          });
        }
      }
      return disks;
    } catch {
      return [];
    }
  }

  getUptimeSec(): number {
    const api = this.ensureInit();
    if (api) {
      try {
        return Math.floor(Number(api.GetTickCount64()) / 1000);
      } catch {
        // fallback
      }
    }
    return Math.floor(os.uptime());
  }
}

export const win32Bridge = new Win32Bridge();
