// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import type { DrawingMark } from '../../src/core/drawing';
import type { DistanceMeasurement } from '../../src/core/measure';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { readSessionFile, writeSessionFile } from '../../src/core/sessionFile';
import { PdfError } from '../../src/pdf/document';
import { useActions } from '../../src/state/actions';
import { initialState, reducer } from '../../src/state/reducer';
import { buildSessionFile, openSessionFile } from '../../src/state/sessionFile';
import type { DocumentState, SealedWork, SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';
import { kept, session } from './keepHarness';

/** The session state the mocked context hands to the actions. */
const stateRef: { current: SessionState | null } = { current: null };

vi.mock('../../src/state/context', () => ({
  useSession: () => ({
    state: stateRef.current as SessionState,
    dispatch: () => undefined,
    keeper: undefined,
  }),
}));

/**
 * A document of the fixture whose file is as large as the record will name it:
 * a bring-back leaves a file out whose size does not match the record (§2.13).
 */
function aDocument(id: string, name: string): DocumentState {
  const bytes = new TextEncoder().encode(`%PDF-1.7 ${name}`);
  return makeDocState({
    id,
    name,
    sizeBytes: bytes.byteLength,
    source: new File([bytes as unknown as BlobPart], name, { type: 'application/pdf' }),
  });
}

/** Opens the file of a brought document as the fixture document of its name. */
function openAsFixture(id: string, file: File) {
  return Promise.resolve({ doc: aDocument(id, file.name), outline: [] });
}

/** The opening path where the named files stay closed until their password comes, as the workbench's does. */
function withSealed(sealed: readonly string[]) {
  return (id: string, file: File) =>
    sealed.includes(file.name)
      ? Promise.reject(new PdfError('password-required', 'This PDF is sealed.'))
      : openAsFixture(id, file);
}

/** Work kept on a sealed file, waiting for its password in this browser. */
function waitingOn(name: string): SealedWork {
  const one = kept(name);
  return {
    kept: one.document,
    file: new File([one.blob as unknown as BlobPart], name, { type: 'application/pdf' }),
    inSlot: true,
  };
}

describe('the session as a file', () => {
  it('AT-T47 writes nothing while no document carries a change', async () => {
    const state = reducer(initialState, { type: 'doc/open', doc: aDocument('doc-1', 'report.pdf') });
    expect(await buildSessionFile(state)).toBeNull();
  });

  it('AT-T48 opens the session file and brings the documents, their work and the settings back', async () => {
    let state = reducer(initialState, { type: 'doc/open', doc: aDocument('doc-1', 'report.pdf') });
    state = reducer(state, { type: 'doc/rotate', delta: 90 });
    state = reducer(state, { type: 'bates/toggle', enabled: true });
    state = reducer(state, { type: 'watermark/toggle', enabled: true });

    const saved = await buildSessionFile(state);
    expect(saved?.name).toBe('report-session.opsession');

    const brought = await openSessionFile(saved!.bytes, openAsFixture);
    expect(brought?.lost).toEqual([]);
    expect(brought?.docs.map((doc) => doc.name)).toEqual(['report.pdf']);
    expect(brought?.docs[0]!.order.map((page) => page.rotation)).toEqual([90, 0, 0]);
    expect(brought?.activeId).toBe(brought?.docs[0]!.id);
    expect(brought?.settings).toEqual({
      bates: { ...DEFAULT_BATES },
      batesEnabled: true,
      batesScope: 'all',
      flattenForms: false,
      watermark: { ...DEFAULT_WATERMARK },
      watermarkEnabled: true,
    });
  });

  it('AT-T48 names a document of the session whose file does not come back whole', async () => {
    const fine = kept('fine.pdf');
    const gone = kept('gone.pdf', { sizeBytes: 999 });
    const bytes = writeSessionFile(session([gone.document, fine.document]), [
      { key: fine.document.file, bytes: new Uint8Array(await fine.blob.arrayBuffer()) },
      { key: gone.document.file, bytes: new Uint8Array(await gone.blob.arrayBuffer()) },
    ]);

    const brought = await openSessionFile(bytes, openAsFixture);
    expect(brought?.docs.map((doc) => doc.name)).toEqual(['fine.pdf']);
    expect(brought?.lost).toEqual(['gone.pdf']);
  });

  it('AT-T61 carries the work that waits for its password with its file, and hands it over again where the file is read', async () => {
    let state = reducer(initialState, { type: 'doc/open', doc: aDocument('doc-1', 'report.pdf') });
    state = reducer(state, { type: 'doc/rotate', delta: 90 });
    const waiting = waitingOn('sealed.pdf');
    state = { ...state, waiting: [waiting] };

    const saved = (await buildSessionFile(state))!;
    const { record, files: payloads } = readSessionFile(saved.bytes);
    // The waiting work stands behind the documents, under its own key; its
    // entry is the entry of any kept document, and names no password.
    expect(record.documents.map((document) => document.name)).toEqual(['report.pdf', 'sealed.pdf']);
    expect(record.active).toBe(0);
    expect(Object.keys(record.documents[1]!).sort()).toEqual(
      ['active', 'file', 'formValues', 'metadata', 'name', 'order', 'sizeBytes', 'stripMetadata'],
    );
    expect(payloads.get(record.documents[1]!.file)).toEqual(new Uint8Array(await waiting.file.arrayBuffer()));

    const brought = await openSessionFile(saved.bytes, withSealed(['sealed.pdf']));
    expect(brought?.docs.map((doc) => doc.name)).toEqual(['report.pdf']);
    expect(brought?.docs[0]!.order.map((page) => page.rotation)).toEqual([90, 0, 0]);
    expect(brought?.lost).toEqual([]);
    expect(brought?.sealed).toHaveLength(1);
    expect(brought?.sealed[0]?.kept).toEqual({ ...waiting.kept, file: 'file-1' });
    // It waits there as at a start, only not in the slot of this browser.
    expect(brought?.sealed[0]?.inSlot).toBe(false);
    expect(brought?.sealed[0]?.file.size).toBe(waiting.kept.sizeBytes);
  });

  it('AT-T61 writes the session for work that waits alone, under the name of its file', async () => {
    const state: SessionState = { ...initialState, waiting: [waitingOn('sealed.pdf')] };

    const saved = (await buildSessionFile(state))!;
    expect(saved.name).toBe('sealed-session.opsession');

    const brought = await openSessionFile(saved.bytes, withSealed(['sealed.pdf']));
    expect(brought?.docs).toEqual([]);
    expect(brought?.lost).toEqual([]);
    expect(brought?.sealed.map((entry) => entry.kept.name)).toEqual(['sealed.pdf']);
  });

  it('Issue #62: assigns unique file keys across multiple documents (even identical source files) so own exports round-trip', async () => {
    const sharedBytes = new TextEncoder().encode('%PDF-1.7 identical');
    const sharedFile = new File([sharedBytes as unknown as BlobPart], 'copy.pdf', {
      type: 'application/pdf',
    });
    const doc1 = makeDocState({
      id: 'doc-1',
      name: 'copy.pdf',
      sizeBytes: sharedBytes.byteLength,
      source: sharedFile,
    });
    const doc2 = makeDocState({
      id: 'doc-2',
      name: 'copy.pdf',
      sizeBytes: sharedBytes.byteLength,
      source: sharedFile,
    });
    let state = reducer(initialState, { type: 'doc/open', doc: doc1 });
    state = reducer(state, { type: 'doc/rotate', delta: 90 });
    state = reducer(state, { type: 'doc/open', doc: doc2 });
    state = reducer(state, { type: 'doc/rotate', delta: -90 });

    const saved = (await buildSessionFile(state))!;
    const parsed = readSessionFile(saved.bytes);
    expect(parsed.record.documents.map((d) => d.file)).toEqual(['file-0', 'file-1']);
    expect(new Set(parsed.record.documents.map((d) => d.file)).size).toBe(2);
  });

  it('Issue #83: brings the drawings and the measurements back from a session file', async () => {
    const drawing: DrawingMark = {
      id: 'draw-1',
      kind: 'ink',
      start: { x: 10, y: 10 },
      end: { x: 40, y: 50 },
      strokes: [[{ x: 10, y: 10 }, { x: 40, y: 50 }]],
      color: '#1b1f27',
      strokeWidth: 2,
      opacity: 1,
    };
    const measurement: DistanceMeasurement = {
      id: 'meas-1',
      start: { x: 10, y: 10 },
      end: { x: 110, y: 10 },
      unit: 'm',
      scaleRatio: 100,
      color: '#b3261e',
    };

    let state = reducer(initialState, { type: 'doc/open', doc: aDocument('doc-1', 'report.pdf') });
    state = reducer(state, { type: 'doc/drawing/add', pageId: 'page-0', drawing });
    state = reducer(state, { type: 'doc/measure/add', pageId: 'page-0', measurement });

    const saved = (await buildSessionFile(state))!;
    const brought = await openSessionFile(saved.bytes, openAsFixture);

    expect(brought?.lost).toEqual([]);
    expect(brought?.docs[0]!.order[0]!.drawings).toEqual([drawing]);
    expect(brought?.docs[0]!.order[0]!.measurements).toEqual([measurement]);
  });
});

/**
 * The hand of the button (§2.17): the action the button runs is the one the
 * buyer depends on, so the bytes that reach the browser are read back here,
 * not only the bytes the builder writes in the tests above.
 */
describe('the session the actions hand to the browser', () => {
  /** The names the browser was asked to write, and the blobs behind them. */
  let written: { name: string; blob: Blob }[];

  function actionsOf(state: SessionState): ReturnType<typeof useActions> {
    stateRef.current = state;
    let files!: ReturnType<typeof useActions>;
    function Host() {
      files = useActions();
      return null;
    }
    render(createElement(Host));
    return files;
  }

  afterEach(() => {
    stateRef.current = null;
    vi.restoreAllMocks();
  });

  it('hands the session to the browser under its name when a document carries a change', async () => {
    written = [];
    window.localStorage.clear();
    URL.createObjectURL = (blob: Blob) => {
      // The URL is made before the anchor is clicked, so the blob arrives first.
      written.push({ name: '', blob });
      return `blob:local/session-${written.length}`;
    };
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(function (this: HTMLElement) {
      const last = written[written.length - 1]!;
      last.name = (this as HTMLAnchorElement).download;
    });

    let state = reducer(initialState, { type: 'doc/open', doc: aDocument('doc-1', 'report.pdf') });
    state = reducer(state, { type: 'doc/rotate', delta: 90 });
    const files = actionsOf(state);

    await files.saveSession();

    // One file, under the name of the active document.
    expect(written.map((file) => file.name)).toEqual(['report-session.opsession']);

    // The bytes the browser receives are a session the reader accepts, and
    // they carry the document and its work.
    const { record, files: payloads } = readSessionFile(
      new Uint8Array(await written[0]!.blob.arrayBuffer()),
    );
    expect(record.documents.map((doc) => doc.name)).toEqual(['report.pdf']);
    expect(record.documents[0]!.order.map((page) => page.rotation)).toEqual([90, 0, 0]);
    const carried = payloads.get(record.documents[0]!.file)!;
    expect(new TextDecoder().decode(carried)).toBe('%PDF-1.7 report.pdf');
  });

  it('hands nothing to the browser while no document carries a change', async () => {
    written = [];
    window.localStorage.clear();
    URL.createObjectURL = () => `blob:local/session-none`;
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(() => undefined);

    const state = reducer(initialState, { type: 'doc/open', doc: aDocument('doc-1', 'report.pdf') });
    const files = actionsOf(state);

    await files.saveSession();

    expect(written).toEqual([]);
  });
});
