/**
 * The types of the picture module of the proof.
 *
 * The proof runs under plain Node, so its modules are JavaScript. The suite
 * proves them, and TypeScript needs to know what they offer.
 */

/** The root the pictures of the tree live under, one directory per platform. */
export declare const PICTURES_ROOT: string;

/** The directory of a platform under the root of the pictures of the tree. */
export declare function platformDirectory(platform?: string): string;

/** The pictures of the tree of this platform. */
export declare const PICTURES: string;

/** The flags that make the drawing of the browser the same on every machine. */
export declare const DETERMINISTIC: string[];

/** The flag that takes the voice of the browser. */
export declare const SILENT: string[];

/** A picture of a run and the picture of the tree it differs from. */
export interface Difference {
  /** The name of the picture. */
  name: string;
  /** The pixels that differ, or -1 where the tree holds no such picture. */
  count: number;
}

/** Where the pictures of a run are written, and whether they are compared. */
export declare function destination(): {
  dir: string;
  compare: boolean;
  scratch: boolean;
};

/** The pictures of two directories, compared as what they show. */
export declare function comparePictures(written: string, tree: string): Difference[];
