import { describe, expect, it } from 'vitest';

import type { Picture } from './picture';
import { judgeRun } from './run';
import { BACKGROUND, PANEL, TEXT, patch, sheet } from './synthetic';

/**
 * The same picture, as another object: a run writes its own bytes.
 */
function afresh(picture: Picture): Picture {
  return { ...picture, pixels: Buffer.from(picture.pixels) };
}

/**
 * A picture as the machine whose pictures are committed draws it: a row of
 * strokes, and below them a panel when asked for.
 */
function drawnHere(panel: boolean): Picture {
  const picture = sheet(64, 64);
  for (let x = 8; x < 56; x += 6) patch(picture, x, 4, 1, 24, TEXT);
  if (panel) patch(picture, 10, 36, 20, 20, PANEL);
  return picture;
}

/**
 * The same picture as another machine draws it: every stroke a pixel wider.
 * What that adds lies next to a stroke, so no even surface changes.
 */
function drawnElsewhere(panel: boolean): Picture {
  const picture = sheet(64, 64);
  for (let x = 8; x < 56; x += 6) patch(picture, x, 4, 2, 24, TEXT);
  if (panel) patch(picture, 10, 36, 20, 20, PANEL);
  return picture;
}

describe('a run of the proof, judged', () => {
  const committed = new Map([
    ['as-opened', drawnHere(false)],
    ['kept-work', drawnHere(true)],
  ]);

  it('AT-H08 accepts a run that comes out as the committed pictures', () => {
    const run = new Map([
      ['as-opened', afresh(drawnHere(false))],
      ['kept-work', afresh(drawnHere(true))],
    ]);
    expect(judgeRun(committed, run)).toEqual({ failures: [], secondRunNeeded: false });
  });

  it('AT-H08 asks for a second run when every picture comes out as on another machine', () => {
    const run = new Map([
      ['as-opened', drawnElsewhere(false)],
      ['kept-work', drawnElsewhere(true)],
    ]);
    expect(judgeRun(committed, run)).toEqual({ failures: [], secondRunNeeded: true });
  });

  it('AT-H08 accepts another machine whose second run agrees with the first', () => {
    const run = new Map([
      ['as-opened', drawnElsewhere(false)],
      ['kept-work', drawnElsewhere(true)],
    ]);
    const second = new Map([
      ['as-opened', afresh(drawnElsewhere(false))],
      ['kept-work', afresh(drawnElsewhere(true))],
    ]);
    expect(judgeRun(committed, run, second)).toEqual({ failures: [], secondRunNeeded: false });
  });

  it('AT-H08 calls two runs that disagree a failure, and names the picture', () => {
    const run = new Map([
      ['as-opened', drawnElsewhere(false)],
      ['kept-work', drawnElsewhere(true)],
    ]);
    const second = new Map([
      ['as-opened', afresh(drawnElsewhere(false))],
      ['kept-work', drawnElsewhere(true)],
    ]);
    patch(second.get('kept-work')!, 30, 30, 8, 8, PANEL);
    expect(judgeRun(committed, run, second)).toEqual({
      failures: ['kept-work: 64 pixels differ from the first run'],
      secondRunNeeded: false,
    });
  });

  it('AT-H08 judges a change strictly next to a picture that came out as committed', () => {
    // A rasteriser draws every picture; a change stays where it was made. The
    // stroke that moved moves no even surface, so only the strict rule sees it.
    const run = new Map([
      ['as-opened', afresh(drawnHere(false))],
      ['kept-work', drawnHere(true)],
    ]);
    patch(run.get('kept-work')!, 8, 4, 1, 24, BACKGROUND);
    patch(run.get('kept-work')!, 9, 4, 1, 24, TEXT);
    expect(judgeRun(committed, run)).toEqual({
      failures: ['kept-work: 48 pixels differ from the committed picture'],
      secondRunNeeded: false,
    });
  });

  it('AT-H08 calls a surface that changed on another machine a failure', () => {
    const run = new Map([
      ['as-opened', drawnElsewhere(false)],
      ['kept-work', drawnElsewhere(true)],
    ]);
    const picture = run.get('kept-work')!;
    patch(picture, 10, 36, 20, 20, BACKGROUND);
    patch(picture, 18, 36, 20, 20, PANEL);
    const second = new Map([
      ['as-opened', afresh(drawnElsewhere(false))],
      ['kept-work', afresh(picture)],
    ]);
    expect(judgeRun(committed, run, second)).toEqual({
      failures: ['kept-work: a surface shows another colour: 216 pixels, allowed are 64 pixels, from (11, 37)'],
      secondRunNeeded: false,
    });
  });

  it('AT-H08 calls a picture of another size a failure where the pictures are committed', () => {
    const run = new Map([
      ['as-opened', afresh(drawnHere(false))],
      ['kept-work', sheet(63, 64)],
    ]);
    expect(judgeRun(committed, run)).toEqual({
      failures: ['kept-work: another size, 63 × 64 instead of 64 × 64'],
      secondRunNeeded: false,
    });
  });

  it('AT-H08 calls a picture that was not written, and one that is not of the tree, failures', () => {
    const run = new Map([
      ['as-opened', afresh(drawnHere(false))],
      ['kept-work-by-now', drawnHere(true)],
    ]);
    expect(judgeRun(committed, run)).toEqual({
      failures: ['kept-work was not written', 'kept-work-by-now is not a picture of the tree'],
      secondRunNeeded: false,
    });
  });
});
