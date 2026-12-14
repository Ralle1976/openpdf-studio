import type { PageRaster, PixelRect } from '../../core/types';
import type { OcrImage } from './engine';
import type { ProofReader } from '../ocrVerify';

interface Reply {
  id: string;
  ok: boolean;
  bytes?: ArrayBuffer;
  width?: number;
  height?: number;
  error?: string;
}

/** One lazy classic worker per page: no nested worker and no main-thread canvas. */
export function readPictureOf(raster: PageRaster): ProofReader {
  let worker: Worker | null = null;
  let ready: Promise<void> | null = null;
  let sequence = 0;
  let closed = false;
  const pending = new Map<string, { resolve: (reply: Reply) => void; reject: (error: unknown) => void }>();

  const close = (reason: unknown = cancelled()) => {
    if (closed) return;
    closed = true;
    worker?.terminate();
    for (const job of pending.values()) job.reject(reason);
    pending.clear();
  };

  const call = <T>(kind: 'init' | 'crop', signal: AbortSignal | undefined, body: object): Promise<T> => {
    if (closed) return Promise.reject(cancelled());
    if (!worker) {
      worker = new Worker(new URL('../../workers/ocrCrop.worker.ts', import.meta.url), { type: 'classic' });
      worker.onmessage = ({ data }: { data: Reply }) => {
        const job = pending.get(data.id);
        if (!job) return;
        pending.delete(data.id);
        if (data.ok) job.resolve(data);
        else job.reject(new Error(data.error ?? 'The crop worker failed.'));
      };
      worker.onerror = ({ message }) => close(new Error(`The crop worker failed: ${message}`));
    }
    sequence += 1;
    const id = String(sequence);
    return new Promise<T>((resolve, reject) => {
      const pulled = () => close();
      pending.set(id, {
        resolve: (reply) => {
          signal?.removeEventListener('abort', pulled);
          resolve(
            (kind === 'crop'
              ? { bytes: new Uint8Array(reply.bytes!), width: reply.width!, height: reply.height! }
              : undefined) as T,
          );
        },
        reject: (error) => {
          signal?.removeEventListener('abort', pulled);
          reject(error);
        },
      });
      signal?.addEventListener('abort', pulled, { once: true });
      if (signal?.aborted) {
        close();
        return;
      }
      const packet = { id, kind, ...body };
      worker!.postMessage(packet, kind === 'init' ? [(body as { bytes: ArrayBuffer }).bytes] : []);
    });
  };

  const reader = (async (rect: PixelRect, signal?: AbortSignal) => {
    if (!ready) ready = call<void>('init', signal, { bytes: new Uint8Array(raster.bytes).buffer });
    await ready;
    return call<OcrImage>('crop', signal, { rect });
  }) as ProofReader;
  reader.close = () => close();
  return reader;
}

function cancelled(): DOMException {
  return new DOMException('The export was cancelled.', 'AbortError');
}
