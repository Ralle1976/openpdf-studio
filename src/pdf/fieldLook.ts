/**
 * The look of a field an export keeps, laid out with the rule of the page.
 *
 * The measure of the page is the measure of the export: a value of more lines
 * than one is wrapped by the page with the rule of
 * [`fieldLines`](../core/fieldLines.ts), and the bake of a flattening asks the
 * same rule for its lines (AT-X78). An export that keeps its form drew the
 * value with the layout of the writer's library — its own wrap, its own fit —
 * and a reader showed lines the user never read on the page. The look asks the
 * rule of the page for its lines, so the kept form shows what the page
 * showed: the wrap at the width of the box, the size the block of its lines
 * sinks to when the field names no size of its own, and the breaks the user
 * typed.
 *
 * The ask of the file stands: the default appearance keeps the zero of the
 * auto (§4.13), and the look names the size it sank to — a reader that draws
 * the field itself still fits the size the way the page does.
 *
 * A widget the document keeps off the screen is left alone: its look is the
 * writer's, and the flag that hid it hides what it draws.
 */
import {
  PDFHexString,
  PDFName,
  PDFString,
  PDFWidgetAnnotation,
  beginText,
  clip,
  endPath,
  endText,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  rgb,
  setFillingColor,
  setFontAndSize,
  setTextMatrix,
  showText,
} from '@cantoo/pdf-lib';
import type {
  PDFAcroField,
  PDFFont,
  PDFContext,
} from '@cantoo/pdf-lib';

import { fieldTextLayout } from '../core/fieldLines';
import { inkNumbers, type FieldInk } from '../core/fieldInk';
import { hidesWidget, writtenWidget } from './widgetVisibility';

/**
 * Draws the look of a multiline field with the rule of the page, over the
 * look the writer's library laid out.
 *
 * The value is read from the field the writer just wrote, the lines are asked
 * of the rule of the page for the box of every widget, and the look stands in
 * the file where the library's stood — the same place a reader finds it.
 */
export function writeMultilineLook(
  context: PDFContext,
  field: PDFAcroField,
  fontSize: number | null,
  font: PDFFont,
  faceWord: string,
  ink: FieldInk,
): void {
  const text = field.dict.lookupMaybe(PDFName.of('V'), PDFString, PDFHexString)?.decodeText() ?? '';
  if (text.trim().length === 0) return;
  for (const widget of widgetsOf(context, field)) {
    if (hidesWidget(widget)) continue;
    drawLook(context, widget, text, fontSize, font, faceWord, ink);
  }
}

/**
 * The widgets of a field: its kids, or the field itself when the field is its
 * only widget.
 */
function widgetsOf(context: PDFContext, field: PDFAcroField): PDFWidgetAnnotation[] {
  const kids = field.Kids();
  if (!kids) return [PDFWidgetAnnotation.fromDict(field.dict)];

  const widgets: PDFWidgetAnnotation[] = [];
  for (const kid of kids.asArray()) {
    const widget = writtenWidget(context, kid);
    if (widget) widgets.push(widget);
  }
  return widgets;
}

/**
 * The look of one widget: the lines of the rule of the page, drawn into one
 * form XObject that carries its box, its clip and its face.
 */
function drawLook(
  context: PDFContext,
  widget: PDFWidgetAnnotation,
  text: string,
  fontSize: number | null,
  font: PDFFont,
  faceWord: string,
  ink: FieldInk,
): void {
  const rect = widget.getRectangle();
  if (rect.width <= 0 || rect.height <= 0) return;
  const layout = fieldTextLayout(
    text,
    { multiline: true, fontSize },
    rect,
    (line, size) => font.widthOfTextAtSize(line, size),
  );

  const ops = [
    pushGraphicsState(),
    rectangle(0, 0, rect.width, rect.height),
    clip(),
    endPath(),
    beginText(),
    setFillingColor(rgb(...inkNumbers(ink))),
    setFontAndSize(faceWord, layout.size),
  ];
  layout.lines.forEach((line, index) => {
    // A line whose baseline runs past the bottom of the box is no line the
    // box holds: the page cuts it there, and the look keeps the same lines.
    const baseline = layout.first - index * layout.lineHeight;
    if (line.length === 0 || baseline < 0) return;
    ops.push(
      setTextMatrix(1, 0, 0, 1, layout.inset, baseline),
      showText(font.encodeText(line)),
    );
  });
  ops.push(endText(), popGraphicsState());

  const look = context.formXObject(ops, {
    BBox: context.obj([0, 0, rect.width, rect.height]),
    Resources: { Font: { [faceWord]: font.ref } },
  });
  widget.dict.set(PDFName.of('AP'), context.obj({ N: context.register(look) }));
}
