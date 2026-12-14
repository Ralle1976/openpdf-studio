// @vitest-environment jsdom
import { useRef } from 'react';

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MergeDialog } from '../../src/ui/MergeDialog';
import { useDialogFocus } from '../../src/ui/useDialogFocus';

afterEach(cleanup);

/** A dialog whose stops are whatever its children are, with a button behind it. */
function Dialog({ children }: { children?: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(panel);
  return (
    <>
      <button type="button">Behind the dialog</button>
      <div role="dialog" aria-modal="true">
        <div ref={panel}>{children}</div>
      </div>
    </>
  );
}

/** Whether the dialog let the browser handle the Tab key. */
const tab = (shiftKey = false): boolean => fireEvent.keyDown(window, { key: 'Tab', shiftKey });

describe('the focus of a dialog', () => {
  it('AT-U135 takes the focus of the merge dialog on the first control a person can reach', () => {
    // The chooser of the merge dialog is out of sight and is reached by its
    // button. It stood first in the tree, so it took the focus: the dialog
    // opened with the focus on nothing a person can see, and Enter opened the
    // chooser of the system.
    render(
      <MergeDialog
        docs={[{ id: 'a', name: 'a.pdf', pageCount: 3 }]}
        onClose={vi.fn()}
        onMerge={vi.fn()}
        onAddFiles={vi.fn()}
      />,
    );

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a document to the merge' }));
  });

  it('AT-U53 wraps the merge dialog from its last control to its first, and back', () => {
    render(
      <MergeDialog
        docs={[{ id: 'a', name: 'a.pdf', pageCount: 3 }]}
        onClose={vi.fn()}
        onMerge={vi.fn()}
        onAddFiles={vi.fn()}
      />,
    );
    const first = screen.getByRole('button', { name: 'Add a document to the merge' });
    const last = screen.getByRole('button', { name: 'Merge and export' });

    last.focus();
    expect(tab()).toBe(false);
    expect(document.activeElement).toBe(first);

    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(last);
  });

  it('AT-U135 takes the focus past a stop that is hidden, however it is hidden', () => {
    // The Tab key walked on from a hidden first stop in the tree, and it walked
    // back out of the dialog.
    render(
      <Dialog>
        <input type="hidden" name="carry" />
        <div hidden>
          <button type="button">In a hidden box</button>
        </div>
        <button type="button">Reachable</button>
        <button type="button" tabIndex={-1}>
          By script only
        </button>
      </Dialog>,
    );
    const reachable = screen.getByRole('button', { name: 'Reachable' });

    expect(document.activeElement).toBe(reachable);
    expect(tab()).toBe(false);
    expect(document.activeElement).toBe(reachable);
    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(reachable);
  });

  it('AT-U53 keeps the key inside when the stops after the last one are hidden', () => {
    // A stop at the end that the browser skips made the dialog believe the
    // focus was not on its last control: the key was let through, and it left
    // the dialog for the page behind it.
    render(
      <Dialog>
        <button type="button">First</button>
        <button type="button">Last</button>
        <div aria-hidden="true">
          <button type="button">Hidden from readers</button>
        </div>
        <fieldset disabled>
          <button type="button">Off with its group</button>
        </fieldset>
        <span className="visually-hidden">
          <button type="button">Out of sight</button>
        </span>
      </Dialog>,
    );
    const first = screen.getByRole('button', { name: 'First' });
    const last = screen.getByRole('button', { name: 'Last' });

    expect(document.activeElement).toBe(first);
    // Between the ends the browser walks on by itself.
    expect(tab()).toBe(true);

    last.focus();
    expect(tab()).toBe(false);
    expect(document.activeElement).toBe(first);

    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(last);
  });

  it('AT-U135 treats an inert group as no stop at all', () => {
    render(
      <Dialog>
        <div inert>
          <button type="button">In an inert group</button>
        </div>
        <button type="button">Live</button>
      </Dialog>,
    );
    const live = screen.getByRole('button', { name: 'Live' });

    expect(document.activeElement).toBe(live);
    expect(tab(true)).toBe(false);
    expect(document.activeElement).toBe(live);
  });
});
