import { useId } from 'react';
import type { CSSProperties } from 'react';
import type { PageViewport } from 'pdfjs-dist';

import { isChecked } from '../core/acroform';
import type { FormField, FormWidget } from '../core/acroform';
import { fieldTextLayout } from '../core/fieldLines';
import { inkCss } from '../core/fieldInk';
import { familyStack, fieldFamily, measureText } from './measure';
import { userMatrix } from './overlayGeometry';

interface TypedFieldShapeProps {
  field: FormField;
  widget: FormWidget;
  /** The value the user typed, which is not the value the document carries. */
  value: string;
  viewport: PageViewport | null;
}

/**
 * The value the user typed, written into the box of its widget.
 *
 * The look of the source keeps the value of the file on the page, so without
 * this the workbench would hold a value the user cannot see. The layout hands
 * the lines the width of the box makes: a field of more lines than one wraps
 * where a word ends, and the box cuts off what still runs past it. The value
 * is turned with the page, the way a reader writes it into a field. A box the
 * file paints a background of its own keeps it: the paper under the value
 * carries the colour the box names (/MK /BG), and the wash of the workbench
 * stands only where the file names none.
 */
export function TypedFieldShape({ field, widget, value, viewport }: TypedFieldShapeProps) {
  const clip = `typed${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const { rect } = widget;
  if (rect.width <= 0 || rect.height <= 0) return null;

  const matrix = userMatrix(viewport, rect);
  // The paper carries the colour the box names; the wash of the workbench
  // stands only where the file names none (§4.13).
  const paper = widget.tint ? { fill: inkCss(widget.tint) } : undefined;
  // The ink is the colour the field draws its value with; the grey of the
  // workbench stands where the field names none (§4.13).
  const ink = field.textColor ? { fill: inkCss(field.textColor) } : undefined;

  if (field.kind === 'radio') {
    const on = widget.onValue;
    if (on !== value) {
      // The choice stands in another widget of the group. This widget was the
      // one the file chose: its look still paints the dot of the file, and the
      // paper takes it out of the way the way it does under a typed value.
      if (on !== field.value) return null;
      return (
        <g className="field field--typed" transform={matrix}>
          <rect className="field__paper" style={paper} x={0} y={0} width={rect.width} height={rect.height} />
        </g>
      );
    }
    // The chosen widget carries the paper of the workbench and the dot on top
    // of it: the choice the user made stands on the page, washed, until the
    // file is written.
    const radius = Math.min(rect.width, rect.height) * 0.28;
    return (
      <g className="field field--typed" transform={matrix}>
        <rect className="field__paper" style={paper} x={0} y={0} width={rect.width} height={rect.height} />
        <circle className="field__dot" cx={rect.width / 2} cy={rect.height / 2} r={radius} />
      </g>
    );
  }

  if (field.kind === 'checkbox') {
    // The frame of the box belongs to the look of the source; a ticked box
    // carries the paper of the workbench and its check on top of it, the way
    // a reader draws a box the user ticked.
    if (!isChecked(value)) return null;
    return (
      <g className="field field--typed" transform={matrix}>
        <rect className="field__paper" style={paper} x={0} y={0} width={rect.width} height={rect.height} />
        <path
          className="field__check"
          d={`M ${rect.width * 0.2} ${rect.height * 0.52} L ${rect.width * 0.42} ${rect.height * 0.3} L ${rect.width * 0.8} ${rect.height * 0.74}`}
          strokeWidth={Math.min(rect.width, rect.height) * 0.12}
        />
      </g>
    );
  }

  const layout = fieldTextLayout(value, field, rect, (text, size) =>
    measureText(text, size, fieldFamily(field.font)),
  );

  return (
    <g className="field field--typed" transform={matrix}>
      <clipPath id={clip}>
        <rect x={0} y={0} width={rect.width} height={rect.height} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        {/* The look of the source still paints the value of the file inside
         * this box. The typed value takes the place of that look: without the
         * paper under it the two values would stand on each other and neither
         * could be read. */}
        <rect className="field__paper" style={paper} x={0} y={0} width={rect.width} height={rect.height} />
        {layout.lines.map((line, index) => {
          const baseline = layout.first - index * layout.lineHeight;
          return (
            <text
              key={index}
              className="field__value"
              x={layout.inset}
              y={baseline}
              transform={`translate(0, ${2 * baseline}) scale(1, -1)`}
              fontSize={layout.size}
              style={{ ...faceStyle(field.font), ...ink }}
            >
              {line}
            </text>
          );
        })}
      </g>
    </g>
  );
}

/**
 * The family of faces a typed value is written with.
 *
 * The page draws the value with the family the measure asks of and the export
 * writes, every face of the field included: a field that names no face draws
 * the sans of the standard fonts, not the face of the interface — the two
 * families share no widths, and the lines the page breaks would not be the
 * lines the drawing keeps.
 */
function faceStyle(face: string | null | undefined): CSSProperties {
  return { fontFamily: familyStack(fieldFamily(face)) };
}
