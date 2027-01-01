import type { PageViewport } from 'pdfjs-dist';

import { burnLines, lineHeight, strokesCarryInk, textAnchor } from '../core/burn';
import { displayedRect } from '../core/frame';
import type { PageBox } from '../core/frame';
import { getTypePreset } from '../core/signatureVault';
import type { BurnLayer } from '../core/types';
import { BurnText } from './BurnText';
import { displayedPolygon, toViewport, viewportBox } from './overlayGeometry';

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

  if (layer.kind === 'signature') {
    if (layer.imageDataUrl) {
      const boxScreen = viewportBox(viewport, layer.rect);
      return (
        <image
          className={className}
          href={layer.imageDataUrl}
          x={boxScreen.left}
          y={boxScreen.top}
          width={Math.max(1, boxScreen.width)}
          height={Math.max(1, boxScreen.height)}
          preserveAspectRatio="none"
          opacity={layer.opacity}
        />
      );
    }

    if (layer.quickMark === 'dot') {
      const boxScreen = viewportBox(viewport, layer.rect);
      return (
        <circle
          className={className}
          cx={boxScreen.left + boxScreen.width / 2}
          cy={boxScreen.top + boxScreen.height / 2}
          r={Math.max(2, Math.min(boxScreen.width, boxScreen.height) * 0.35)}
          fill={layer.color}
          fillOpacity={layer.opacity}
        />
      );
    }

    if (layer.quickMark === 'circle') {
      const boxScreen = viewportBox(viewport, layer.rect);
      return (
        <ellipse
          className={className}
          cx={boxScreen.left + boxScreen.width / 2}
          cy={boxScreen.top + boxScreen.height / 2}
          rx={Math.max(2, boxScreen.width / 2 - 1)}
          ry={Math.max(2, boxScreen.height / 2 - 1)}
          fill="none"
          stroke={layer.color}
          strokeWidth={Math.max(1.2, (layer.strokeWidth ?? 2) * scale)}
          strokeOpacity={layer.opacity}
        />
      );
    }

    if (strokesCarryInk(layer.strokes)) {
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
          strokeWidth={Math.max(1.2, (layer.strokeWidth ?? 1.4) * scale)}
          strokeOpacity={layer.opacity}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }

    if (layer.fontPreset) {
      const spec = getTypePreset(layer.fontPreset);
      const lines = burnLines(layer.text);
      const drawn = toViewport(viewport, textAnchor(layer.rect, layer.angle, layer.fontSize));
      const canonicalAngle = layer.angle - rotation;
      const step = lineHeight(layer.fontSize) * scale;
      return (
        <g className={className}>
          <g transform={`rotate(${-canonicalAngle} ${drawn.x.toFixed(2)} ${drawn.y.toFixed(2)})`}>
            {lines.map((line, index) => (
              <text
                key={index}
                className="burn__text"
                style={{
                  fontFamily: spec.fontFamily,
                  fontStyle: spec.fontStyle,
                  fontWeight: spec.fontWeight,
                }}
                x={drawn.x}
                y={drawn.y + index * step}
                fontSize={layer.fontSize * scale}
                fill={layer.color}
                fillOpacity={layer.opacity}
              >
                {line}
              </text>
            ))}
          </g>
        </g>
      );
    }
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
