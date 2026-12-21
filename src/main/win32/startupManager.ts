import { app } from 'electron';
import { execFile } from 'node:child_process';

const STARTUP_TASK_NAME = 'DESKSPACE AutoStart';

function escapeSingleQuotedPs(value: string): string {
  return value.replace(/'/g, "''");
}

/**
 * Configures zero-delay Windows startup via a current-user Task Scheduler LogonTrigger
 * (bypasses Explorer's HKCU\Run startup delay throttle without requiring admin elevation),
 * falling back to Electron's Run key only if Task Scheduler registration fails.
 */
export function syncWindowsStartup(enabled: boolean): void {
  if (!app.isPackaged || process.platform !== 'win32') return;

  const exePath = process.execPath;

  if (!enabled) {
    app.setLoginItemSettings({ openAtLogin: false });
    const script = `Unregister-ScheduledTask -TaskName '${STARTUP_TASK_NAME}' -Confirm:$false -ErrorAction SilentlyContinue`;
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
      { windowsHide: true, timeout: 8000 },
      () => {
        // ignore cleanup errors
      }
    );
    return;
  }

  const escapedExe = escapeSingleQuotedPs(exePath);
  const script = [
    `$act = New-ScheduledTaskAction -Execute '${escapedExe}' -Argument '--startup'`,
    `$trg = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME`,
    `$set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew`,
    `Register-ScheduledTask -TaskName '${STARTUP_TASK_NAME}' -Action $act -Trigger $trg -Settings $set -Force | Out-Null`,
  ].join('; ');

  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', script],
    { windowsHide: true, timeout: 10000 },
    (err) => {
      if (err) {
        console.warn('[DESKSPACE Startup] Task Scheduler setup failed, falling back to Run key:', err.message);
        app.setLoginItemSettings({ openAtLogin: true, args: ['--startup'] });
      } else {
        // Disable HKCU\Run duplicate so DESKSPACE does not launch twice at login
        app.setLoginItemSettings({ openAtLogin: false });
      }
    }
  );
}
