/**
 * The types of the server module of the proof.
 *
 * The proof runs under plain Node, so its modules are JavaScript. The suite
 * proves them, and TypeScript needs to know what they offer.
 */

export declare const TITLE: string;

export declare class ForeignServer extends Error {}

/** A port that is free. */
export declare function freePort(): Promise<number>;

/**
 * Waits until the preview server answers with the workbench.
 */
export declare function waitForServer(
  url: string,
  preview: { exitCode: number | null },
  timeoutMs?: number,
): Promise<void>;
