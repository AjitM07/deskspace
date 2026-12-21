import { useEffect, useState } from 'react';
import { AppSettings, isWidgetTheme, ThemeMode, WidgetTheme } from '@shared/types';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [228, 228, 231];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function adaptAccentForThemeMode(hex: string, themeMode: ThemeMode): string {
  const [r, g, b] = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }

  // Convert pastel dark-mode wallpaper accent into deep crisp ink for light mode
  const targetL = themeMode === 'light' ? Math.min(0.42, Math.max(0.28, l * 0.48)) : Math.max(0.68, l);
  const targetS = s < 0.08 ? 0 : Math.min(0.58, Math.max(0.26, s));

  const c = (1 - Math.abs(2 * targetL - 1)) * targetS;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = targetL - c / 2;
  let rr = 0;
  let gg = 0;
  let bb = 0;
  if (h < 60) {
    rr = c;
    gg = x;
  } else if (h < 120) {
    rr = x;
    gg = c;
  } else if (h < 180) {
    gg = c;
    bb = x;
  } else if (h < 240) {
    gg = x;
    bb = c;
  } else if (h < 300) {
    rr = x;
    bb = c;
  } else {
    rr = c;
    bb = x;
  }
  return rgbToHex((rr + m) * 255, (gg + m) * 255, (bb + m) * 255);
}

function getContrastFg(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 148 ? '#090B10' : '#FFFFFF';
}

function computeDynamicThemeVars(
  theme: WidgetTheme,
  themeMode: ThemeMode,
  rawOpacity: number,
  blurPx: number,
  accentRgb: [number, number, number]
) {
  const [ar, ag, ab] = accentRgb;
  const isLight = themeMode === 'light';
  const modeScale = themeMode === 'transparent' ? 0.55 : 1;
  const o = Math.max(0.03, Math.min(0.95, rawOpacity * modeScale));
  const b = Math.max(0, Math.min(1, blurPx / 32));
  const blurHaze = b * 0.14;

  switch (theme) {
    case 'frosted-glass': {
      if (isLight) {
        return {
          bg: `linear-gradient(155deg, rgba(255, 255, 255, ${Math.min(0.96, 0.14 + o * 0.78 + blurHaze * 0.4).toFixed(3)}) 0%, rgba(241, 245, 249, ${Math.min(0.92, 0.08 + o * 0.68 + blurHaze * 0.4).toFixed(3)}) 100%)`,
          cardBg: `rgba(255, 255, 255, ${Math.min(0.82, 0.16 + o * 0.52).toFixed(3)})`,
          cardBorder: 'rgba(15, 23, 42, 0.08)',
          shadow: `inset 0 2px 1px rgba(255, 255, 255, 0.92), inset 1.5px 0 0 rgba(255, 255, 255, 0.65), inset 0 -3px 4px rgba(15, 23, 42, 0.14), inset -1.5px 0 0 rgba(15, 23, 42, 0.08), inset 0 0 0 1px rgba(255, 255, 255, ${(0.35 + o * 0.4).toFixed(2)})`,
          cardShadow: '0 4px 10px -2px rgba(15, 23, 42, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 0 rgba(15, 23, 42, 0.08)',
        };
      }
      return {
        bg: `linear-gradient(155deg, rgba(244, 248, 255, ${Math.min(0.75, 0.05 + o * 0.54 + blurHaze * 0.6).toFixed(3)}) 0%, rgba(218, 228, 245, ${Math.min(0.58, 0.02 + o * 0.34 + blurHaze * 0.5).toFixed(3)}) 52%, rgba(232, 240, 252, ${Math.min(0.68, 0.04 + o * 0.46 + blurHaze * 0.5).toFixed(3)}) 100%)`,
        cardBg: `rgba(255, 255, 255, ${Math.min(0.32, 0.04 + o * 0.24).toFixed(3)})`,
        cardBorder: `rgba(255, 255, 255, ${Math.min(0.38, 0.14 + o * 0.24).toFixed(3)})`,
        shadow: `inset 0 2px 1px rgba(255, 255, 255, ${(0.45 + o * 0.40).toFixed(2)}), inset 1.5px 0 0 rgba(255, 255, 255, 0.32), inset 0 8px 18px -6px rgba(255, 255, 255, 0.24), inset 0 -3px 3px rgba(0, 0, 0, 0.36), inset -1.5px 0 0 rgba(0, 0, 0, 0.24), inset 0 -10px 22px -8px rgba(0, 0, 0, 0.28)`,
        cardShadow: '0 4px 10px -2px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.35), inset 0 -1px 0 rgba(0, 0, 0, 0.20)',
      };
    }

    case 'monochrome-minimal': {
      const topA = Math.min(0.98, 0.08 + o * 0.94);
      const botA = Math.min(0.99, 0.12 + o * 0.92);
      if (isLight) {
        return {
          bg: `linear-gradient(180deg, rgba(250, 250, 250, ${topA.toFixed(3)}) 0%, rgba(241, 242, 244, ${botA.toFixed(3)}) 100%)`,
          cardBg: `rgba(255, 255, 255, ${Math.min(0.96, 0.18 + o * 0.80).toFixed(3)})`,
          cardBorder: 'rgba(9, 9, 11, 0.10)',
          shadow: `inset 0 1.5px 0 rgba(255, 255, 255, 0.9), inset 0 -2px 2px rgba(9, 9, 11, 0.12), inset 0 0 0 1px rgba(9, 9, 11, ${(0.08 + o * 0.08).toFixed(2)})`,
          cardShadow: '0 3px 8px -2px rgba(9, 9, 11, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
        };
      }
      return {
        bg: `linear-gradient(180deg, rgba(22, 23, 27, ${topA.toFixed(3)}) 0%, rgba(9, 10, 12, ${botA.toFixed(3)}) 100%)`,
        cardBg: `rgba(26, 27, 32, ${Math.min(0.95, 0.12 + o * 0.84).toFixed(3)})`,
        cardBorder: `rgba(255, 255, 255, ${(0.08 + o * 0.06).toFixed(3)})`,
        shadow: `inset 0 1.5px 0 rgba(255, 255, 255, 0.22), inset 1px 0 0 rgba(255, 255, 255, 0.08), inset 0 -3px 2px rgba(0, 0, 0, 0.55), inset 0 0 0 1px rgba(255, 255, 255, ${(0.10 + o * 0.10).toFixed(2)})`,
        cardShadow: '0 4px 10px -2px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.10), inset 0 -1px 0 rgba(0, 0, 0, 0.45)',
      };
    }

    case 'liquid-glass': {
      return {
        bg: `linear-gradient(135deg, rgba(255, 255, 255, ${Math.min(0.62, 0.04 + o * 0.40 + blurHaze * 0.5).toFixed(3)}) 0%, rgba(255, 255, 255, ${Math.min(0.32, 0.01 + o * 0.14 + blurHaze * 0.4).toFixed(3)}) 38%, rgba(${ar}, ${ag}, ${ab}, ${Math.min(0.30, 0.015 + o * 0.18 + blurHaze * 0.4).toFixed(3)}) 70%, rgba(255, 255, 255, ${Math.min(0.55, 0.03 + o * 0.34 + blurHaze * 0.4).toFixed(3)}) 100%)`,
        cardBg: `rgba(255, 255, 255, ${Math.min(0.28, 0.04 + o * 0.18).toFixed(3)})`,
        cardBorder: `rgba(255, 255, 255, ${Math.min(0.38, 0.14 + o * 0.22).toFixed(3)})`,
        shadow: `inset 2px 2px 1px rgba(255, 255, 255, ${(0.42 + o * 0.42).toFixed(2)}), inset -2px -3px 2px rgba(0, 0, 0, 0.34), inset 0 16px 28px -10px rgba(255, 255, 255, ${(0.14 + o * 0.22).toFixed(2)}), inset 0 -16px 26px -10px rgba(${ar}, ${ag}, ${ab}, ${(0.08 + o * 0.14).toFixed(2)})`,
        cardShadow: '0 4px 12px -2px rgba(0, 0, 0, 0.25), inset 0 1.5px 0 rgba(255, 255, 255, 0.42), inset 0 -1px 0 rgba(0, 0, 0, 0.18)',
      };
    }

    case 'neumorphism': {
      const a1 = Math.min(0.98, 0.14 + o * 0.88);
      const a2 = Math.min(0.99, 0.18 + o * 0.86);
      if (isLight) {
        return {
          bg: `linear-gradient(145deg, rgba(235, 238, 245, ${a1.toFixed(3)}) 0%, rgba(221, 227, 237, ${a2.toFixed(3)}) 100%)`,
          cardBg: `rgba(228, 233, 242, ${Math.min(0.98, 0.20 + o * 0.80).toFixed(3)})`,
          cardBorder: 'rgba(255, 255, 255, 0.42)',
          shadow: `inset 3px 3px 7px rgba(255, 255, 255, 0.92), inset -4px -4px 9px rgba(148, 163, 184, ${(0.28 + o * 0.32).toFixed(2)}), inset 0 0 0 1px rgba(255, 255, 255, 0.35)`,
          cardShadow: `5px 5px 11px rgba(148, 163, 184, ${(0.24 + o * 0.30).toFixed(2)}), -5px -5px 11px rgba(255, 255, 255, ${(0.50 + o * 0.45).toFixed(2)})`,
        };
      }
      return {
        bg: `linear-gradient(145deg, rgba(35, 39, 52, ${a1.toFixed(3)}) 0%, rgba(21, 24, 33, ${a2.toFixed(3)}) 100%)`,
        cardBg: `rgba(28, 32, 43, ${Math.min(0.96, 0.16 + o * 0.82).toFixed(3)})`,
        cardBorder: 'rgba(255, 255, 255, 0.045)',
        shadow: `inset 3px 3px 7px rgba(255, 255, 255, ${(0.06 + o * 0.08).toFixed(3)}), inset -4px -4px 10px rgba(0, 0, 0, ${(0.45 + o * 0.40).toFixed(2)}), inset 0 0 0 1px rgba(255, 255, 255, 0.05)`,
        cardShadow: `6px 6px 12px rgba(0, 0, 0, ${(0.36 + o * 0.32).toFixed(2)}), -4px -4px 10px rgba(255, 255, 255, ${(0.035 + o * 0.04).toFixed(3)}), inset 0 1px 0 rgba(255, 255, 255, 0.06)`,
      };
    }

    case 'crystal-glass': {
      return {
        bg: `linear-gradient(125deg, rgba(255, 255, 255, ${Math.min(0.55, 0.04 + o * 0.38 + blurHaze * 0.45).toFixed(3)}) 0%, rgba(${ar}, ${ag}, ${ab}, ${Math.min(0.22, 0.01 + o * 0.12 + blurHaze * 0.35).toFixed(3)}) 28%, rgba(255, 255, 255, ${Math.min(0.20, 0.005 + o * 0.08 + blurHaze * 0.35).toFixed(3)}) 56%, rgba(${ar}, ${ag}, ${ab}, ${Math.min(0.34, 0.02 + o * 0.22 + blurHaze * 0.4).toFixed(3)}) 100%)`,
        cardBg: `rgba(255, 255, 255, ${Math.min(0.24, 0.03 + o * 0.14).toFixed(3)})`,
        cardBorder: `rgba(255, 255, 255, ${Math.min(0.40, 0.16 + o * 0.24).toFixed(3)})`,
        shadow: `inset 0 2px 0 rgba(255, 255, 255, ${(0.55 + o * 0.40).toFixed(2)}), inset 1.5px 0 0 rgba(255, 255, 255, 0.36), inset -1.5px 0 0 rgba(${ar}, ${ag}, ${ab}, 0.24), inset 0 -3px 2px rgba(0, 0, 0, 0.34), inset 0 -1px 0 rgba(${ar}, ${ag}, ${ab}, ${(0.18 + o * 0.24).toFixed(2)})`,
        cardShadow: '0 4px 10px -2px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.40), inset 0 -1px 0 rgba(0, 0, 0, 0.18)',
      };
    }

    case 'dark-glass': {
      const a1 = Math.min(0.96, 0.06 + o * 0.92 + blurHaze * 0.25);
      const a2 = Math.min(0.98, 0.10 + o * 0.92 + blurHaze * 0.25);
      return {
        bg: `linear-gradient(160deg, rgba(18, 20, 28, ${a1.toFixed(3)}) 0%, rgba(7, 8, 12, ${a2.toFixed(3)}) 100%)`,
        cardBg: `rgba(255, 255, 255, ${Math.min(0.14, 0.02 + o * 0.06).toFixed(3)})`,
        cardBorder: 'rgba(255, 255, 255, 0.08)',
        shadow: `inset 0 1.5px 0 rgba(255, 255, 255, ${(0.18 + o * 0.12).toFixed(2)}), inset 1px 0 0 rgba(255, 255, 255, 0.08), inset 0 -3px 3px rgba(0, 0, 0, 0.58), inset -1px 0 0 rgba(0, 0, 0, 0.42)`,
        cardShadow: '0 4px 10px -2px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.10), inset 0 -1px 0 rgba(0, 0, 0, 0.35)',
      };
    }

    case 'dark-glassmorphism':
    default: {
      if (isLight) {
        return {
          bg: `linear-gradient(150deg, rgba(255, 255, 255, ${Math.min(0.92, 0.16 + o * 0.70 + blurHaze * 0.4).toFixed(3)}) 0%, rgba(226, 232, 240, ${Math.min(0.86, 0.10 + o * 0.56 + blurHaze * 0.4).toFixed(3)}) 100%)`,
          cardBg: `rgba(15, 23, 42, ${Math.min(0.12, 0.03 + o * 0.06).toFixed(3)})`,
          cardBorder: 'rgba(15, 23, 42, 0.08)',
          shadow: `inset 0 2px 1px rgba(255, 255, 255, 0.90), inset 1.5px 0 0 rgba(255, 255, 255, 0.55), inset 0 -3px 4px rgba(15, 23, 42, 0.14)`,
          cardShadow: '0 3px 8px -2px rgba(15, 23, 42, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.75)',
        };
      }
      return {
        bg: `linear-gradient(155deg, rgba(255, 255, 255, ${Math.min(0.32, 0.04 + o * 0.20 + blurHaze * 0.35).toFixed(3)}) 0%, rgba(22, 26, 44, ${Math.min(0.88, 0.05 + o * 0.74 + blurHaze * 0.35).toFixed(3)}) 48%, rgba(8, 10, 18, ${Math.min(0.94, 0.08 + o * 0.88 + blurHaze * 0.35).toFixed(3)}) 100%)`,
        cardBg: `rgba(255, 255, 255, ${Math.min(0.16, 0.03 + o * 0.11).toFixed(3)})`,
        cardBorder: 'rgba(255, 255, 255, 0.10)',
        shadow: `inset 0 2px 1px rgba(255, 255, 255, ${(0.28 + o * 0.32).toFixed(2)}), inset 1.5px 0 0 rgba(255, 255, 255, 0.16), inset 0 8px 18px -8px rgba(255, 255, 255, 0.16), inset 0 -3px 3px rgba(0, 0, 0, 0.48), inset -1.5px 0 0 rgba(0, 0, 0, 0.32), inset 0 -10px 22px -8px rgba(0, 0, 0, 0.35)`,
        cardShadow: '0 4px 10px -2px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.16), inset 0 -1px 0 rgba(0, 0, 0, 0.26)',
      };
    }
  }
}

export function applyThemeCssVars(
  settings: AppSettings,
  opacityOverride?: number | null,
  accentOverride?: string | null,
  widgetThemeOverride?: WidgetTheme | null
) {
  const root = document.documentElement;
  const activeWidgetTheme: WidgetTheme = isWidgetTheme(widgetThemeOverride)
    ? widgetThemeOverride
    : isWidgetTheme(settings.widgetTheme)
      ? settings.widgetTheme
      : 'dark-glassmorphism';

  const isMonochrome = activeWidgetTheme === 'monochrome-minimal';
  const rawAccent = accentOverride || settings.accentColor || '#E4E4E7';
  const accent = isMonochrome
    ? settings.themeMode === 'light'
      ? '#18181B'
      : '#E4E4E7'
    : adaptAccentForThemeMode(rawAccent, settings.themeMode);
  const [ar, ag, ab] = hexToRgb(accent);
  const accentFg = getContrastFg(accent);
  const opacity = opacityOverride ?? settings.glassOpacity ?? 0.28;
  const blur = 0;

  root.dataset.widgetTheme = activeWidgetTheme;
  root.dataset.blurActive = 'false';

  const radiusMap = {
    sharp: '14px',
    rounded: '24px',
    pill: '30px',
  } as const;

  const fontMap: Record<string, string> = {
    'google-sans':
      "'Google Sans', 'Plus Jakarta Sans Variable', 'DM Sans Variable', 'Segoe UI Variable', system-ui, sans-serif",
    inter:
      "'Google Sans', 'Plus Jakarta Sans Variable', 'DM Sans Variable', 'Segoe UI Variable', system-ui, sans-serif",
    geist:
      "'DM Sans Variable', 'Plus Jakarta Sans Variable', 'Segoe UI Variable Display', system-ui, sans-serif",
    jetbrains: "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace",
    system: "'Plus Jakarta Sans Variable', 'Segoe UI Variable', system-ui, sans-serif",
  };

  root.style.setProperty('--ds-accent', accent);
  root.style.setProperty('--ds-accent-fg', accentFg);
  root.style.setProperty('--ds-accent-soft', `rgba(${ar}, ${ag}, ${ab}, 0.22)`);
  root.style.setProperty('--ds-accent-muted', `rgba(${ar}, ${ag}, ${ab}, 0.52)`);
  root.style.setProperty('--ds-accent-border', `rgba(${ar}, ${ag}, ${ab}, 0.38)`);
  root.style.setProperty('--ds-radius', radiusMap[settings.cornerRadius] ?? '24px');
  root.style.setProperty('--ds-blur', `${blur}px`);
  root.style.setProperty('--ds-opacity', String(opacity));
  root.style.setProperty('--ds-font', fontMap[settings.fontPreset] ?? fontMap['google-sans']);

  const dynamicTheme = computeDynamicThemeVars(
    activeWidgetTheme,
    settings.themeMode,
    opacity,
    blur,
    [ar, ag, ab]
  );
  root.style.setProperty('--ds-theme-bg', dynamicTheme.bg);
  root.style.setProperty('--ds-theme-card-bg', dynamicTheme.cardBg);
  root.style.setProperty('--ds-theme-card-border', dynamicTheme.cardBorder);
  root.style.setProperty('--ds-theme-shadow', dynamicTheme.shadow);
  root.style.setProperty('--ds-theme-card-shadow', dynamicTheme.cardShadow);

  if (settings.themeMode === 'light') {
    root.classList.add('ds-light');
    root.style.setProperty('--ds-text-primary', '#0F172A');
    root.style.setProperty('--ds-text-secondary', 'rgba(15, 23, 42, 0.65)');
    const topA = Math.min(0.78, Math.max(0.35, opacity + 0.25));
    const botA = Math.min(0.62, Math.max(0.22, opacity + 0.08));
    root.style.setProperty(
      '--ds-surface-bg',
      `linear-gradient(155deg, rgba(255, 255, 255, ${topA}) 0%, rgba(244, 247, 252, ${botA}) 100%)`
    );
    root.style.setProperty('--ds-surface-secondary', 'rgba(15, 23, 42, 0.055)');
    root.style.setProperty('--ds-border', 'rgba(255, 255, 255, 0.68)');
    root.style.setProperty('--ds-specular', 'rgba(255, 255, 255, 0.88)');
  } else if (settings.themeMode === 'transparent') {
    root.classList.remove('ds-light');
    root.style.setProperty('--ds-text-primary', '#FFFFFF');
    root.style.setProperty('--ds-text-secondary', 'rgba(255, 255, 255, 0.72)');
    root.style.setProperty(
      '--ds-surface-bg',
      `linear-gradient(155deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.03) 55%, rgba(0, 0, 0, 0.12) 100%)`
    );
    root.style.setProperty('--ds-surface-secondary', 'rgba(255, 255, 255, 0.08)');
    root.style.setProperty('--ds-border', 'rgba(255, 255, 255, 0.24)');
    root.style.setProperty('--ds-specular', 'rgba(255, 255, 255, 0.36)');
  } else {
    root.classList.remove('ds-light');
    root.style.setProperty('--ds-text-primary', '#F8FAFC');
    root.style.setProperty('--ds-text-secondary', 'rgba(241, 245, 249, 0.68)');
    const tintAlpha = Math.min(0.65, Math.max(0.18, opacity * 0.65));
    root.style.setProperty(
      '--ds-surface-bg',
      `linear-gradient(155deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0.03) 50%, rgba(8, 11, 20, ${tintAlpha}) 100%)`
    );
    root.style.setProperty('--ds-surface-secondary', 'rgba(255, 255, 255, 0.075)');
    root.style.setProperty('--ds-border', 'rgba(255, 255, 255, 0.20)');
    root.style.setProperty('--ds-specular', 'rgba(255, 255, 255, 0.28)');
  }

  if (activeWidgetTheme === 'dark-glass') {
    root.style.setProperty('--ds-text-primary', '#F8FAFC');
    root.style.setProperty('--ds-text-secondary', 'rgba(241, 245, 249, 0.68)');
  } else if (activeWidgetTheme === 'monochrome-minimal') {
    if (settings.themeMode === 'light') {
      root.style.setProperty('--ds-text-primary', '#09090B');
      root.style.setProperty('--ds-text-secondary', 'rgba(24, 24, 27, 0.62)');
    } else {
      root.style.setProperty('--ds-text-primary', '#FAFAFA');
      root.style.setProperty('--ds-text-secondary', 'rgba(212, 212, 216, 0.68)');
    }
  }
}

export function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    void window.deskspace.settings.get().then((s) => {
      setSettings(s);
      applyThemeCssVars(s);
    });
    const unsubChange = window.deskspace.settings.onChange((s) => {
      setSettings(s);
      applyThemeCssVars(s);
    });
    const unsubPreview = window.deskspace.settings.onPreview((s) => {
      setSettings(s);
      applyThemeCssVars(s);
    });
    return () => {
      unsubChange();
      unsubPreview();
    };
  }, []);

  return settings;
}
