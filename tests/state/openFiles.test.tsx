// @vitest-environment jsdom
/**
 * Opening files through the action of the session.
 *
 * jsdom reads no PDF. The reader is replaced by one that knows a file by its
 * name, and the opening is read from the actions the session is given.
 */
import { createElement } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useActions } from '../../src/state/actions';
import { SESSION_MAGIC } from '../../src/core/sessionFile';
import { MAX_FILE_BYTES, PdfError } from '../../src/pdf/document';
import { initialState } from '../../src/state/reducer';
import { makeDocState } from './fixture';

const dispatch = vi.fn();

vi.mock('../../src/state/context', () => ({
  useSession: () => ({ state: initialState, dispatch, keeper: {} }),
}));

vi.mock('../../src/state/opening', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/opening')>()),
  openDocument: (id: string, file: File) =>
    file.name.toLowerCase().endsWith('.pdf')
      ? Promise.resolve({ doc: { ...makeDocState(), id, name: file.name }, outline: [] })
      : Promise.reject(new PdfError('not-a-pdf', 'The file does not contain a PDF header.')),
}));

let actions: ReturnType<typeof useActions>;

function Host() {
  actions = useActions();
  return null;
}

beforeEach(() => {
  dispatch.mockReset();
  render(createElement(Host));
});

afterEach(cleanup);

const pdf = () => new File(['%PDF-1.7'], 'report.pdf', { type: 'application/pdf' });
const notes = () => new File(['notes'], 'notes.txt', { type: 'text/plain' });
const dispatched = () => dispatch.mock.calls.map(([action]) => action.type);

describe('opening files together', () => {
  it.each([
    ['the PDF first', () => [pdf(), notes()]],
    ['the other file first', () => [notes(), pdf()]],
  ])('AT-U133 opens the PDF and reports the other file, %s', async (_order, files) => {
    await actions.openFiles(files());

    // The opening of the PDF clears the message; the report has to come after it.
    expect(dispatched()).toEqual(['doc/open', 'doc/outline/set', 'error/set']);
    expect(dispatch.mock.calls[2]?.[0].message).toBe('That file is not a PDF.');
  });

  it('AT-U133 reports the first of several files that are not PDFs', async () => {
    await actions.openFiles([notes(), new File(['more'], 'more.txt', { type: 'text/plain' })]);

    expect(dispatched()).toEqual(['error/set']);
  });

  it('Issue #55: refuses an oversized .opsession file before reading its full arrayBuffer', async () => {
    const header = new TextEncoder().encode(SESSION_MAGIC);
    const fullRead = vi.fn(() => Promise.resolve(new ArrayBuffer(0)));
    const hugeSession = {
      name: 'huge.opsession',
      size: MAX_FILE_BYTES + 1,
      slice: () => new Blob([header]),
      arrayBuffer: fullRead,
    } as unknown as File;

    await actions.openFiles([hugeSession]);

    expect(fullRead).not.toHaveBeenCalled();
    expect(dispatched()).toEqual(['error/set']);
    expect(dispatch.mock.calls[0]?.[0].message).toContain('200 MB');
  });
});
