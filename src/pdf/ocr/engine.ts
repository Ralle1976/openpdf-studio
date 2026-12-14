/**
 * The seam between the workbench and the reading engine.
 *
 * The proof of the pixels needs a machine that reads words out of pictures.
 * Which machine — tesseract today — is behind this seam: the proof asks for
 * a factory, hands it the encoded pictures (PNG or JPEG, what the raster
 * already wrote), and takes words with a confidence and their place in the
 * picture back. The tests of the proof build a factory that answers from a
 * script; the browser builds the one in `tesseract.ts`. Neither sees the
 * other.
 */

/**
 * An encoded picture the engine reads, in the pixels of the raster.
 *
 * The bytes are a PNG or a JPEG — the engine reads the same encodings the
 * workbench writes, so no picture is re-encoded for the proof.
 */
export interface OcrImage {
  bytes: Uint8Array;
  /** Pixels across. */
  width: number;
  /** Pixels down. */
  height: number;
}

/** One word the engine read, and where it sits in the picture. */
export interface OcrWord {
  text: string;
  /** 0..100 */
  confidence: number;
  /** In pixels of the picture the word was read from. */
  left: number;
  top: number;
  width: number;
  height: number;
}

/** A machine that reads words out of pictures. */
export interface OcrEngine {
  /** Reads words out of a picture — and takes its bytes over (AT-P2-X01): the caller keeps no use of them after the call. */
  recognize(image: OcrImage, signal?: AbortSignal): Promise<OcrWord[]>;
  /** Ends the machine; a factory handed out twice is terminated once. */
  terminate(): Promise<void>;
}

/** Builds an engine once per export; abort also covers asset loading and startup. */
export type OcrEngineFactory = (signal?: AbortSignal) => Promise<OcrEngine>;
