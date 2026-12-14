/**
 * tests/config/picture.ts — two pictures compared as what they show.
 *
 * The reader lives in `scripts/picture.mjs`, because the proof compares the
 * pictures it writes with the ones of the tree and runs under plain Node.
 * This module is the door the suite uses to it.
 */
export { differingPixels, readPicture, visibleDifferences, VISIBLE } from '../../scripts/picture.mjs';
export type { Picture } from '../../scripts/picture.mjs';
