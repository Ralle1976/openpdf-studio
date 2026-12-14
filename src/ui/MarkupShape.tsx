import type { PageViewport } from 'pdfjs-dist';

import type { Markup, Point, Quad } from '../core/types';
import { polygon, toViewport } from './overlayGeometry';

interface MarkupShapeProps {
  markup: Markup;
  /** One quad of the markup — the annotation follows the lines of the text. */
  quad: Quad;
  viewport: PageViewport | null;
}

/**
 * One quad of an annotation, drawn the way the export draws it.
 *
 * A note is a small square in the colour of the ink, a box is only an outline
 * and everything else is filled with the ink of the markup.
 */
export function MarkupShape({ markup, quad, viewport }: MarkupShapeProps) {
  const drawn: Point[] = [
    { x: quad.x1, y: quad.y1 },
    { x: quad.x2, y: quad.y1 },
    { x: quad.x2, y: quad.y2 },
    { x: quad.x1, y: quad.y2 },
  ].map((corner) => toViewport(viewport, corner));
  const points = polygon(drawn);
  const anchor = drawn[0]!;

  if (markup.kind === 'note') {
    return (
      <rect
        className="mark mark--note"
        x={anchor.x}
        y={anchor.y}
        width="14"
        height="14"
        fill={markup.color}
        fillOpacity="0.9"
      />
    );
  }

  if (markup.kind === 'box') {
    return (
      <polygon
        className="mark mark--box"
        points={points}
        fill="none"
        stroke={markup.color}
        strokeWidth="1.5"
      />
    );
  }

  return (
    <polygon
      className={`mark mark--${markup.kind}`}
      points={points}
      fill={markup.color}
      fillOpacity={markup.opacity * (markup.kind === 'highlight' ? 0.4 : 0.85)}
      stroke={markup.kind === 'highlight' ? 'none' : markup.color}
      strokeWidth="1.5"
    />
  );
}
