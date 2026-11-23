export interface DiagramLabelInput {
  id: string;
  /** Pin center X in viewport pixels */
  x: number;
  /** Pin center Y in viewport pixels */
  y: number;
  label: string;
  isSelected?: boolean;
  isHovered?: boolean;
}

export interface DiagramViewportRect {
  width: number;
  height: number;
  /** Left edge of the rendered plate image inside the viewport */
  plateLeft: number;
  /** Right edge of the rendered plate image inside the viewport */
  plateRight: number;
  /** Top edge of the rendered plate image inside the viewport */
  plateTop: number;
  /** Bottom edge of the rendered plate image inside the viewport */
  plateBottom: number;
}

export interface SolvedDiagramLabel {
  id: string;
  pinX: number;
  pinY: number;
  pillX: number;
  pillY: number;
  pillWidth: number;
  pillHeight: number;
  maxWidth: number;
  compactLevel: 0 | 1 | 2;
  /** Side of the pill where the leader line attaches */
  anchorSide: "left" | "right" | "top" | "bottom";
  /** Polyline points for crisp angled/elbow leader line from pin to pill edge */
  leaderPoints: Array<{ x: number; y: number }>;
  needsLeader: boolean;
}

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function boxesOverlap(a: Box, b: Box, margin = 0): boolean {
  return !(
    a.x2 + margin <= b.x1 ||
    b.x2 + margin <= a.x1 ||
    a.y2 + margin <= b.y1 ||
    b.y2 + margin <= a.y1
  );
}

function overlapArea(a: Box, b: Box, margin = 0): number {
  const ox = Math.min(a.x2 + margin, b.x2 + margin) - Math.max(a.x1, b.x1);
  const oy = Math.min(a.y2 + margin, b.y2 + margin) - Math.max(a.y1, b.y1);
  return ox > 0 && oy > 0 ? ox * oy : 0;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function measurePillWidth(
  label: string,
  charWidth: number,
  padX: number,
  maxWidth: number
): number {
  const raw = Math.ceil(label.length * charWidth + padX);
  return Math.max(52, Math.min(maxWidth, raw));
}

function buildLeaderPolyline(
  pinX: number,
  pinY: number,
  pillX: number,
  pillY: number,
  pillW: number,
  pillH: number
): {
  anchorSide: "left" | "right" | "top" | "bottom";
  leaderPoints: Array<{ x: number; y: number }>;
  needsLeader: boolean;
} {
  const pillMidY = pillY + pillH / 2;
  const pillMidX = pillX + pillW / 2;

  let endX = clamp(pinX, pillX, pillX + pillW);
  let endY = clamp(pinY, pillY, pillY + pillH);
  let anchorSide: "left" | "right" | "top" | "bottom" = "left";

  if (pillX >= pinX + 6) {
    anchorSide = "left";
    endX = pillX;
    endY = pillMidY;
  } else if (pillX + pillW <= pinX - 6) {
    anchorSide = "right";
    endX = pillX + pillW;
    endY = pillMidY;
  } else if (pillY + pillH <= pinY) {
    anchorSide = "bottom";
    endX = clamp(pinX, pillX + 8, pillX + pillW - 8);
    endY = pillY + pillH;
  } else {
    anchorSide = "top";
    endX = clamp(pinX, pillX + 8, pillX + pillW - 8);
    endY = pillY;
  }

  const dist = Math.hypot(endX - pinX, endY - pinY);
  const needsLeader = dist > 10;

  if (!needsLeader) {
    return {
      anchorSide,
      leaderPoints: [
        { x: pinX, y: pinY },
        { x: endX, y: endY },
      ],
      needsLeader: false,
    };
  }

  // Crisp scientific elbow connector when pill sits cleanly left or right of pin
  if (anchorSide === "left" || anchorSide === "right") {
    const dx = endX - pinX;
    const dy = endY - pinY;
    if (Math.abs(dy) < 5 || Math.abs(dx) < 16) {
      return {
        anchorSide,
        leaderPoints: [
          { x: Math.round(pinX * 10) / 10, y: Math.round(pinY * 10) / 10 },
          { x: Math.round(endX * 10) / 10, y: Math.round(endY * 10) / 10 },
        ],
        needsLeader: true,
      };
    }
    const stub = Math.min(14, Math.abs(dx) * 0.35);
    const kneeX = anchorSide === "left" ? endX - stub : endX + stub;
    return {
      anchorSide,
      leaderPoints: [
        { x: Math.round(pinX * 10) / 10, y: Math.round(pinY * 10) / 10 },
        { x: Math.round(kneeX * 10) / 10, y: Math.round(endY * 10) / 10 },
        { x: Math.round(endX * 10) / 10, y: Math.round(endY * 10) / 10 },
      ],
      needsLeader: true,
    };
  }

  // Vertical leader line
  const midY = (pinY + endY) / 2;
  if (Math.abs(pillMidX - pinX) < 10) {
    return {
      anchorSide,
      leaderPoints: [
        { x: Math.round(pinX * 10) / 10, y: Math.round(pinY * 10) / 10 },
        { x: Math.round(endX * 10) / 10, y: Math.round(endY * 10) / 10 },
      ],
      needsLeader: true,
    };
  }

  return {
    anchorSide,
    leaderPoints: [
      { x: Math.round(pinX * 10) / 10, y: Math.round(pinY * 10) / 10 },
      { x: Math.round(endX * 10) / 10, y: Math.round(midY * 10) / 10 },
      { x: Math.round(endX * 10) / 10, y: Math.round(endY * 10) / 10 },
    ],
    needsLeader: true,
  };
}

/**
 * Distributes sorted Y centers inside [minY, maxY] with minimum spacing `step`
 * while keeping every item as close as possible to its natural pin Y.
 * Uses classic iterative isotonic projection (zero overlap, minimal drift).
 */
function spreadColumnY(
  targets: number[],
  minY: number,
  maxY: number,
  step: number
): number[] {
  const n = targets.length;
  if (n === 0) return [];
  if (n === 1) return [clamp(targets[0], minY, maxY)];

  const avail = Math.max(0, maxY - minY);
  const effectiveStep = Math.min(step, avail / Math.max(n - 1, 1));
  const ys = targets.map((t) => clamp(t, minY, maxY));

  for (let pass = 0; pass < 16; pass++) {
    // Forward push down
    for (let i = 1; i < n; i++) {
      if (ys[i] - ys[i - 1] < effectiveStep) {
        const mid = (ys[i] + ys[i - 1]) / 2;
        ys[i - 1] = mid - effectiveStep / 2;
        ys[i] = mid + effectiveStep / 2;
      }
    }
    // Clamp top & push downward if needed
    if (ys[0] < minY) {
      ys[0] = minY;
      for (let i = 1; i < n; i++) {
        if (ys[i] < ys[i - 1] + effectiveStep) {
          ys[i] = ys[i - 1] + effectiveStep;
        }
      }
    }
    // Clamp bottom & push upward if needed
    if (ys[n - 1] > maxY) {
      ys[n - 1] = maxY;
      for (let i = n - 2; i >= 0; i--) {
        if (ys[i] > ys[i + 1] - effectiveStep) {
          ys[i] = ys[i + 1] - effectiveStep;
        }
      }
    }
  }

  // Final exact sweep guarantees strict >= effectiveStep separation even in dense clusters
  ys[0] = clamp(ys[0], minY, maxY);
  for (let i = 1; i < n; i++) {
    if (ys[i] < ys[i - 1] + effectiveStep) {
      ys[i] = ys[i - 1] + effectiveStep;
    }
  }
  if (ys[n - 1] > maxY) {
    ys[n - 1] = maxY;
    for (let i = n - 2; i >= 0; i--) {
      if (ys[i] > ys[i + 1] - effectiveStep) {
        ys[i] = ys[i + 1] - effectiveStep;
      }
    }
  }

  return ys.map((y) => Math.round(y * 10) / 10);
}

/**
 * Deterministic, zero-overlap anatomical callout label solver for DiagramStage.
 *
 * Strategy 1 (Margin Callout Rails):
 *   When the plate leaves clean lateral margins on both sides of the viewport
 *   (e.g., Tarsus, Carpus, Skull Base, Limbs) AND every label fits vertically
 *   in balanced left/right columns, places all labels cleanly outside the plate
 *   sorted by Y so leader lines NEVER cross and the anatomy stays unobstructed.
 *
 * Strategy 2 (Full-Viewport Collision-Free Multi-Ring Solver):
 *   When zoomed in or displaying wide multi-pin landscape plates (Full Skeleton,
 *   Superficial Muscles), runs a prioritized bounding-box solver with pin-avoidance
 *   and vertical/horizontal relaxation so no two pills or pins overlap.
 */
export function solveDiagramLabels(
  inputs: DiagramLabelInput[],
  vp: DiagramViewportRect
): SolvedDiagramLabel[] {
  if (inputs.length === 0 || vp.width <= 0 || vp.height <= 0) return [];

  const n = inputs.length;
  const isNarrowViewport = vp.width < 520;
  const compactLevel: 0 | 1 | 2 =
    n <= 16 && !isNarrowViewport ? 0 : n <= 26 ? 1 : 2;
  const denseRailTight = n > 30 && vp.height < 520;
  const pillHeight =
    compactLevel === 0
      ? 24
      : compactLevel === 1
        ? isNarrowViewport && vp.height < 420
          ? 18
          : 21
        : n > 30 && vp.height < 400
          ? 15
          : n > 30 && vp.height < 455
            ? 16
            : n > 30 && vp.height < 520
              ? 18
              : 19;
  const charWidth =
    compactLevel === 0
      ? 6.4
      : compactLevel === 1
        ? isNarrowViewport
          ? 6.0
          : 6.2
        : isNarrowViewport
          ? 5.6
          : 5.9;
  const padX =
    compactLevel === 0
      ? 28
      : compactLevel === 1
        ? isNarrowViewport
          ? 22
          : 26
        : isNarrowViewport
          ? 20
          : 24;
  const maxWidth =
    compactLevel === 0
      ? Math.min(210, Math.max(130, Math.floor(vp.width * 0.34)))
      : compactLevel === 1
        ? Math.min(168, Math.max(72, Math.floor(vp.width * 0.28)))
        : Math.min(148, Math.max(70, Math.floor(vp.width * 0.24)));

  const padXEdge = isNarrowViewport ? 4 : 6;
  const railGap = isNarrowViewport ? 5 : 8;
  const padYEdge = denseRailTight || isNarrowViewport ? 6 : 10;
  const rowGap =
    compactLevel === 0
      ? 5
      : compactLevel === 1
        ? isNarrowViewport
          ? 2.5
          : 4
        : n > 30 && vp.height < 400
          ? 1.5
          : denseRailTight
            ? 2
            : 3;
  const minStepY = pillHeight + rowGap;

  // Check if Strategy 1 (Clean Left/Right Margin Callout Rails) fits cleanly!
  const leftMarginAvail = vp.plateLeft - padXEdge - railGap;
  const rightMarginAvail = vp.width - vp.plateRight - padXEdge - railGap;
  const minMarginForRails = isNarrowViewport ? 64 : 86;
  const maxPerRail = Math.floor((vp.height - padYEdge * 2 + rowGap) / minStepY);
  const canUseMarginRails =
    leftMarginAvail >= minMarginForRails &&
    rightMarginAvail >= minMarginForRails &&
    n <= maxPerRail * 2;

  if (canUseMarginRails) {
    const plateCenterX = (vp.plateLeft + vp.plateRight) / 2;
    const leftItems: DiagramLabelInput[] = [];
    const rightItems: DiagramLabelInput[] = [];

    for (const item of inputs) {
      if (item.x < plateCenterX) {
        leftItems.push(item);
      } else {
        rightItems.push(item);
      }
    }

    // Rebalance sides if one side exceeds rail capacity or is heavily skewed
    const targetMax = Math.min(maxPerRail, Math.ceil(n / 2) + 1);
    while (leftItems.length > targetMax && rightItems.length < maxPerRail) {
      // Move the rightmost item on the left side over to the right rail
      leftItems.sort((a, b) => b.x - a.x || a.y - b.y);
      rightItems.push(leftItems.shift()!);
    }
    while (rightItems.length > targetMax && leftItems.length < maxPerRail) {
      // Move the leftmost item on the right side over to the left rail
      rightItems.sort((a, b) => a.x - b.x || a.y - b.y);
      leftItems.push(rightItems.shift()!);
    }

    // Sort top-to-bottom by pin Y so leader lines NEVER cross!
    leftItems.sort((a, b) => a.y - b.y || a.x - b.x);
    rightItems.sort((a, b) => a.y - b.y || a.x - b.x);

    const railMaxLeft = Math.min(maxWidth, Math.floor(leftMarginAvail));
    const railMaxRight = Math.min(maxWidth, Math.floor(rightMarginAvail));
    const minCenterY = padYEdge + pillHeight / 2;
    const maxCenterY = vp.height - padYEdge - pillHeight / 2;

    const leftCenters = spreadColumnY(
      leftItems.map((i) => i.y),
      minCenterY,
      maxCenterY,
      minStepY
    );
    const rightCenters = spreadColumnY(
      rightItems.map((i) => i.y),
      minCenterY,
      maxCenterY,
      minStepY
    );

    const results = new Map<string, SolvedDiagramLabel>();

    const leftRailRightEdge = Math.max(
      padXEdge + 52,
      vp.plateLeft - railGap
    );
    leftItems.forEach((item, idx) => {
      const w = measurePillWidth(item.label, charWidth, padX, railMaxLeft);
      const pillX = clamp(leftRailRightEdge - w, padXEdge, vp.width - padXEdge - w);
      const pillY = Math.round((leftCenters[idx] - pillHeight / 2) * 10) / 10;
      const leader = buildLeaderPolyline(item.x, item.y, pillX, pillY, w, pillHeight);
      results.set(item.id, {
        id: item.id,
        pinX: item.x,
        pinY: item.y,
        pillX: Math.round(pillX * 10) / 10,
        pillY,
        pillWidth: w,
        pillHeight,
        maxWidth: railMaxLeft,
        compactLevel,
        ...leader,
      });
    });

    const rightRailLeftEdge = Math.min(
      vp.width - padXEdge - 52,
      vp.plateRight + railGap
    );
    rightItems.forEach((item, idx) => {
      const w = measurePillWidth(item.label, charWidth, padX, railMaxRight);
      const pillX = clamp(rightRailLeftEdge, padXEdge, vp.width - padXEdge - w);
      const pillY = Math.round((rightCenters[idx] - pillHeight / 2) * 10) / 10;
      const leader = buildLeaderPolyline(item.x, item.y, pillX, pillY, w, pillHeight);
      results.set(item.id, {
        id: item.id,
        pinX: item.x,
        pinY: item.y,
        pillX: Math.round(pillX * 10) / 10,
        pillY,
        pillWidth: w,
        pillHeight,
        maxWidth: railMaxRight,
        compactLevel,
        ...leader,
      });
    });

    return inputs.map((inp) => results.get(inp.id)!);
  }

  // Strategy 2: Full-Viewport Collision-Free Multi-Ring Solver (landscape / zoomed / high-density)
  const pinRadius = 11;
  const gap = 8;
  const margin = compactLevel === 2 ? 3 : 4;

  const pinBoxes: Box[] = inputs.map((p) => ({
    x1: p.x - pinRadius,
    y1: p.y - pinRadius,
    x2: p.x + pinRadius,
    y2: p.y + pinRadius,
  }));

  // Prioritize selected pins first, but NEVER re-sort on hover (re-sorting on hover
  // teleports pills out from under the cursor and causes flicker on dense muscle plates)
  const selectedPin = inputs.find((p) => p.isSelected) ?? null;
  const anchorX = selectedPin ? selectedPin.x : vp.width * 0.5;
  const anchorY = selectedPin ? selectedPin.y : vp.height * 0.5;

  const ordered = [...inputs].sort((a, b) => {
    const pa = a.isSelected ? 0 : 1;
    const pb = b.isSelected ? 0 : 1;
    if (pa !== pb) return pa - pb;
    if (isNarrowViewport) {
      const da = Math.hypot(a.x - anchorX, a.y - anchorY);
      const db = Math.hypot(b.x - anchorX, b.y - anchorY);
      if (Math.abs(da - db) > 0.5) return da - db;
    }
    return a.y - b.y || a.x - b.x;
  });

  const placedBoxes: Box[] = [];
  const results = new Map<string, SolvedDiagramLabel>();

  for (const pin of ordered) {
    const effectiveMaxW = pin.isSelected
      ? Math.max(maxWidth, Math.floor(vp.width - padXEdge * 2))
      : maxWidth;
    const w = measurePillWidth(pin.label, charWidth, padX, effectiveMaxW);
    const h = pillHeight;
    const prefRight = pin.x >= vp.width * 0.5;

    const candidates: Array<{ x: number; y: number; ring: number; bonus: number }> = [];
    const rightX = pin.x + pinRadius + gap;
    const leftX = pin.x - pinRadius - gap - w;
    const centerX = pin.x - w / 2;
    const midY = pin.y - h / 2;
    const topY = pin.y - pinRadius - gap - h;
    const bottomY = pin.y + pinRadius + gap;

    // Ring 0: immediate 8 positions
    candidates.push(
      { x: rightX, y: midY, ring: 0, bonus: prefRight ? -14 : 0 },
      { x: leftX, y: midY, ring: 0, bonus: !prefRight ? -14 : 0 },
      { x: centerX, y: topY, ring: 0, bonus: -4 },
      { x: centerX, y: bottomY, ring: 0, bonus: -2 },
      { x: rightX, y: topY, ring: 0, bonus: prefRight ? -6 : 4 },
      { x: leftX, y: topY, ring: 0, bonus: !prefRight ? -6 : 4 },
      { x: rightX, y: bottomY, ring: 0, bonus: prefRight ? -6 : 4 },
      { x: leftX, y: bottomY, ring: 0, bonus: !prefRight ? -6 : 4 }
    );

    // Expanding concentric search rings + viewport edge rails
    const steps = [
      { dx: 24, dy: 24, ring: 1 },
      { dx: 52, dy: 48, ring: 2 },
      { dx: 88, dy: 76, ring: 3 },
      { dx: 132, dy: 112, ring: 4 },
      { dx: 184, dy: 156, ring: 5 },
    ];
    for (const s of steps) {
      const xs = [
        pin.x + pinRadius + gap + s.dx,
        pin.x - pinRadius - gap - w - s.dx,
        centerX,
        padXEdge,
        vp.width - padXEdge - w,
      ];
      const ys = [
        midY - s.dy,
        midY + s.dy,
        midY,
        midY - s.dy * 1.45,
        midY + s.dy * 1.45,
        padYEdge,
        vp.height - padYEdge - h,
      ];
      for (const cx of xs) {
        for (const cy of ys) {
          const onPref = (prefRight && cx >= pin.x) || (!prefRight && cx + w <= pin.x);
          candidates.push({ x: cx, y: cy, ring: s.ring, bonus: onPref ? -6 : 0 });
        }
      }
    }

    let bestX = clamp(candidates[0].x, padXEdge, vp.width - padXEdge - w);
    let bestY = clamp(candidates[0].y, padYEdge, vp.height - padYEdge - h);
    let bestScore = Number.POSITIVE_INFINITY;

    for (const cand of candidates) {
      const x1 = clamp(cand.x, padXEdge, Math.max(padXEdge, vp.width - padXEdge - w));
      const y1 = clamp(cand.y, padYEdge, Math.max(padYEdge, vp.height - padYEdge - h));
      const rect: Box = { x1, y1, x2: x1 + w, y2: y1 + h };

      let score = 0;

      for (const pb of pinBoxes) {
        if (boxesOverlap(rect, pb, 2)) {
          score += 140_000 + overlapArea(rect, pb, 2) * 50;
        }
      }
      for (const placed of placedBoxes) {
        if (boxesOverlap(rect, placed, margin)) {
          score += 100_000 + overlapArea(rect, placed, margin) * 45;
        }
      }

      const clampDrift = Math.hypot(x1 - cand.x, y1 - cand.y);
      const nearestX = clamp(pin.x, x1, x1 + w);
      const nearestY = clamp(pin.y, y1, y1 + h);
      const dist = Math.hypot(nearestX - pin.x, nearestY - pin.y);
      score += dist * 1.7 + cand.ring * 10 + clampDrift * 1.6 + cand.bonus;

      if (score < bestScore) {
        bestScore = score;
        bestX = x1;
        bestY = y1;
      }
    }

    // Fallback grid scan if every ring candidate still collided (dense 30–42 pin plates)
    if (bestScore >= 100_000) {
      const stepX = Math.max(24, Math.floor((vp.width - w - padXEdge * 2) / 12));
      const stepY = pillHeight + margin;
      for (let gy = padYEdge; gy <= vp.height - padYEdge - h; gy += stepY) {
        for (let gx = padXEdge; gx <= vp.width - padXEdge - w; gx += stepX) {
          const rect: Box = { x1: gx, y1: gy, x2: gx + w, y2: gy + h };
          let score = 0;
          for (const pb of pinBoxes) {
            if (boxesOverlap(rect, pb, 2)) {
              score += 140_000 + overlapArea(rect, pb, 2) * 50;
            }
          }
          for (const placed of placedBoxes) {
            if (boxesOverlap(rect, placed, margin)) {
              score += 100_000 + overlapArea(rect, placed, margin) * 45;
            }
          }
          const nearestX = clamp(pin.x, gx, gx + w);
          const nearestY = clamp(pin.y, gy, gy + h);
          score += Math.hypot(nearestX - pin.x, nearestY - pin.y) * 1.7;
          if (score < bestScore) {
            bestScore = score;
            bestX = gx;
            bestY = gy;
          }
        }
      }
    }

    // On narrow mobile screens when zoomed in, skip secondary labels that cannot fit
    // without overlapping another label or pin (all pin dots stay visible and tappable).
    if (isNarrowViewport && !pin.isSelected && bestScore >= 100_000) {
      continue;
    }

    const finalBox: Box = { x1: bestX, y1: bestY, x2: bestX + w, y2: bestY + h };
    placedBoxes.push(finalBox);

    const leader = buildLeaderPolyline(pin.x, pin.y, bestX, bestY, w, h);
    results.set(pin.id, {
      id: pin.id,
      pinX: pin.x,
      pinY: pin.y,
      pillX: Math.round(bestX * 10) / 10,
      pillY: Math.round(bestY * 10) / 10,
      pillWidth: w,
      pillHeight: h,
      maxWidth,
      compactLevel,
      ...leader,
    });
  }

  return inputs
    .map((inp) => results.get(inp.id))
    .filter((item): item is SolvedDiagramLabel => Boolean(item));
}
