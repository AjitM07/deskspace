import React, { useEffect, useMemo, useState } from 'react';
import { CodingStatsSummary, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { toLocalDateKeyClient } from '../utils/formatters';

interface DayCell {
  dateKey: string;
  intensity: number;
  problems: number;
  visible: boolean;
}

interface MonthSection {
  key: string;
  weeks: DayCell[][];
}

export const CodingHeatmapWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, width, height } = useElementSize<HTMLDivElement>();
  const [summary, setSummary] = useState<CodingStatsSummary | null>(null);
  const [needsVerify, setNeedsVerify] = useState(false);

  const syncFromLeetCode = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    try {
      await window.deskspace.coding.syncLeetCode();
      setNeedsVerify(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('LEETCODE_CHALLENGE_REQUIRED')) {
        setNeedsVerify(true);
      }
    }
  };

  useEffect(() => {
    void window.deskspace.coding.summary().then((s) => {
      setSummary(s);
      // Avoid duplicate network request at boot if cached data already exists; main process syncs every 30m
      const hasCached = s.logs.some((l) => l.source === 'leetcode');
      if (!hasCached) {
        void syncFromLeetCode();
      }
    });
    const unsub = window.deskspace.coding.onChange((next) => {
      setSummary(next);
      if (next.logs.some((l) => l.source === 'leetcode' && l.problemsSolved > 0)) {
        setNeedsVerify(false);
      }
    });
    const interval = setInterval(() => {
      if (!document.hidden) void syncFromLeetCode();
    }, 30 * 60_000);
    return () => {
      unsub();
      clearInterval(interval);
    };
  }, []);

  const leetcodeLogs = useMemo(
    () => (summary?.logs ?? []).filter((l) => l.source === 'leetcode'),
    [summary]
  );

  const containerW = width || Math.max(280, widget.width - 32);
  const containerH = height || Math.max(130, widget.height - 32);

  const monthCount = useMemo(() => {
    if (containerW < 310) return 3;
    if (containerW < 405) return 4;
    if (containerW < 630) return 6;
    return 12;
  }, [containerW]);

  const monthSections = useMemo<MonthSection[]>(() => {
    const byDate = new Map<string, number>();
    for (const l of leetcodeLogs) {
      byDate.set(l.dateKey, (byDate.get(l.dateKey) ?? 0) + l.problemsSolved);
    }

    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const sections: MonthSection[] = [];

    for (let offset = monthCount - 1; offset >= 0; offset--) {
      const monthStart = new Date(today.getFullYear(), today.getMonth() - offset, 1);
      const year = monthStart.getFullYear();
      const month = monthStart.getMonth();
      const monthLast = new Date(year, month + 1, 0);
      const visibleEnd = monthLast > today ? today : monthLast;

      const gridStart = new Date(year, month, 1 - monthStart.getDay());
      const gridEnd = new Date(
        visibleEnd.getFullYear(),
        visibleEnd.getMonth(),
        visibleEnd.getDate() + (6 - visibleEnd.getDay())
      );

      const weeks: DayCell[][] = [];
      const cursor = new Date(gridStart);
      while (cursor <= gridEnd) {
        const week: DayCell[] = [];
        for (let d = 0; d < 7; d++) {
          const dk = toLocalDateKeyClient(cursor);
          const inSection = cursor.getMonth() === month && cursor <= visibleEnd;
          if (!inSection) {
            week.push({ dateKey: dk, intensity: 0, problems: 0, visible: false });
          } else {
            const count = byDate.get(dk) ?? 0;
            const intensity = count === 0 ? 0 : count === 1 ? 1 : count <= 3 ? 2 : count <= 6 ? 3 : 4;
            week.push({ dateKey: dk, intensity, problems: count, visible: true });
          }
          cursor.setDate(cursor.getDate() + 1);
        }
        weeks.push(week);
      }
      sections.push({ key: `${year}-${month + 1}`, weeks });
    }
    return sections;
  }, [leetcodeLogs, monthCount]);

  const { cellPx, cellGap, monthGap } = useMemo(() => {
    const totalCols = Math.max(1, monthSections.reduce((acc, s) => acc + s.weeks.length, 0));
    const sectionCount = Math.max(1, monthSections.length);
    const gap = monthCount >= 12 || (monthCount >= 6 && containerW < 460) || containerW < 300 ? 2 : 3;
    const mGap = monthCount >= 12 ? 6 : monthCount >= 6 && containerW < 460 ? 8 : containerW < 320 ? 8 : 10;
    const availW = Math.max(120, containerW - (sectionCount - 1) * mGap - (totalCols - sectionCount) * gap);
    const availH = Math.max(70, containerH - 34 - 6 * gap);
    const fitted = Math.floor(Math.min(availW / totalCols, availH / 7));
    return {
      cellPx: Math.max(6, Math.min(15, fitted)),
      cellGap: gap,
      monthGap: mGap,
    };
  }, [monthSections, monthCount, containerW, containerH]);

  const cellColor = (lvl: number) => {
    if (lvl === 0) return 'rgba(255,255,255,0.12)';
    if (lvl === 1) return '#056B24';
    if (lvl === 2) return '#129A36';
    if (lvl === 3) return '#24C348';
    return '#80E88A';
  };

  return (
    <div ref={ref} className="relative flex h-full min-w-0 flex-col justify-between gap-2 overflow-hidden">
      <div className="ds-widget-title truncate">
        Code Activity
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <div className="flex items-start" style={{ gap: `${monthGap}px` }}>
          {monthSections.map((section) => (
            <div key={section.key} className="flex" style={{ gap: `${cellGap}px` }}>
              {section.weeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col" style={{ gap: `${cellGap}px` }}>
                  {week.map((cell) =>
                    cell.visible ? (
                      <div
                        key={cell.dateKey}
                        title={`${cell.dateKey}: ${cell.problems} submissions`}
                        style={{
                          width: `${cellPx}px`,
                          height: `${cellPx}px`,
                          backgroundColor: cellColor(cell.intensity),
                        }}
                        className="rounded-[2.5px] transition-transform hover:scale-125"
                      />
                    ) : (
                      <div
                        key={cell.dateKey}
                        aria-hidden="true"
                        style={{
                          width: `${cellPx}px`,
                          height: `${cellPx}px`,
                        }}
                      />
                    )
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {needsVerify && leetcodeLogs.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-black/35 backdrop-blur-xs">
          <button
            type="button"
            onClick={() => void window.deskspace.coding.openLeetCodeVerify()}
            className="rounded-full bg-[var(--ds-accent)] px-4 py-1.5 text-xs font-semibold text-[var(--ds-accent-fg)] shadow-lg hover:opacity-90"
          >
            Verify LeetCode (@ajit_m07)
          </button>
        </div>
      )}
    </div>
  );
};
