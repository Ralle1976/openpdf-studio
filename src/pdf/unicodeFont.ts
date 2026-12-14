/**
 * The faces the export carries.
 *
 * The standard fonts of the format encode their text in WinAnsi — the Latin
 * alphabet and a handful of its marks. Ink that reaches past that wall cannot
 * be encoded at all, and the export would die on the first sign of it. This
 * module carries the faces that reach further: Noto Sans for the Latin, Greek
 * and Cyrillic, Noto Sans SC for the Chinese, and OpenPDF Arabic for the
 * alphabet whose letters join — each of them as a *subset*, so a file only
 * carries the glyphs it really draws.
 *
 * The bytes of the faces travel inside the bundle itself, gzipped, because
 * `AT-U06` promises that the app makes no request to a host outside its own
 * origin after the initial load — a font fetched from a CDN on demand would
 * be exactly such a request. The browser unpacks them (`src/pdf/packed.ts`). A
 * sign neither the standard fonts nor
 * these faces carry refuses the export with the sign named: a file that
 * silently draws an empty box where a word was written would lie about what it
 * carries.
 *
 * A face is asked of itself: the question "does this face carry these signs?"
 * is answered by the bytes of the face, so the gate and the drawing cannot
 * disagree about what a face can do.
 */
import fontkit, { type Font } from '@cantoo/fontkit';
import type { PDFDocument, PDFFont } from '@cantoo/pdf-lib';

import { joinsLetters, steersInk, type FaceFamily, type FaceWeight } from '../core/faces';
import arabicPacked from './fonts/OpenPDFArabic-Regular.ttf?gzip';
import notoSansBoldPacked from './fonts/NotoSans-Bold.ttf?gzip';
import notoSansPacked from './fonts/NotoSans-Regular.ttf?gzip';
import notoSansItalicPacked from './fonts/NotoSans-Italic.ttf?gzip';
import notoSansScPacked from './fonts/NotoSansSC-Regular.ttf?gzip';
import { unpack } from './packed';
import { Shaper } from './shaped';
import { encodable } from './winAnsi';

/** A face of the workbench: where it comes from and what it is. */
interface FaceSource {
  family: FaceFamily;
  weight: FaceWeight;
  /**
   * The name the file gives the face.
   *
   * The name of the font program itself is not always the name of the face:
   * a variable font names the instance it was built from, and the Chinese
   * face is cut out of one. The file names the face by its weight, so a
   * reader shows the truth.
   */
  name: string;
  /** The gzipped bytes of the face, inside the bundle. */
  url: string;
}

/**
 * The faces the workbench carries.
 *
 * The Latin alphabet carries three faces, so a stamp keeps its weight and a
 * typed signature keeps its slant. The Chinese and the Arabic carry one: a
 * face of a weight it does not have yields to the word, never the word to a
 * hole.
 */
const FACE_SOURCES: readonly FaceSource[] = [
  { family: 'latin', weight: 'regular', name: 'NotoSans-Regular', url: notoSansPacked },
  { family: 'latin', weight: 'bold', name: 'NotoSans-Bold', url: notoSansBoldPacked },
  { family: 'latin', weight: 'oblique', name: 'NotoSans-Italic', url: notoSansItalicPacked },
  { family: 'chinese', weight: 'regular', name: 'NotoSansSC-Regular', url: notoSansScPacked },
  { family: 'arabic', weight: 'regular', name: 'OpenPDFArabic-Regular', url: arabicPacked },
];

/** The bytes of a face, read once and kept for every export. */
const bytesOf = new Map<string, Promise<Uint8Array>>();

/** The signs a face carries, noted once beside its bytes. */
const signsOf = new Map<string, Promise<Set<number>>>();

function faceBytes(url: string): Promise<Uint8Array> {
  let loaded = bytesOf.get(url);
  if (!loaded) {
    loaded = unpack(url);
    bytesOf.set(url, loaded);
  }
  return loaded;
}

function faceSigns(url: string): Promise<Set<number>> {
  let signs = signsOf.get(url);
  if (!signs) {
    signs = faceBytes(url).then((buffer) => new Set(singleFace(buffer).characterSet));
    signsOf.set(url, signs);
  }
  return signs;
}

/**
 * The single face of a buffer of the workbench.
 *
 * The shaper asks the shaper of the alphabet whose letters join for the face
 * by its own name; the rest of the tree asks the bytes directly. A collection
 * (a `.ttc`) arrives in no face of the workbench, so it is refused here.
 */
function singleFace(buffer: Uint8Array): Font {
  const opened = fontkit.create(buffer);
  if (!('layout' in opened)) {
    throw new Error('The faces of the workbench are single faces, not collections.');
  }
  return opened;
}

/** A face the export embedded. */
export interface CarriedFace {
  /** The alphabet the face draws. */
  family: FaceFamily;
  /** The weight the face carries. */
  weight: FaceWeight;
  /** The face in the document. */
  font: PDFFont;
  /** The signs the face carries. */
  carried: Set<number>;
  /** The writer that shapes a line for the face, when its letters join. */
  shaper?: Shaper;
}

/** The faces of an export. */
export interface UnicodeFont {
  /** The faces the export embedded. */
  readonly faces: readonly CarriedFace[];
  /** The face of an alphabet and a weight, when the export carries one. */
  face(family: FaceFamily, weight: FaceWeight): CarriedFace | null;
  /** Whether a face carries every sign of a text. */
  carries(face: CarriedFace, text: string): boolean;
  /** The first sign of a text a face does not carry, or null. */
  firstMiss(face: CarriedFace, text: string): string | null;
}

/**
 * Embeds the faces an export needs, as subsets of the glyphs its text really
 * draws.
 *
 * Only the faces that were asked for are embedded: a file that draws Latin
 * alone carries no font at all, and a file that draws Chinese carries the
 * Chinese face beside the Latin one — not the other way round.
 */
export async function embedUnicodeFont(
  document: PDFDocument,
  wanted: readonly { family: FaceFamily; weight: FaceWeight }[],
): Promise<UnicodeFont> {
  document.registerFontkit(fontkit);

  const faces: CarriedFace[] = [];
  for (const source of FACE_SOURCES) {
    const asked = wanted.some(
      (face) => face.family === source.family && face.weight === source.weight,
    );
    if (!asked) continue;
    const buffer = await faceBytes(source.url);
    const shaper = joinsLetters(source.family) ? new Shaper() : undefined;
    // A face whose letters join goes through its writer from the first layout on.
    if (shaper) document.registerFontkit(shaper.provider);
    try {
      const font = await document.embedFont(buffer, { subset: true, customName: source.name });
      shaper?.attach(font);
      faces.push({
        family: source.family,
        weight: source.weight,
        font,
        carried: await faceSigns(source.url),
        shaper,
      });
    } finally {
      document.registerFontkit(fontkit);
    }
  }

  const byKey = new Map(faces.map((face) => [`${face.family}/${face.weight}`, face]));

  return {
    faces,
    face: (family: FaceFamily, weight: FaceWeight): CarriedFace | null =>
      byKey.get(`${family}/${weight}`) ?? null,
    carries: (face: CarriedFace, text: string): boolean => firstMiss(face, text) === null,
    firstMiss: (face: CarriedFace, text: string): string | null => firstMiss(face, text),
  };
}

/**
 * The first sign of a text a face does not carry.
 *
 * The question is asked of the face itself, the way the export will ask it
 * when it draws — so the answer can never drift away from the signs the
 * engine really uses.
 */
function firstMiss(face: CarriedFace, text: string): string | null {
  for (const sign of text) {
    // A sign that only steers the shaping is never drawn: no face has to carry it.
    if (steersInk(sign.codePointAt(0)!)) continue;
    if (!face.carried.has(sign.codePointAt(0)!)) return sign;
  }
  return null;
}

/**
 * The signs of a text the standard fonts cannot encode.
 *
 * The question is asked of the table of WinAnsi (`src/pdf/winAnsi.ts`), not of
 * the engine: the engine of the tree used to throw for a sign outside the
 * encoding and now keeps the line and writes the placeholder instead, so the
 * gate asked of the engine would stop refusing. The table is generated from
 * the encoding the standard fonts speak and travels with the tree, the way the
 * faces do.
 */
export function unencodable(text: string): string[] {
  const signs = new Set<string>();
  for (const sign of new Set(text)) {
    if (sign === '\n' || sign === '\r') continue;
    if (!encodable(sign.codePointAt(0)!)) signs.add(sign);
  }
  return [...signs];
}

/** Whether a text reaches past the encoding of a standard font. */
export function needsUnicodeFont(text: string): boolean {
  return unencodable(text).length > 0;
}

/**
 * The first sign of a text a face of an alphabet does not carry, or null when
 * the face carries every sign.
 *
 * The question is asked before the face is embedded, so the gate can name the
 * sign a line is refused for — and embed the one face a line needs instead of
 * every face it might ask for. The answer comes from the bytes of the face,
 * the same bytes the drawing will ask (`pdf/faces`), so the gate and the
 * drawing cannot disagree.
 */
export async function firstMissInFamily(
  family: FaceFamily,
  weight: FaceWeight,
  text: string,
): Promise<string | null> {
  const source = FACE_SOURCES.find((face) => face.family === family && face.weight === weight);
  if (!source) return text[0] ?? null;
  const carried = await faceSigns(source.url);
  for (const sign of text) {
    const codePoint = sign.codePointAt(0)!;
    if (steersInk(codePoint)) continue;
    if (!carried.has(codePoint)) return sign;
  }
  return null;
}

/** Whether a face of an alphabet draws every sign of a text. */
export async function carriesInFamily(
  family: FaceFamily,
  weight: FaceWeight,
  text: string,
): Promise<boolean> {
  return (await firstMissInFamily(family, weight, text)) === null;
}
