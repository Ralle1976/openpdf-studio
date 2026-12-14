import { PdfError } from '../document';
import { assetUrl } from './assets';
import { ENGINE_START_BUDGET_MS, PROOF_LANGUAGES, PROOF_PAGE_BUDGET_MS } from './constants';
import type { OcrEngineFactory, OcrWord } from './engine';
import { loadLanguageData } from './languageData';

/**
 * The engine's LSTM-only mode, as tesseract.js numbers it. The page of the
 * library is not imported for one value: it would bring a CDN and a blob
 * worker into the bundle as dead code.
 */
const LSTM_ONLY = 1;

type Packet = {
  workerId: string;
  jobId: string;
  action: string;
  payload: unknown;
};

type Reply = Packet & {
  status: 'resolve' | 'reject' | 'progress';
  data: unknown;
};

interface ProtocolWorker {
  call<T>(action: string, payload: unknown, transfer?: Transferable[]): Promise<T>;
  terminate(): void;
}

/**
 * The engine of the pixel proof is tesseract.js, read through its worker file
 * from the origin of the workbench. This small client owns the worker from its
 * first second, so startup cancellation cannot orphan it (AT-V08, AT-V09).
 */
export const tesseractEngineFactory: OcrEngineFactory = async (signal) => {
  const started = Date.now();
  const languages = await raceBudget(
    Promise.all(PROOF_LANGUAGES.map((code) => loadLanguageData(code, signal))),
    ENGINE_START_BUDGET_MS,
    startTimeout(),
    signal,
  );
  const client = openWorker(assetUrl('engine/worker.min.js'), signal);
  try {
    await raceBudget(
      (async () => {
        await client.call('load', {
          options: { lstmOnly: true, corePath: assetUrl('engine'), logging: false },
        });
        await client.call(
          'loadLanguage',
          {
            langs: PROOF_LANGUAGES.map((code, index) => ({ code, data: languages[index] })),
            options: {
              langPath: assetUrl('lang'),
              cacheMethod: 'none',
              gzip: true,
              lstmOnly: true,
            },
          },
          // The language bytes cross as transferables: the worker takes the
          // buffers over instead of the page paying a copy for each.
          languages.flatMap((bytes) => [bytes.buffer as ArrayBuffer]),
        );
        // The engine starts by the names of the languages. Their bytes stay in
        // the memory of the worker, where the step before wrote them: no
        // folder is named for them, because the worker makes one per language
        // and refuses the second.
        await client.call('initialize', { langs: PROOF_LANGUAGES, oem: LSTM_ONLY, config: {} });
      })(),
      Math.max(1, ENGINE_START_BUDGET_MS - (Date.now() - started)),
      startTimeout(),
      signal,
    );
  } catch (error) {
    client.terminate();
    throw error;
  }

  return {
    recognize: async (image, recognizeSignal) => {
      try {
        const data = await raceBudget(
          client.call<RecognitionData>(
            'recognize',
            {
              image: image.bytes,
              options: {},
              output: { blocks: true, text: false, hocr: false, tsv: false },
            },
            // The picture crosses as a transferable, as its languages did:
            // the worker takes the buffer over and the page pays no copy for
            // it (AT-P2-X01). The read hands the bytes over for good — the
            // crop of a page is never touched again once it reaches the
            // engine.
            [image.bytes.buffer as ArrayBuffer],
          ),
          PROOF_PAGE_BUDGET_MS,
          'Reading a page took longer than the proof allows.',
          recognizeSignal,
        );
        return wordsOf(data);
      } catch (error) {
        client.terminate();
        throw error;
      }
    },
    terminate: async () => client.terminate(),
  };
};

interface RecognitionData {
  blocks: {
    paragraphs: {
      lines: {
        words: {
          text: string;
          confidence: number;
          bbox: { x0: number; y0: number; x1: number; y1: number };
        }[];
      }[];
    }[];
  }[] | null;
}

function openWorker(url: string, signal?: AbortSignal): ProtocolWorker {
  const worker = new Worker(url);
  const pending = new Map<string, { resolve: (data: unknown) => void; reject: (error: unknown) => void }>();
  let sequence = 0;
  let terminated = false;

  const stop = (reason: unknown) => {
    if (terminated) return;
    terminated = true;
    worker.terminate();
    signal?.removeEventListener('abort', pulled);
    for (const job of pending.values()) job.reject(reason);
    pending.clear();
  };
  const pulled = () => stop(aborted());
  signal?.addEventListener('abort', pulled, { once: true });
  if (signal?.aborted) pulled();

  worker.onmessage = ({ data }: { data: Reply }) => {
    if (data.status === 'progress') return;
    const key = `${data.action}-${data.jobId}`;
    const job = pending.get(key);
    if (!job) return;
    pending.delete(key);
    if (data.status === 'resolve') job.resolve(data.data);
    else job.reject(engineFault(String(data.data)));
  };
  worker.onerror = ({ message }) => {
    // A worker whose file never came reports an error without a word in it.
    stop(engineFault(message || `its worker (${new URL(url).pathname}) did not load`));
  };

  return {
    call<T>(action: string, payload: unknown, transfer?: Transferable[]): Promise<T> {
      if (terminated) return Promise.reject(aborted());
      sequence += 1;
      const jobId = String(sequence);
      return new Promise<T>((resolve, reject) => {
        pending.set(`${action}-${jobId}`, {
          resolve: (data) => resolve(data as T),
          reject,
        });
        const packet: Packet = { workerId: 'openpdf-proof', jobId, action, payload };
        // What the worker takes over crosses as a transferable, so the page
        // pays no copy for it (AT-P2-X01).
        worker.postMessage(packet, transfer ?? []);
      });
    },
    terminate: () => stop(aborted()),
  };
}

/**
 * A fault of the engine, by name. The worker answers a failed step with a
 * plain string, and the export names a refusal only when it is asked for one.
 */
function engineFault(detail: string): PdfError {
  return new PdfError('unsupported', `The proof engine failed: ${detail}.`);
}

function wordsOf(data: RecognitionData): OcrWord[] {
  const words: OcrWord[] = [];
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          words.push({
            text: word.text,
            confidence: word.confidence,
            left: word.bbox.x0,
            top: word.bbox.y0,
            width: word.bbox.x1 - word.bbox.x0,
            height: word.bbox.y1 - word.bbox.y0,
          });
        }
      }
    }
  }
  return words;
}

function raceBudget<T>(promise: Promise<T>, budget: number, message: string, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (callback: (value: never) => void, value: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', pulled);
      callback(value as never);
    };
    const timer = setTimeout(() => finish(reject, new PdfError('unsupported', message)), budget);
    const pulled = () => finish(reject, aborted());
    signal?.addEventListener('abort', pulled, { once: true });
    promise.then(
      (value) => finish(resolve, value),
      (error) => finish(reject, error),
    );
  });
}

function startTimeout(): string {
  return `Starting the proof engine took longer than ${Math.round(ENGINE_START_BUDGET_MS / 1000)} seconds.`;
}

function aborted(): DOMException {
  return new DOMException('The export was cancelled.', 'AbortError');
}
