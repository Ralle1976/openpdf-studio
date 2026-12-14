// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReducer } from 'react';

import type { PDFDocument } from '@cantoo/pdf-lib';

import { PdfError } from '../../src/pdf/document';
import { initialState, reducer } from '../../src/state/reducer';
import type { Action, SessionState } from '../../src/state/types';
import { Workbench } from '../../src/ui/Workbench';
import { makeDocState } from '../state/fixture';

/**
 * The session and the reading of the test.
 *
 * jsdom reads no PDF. The reader is replaced by one that refuses a file by
 * its name until a password opens it. What the workbench does is read from
 * the actions it dispatches — and the dispatch walks the real reducer, so a
 * question a sealed file asked really stands on the screen.
 */
const realDispatch = { current: (_action: Action): void => undefined };
const dispatch = vi.fn();
const openDocument = vi.fn();
const pages = { getPages: () => [] } as unknown as PDFDocument;
let session: SessionState = initialState;

vi.mock('../../src/state/context', () => ({
  useSession: () => ({ state: session, dispatch }),
}));

vi.mock('../../src/state/opening', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/opening')>()),
  openDocument: (id: string, file: File, password?: string) => openDocument(id, file, password),
}));

/** The workbench on the real reducer: what is dispatched reaches the screen. */
function Harness() {
  const [state, forward] = useReducer(reducer, initialState);
  realDispatch.current = forward;
  session = state;
  return <Workbench />;
}

beforeAll(() => {
  // jsdom has no canvas; the workbench must survive a missing 2d context.
  HTMLCanvasElement.prototype.getContext = () => null;
});

beforeEach(() => {
  dispatch.mockReset();
  dispatch.mockImplementation((action: Action) => realDispatch.current(action));
  openDocument.mockReset();
  // A file named sealed.pdf stays closed until 'open-sesame' opens it; the
  // files around it open as they are.
  openDocument.mockImplementation((id: string, file: File, password?: string) => {
    if (file.name !== 'sealed.pdf') {
      return Promise.resolve({ doc: { ...makeDocState({ pdf: pages }), id, name: file.name }, outline: [] });
    }
    if (password === 'open-sesame') {
      return Promise.resolve({ doc: { ...makeDocState({ pdf: pages }), id, name: file.name }, outline: [] });
    }
    const code = password === undefined ? 'password-required' : 'password-wrong';
    return Promise.reject(new PdfError(code, 'This PDF is sealed.'));
  });
  realDispatch.current = () => undefined;
  session = initialState;
});

afterEach(cleanup);

const dispatched = () => dispatch.mock.calls.map(([action]) => action.type);
const lastAction = () => dispatch.mock.calls.at(-1)?.[0] as { type: string; request?: unknown };

const sealed = () => new File(['%PDF-1.7'], 'sealed.pdf', { type: 'application/pdf' });
const report = () => new File(['%PDF-1.2'], 'report.pdf', { type: 'application/pdf' });

function drop(target: Element, files: File[]) {
  return fireEvent.drop(target, { dataTransfer: { types: ['Files'], files }, cancelable: true });
}

describe('a file that asks for its password', () => {
  it('AT-E11 asks on the screen instead of refusing the file', async () => {
    const { container } = render(<Harness />);
    const root = container.querySelector('.workbench') as HTMLElement;

    drop(root, [sealed()]);
    await waitFor(() => expect(dispatched()).toEqual(['password/ask']));
    expect(lastAction().request).toMatchObject({ wrong: false });
    expect(screen.getByRole('dialog', { name: 'The password of a file' })).toBeTruthy();
  });

  it('AT-E12 retries with the password given, and says so when it does not open the file', async () => {
    const { container } = render(<Harness />);
    const root = container.querySelector('.workbench') as HTMLElement;

    drop(root, [sealed()]);
    await waitFor(() => expect(dispatched()).toEqual(['password/ask']));

    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'WRONG' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open the file' }));
    await waitFor(() => expect(openDocument.mock.calls[1]?.[2]).toBe('WRONG'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('This password does not open the file.'),
    );
    expect(lastAction()).toMatchObject({ type: 'password/ask', request: { wrong: true } });
  });

  it('AT-E13 the right password opens the file, and the files behind it follow', async () => {
    const { container } = render(<Harness />);
    const root = container.querySelector('.workbench') as HTMLElement;

    drop(root, [sealed(), report()]);
    await waitFor(() => expect(dispatched()).toEqual(['password/ask']));

    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'open-sesame' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open the file' }));
    await waitFor(() =>
      expect(dispatched()).toEqual([
        'password/ask',
        'doc/open', 'doc/outline/set', 'password/ask', // the sealed file, opened
        'doc/open', 'doc/outline/set', // report.pdf follows
      ]),
    );
  });

  it('AT-E14 a turned-down question closes the file and opens the files behind it', async () => {
    const { container } = render(<Harness />);
    const root = container.querySelector('.workbench') as HTMLElement;

    drop(root, [sealed(), report()]);
    await waitFor(() => expect(dispatched()).toEqual(['password/ask']));

    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    await waitFor(() =>
      expect(dispatched()).toEqual(['password/ask', 'password/ask', 'doc/open', 'doc/outline/set']),
    );
    expect((dispatch.mock.calls[1]?.[0] as { request: unknown }).request).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('AT-U161 submits the password when Enter is pressed inside the password field', async () => {
    const { container } = render(<Harness />);
    const root = container.querySelector('.workbench') as HTMLElement;

    drop(root, [sealed()]);
    await waitFor(() => expect(dispatched()).toEqual(['password/ask']));

    const input = screen.getByLabelText('Password');
    fireEvent.change(input, { target: { value: 'open-sesame' } });
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(dispatched()).toContain('doc/open'));
  });
});
