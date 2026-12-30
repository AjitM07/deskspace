import React from 'react';
import { CloudSun, Code2, Folder, Github, Terminal } from 'lucide-react';
import { WidgetType } from '@shared/types';

/**
 * Standalone macOS-style frosted-glass desktop widget rendered directly on the canvas
 * with no redundant outer card wrapper.
 */
export const WidgetPreviewThumbnail: React.FC<{
  type: WidgetType;
  compact?: boolean;
  highlighted?: boolean;
  dimmed?: boolean;
}> = ({ type, compact = false, highlighted = false, dimmed = false }) => {
  return (
    <div
      className={`relative flex w-full flex-col justify-between overflow-hidden rounded-[22px] border bg-[radial-gradient(120%_90%_at_20%_0%,rgba(255,255,255,0.12),transparent_55%),linear-gradient(165deg,rgba(255,255,255,0.08)_0%,rgba(14,17,25,0.85)_55%,rgba(8,10,16,0.96)_100%)] text-white transition duration-200 ${
        compact ? 'min-h-[132px] p-3' : 'min-h-[148px] p-3.5'
      } ${
        highlighted
          ? 'border-white/40 border-t-white/60 shadow-[0_18px_36px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.34)]'
          : 'border-white/[0.14] border-t-white/[0.26] shadow-[0_12px_28px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.22)] hover:-translate-y-0.5 hover:border-white/[0.24]'
      } ${dimmed ? 'opacity-55' : ''}`}
    >
      {renderMiniContent(type)}
    </div>
  );
};

function renderMiniContent(type: WidgetType): React.ReactNode {
  switch (type) {
    case 'clock':
      return (
        <div className="flex h-full items-center justify-between gap-2">
          <div className="flex flex-col justify-center">
            <span className="text-[12px] font-medium text-white/65">Monday</span>
            <span className="text-xl font-semibold tracking-tight tabular-nums leading-none">22:30</span>
            <span className="mt-1 text-[10px] text-white/50">Dec 21, 2026</span>
          </div>
          <svg viewBox="0 0 60 60" className="h-14 w-14 shrink-0">
            <circle cx="30" cy="30" r="25" fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.6)" strokeWidth="1.5" />
            {Array.from({ length: 12 }).map((_, i) => {
              const a = (i * 30 * Math.PI) / 180;
              return (
                <line
                  key={i}
                  x1={30 + 21 * Math.sin(a)}
                  y1={30 - 21 * Math.cos(a)}
                  x2={30 + 24 * Math.sin(a)}
                  y2={30 - 24 * Math.cos(a)}
                  stroke="rgba(255,255,255,0.7)"
                  strokeWidth="1.2"
                />
              );
            })}
            <line x1="30" y1="30" x2="22" y2="21" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
            <line x1="30" y1="30" x2="43" y2="29" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="30" y1="30" x2="36" y2="45" stroke="var(--ds-accent)" strokeWidth="1" strokeLinecap="round" />
            <circle cx="30" cy="30" r="1.8" fill="var(--ds-accent)" />
          </svg>
        </div>
      );

    case 'calendar':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="flex items-center justify-between text-[12px] font-semibold">
            <span>December</span>
            <span className="text-[11px] text-white/50">2026</span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-white/60 tabular-nums">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <span key={i} className="text-white/35">{d}</span>
            ))}
            {[21, 22, 23, 24, 25, 26, 27].map((day, idx) => (
              <span
                key={day}
                className={`rounded-full py-0.5 ${
                  idx === 0 ? 'bg-white font-semibold text-zinc-950' : ''
                }`}
              >
                {day}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1.5 rounded-md bg-white/[0.06] px-2 py-0.5 text-[10px] text-white/75">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ds-accent)]" />
            <span className="truncate">10:00 System Architecture</span>
          </div>
        </div>
      );

    case 'todo':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold">To-Do&apos;s</span>
            <span className="text-[11px] text-white/50">2</span>
          </div>
          <div className="rounded-full bg-white/[0.08] px-2.5 py-0.5 text-[10px] text-white/40">
            New to-do...
          </div>
          <div className="space-y-1 text-[11px]">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 truncate">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/45" />
                <span className="truncate">LeetCode POTD</span>
              </div>
              <span className="shrink-0 rounded-full bg-white/10 px-1.5 text-[9px] text-white/70">Daily</span>
            </div>
            <div className="flex items-center gap-1.5 text-white/45 line-through">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-white/75" />
              <span className="truncate">Review PR #42</span>
            </div>
          </div>
        </div>
      );

    case 'notes':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="text-[12px] font-semibold">Scratchpad</div>
          <div className="space-y-1 text-[10px] leading-tight text-white/65">
            <div className="font-medium text-white/85"># System Notes</div>
            <div className="truncate">• Cache invalidation via LRU</div>
            <div className="truncate rounded bg-black/35 px-1.5 py-0.5 font-mono text-[9px] text-[var(--ds-accent)]">
              const focus = true;
            </div>
          </div>
        </div>
      );

    case 'pomodoro':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="text-[12px] font-semibold">Focus</div>
          <div className="flex items-center justify-center gap-4 text-center">
            {['00', '25', '00'].map((val, idx) => (
              <div key={idx} className="flex flex-col items-center">
                <span className="text-[9px] text-white/30">
                  {idx === 0 ? '24' : idx === 1 ? '24' : '59'}
                </span>
                <span className="text-sm font-semibold tabular-nums leading-tight">{val}</span>
                <span className="text-[9px] text-white/30">
                  {idx === 0 ? '01' : idx === 1 ? '26' : '01'}
                </span>
              </div>
            ))}
          </div>
          <div className="flex justify-center">
            <span className="rounded-full border border-white/25 border-t-white/45 bg-gradient-to-b from-white/20 to-white/5 px-4 py-0.5 text-[10px] font-semibold shadow">
              Start
            </span>
          </div>
        </div>
      );

    case 'coding-heatmap':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="text-[12px] font-semibold">Code Activity</div>
          <div className="flex items-center gap-1.5">
            {[0, 1, 2, 3].map((blk) => (
              <div key={blk} className="grid grid-cols-4 gap-0.5">
                {Array.from({ length: 20 }).map((_, idx) => {
                  const active = (blk * 7 + idx * 3) % 5;
                  const bg =
                    active === 0
                      ? 'bg-white/10'
                      : active === 1
                        ? 'bg-emerald-500/35'
                        : active === 2
                          ? 'bg-emerald-400/65'
                          : 'bg-emerald-300/90';
                  return <span key={idx} className={`h-1.5 w-1.5 rounded-[1.5px] ${bg}`} />;
                })}
              </div>
            ))}
          </div>
          <div className="truncate text-[10px] text-white/45">30-day calendar · @ajit_m07</div>
        </div>
      );

    case 'dev-quick-access':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="text-[12px] font-semibold">Developer</div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <div className="flex items-center gap-1 truncate rounded-md bg-white/[0.08] px-2 py-1">
              <Code2 className="h-3 w-3 shrink-0 text-[var(--ds-accent)]" /> VS Code
            </div>
            <div className="flex items-center gap-1 truncate rounded-md bg-white/[0.08] px-2 py-1">
              <Terminal className="h-3 w-3 shrink-0 text-[var(--ds-accent)]" /> Terminal
            </div>
            <div className="flex items-center gap-1 truncate rounded-md bg-white/[0.08] px-2 py-1">
              <Github className="h-3 w-3 shrink-0 text-white/85" /> GitHub
            </div>
            <div className="flex items-center gap-1 truncate rounded-md bg-white/[0.08] px-2 py-1">
              <Folder className="h-3 w-3 shrink-0 text-[var(--ds-accent)]" /> Projects
            </div>
          </div>
        </div>
      );

    case 'productivity-score':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[12px] font-semibold">Productivity</span>
            <span className="shrink-0 text-[10px] text-white/50">This Week</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-lg font-semibold tabular-nums leading-none">78</span>
            <span className="text-[10px] text-white/50">/ 100</span>
          </div>
          <svg viewBox="0 0 120 26" className="h-7 w-full overflow-visible">
            <defs>
              <linearGradient id="preview-prod-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--ds-accent)" stopOpacity={0.32} />
                <stop offset="100%" stopColor="var(--ds-accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <path
              d="M 4 17 C 18 11, 28 8, 42 7 C 56 6, 66 13, 80 5 C 92 1, 104 16, 116 20 L 116 25 L 4 25 Z"
              fill="url(#preview-prod-grad)"
            />
            <path
              d="M 4 17 C 18 11, 28 8, 42 7 C 56 6, 66 13, 80 5 C 92 1, 104 16, 116 20"
              fill="none"
              stroke="var(--ds-accent)"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <circle cx="80" cy="5" r="2.2" fill="#ffffff" stroke="var(--ds-accent)" strokeWidth="1.2" />
          </svg>
        </div>
      );

    case 'weather':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold">Weather</span>
            <CloudSun className="h-4 w-4 text-[var(--ds-accent)]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xl font-semibold tabular-nums leading-none">24°</span>
            <span className="truncate text-[10px] text-white/60">Clear · H:27° L:18°</span>
          </div>
          <div className="flex justify-between text-[9px] text-white/45">
            <span>Tue 25°</span>
            <span>Wed 23°</span>
            <span>Thu 24°</span>
          </div>
        </div>
      );

    case 'quick-links':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="text-[12px] font-semibold">Quick Links</div>
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            {['GitHub', 'LeetCode', 'Docs', 'Localhost'].map((lbl) => (
              <div key={lbl} className="truncate rounded-md bg-white/[0.08] px-2 py-1 text-white/80">
                {lbl}
              </div>
            ))}
          </div>
        </div>
      );

    case 'countdown':
      return (
        <div className="flex h-full flex-col justify-between gap-1">
          <div className="text-[12px] font-semibold">Countdowns</div>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.08] px-2 py-1.5">
            <span className="truncate text-[11px] font-medium">Hackathon</span>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-white">14d</span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.05] px-2 py-1 text-[10px] text-white/65">
            <span className="truncate">Semester Finals</span>
            <span className="shrink-0 tabular-nums">28d</span>
          </div>
        </div>
      );
  }
}
