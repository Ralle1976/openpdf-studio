/**
 * The ink of a line whose letters join.
 *
 * The shaper of the face answers every glyph of a line with the place the
 * shaping gives it. This module writes them to the page from the left, one by
 * one, and keeps the typed line as the actual text of the line, for readers
 * that honour it. The text of the file itself names no mark (`pdf/shaped`), so
 * a reader that goes by the text alone gets the line without its marks.
 */
import {
  PDFHexString,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  beginText,
  degreesToRadians,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setFillingRgbColor,
  setFontAndSize,
  setTextMatrix,
  showText,
} from '@cantoo/pdf-lib';
import type { PDFPage } from '@cantoo/pdf-lib';
import { orderLine } from '../core/bidi';
import { foldAngle } from '../core/frame';
import type { Shaper } from './shaped';

/** What an operator takes: the file also takes a dictionary, which the typings leave out. */
type Operand = NonNullable<Parameters<typeof PDFOperator.of>[1]>[number];

/** The see-through states of the pages, one for every opacity a page draws. */
const states = new WeakMap<PDFPage, Map<number, PDFName>>();

/** How far a line reaches when the face draws it, at the given size. */
export function shapedWidth(shaper: Shaper, text: string, size: number): number {
  let width = 0;
  for (const piece of orderLine(text).pieces) {
    width += shaper.encode(piece.signs, piece.display).width * size;
  }
  return width;
}

/** Where and how a line is written. */
export interface ShapedInk {
  x: number;
  y: number;
  size: number;
  /** The turn of the line, in degrees against the clock. */
  angle: number;
  color: readonly [number, number, number];
  opacity: number;
}

/** The signs of a text as UTF-16 for the file, behind the byte-order mark. */
function utf16be(text: string): string {
  let hex = 'FEFF';
  for (let index = 0; index < text.length; index += 1) {
    hex += text.charCodeAt(index).toString(16).padStart(4, '0').toUpperCase();
  }
  return hex;
}

/** The see-through state of a page for an opacity, entered once. */
function seeThrough(page: PDFPage, opacity: number): PDFName {
  let ofPage = states.get(page);
  if (!ofPage) {
    ofPage = new Map();
    states.set(page, ofPage);
  }
  let name = ofPage.get(opacity);
  if (!name) {
    const state = page.doc.context.obj({ Type: 'ExtGState', ca: opacity, CA: opacity, BM: 'Multiply' });
    name = page.node.newExtGState('OpenPDF', state);
    ofPage.set(opacity, name);
  }
  return name;
}

/** Writes a line with the glyphs the face shaped for it. */
export function drawShaped(page: PDFPage, shaper: Shaper, text: string, ink: ShapedInk): void {
  const safeAngle = foldAngle(ink.angle);
  if (
    !Number.isFinite(safeAngle) ||
    !Number.isFinite(ink.x) ||
    !Number.isFinite(ink.y) ||
    !Number.isFinite(ink.size) ||
    ink.size <= 0
  ) {
    return;
  }
  const turn = degreesToRadians(safeAngle);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const line = orderLine(text);
  const operators: PDFOperator[] = [pushGraphicsState()];
  if (ink.opacity < 1) {
    operators.push(PDFOperator.of(PDFOperatorNames.SetGraphicsStateParams, [seeThrough(page, ink.opacity)]));
  }
  operators.push(
    beginText(),
    setFillingRgbColor(...ink.color),
    setFontAndSize(shaper.nameIn(page), ink.size),
    setTextMatrix(cos, sin, -sin, cos, ink.x, ink.y),
  );

  // The typed line is the actual text of everything drawn for it, as it was typed.
  const actual = page.doc.context.obj({ ActualText: PDFHexString.of(utf16be(text)) }) as unknown as Operand;
  operators.push(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('Span'), actual]));

  // Every glyph gets its place from the line. A glyph that stands mirrored
  // reaches against the line from where it starts, so it is set at its far end.
  const place = (x: number, y: number, mirrored: boolean): PDFOperator =>
    setTextMatrix(
      mirrored ? -cos : cos,
      mirrored ? -sin : sin,
      -sin,
      cos,
      ink.x + x * cos - y * sin,
      ink.y + x * sin + y * cos,
    );

  let pen = 0;
  const cuts = line.base === 'rtl' ? [line.pieces] : line.pieces.map((piece) => [piece]);
  for (const cut of cuts) {
    // The engine of the reader speaks a line from the text of the file alone
    // and ends a run at every span. A line read from the right is one run: the
    // engine takes it for what it is and speaks it as typed. A Latin line
    // with a long piece of the alphabet that joins would be taken for a line
    // read from the right and spoken backwards, so every piece of it is a run
    // of its own.
    // A span without properties is begun with BMC: BDC takes two operands,
    // and a reader skips a BDC that carries one.
    operators.push(PDFOperator.of(PDFOperatorNames.BeginMarkedContent, [PDFName.of('Span')]));
    for (const piece of cut) {
      const shaped = shaper.encode(piece.signs, piece.display);
      shaped.codes.forEach((code, index) => {
        const mirrored = shaped.flips[index] === true;
        const reach = mirrored ? shaped.advances[index]! * ink.size : 0;
        operators.push(
          place(pen + shaped.origins[index]!.x * ink.size + reach, shaped.origins[index]!.y * ink.size, mirrored),
          showText(PDFHexString.of(code)),
        );
      });
      pen += shaped.width * ink.size;
    }
    operators.push(PDFOperator.of(PDFOperatorNames.EndMarkedContent));
  }

  operators.push(PDFOperator.of(PDFOperatorNames.EndMarkedContent), endText(), popGraphicsState());
  page.pushOperators(...operators);
}
