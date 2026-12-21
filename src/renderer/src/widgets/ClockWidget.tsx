import React, { useEffect, useState } from 'react';
import { Sunrise, Sunset } from 'lucide-react';
import { WeatherData, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { useWidgetAction } from '../hooks/useWidgetAction';

interface ClockConfig {
  format24h?: boolean;
  showSeconds?: boolean;
  showAnalogue?: boolean;
  primaryTimezone?: string;
  worldTimezones?: string[];
}

const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Singapore',
];

function formatInTz(date: Date, tz: string, opts: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: tz }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-US', opts).format(date);
  }
}

export const ClockWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const cfg = (widget.config ?? {}) as ClockConfig;
  const format24h = cfg.format24h ?? true;
  const showSeconds = cfg.showSeconds ?? false;
  const showAnalogue = cfg.showAnalogue ?? false;
  const primaryTz = cfg.primaryTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  const worldTzs = cfg.worldTimezones ?? ['UTC', 'America/New_York', 'Europe/London'];

  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const [now, setNow] = useState(() => new Date());
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [draftTz, setDraftTz] = useState(primaryTz);
  const [tzSavedToast, setTzSavedToast] = useState(false);

  useEffect(() => {
    setDraftTz(primaryTz);
  }, [primaryTz]);

  useWidgetAction(widget.id, (action) => {
    if (action === 'clock:toggle-tz') {
      setDraftTz(primaryTz);
      setShowConfig((v) => !v);
    }
  });

  useEffect(() => {
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const clearTimers = () => {
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const scheduleTick = () => {
      clearTimers();
      if (document.hidden) return;
      if (showSeconds || showAnalogue) {
        intervalId = setInterval(() => setNow(new Date()), 1000);
      } else {
        // Align wakeups strictly to exact minute rollovers instead of 10s polling
        const msIntoMinute = Date.now() % 60_000;
        const delayMs = 60_000 - msIntoMinute + 25;
        timeoutId = setTimeout(() => {
          setNow(new Date());
          scheduleTick();
        }, delayMs);
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        clearTimers();
      } else {
        setNow(new Date());
        scheduleTick();
      }
    };

    scheduleTick();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearTimers();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [showSeconds, showAnalogue]);

  useEffect(() => {
    void window.deskspace.weather.get(false).then(setWeather).catch(() => null);
  }, []);

  const timeStr = formatInTz(now, primaryTz, {
    hour: '2-digit',
    minute: '2-digit',
    second: showSeconds ? '2-digit' : undefined,
    hour12: !format24h,
  });

  const weekdayStr = formatInTz(now, primaryTz, { weekday: 'long' });
  const dateStr = formatInTz(now, primaryTz, { day: 'numeric', month: 'long', year: 'numeric' });

  const localParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: primaryTz,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    hour12: false,
  })
    .formatToParts(now)
    .reduce<Record<string, number>>((acc, p) => {
      if (p.type !== 'literal') acc[p.type] = Number(p.value);
      return acc;
    }, {});

  const hrs = (localParts.hour ?? now.getHours()) % 12;
  const mins = localParts.minute ?? now.getMinutes();
  const secs = localParts.second ?? now.getSeconds();
  const secDeg = secs * 6;
  const minDeg = mins * 6 + secs * 0.1;
  const hrDeg = hrs * 30 + mins * 0.5;

  const containerW = width || Math.max(180, widget.width - 28);
  const containerH = height || Math.max(110, widget.height - 28);
  const showWorldFooter = widget.layoutVariant === 'expanded' && containerH >= 245 && !showConfig;
  const showSunFooter =
    containerH >= 220 && Boolean(weather?.sunriseIso && weather?.sunsetIso) && !showConfig;
  const footerReserve = (showWorldFooter ? 52 : 0) + (showSunFooter ? 24 : 0) + (showConfig ? 36 : 0);
  const rowH = Math.max(82, containerH - footerReserve);
  const gapPx = containerW < 240 ? 8 : 12;
  const isPortraitStack = showAnalogue && containerW < 235 && containerH >= 200;
  const dialSize = showAnalogue
    ? isPortraitStack
      ? Math.max(54, Math.min(Math.floor(rowH * 0.44), Math.floor(containerW * 0.56), 124))
      : Math.max(54, Math.min(Math.floor(rowH * 0.88), Math.floor(containerW * 0.45), 184))
    : 0;
  const textAvailW = showAnalogue && !isPortraitStack ? Math.max(76, containerW - dialSize - gapPx) : containerW;
  const charFactor = showSeconds || !format24h ? 4.85 : 3.25;
  const timeFontPx = Math.round(
    Math.max(
      20,
      Math.min(
        58,
        textAvailW / charFactor,
        rowH * (isPortraitStack ? 0.23 : showAnalogue ? 0.38 : 0.46)
      )
    )
  );
  const compactMeta = containerW < 240 || rowH < 115;

  return (
    <div ref={ref} className="flex h-full min-w-0 flex-col justify-between overflow-hidden">
      <div
        className={`flex min-h-0 flex-1 ${
          isPortraitStack ? 'flex-col items-start justify-center' : 'items-center justify-between'
        }`}
        style={{ gap: `${gapPx}px` }}
      >
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="ds-widget-title truncate">
            {weekdayStr}
          </div>
          <div
            style={{ fontSize: `${timeFontPx}px` }}
            className="mt-1 truncate font-medium tracking-[-0.04em] tabular-nums leading-none"
          >
            {timeStr}
          </div>
          <div
            className={`mt-1.5 font-medium leading-tight text-[var(--ds-text-secondary)] ${
              compactMeta ? 'text-[13px]' : 'text-sm'
            }`}
          >
            {dateStr}
          </div>
        </div>

        {showAnalogue && (
          <svg
            viewBox="0 0 100 100"
            style={{ width: `${dialSize}px`, height: `${dialSize}px` }}
            className="shrink-0 drop-shadow-sm"
          >
            <circle
              cx="50"
              cy="50"
              r="47"
              fill="rgba(255,255,255,0.04)"
              stroke="currentColor"
              strokeOpacity="0.88"
              strokeWidth="2.1"
            />
            {[...Array(12)].map((_, i) => (
              <line
                key={i}
                x1="50"
                y1="6.5"
                x2="50"
                y2="11.5"
                stroke="currentColor"
                strokeOpacity="0.92"
                strokeWidth="2.1"
                transform={`rotate(${i * 30} 50 50)`}
              />
            ))}
            <line
              x1="50"
              y1="60"
              x2="50"
              y2="25"
              stroke="currentColor"
              strokeWidth="3.4"
              transform={`rotate(${hrDeg} 50 50)`}
            />
            <line
              x1="50"
              y1="60"
              x2="50"
              y2="14"
              stroke="currentColor"
              strokeWidth="2.8"
              transform={`rotate(${minDeg} 50 50)`}
            />
            <line
              x1="50"
              y1="64"
              x2="50"
              y2="14"
              stroke="var(--ds-accent)"
              strokeWidth="1.25"
              transform={`rotate(${secDeg} 50 50)`}
            />
            <circle cx="50" cy="50" r="2.3" fill="var(--ds-accent)" />
          </svg>
        )}
      </div>

      {showConfig && (
        <div className="mt-2 flex items-center gap-1.5">
          <select
            value={draftTz}
            style={{ colorScheme: 'dark' }}
            onChange={(e) => setDraftTz(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-2 py-1 text-xs outline-none"
          >
            {TIMEZONE_OPTIONS.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={async () => {
              await window.deskspace.widgets.update({
                id: widget.id,
                config: { ...widget.config, primaryTimezone: draftTz },
              });
              setShowConfig(false);
              setTzSavedToast(true);
              setTimeout(() => setTzSavedToast(false), 2500);
            }}
            className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[12px] font-semibold text-zinc-950 transition hover:bg-zinc-200"
          >
            Save
          </button>
        </div>
      )}

      {tzSavedToast && (
        <div className="mt-1 rounded-md bg-[var(--ds-accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--ds-text-primary)]">
          Timezone saved
        </div>
      )}

      {showSunFooter && weather?.sunriseIso && weather?.sunsetIso && (
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--ds-text-secondary)]">
          <span className="flex shrink-0 items-center gap-1 opacity-85">
            <Sunrise className="h-3.5 w-3.5 text-[var(--ds-accent)]" />
            {new Date(weather.sunriseIso).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}
            <Sunset className="ml-1.5 h-3.5 w-3.5 text-[var(--ds-accent)] opacity-75" />
            {new Date(weather.sunsetIso).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })}
          </span>
        </div>
      )}

      {showWorldFooter && (
        <div className="mt-2 grid grid-cols-3 gap-2 border-t border-white/10 pt-2">
          {worldTzs.map((tz) => (
            <div key={tz} className="min-w-0">
              <div className="truncate text-[13px] text-[var(--ds-text-secondary)]">
                {tz.split('/').pop()?.replace(/_/g, ' ')}
              </div>
              <div className="text-xs font-semibold tabular-nums">
                {formatInTz(now, tz, { hour: '2-digit', minute: '2-digit', hour12: !format24h })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
