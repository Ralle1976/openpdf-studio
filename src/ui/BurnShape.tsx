import type { PageViewport } from 'pdfjs-dist';

import { displayedRect } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { BurnLayer } from '../core/types';
import { BurnText } from './BurnText';
import { displayedPolygon, toViewport } from './overlayGeometry';

interface BurnShapeProps {
  layer: BurnLayer;
  box: PageBox;
  rotation: number;
  scale: number;
  /** The layer is picked in the inspector. */
  selected: boolean;
  viewport: PageViewport | null;
}

/**
 * One layer of burned ink.
 *
 * A layer is drawn the way the export will draw it: the text runs in the
 * direction the layer carries, and the shapes cover the same area.
 */
export function BurnShape({ layer, box, rotation, scale, selected, viewport }: BurnShapeProps) {
  const className = `burn burn--${layer.kind}${selected ? ' burn--selected' : ''}`;

  if (layer.kind === 'redaction') {
    return (
      <polygon
        className={className}
        points={displayedPolygon(viewport, box, rotation, displayedRect(box, rotation, layer.rect))}
      />
    );
  }

  if (layer.kind === 'signature' && layer.strokes.length > 0) {
    const path = layer.strokes
      .map((stroke) =>
        stroke
          .map((point, index) => {
            const drawn = toViewport(viewport, point);
            return `${index === 0 ? 'M' : 'L'} ${drawn.x.toFixed(2)} ${drawn.y.toFixed(2)}`;
          })
          .join(' '),
      )
      .join(' ');

    return (
      <path
        className={className}
        d={path}
        fill="none"
        stroke={layer.color}
        strokeWidth={Math.max(1.2, 1.4 * scale)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  }

  const displayed = layer.kind === 'stamp' ? displayedRect(box, rotation, layer.rect) : null;
  const gap = displayed ? Math.min(3.5, Math.min(displayed.width, displayed.height) * 0.14) : 0;
  const frame =
    layer.kind === 'stamp' && displayed ? (
      <>
        <polygon
          className="burn__frame"
          style={{ stroke: layer.color, strokeWidth: Math.max(1.2, 1.8 * scale) }}
          points={displayedPolygon(viewport, box, rotation, displayed)}
        />
        {displayed.width > 16 && displayed.height > 14 && gap >= 1 && (
          <polygon
            className="burn__frame burn__frame--inner"
            style={{ stroke: layer.color, strokeWidth: Math.max(0.6, 0.75 * scale) }}
            points={displayedPolygon(viewport, box, rotation, {
              x: displayed.x + gap,
              y: displayed.y + gap,
              width: displayed.width - gap * 2,
              height: displayed.height - gap * 2,
            })}
          />
        )}
      </>
    ) : null;

  return (
    <g className={className}>
      {frame}
      <BurnText layer={layer} box={box} rotation={rotation} scale={scale} viewport={viewport} />
    </g>
  );
}
