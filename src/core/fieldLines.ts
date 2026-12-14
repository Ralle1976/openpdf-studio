/**
 * The lines a typed value takes in the box of its widget (§4.13).
 *
 * The page draws the value the way a reader does: a field of more lines than
 * one wraps a line at the width of its box — where a word ends, and inside a
 * word that is wider than the box — and a field that names no size of its own
 * sinks the value to the size the block needs to fit its box. A field of one
 * line keeps one line, and the box cuts off what runs past it.
 *
 * The widths are asked of the measure the caller brings, so this rule carries
 * no engine of its own: the page measures with the family the value is drawn
 * with, and a test measures with words whose width is known.
 */
import type { FormField } from '../core/acroform';
import type { Rect } from '../core/types';

/** The least a value is drawn at: under it the box stays empty. */
const FLOOR = 3;

/** The step the size of an unasked value sinks by until the block fits. */
const STEP = 0.5;

/** One value of a field, laid out for the box of its widget. */
export interface FieldTextLayout {
  /** The lines of the value, in the order they are drawn. */
  lines: readonly string[];
  /** The size the value is drawn at, in the units of the box. */
  size: number;
  /** The step from one baseline to the next. */
  lineHeight: number;
  /** The air between the edge of the box and the value. */
  inset: number;
  /** The baseline of the first line, measured from the bottom edge of the box. */
  first: number;
}

/** The width of a text at a size, in the units of the box. */
export type Measure = (text: string, size: number) => number;

/**
 * Lays the lines of a typed value into the box of its widget.
 */
export function fieldTextLayout(
  value: string,
  field: Pick<FormField, 'multiline' | 'fontSize'>,
  rect: Rect,
  measure: Measure,
): FieldTextLayout {
  const multiline = field.multiline === true;
  let size = told(Math.max(FLOOR, Math.min(field.fontSize ?? rect.height * 0.55, rect.height * 0.8)));

  let lines = wrap(value, multiline, rect, size, measure);
  // A field that names a size of its own keeps it and lets the box cut what
  // does not fit, the way a reader does. Only an unasked size sinks, and it
  // sinks by whole steps counted from the size it started at, so the size it
  // stops at never carries the dust of the many subtractions. The fit is
  // asked of the told size — the one the drawing stands at — or a rounding
  // after the ask could stand the block a hair past the edge it was measured
  // against.
  if (multiline && field.fontSize == null) {
    const start = size;
    let steps = 0;
    while (!fits(lines.length, size, rect.height, air(rect, size)) && size > FLOOR) {
      steps += 1;
      size = told(Math.max(FLOOR, start - steps * STEP));
      lines = wrap(value, true, rect, size, measure);
    }
  }

  const lineHeight = size * 1.2;
  const inset = air(rect, size);
  return { lines, size, lineHeight, inset, first: rect.height - inset - size * 0.8 };
}

/** The lines of a value: the ones it typed itself, or the ones the width makes. */
function wrap(
  value: string,
  multiline: boolean,
  rect: Rect,
  size: number,
  measure: Measure,
): readonly string[] {
  if (!multiline) return [value.replace(/[\r\n]+/g, ' ')];
  const width = Math.max(1, rect.width - 2 * air(rect, size));
  return value
    .split(/\r\n?|\n/)
    .flatMap((line) => wrapLine(line, width, (text) => measure(text, size)));
}

/**
 * One typed line, wrapped at the width.
 *
 * A line breaks where a word ends; a word wider than the box breaks where the
 * next letter no longer fits. A run of spaces folds into the break.
 */
function wrapLine(text: string, width: number, widthOf: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (word === '') continue;
    const grown = line === '' ? word : `${line} ${word}`;
    if (widthOf(grown) <= width) {
      line = grown;
      continue;
    }
    if (line !== '') lines.push(line);
    let rest = word;
    while (widthOf(rest) > width) {
      let cut = rest.length - 1;
      while (cut > 1 && widthOf(rest.slice(0, cut)) > width) cut -= 1;
      // A letter that cannot fit the box still leaves the line: without it a
      // word of one letter wider than the box stands in the break forever.
      if (cut === 0) cut = 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  }
  if (line !== '') lines.push(line);
  return lines;
}

/** The size as the drawing tells it: two decimals, no dust. */
function told(size: number): number {
  return Math.round(size * 100) / 100;
}

/**
 * The block fits its box when the span it stands in stays inside it.
 *
 * The span runs from the top of the first line (0.8 of the size over its
 * baseline) to the bottom of the last (0.3 of the size under it), with the
 * step of 1.2 between the baselines, and the air of the box above it. A span
 * that ignores the descent would sink the last line's tails out of the box.
 */
function fits(count: number, size: number, height: number, inset: number): boolean {
  return size * 1.1 + (count - 1) * size * 1.2 + inset <= height;
}

/** The air between the edge of the box and the value. */
function air(rect: Rect, size: number): number {
  return Math.min(size * 0.35, rect.width * 0.06, rect.height * 0.2);
}
