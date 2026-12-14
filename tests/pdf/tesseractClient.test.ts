import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OEM } from 'tesseract.js';
import type { PixelRect } from '../../src/core/types';
import { PdfError } from '../../src/pdf/document';
import type { UnprovenPage } from '../../src/pdf/bakePlan';
import { ENGINE_START_BUDGET_MS } from '../../src/pdf/ocr/constants';
import type { OcrImage } from '../../src/pdf/ocr/engine';
import { tesseractEngineFactory } from '../../src/pdf/ocr/tesseract';
import type { ProofReader } from '../../src/pdf/ocrVerify';

// The page of the library is read here alone, to hold the workbench to the mode
// the engine names; the workbench itself imports nothing of it
// (`tests/config/ocrPage.test.ts`).
const LANGUAGE_BYTES = new Uint8Array(200_000);
LANGUAGE_BYTES[0] = 0x1f;
LANGUAGE_BYTES[1] = 0x8b;

interface Packet {
  action: string;
  jobId: string;
  payload: unknown;
}

/**
 * What a read comes back with: a picture of one byte reads as nothing — the
 * box of the tests — and a wider crop reads as one word well above the floor
 * of confidence, placed at the edge of the crop, so a band proves the engine
 * reads while every box stays silent.
 */
function readAnswer(packet: Packet): unknown {
  const image = (packet.payload as { image?: Uint8Array }).image;
  if (!image || image.byteLength <= 1) return { blocks: [] };
  return {
    blocks: [
      {
        paragraphs: [
          {
            lines: [
              {
                words: [
                  { text: 'Approved', confidence: 96, bbox: { x0: 0, y0: 0, x1: 10, y1: 10 } },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

class FakeWorker {
  static instances: FakeWorker[] = [];
  static answerStartup = true;
  /** What the worker answers a step with, by action: a string, as the real one does. */
  static refusal: Partial<Record<string, string>> = {};
  readonly messages: Packet[] = [];
  readonly transfers: unknown[][] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;

  constructor(readonly url: string) {
    FakeWorker.instances.push(this);
  }

  postMessage(packet: Packet, transfer: unknown[] = []) {
    this.messages.push(packet);
    this.transfers.push(transfer);
    if (!FakeWorker.answerStartup || !['load', 'loadLanguage', 'initialize', 'recognize'].includes(packet.action))
      return;
    const refusal = FakeWorker.refusal[packet.action] ?? contractFault(packet);
    queueMicrotask(() => {
      this.onmessage?.({
        data: { ...packet, status: refusal ? 'reject' : 'resolve', data: refusal ?? readAnswer(packet) },
      });
    });
  }

  terminate() {
    this.terminated = true;
  }
}

/**
 * Two refusals of the worker of tesseract.js 6.0.1 that come from the shape of
 * what it is asked for and not from a fault of the host: `initialize` takes
 * the names of the languages, and a folder for their data is made once per
 * call, so the second language finds it there already.
 */
function contractFault(packet: Packet): string | null {
  const { langs, options } = packet.payload as { langs: unknown[]; options?: { dataPath?: string } };
  if (packet.action === 'initialize' && langs.some((lang) => typeof lang !== 'string')) {
    return 'initialization failed';
  }
  if (packet.action === 'loadLanguage' && options?.dataPath && langs.length > 1) {
    return 'ErrnoError: EEXIST';
  }
  return null;
}

function languageResponse(bytes = LANGUAGE_BYTES, declaredLength = bytes.length) {
  return new Response(bytes, {
    status: 200,
    headers: { 'Content-Length': String(declaredLength) },
  });
}

describe('the same-origin tesseract worker', () => {
  beforeEach(() => {
    FakeWorker.instances = [];
    FakeWorker.answerStartup = true;
    FakeWorker.refusal = {};
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(languageResponse())));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('PL-S02 starts one classic same-origin worker with checked eng+deu bytes and no cache', async () => {
    const engine = await tesseractEngineFactory();
    await engine.terminate();

    const worker = FakeWorker.instances[0];
    expect(worker).toBeDefined();
    // Outside a window the assets resolve beside the module of the engine.
    const base = new URL(import.meta.url).href;
    expect(worker!.url).toBe(new URL('/ocr/engine/worker.min.js', base).href);
    expect(worker!.messages.map((message) => message.action)).toEqual(['load', 'loadLanguage', 'initialize']);
    // The mode is the library's own, though the workbench does not import its page.
    const start = worker!.messages[2]!.payload as { langs: unknown[]; oem: number };
    expect(start.oem).toBe(OEM.LSTM_ONLY);
    // The engine is started by the names of the languages: their bytes were
    // written by the step before, which asks for no folder of its own.
    expect(start.langs).toEqual(['eng', 'deu']);
    const load = worker!.messages[1]!.payload as {
      langs: { code: string; data: Uint8Array }[];
      options: { cacheMethod: string; corePath?: string };
    };
    expect(load.langs.map((language) => language.code)).toEqual(['eng', 'deu']);
    expect(load.options.cacheMethod).toBe('none');
    expect(load.options).not.toHaveProperty('dataPath');
    expect(worker!.messages[0]!.payload).toMatchObject({
      options: { corePath: new URL('/ocr/engine', base).href, lstmOnly: true },
    });
    // The language bytes cross as transferables, not as clones (AT-P2-X01):
    // one buffer per language, and the buffers are the ones the payload
    // carries — the worker takes them over, the page pays no copy.
    const sent = worker!.transfers[1]!;
    expect(sent).toEqual([load.langs[0]!.data.buffer, load.langs[1]!.data.buffer]);
  });

  it('a refusal of the engine reaches the export by name', async () => {
    FakeWorker.refusal = { initialize: 'initialization failed' };

    const refusal: unknown = await tesseractEngineFactory().catch((error: unknown) => error);

    // A bare error would leave the workbench with its word for every nameless fault.
    expect(refusal).toBeInstanceOf(PdfError);
    expect(refusal).toMatchObject({ code: 'unsupported', message: 'The proof engine failed: initialization failed.' });
    expect(FakeWorker.instances[0]?.terminated).toBe(true);
  });

  it('AT-V04 names an engine whose worker did not load', async () => {
    FakeWorker.answerStartup = false;

    const pending = tesseractEngineFactory();
    await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(1));
    // A worker whose file never came reports an error without a message.
    FakeWorker.instances[0]!.onerror?.({ message: '' });

    await expect(pending).rejects.toThrow(/engine failed: its worker \(.*ocr\/engine\/worker\.min\.js\) did not load/);
    expect(FakeWorker.instances[0]?.terminated).toBe(true);
  });

  it('AT-V04 rejects a language response whose declared and actual lengths differ', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(languageResponse(LANGUAGE_BYTES, LANGUAGE_BYTES.length - 1))),
    );

    await expect(tesseractEngineFactory()).rejects.toThrow(/language data.*length/i);
  });

  it('AT-V04 takes the language data a host unpacked on the way', async () => {
    // A host that goes by the ending of the name answers the packed file with
    // a content encoding: the browser unpacks it before the page reads a
    // byte, and the length the host declared is that of the packing.
    const unpacked = new Uint8Array(400_000);
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(unpacked, {
            status: 200,
            headers: { 'Content-Encoding': 'gzip', 'Content-Length': String(unpacked.length / 2) },
          }),
        ),
      ),
    );

    const engine = await tesseractEngineFactory();
    await engine.terminate();

    const load = FakeWorker.instances[0]!.messages[1]!.payload as { langs: { data: Uint8Array }[] };
    expect(load.langs.map((language) => language.data)).toEqual([unpacked, unpacked]);
  });

  it('AT-V04 names language data that is neither packed nor unpacked on the way', async () => {
    const stranger = new Uint8Array(400_000);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(languageResponse(stranger))));

    await expect(tesseractEngineFactory()).rejects.toThrow(/language data.*not what it claims/i);
  });

  it('AT-V04 names language data that broke on the way', async () => {
    // A file that ends before the length the host declared: the browser
    // stops the body itself, before the page could count a byte of it.
    const broken = () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError('net::ERR_CONTENT_LENGTH_MISMATCH'));
          },
        }),
        { status: 200 },
      );
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(broken())));

    await expect(tesseractEngineFactory()).rejects.toThrow(/language data.*on the way/i);
  });

  it('AT-V08 terminates the worker when engine startup exceeds its budget', async () => {
    vi.useFakeTimers();
    FakeWorker.answerStartup = false;

    const pending = tesseractEngineFactory();
    const rejection = expect(pending).rejects.toThrow(/Starting the proof engine/i);
    await vi.advanceTimersByTimeAsync(ENGINE_START_BUDGET_MS + 1);

    await rejection;
    expect(FakeWorker.instances[0]?.terminated).toBe(true);
  });

  it('AT-V09 aborts startup and terminates the handle immediately', async () => {
    FakeWorker.answerStartup = false;
    const controller = new AbortController();
    const pending = tesseractEngineFactory(controller.signal);
    await vi.waitFor(() => expect(FakeWorker.instances).toHaveLength(1));

    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
  });

  it('AT-P2-X01 hands the picture of a read to the worker itself, not a copy of it', async () => {
    const engine = await tesseractEngineFactory();
    const bytes = new Uint8Array(64);
    const picture: OcrImage = { bytes, width: 8, height: 8 };

    await engine.recognize(picture);
    await engine.terminate();

    const read = FakeWorker.instances[0]!.messages[3]!;
    expect(read.action).toBe('recognize');
    // The packet carries the picture the caller held — the page pays no
    // copy to place it there.
    expect((read.payload as { image: Uint8Array }).image).toBe(picture.bytes);
    // Its buffer crosses as a transferable (AT-P2-X01), as the language
    // bytes did: the worker takes it over, and the caller who handed the
    // bytes over keeps no use of them after the call.
    expect(FakeWorker.instances[0]!.transfers[3]).toEqual([picture.bytes.buffer]);
  });

  it('AT-P2-D04 asks for nothing of the proof before it runs, and the run keeps nothing when it ends', async () => {
    // The modules of the proof are read only now, under the stubs of this
    // file: a module that asked for its assets as it was read would be
    // caught by the same stub, not missed because the import came before
    // them.
    vi.resetModules();
    const [{ tesseractEngineFactory: runFactory }, { provePagesOf }] = await Promise.all([
      import('../../src/pdf/ocr/tesseract'),
      import('../../src/pdf/bakePlan'),
    ]);

    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    expect(FakeWorker.instances).toHaveLength(0);

    // The redaction box of the page of the tests, in whole pixels, and the
    // reader of the tests: the crop is the picture — one byte for the box
    // itself, more for any crop beside it — so the worker of the fake knows
    // what it was handed: the box reads nothing, the band reads a word.
    const box: PixelRect = { x: 40, y: 40, width: 20, height: 10 };
    const readerOf: ProofReader = async (rect) => ({
      bytes: new Uint8Array(rect.width === box.width && rect.height === box.height ? 1 : 4),
      width: rect.width,
      height: rect.height,
    });
    const unprovenPage = (): UnprovenPage => ({
      page: 0,
      raster: {
        bytes: new Uint8Array(16),
        format: 'png',
        width: 200,
        height: 100,
        pixelWidth: 400,
        pixelHeight: 200,
        scale: 2,
        painted: [box],
      },
    });

    // The run itself builds the engine, proves its page, and ends it: the
    // worker of the run is gone because the run ended, not because the test
    // reached for the handle.
    const reports = await provePagesOf([unprovenPage()], {
      factory: runFactory,
      readPicture: () => readerOf,
    });

    expect(reports).toEqual([{ page: 0, scale: 2 }]);
    expect(FakeWorker.instances[0]!.terminated).toBe(true);
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);

    // A second run asks the origin again — the language data of the first is
    // held by no cache (PL-S02, `cacheMethod: 'none'`), so a fresh worker
    // starts and the bytes cross once more.
    await provePagesOf([unprovenPage()], {
      factory: runFactory,
      readPicture: () => readerOf,
    });

    expect(FakeWorker.instances).toHaveLength(2);
    expect(FakeWorker.instances[1]!.terminated).toBe(true);
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(4);
  });
});
