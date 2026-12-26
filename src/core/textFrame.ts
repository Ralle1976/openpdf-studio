/**
 * The line of a word (§4.3, v0.2).
 *
 * The words are read from the page as a reader sees it, and the file keeps
 * them in the frame of the page. A turned page carries its words the way the
 * turn carries the page: the line runs upward along the right edge of a page
 * turned by a quarter, and its letters stand across it. The frame says where
 * the line begins and which way it runs, so the invisible text of a searchable
 * file lands on the words it belongs to.
 */
import { displayedToUser } from './frame';
import type { PageBox } from './frame';
import type { Rect } from './types';

/**
 * The line of a word: where it begins, how far it runs and how tall its
 * letters stand.
 */
export interface TextFrame {
  /** Where the line begins. */
  x: number;
  y: number;
  /** The turn of the line, in degrees. */
  angle: number;
  /** The height of the letters. */
  size: number;
  /** The length of the line. */
  length: number;
}

/**
 * The line of a word that was read on a page that may stand turned.
 *
 * `rect` is the word in user space; `rotation` is the turn of its page.
 */
export function textFrameOf(rect: Rect, rotation: number): TextFrame {
  // The directions the page turns its words by, read from the conversion
  // itself: the run of the line is the way the reader's right hand goes, the
  // rise of the letters the way the reader's eye goes up.
  const flat: PageBox = { x: 0, y: 0, width: 0, height: 0 };
  const origin = displayedToUser(flat, rotation, { x: 0, y: 0 });
  const right = displayedToUser(flat, rotation, { x: 1, y: 0 });
  const up = displayedToUser(flat, rotation, { x: 0, y: 1 });
  const run = { x: right.x - origin.x, y: right.y - origin.y };
  const rise = { x: up.x - origin.x, y: up.y - origin.y };

  const corners = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];
  const along = corners.map((corner) => corner.x * run.x + corner.y * run.y);
  const above = corners.map((corner) => corner.x * rise.x + corner.y * rise.y);

  // The line begins at the corner that lies first along the run and lowest
  // along the rise: the place the letters stand on.
  let start = 0;
  for (let index = 1; index < corners.length; index += 1) {
    if (
      along[index]! < along[start]! ||
      (along[index] === along[start]! && above[index]! < above[start]!)
    ) {
      start = index;
    }
  }

  const length = Math.max(...along) - Math.min(...along);
  const size = Math.max(...above) - Math.min(...above);
  const angle = (Math.atan2(run.y, run.x) * 180) / Math.PI;
  return {
    x: corners[start]!.x,
    y: corners[start]!.y,
    angle: ((angle % 360) + 360) % 360,
    size,
    length,
  };
}
