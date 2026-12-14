// @vitest-environment jsdom
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NOTE_INK } from '../../src/core/palette';
import { mountWorkbench, stubBrowser } from './commandHarness';
import { pointerDown, pointerMove, pointerUp } from './sheetFixture';

// The provider of the session is wired to the harness: the workbench runs on
// the reducer of the application, and only the keeper is left out.
vi.mock('../../src/state/context', async () => {
  const { useCommandSession } = await import('./commandHarness');
  return { useSession: useCommandSession };
});

afterEach(() => {
  cleanup();
});

/**
 * A note is drawn on the sheet of the workbench over the real reducer, so the
 * colour of the note and the hold of the inspector are the ones the user sees.
 * The drag waits for the viewport of the sheet, because a pointer needs it to
 * tell pixels from points.
 */
async function drawNote() {
  stubBrowser();
  Element.prototype.setPointerCapture = () => undefined;
  const view = mountWorkbench({ tool: 'note' });
  await waitFor(() => {
    const overlay = view.container.querySelector('.sheet__overlay:not(.sheet__overlay--pending)');
    expect(overlay?.getAttribute('width')).toBe('595');
  });
  const canvas = view.container.querySelector('.sheet__canvas') as HTMLCanvasElement;
  pointerDown(canvas, { x: 100, y: 200 });
  pointerMove(canvas, { x: 200, y: 260 });
  pointerUp(canvas, { x: 200, y: 260 });
  return view;
}

describe('the notes of the workbench', () => {
  it('AT-M10 puts a note down in the accent teal, not in the ink of the swatch', async () => {
    const view = await drawNote();

    await waitFor(() => {
      const markup = view.doc().order[0]?.markups[0];
      expect(markup?.kind).toBe('note');
      expect(markup?.color).toBe(NOTE_INK.color);
    });
  });

  it('AT-M11 opens the editor of the note it just drew', async () => {
    const view = await drawNote();

    await waitFor(() => {
      expect(view.container.querySelector('textarea[aria-label="Note body"]')).toBeTruthy();
    });
    // The hold of the inspector is on the note that was just drawn.
    expect(view.doc().order[0]?.markups[0]?.text).toBe('');
  });
});
