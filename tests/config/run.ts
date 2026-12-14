/**
 * tests/config/run.ts — what a run of the proof says about the tree, and
 * when a second run is needed.
 *
 * The gate cannot know which machine it runs on, so it reads it off the
 * pictures. While one of the pictures comes out as the committed one, the
 * machine is the one the pictures were made on: its rasteriser draws a pixel
 * as the committed run drew it. There every difference is a change of the
 * tree, and the gate is strict — a changed word shows, even where it moves
 * no edge.
 *
 * Only when every picture differs is another rasteriser at work. There a
 * change of the tree hides among the glyphs, so the pictures are compared
 * as what they show (see sameWork.ts), and a second run has to agree with
 * the first: a rasteriser draws the same picture twice, a page that flickers
 * does not.
 */
import { differingPixels } from './picture';
import type { Picture } from './picture';
import { explain, sameWork } from './sameWork';

export interface Judgement {
  /** What is wrong with the run, one sentence each; empty when the tree is clean. */
  failures: string[];
  /** Every picture came out as on another machine: a second run has to agree with the first. */
  secondRunNeeded: boolean;
}

/**
 * Why two pictures that should be the same are not, or nothing. A picture
 * of another size says so; otherwise the pixels are counted.
 */
function difference(name: string, one: Picture, two: Picture, how: string): string | undefined {
  const differing = differingPixels(one, two);
  if (differing === 0) return undefined;
  const verdict = sameWork(one, two);
  if (!verdict.same && verdict.reason === 'another size') {
    return `${name}: another size, ${verdict.measured} instead of ${verdict.allowed}`;
  }
  return `${name}: ${differing} pixels differ ${how}`;
}

/**
 * Judges one run of the proof against the committed pictures. The second run
 * is passed when one was needed.
 */
export function judgeRun(
  committed: Map<string, Picture>,
  run: Map<string, Picture>,
  second?: Map<string, Picture>,
): Judgement {
  const failures: string[] = [];
  for (const name of committed.keys()) {
    if (!run.has(name)) failures.push(`${name} was not written`);
  }
  for (const name of run.keys()) {
    if (!committed.has(name)) failures.push(`${name} is not a picture of the tree`);
  }

  const differing: string[] = [];
  let reproduced = 0;
  for (const [name, picture] of committed) {
    const shot = run.get(name);
    if (!shot) continue;
    if (differingPixels(picture, shot) === 0) reproduced++;
    else differing.push(name);
  }

  if (differing.length === 0 || reproduced > 0) {
    for (const name of differing) {
      const failure = difference(name, committed.get(name)!, run.get(name)!, 'from the committed picture');
      if (failure) failures.push(failure);
    }
    return { failures, secondRunNeeded: false };
  }

  if (!second) return { failures, secondRunNeeded: failures.length === 0 };

  for (const name of second.keys()) {
    if (!run.has(name)) failures.push(`${name} was not written in the first run`);
  }
  for (const name of differing) {
    const picture = committed.get(name)!;
    const shot = run.get(name)!;
    const repeated = second.get(name);
    if (!repeated) {
      failures.push(`${name} was not written in the second run`);
    } else {
      const failure = difference(name, shot, repeated, 'from the first run');
      if (failure) failures.push(failure);
    }
    const verdict = sameWork(picture, shot);
    if (!verdict.same) failures.push(`${name}: ${explain(verdict)}`);
  }
  return { failures, secondRunNeeded: false };
}
