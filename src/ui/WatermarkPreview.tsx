import type { JSX } from 'react';

import type { WatermarkConfig } from '../core/watermark';
import { useWords } from './locale';
import { fillWords } from './words';

/** The page the preview draws on, in points: the sheet of the sample document. */
const SHEET = { width: 595, height: 842 };

/**
 * The mark on a page, drawn the way the export draws it.
 *
 * The panel used to ask for a size, an opacity and an angle and show none of
 * them: the reader had to export a file to see what the numbers did.
 */
export function WatermarkPreview({ config }: { config: WatermarkConfig }): JSX.Element {
  const t = useWords();
  const centre = { x: SHEET.width / 2, y: SHEET.height / 2 };
  return (
    <svg
      className="watermarkpanel__preview"
      viewBox={`0 0 ${SHEET.width} ${SHEET.height}`}
      role="img"
      aria-label={fillWords(
        t,
        'The mark {text} on a page, {size} pt, opacity {opacity}, at {angle}°',
        { text: config.text || '(empty)', size: config.fontSize, opacity: config.opacity, angle: config.angle },
      )}
    >
      <rect className="watermarkpanel__sheet" x="0" y="0" width={SHEET.width} height={SHEET.height} />
      {/* The angle of the export counts counter-clockwise on a sheet whose y
       * axis points up; the y axis of an SVG points down. */}
      <text
        x={centre.x}
        y={centre.y}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={config.fontSize}
        fill={config.color}
        fillOpacity={config.opacity}
        transform={`rotate(${-config.angle} ${centre.x} ${centre.y})`}
      >
        {config.text}
      </text>
    </svg>
  );
}
