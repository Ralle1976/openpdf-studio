/**
 * Preview thumbnail for one saved vault entry: image, SVG path, or text fallback.
 */
import type { JSX } from 'react';

import type { SavedSignature } from '../core/signatureVault';

interface VaultPreviewProps {
  item: SavedSignature;
}

export function VaultPreview({ item }: VaultPreviewProps): JSX.Element {
  if (item.imageDataUrl) {
    return <img className="sigvault__thumbimg" src={item.imageDataUrl} alt="" />;
  }
  const strokes = item.strokes ?? [];
  if (item.svgPath || strokes.length > 0) {
    const path = item.svgPath ?? strokesToSvgPath(strokes);
    return (
      <svg className="sigvault__thumbsvg" viewBox="0 0 520 180" aria-hidden="true">
        <path
          d={path}
          fill="none"
          stroke={item.inkColor}
          strokeWidth={5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <span className="sigvault__thumbtext" style={{ color: item.inkColor }}>
      {item.text || item.name}
    </span>
  );
}

function strokesToSvgPath(strokes: Array<Array<{ x: number; y: number }>>): string {
  return strokes
    .map((stroke) => {
      const first = stroke[0];
      if (!first || stroke.length < 2) return `M${first?.x ?? 0} ${first?.y ?? 0}`;
      // Smooth Bézier curve through points: quadratic Bézier to midpoints
      const cp1x = (first.x + stroke[1]!.x) / 2;
      const cp1y = (first.y + stroke[1]!.y) / 2;
      let d = `M${first.x} ${first.y} Q${cp1x} ${cp1y} ${stroke[1]!.x} ${stroke[1]!.y}`;
      for (let i = 1; i < stroke.length - 1; i++) {
        const cp1x2 = (stroke[i]!.x + stroke[i + 1]!.x) / 2;
        const cp1y2 = (stroke[i]!.y + stroke[i + 1]!.y) / 2;
        d += ` Q${stroke[i]!.x} ${stroke[i]!.y} ${cp1x2} ${cp1y2}`;
      }
      return d;
    })
    .join(' ');
}
