export interface PageSpan {
  position: number;
  /** The distance from the top edge of the port, in pixels; negative above it. */
  top: number;
  bottom: number;
}

/**
 * The page under the middle of the port.
 *
 * A middle that falls into the gap between two pages names the page whose edge
 * is nearer. Two pages beside each other share the middle (§12): of them, the
 * page named by `keep` — the one that is active — stays the nearest.
 */
export function pageUnderMiddle(
  spans: readonly PageSpan[],
  middle: number,
  keep?: number | null,
): number | null {
  let nearest: PageSpan | null = null;
  let distance = Infinity;
  for (const span of spans) {
    const gap = span.top > middle ? span.top - middle : Math.max(0, middle - span.bottom);
    const holds = gap === distance && span.position === keep && nearest?.position !== keep;
    if (gap < distance || holds) {
      nearest = span;
      distance = gap;
    }
  }
  return nearest?.position ?? null;
}

/** The height of the part of a page that lies inside the port. */
export function visibleHeight(span: PageSpan, portHeight: number): number {
  return Math.max(0, Math.min(span.bottom, portHeight) - Math.max(span.top, 0));
}

/** Where a page lies sideways, counted from the left edge of what the port shows. */
export interface PageSide {
  left: number;
  right: number;
}

/**
 * Where the port has to stand sideways for a page to be in view, moving as
 * little as it has to — what `inline: 'nearest'` does.
 *
 * `view` is what the port shows now. A page in view leaves it there. A page
 * wider than the view is not moved while its left edge can be seen — pulling
 * it back would hide the part being read — and comes back by its right edge
 * when it hangs over the left one. Any other page is put in view whole, by
 * the edge that is nearer.
 */
export function nearestScrollLeft(page: PageSide, view: PageSide): number {
  const width = view.right - view.left;
  if (page.left >= view.left && page.right <= view.right) return view.left;
  if (page.right - page.left > width) {
    const hangs = page.left < view.left && page.right > view.left;
    return hangs ? page.right - width : view.left;
  }
  return page.left < view.right ? page.left : page.right - width;
}
