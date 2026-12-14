// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import type { PDFDocument } from '@cantoo/pdf-lib';

import { initialState } from '../../src/state/reducer';
import type { DocumentState, SessionState } from '../../src/state/types';
import { Workbench } from '../../src/ui/Workbench';
import { useUnsavedWarning } from '../../src/ui/useUnsavedWarning';
import { makeDocState, makeOrder } from '../state/fixture';

/**
 * The session of the test.
 *
 * The workbench asks the tab of the browser, so the test stands in for the
 * session rather than opening a document: jsdom cannot read a PDF with the
 * engine of the browser.
 */
let session: SessionState;

vi.mock('../../src/state/context', () => ({
  useSession: () => ({ state: session, dispatch: () => undefined }),
}));

beforeAll(() => {
  // jsdom has no canvas; the workbench must survive a missing 2d context.
  HTMLCanvasElement.prototype.getContext = () => null;
});

afterEach(() => {
  cleanup();
});

/** A tab that is asked before it closes. */
function closingTab(): Event {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

function Guard({ dirty }: { dirty: boolean }) {
  useUnsavedWarning(dirty);
  return null;
}

/** A document in a session, with the pages it carries. */
function sessionWith(doc: DocumentState): SessionState {
  const pages = { getPages: () => [] } as unknown as PDFDocument;
  return {
    ...initialState,
    docs: { 'doc-1': { ...doc, pdf: pages } },
    order: ['doc-1'],
    activeDocId: 'doc-1',
  };
}

describe('the workbench and the tab that carries it', () => {
  it('AT-U125 asks before a tab with unsaved work is closed', () => {
    render(<Guard dirty />);
    expect(closingTab().defaultPrevented).toBe(true);
  });

  it('AT-U125 says nothing when there is no unsaved work', () => {
    render(<Guard dirty={false} />);
    expect(closingTab().defaultPrevented).toBe(false);
  });

  it('AT-U125 takes the guard away again when the work is written', () => {
    const { rerender } = render(<Guard dirty />);
    expect(closingTab().defaultPrevented).toBe(true);

    rerender(<Guard dirty={false} />);
    expect(closingTab().defaultPrevented).toBe(false);
  });

  it('AT-U125 asks the tab of the workbench when the document was changed', () => {
    // A document that was just opened carries no unsaved work.
    session = sessionWith(makeDocState());
    render(<Workbench />);
    expect(closingTab().defaultPrevented).toBe(false);
    cleanup();

    // A turned page is a change of the document that was not written. A picked
    // page is not: a selection is not a change of the document.
    const turned = makeOrder(3);
    turned[0] = { ...turned[0]!, rotation: 90 };
    session = sessionWith(makeDocState({ order: turned }));
    render(<Workbench />);
    expect(closingTab().defaultPrevented).toBe(true);
  });

  it('AT-U125 says nothing when the browser keeps the work', () => {
    // The keeping stands: the work comes back after a reload, so the tab takes
    // nothing away that cannot be had again.
    const turned = makeOrder(3);
    turned[0] = { ...turned[0]!, rotation: 90 };
    session = { ...sessionWith(makeDocState({ order: turned })), keep: { status: 'on', unkept: [] } };
    render(<Workbench />);
    expect(closingTab().defaultPrevented).toBe(false);
  });

  it('AT-U125 asks when the browser cannot keep the work', () => {
    const turned = makeOrder(3);
    turned[0] = { ...turned[0]!, rotation: 90 };
    session = {
      ...sessionWith(makeDocState({ order: turned })),
      keep: { status: 'unavailable', unkept: [] },
    };
    render(<Workbench />);
    expect(closingTab().defaultPrevented).toBe(true);
  });
});
