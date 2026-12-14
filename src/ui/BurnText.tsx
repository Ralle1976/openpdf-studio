import type { PageViewport } from 'pdfjs-dist';

import { burnLines, centredBaseline, lineHeight, textAnchor, textUp } from '../core/burn';
import { displayedRect, displayedSize, displayedToUser } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { BurnLayer, Rect } from '../core/types';
import { familyStack, measureText } from './measure';
import { toViewport } from './overlayGeometry';

interface BurnTextProps {
  layer: BurnLayer;
  box: PageBox;
  rotation: number;
  scale: number;
  viewport: PageViewport | null;
}

function fitStampSize(lines: readonly string[], desired: number, maxWidth: number, minSize: number): number {
  const widest = Math.max(1, ...lines.map((line) => measureText(line, desired)));
  if (widest <= maxWidth) return desired;
  return Math.max(minSize, Math.floor(((desired * maxWidth) / widest) * 10) / 10);
}

function StampText({ layer, box, rotation, scale, viewport }: BurnTextProps) {
  const area = displayedRect(box, rotation, layer.rect);
  const canonicalAngle = layer.angle - rotation;
  const innerWidth = Math.max(20, area.width - 14);
  const lines = burnLines(layer.text);
  const sub = layer.subline?.trim() ?? '';

  if (!sub) {
    const fitted = fitStampSize(lines, Math.min(layer.fontSize, Math.max(8, area.height * 0.56)), innerWidth, 7);
    const widest = Math.max(0, ...lines.map((line) => measureText(line, fitted)));
    const anchor = centredBaseline(area, canonicalAngle, widest, fitted, lines.length);
    const drawn = toViewport(viewport, displayedToUser(box, rotation, anchor));
    const step = lineHeight(fitted) * scale;
    return (
      <g transform={`rotate(${-canonicalAngle} ${drawn.x.toFixed(2)} ${drawn.y.toFixed(2)})`}>
        {lines.map((line, index) => (
          <text
            key={index}
            className="burn__text"
            style={{ fontFamily: familyStack('sans'), fontWeight: 700 }}
            x={drawn.x}
            y={drawn.y + index * step}
            fontSize={fitted * scale}
            fill={layer.color}
            fillOpacity={layer.opacity}
          >
            {line}
          </text>
        ))}
      </g>
    );
  }

  const titleSize = fitStampSize(lines, Math.min(layer.fontSize, Math.max(8, area.height * 0.36)), innerWidth, 7);
  const subSize = fitStampSize([sub], Math.max(6.5, Math.min(titleSize * 0.56, 11)), innerWidth, 6);
  const up = textUp(canonicalAngle);
  const titleShift = subSize * 0.65;
  const subShift = -(titleSize * 0.65);

  const titleArea: Rect = { ...area, x: area.x + up.x * titleShift, y: area.y + up.y * titleShift };
  const subArea: Rect = { ...area, x: area.x + up.x * subShift, y: area.y + up.y * subShift };

  const titleWidth = Math.max(0, ...lines.map((line) => measureText(line, titleSize)));
  const titleAnchor = centredBaseline(titleArea, canonicalAngle, titleWidth, titleSize, lines.length);
  const titleDrawn = toViewport(viewport, displayedToUser(box, rotation, titleAnchor));
  const titleStep = lineHeight(titleSize) * scale;

  const subWidth = measureText(sub, subSize);
  const subAnchor = centredBaseline(subArea, canonicalAngle, subWidth, subSize, 1);
  const subDrawn = toViewport(viewport, displayedToUser(box, rotation, subAnchor));

  return (
    <>
      <g transform={`rotate(${-canonicalAngle} ${titleDrawn.x.toFixed(2)} ${titleDrawn.y.toFixed(2)})`}>
        {lines.map((line, index) => (
          <text
            key={index}
            className="burn__text"
            style={{ fontFamily: familyStack('sans'), fontWeight: 700 }}
            x={titleDrawn.x}
            y={titleDrawn.y + index * titleStep}
            fontSize={titleSize * scale}
            fill={layer.color}
            fillOpacity={layer.opacity}
          >
            {line}
          </text>
        ))}
      </g>
      <g transform={`rotate(${-canonicalAngle} ${subDrawn.x.toFixed(2)} ${subDrawn.y.toFixed(2)})`}>
        <text
          className="burn__text"
          style={{ fontFamily: familyStack('sans') }}
          x={subDrawn.x}
          y={subDrawn.y}
          fontSize={subSize * scale}
          fill={layer.color}
          fillOpacity={layer.opacity}
        >
          {sub}
        </text>
      </g>
    </>
  );
}

/**
 * The text of a layer.
 *
 * A watermark is centred on the whole page, every other text stands on the
 * rectangle of its layer.
 */
export function BurnText({ layer, box, rotation, scale, viewport }: BurnTextProps) {
  const lines = burnLines(layer.text);
  if (lines.length === 0) return null;

  if (layer.kind === 'stamp') {
    return <StampText layer={layer} box={box} rotation={rotation} scale={scale} viewport={viewport} />;
  }

  const isWatermark = layer.kind === 'watermark';
  const area = isWatermark
    ? { x: 0, y: 0, ...displayedSize(box, rotation) }
    : displayedRect(box, rotation, layer.rect);

  const canonicalAngle = layer.angle - rotation;
  const width = measureText(lines[0] ?? '', layer.fontSize);
  const anchor = isWatermark
    ? centredBaseline(area, canonicalAngle, width, layer.fontSize, lines.length)
    : textAnchor(layer.rect, layer.angle, layer.fontSize);

  const drawn = toViewport(viewport, isWatermark ? displayedToUser(box, rotation, anchor) : anchor);
  const step = lineHeight(layer.fontSize) * scale;

  return (
    <g transform={`rotate(${-canonicalAngle} ${drawn.x.toFixed(2)} ${drawn.y.toFixed(2)})`}>
      {lines.map((line, index) => (
        <text
          key={index}
          className="burn__text"
          style={{ fontFamily: familyStack('sans') }}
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
  );
}
