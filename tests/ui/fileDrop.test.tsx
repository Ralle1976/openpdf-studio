// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PDFDocument } from '@cantoo/pdf-lib';

import { PdfError } from '../../src/pdf/document';
import { initialState } from '../../src/state/reducer';
import type { DocumentState, SessionState } from '../../src/state/types';
import { Workbench } from '../../src/ui/Workbench';
import { makeDocState } from '../state/fixture';

/**
 * The session and the reading of the test.
 *
 * jsdom reads no PDF. The reader is replaced by one that knows a file by its
 * name, and what the workbench does with a dropped file is read from the
 * actions it dispatches.
 */
let session: SessionState;
const dispatch = vi.fn();
const openDocument = vi.fn();

vi.mock('../../src/state/context', () => ({
  useSession: () => ({ state: session, dispatch }),
}));

vi.mock('../../src/state/opening', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/opening')>()),
  openDocument: (id: string, file: File) => openDocument(id, file),
}));

beforeAll(() => {
  // jsdom has no canvas; the workbench must survive a missing 2d context.
  HTMLCanvasElement.prototype.getContext = () => null;
});

beforeEach(() => {
  dispatch.mockReset();
  openDocument.mockReset();
  openDocument.mockImplementation((id: string, file: File) =>
    file.name.toLowerCase().endsWith('.pdf')
      ? Promise.resolve({ doc: { ...makeDocState(), id, name: file.name }, outline: [] })
      : Promise.reject(new PdfError('not-a-pdf', 'The file does not contain a PDF header.')),
  );
  session = { ...initialState };
});

afterEach(cleanup);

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

const pdf = () => new File(['%PDF-1.7'], 'report.pdf', { type: 'application/pdf' });
const notes = () => new File(['notes'], 'notes.txt', { type: 'text/plain' });

const dispatched = () => dispatch.mock.calls.map(([action]) => action.type);

/**
 * A drag event fired on an element. The return is false when the page took
 * the event — which is what keeps the browser from showing the file in the tab.
 */
function drag(type: 'dragOver' | 'drop', target: Element, files: File[], carried = 'Files') {
  return fireEvent[type](target, {
    dataTransfer: { types: [carried], files },
    cancelable: true,
  });
}

describe('a file dropped on the workbench', () => {
  it('AT-U129 opens a PDF the way Open document opens it, and keeps the page', async () => {
    session = sessionWith(makeDocState());
    const { container } = render(<Workbench />);
    const root = container.querySelector('.workbench') as HTMLElement;

    expect(drag('dragOver', root, [pdf()])).toBe(false);
    expect(drag('drop', root, [pdf()])).toBe(false);

    await waitFor(() => expect(dispatched()).toEqual(['doc/open', 'doc/outline/set']));
    expect(openDocument.mock.calls[0]?.[1].name).toBe('report.pdf');
  });

  it('leaves a drag that carries no file to the browser', () => {
    session = sessionWith(makeDocState());
    const { container } = render(<Workbench />);
    const root = container.querySelector('.workbench') as HTMLElement;

    expect(drag('dragOver', root, [], 'text/plain')).toBe(true);
    expect(drag('drop', root, [], 'text/plain')).toBe(true);
    expect(openDocument).not.toHaveBeenCalled();
  });

  it('AT-U132 opens nothing while a dialog stands open, and keeps the page', async () => {
    session = sessionWith(makeDocState());
    const { container } = render(<Workbench />);
    const root = container.querySelector('.workbench') as HTMLElement;

    fireEvent.keyDown(window, { key: 'E', ctrlKey: true, shiftKey: true });
    expect(screen.getByRole('dialog', { name: 'Extract pages' })).toBeTruthy();

    expect(drag('dragOver', root, [pdf()])).toBe(false);
    expect(drag('drop', root, [pdf()])).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(openDocument).not.toHaveBeenCalled();
    expect(dispatched()).toEqual([]);

    // The dialog gone, the same drop opens the file.
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(drag('drop', root, [pdf()])).toBe(false);
    await waitFor(() => expect(dispatched()).toEqual(['doc/open', 'doc/outline/set']));
  });
});

describe('a file that is not a PDF on the first screen', () => {
  it('AT-U130 is reported when it is dropped, and no document is opened for it', async () => {
    const { getByTestId } = render(<Workbench />);

    expect(drag('drop', getByTestId('empty-state'), [notes()])).toBe(false);

    await waitFor(() => expect(dispatched()).toEqual(['error/set']));
    expect(dispatch.mock.calls[0]?.[0].message).toBe('That file is not a PDF.');
  });

  it('AT-U130 is reported when it is chosen through the button, and no document is opened for it', async () => {
    const { getByTestId } = render(<Workbench />);
    const picker = within(getByTestId('empty-state')).getByLabelText('Choose a file');
    // The picker asks for .pdf, but the chooser of a desktop offers every file.
    fireEvent.change(picker, { target: { files: [notes()] } });

    await waitFor(() => expect(dispatched()).toEqual(['error/set']));
    expect(dispatch.mock.calls[0]?.[0].message).toBe('That file is not a PDF.');
  });
});
