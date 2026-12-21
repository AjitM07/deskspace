import React, { useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { TimerStateSnapshot, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatTotalSummary(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} h`);
  if (m > 0) parts.push(`${m} m`);
  if (rem > 0 || parts.length === 0) parts.push(`${rem} s`);
  return parts.join(' ');
}

function formatCountdownClean(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${pad2(m)}:${pad2(rem)}`;
  }
  return `${m}:${pad2(rem)}`;
}

interface WheelColumnProps {
  label: string;
  value: number;
  max: number;
  onChange: (next: number) => void;
  compact: boolean;
}

const WheelColumn: React.FC<WheelColumnProps> = ({ label, value, max, onChange, compact }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));

  const mod = max + 1;
  const prevVal = (value - 1 + mod) % mod;
  const nextVal = (value + 1) % mod;

  const commitDraft = () => {
    setEditing(false);
    const parsed = Number.parseInt(draft, 10);
    if (Number.isFinite(parsed)) {
      onChange(Math.max(0, Math.min(max, parsed)));
    }
  };

  return (
    <div
      data-no-drag="true"
      onWheel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.deltaY > 0) onChange(nextVal);
        else if (e.deltaY < 0) onChange(prevVal);
      }}
      className="flex min-w-0 flex-1 flex-col items-center justify-center select-none"
    >
      <span className="mb-1 text-[12px] font-medium tracking-wide text-[var(--ds-text-secondary)]">
        {label}
      </span>

      <button
        type="button"
        onClick={() => onChange(prevVal)}
        className={`font-medium tabular-nums text-white/30 transition hover:text-white/65 ${
          compact ? 'text-sm leading-tight' : 'text-lg leading-snug'
        }`}
      >
        {pad2(prevVal)}
      </button>

      {editing ? (
        <input
          type="number"
          min={0}
          max={max}
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitDraft();
            } else if (e.key === 'Escape') {
              setEditing(false);
            }
          }}
          className={`my-0.5 w-12 rounded-lg bg-white/10 text-center font-semibold tabular-nums text-white outline-none ${
            compact ? 'text-xl' : 'text-2xl'
          }`}
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraft(pad2(value));
            setEditing(true);
          }}
          title="Scroll, click above/below, or click to type"
          className={`my-0.5 rounded-lg px-2 font-semibold tabular-nums text-white transition hover:bg-white/10 ${
            compact ? 'text-2xl leading-none' : 'text-3xl leading-none'
          }`}
        >
          {pad2(value)}
        </button>
      )}

      <button
        type="button"
        onClick={() => onChange(nextVal)}
        className={`font-medium tabular-nums text-white/30 transition hover:text-white/65 ${
          compact ? 'text-sm leading-tight' : 'text-lg leading-snug'
        }`}
      >
        {pad2(nextVal)}
      </button>
    </div>
  );
};

export const PomodoroWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const [snap, setSnap] = useState<TimerStateSnapshot | null>(null);
  const [hours, setHours] = useState(0);
  const [minutes, setMinutes] = useState(25);
  const [seconds, setSeconds] = useState(0);
  const [smoothRemMs, setSmoothRemMs] = useState<number | null>(null);

  useEffect(() => {
    void window.deskspace.timer.snapshot().then((s) => {
      setSnap(s);
      const total = Math.max(1, s.pomodoro.workSec);
      setHours(Math.min(24, Math.floor(total / 3600)));
      setMinutes(Math.floor((total % 3600) / 60));
      setSeconds(total % 60);
    });
    return window.deskspace.timer.onSnapshot(setSnap);
  }, []);

  const pomoStatus = snap?.pomodoro.status;
  const pomoTargetEnd = snap?.pomodoro.targetEndEpochMs ?? null;

  useEffect(() => {
    if (pomoStatus !== 'running' || pomoTargetEnd === null) {
      setSmoothRemMs(null);
      return;
    }

    let timerId: ReturnType<typeof setInterval> | null = null;

    const update = () => {
      if (document.hidden) return;
      const rem = Math.max(0, pomoTargetEnd - Date.now());
      setSmoothRemMs(rem);
    };

    const start = () => {
      if (timerId) clearInterval(timerId);
      if (document.hidden) return;
      update();
      // 8 Hz + CSS transition delivers continuous progress ring animation with ~88% fewer wakeups than 60Hz rAF
      timerId = setInterval(update, 125);
    };

    const onVis = () => {
      if (document.hidden) {
        if (timerId) {
          clearInterval(timerId);
          timerId = null;
        }
      } else {
        start();
      }
    };

    start();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timerId) clearInterval(timerId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [pomoStatus, pomoTargetEnd]);

  if (!snap) return <div className="text-xs opacity-60">Loading Focus...</div>;

  const p = snap.pomodoro;
  const isIdle = p.status === 'idle';
  const totalSelectedSec = hours * 3600 + minutes * 60 + seconds;

  const handleStartCustom = async () => {
    if (totalSelectedSec <= 0) return;
    await window.deskspace.timer.action('pomo:configure', { workSec: totalSelectedSec });
    const next = await window.deskspace.timer.action('pomo:start');
    setSnap(next);
  };

  const act = (action: string) => {
    void window.deskspace.timer.action(action).then(setSnap);
  };

  const containerW = width || Math.max(200, widget.width - 28);
  const containerH = height || Math.max(180, widget.height - 28);
  const compact = containerH < 210 || containerW < 230;

  if (isIdle) {
    return (
      <div ref={ref} className="flex h-full min-w-0 flex-col justify-between gap-2 overflow-hidden">
        <div className="ds-widget-title shrink-0 truncate">Focus</div>

        <div className="flex min-h-0 flex-1 items-center justify-center gap-1.5 px-1 sm:gap-2">
          <WheelColumn label="Hours" value={hours} max={24} onChange={setHours} compact={compact} />
          <WheelColumn label="Minutes" value={minutes} max={59} onChange={setMinutes} compact={compact} />
          <WheelColumn label="Seconds" value={seconds} max={59} onChange={setSeconds} compact={compact} />
        </div>

        <div className="flex shrink-0 justify-center pb-0.5">
          <button
            type="button"
            disabled={totalSelectedSec <= 0}
            onClick={() => void handleStartCustom()}
            className="rounded-full border border-white/25 border-t-white/45 bg-gradient-to-b from-white/[0.22] via-white/[0.11] to-white/[0.05] px-8 py-1.5 text-xs font-semibold tracking-wide text-white shadow-[0_6px_16px_rgba(0,0,0,0.35),inset_0_1px_1px_rgba(255,255,255,0.45),inset_0_-2px_4px_rgba(0,0,0,0.22)] transition duration-150 hover:from-white/[0.28] hover:via-white/[0.15] hover:to-white/[0.08] active:translate-y-[1px] active:shadow-[0_2px_8px_rgba(0,0,0,0.35),inset_0_2px_4px_rgba(0,0,0,0.28)] disabled:opacity-35"
          >
            Start
          </button>
        </div>
      </div>
    );
  }

  const phaseTotal = Math.max(1, p.workSec);
  const phaseTotalMs = phaseTotal * 1000;
  const activeRemMs =
    p.status === 'running' && smoothRemMs !== null ? smoothRemMs : p.remainingSec * 1000;
  const progress = Math.max(0, Math.min(1, 1 - activeRemMs / phaseTotalMs));
  const displayRemainingSec =
    p.status === 'running' && smoothRemMs !== null ? Math.ceil(smoothRemMs / 1000) : p.remainingSec;

  const radius = 43;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const angleRad = 2 * Math.PI * progress - Math.PI / 2;
  const dotX = 50 + radius * Math.cos(angleRad);
  const dotY = 50 + radius * Math.sin(angleRad);

  const ringSize = Math.max(88, Math.min(Math.floor(containerH - 76), Math.floor(containerW * 0.68), 220));
  const hasHours = displayRemainingSec >= 3600;
  const timerFontPx = Math.round(
    Math.max(18, Math.min(hasHours ? 34 : 42, ringSize * (hasHours ? 0.20 : 0.25)))
  );

  const glass3dPillClass =
    'rounded-full border border-white/25 border-t-white/45 bg-gradient-to-b from-white/[0.22] via-white/[0.11] to-white/[0.05] text-white shadow-[0_6px_16px_rgba(0,0,0,0.35),inset_0_1px_1px_rgba(255,255,255,0.45),inset_0_-2px_4px_rgba(0,0,0,0.22)] transition duration-150 hover:from-white/[0.28] hover:via-white/[0.15] hover:to-white/[0.08] active:translate-y-[1px] active:shadow-[0_2px_8px_rgba(0,0,0,0.35),inset_0_2px_4px_rgba(0,0,0,0.28)]';

  return (
    <div ref={ref} className="flex h-full min-w-0 flex-col justify-between gap-2 overflow-hidden">
      <div className="ds-widget-title shrink-0 truncate">Focus</div>

      <div className="flex min-h-0 flex-1 items-center justify-center">
        <div
          style={{ width: `${ringSize}px`, height: `${ringSize}px` }}
          className="relative flex shrink-0 items-center justify-center"
        >
          <svg viewBox="0 0 100 100" className="h-full w-full">
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="5"
            />
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="var(--ds-accent)"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              transform="rotate(-90 50 50)"
              style={{ transition: 'stroke-dashoffset 135ms linear' }}
            />
            <circle cx={dotX} cy={dotY} r="3.2" fill="#FFFFFF" stroke="var(--ds-accent-soft)" strokeWidth="1.5" />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center px-2">
            <span className="mb-0.5 text-[12px] font-medium text-[var(--ds-text-secondary)]">
              {formatTotalSummary(phaseTotal)}
            </span>
            <span
              style={{ fontSize: `${timerFontPx}px` }}
              className="font-semibold leading-none tracking-tight tabular-nums text-white"
            >
              {formatCountdownClean(displayRemainingSec)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-center gap-2.5 pb-0.5">
        <button
          type="button"
          onClick={() => act('pomo:reset')}
          title="Reset to time picker"
          className={`flex h-7 w-7 items-center justify-center text-white/80 ${glass3dPillClass}`}
        >
          {p.status === 'paused' ? <Trash2 className="h-3.5 w-3.5" /> : <RotateCcw className="h-3.5 w-3.5" />}
        </button>

        {p.status === 'running' ? (
          <button
            type="button"
            onClick={() => act('pomo:pause')}
            className={`px-6 py-1.5 text-xs font-semibold tracking-wide ${glass3dPillClass}`}
          >
            Pause
          </button>
        ) : (
          <button
            type="button"
            onClick={() => act('pomo:start')}
            className={`px-6 py-1.5 text-xs font-semibold tracking-wide ${glass3dPillClass}`}
          >
            Resume
          </button>
        )}
      </div>
    </div>
  );
};
