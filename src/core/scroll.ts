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
