import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { SystemStats } from '@shared/types';
import { win32Bridge } from '../win32/win32Bridge';

const execFileAsync = promisify(execFile);

export class SystemMonitorService {
  private timer: NodeJS.Timeout | null = null;
  private latest: SystemStats;
  private prevRxBytes = 0;
  private prevTxBytes = 0;
  private prevNetSampleAt = 0;
  private netSampling = false;

  constructor(private readonly onStats: (stats: SystemStats) => void) {
    this.latest = this.collectSyncMetrics(0, 0);
  }

  start(intervalMs = 2500): void {
    this.stop();
    const safeMs = Math.max(1000, Math.min(30000, intervalMs));
    // Prime CPU delta
    win32Bridge.getCpuUsagePercent();
    void this.sample();
    this.timer = setInterval(() => {
      void this.sample();
    }, safeMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getLatest(): SystemStats {
    return this.latest;
  }

  private collectSyncMetrics(rxRate: number, txRate: number): SystemStats {
    const cpuUsagePercent = win32Bridge.getCpuUsagePercent();
    const mem = win32Bridge.getMemoryStats();
    const pwr = win32Bridge.getPowerStats();
    const disks = win32Bridge.getDiskStats();
    const uptimeSec = win32Bridge.getUptimeSec();

    return {
      cpuUsagePercent,
      ramTotalBytes: mem.totalBytes,
      ramUsedBytes: mem.usedBytes,
      ramAvailableBytes: mem.availableBytes,
      ramUsagePercent: mem.usagePercent,
      disks,
      networkRxBytesPerSec: rxRate,
      networkTxBytesPerSec: txRate,
      batteryPercent: pwr.batteryPercent,
      isCharging: pwr.isCharging,
      hasBattery: pwr.hasBattery,
      uptimeSec,
      sampledAt: Date.now(),
    };
  }

  private async readWindowsNetCounters(): Promise<{ rx: number; tx: number }> {
    if (process.platform !== 'win32') return { rx: 0, tx: 0 };
    try {
      // Uses Windows netstat -e (fast native Windows binary, <20ms, zero PowerShell overhead)
      const { stdout } = await execFileAsync('netstat.exe', ['-e'], { timeout: 2000, windowsHide: true });
      const line = stdout
        .split(/\r?\n/)
        .find((l) => l.trim().toLowerCase().startsWith('bytes'));
      if (!line) return { rx: 0, tx: 0 };
      const nums = line.trim().split(/\s+/).slice(1).map(Number);
      if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1])) {
        return { rx: nums[0], tx: nums[1] };
      }
    } catch {
      // ignore transient errors
    }
    return { rx: 0, tx: 0 };
  }

  async sample(): Promise<SystemStats> {
    let rxRate = this.latest.networkRxBytesPerSec;
    let txRate = this.latest.networkTxBytesPerSec;

    if (!this.netSampling) {
      this.netSampling = true;
      try {
        const now = Date.now();
        const { rx, tx } = await this.readWindowsNetCounters();
        if (this.prevNetSampleAt > 0 && rx >= this.prevRxBytes && tx >= this.prevTxBytes) {
          const dtSec = Math.max(0.5, (now - this.prevNetSampleAt) / 1000);
          rxRate = Math.round((rx - this.prevRxBytes) / dtSec);
          txRate = Math.round((tx - this.prevTxBytes) / dtSec);
        } else {
          rxRate = 0;
          txRate = 0;
        }
        this.prevRxBytes = rx;
        this.prevTxBytes = tx;
        this.prevNetSampleAt = now;
      } finally {
        this.netSampling = false;
      }
    }

    this.latest = this.collectSyncMetrics(rxRate, txRate);
    // If Win32 CPU returned 0 on non-win32, fallback gently
    if (process.platform !== 'win32') {
      const load = os.loadavg()[0] ?? 0;
      this.latest.cpuUsagePercent = Math.min(100, Math.round((load / os.cpus().length) * 1000) / 10);
    }
    this.onStats(this.latest);
    return this.latest;
  }
}
