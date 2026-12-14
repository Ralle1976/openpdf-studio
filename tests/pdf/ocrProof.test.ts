import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PageRaster, PixelRect } from '../../src/core/types';
import { provePagesOf } from '../../src/pdf/bakePlan';
import { PROOF_PAGE_BUDGET_MS } from '../../src/pdf/ocr/constants';
import type { OcrEngine, OcrWord } from '../../src/pdf/ocr/engine';
import { provePage } from '../../src/pdf/ocrVerify';

const BOX = { x: 40, y: 40, width: 80, height: 30 };
const OTHER = { x: 140, y: 40, width: 50, height: 30 };
const IMAGE = { bytes: new Uint8Array([1]), width: 200, height: 160 };

/** The sizes of the crops of one box: the box alone, the band around it, the whole page. */
const ALONE = '80x30';
const BAND = '112x62';

function raster(painted: PixelRect[] = [BOX]): PageRaster {
  return {
    bytes: new Uint8Array([1]),
    format: 'png',
    width: 200,
    height: 160,
    pixelWidth: 200,
    pixelHeight: 160,
    scale: 1,
    painted,
  };
}

function word(text: string, left: number, top: number, confidence = 90): OcrWord {
  return { text, left, top, width: 20, height: 10, confidence };
}

function engineReturning(recognize: OcrEngine['recognize']) {
  return {
    recognize: vi.fn(recognize),
    terminate: vi.fn(() => Promise.resolve()),
  } satisfies OcrEngine;
}

/**
 * An engine that answers by the size of the picture it is handed, the way one
 * that reads only what the picture holds: the box alone, its band, the page.
 */
function engineAnswered(words: Record<string, OcrWord[]>) {
  return engineReturning((image) => Promise.resolve(words[`${image.width}x${image.height}`] ?? []));
}

function readerFor(rects: PixelRect[]) {
  return vi.fn((rect: PixelRect) => {
    rects.push(rect);
    return Promise.resolve({ ...IMAGE, width: rect.width, height: rect.height });
  });
}

describe('the OCR gate of a picture redaction', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('AT-V01 reads the box alone, and accepts it when the band beside it reads living text', async () => {
    const reads: PixelRect[] = [];
    const engine = engineAnswered({ [BAND]: [word('control', 5, 5)] });

    await expect(provePage({ raster: raster(), readPicture: readerFor(reads), engine })).resolves.toEqual({
      kind: 'clean',
    });
    expect(reads).toEqual([BOX, { x: 24, y: 24, width: 112, height: 62 }]);
  });

  it('AT-V03 refuses and names a word the box alone reads', async () => {
    const reads: PixelRect[] = [];
    const engine = engineAnswered({ [ALONE]: [word('secret', 10, 10)] });

    const outcome = await provePage({ raster: raster(), readPicture: readerFor(reads), engine });

    expect(outcome.kind).toBe('refused');
    expect(outcome.kind === 'refused' && outcome.reason).toContain('secret');
    // Nothing beside the box is read once the box has spoken.
    expect(reads).toEqual([BOX]);
  });

  it('AT-V01 is not refused by the tail of a line beside the box, where it touches the box', async () => {
    // Measured in a browser: the engine reads a line beside a solid black box
    // well, but reads "paid" of that line as "=" once the tail of its "p"
    // touches the box — and places the word across the box. The box alone
    // reads nothing.
    const tail = { text: '=', confidence: 86, left: 60, top: 0, width: 30, height: 60 };
    const engine = engineAnswered({ [BAND]: [tail, word('control', 5, 5)] });

    await expect(provePage({ raster: raster(), readPicture: readerFor([]), engine })).resolves.toEqual({
      kind: 'clean',
    });
  });

  it('AT-V02 widens once when every band is empty, and refuses a blind proof', async () => {
    const reads: PixelRect[] = [];
    const engine = engineAnswered({ '200x160': [word('elsewhere', 120, 100)] });

    await expect(provePage({ raster: raster(), readPicture: readerFor(reads), engine })).resolves.toEqual({
      kind: 'clean',
    });
    expect(reads).toHaveLength(3);
    expect(reads[2]).toEqual({ x: 0, y: 0, width: 200, height: 160 });

    const blind = engineAnswered({});
    const outcome = await provePage({ raster: raster(), readPicture: readerFor([]), engine: blind });
    expect(outcome.kind).toBe('refused');
    expect(outcome.kind === 'refused' && outcome.reason).toContain('inconclusive');
  });

  it('AT-V01 / AT-V02 never calibrates on a word inside another redaction box', async () => {
    // The band of the first box reaches into the second and reads a word there.
    const beside = { [BAND]: [word('other-secret', 120, 20)] };
    const outcome = await provePage({
      raster: raster([BOX, OTHER]),
      readPicture: readerFor([]),
      engine: engineAnswered(beside),
    });
    expect(outcome.kind).toBe('refused');
    expect(outcome.kind === 'refused' && outcome.reason).toContain('inconclusive');

    // The same band with living text elsewhere on the page calibrates on that.
    await expect(
      provePage({
        raster: raster([BOX, OTHER]),
        readPicture: readerFor([]),
        engine: engineAnswered({ ...beside, '200x160': [word('elsewhere', 120, 100)] }),
      }),
    ).resolves.toEqual({ kind: 'clean' });
  });

  it('AT-V03 refuses by the word the second box reads alone', async () => {
    const outcome = await provePage({
      raster: raster([BOX, OTHER]),
      readPicture: readerFor([]),
      engine: engineAnswered({ '50x30': [word('other-secret', 10, 10)], [BAND]: [word('control', 5, 5)] }),
    });

    expect(outcome.kind).toBe('refused');
    expect(outcome.kind === 'refused' && outcome.reason).toContain('other-secret');
  });

  it('AT-V06 / AT-V08 applies one budget to the whole page, including after the last await', async () => {
    const engine = engineAnswered({ [BAND]: [word('control', 5, 5)] });
    engine.recognize.mockImplementationOnce(() => {
      vi.advanceTimersByTime(PROOF_PAGE_BUDGET_MS + 1);
      return Promise.resolve([]);
    });

    const outcome = await provePage({ raster: raster(), readPicture: readerFor([]), engine });

    expect(outcome.kind).toBe('refused');
    expect(outcome.kind === 'refused' && outcome.reason).toContain('inconclusive');
  });

  it('AT-V09 hands the export signal to the engine factory and terminates the engine', async () => {
    const controller = new AbortController();
    const engine = engineAnswered({ [BAND]: [word('control', 5, 5)] });
    const factory = vi.fn((_signal?: AbortSignal) => Promise.resolve(engine));

    await provePagesOf([{ page: 0, raster: raster() }], {
      factory,
      readPicture: () => readerFor([]),
      signal: controller.signal,
    });

    expect(factory).toHaveBeenCalledWith(controller.signal);
    expect(engine.terminate).toHaveBeenCalledOnce();
  });

  it('AT-V09 ends the proof when its signal was pulled before the page', async () => {
    // A listener on a signal that is pulled already never answers. The pull
    // that came while the pages were written must end the proof all the same.
    const controller = new AbortController();
    controller.abort();
    const reads: PixelRect[] = [];
    const engine = engineAnswered({ [BAND]: [word('control', 5, 5)] });

    await expect(
      provePage({ raster: raster(), readPicture: readerFor(reads), engine, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toHaveLength(0);
    expect(engine.recognize).not.toHaveBeenCalled();
  });

  it('PL-S03 / AT-V01 reports the scale the canvas budget granted', async () => {
    // At half the scale the band is half as wide: 96 x 46 pixels.
    const engine = engineAnswered({ '96x46': [word('control', 5, 34)] });
    const reports = await provePagesOf(
      [{ page: 2, raster: { ...raster(), scale: 0.5 } }],
      { factory: () => Promise.resolve(engine), readPicture: () => readerFor([]) },
    );

    expect(reports).toEqual([{ page: 2, scale: 0.5 }]);
  });
});
