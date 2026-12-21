import React, { useEffect, useState } from 'react';
import { Cloud, CloudRain, Droplets, Sun, Wind } from 'lucide-react';
import { WeatherData, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { useWidgetAction } from '../hooks/useWidgetAction';

function WeatherGlyph({ code }: { code: number }) {
  if (code === 0) return <Sun className="h-8 w-8 text-[var(--ds-accent)]" />;
  if (code >= 51 && code <= 82) return <CloudRain className="h-8 w-8 text-[var(--ds-accent)]" />;
  return <Cloud className="h-8 w-8 text-[var(--ds-text-primary)] opacity-90" />;
}

export const WeatherWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async (force = false) => {
    try {
      const data = await window.deskspace.weather.get(force);
      setWeather(data);
    } finally {
      setLoading(false);
    }
  };

  useWidgetAction(widget.id, (action) => {
    if (action === 'weather:refresh') void load(true);
  });

  useEffect(() => {
    void load(false);
    const id = setInterval(() => void load(false), 30 * 60_000);
    return () => clearInterval(id);
  }, []);

  if (loading) return <div className="text-xs opacity-60">Fetching weather...</div>;

  if (!weather) {
    return (
      <div className="flex h-full items-center justify-center text-center text-xs text-[var(--ds-text-secondary)]">
        Offline · Right-click to refresh
      </div>
    );
  }

  const unitChar = weather.unit === 'fahrenheit' ? '°F' : '°';
  const containerW = width || Math.max(190, widget.width - 28);
  const containerH = height || Math.max(130, widget.height - 28);
  const showForecast = containerH >= 170 && weather.forecast.length > 0;
  const forecastCount = containerW < 235 ? 4 : 5;

  return (
    <div ref={ref} className="flex h-full min-w-0 flex-col justify-between gap-2 overflow-hidden text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="ds-widget-title truncate">
            {weather.locationName}
          </div>
          <div className="mt-1 text-[calc(clamp(1.75rem,14cqw,3.1rem)+2px)] font-light tracking-tight tabular-nums leading-none">
            {weather.temperature}
            {unitChar}
          </div>
          <div className="mt-1 truncate text-xs font-medium text-[var(--ds-text-secondary)]">{weather.conditionLabel}</div>
        </div>

        <div className={containerW < 230 ? 'scale-90' : containerW >= 360 ? 'scale-110' : ''}>
          <WeatherGlyph code={weather.conditionCode} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--ds-text-secondary)]">
        <span className="shrink-0">
          Feels {weather.feelsLike}
          {unitChar}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <Droplets className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-85" /> {weather.humidity}%
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <Wind className="h-3.5 w-3.5" /> {weather.windSpeedKmh} km/h
        </span>
      </div>

      {showForecast && (
        <div
          className={`grid gap-1 border-t border-white/10 pt-2 text-center text-[13px] ${
            forecastCount === 4 ? 'grid-cols-4' : 'grid-cols-5'
          }`}
        >
          {weather.forecast.slice(0, forecastCount).map((day) => (
            <div
              key={day.dateKey}
              className={`min-w-0 ${containerH >= 260 ? 'ds-glass-card rounded-xl py-2' : 'py-0.5'}`}
            >
              <div className="truncate text-[var(--ds-text-secondary)]">
                {new Date(`${day.dateKey}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}
              </div>
              <div className="mt-0.5 font-semibold tabular-nums">
                {day.tempMax}° <span className="opacity-55">{day.tempMin}°</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
