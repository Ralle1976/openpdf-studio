/**
 * The walk of a content stream, and the forms it draws.
 *
 * The walker reads the operators of a stream the way the format reads them,
 * and answers two questions at once: which strings the boxes cover (their
 * spans in the bytes), and whether the walk was refused. A refusal is safe
 * where a guess is not — the caller falls back to the picture of the page,
 * which removes every pixel under the boxes at once.
 */
import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
} from '@cantoo/pdf-lib';
import type { PDFContext } from '@cantoo/pdf-lib';

import type { Rect } from '../core/types';
import { readOperators } from './contentStream';
import type { Operator } from './contentStream';
import { ContentStreamError } from './contentSyntax';
import type { Token } from './contentSyntax';
import { rectsIntersect } from './redactBoxes';
import { apply, advance, covers, fontWidths, mul, ESTIMATED_WIDTHS, IDENTITY } from './redactGlyphs';
import type { FontWidths, Matrix, TextState } from './redactGlyphs';
import { drawsWords } from './redactPatterns';
import type { BlankSpan } from './redactPatch';
import { installStream, streamBytes } from './redactPatch';
import { actualTextSpan, arraySpans, cutSpan, kerning } from './redactSpans';

const MAX_FORM_DEPTH = 4;

interface GState {
  ctm: Matrix;
  text: TextState;
}

/** One edit of one stream: the bytes, the spans to blank, and how to install. */
export interface StreamEdit {
  bytes: Uint8Array;
  spans: BlankSpan[];
  old: PDFStream;
  install: (fresh: PDFRawStream) => void;
}

/** How often a page drew a form, and whether a box touched its words. */
export interface FormDrawings {
  drawings: number;
  cut: boolean;
}

export interface WalkState {
  context: PDFContext;
  redactions: readonly Rect[];
  fonts: Map<PDFDict, Map<string, FontWidths | null>>;
  forms: Map<PDFStream, FormDrawings>;
  edits: StreamEdit[];
}

/**
 * Walks one content stream, and returns the spans to blank out, or a
 * refusal when the stream holds a structure the walker does not follow.
 */
export function walkStream(
  bytes: Uint8Array | null,
  state: WalkState,
  resources: PDFDict | null,
  start: Matrix,
  depth: number,
  inherited?: TextState,
): { refused: true } | { refused: false; spans: BlankSpan[] } {
  if (!bytes) return { refused: true };
  const spans: BlankSpan[] = [];
  try {
    const operators = readOperators(bytes);
    let ctm = start;
    let tm = IDENTITY;
    let tlm = IDENTITY;
    // A form XObject is executed with the graphics state of the caller, the
    // text state of it included: a form that shows text without a Tf of its
    // own is measured with the font and size of the page that drew it
    // (C15). A page starts with no text state at all.
    let text: TextState = inherited ?? {
      size: 0,
      charSpacing: 0,
      wordSpacing: 0,
      hScale: 100,
      leading: 0,
      rise: 0,
      font: ESTIMATED_WIDTHS,
    };
    const states: GState[] = [];
    const marked: { span: BlankSpan | null; cut: number }[] = [];

    for (const op of operators) {
      switch (op.name) {
        case 'q':
          states.push({ ctm, text });
          break;
        case 'Q':
          if (states.length > 0) ({ ctm, text } = states.pop()!);
          break;
        case 'cm': {
          const matrix = sixNumbers(op);
          if (!matrix) return { refused: true };
          ctm = mul(matrix, ctm);
          break;
        }
        case 'BT':
          tm = IDENTITY;
          tlm = IDENTITY;
          break;
        case 'Tf': {
          const name = op.operands.at(-2);
          const size = op.operands.at(-1);
          const value = size?.kind === 'number' ? size.number : undefined;
          if (name?.kind !== 'name' || value === undefined || !Number.isFinite(value) || value <= 0) {
            return { refused: true };
          }
          const font = fontWidths(state.context, state.fonts, resources, name.name ?? '');
          if (font === null) return { refused: true };
          text = { ...text, size: value, font };
          break;
        }
        case 'gs': {
          const name = op.operands.at(-1);
          if (name?.kind !== 'name') return { refused: true };
          const chosen = extendedState(resources, name.name ?? '');
          if (!chosen) break;
          const fontEntry = chosen.get(PDFName.of('Font'));
          if (!fontEntry) break;
          const resolved = fontEntry instanceof PDFRef ? state.context.lookup(fontEntry) : fontEntry;
          if (!(resolved instanceof PDFArray)) return { refused: true };
          const named = resolved.get(0);
          const size = resolved.get(1);
          const value = size instanceof PDFNumber ? size.asNumber() : undefined;
          if (!(named instanceof PDFName) || value === undefined || !Number.isFinite(value) || value <= 0) {
            return { refused: true };
          }
          const font = fontWidths(state.context, state.fonts, resources, named.asString().replace(/^\//, ''));
          if (font === null) return { refused: true };
          text = { ...text, size: value, font };
          break;
        }
        case 'Tm': {
          const matrix = sixNumbers(op);
          if (!matrix) return { refused: true };
          tm = matrix;
          tlm = matrix;
          break;
        }
        case 'Td': {
          const pair = twoNumbers(op);
          if (!pair) return { refused: true };
          tlm = mul([1, 0, 0, 1, pair[0]!, pair[1]!], tlm);
          tm = tlm;
          break;
        }
        case 'TD': {
          const pair = twoNumbers(op);
          if (!pair) return { refused: true };
          text = { ...text, leading: -pair[1]! };
          tlm = mul([1, 0, 0, 1, pair[0]!, pair[1]!], tlm);
          tm = tlm;
          break;
        }
        case 'TL': {
          const pair = twoNumbers(op);
          if (!pair) return { refused: true };
          text = { ...text, leading: pair[0]! };
          break;
        }
        case 'T*':
          tlm = mul([1, 0, 0, 1, 0, -text.leading], tlm);
          tm = tlm;
          break;
        case 'Tc': {
          const pair = twoNumbers(op);
          if (!pair) return { refused: true };
          text = { ...text, charSpacing: pair[0]! };
          break;
        }
        case 'Tw': {
          const pair = twoNumbers(op);
          if (!pair) return { refused: true };
          text = { ...text, wordSpacing: pair[0]! };
          break;
        }
        case 'Tz': {
          const pair = twoNumbers(op);
          if (!pair) return { refused: true };
          if (pair[0] === 0) return { refused: true };
          text = { ...text, hScale: pair[0]! };
          break;
        }
        case 'Ts': {
          const pair = twoNumbers(op);
          if (!pair) return { refused: true };
          text = { ...text, rise: pair[0]! };
          break;
        }
        case 'Tj':
        case "'":
        case '"': {
          // `'` and `"` begin a new line before they show, and `"` sets the
          // spacings first.
          if (op.name === '"') {
            const pair = twoNumbers(op);
            if (!pair) return { refused: true };
            text = { ...text, wordSpacing: pair[0]!, charSpacing: pair[1]! };
          }
          if (op.name !== 'Tj') {
            tlm = mul([1, 0, 0, 1, 0, -text.leading], tlm);
            tm = tlm;
          }
          const run = op.operands.at(-1);
          if (run?.kind !== 'string') return { refused: true };
          const moved = advance(run.bytes ?? new Uint8Array(0), text);
          if (covers(state.redactions, text, tm, ctm, run, 0)) {
            const span = cutSpan(op, bytes, text, moved);
            if (span === null) return { refused: true };
            spans.push(span);
          }
          // The text matrix moves by the advance of the run it showed, so
          // the next run is measured where the file places it (C14).
          tm = mul([1, 0, 0, 1, moved, 0], tm);
          break;
        }
        case 'TJ': {
          const run = op.operands.at(-1);
          if (run?.kind !== 'array') return { refused: true };
          const cuts = new Map<Token, string>();
          let offset = 0;
          for (const item of run.items ?? []) {
            if (item.kind === 'string') {
              const moved = advance(item.bytes ?? new Uint8Array(0), text);
              if (covers(state.redactions, text, tm, ctm, item, offset)) {
                // A string of the array is a kerning of its own now.
                const kern = kerning(moved, text);
                if (kern === null) return { refused: true };
                cuts.set(item, kern);
              }
              offset += moved;
            } else {
              offset -= ((item.number ?? 0) / 1000) * text.size * (text.hScale / 100);
            }
          }
          if (cuts.size > 0) {
            const cut = arraySpans(op, bytes, cuts, text);
            if (cut === null) return { refused: true };
            // One by one: a spread of very many spans is more arguments than
            // a script engine takes, and the walk would throw.
            for (const span of cut) spans.push(span);
          }
          // The array as a whole is one run: the matrix takes the place the
          // kerning and the strings of it left (C14, C16).
          tm = mul([1, 0, 0, 1, offset, 0], tm);
          break;
        }
        case 'BDC': {
          // The properties of a marked-content section travel with the
          // glyphs it names: when a glyph of the section goes under a box,
          // its alternate text goes with it (C6, AT-P2-B12).
          const properties = op.operands.at(-1);
          if (properties?.kind === 'dict') {
            marked.push({ span: actualTextSpan(bytes, properties), cut: spans.length });
          }
          break;
        }
        case 'EMC': {
          const section = marked.pop();
          if (section?.span && spans.length > section.cut) {
            spans.push(section.span);
          }
          break;
        }
        case 'BI':
          return { refused: true };
        case 'Do': {
          const name = op.operands.at(-1);
          if (name?.kind !== 'name') return { refused: true };
          const drawn = drawNamed(state, resources, ctm, text, name.name ?? '', depth);
          if (drawn === null) return { refused: true };
          break;
        }
      }
    }
    return { refused: false, spans };
  } catch (error) {
    if (error instanceof ContentStreamError) return { refused: true };
    throw error;
  }
}

function sixNumbers(op: Operator): Matrix | null {
  const numbers = op.operands.filter((token) => token.kind === 'number');
  if (numbers.length < 6) return null;
  const at = (index: number): number => numbers.at(index)?.number ?? Number.NaN;
  const matrix = [at(-6), at(-5), at(-4), at(-3), at(-2), at(-1)];
  if (matrix.some((value) => !Number.isFinite(value))) return null;
  return matrix as Matrix;
}

function twoNumbers(op: Operator): number[] | null {
  const numbers = op.operands.filter((token) => token.kind === 'number');
  if (numbers.length === 0) return null;
  return numbers.map((token) => token.number ?? Number.NaN);
}

/**
 * The extended graphics state a gs operator names, when it is there.
 */
function extendedState(resources: PDFDict | null, name: string): PDFDict | undefined {
  return resources?.lookupMaybe(PDFName.of('ExtGState'), PDFDict)?.lookupMaybe(PDFName.of(name), PDFDict);
}

/**
 * Follows a Do operator into the XObject it names.
 *
 * A form XObject is walked like the page itself. A picture refuses the walk
 * when its place touches one of the boxes: its pixels cannot be cut out of
 * the stream, and only the picture of the page removes them. Returns null
 * when the walker refuses, nothing at all when the name draws no text and
 * no pixels under the boxes.
 */
function drawNamed(
  state: WalkState,
  resources: PDFDict | null,
  ctm: Matrix,
  text: TextState,
  name: string,
  depth: number,
): StreamEdit | null | undefined {
  if (depth >= MAX_FORM_DEPTH) return null;
  const xobjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
  if (!xobjects) return undefined;
  const entry = xobjects.get(PDFName.of(name));
  const resolved = entry ? (entry instanceof PDFRef ? state.context.lookup(entry) : entry) : undefined;
  if (!(resolved instanceof PDFStream)) return undefined;
  const dict = resolved.dict;
  const subtype = dict.lookupMaybe(PDFName.of('Subtype'), PDFName)?.asString();
  if (subtype !== '/Form') {
    const corners = [apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 1, 1), apply(ctm, 0, 1)];
    const xs = corners.map((corner) => corner[0]);
    const ys = corners.map((corner) => corner[1]);
    const placed: Rect = {
      x: Math.min(...xs),
      y: Math.min(...ys),
      width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...ys) - Math.min(...ys),
    };
    return state.redactions.some((box) => rectsIntersect(placed, box)) ? null : undefined;
  }
  // A form is drawn with the matrix of its own, concatenated with the matrix
  // of the page at the place it is drawn: the words of the form stand where
  // the page shows them.
  const matrix = matrixOf(dict) ?? IDENTITY;
  const nested = dict.lookupMaybe(PDFName.of('Resources'), PDFDict) ?? resources;
  // The resources of the form are resources the page paints with, as much as
  // its own.
  if (drawsWords(nested)) return null;
  const bytes = streamBytes(resolved);
  const walk = walkStream(bytes, state, nested, mul(matrix, ctm), depth + 1, text);
  if (walk.refused) return null;
  // The words of a form are one stream, however many times the page draws
  // it: blanked in it, they go missing under the boxes of none, and written
  // per drawing, the stream of the last drawing covers the first. A form
  // that a box touched is therefore not cut when the page draws it again.
  const seen = state.forms.get(resolved);
  const drawings = (seen?.drawings ?? 0) + 1;
  const cut = Boolean(seen?.cut) || walk.spans.length > 0;
  state.forms.set(resolved, { drawings, cut });
  if (drawings > 1 && cut) return null;
  if (walk.spans.length === 0) return undefined;
  const edit: StreamEdit = {
    bytes: bytes!,
    spans: walk.spans,
    old: resolved,
    install: (fresh) => installStream(state.context, xobjects, PDFName.of(name), resolved, fresh),
  };
  state.edits.push(edit);
  return edit;
}

function matrixOf(dict: PDFDict): Matrix | null {
  const matrix = dict.lookupMaybe(PDFName.of('Matrix'), PDFArray);
  if (!matrix) return null;
  const values: number[] = [];
  for (let index = 0; index < matrix.size(); index += 1) {
    values.push(matrix.lookupMaybe(index, PDFNumber)?.asNumber() ?? Number.NaN);
  }
  if (values.length !== 6 || values.some((value) => !Number.isFinite(value))) return null;
  return values as Matrix;
}
