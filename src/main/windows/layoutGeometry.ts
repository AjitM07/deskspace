export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function rectsOverlapWithGap(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

export function clampRectToWorkArea(rect: Rect, workArea: Rect, outerPad: number): Rect {
  const minX = workArea.x + outerPad;
  const maxX = Math.max(minX, workArea.x + workArea.width - rect.width - outerPad);
  const minY = workArea.y + outerPad;
  const maxY = Math.max(minY, workArea.y + workArea.height - rect.height - outerPad);
  const clampedX = Math.max(minX, Math.min(rect.x, maxX));
  const clampedY = Math.max(minY, Math.min(rect.y, maxY));
  return {
    x: Number.isFinite(clampedX) ? clampedX : minX,
    y: Number.isFinite(clampedY) ? clampedY : minY,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * Resolves the nearest non-overlapping position to (targetX, targetY) within workArea,
 * maintaining at least `gap` pixels between the widget and every visible sibling.
 */
export function resolveNonOverlappingPosition(
  targetX: number,
  targetY: number,
  width: number,
  height: number,
  siblings: Rect[],
  workArea: Rect,
  options: {
    gap: number;
    outerPad: number;
    gridSize?: number;
    fallback?: { x: number; y: number };
  }
): { x: number; y: number } {
  const { gap, outerPad, gridSize = 20, fallback } = options;
  const clamped = clampRectToWorkArea({ x: targetX, y: targetY, width, height }, workArea, outerPad);

  const conflicts = (cx: number, cy: number) =>
    siblings.some((s) => rectsOverlapWithGap({ x: cx, y: cy, width, height }, s, gap));

  if (!conflicts(clamped.x, clamped.y)) {
    return { x: clamped.x, y: clamped.y };
  }

  const minX = workArea.x + outerPad;
  const maxX = Math.max(minX, workArea.x + workArea.width - width - outerPad);
  const minY = workArea.y + outerPad;
  const maxY = Math.max(minY, workArea.y + workArea.height - height - outerPad);

  const xSet = new Set<number>([clamped.x, minX, maxX]);
  const ySet = new Set<number>([clamped.y, minY, maxY]);
  for (const s of siblings) {
    xSet.add(Math.max(minX, Math.min(maxX, s.x - width - gap)));
    xSet.add(Math.max(minX, Math.min(maxX, s.x + s.width + gap)));
    ySet.add(Math.max(minY, Math.min(maxY, s.y - height - gap)));
    ySet.add(Math.max(minY, Math.min(maxY, s.y + s.height + gap)));
  }

  let best: { x: number; y: number; dist: number } | null = null;
  for (const cx of xSet) {
    for (const cy of ySet) {
      if (!conflicts(cx, cy)) {
        const dx = cx - clamped.x;
        const dy = cy - clamped.y;
        const dist = dx * dx + dy * dy;
        if (!best || dist < best.dist) {
          best = { x: cx, y: cy, dist };
        }
      }
    }
  }
  if (best) return { x: best.x, y: best.y };

  // Fallback scan on grid tracks when tightly packed
  const step = Math.max(10, gridSize);
  for (let cy = minY; cy <= maxY; cy += step) {
    for (let cx = minX; cx <= maxX; cx += step) {
      if (!conflicts(cx, cy)) {
        const dx = cx - clamped.x;
        const dy = cy - clamped.y;
        const dist = dx * dx + dy * dy;
        if (!best || dist < best.dist) {
          best = { x: cx, y: cy, dist };
        }
      }
    }
  }
  if (best) return { x: best.x, y: best.y };

  if (fallback && !conflicts(fallback.x, fallback.y)) {
    return fallback;
  }
  return { x: clamped.x, y: clamped.y };
}

/**
 * Prevents a manually resized edge/corner from overlapping sibling widgets or breaching `gap`.
 */
export function clampResizeBoundsWithGap(
  proposed: Rect,
  origin: Rect,
  dir: string,
  minW: number,
  minH: number,
  siblings: Rect[],
  gap: number
): Rect {
  let { x, y, width, height } = proposed;
  const origRight = origin.x + origin.width;
  const origBottom = origin.y + origin.height;

  // Horizontal pass against siblings sharing vertical band (with gap)
  for (const s of siblings) {
    const vertOverlap = y < s.y + s.height + gap && y + height + gap > s.y;
    if (!vertOverlap) continue;

    if (dir.includes('e') && s.x >= origRight + gap - 1) {
      const maxW = Math.max(minW, s.x - gap - x);
      width = Math.min(width, maxW);
    }
    if (dir.includes('w') && s.x + s.width + gap <= origin.x + 1) {
      const minLeft = s.x + s.width + gap;
      if (x < minLeft) {
        x = Math.min(origRight - minW, minLeft);
        width = origRight - x;
      }
    }
  }

  // Vertical pass against siblings sharing the clamped horizontal band (with gap)
  for (const s of siblings) {
    const horizOverlap = x < s.x + s.width + gap && x + width + gap > s.x;
    if (!horizOverlap) continue;

    if (dir.includes('s') && s.y >= origBottom + gap - 1) {
      const maxH = Math.max(minH, s.y - gap - y);
      height = Math.min(height, maxH);
    }
    if (dir.includes('n') && s.y + s.height + gap <= origin.y + 1) {
      const minTop = s.y + s.height + gap;
      if (y < minTop) {
        y = Math.min(origBottom - minH, minTop);
        height = origBottom - y;
      }
    }
  }

  return { x, y, width: Math.max(minW, width), height: Math.max(minH, height) };
}
