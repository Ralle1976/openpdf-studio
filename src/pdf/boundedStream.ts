/**
 * Decoding a stream under a hard cap on the bytes it decodes to.
 *
 * A filter can turn a few kilobytes into gigabytes. A stream is decoded one
 * filter stage at a time here, and every stage is stopped at the cap before
 * it allocates or inflates beyond it. The readers of scripts and of CMaps
 * share this way of reading, so a bomb in either names its refusal instead of
 * ending the tab.
 */
import { decodePDFRawStream, PDFArray, PDFDict, PDFName, PDFRawStream } from '@cantoo/pdf-lib';

/** Headroom above the byte cap for filter readBlock lookahead (e.g. LZW / ASCIIHex). */
const DECODE_HEADROOM_BYTES = 8 * 1024;
/** The most filters one stream may chain. */
const MAX_FILTER_CHAIN = 8;

export class StreamLimitError extends Error {
  constructor() {
    super('stream exceeds decoded size limit');
  }
}

/**
 * Caps a pdf-lib DecodeStream instance before `readBlock()` can run so even a
 * single-block FlateDecode stream cannot allocate or inflate beyond the cap.
 */
function attachStreamCap(stream: object, maxAllocatedBytes: number): void {
  const candidate = stream as {
    buffer?: Uint8Array;
    ensureBuffer?: (requested: number) => Uint8Array;
    readBlock?: () => void;
  };
  if (typeof candidate.ensureBuffer === 'function') {
    candidate.ensureBuffer = function boundedEnsureBuffer(requested: number): Uint8Array {
      const current = this.buffer;
      if (current && requested <= current.byteLength) return current;
      if (requested > maxAllocatedBytes) {
        throw new StreamLimitError();
      }
      let size = 512;
      while (size < requested && size < maxAllocatedBytes) {
        size *= 2;
      }
      if (size > maxAllocatedBytes) size = maxAllocatedBytes;
      const next = new Uint8Array(size);
      if (current) next.set(current);
      this.buffer = next;
      return next;
    };
  }
  if (typeof candidate.readBlock === 'function') {
    const origReadBlock = candidate.readBlock;
    let blocks = 0;
    candidate.readBlock = function boundedReadBlock(): void {
      blocks += 1;
      if (blocks > maxAllocatedBytes) {
        throw new StreamLimitError();
      }
      origReadBlock.call(this);
    };
  }
}

function decodeBoundedStage(stageStream: PDFRawStream, stageLimit: number): Uint8Array {
  const decoded = decodePDFRawStream(stageStream);
  attachStreamCap(decoded, stageLimit + DECODE_HEADROOM_BYTES);
  const bytes = decoded.getBytes(stageLimit + 1);
  if (bytes.length > stageLimit) {
    throw new StreamLimitError();
  }
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

/**
 * Decodes a raw stream one filter stage at a time under a hard byte cap.
 *
 * Running each filter stage separately guarantees that chained filters (such
 * as `[/FlateDecode /FlateDecode]`) cannot inflate an inner bomb inside the
 * outer filter's constructor before the byte cap is attached.
 *
 * Throws a StreamLimitError for a stream that decodes to more than `maxBytes`.
 */
export function decodeRawStreamBounded(entry: PDFRawStream, maxBytes: number): Uint8Array {
  const filterEntry = entry.dict.lookup(PDFName.of('Filter'));
  const parmsEntry = entry.dict.lookup(PDFName.of('DecodeParms'));
  const stages: Array<{ filter: PDFName; parms?: PDFDict }> = [];

  if (filterEntry instanceof PDFName) {
    stages.push({
      filter: filterEntry,
      parms: parmsEntry instanceof PDFDict ? parmsEntry : undefined,
    });
  } else if (filterEntry instanceof PDFArray) {
    if (filterEntry.size() > MAX_FILTER_CHAIN) {
      throw new StreamLimitError();
    }
    const parmsArray = parmsEntry instanceof PDFArray ? parmsEntry : undefined;
    for (let i = 0; i < filterEntry.size(); i += 1) {
      const filter = filterEntry.lookup(i, PDFName);
      const parms = parmsArray
        ? parmsArray.lookupMaybe(i, PDFDict)
        : i === 0 && parmsEntry instanceof PDFDict
          ? parmsEntry
          : undefined;
      stages.push({ filter, parms });
    }
  } else if (filterEntry !== undefined) {
    throw new Error('Unexpected /Filter type on the stream');
  }

  let currentBytes = entry.contents;
  if (entry.transform) {
    const plainDict = PDFDict.withContext(entry.dict.context);
    const plainStream = PDFRawStream.of(plainDict, currentBytes, entry.transform);
    const decryptLimit = stages.length === 0 ? maxBytes : Math.max(currentBytes.length, maxBytes);
    currentBytes = decodeBoundedStage(plainStream, decryptLimit);
  } else if (stages.length === 0) {
    if (currentBytes.length > maxBytes) {
      throw new StreamLimitError();
    }
    return currentBytes;
  }

  for (let i = 0; i < stages.length; i += 1) {
    const stage = stages[i]!;
    const stageDict = PDFDict.withContext(entry.dict.context);
    stageDict.set(PDFName.of('Filter'), stage.filter);
    if (stage.parms) stageDict.set(PDFName.of('DecodeParms'), stage.parms);
    const stageLimit = i === stages.length - 1 ? maxBytes : maxBytes * 2;
    currentBytes = decodeBoundedStage(PDFRawStream.of(stageDict, currentBytes), stageLimit);
  }

  return currentBytes;
}
