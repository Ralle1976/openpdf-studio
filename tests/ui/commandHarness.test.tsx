// @vitest-environment jsdom
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { mountWorkbench, stubBrowser } from './commandHarness';
import { pointerDown, pointerMove, pointerUp } from './sheetFixture';

// The provider of the session is wired to the harness, as in every proof of
// the workbench.
vi.mock('../../src/state/context', async () => {
  const { useCommandSession } = await import('./commandHarness');
  return { useSession: useCommandSession };
});

afterEach(() => {
  cleanup();
});

describe('the harness of the workbench', () => {
  it('tells the session no later than the page', async () => {
    // A drawn markup joins the page after an await, outside the act of its
    // event, and the note opens its editor in the same commit. Read in the
    // first moment the editor stands in the page, the session has to hold the
    // note already: told after the commit, it was the one before.
    stubBrowser();
    Element.prototype.setPointerCapture = () => undefined;
    const view = mountWorkbench({ tool: 'note' });
    await waitFor(() => {
      const overlay = view.container.querySelector('.sheet__overlay:not(.sheet__overlay--pending)');
      expect(overlay?.getAttribute('width')).toBe('595');
    });

    const firstSight = new Promise<unknown>((resolve) => {
      const observer = new MutationObserver(() => {
        if (!view.container.querySelector('textarea[aria-label="Note body"]')) return;
        observer.disconnect();
        resolve(view.doc().order[0]?.markups[0]?.text);
      });
      observer.observe(view.container, { childList: true, subtree: true });
    });

    const canvas = view.container.querySelector('.sheet__canvas') as HTMLCanvasElement;
    pointerDown(canvas, { x: 100, y: 200 });
    pointerMove(canvas, { x: 200, y: 260 });
    pointerUp(canvas, { x: 200, y: 260 });

    expect(await firstSight).toBe('');
  });
});
