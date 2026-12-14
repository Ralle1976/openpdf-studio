/**
 * SVG overlay for vector drawing markups (line, arrow, ellipse, freehand ink)
 * and calibrated distance measurements rendered in viewport space (Wave P4).
 */
import type { PageViewport } from 'pdfjs-dist';

import { arrowHeadVertices, drawingBounds } from '../core/drawing';
import type { DrawingMark } from '../core/drawing';
import { formatMeasuredDistance } from '../core/measure';
import type { DistanceMeasurement, MeasureUnit } from '../core/measure';
import type { Point, Tool } from '../core/types';
import { toViewport } from './overlayGeometry';

export interface ActiveDrawPreview {
  tool: Tool | null;
  startScreen: Point;
  endScreen: Point;
  strokesScreen?: readonly Point[][];
  startUser: Point;
  endUser: Point;
  color: string;
  strokeWidth: number;
  measureUnit: MeasureUnit;
  measureScaleRatio: number;
}

interface DrawMeasureOverlayProps {
  drawings?: readonly DrawingMark[];
  measurements?: readonly DistanceMeasurement[];
  viewport: PageViewport | null;
  scale: number;
  preview?: ActiveDrawPreview | null;
}

function tickEnds(a: Point, b: Point, size = 5): [Point, Point][] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return [];
  const nx = (-dy / len) * size;
  const ny = (dx / len) * size;
  return [
    [{ x: a.x - nx, y: a.y - ny }, { x: a.x + nx, y: a.y + ny }],
    [{ x: b.x - nx, y: b.y - ny }, { x: b.x + nx, y: b.y + ny }],
  ];
}

export function DrawMeasureOverlay({
  drawings = [],
  measurements = [],
  viewport,
  scale,
  preview = null,
}: DrawMeasureOverlayProps) {
  return (
    <g className="draw-measure-layer">
      {drawings.map((mark) => {
        const strokeWidth = Math.max(1, mark.strokeWidth * scale);
        if (mark.kind === 'ink') {
          const d = mark.strokes
            .map((stroke) =>
              stroke
                .map((pt, idx) => {
                  const p = toViewport(viewport, pt);
                  return `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
                })
                .join(' '),
            )
            .filter(Boolean)
            .join(' ');
          return d ? (
            <path
              key={mark.id}
              className="draw__ink"
              d={d}
              fill="none"
              stroke={mark.color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={mark.opacity}
            />
          ) : null;
        }

        const p1 = toViewport(viewport, mark.start);
        const p2 = toViewport(viewport, mark.end);
        if (mark.kind === 'ellipse') {
          const box = drawingBounds(p1, p2);
          return (
            <ellipse
              key={mark.id}
              className="draw__ellipse"
              cx={box.x + box.width / 2}
              cy={box.y + box.height / 2}
              rx={box.width / 2}
              ry={box.height / 2}
              fill="none"
              stroke={mark.color}
              strokeWidth={strokeWidth}
              opacity={mark.opacity}
            />
          );
        }

        const head = mark.kind === 'arrow' ? arrowHeadVertices(mark.start, mark.end, mark.strokeWidth) : null;
        const headPts = head ? head.map((pt) => toViewport(viewport, pt)) : null;
        return (
          <g key={mark.id} opacity={mark.opacity}>
            <line
              className="draw__line"
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={mark.color}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
            {headPts && (
              <polyline
                fill="none"
                stroke={mark.color}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={`${headPts[0]!.x.toFixed(1)},${headPts[0]!.y.toFixed(1)} ${headPts[1]!.x.toFixed(1)},${headPts[1]!.y.toFixed(1)} ${headPts[2]!.x.toFixed(1)},${headPts[2]!.y.toFixed(1)}`}
              />
            )}
          </g>
        );
      })}

      {measurements.map((item) => {
        const p1 = toViewport(viewport, item.start);
        const p2 = toViewport(viewport, item.end);
        const ticks = tickEnds(p1, p2);
        const readout = formatMeasuredDistance(item.start, item.end, item.unit, item.scaleRatio).text;
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        return (
          <g key={item.id} className="measure-item">
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={item.color}
              strokeWidth={1.8}
              strokeDasharray="4 3"
            />
            {ticks.map(([t1, t2], idx) => (
              <line
                key={idx}
                x1={t1.x}
                y1={t1.y}
                x2={t2.x}
                y2={t2.y}
                stroke={item.color}
                strokeWidth={1.8}
              />
            ))}
            <g transform={`translate(${mx.toFixed(1)}, ${Math.max(18, my - 10).toFixed(1)})`}>
              <rect x={-2} y={-12} width={Math.max(54, readout.length * 7.2 + 8)} height={16} rx={4} fill="#0f172a" />
              <text x={4} y={0} fill="#f8fafc" fontSize={10.5} fontWeight={600}>
                {readout}
              </text>
            </g>
          </g>
        );
      })}

      {preview && preview.tool === 'measure-distance' && (
        <g className="measure-preview" data-testid="measure-live-readout">
          <line
            x1={preview.startScreen.x}
            y1={preview.startScreen.y}
            x2={preview.endScreen.x}
            y2={preview.endScreen.y}
            stroke="#0ea5e9"
            strokeWidth={2}
            strokeDasharray="4 2"
          />
          <g
            transform={`translate(${((preview.startScreen.x + preview.endScreen.x) / 2).toFixed(1)}, ${Math.max(20, (preview.startScreen.y + preview.endScreen.y) / 2 - 12).toFixed(1)})`}
          >
            <rect x={-2} y={-12} width={76} height={17} rx={4} fill="#0284c7" />
            <text x={4} y={0} fill="#ffffff" fontSize={11} fontWeight={700}>
              {
                formatMeasuredDistance(
                  preview.startUser,
                  preview.endUser,
                  preview.measureUnit,
                  preview.measureScaleRatio,
                ).text
              }
            </text>
          </g>
        </g>
      )}

      {preview &&
        preview.tool &&
        ['draw-line', 'draw-arrow', 'draw-ellipse', 'draw-ink'].includes(preview.tool) && (
          <g className="draw-preview">
            {preview.tool === 'draw-ink' && preview.strokesScreen && preview.strokesScreen.length > 0 ? (
              <path
                d={preview.strokesScreen
                  .map((stroke) =>
                    stroke
                      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                      .join(' '),
                  )
                  .join(' ')}
                fill="none"
                stroke={preview.color}
                strokeWidth={Math.max(1, preview.strokeWidth * scale)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : preview.tool === 'draw-ellipse' ? (
              <ellipse
                cx={(preview.startScreen.x + preview.endScreen.x) / 2}
                cy={(preview.startScreen.y + preview.endScreen.y) / 2}
                rx={Math.abs(preview.endScreen.x - preview.startScreen.x) / 2}
                ry={Math.abs(preview.endScreen.y - preview.startScreen.y) / 2}
                fill="none"
                stroke={preview.color}
                strokeWidth={Math.max(1, preview.strokeWidth * scale)}
              />
            ) : (
              <line
                x1={preview.startScreen.x}
                y1={preview.startScreen.y}
                x2={preview.endScreen.x}
                y2={preview.endScreen.y}
                stroke={preview.color}
                strokeWidth={Math.max(1, preview.strokeWidth * scale)}
              />
            )}
          </g>
        )}
    </g>
  );
}
