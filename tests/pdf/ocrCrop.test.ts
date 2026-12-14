import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PageRaster } from '../../src/core/types';
import { readPictureOf } from '../../src/pdf/ocr/crop';

interface Call {
  id: string;
  kind: 'init' | 'crop';
  rect?: { x: number; y: number; width: number; height: number };
}

class CropWorker {
  static instances: CropWorker[] = [];
  static answer = true;
  readonly calls: Call[] = [];
  readonly transfers: unknown[][] = [];
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  terminated = false;

  constructor(readonly url: string) {
    CropWorker.instances.push(this);
  }

  postMessage(call: Call, transfer: unknown[] = []) {
    this.calls.push(call);
    this.transfers.push(transfer);
    if (!CropWorker.answer) return;
    queueMicrotask(() => {
      this.onmessage?.({
        data: call.kind === 'init'
          ? { id: call.id, ok: true }
          : { id: call.id, ok: true, bytes: new Uint8Array([7, 8, 9]).buffer, width: 30, height: 20 },
      });
    });
  }

  terminate() {
    this.terminated = true;
  }
}

const RASTER: PageRaster = {
  bytes: new Uint8Array([1, 2, 3]),
  format: 'png',
  width: 200,
  height: 100,
  pixelWidth: 400,
  pixelHeight: 200,
  scale: 2,
};

describe('the crop worker of the proof', () => {
  beforeEach(() => {
    CropWorker.instances = [];
    CropWorker.answer = true;
    vi.stubGlobal('Worker', CropWorker);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('AT-V06 decodes and crops outside the calling thread', async () => {
    const reader = readPictureOf(RASTER);
    const rect = { x: 10, y: 20, width: 30, height: 20 };

    const image = await reader(rect);

    expect([...image.bytes]).toEqual([7, 8, 9]);
    expect(image).toMatchObject({ width: 30, height: 20 });
    expect(CropWorker.instances[0]!.calls.map((call) => call.kind)).toEqual(['init', 'crop']);
    expect(CropWorker.instances[0]!.calls[1]!.rect).toEqual(rect);
    // The worker comes from the origin of the workbench, not from a blob, and
    // every buffer the page hands over crosses as a transferable: the worker
    // takes the raster over without the page paying a copy for it (AT-P2-X01).
    expect(CropWorker.instances[0]!.url).not.toContain('blob:');
    const sent = CropWorker.instances[0]!.transfers[0]!;
    expect(sent).toHaveLength(1);
    expect(new Uint8Array(sent[0] as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    expect(CropWorker.instances[0]!.transfers[1]).toEqual([]);
    reader.close?.();
    expect(CropWorker.instances[0]!.terminated).toBe(true);
  });

  it('AT-V09 terminates the crop worker on cancellation', async () => {
    CropWorker.answer = false;
    const controller = new AbortController();
    const reader = readPictureOf(RASTER);
    const pending = reader({ x: 0, y: 0, width: 20, height: 20 }, controller.signal);

    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(CropWorker.instances[0]!.terminated).toBe(true);
  });
});
