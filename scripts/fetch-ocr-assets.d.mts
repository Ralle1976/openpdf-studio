/**
 * The types of the script that lays the assets of the proof into the tree.
 *
 * The script runs under plain Node, so it is JavaScript. The suite proves
 * what it writes, and TypeScript needs to know what it offers.
 */

export declare const TESSDATA_FAST_COMMIT: string;

export declare const LANGUAGES: readonly {
  readonly code: string;
  readonly url: string;
  readonly rawSha256: string;
}[];

export declare const ASSET_SHA256: Readonly<Record<string, string>>;

export declare function sha256Hex(data: Buffer | Uint8Array | string): string;

export declare function assertSha256(
  data: Buffer | Uint8Array | string,
  expected: string,
  label: string,
): string;

/**
 * The worker of tesseract.js as it ships, with the corrections of the tree
 * and the notice at its head. A line that is not where it was said to be
 * refuses by name.
 */
export declare function correctWorker(upstream: string): string;
