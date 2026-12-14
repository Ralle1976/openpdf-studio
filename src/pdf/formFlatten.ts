/**
 * Baking the form of a document into its pages.
 *
 * After this the pages show what the fields showed, and the form has no field
 * left: the values are part of the page, the way ink is part of paper.
 *
 * The export flattens field by field instead of handing the form to the
 * engine. The engine stops at the first widget without a look — and a value
 * whose letters join has none, because the look of a widget is one run of
 * glyphs and a shaped line is not one run (AT-X61). It also takes the look of
 * a widget off the page rather than the widget, which leaves the page with
 * annotations that lead nowhere. So the export draws every look where its
 * widget stood, draws a shaped value as the ink it is, and takes the widget
 * itself off the page.
 *
 * A hidden widget stays unseen. A field the export cannot draw stays in the
 * form, fillable, and its name comes back: the reader draws it, and the report
 * says so.
 */
import {
  PDFAcroChoice,
  PDFAcroText,
  PDFBool,
  PDFCheckBox,
  PDFDict,
  PDFName,
  PDFRadioGroup,
  PDFRef,
  PDFWidgetAnnotation,
  clip,
  drawObject,
  endPath,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  translate,
} from '@cantoo/pdf-lib';
import type {
  PDFAcroField,
  PDFAcroForm,
  PDFArray,
  PDFContext,
  PDFDocument,
  PDFField,
  PDFObject,
  PDFPage,
} from '@cantoo/pdf-lib';

import { orderLine } from '../core/bidi';
import { carriedFor } from './faces';
import type { BurnFonts } from './faces';
import { multilineInk, sizeOf } from './fieldBake';
import { BLACK_INK, inkNumbers, inkOfAppearance } from '../core/fieldInk';
import { drawShaped, shapedWidth } from './shapedInk';
import { hidesWidget } from './widgetVisibility';

/** How far the ink of a value keeps away from the side of its widget. */
const PADDING = 2;

/** A value that runs over more lines than one is laid out by the reader. */
const LINE_BREAK = /\r|\n/;

type Box = ReturnType<PDFWidgetAnnotation['getRectangle']>;

/** A widget of a field, and what it leaves on its page. */
interface Baking {
  /** The page the widget stands on. */
  page: PDFPage;
  /** The reference the page knows the widget by. */
  ref: PDFRef;
  /** Draws what the widget showed, where it stood. */
  draw: () => void;
}

/**
 * Bakes the fields of a document into their pages, and returns the names of
 * the fields that stayed in the form.
 */
export function flattenForm(output: PDFDocument, fonts: BurnFonts): string[] {
  const form = output.getForm();
  const kept: string[] = [];
  for (const field of form.getFields()) {
    const bakings = bakeField(output, field, fonts);
    // A field is baked whole or not at all: half of it would stay in the form
    // with no page left to stand on.
    if (!bakings) {
      kept.push(field.getName());
      continue;
    }
    for (const baking of bakings) baking.draw();
    dropField(form.acroForm, field.acroField, bakings);
  }

  // A form that kept a field asks the reader to draw it; a form without a
  // field asks for nothing.
  const need = PDFName.of('NeedAppearances');
  if (kept.length > 0) form.acroForm.dict.set(need, PDFBool.True);
  else form.acroForm.dict.delete(need);
  return kept;
}

/**
 * What every widget of a field leaves on its page, or null when one of them
 * cannot be drawn.
 */
function bakeField(output: PDFDocument, field: PDFField, fonts: BurnFonts): Baking[] | null {
  const bakings: Baking[] = [];
  for (const { ref, widget } of widgetsOf(output.context, field)) {
    const page = pageOf(output, widget);
    if (!page) return null;
    const rect = widget.getRectangle();
    // A widget the document keeps off the screen — Invisible, Hidden or
    // NoView — stays unseen: neither its look nor the value of its field is
    // drawn, and the page shows after the flattening what it showed before.
    if (hidesWidget(widget)) {
      bakings.push({ page, ref, draw: () => {} });
      continue;
    }
    // A value of more lines than one is baked with the lines the page made of
    // it, ahead of the look the writer's library laid out: the page's wrap is
    // the one the user read, and the file keeps it (AT-X78).
    const lines = multilineInk(field.acroField, rect, fonts);
    if (lines) {
      bakings.push({ page, ref, draw: () => lines(page) });
      continue;
    }
    const look = lookOf(field, widget);
    const ink = look ? null : inkOf(field.acroField, rect, fonts);
    if (look) bakings.push({ page, ref, draw: () => drawLook(page, rect, look) });
    else if (ink) bakings.push({ page, ref, draw: () => ink(page) });
    else return null;
  }
  return bakings;
}

/**
 * The widgets of a field with the reference each is known by: its kids, or
 * the field itself when the field is its only widget.
 */
function widgetsOf(
  context: PDFContext,
  field: PDFField,
): { ref: PDFRef; widget: PDFWidgetAnnotation }[] {
  const kids = field.acroField.Kids();
  if (!kids) {
    return [{ ref: field.ref, widget: PDFWidgetAnnotation.fromDict(field.acroField.dict) }];
  }

  const widgets: { ref: PDFRef; widget: PDFWidgetAnnotation }[] = [];
  for (const kid of kids.asArray()) {
    const dict = context.lookup(kid);
    if (kid instanceof PDFRef && dict instanceof PDFDict) {
      widgets.push({ ref: kid, widget: PDFWidgetAnnotation.fromDict(dict) });
    }
  }
  return widgets;
}

/** The page a widget stands on: the one it names, or else the one that lists it. */
function pageOf(output: PDFDocument, widget: PDFWidgetAnnotation): PDFPage | undefined {
  const named = widget.P();
  const page = named && output.getPages().find((candidate) => sameRef(candidate.ref, named));
  if (page) return page;
  const ref = output.context.getObjectRef(widget.dict);
  return ref ? output.findPageForAnnotationRef(ref) : undefined;
}

/**
 * The look of a widget, the way a reader shows it now. A box has a look for
 * every state it can hold, and the one of the state it holds is shown. Null
 * when the widget has no look.
 */
function lookOf(field: PDFField, widget: PDFWidgetAnnotation): PDFRef | null {
  // The look is read with `get`, not resolved: the page names the stream by
  // its reference.
  const looks = widget.dict.lookupMaybe(PDFName.of('AP'), PDFDict)?.get(PDFName.of('N'));
  if (!(looks instanceof PDFDict)) return looks instanceof PDFRef ? looks : null;
  const state = stateOf(field);
  const shown = looks.get(state);
  if (shown instanceof PDFRef) return shown;
  // The Off look answers for a widget that does not hold the value of its
  // field. A widget that does hold it — its own on state is the value, or it
  // names no on state at all while the value is on — is not drawn with the
  // ink of the Off state: the bake refuses, the field stays in the form,
  // fillable, and the report of the export names the loss (AT-X86).
  const own = widget.getOnValue();
  const holdsValue = own ? nameOf(own) === nameOf(state) : nameOf(state) !== 'Off';
  if (holdsValue) return null;
  const off = looks.get(PDFName.of('Off'));
  return off instanceof PDFRef ? off : null;
}

/** The state a box holds. A widget that is no box has the one state its look is written for. */
function stateOf(field: PDFField): PDFName {
  if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) {
    return field.acroField.getValue();
  }
  return PDFName.of('Off');
}

/** Draws the look of a widget where the widget stood. */
function drawLook(page: PDFPage, rect: Box, look: PDFRef): void {
  const name = page.node.newXObject('FlatWidget', look);
  page.pushOperators(
    pushGraphicsState(),
    translate(rect.x, rect.y),
    drawObject(name),
    popGraphicsState(),
  );
}

/**
 * The shaped line a widget would show, as ink for its page — or null when the
 * value is not one line a carried face shapes. A value of more lines than one
 * is baked by the rule of the page ([`fieldBake`](./fieldBake.ts)), and a
 * value no face carries is laid out by the reader.
 */
function inkOf(field: PDFAcroField, rect: Box, fonts: BurnFonts): ((page: PDFPage) => void) | null {
  const text = valueOf(field);
  if (text === null || LINE_BREAK.test(text) || rect.width <= 0 || rect.height <= 0) return null;
  const carried = carriedFor(text, fonts, 'regular');
  if (!carried?.shaper) return null;
  const { font, shaper } = carried;
  // The colour the appearance names for its value: the bake keeps the colour
  // the reader showed (§4.13).
  const ink = inkOfAppearance(field.getDefaultAppearance()) ?? BLACK_INK;

  // The size the field asks for, cut down so that the face fits the height of
  // its widget.
  const size = Math.min(sizeOf(field) ?? Infinity, font.sizeAtHeight(rect.height));
  const width = shapedWidth(shaper, text, size);
  // A line read from the right ends at the right edge of its widget.
  const from = orderLine(text).base === 'rtl' ? rect.x + rect.width - PADDING - width : rect.x + PADDING;
  // The line stands in the middle of its widget: the space the face keeps
  // under its baseline belongs to the line as much as the space above it.
  const height = font.heightAtSize(size);
  const y = rect.y + (rect.height - height) / 2 + (height - font.heightAtSize(size, { descender: false }));

  return (page) => {
    // A value longer than its widget is cut off at the widget, not drawn over the page.
    page.pushOperators(
      pushGraphicsState(),
      rectangle(rect.x, rect.y, rect.width, rect.height),
      clip(),
      endPath(),
    );
    drawShaped(page, shaper, text, { x: from, y, size, angle: 0, color: [...inkNumbers(ink)], opacity: 1 });
    page.pushOperators(popGraphicsState());
  };
}

/** The one line a field shows, or null when it shows more than a line or no text at all. */
function valueOf(field: PDFAcroField): string | null {
  if (field instanceof PDFAcroText) return field.getValue()?.decodeText() ?? '';
  if (field instanceof PDFAcroChoice) {
    const values = field.getValues();
    return values.length === 1 ? (values[0]?.decodeText() ?? '') : null;
  }
  return null;
}

/**
 * Takes a field out of the form, and its widgets off their pages.
 */
function dropField(form: PDFAcroForm, field: PDFAcroField, bakings: readonly Baking[]): void {
  for (const { page, ref } of bakings) dropRef(page.node.Annots(), ref);
  const parent = field.getParent();
  dropRef(parent ? parent.Kids() : form.normalizedEntries().Fields, field.ref);
  // A parent that is left without a field goes with its last child.
  if (parent && parent.Kids()?.size() === 0) dropField(form, parent, []);
}

/**
 * Takes a reference out of an array. The entries are asked by the object they
 * name, not by identity: an array read from a file holds references that are
 * not the objects the page was made of.
 */
function dropRef(array: PDFArray | undefined, ref: PDFRef): void {
  if (!array) return;
  for (let index = array.size() - 1; index >= 0; index -= 1) {
    if (sameRef(array.get(index), ref)) array.remove(index);
  }
}

/** The word a name speaks, without its slash. */
function nameOf(name: PDFName): string {
  return name.asString().replace(/^\//, '');
}

/** Whether two references name the same object. */
function sameRef(a: PDFObject | undefined, b: PDFObject | undefined): boolean {
  return (
    a instanceof PDFRef &&
    b instanceof PDFRef &&
    a.objectNumber === b.objectNumber &&
    a.generationNumber === b.generationNumber
  );
}
