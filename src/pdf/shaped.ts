/**
 * The shaper of the alphabet whose letters join.
 *
 * A letter of the Arabic alphabet takes another shape for every neighbour it
 * has, and the line runs from the right: no face draws such a line sign by
 * sign. This module stands between the export and the shaper of a face: it
 * hands the shaper every piece of a line with the direction the piece is read
 * in and keeps the glyphs the shaper answers — from the left, every one with
 * the place the shaping gives it.
 *
 * The text of the file names the line as it is read: a glyph that stands for
 * several signs names them in the order they are read, and a mark names
 * nothing, because the engine of the reader speaks a mark of its own as a
 * letter of its own. The typed line with its marks is the actual text of the
 * line (`pdf/shapedInk`).
 */import fontkit, { type FeatureMap, type Font, type GlyphRun } from '@cantoo/fontkit';
import type { PDFDocument, PDFFont, PDFName, PDFPage } from '@cantoo/pdf-lib';
import { mirror, type Direction } from '../core/bidi';

/** Where a glyph starts against the line, in parts of one em. */
interface Origin {
  x: number;
  y: number;
}

type Fontkit = Parameters<PDFDocument['registerFontkit']>[0];
type Face = Font;
type Run = GlyphRun;
type Glyph = GlyphRun['glyphs'][number];
type Features = FeatureMap;

/** The layout with the direction the line is read in, which the typings leave out. */
type AskedLayout = (
  this: Face,
  text: string,
  features?: Features,
  script?: string,
  language?: string,
  direction?: Direction,
) => Run;

/** A piece of a line as the face draws it: every glyph and the place it starts. */
export interface Shaped {
  /** The code of every glyph in the subset of the face, from the left. */
  codes: readonly string[];
  /** Where every glyph starts against the line, in parts of one em. */
  origins: readonly Origin[];
  /** How far every glyph carries the line, in parts of one em. */
  readonly advances: number[];
  /**
   * Which glyphs stand mirrored: a bracket the export mirrored is drawn from
   * the glyph of the sign as it was typed, turned around.
   */
  readonly flips: boolean[];
  /** How far the piece reaches, in parts of one em. */
  width: number;
}

const MARKS = /^\p{Mn}+$/u;

const signsOf = (glyph: Glyph): string => String.fromCodePoint(...glyph.codePoints);

/** A sign that only steers the shaping comes back as the space, without width. */
function steersOnly(glyph: Glyph, advance: number): boolean {
  return advance === 0 && glyph.codePoints.length === 1 && glyph.codePoints[0] === 0x20;
}

function runOf(face: Face, text: string, features: Features | undefined, direction: Direction): Run {
  const layout = face.layout as unknown as AskedLayout;
  return layout.call(face, text, features, undefined, undefined, direction);
}

/**
 * Stands between the export and the shaper of one face.
 *
 * The document gets the `provider` in place of the shaper: every face it
 * makes from then on hands its layout to this writer, which asks for the
 * direction the line is read in and keeps what the shaper answered.
 */
export class Shaper {
  readonly provider: Fontkit = {
    create: (bytes, name) => {
      const opened = typeof name === 'string' ? fontkit.create(bytes, name) : fontkit.create(bytes);
      // The faces of the workbench are single faces, never collections.
      if (!opened || !('layout' in opened)) {
        throw new Error('The face of the alphabet whose letters join is a single face.');
      }
      return this.adopt(opened);
    },
  };

  private face?: Face;
  private embeddedFont?: PDFFont;
  private asked?: { text: string; direction: Direction };
  private last?: { run: Run };
  private shaped = new Map<string, Shaped>();
  private keys = new WeakMap<PDFPage, PDFName>();

  attach(font: PDFFont): void {
    this.embeddedFont = font;
  }

  /** The name of the embedded face in the resources of a page, entered once however many lines it draws. */
  nameIn(page: PDFPage): PDFName {
    const font = this.embeddedFont;
    if (!font?.ref) throw new Error('The writer is bound to no face of the document.');
    let name = this.keys.get(page);
    if (!name) {
      name = page.node.newFontDictionary(font.name, font.ref);
      this.keys.set(page, name);
    }
    return name;
  }

  encode(text: string, direction: Direction): Shaped {
    const key = `${direction}\u0000${text}`;
    const known = this.shaped.get(key);
    if (known) return known;

    const face = this.face;
    if (!face || !this.embeddedFont) throw new Error('The writer is bound to no face of the document.');
    this.asked = { text, direction };
    const codes = this.embeddedFont.encodeText(text).asString().match(/.{4}/g) ?? [];
    const last = this.last;
    if (!last || codes.length !== last.run.glyphs.length) {
      throw new Error('The face did not shape the line it was asked for.');
    }

    const em = 1 / face.unitsPerEm;
    // The shaper places every glyph; a run without its places is one the face
    // never laid out.
    const positions = last.run.positions;
    if (!positions) throw new Error('The face placed none of the glyphs it shaped.');
    const drawn: string[] = [];
    const origins: Origin[] = [];
    const advances: number[] = [];
    const flips: boolean[] = [];
    let pen = 0;
    last.run.glyphs.forEach((glyph, index) => {
      const position = positions[index]!;
      const origin = { x: pen + position.xOffset * em, y: position.yOffset * em };
      pen += position.xAdvance * em;
      if (steersOnly(glyph, position.xAdvance)) return;
      const signs = signsOf(glyph);
      drawn.push(codes[index]!);
      origins.push(origin);
      advances.push(position.xAdvance * em);
      flips.push(direction === 'rtl' && mirror(signs) !== signs);
    });

    const shaped: Shaped = { codes: drawn, origins, advances, flips, width: pen };
    this.shaped.set(key, shaped);
    return shaped;
  }

  private adopt(source: Face): Face {
    this.face = source;
    return new Proxy(source, {
      get: (target, key) => {
        if (key === 'layout') return (text: string, features?: Features) => this.layOut(target, text, features);
        const member: unknown = Reflect.get(target, key, target);
        // The methods stay bound to the face its shaper made.
        return typeof member === 'function' ? member.bind(target) : member;
      },
    });
  }

  /** Asks the face for a run, in the direction the piece is read in. */
  private layOut(face: Face, text: string, features?: Features): Run {
    const direction: Direction = this.asked?.text === text ? this.asked.direction : 'ltr';
    // The face answers for its marks itself: a mark it has no anchor for comes
    // back at the baseline, not as a refusal. (The engine before this one
    // refused such a run; the run is shaped by the face alone now.)
    this.last = { run: runOf(face, text, features, direction) };
    return forSpeaking(this.last.run, face, direction);
  }
}

/**
 * The run as the document takes it, for a line that is read from the right.
 *
 * The shaper keeps the typed order inside a glyph, which is the wrong way
 * round there: the reader of the file would speak the word backwards. A mark
 * names its own sign — the reader sets it over its letter, in the canonical
 * order of the marks rather than the order they were typed. And the page shows
 * a bracket mirrored, from the glyph of the sign as it was typed: the file
 * names a glyph by one sign only, whichever way the line around it is read.
 */
function forSpeaking(run: Run, face: Face, direction: Direction): Run {
  if (direction !== 'rtl') return run;
  return {
    ...run,
    glyphs: run.glyphs.map((glyph) => {
      if (glyph.codePoints.length !== 1) {
        const read = glyph.codePoints.filter((codePoint) => !MARKS.test(String.fromCodePoint(codePoint)));
        // A glyph of marks alone — a shadda and a fatha the face draws as one
        // shape — names the marks as they were typed.
        return read.length === 0 ? glyph : renamed(glyph, read.reverse());
      }
      const sign = signsOf(glyph);
      if (MARKS.test(sign)) return glyph;
      const typed = mirror(sign);
      if (typed === sign) return glyph;
      // A face may not carry the sign the bracket was typed as; the shaped
      // glyph stands then, the way it was drawn.
      return face.glyphForCodePoint(typed.codePointAt(0)!) ?? glyph;
    }),
  };
}

/** The glyph as another object that names other signs; everything it is stays. */
function renamed(glyph: Glyph, codePoints: number[]): Glyph {
  return Object.assign(Object.create(Object.getPrototypeOf(glyph)) as Glyph, glyph, { codePoints });
}
