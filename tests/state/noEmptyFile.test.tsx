// @vitest-environment jsdom
/**
 * The word the workbench says when it writes nothing.
 *
 * A file that would hold no page is not written, and the workbench says which
 * pages are gone instead of leaving the user with an empty file on the disk.
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { EMPTY_METADATA } from '../../src/core/metadata';
import type { PageEntry } from '../../src/core/types';
import { loadPdf } from '../../src/pdf/document';
import type { Action, DocumentState, SessionState } from '../../src/state/types';
import { threePages } from '../fixtures';
import { makeDocState } from './fixture';

const harness = vi.hoisted(() => ({
  downloads: [] as string[],
  dispatched: [] as Action[],
  session: null as unknown as SessionState,
}));

vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  downloadPdf: (_bytes: Uint8Array, name: string) => {
    harness.downloads.push(name);
  },
  downloadJson: (_payload: unknown, name: string) => {
    harness.downloads.push(name);
  },
}));

vi.mock('../../src/state/context', () => ({
  useSession: () => ({
    state: harness.session,
    dispatch: (action: Action) => {
      harness.dispatched.push(action);
    },
    exportRun: { current: null },
  }),
}));

const { useExportActions } = await import('../../src/state/exportActions');
const { initialState } = await import('../../src/state/reducer');

function slot(sourceIndex: number, overrides: Partial<PageEntry> = {}): PageEntry {
  return {
    id: `slot-${sourceIndex}-${Math.random().toString(36).slice(2, 8)}`,
    sourceIndex,
    rotation: 0,
    deleted: false,
    markups: [],
    burns: [],
    ...overrides,
  };
}

/** A session with one document over the three page fixture. */
async function sessionWith(order: PageEntry[], selection: number[] = []): Promise<void> {
  const pdf = await loadPdf(await threePages());
  const doc: DocumentState = makeDocState({
    pdf,
    pageCount: pdf.getPageCount(),
    pageSizes: pdf.getPages().map((page) => page.getSize()),
    order,
    selection,
    initial: {
      order: order.map((entry) => ({ ...entry })),
      selection: [],
      formValues: {},
      metadata: { ...EMPTY_METADATA },
      stripMetadata: false,
    },
  });
  harness.session = {
    ...initialState,
    docs: { [doc.id]: doc },
    order: [doc.id],
    activeDocId: doc.id,
  };
}

/** The message the workbench put up, if any. */
const said = (): string | undefined =>
  harness.dispatched.find((action) => action.type === 'error/set')?.message as string | undefined;

beforeEach(() => {
  harness.downloads = [];
  harness.dispatched = [];
});

describe('a file that would hold no page', () => {
  it('AT-X23 is not written by the field of the inspector, and the workbench says so', async () => {
    await sessionWith([slot(0), slot(1, { deleted: true }), slot(2)]);
    const { result } = renderHook(() => useExportActions());

    await act(async () => {
      await result.current.exportRange('2');
    });

    expect(harness.downloads).toEqual([]);
    expect(said()).toBe('Every page of the list has been deleted.');
  });

  it('AT-X23 is not written for a selection whose pages are all deleted', async () => {
    await sessionWith([slot(0), slot(1, { deleted: true }), slot(2)], [1]);
    const { result } = renderHook(() => useExportActions());

    await act(async () => {
      await result.current.exportSelection();
    });

    expect(harness.downloads).toEqual([]);
    expect(said()).toBe('Every selected page has been deleted.');
  });

  it('AT-X23 is not written by a split whose parts are all empty', async () => {
    await sessionWith([slot(0, { deleted: true }), slot(1, { deleted: true })]);
    const { result } = renderHook(() => useExportActions());

    await act(async () => {
      await result.current.splitDocument('1,2');
    });

    expect(harness.downloads).toEqual([]);
    expect(said()).toBe('Every page of the list has been deleted.');
  });

  it('AT-X23 is not written by a merge whose pages are all deleted', async () => {
    await sessionWith([slot(0, { deleted: true }), slot(1, { deleted: true })]);
    const { result } = renderHook(() => useExportActions());

    await act(async () => {
      await result.current.mergeDocuments({ 'doc-1': 'all' });
    });

    expect(harness.downloads).toEqual([]);
    expect(said()).toBe('Every page of the queue has been deleted.');
  });

  it('AT-X23 is not written by a merge whose range cannot be read', async () => {
    await sessionWith([slot(0), slot(1), slot(2)]);
    const { result } = renderHook(() => useExportActions());

    await act(async () => {
      await result.current.mergeDocuments({ 'doc-1': '3-1' });
    });

    expect(harness.downloads).toEqual([]);
    expect(said()).toBe('The page list is not a valid range.');
  });

  it('AT-X23 is still written for the parts of a split that hold a page', async () => {
    await sessionWith([slot(0), slot(1, { deleted: true }), slot(2)]);
    const { result } = renderHook(() => useExportActions());

    await act(async () => {
      await result.current.splitDocument('1,2,3');
    });

    expect(harness.downloads).toEqual(['sample-part-1.pdf', 'sample-part-3.pdf']);
    expect(said()).toBeUndefined();
  });
});
