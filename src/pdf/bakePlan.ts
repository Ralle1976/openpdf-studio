/**
 * The plan of the pixel proof and of the black bake.
 *
 * The export (`export.ts`) writes pages; this module owns everything the
 * proof and the bake need besides: the seams the browser (or a test) hands
 * the export, the ink-in-black transform of the layers, the collection of
 * the regions the second render of O7 samples, and the run of the proof
 * over the pages whose words were hidden in a picture. The export stays
 * free of the engine; the engine lives in `src/pdf/ocr/`, the browser piece
 * of the second render in `src/pdf/inkVerify.ts`.
 */
import type { BurnLayer, PageRaster, Point, Rect } from '../core/types';
import { displayedRect, userToDisplayed } from '../core/frame';
import type { PageBox } from '../core/frame';
import { isFiniteBurn } from './burn';
import { BAKE_EDGE_BAND_PT } from './ocr/constants';
import { PdfError } from './document';
import { provePage } from './ocrVerify';
import type { ProofReader } from './ocrVerify';
import type { OcrEngine, OcrEngineFactory } from './ocr/engine';
import type { RestTextRequest } from './restTextProof';

/**
 * The proof of the pixels: what the browser (or a test) hands the export.
 *
 * The engine is built once per export and terminated with it; the reader
 * turns the crops of a raster into encoded pictures; the verifier of the
 * bake renders the written file back and refuses it when the ink it asked
 * to be black is not black. The signal is the cancel of the export: a pull
 * ends the proof, the bake verify and the export at once (AT-V09).
 */
export interface PixelProofOptions {
  factory: OcrEngineFactory;
  readPicture: (raster: PageRaster) => ProofReader;
  /** Refuses the export when the written black ink is not black (O7). */
  verifyBake?: (request: BakeRequest) => Promise<void>;
  /** Refuses the export when getTextContent() still finds non-overlay text under redactions. */
  verifyRestText?: (request: RestTextRequest) => Promise<void>;
  /** The cancel of the export, when the user pulled it. */
  signal?: AbortSignal;
}

/**
 * One page whose words were hidden in a picture, waiting for its proof.
 * The page is the index of the page in the file that was written.
 */
export interface UnprovenPage {
  page: number;
  raster: PageRaster;
}

/** The report of one proven page: which page, and at what scale. */
export interface ProofReport {
  page: number;
  scale: number;
}

/**
 * The regions of one page the second render samples: the fills the bake
 * wrote, the strokes it drew, the signature pictures it reads back, and
 * whether the page is read leniently (a JPEG interior gets the tolerance of
 * O5; an exact page does not).
 * `page` is the index of the page in the file that was written.
 */
export interface BakeRegion {
  page: number;
  rects: readonly Rect[];
  strokes: readonly Point[][];
  /**
   * The signature pictures the page draws, as the data URLs the file carries
   * of them. A picture is read by its own pixels and not by its place on the
   * page: under the black ink every pixel it shows is black (O7).
   */
  pictures?: readonly string[];
  tolerant: boolean;
  /** Ink whose interior vanished under crop or the edge band: refuse, never skip. */
  unverifiable?: readonly string[];
}

/** What the verifier of the bake is handed: the file, the regions, the seal. */
export interface BakeRequest {
  bytes: Uint8Array;
  regions: readonly BakeRegion[];
  /** The password the file was sealed with, when it was sealed. */
  password?: string | null;
  signal?: AbortSignal;
}

/**
 * The ink of one page in black, and how much of it stays translucent.
 *
 * Every layer's colour becomes #000000; a layer the user asked for
 * translucent stays translucent — in black — and is counted, because the
 * report of the export owes the user a word about the look they did not
 * get. A redaction is opaque by definition and is never counted.
 */
export function inkInBlack(burns: readonly BurnLayer[]): {
  burns: BurnLayer[];
  translucent: number;
} {
  let translucent = 0;
  const black = burns.map((burn) => {
    if (!isFiniteBurn(burn)) return burn;
    if (burn.opacity < 1 && burn.kind !== 'redaction') translucent += 1;
    return burn.color === '#000000' ? burn : { ...burn, color: '#000000' };
  });
  return { burns: black, translucent };
}

/**
 * Runs the proof over the pages whose words were hidden in a picture.
 *
 * One engine serves the whole export and is terminated whatever the proof
 * decides (AT-V09); every page gets its own budget (AT-V06); a page that
 * cannot be shown clean refuses the export by name, and nothing is handed
 * to the user (AT-V02, AT-V04).
 */
export async function provePagesOf(
  pages: readonly UnprovenPage[],
  proof: PixelProofOptions,
): Promise<ProofReport[]> {
  let engine: OcrEngine | null = null;
  const reports: ProofReport[] = [];
  try {
    for (const pending of pages) {
      engine ??= await proof.factory(proof.signal);
      const outcome = await provePage({
        raster: pending.raster,
        readPicture: proof.readPicture(pending.raster),
        engine,
        signal: proof.signal,
      });
      if (outcome.kind !== 'clean') {
        throw new PdfError('unsupported', outcome.reason);
      }
      reports.push({ page: pending.page, scale: pending.raster.scale ?? 1 });
    }
  } finally {
    await engine?.terminate();
  }
  return reports;
}

/**
 * The interior of one fill: the rectangle clipped against the crop of the
 * written page, then pulled inside its edge band, where the rim of a JPEG
 * blends the ink with the paper beside it (O5). Empty when nothing of the
 * fill survives the crop.
 */
function interiorRect(rect: Rect, crop: Rect): Rect | null {
  const left = Math.max(rect.x, crop.x) + BAKE_EDGE_BAND_PT;
  const bottom = Math.max(rect.y, crop.y) + BAKE_EDGE_BAND_PT;
  const right = Math.min(rect.x + rect.width, crop.x + crop.width) - BAKE_EDGE_BAND_PT;
  const top = Math.min(rect.y + rect.height, crop.y + crop.height) - BAKE_EDGE_BAND_PT;
  if (right <= left || top <= bottom) return null;
  return { x: left, y: bottom, width: right - left, height: top - bottom };
}

/**
 * The pen strokes of one layer that survive the crop, in drawn coordinates.
 * A line whose every point falls outside the crop is dropped whole.
 */
function strokeLinesOf(
  burn: BurnLayer,
  toDrawn: (point: Point) => Point,
  crop: Rect,
): Point[][] {
  if (burn.kind !== 'signature' || burn.opacity < 1 || burn.strokes.length === 0) return [];
  const kept: Point[][] = [];
  for (const line of burn.strokes) {
    const inside = line.filter((point) => {
      const drawn = toDrawn(point);
      return (
        drawn.x >= crop.x &&
        drawn.x <= crop.x + crop.width &&
        drawn.y >= crop.y &&
        drawn.y <= crop.y + crop.height
      );
    });
    if (inside.length >= 2) kept.push(inside.map(toDrawn));
  }
  return kept;
}

/**
 * The pictures of the signature layers of a page that the file carries, each
 * once. `written` is the data URL the file carries of an image, by the data
 * URL of the layer; a layer whose image is not in it is named as lost
 * elsewhere and hands the proof nothing.
 */
function picturesOf(
  ink: readonly BurnLayer[],
  written: ReadonlyMap<string, string>,
): string[] {
  const pictures: string[] = [];
  for (const burn of ink) {
    if (burn.kind !== 'signature' || !burn.imageDataUrl) continue;
    const picture = written.get(burn.imageDataUrl);
    if (picture && !pictures.includes(picture)) pictures.push(picture);
  }
  return pictures;
}

/**
 * The regions of a page written as a fresh picture (O1): the bake drew in
 * the displayed coordinates of the page, so the fills and strokes the
 * second render samples are the same geometry the bake drew, brought
 * against the crop the written page carries.
 */
export function regionsOfPicturePage(
  ink: readonly BurnLayer[],
  box: PageBox,
  rotation: number,
  crop: Rect,
  written: ReadonlyMap<string, string> = new Map(),
): { rects: Rect[]; strokes: Point[][]; pictures: string[]; unverifiable: string[] } {
  const rects: Rect[] = [];
  const strokes: Point[][] = [];
  const unverifiable: string[] = [];
  for (const burn of ink) {
    if (!isFiniteBurn(burn)) continue;
    if (burn.kind === 'redaction') {
      const interior = interiorRect(displayedRect(box, rotation, burn.rect), crop);
      if (interior) rects.push(interior);
      else unverifiable.push(burn.id);
    }
    strokes.push(...strokeLinesOf(burn, (point) => userToDisplayed(box, rotation, point), crop));
  }
  return { rects, strokes, pictures: picturesOf(ink, written), unverifiable };
}

/**
 * The regions of a page copied from the source file: the bake drew in the
 * user space of the copied page, so the geometry is the geometry itself,
 * brought against the crop the written page carries.
 */
export function regionsOfCopiedPage(
  ink: readonly BurnLayer[],
  crop: Rect,
  written: ReadonlyMap<string, string> = new Map(),
): { rects: Rect[]; strokes: Point[][]; pictures: string[]; unverifiable: string[] } {
  const rects: Rect[] = [];
  const strokes: Point[][] = [];
  const unverifiable: string[] = [];
  for (const burn of ink) {
    if (!isFiniteBurn(burn)) continue;
    if (burn.kind === 'redaction') {
      const interior = interiorRect(burn.rect, crop);
      if (interior) rects.push(interior);
      else unverifiable.push(burn.id);
    }
    strokes.push(...strokeLinesOf(burn, (point) => point, crop));
  }
  return { rects, strokes, pictures: picturesOf(ink, written), unverifiable };
}
