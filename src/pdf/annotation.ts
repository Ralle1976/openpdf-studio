/**
 * Markups as real PDF annotations.
 *
 * An exported file stays a first class PDF instead of a wrapper around one,
 * so every markup becomes an annotation the reader knows: a highlight, an
 * underline, a strikeout, a square or a note.
 */
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber } from '@cantoo/pdf-lib';
import type { PDFContext, PDFPage, PDFRef } from '@cantoo/pdf-lib';

import { clampOpacity, parseHexColor } from '../core/color';
import { displayedQuad, displayedRect } from '../core/frame';
import type { PageBox } from '../core/frame';
import type { PdfAConformanceTarget } from '../core/pdfa';
import type { Markup, MarkupKind, Quad, Rect } from '../core/types';
import { removeUnsafeActions } from './actions';
import { dropFieldChains, dropPagePointers } from './sweep';

/** Annotation subtype per markup kind. */
const SUBTYPES: Record<MarkupKind, string> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strikeout: 'StrikeOut',
  box: 'Square',
  note: 'Text',
};

/** Kinds whose geometry is carried by quad points. */
const QUAD_KINDS: readonly MarkupKind[] = ['highlight', 'underline', 'strikeout'];

interface Bounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * A name that no other annotation of the export carries.
 */
export function uniqueName(used: Set<string>, base: string): string {
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let counter = 2;
  let candidate = `${base}-${counter}`;
  while (used.has(candidate)) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }
  used.add(candidate);
  return candidate;
}

/**
 * Underline and strikeout need a text layer to be drawn faithfully. Without
 * quads the geometry is a plain rectangle, so the markup degrades to a
 * highlight - the same rule the canvas applies while drawing.
 */
function resolveKind(kind: MarkupKind, quadCount: number): MarkupKind {
  if (quadCount === 0 && (kind === 'underline' || kind === 'strikeout')) {
    return 'highlight';
  }
  return kind;
}

/**
 * Builds the annotation of a markup - or nothing, when there is no number to
 * place it by.
 *
 * A quad with a number that is not one is left out. An underline or a
 * strikeout that keeps no quad becomes a highlight over its rectangle, like
 * one that never had a quad. pdf-lib would write such a number as the word
 * `NaN` or `Infinity`, and a reader drops the annotation it sits in.
 */
export function buildAnnotation(
  context: PDFContext,
  markup: Markup,
  name: string,
  box: PageBox,
  pageRotation: number,
  displayed: boolean,
  pdfa?: PdfAConformanceTarget,
): PDFRef | null {
  const own = markup.quads.filter(isFiniteQuad).map(normalizeQuad);
  const kind = resolveKind(markup.kind, own.length);
  const rect = displayed ? displayedRect(box, pageRotation, markup.rect) : markup.rect;
  const sourceQuads = QUAD_KINDS.includes(kind)
    ? own.length > 0
      ? own
      : [quadFromRect(markup.rect)]
    : [];
  const quads = displayed
    ? sourceQuads.map((quad) => displayedQuad(box, pageRotation, quad))
    : sourceQuads;

  const bounds = quads.length > 0 ? boundsOfQuads(quads) : boundsOfRect(rect);

  // The rectangle, its span and the quad points are the numbers that get written.
  const numbers = [
    bounds.x0,
    bounds.y0,
    bounds.x1,
    bounds.y1,
    bounds.x1 - bounds.x0,
    bounds.y1 - bounds.y0,
  ];
  for (const quad of quads) numbers.push(quad.x1, quad.y1, quad.x2, quad.y2);
  if (!numbers.every(Number.isFinite)) return null;

  const color = parseHexColor(markup.color);
  const opacity = pdfa === 'pdfa-1b' ? 1 : clampOpacity(markup.opacity);

  const annotation = PDFDict.withContext(context);
  annotation.set(PDFName.of('Type'), PDFName.of('Annot'));
  annotation.set(PDFName.of('Subtype'), PDFName.of(SUBTYPES[kind]));
  annotation.set(PDFName.of('Rect'), numberArray(context, [bounds.x0, bounds.y0, bounds.x1, bounds.y1]));
  annotation.set(PDFName.of('F'), PDFNumber.of(4));
  annotation.set(PDFName.of('NM'), PDFHexString.fromText(name));
  annotation.set(PDFName.of('T'), PDFHexString.fromText(markup.author));
  annotation.set(PDFName.of('Contents'), PDFHexString.fromText(markup.text));
  annotation.set(PDFName.of('C'), numberArray(context, color));
  annotation.set(PDFName.of('CA'), PDFNumber.of(opacity));
  if (quads.length > 0) {
    annotation.set(PDFName.of('QuadPoints'), quadPointsArray(context, quads));
  }
  if (pdfa) {
    annotation.set(PDFName.of('AP'), buildAppearanceDict(context, kind, bounds, color));
  }

  return context.register(annotation);
}

/**
 * Puts the annotations of a page into its annotation list.
 *
 * Every page passes here, with markups of its own or without, a page made
 * anew for the export included: what the page brought along from its document
 * is dealt with all the same, before the annotations of the workbench join
 * the list.
 */
export function attachAnnotations(
  context: PDFContext,
  page: PDFPage,
  refs: readonly (PDFRef | null)[],
): void {
  // The chain goes first: the walk of the page pointers stays on the page
  // then, and does not run through the form of the source.
  dropFieldChains(context, page.node);
  dropPagePointers(context, page.node);
  removeUnsafeActions(context, page.node);

  const annots = PDFArray.withContext(context);
  const existing = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (existing) {
    for (let index = 0; index < existing.size(); index += 1) {
      annots.push(existing.get(index));
    }
  }
  for (const ref of refs) {
    if (ref) annots.push(ref);
  }
  page.node.set(PDFName.of('Annots'), annots);
}

function numberArray(context: PDFContext, values: readonly number[]): PDFArray {
  const array = PDFArray.withContext(context);
  for (const value of values) {
    array.push(PDFNumber.of(value));
  }
  return array;
}

function quadPointsArray(context: PDFContext, quads: readonly Quad[]): PDFArray {
  const array = PDFArray.withContext(context);
  for (const quad of quads) {
    // Lower-left, lower-right, upper-left, upper-right.
    for (const value of [quad.x1, quad.y1, quad.x2, quad.y1, quad.x1, quad.y2, quad.x2, quad.y2]) {
      array.push(PDFNumber.of(value));
    }
  }
  return array;
}

function isFiniteQuad(quad: Quad): boolean {
  return [quad.x1, quad.y1, quad.x2, quad.y2].every(Number.isFinite);
}

function normalizeQuad(quad: Quad): Quad {
  return {
    x1: Math.min(quad.x1, quad.x2),
    y1: Math.min(quad.y1, quad.y2),
    x2: Math.max(quad.x1, quad.x2),
    y2: Math.max(quad.y1, quad.y2),
  };
}

function quadFromRect(rect: Rect): Quad {
  const bounds = boundsOfRect(rect);
  return { x1: bounds.x0, y1: bounds.y0, x2: bounds.x1, y2: bounds.y1 };
}

function boundsOfRect(rect: Rect): Bounds {
  return {
    x0: Math.min(rect.x, rect.x + rect.width),
    y0: Math.min(rect.y, rect.y + rect.height),
    x1: Math.max(rect.x, rect.x + rect.width),
    y1: Math.max(rect.y, rect.y + rect.height),
  };
}

function boundsOfQuads(quads: readonly Quad[]): Bounds {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const quad of quads) {
    x0 = Math.min(x0, quad.x1, quad.x2);
    y0 = Math.min(y0, quad.y1, quad.y2);
    x1 = Math.max(x1, quad.x1, quad.x2);
    y1 = Math.max(y1, quad.y1, quad.y2);
  }
  return { x0, y0, x1, y1 };
}

function buildAppearanceDict(
  context: PDFContext,
  kind: MarkupKind,
  bounds: Bounds,
  color: [number, number, number],
): PDFDict {
  const width = Math.max(1, bounds.x1 - bounds.x0);
  const height = Math.max(1, bounds.y1 - bounds.y0);
  const [r, g, b] = color.map((channel) => channel.toFixed(3));
  let commands = '';
  if (kind === 'box') {
    commands = `q ${r} ${g} ${b} RG 1.2 w 0.6 0.6 ${(width - 1.2).toFixed(2)} ${(height - 1.2).toFixed(2)} re S Q`;
  } else if (kind === 'underline') {
    commands = `q ${r} ${g} ${b} RG 1.2 w 0 1 m ${width.toFixed(2)} 1 l S Q`;
  } else if (kind === 'strikeout') {
    const mid = (height / 2).toFixed(2);
    commands = `q ${r} ${g} ${b} RG 1.2 w 0 ${mid} m ${width.toFixed(2)} ${mid} l S Q`;
  } else if (kind === 'note') {
    commands = `q ${r} ${g} ${b} rg 0 0 ${width.toFixed(2)} ${height.toFixed(2)} re f Q`;
  } else {
    commands = `q ${r} ${g} ${b} RG 1 w 0 0 ${width.toFixed(2)} ${height.toFixed(2)} re S Q`;
  }
  const stream = context.flateStream(commands, {
    Type: 'XObject',
    Subtype: 'Form',
    BBox: [0, 0, width, height],
  });
  const ap = PDFDict.withContext(context);
  ap.set(PDFName.of('N'), context.register(stream));
  return ap;
}
