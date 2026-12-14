import type { PageRaster, PixelRect, Point } from '../core/types';
import { PdfError } from './document';
import { CONFIDENCE_FLOOR, CONTROL_BAND_PT, PROOF_PAGE_BUDGET_MS } from './ocr/constants';
import type { OcrEngine, OcrImage, OcrWord } from './ocr/engine';

export type ProofOutcome =
  | { kind: 'clean' }
  | { kind: 'refused'; reason: string }
  | { kind: 'unavailable'; reason: string };

export type ProofReader = ((rect: PixelRect, signal?: AbortSignal) => Promise<OcrImage>) & {
  close?: () => void;
};

export interface ProofPage {
  raster: PageRaster;
  readPicture: ProofReader;
  engine: OcrEngine;
  signal?: AbortSignal;
}

/** Proves the pixels the export painted, never the intention of the pen. */
export async function provePage(proof: ProofPage): Promise<ProofOutcome> {
  const { raster, readPicture, engine, signal } = proof;
  // A listener on a signal that is pulled already never answers: a pull that
  // came before this page ends the proof all the same.
  if (signal?.aborted) throw cancelled();
  const boxes = raster.painted ?? [];
  if (boxes.length === 0) return { kind: 'clean' };
  if (!raster.scale || raster.scale <= 0) {
    return {
      kind: 'refused',
      reason: 'The picture of the page carries no scale — the proof cannot know where the boxes are.',
    };
  }

  const local = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    local.abort();
  }, PROOF_PAGE_BUDGET_MS);
  const pulled = () => local.abort();
  signal?.addEventListener('abort', pulled, { once: true });

  try {
    const read = async (crop: PixelRect): Promise<readonly OcrWord[]> => {
      const picture = await waits(readPicture(crop, local.signal), local.signal);
      return waits(engine.recognize(picture, local.signal), local.signal);
    };
    let bandAlive = false;
    const bandPx = Math.max(1, Math.round(CONTROL_BAND_PT * raster.scale));
    for (const box of boxes) {
      // The box alone says what is read inside it. In a crop that carries the
      // band around the box, the tail of a neighbouring line where it touches
      // the box was read as a word of the box — "=" at a confidence of 86 over
      // a box that was solid black — while the box alone read nothing.
      const word = (await read(box)).find(readable);
      if (word) return refusalOf(word.text);
      // The band beside the box only calibrates: a word it reads outside every
      // box shows the engine reads this page. One such band is enough.
      if (bandAlive) continue;
      const band = expanded(box, bandPx, raster);
      bandAlive = (await read(band)).some((found) => readable(found) && !insideABox(found, band, boxes));
    }

    if (!bandAlive) {
      const whole = rasterWhole(raster);
      bandAlive = (await read(whole)).some((found) => readable(found) && !insideABox(found, whole, boxes));
      if (!bandAlive) {
        return {
          kind: 'refused',
          reason: 'The proof could not be shown to read the page anywhere: the answer stands inconclusive.',
        };
      }
    }
    if (timedOut) return inconclusive();
    return { kind: 'clean' };
  } catch (error) {
    if (signal?.aborted) throw cancelled();
    if (timedOut || isAbort(error)) return inconclusive();
    if (error instanceof PdfError) {
      return error.code === 'unsupported'
        ? { kind: 'unavailable', reason: error.message }
        : { kind: 'refused', reason: error.message };
    }
    return { kind: 'refused', reason: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', pulled);
    readPicture.close?.();
  }
}

function readable(word: OcrWord): boolean {
  return word.confidence >= CONFIDENCE_FLOOR && word.text.trim().length > 0;
}

/** A crop wider than a box may hold another box: the word is placed on the page to tell. */
function insideABox(word: OcrWord, crop: PixelRect, boxes: readonly PixelRect[]): boolean {
  const centre = {
    x: crop.x + word.left + word.width / 2,
    y: crop.y + word.top + word.height / 2,
  };
  return boxes.some((box) => inside(centre, box));
}

function refusalOf(text: string): ProofOutcome {
  return {
    kind: 'refused',
    reason: `The word "${text}" is still readable inside the redaction box.`,
  };
}

function inconclusive(): ProofOutcome {
  return {
    kind: 'refused',
    reason: `The proof of the page took longer than its budget of ${Math.round(
      PROOF_PAGE_BUDGET_MS / 1000,
    )} seconds: the answer stands inconclusive.`,
  };
}

/** Rejects on cancel even when an engine double never settles its own promise. */
function waits<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(cancelled());
  return new Promise<T>((resolve, reject) => {
    const pulled = () => reject(cancelled());
    signal.addEventListener('abort', pulled, { once: true });
    const finish = () => signal.removeEventListener('abort', pulled);
    promise.then(
      (value) => {
        finish();
        resolve(value);
      },
      (error) => {
        finish();
        reject(error);
      },
    );
  });
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function cancelled(): DOMException {
  return new DOMException('The export was cancelled.', 'AbortError');
}

function rasterWhole(raster: PageRaster): PixelRect {
  return { x: 0, y: 0, width: pixelWidthOf(raster), height: pixelHeightOf(raster) };
}

function expanded(box: PixelRect, by: number, raster: PageRaster): PixelRect {
  const x = Math.max(0, box.x - by);
  const y = Math.max(0, box.y - by);
  const width = Math.min(pixelWidthOf(raster), box.x + box.width + by) - x;
  const height = Math.min(pixelHeightOf(raster), box.y + box.height + by) - y;
  return { x, y, width, height };
}

function inside(centre: Point, box: PixelRect): boolean {
  return (
    centre.x >= box.x &&
    centre.x <= box.x + box.width &&
    centre.y >= box.y &&
    centre.y <= box.y + box.height
  );
}

function pixelWidthOf(raster: PageRaster): number {
  return raster.pixelWidth ?? Math.round(raster.width * (raster.scale ?? 1));
}

function pixelHeightOf(raster: PageRaster): number {
  return raster.pixelHeight ?? Math.round(raster.height * (raster.scale ?? 1));
}
