import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SettingsRepository } from '../db/repositories/settingsRepo';

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToHex(hDeg: number, s: number, l: number): string {
  const h = ((hDeg % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (h < 60) {
    rn = c;
    gn = x;
  } else if (h < 120) {
    rn = x;
    gn = c;
  } else if (h < 180) {
    gn = c;
    bn = x;
  } else if (h < 240) {
    gn = x;
    bn = c;
  } else if (h < 300) {
    rn = x;
    bn = c;
  } else {
    rn = c;
    bn = x;
  }
  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(rn)}${toHex(gn)}${toHex(bn)}`.toUpperCase();
}

export function extractHarmonicAccentFromBgra(bitmap: Buffer, pixelCount: number): string {
  if (pixelCount <= 0 || bitmap.length < pixelCount * 4) return '#E4E4E7';

  const BINS = 24;
  const binWeight = new Float64Array(BINS);
  const binSin = new Float64Array(BINS);
  const binCos = new Float64Array(BINS);
  const binSat = new Float64Array(BINS);

  let totalWeight = 0;
  let chromaticWeight = 0;

  for (let i = 0; i < pixelCount; i++) {
    const offset = i * 4;
    const b = bitmap[offset];
    const g = bitmap[offset + 1];
    const r = bitmap[offset + 2];
    const a = bitmap[offset + 3];
    if (a < 128) continue;

    const [h, s, l] = rgbToHsl(r, g, b);
    const lumaFactor = l > 0.08 && l < 0.92 ? 1.0 : 0.2;
    const satFactor = s >= 0.14 ? 0.35 + s * 1.65 : 0.04;
    const w = lumaFactor * satFactor;
    totalWeight += w;

    if (s >= 0.12 && l > 0.06 && l < 0.94) {
      chromaticWeight += w;
      const bin = Math.min(BINS - 1, Math.floor((h / 360) * BINS));
      const rad = (h * Math.PI) / 180;
      binWeight[bin] += w;
      binSin[bin] += Math.sin(rad) * w;
      binCos[bin] += Math.cos(rad) * w;
      binSat[bin] += s * w;
    }
  }

  // Monochrome or mostly grayscale wallpaper -> crisp neutral frosted silver
  if (totalWeight <= 0 || chromaticWeight / totalWeight < 0.12) {
    return '#E4E4E7';
  }

  // Smooth bin scoring with immediate neighbors (+/- 15 deg) to locate dominant hue family
  let bestBin = 0;
  let bestScore = -1;
  for (let b = 0; b < BINS; b++) {
    const prev = (b - 1 + BINS) % BINS;
    const next = (b + 1) % BINS;
    const score = binWeight[b] + 0.55 * (binWeight[prev] + binWeight[next]);
    if (score > bestScore) {
      bestScore = score;
      bestBin = b;
    }
  }

  const prev = (bestBin - 1 + BINS) % BINS;
  const next = (bestBin + 1) % BINS;
  const sinSum = binSin[prev] + binSin[bestBin] + binSin[next];
  const cosSum = binCos[prev] + binCos[bestBin] + binCos[next];
  const wSum = binWeight[prev] + binWeight[bestBin] + binWeight[next];
  if (wSum <= 0) return '#E4E4E7';

  const avgH = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
  const avgS = (binSat[prev] + binSat[bestBin] + binSat[next]) / wSum;

  // Keep saturation muted/tasteful and lightness high enough for clean glassmorphism contrast
  const tunedS = Math.max(0.28, Math.min(0.56, avgS * 0.78));
  const tunedL = 0.76 - (tunedS - 0.28) * 0.14;
  return hslToHex(avgH, tunedS, tunedL);
}

export class WallpaperAccentService {
  private watcher: fs.FSWatcher | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private debounceTimer: NodeJS.Timeout | null = null;
  private lastSignature = '';
  private isPaused = false;

  constructor(
    private readonly settingsRepo: SettingsRepository,
    private readonly onAccentUpdated: (accentHex: string) => void
  ) {}

  private resolveWallpaperFile(): string | null {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const transcoded = path.join(appData, 'Microsoft', 'Windows', 'Themes', 'TranscodedWallpaper');
    if (fs.existsSync(transcoded)) {
      return transcoded;
    }
    if (process.platform === 'win32') {
      try {
        const out = execFileSync(
          'reg',
          ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'],
          { encoding: 'utf8', windowsHide: true, timeout: 1500 }
        );
        const match = out.match(/WallPaper\s+REG_SZ\s+(.+)/i);
        const regPath = match?.[1]?.trim();
        if (regPath && fs.existsSync(regPath)) {
          return regPath;
        }
      } catch {
        // ignore registry read error
      }
    }
    return null;
  }

  private sampleFile(filePath: string): { accent: string; signature: string } | null {
    try {
      const stat = fs.statSync(filePath);
      const signature = `${filePath}:${stat.size}:${Math.round(stat.mtimeMs)}`;
      const buf = fs.readFileSync(filePath);
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { nativeImage } = require('electron') as typeof import('electron');
      const img = nativeImage.createFromBuffer(buf);
      if (img.isEmpty()) return null;
      const resized = img.resize({ width: 36, height: 24, quality: 'good' });
      const size = resized.getSize();
      const bitmap = resized.toBitmap();
      const accent = extractHarmonicAccentFromBgra(bitmap, size.width * size.height);
      return { accent, signature };
    } catch {
      return null;
    }
  }

  syncNow(force = false): string | null {
    const filePath = this.resolveWallpaperFile();
    if (!filePath) return null;

    if (!force) {
      try {
        const stat = fs.statSync(filePath);
        const sig = `${filePath}:${stat.size}:${Math.round(stat.mtimeMs)}`;
        if (sig === this.lastSignature) {
          return this.settingsRepo.get().accentColor;
        }
      } catch {
        return null;
      }
    }

    const sampled = this.sampleFile(filePath);
    if (!sampled) return null;

    this.lastSignature = sampled.signature;
    const current = this.settingsRepo.get();
    if (current.accentColor.toUpperCase() !== sampled.accent) {
      this.settingsRepo.update({ accentColor: sampled.accent });
      this.onAccentUpdated(sampled.accent);
    }
    return sampled.accent;
  }

  start(): void {
    this.syncNow(true);

    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const themesDir = path.join(appData, 'Microsoft', 'Windows', 'Themes');
    if (fs.existsSync(themesDir)) {
      try {
        this.watcher = fs.watch(themesDir, (_event, filename) => {
          if (!filename || filename.toLowerCase().includes('transcodedwallpaper')) {
            if (this.debounceTimer) clearTimeout(this.debounceTimer);
            this.debounceTimer = setTimeout(() => {
              this.syncNow(false);
            }, 450);
          }
        });
        this.watcher.on('error', () => {
          // ignore watcher errors; lightweight poll fallback remains active
        });
      } catch {
        // ignore watcher failure
      }
    }

    this.resetPollTimer();
  }

  private getPollIntervalMs(): number {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { powerMonitor } = require('electron') as typeof import('electron');
      return powerMonitor.isOnBatteryPower() ? 120_000 : 60_000;
    } catch {
      return 60_000;
    }
  }

  private resetPollTimer(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.isPaused) return;
    // Lightweight stat-only check catches slideshow / Spotlight wallpaper updates reliably
    this.pollTimer = setInterval(() => {
      if (!this.isPaused) this.syncNow(false);
    }, this.getPollIntervalMs());
  }

  setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      if (this.pollTimer) {
        clearInterval(this.pollTimer);
        this.pollTimer = null;
      }
    } else {
      this.resetPollTimer();
    }
  }

  refreshPowerPolicy(): void {
    this.resetPollTimer();
  }

  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch {
        // ignore
      }
      this.watcher = null;
    }
  }
}
