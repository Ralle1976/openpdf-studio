/**
 * The types of the script that lays the assets of the proof into the tree.
 *
 * The script runs under plain Node, so it is JavaScript. The suite proves
 * what it writes, and TypeScript needs to know what it offers.
 */

/**
 * The worker of tesseract.js as it ships, with the corrections of the tree
 * and the notice at its head. A line that is not where it was said to be
 * refuses by name.
 */
export declare function correctWorker(upstream: string): string;
