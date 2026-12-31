/**
 * `AT-H22`: the live smoke asks for every video of the academy and fails on one
 * that is not served as a video.
 *
 * The six videos of the academy were missing from the live target, and every
 * run of the smoke was green: it asked for the page, the two workers and the
 * files for the crawlers, and never for a video. A server that falls back to
 * the page for every path answers the page for a missing video, and the
 * academy then shows the workbench where a walkthrough should be.
 */
import { describe, expect, it } from 'vitest';

import { assertVideoServed, videosOf } from '../../scripts/live-smoke.mjs';

describe('the videos of the academy on the live target', () => {
  it('AT-H22 names every video of the manifest in both of its containers, and no path the manifest does not name', () => {
    const manifest = {
      videos: [
        { id: '01', slug: 'open-and-organise' },
        { id: '02', slug: 'edit-text' },
      ],
    };
    expect(videosOf(manifest)).toEqual([
      'videos/01-open-and-organise.webm',
      'videos/01-open-and-organise.mp4',
      'videos/02-edit-text.webm',
      'videos/02-edit-text.mp4',
    ]);
    expect(videosOf({ videos: [{ id: '../../etc', slug: 'passwd' }, { slug: 'no-id' }, null] })).toEqual([]);
    expect(videosOf({})).toEqual([]);
  });

  it('AT-H22 passes a video that is served with its type and its length, and fails on the page, a missing one or an empty one', () => {
    const name = 'videos/01-open-and-organise.webm';
    expect(() => assertVideoServed(name, 200, 'video/webm', '1048576')).not.toThrow();
    expect(() => assertVideoServed('videos/01-open-and-organise.mp4', 200, 'video/mp4', '2048')).not.toThrow();

    expect(() => assertVideoServed(name, 200, 'text/html; charset=utf-8', '3120')).toThrow(
      `${name} is served as text/html; charset=utf-8, not as a video.`,
    );
    expect(() => assertVideoServed(name, 404, 'text/html', '153')).toThrow(`${name} answered 404.`);
    expect(() => assertVideoServed(name, 302, 'video/webm', '1048576')).toThrow(`${name} answered 302.`);
    expect(() => assertVideoServed(name, 200, 'video/webm', '0')).toThrow(`${name} is answered with Content-Length 0.`);
    expect(() => assertVideoServed(name, 200, 'video/webm', null)).toThrow(
      `${name} is answered with Content-Length none.`,
    );
  });
});
