// @vitest-environment jsdom
/**
 * What the workbench is told about the file it wrote.
 *
 * Every kind of export — the document, a selection, a range, a merge, a split
 * — hands back what it left behind, and every one of them tells the session,
 * so that the message does not depend on the way the file was asked for.
 */
import { cleanup, render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { initialState, reducer } from '../../src/state/reducer';
import { useExportActions } from '../../src/state/exportActions';
import type { DocumentState, SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

/** What one written file measured; a proof page is named by its place in the file. */
interface Measured {
  proofs?: { page: number; scale: number }[];
  hiddenAnnotations?: number;
  translucentInk?: number;
}

/** What the export hands back in this file, and what the session was told. */
const report = vi.hoisted(() => ({
  losses: [] as string[],
  parts: [] as ({ name: string; losses: string[] } & Measured)[],
  extracted: {} as Measured,
  dispatch: vi.fn(),
}));

function sessionWith(doc: DocumentState): SessionState {
  return { ...initialState, docs: { [doc.id]: doc }, order: [doc.id], activeDocId: doc.id };
}

vi.mock('../../src/state/context', () => ({
  useSession: () => ({
    state: sessionWith({ ...makeDocState(), selection: [0] }),
    dispatch: report.dispatch,
    exportRun: { current: null },
  }),
}));

vi.mock('../../src/state/delivery', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/state/delivery')>()),
  // The files are not written here; a few bytes stand in for them.
  exportPages: () => Promise.resolve({ bytes: new Uint8Array([1]), losses: [...report.losses] }),
  mergePages: () => Promise.resolve({ bytes: new Uint8Array([1]), losses: [...report.losses] }),
}));

// The writers that cut a document into several files stand in `state/parts`;
// a double of `delivery` alone would leave the real writers to run here.
/** A file as the writers hand it back: what it measured, each proof under its file name. */
const written = (file: { name: string; losses: string[] } & Measured) => ({
  ...file,
  bytes: new Uint8Array([1]),
  losses: [...file.losses],
  proofs: file.proofs?.map((proof) => ({ ...proof, file: file.name })),
});
vi.mock('../../src/state/parts', () => ({
  extractRange: () =>
    Promise.resolve(written({ name: 'sample-pages.pdf', losses: [...report.losses], ...report.extracted })),
  splitIntoParts: () => Promise.resolve(report.parts.map(written)),
  splitIntoRanges: () => Promise.resolve(report.parts.map(written)),
}));

let files!: ReturnType<typeof useExportActions>;
function Host() {
  files = useExportActions();
  return null;
}

/** What the session was told about its exports, in order. */
const said = () =>
  report.dispatch.mock.calls
    .map(([action]) => action)
    .filter((action) => action.type === 'exportWarning/set');

/** What the session was told its exports measured, in order. */
const measured = () =>
  report.dispatch.mock.calls
    .map(([action]) => action)
    .filter((action) => action.type === 'exportMetrics/set');

beforeEach(() => {
  report.dispatch.mockReset();
  report.losses = ['signatures', 'bookmarks'];
  report.extracted = {};
  report.parts = [{ name: 'sample-part-1.pdf', losses: [...report.losses] }];
  URL.createObjectURL = () => 'blob:local/proof';
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(() => undefined);
  render(createElement(Host));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('what the workbench is told about the file it wrote', () => {
  it('AT-U139 every kind of export says what its file left behind', async () => {
    await files.exportWorking();
    await files.exportSelection();
    await files.exportRange('1');
    await files.extractPages('1');
    await files.splitRanges('1-2');
    await files.splitDocument('1');
    await files.mergeDocuments({});

    const saidOnce = { type: 'exportWarning/set', losses: ['signatures', 'bookmarks'] };
    expect(said()).toEqual(Array.from({ length: 7 }, () => saidOnce));
  });

  it('AT-U139 an export that carried everything takes the message away', async () => {
    await files.exportWorking();
    report.losses = [];
    await files.exportWorking();

    expect(said()).toEqual([
      { type: 'exportWarning/set', losses: ['signatures', 'bookmarks'] },
      { type: 'exportWarning/set', losses: [] },
    ]);
  });

  it('AT-U139 a split says what its parts left behind, each kind once and in the fixed order', async () => {
    report.parts = [
      { name: 'a.pdf', losses: ['tags', 'bookmarks'] },
      { name: 'b.pdf', losses: ['bookmarks', 'signatures'] },
    ];

    await files.splitDocument('1');

    expect(said()).toEqual([{ type: 'exportWarning/set', losses: ['bookmarks', 'tags', 'signatures'] }]);
  });

  it('AT-G01 a split says what its parts measured, counted together and each page under its file', async () => {
    report.parts = [
      { name: 'a.pdf', losses: [], proofs: [{ page: 0, scale: 0.5 }], hiddenAnnotations: 2, translucentInk: 1 },
      { name: 'b.pdf', losses: [], proofs: [{ page: 1, scale: 0.5 }], hiddenAnnotations: 1 },
    ];

    await files.splitDocument('1');
    await files.splitRanges('1,2');

    const saidOnce = {
      type: 'exportMetrics/set',
      metrics: {
        proofs: [
          { page: 0, scale: 0.5, file: 'a.pdf' },
          { page: 1, scale: 0.5, file: 'b.pdf' },
        ],
        hiddenAnnotations: 3,
        translucentInk: 1,
      },
    };
    expect(measured()).toEqual([saidOnce, saidOnce]);
  });

  it('AT-G01 an extract says what its file measured', async () => {
    report.extracted = { proofs: [{ page: 0, scale: 0.5 }], hiddenAnnotations: 2 };

    await files.extractPages('1');

    expect(measured()).toEqual([
      {
        type: 'exportMetrics/set',
        metrics: {
          proofs: [{ page: 0, scale: 0.5, file: 'sample-pages.pdf' }],
          hiddenAnnotations: 2,
          translucentInk: 0,
        },
      },
    ]);
  });

  it('AT-G01 a split that measured nothing says nothing about measurements', async () => {
    await files.splitDocument('1');
    await files.extractPages('1');

    expect(measured()).toEqual([
      { type: 'exportMetrics/set', metrics: null },
      { type: 'exportMetrics/set', metrics: null },
    ]);
  });

  it('AT-U139 keeps what the last export left behind until it is dismissed or replaced', () => {
    const warned = reducer(initialState, { type: 'exportWarning/set', losses: ['tags'] });
    expect(warned.exportWarning).toEqual(['tags']);

    expect(reducer(warned, { type: 'exportWarning/set', losses: [] }).exportWarning).toBeNull();
    expect(reducer(warned, { type: 'exportWarning/set', losses: null }).exportWarning).toBeNull();
  });

  it('keeps the message while another document is opened', () => {
    const warned = reducer(initialState, { type: 'exportWarning/set', losses: ['tags'] });
    const { initial: _initial, ...opened } = makeDocState({ id: 'doc-2' });

    expect(reducer(warned, { type: 'doc/open', doc: opened }).exportWarning).toEqual(['tags']);
  });
});
