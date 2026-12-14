import { PdfError } from '../document';
import { assetUrl } from './assets';

const GZIP_MAGIC_FIRST = 0x1f;
const GZIP_MAGIC_SECOND = 0x8b;
const MIN_LANGUAGE_BYTES = 200_000;

/**
 * The language data of the proof, taken from the origin of the workbench.
 *
 * The data travels beside the bundle as a packed file. What a page receives
 * depends on the host: one that goes by the ending of the name answers with a
 * content encoding, and the browser unpacks the file before the page reads a
 * byte; another hands the packing over as it is. The bytes are judged by what
 * they are, so the proof runs on either host — and a file that is neither, or
 * that broke on the way, is refused by name (AT-V04).
 */
export async function loadLanguageData(code: string, signal?: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(assetUrl(`lang/${code}.traineddata.gz`), { signal });
  if (!response.ok) {
    throw new PdfError(
      'unsupported',
      `The proof could not load its language data (${code}): the file of the tree did not answer.`,
    );
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    // The cancel keeps its own name: it is the user's, and not a fault of the file.
    if (signal?.aborted) throw error;
    throw new PdfError(
      'unsupported',
      `The proof could not load its language data (${code}): the file broke on the way.`,
    );
  }
  const packed = isPacked(bytes);
  // The length the host declared is that of the packing. It is held against
  // these bytes only when they are the packing; unpacked on the way, it says
  // nothing of what arrived.
  const unpacked = !packed && response.headers.has('content-encoding');
  if (!unpacked) {
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > 0 && declared !== bytes.length) {
      throw new PdfError(
        'unsupported',
        `The proof could not load its language data (${code}): the declared length does not match the file.`,
      );
    }
  }
  if (bytes.length < MIN_LANGUAGE_BYTES || (!packed && !unpacked)) {
    throw new PdfError(
      'unsupported',
      `The proof could not load its language data (${code}): the file is not what it claims to be.`,
    );
  }
  return bytes;
}

function isPacked(bytes: Uint8Array): boolean {
  return bytes[0] === GZIP_MAGIC_FIRST && bytes[1] === GZIP_MAGIC_SECOND;
}
