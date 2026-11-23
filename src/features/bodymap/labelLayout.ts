export interface CalloutPinInput {
  id: string;
  /** Pin center X in stage/viewport pixels */
  x: number;
  /** Pin center Y in stage/viewport pixels */
  y: number;
  label: string;
  preferredSide?: "left" | "right" | "top" | "bottom";
}

export interface StageBounds {
  width: number;
  height: number;
  padLeft?: number;
  padRight?: number;
  padTop?: number;
  padBottom?: number;
}

export interface SolvedCallout {
  id: string;
  pinX: number;
  pinY: number;
  /** Top-left X of callout pill in stage pixels */
  pillX: number;
  /** Top-left Y of callout pill in stage pixels */
  pillY: number;
  pillWidth: number;
  pillHeight: number;
  /** True when the pill was shifted away from the immediate pin and should draw a subtle leader line */
  needsLeader: boolean;
  leaderEndX: number;
  leaderEndY: number;
}

interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function rectsOverlap(a: Rect, b: Rect, margin = 0): boolean {
  return !(
    a.x2 + margin <= b.x1 ||
    b.x2 + margin <= a.x1 ||
    a.y2 + margin <= b.y1 ||
    b.y2 + margin <= a.y1
  );
}

function overlapArea(a: Rect, b: Rect, margin = 0): number {
  const ox = Math.min(a.x2 + margin, b.x2 + margin) - Math.max(a.x1, b.x1);
  const oy = Math.min(a.y2 + margin, b.y2 + margin) - Math.max(a.y1, b.y1);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

export function estimatePillWidth(
  label: string,
  charWidth = 7.6,
  padX = 24
): number {
  return Math.max(54, Math.min(256, Math.ceil(label.length * charWidth + padX)));
}

/**
 * Deterministic 2D bounding-box collision solver for anatomical pin callout pills.
 * Ensures callout pills never cover pin number badges and never overlap each other.
 */
export function solveCalloutPlacements(
  pins: CalloutPinInput[],
  bounds: StageBounds,
  options?: {
    pinRadius?: number;
    pillHeight?: number;
    charWidth?: number;
    pillPadX?: number;
    gap?: number;
    margin?: number;
  }
): SolvedCallout[] {
  const pinRadius = options?.pinRadius ?? 15;
  const pillHeight = options?.pillHeight ?? 26;
  const charWidth = options?.charWidth ?? 7.1;
  const pillPadX = options?.pillPadX ?? 22;
  const gap = options?.gap ?? 8;
  const margin = options?.margin ?? 6;

  const padLeft = bounds.padLeft ?? 10;
  const padRight = bounds.padRight ?? 10;
  const padTop = bounds.padTop ?? 56;
  const padBottom = bounds.padBottom ?? 68;

  const pinRects: Rect[] = pins.map((p) => ({
    x1: p.x - pinRadius,
    y1: p.y - pinRadius,
    x2: p.x + pinRadius,
    y2: p.y + pinRadius,
  }));

  const placedPillRects: Rect[] = [];
  const results = new Map<string, SolvedCallout>();

  // Place pins in a stable vertical order so stacked clusters alternate cleanly
  const ordered = [...pins].sort((a, b) => a.y - b.y || a.x - b.x);

  for (const pin of ordered) {
    const w = estimatePillWidth(pin.label, charWidth, pillPadX);
    const h = pillHeight;
    const pref = pin.preferredSide ?? (pin.x > bounds.width * 0.5 ? "right" : "left");

    const candidates: Array<{
      x: number;
      y: number;
      ring: number;
      prefBonus: number;
    }> = [];

    const rightX = pin.x + pinRadius + gap;
    const leftX = pin.x - pinRadius - gap - w;
    const centerX = pin.x - w / 2;
    const midY = pin.y - h / 2;
    const topY = pin.y - pinRadius - gap - h;
    const bottomY = pin.y + pinRadius + gap;

    // Ring 0: immediate neighbors (no leader line needed)
    candidates.push(
      { x: rightX, y: midY, ring: 0, prefBonus: pref === "right" ? -18 : 0 },
      { x: leftX, y: midY, ring: 0, prefBonus: pref === "left" ? -18 : 0 },
      { x: centerX, y: topY, ring: 0, prefBonus: pref === "top" ? -18 : 4 },
      { x: centerX, y: bottomY, ring: 0, prefBonus: pref === "bottom" ? -18 : 4 },
      { x: rightX, y: topY, ring: 0, prefBonus: pref === "right" ? -6 : 8 },
      { x: leftX, y: topY, ring: 0, prefBonus: pref === "left" ? -6 : 8 },
      { x: rightX, y: bottomY, ring: 0, prefBonus: pref === "right" ? -6 : 8 },
      { x: leftX, y: bottomY, ring: 0, prefBonus: pref === "left" ? -6 : 8 }
    );

    // Rings 1..4: stepped outward offsets with crisp leader line
    const radii = [
      { dx: 24, dy: 28, ring: 1 },
      { dx: 46, dy: 52, ring: 2 },
      { dx: 74, dy: 78, ring: 3 },
      { dx: 108, dy: 108, ring: 4 },
    ];
    for (const step of radii) {
      const xs = [
        pin.x + pinRadius + gap + step.dx,
        pin.x - pinRadius - gap - w - step.dx,
        centerX,
        pin.x + step.dx * 0.5,
        pin.x - w - step.dx * 0.5,
      ];
      const ys = [
        midY - step.dy,
        midY + step.dy,
        midY,
        midY - step.dy * 1.45,
        midY + step.dy * 1.45,
      ];
      for (const cx of xs) {
        for (const cy of ys) {
          const isPrefSide =
            (pref === "right" && cx >= pin.x) ||
            (pref === "left" && cx + w <= pin.x);
          candidates.push({
            x: cx,
            y: cy,
            ring: step.ring,
            prefBonus: isPrefSide ? -8 : 0,
          });
        }
      }
    }

    let best = candidates[0];
    let bestScore = Number.POSITIVE_INFINITY;

    for (const cand of candidates) {
      // Clamp gently within stage bounds if possible
      const x1 = Math.max(
        padLeft,
        Math.min(bounds.width - padRight - w, cand.x)
      );
      const y1 = Math.max(
        padTop,
        Math.min(bounds.height - padBottom - h, cand.y)
      );
      const rect: Rect = { x1, y1, x2: x1 + w, y2: y1 + h };

      let score = 0;

      // 1. Heavy penalty for overlapping ANY pin circle
      for (const pr of pinRects) {
        if (rectsOverlap(rect, pr, 3)) {
          score += 120_000 + overlapArea(rect, pr, 3) * 40;
        }
      }

      // 2. Heavy penalty for overlapping ANY placed callout pill
      for (const placed of placedPillRects) {
        if (rectsOverlap(rect, placed, margin)) {
          score += 80_000 + overlapArea(rect, placed, margin) * 35;
        }
      }

      // 3. Penalty if original candidate had to be pushed significantly by clamping
      const clampShift = Math.hypot(x1 - cand.x, y1 - cand.y);
      score += clampShift * 2.5;

      // 4. Distance from pin center + ring preference
      const nearestX = Math.max(x1, Math.min(pin.x, x1 + w));
      const nearestY = Math.max(y1, Math.min(pin.y, y1 + h));
      const dist = Math.hypot(nearestX - pin.x, nearestY - pin.y);
      score += dist * 1.8 + cand.ring * 14 + cand.prefBonus;

      if (score < bestScore) {
        bestScore = score;
        best = { ...cand, x: x1, y: y1 };
      }
    }

    const finalRect: Rect = {
      x1: best.x,
      y1: best.y,
      x2: best.x + w,
      y2: best.y + h,
    };
    placedPillRects.push(finalRect);

    const leaderEndX = Math.max(best.x, Math.min(pin.x, best.x + w));
    const leaderEndY = Math.max(best.y, Math.min(pin.y, best.y + h));
    const distFromEdge = Math.hypot(leaderEndX - pin.x, leaderEndY - pin.y);

    results.set(pin.id, {
      id: pin.id,
      pinX: pin.x,
      pinY: pin.y,
      pillX: Math.round(best.x * 10) / 10,
      pillY: Math.round(best.y * 10) / 10,
      pillWidth: w,
      pillHeight: h,
      needsLeader: distFromEdge > pinRadius + gap + 5,
      leaderEndX: Math.round(leaderEndX * 10) / 10,
      leaderEndY: Math.round(leaderEndY * 10) / 10,
    });
  }

  return pins.map((p) => results.get(p.id)!);
}

export interface LandmarkPinNode {
  id: string;
  index: number;
  name: string;
  /** Target point on the isolated bone in local SVG space [-56..56] */
  targetX: number;
  targetY: number;
  /** Outer badge center in diagram SVG space [-110..110] x [-78..78] */
  badgeX: number;
  badgeY: number;
  hasExplicitSite: boolean;
}

/**
 * Places numbered pins cleanly on the left and right edges around an isolated
 * specimen vector (viewBox "-110 -78 220 156") with non-crossing leader lines,
 * matching the Figma Explore Parts modal landmark diagram.
 */
export function solveLandmarkDiagramPins(
  parts: Array<{ id: string; name: string; site: [number, number] | null }>
): LandmarkPinNode[] {
  if (parts.length === 0) return [];

  const withTargets = parts.map((p, idx) => {
    const hasExplicitSite = Array.isArray(p.site) && p.site.length === 2;
    let targetX = hasExplicitSite ? p.site![0] : 0;
    let targetY = hasExplicitSite ? p.site![1] : 0;

    if (!hasExplicitSite) {
      // Distribute neatly along the perimeter of the specimen silhouette when no single site dot is stored
      const angle = (idx / Math.max(parts.length, 1)) * Math.PI * 2 - Math.PI / 2;
      targetX = Math.round(Math.cos(angle) * 26 * 10) / 10;
      targetY = Math.round(Math.sin(angle) * 24 * 10) / 10;
    }

    return {
      id: p.id,
      index: idx + 1,
      name: p.name,
      targetX,
      targetY,
      hasExplicitSite,
    };
  });

  // Partition into left & right columns by targetX (balancing if one side gets crowded)
  const leftSide: typeof withTargets = [];
  const rightSide: typeof withTargets = [];

  for (const item of withTargets) {
    if (item.targetX < 0) leftSide.push(item);
    else rightSide.push(item);
  }

  // Rebalance so neither side has more than ceil(n/2) + 1 pins (prevents vertical cramping)
  const maxPerSide = Math.ceil(withTargets.length / 2);
  while (rightSide.length > maxPerSide + 1) {
    rightSide.sort((a, b) => a.targetX - b.targetX);
    leftSide.push(rightSide.shift()!);
  }
  while (leftSide.length > maxPerSide + 1) {
    leftSide.sort((a, b) => b.targetX - a.targetX);
    rightSide.push(leftSide.shift()!);
  }

  // Sort each side top-to-bottom by targetY so leader lines NEVER cross each other!
  leftSide.sort((a, b) => a.targetY - b.targetY);
  rightSide.sort((a, b) => a.targetY - b.targetY);

  const assignColumn = (
    items: typeof withTargets,
    side: "left" | "right"
  ): LandmarkPinNode[] => {
    const count = items.length;
    if (count === 0) return [];
    const minY = -62;
    const maxY = 62;
    const baseX = side === "left" ? -88 : 88;
    const staggerX = side === "left" ? -72 : 72;

    return items.map((item, idx) => {
      const y =
        count === 1
          ? Math.max(minY, Math.min(maxY, item.targetY))
          : minY + ((maxY - minY) * idx) / (count - 1);
      // Stagger alternate columns slightly when > 6 pins on one side (e.g. 18-landmark Humerus!)
      const x = count > 6 && idx % 2 === 1 ? staggerX : baseX;
      return {
        ...item,
        badgeX: x,
        badgeY: Math.round(y * 10) / 10,
      };
    });
  };

  const placed = [
    ...assignColumn(leftSide, "left"),
    ...assignColumn(rightSide, "right"),
  ];
  return placed.sort((a, b) => a.index - b.index);
}
