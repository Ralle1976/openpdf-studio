/**
 * Touch-safe hit geometry for interactive AcroForm widgets on a PDF sheet.
 *
 * A PDF widget scaled to fit a narrow screen can shrink to 10 × 10 px
 * (checkboxes, radios) or 14 px tall (single-line inputs). Every interactive
 * control keeps its exact PDF visual rectangle while its invisible hit area
 * expands to at least `MIN_FIELD_TOUCH_PX` (44 × 44 CSS px) centered on the
 * widget. When two widgets sit closer than 44 px, each expanded hit box is
 * clipped along the midpoint of the visual edge gap between the two widgets
 * so a tap anywhere inside any widget's PDF rectangle (and its Voronoi share
 * of the surrounding margin) always reaches that widget and never a sibling.
 */

export const MIN_FIELD_TOUCH_PX = 44;

export interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ClipInset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FieldHitBox {
  /** Exact PDF widget rectangle in CSS pixels. */
  visual: BoxRect;
  /** Expanded hit-target rectangle in CSS pixels (at least `minSize × minSize`). */
  hit: BoxRect;
  /** Horizontal expansion added to each side of `visual`. */
  padX: number;
  /** Vertical expansion added to each side of `visual`. */
  padY: number;
  /** Optional `clip-path: inset(...)` trimming overlap past neighbor edge-gap midpoints. */
  clip: ClipInset | null;
}

function rectsOverlap(a: BoxRect, b: BoxRect): boolean {
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

/**
 * Computes `>= minSize × minSize` hit boxes and edge-gap midpoint clips for
 * all visible widgets on one page.
 */
export function computeFieldHitBoxes(
  visualBoxes: readonly BoxRect[],
  minSize = MIN_FIELD_TOUCH_PX,
): FieldHitBox[] {
  const expanded = visualBoxes.map((visual) => {
    const padX = Math.max(0, (minSize - visual.width) / 2);
    const padY = Math.max(0, (minSize - visual.height) / 2);
    const hit: BoxRect = {
      left: visual.left - padX,
      top: visual.top - padY,
      width: visual.width + padX * 2,
      height: visual.height + padY * 2,
    };
    return {
      visual,
      hit,
      padX,
      padY,
      right: visual.left + visual.width,
      bottom: visual.top + visual.height,
      cx: visual.left + visual.width / 2,
      cy: visual.top + visual.height / 2,
    };
  });

  return expanded.map((current, i) => {
    let top = 0;
    let right = 0;
    let bottom = 0;
    let left = 0;

    for (let j = 0; j < expanded.length; j++) {
      if (i === j) continue;
      const other = expanded[j]!;
      if (!rectsOverlap(current.hit, other.hit)) continue;

      // Measure edge-to-edge visual gaps (positive = separated, <= 0 = overlapping/touching).
      const gapBelow = other.visual.top - current.bottom;
      const gapAbove = current.visual.top - other.bottom;
      const gapY = Math.max(gapBelow, gapAbove);

      const gapRight = other.visual.left - current.right;
      const gapLeft = current.visual.left - other.right;
      const gapX = Math.max(gapRight, gapLeft);

      const dx = other.cx - current.cx;
      const dy = other.cy - current.cy;
      if (dx === 0 && dy === 0) continue;

      // Prefer the axis along which the visual PDF rectangles are actually separated.
      // Only fall back to center deltas when the visual rectangles themselves overlap.
      let clipVertically: boolean;
      if (gapY > 0 && gapX <= 0) {
        clipVertically = true;
      } else if (gapX > 0 && gapY <= 0) {
        clipVertically = false;
      } else if (gapY > 0 && gapX > 0) {
        clipVertically = gapY >= gapX;
      } else {
        clipVertically = Math.abs(dy) >= Math.abs(dx);
      }

      if (clipVertically) {
        if (gapBelow >= gapAbove && (gapBelow > 0 || dy > 0)) {
          // Neighbor is below: split the visual gap, never trimming inside current.visual.
          const boundary =
            gapBelow > 0
              ? current.bottom + gapBelow / 2
              : Math.max((current.cy + other.cy) / 2, current.cy + 1);
          const trim = current.hit.top + current.hit.height - boundary;
          if (trim > bottom) bottom = trim;
        } else {
          // Neighbor is above: split the visual gap, never trimming inside current.visual.
          const boundary =
            gapAbove > 0
              ? current.visual.top - gapAbove / 2
              : Math.min((current.cy + other.cy) / 2, current.cy - 1);
          const trim = boundary - current.hit.top;
          if (trim > top) top = trim;
        }
      } else if (gapRight >= gapLeft && (gapRight > 0 || dx > 0)) {
        // Neighbor is to the right: split the visual gap, never trimming inside current.visual.
        const boundary =
          gapRight > 0
            ? current.right + gapRight / 2
            : Math.max((current.cx + other.cx) / 2, current.cx + 1);
        const trim = current.hit.left + current.hit.width - boundary;
        if (trim > right) right = trim;
      } else {
        // Neighbor is to the left: split the visual gap, never trimming inside current.visual.
        const boundary =
          gapLeft > 0
            ? current.visual.left - gapLeft / 2
            : Math.min((current.cx + other.cx) / 2, current.cx - 1);
        const trim = boundary - current.hit.left;
        if (trim > left) left = trim;
      }
    }

    // Clamp clips so the hit box never collapses across its own opposite edge.
    const maxVertical = Math.max(0, current.hit.height - 2);
    const maxHorizontal = Math.max(0, current.hit.width - 2);
    top = Math.min(Math.max(0, top), maxVertical);
    bottom = Math.min(Math.max(0, bottom), Math.max(0, maxVertical - top));
    left = Math.min(Math.max(0, left), maxHorizontal);
    right = Math.min(Math.max(0, right), Math.max(0, maxHorizontal - left));

    const hasClip = top > 0.05 || right > 0.05 || bottom > 0.05 || left > 0.05;
    return {
      visual: current.visual,
      hit: current.hit,
      padX: current.padX,
      padY: current.padY,
      clip: hasClip
        ? {
            top: Math.round(top * 100) / 100,
            right: Math.round(right * 100) / 100,
            bottom: Math.round(bottom * 100) / 100,
            left: Math.round(left * 100) / 100,
          }
        : null,
    };
  });
}
