import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import type { DrawingMark } from '../../src/core/drawing';
import type { DistanceMeasurement } from '../../src/core/measure';
import type { BurnLayer, Markup, PageEntry } from '../../src/core/types';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import type { KeptDocument, KeptExport } from '../../src/core/keep';
import { applyKeptWork, keptNotice, keptSession, unsavedDocuments } from '../../src/state/keepRecord';
import { initialState, reducer } from '../../src/state/reducer';
import { isDirty } from '../../src/state/selectors';
import type { DocumentState, SessionState } from '../../src/state/types';
import { makeDocState, makeOrder } from './fixture';

function opened(): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState() });
}

function rotated(): SessionState {
  return reducer(opened(), { type: 'doc/rotate', delta: 90 });
}

const settings: KeptExport = {
  bates: { ...DEFAULT_BATES, prefix: 'INV-' },
  batesEnabled: true,
  batesScope: 'selection',
  flattenForms: true,
  watermark: { ...DEFAULT_WATERMARK, text: 'DRAFT', angle: 400 },
  watermarkEnabled: true,
};

const work: KeptDocument = {
  name: 'sample.pdf',
  sizeBytes: 2048,
  file: 'file-a',
  active: 0,
  order: makeOrder(),
  formValues: { 'invoice.recipient': 'ACME' },
  metadata: { title: 'Q3', author: '', subject: '', keywords: '', creator: '', producer: '' },
  stripMetadata: true,
};

describe('the record of the session', () => {
  it('AT-T01 names the changed document only', () => {
    const second = reducer(opened(), {
      type: 'doc/open',
      doc: { ...makeDocState(), id: 'doc-2', name: 'other.pdf' },
    });
    const changed = reducer(reducer(second, { type: 'doc/activate', id: 'doc-1' }), {
      type: 'doc/rotate',
      delta: 90,
    });

    const record = keptSession(changed, [], (id) => `key-of-${id}`);

    expect(record?.documents.map((document) => document.name)).toEqual(['sample.pdf']);
    expect(record?.documents[0]?.file).toBe('key-of-doc-1');
    // The active document is the one of the record, whichever else is open.
    expect(record?.active).toBe(0);
  });

  it('AT-T02 writes no record while no document carries a change', () => {
    expect(keptSession(opened(), [], () => '')).toBeNull();
    expect(unsavedDocuments(opened())).toEqual([]);
  });

  it('AT-E15 holds no password in the record of the session', () => {
    const sealed = reducer(rotated(), { type: 'exportPassword/set', password: 'open-sesame' });

    const record = keptSession(sealed, [], (id) => `key-of-${id}`);

    // The record is written into the browser profile. The fields it carries
    // are named one by one, and the password of the export is not one of them.
    expect(JSON.stringify(record).includes('open-sesame')).toBe(false);
    expect(record?.export && 'password' in record.export).toBe(false);
  });

  it('AT-T24 leaves a document the browser cannot keep out of the record', () => {
    const second = reducer(
      reducer(rotated(), {
        type: 'doc/open',
        doc: { ...makeDocState(), id: 'doc-2', name: 'other.pdf', order: makeOrder(2, [7, 8]) },
      }),
      { type: 'doc/rotate', delta: 90 },
    );

    expect(keptSession(second, ['doc-1'], () => 'k')?.documents.map((doc) => doc.name)).toEqual([
      'other.pdf',
    ]);
    expect(keptSession(rotated(), ['doc-1'], () => 'k')).toBeNull();
  });

  it('AT-T03 carries the pages with their ink, the form values, the properties and the page the user was on', () => {
    const markup: Markup = {
      id: 'mk-1',
      kind: 'note',
      rect: { x: 10, y: 10, width: 100, height: 20 },
      color: '#f2c14e',
      opacity: 1,
      text: 'Look here',
      author: 'Studio',
      quads: [],
    };
    const burn: BurnLayer = {
      id: 'burn-1',
      kind: 'signature',
      pageId: 'page-2',
      rect: { x: 10, y: 10, width: 120, height: 60 },
      text: '',
      color: '#1b1f27',
      fontSize: 12,
      opacity: 1,
      angle: 0,
      strokes: [[{ x: 10, y: 10 }, { x: 40, y: 50 }]],
      author: 'Studio',
    };

    let state = opened();
    state = reducer(state, { type: 'doc/markup/add', pageId: 'page-1', markup });
    state = reducer(state, { type: 'doc/burn/add', layer: burn });
    state = reducer(state, { type: 'doc/form/set', name: 'invoice.recipient', value: 'ACME' });
    state = reducer(state, { type: 'doc/metadata/set', patch: { title: 'Q3' } });
    state = reducer(state, { type: 'doc/active', position: 2 });
    state = reducer(state, { type: 'bates/toggle', enabled: true });
    state = reducer(state, { type: 'bates/set', config: { prefix: 'INV-' } });
    state = reducer(state, { type: 'form/flatten', flatten: true });
    state = reducer(state, { type: 'watermark/toggle', enabled: true });
    const doc = state.docs['doc-1']!;

    const record = keptSession(state, [], (id) => `key-of-${id}`);

    expect(record?.version).toBe(1);
    expect(record?.savedAt).toBeGreaterThan(0);
    expect(record?.active).toBe(0);
    expect(record?.documents).toEqual([
      {
        name: 'sample.pdf',
        sizeBytes: 2048,
        file: 'key-of-doc-1',
        active: 2,
        order: doc.order,
        formValues: { 'invoice.recipient': 'ACME' },
        metadata: doc.metadata,
        stripMetadata: false,
      },
    ]);
    expect(record?.export).toEqual({
      bates: state.bates,
      batesEnabled: true,
      batesScope: 'all',
      flattenForms: true,
      watermark: state.watermark,
      watermarkEnabled: true,
    });
  });

  it('AT-T03 carries the strip flag of a stripped document', () => {
    const stripped = reducer(rotated(), { type: 'doc/metadata/strip' });
    const record = keptSession(stripped, [], () => 'k');

    expect(record?.documents[0]?.stripMetadata).toBe(true);
    expect(record?.documents[0]?.metadata).toEqual(stripped.docs['doc-1']?.metadata);
  });
});

describe('the kept work laid over a file', () => {
  const page = (patch: Partial<PageEntry>): PageEntry => ({ ...makeOrder()[0]!, ...patch });
  const mark: Markup = {
    id: 'mk-1',
    kind: 'highlight',
    rect: { x: 10, y: 10, width: 100, height: 20 },
    color: '#f2c14e',
    opacity: 1,
    text: '',
    author: 'Studio',
    quads: [],
  };
  const drawing: DrawingMark = {
    id: 'draw-1',
    kind: 'arrow',
    start: { x: 10, y: 10 },
    end: { x: 120, y: 60 },
    strokes: [],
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

  it('AT-T05 refuses work that does not fit the document', () => {
    const doc = makeDocState();
    const refused: [string, PageEntry[]][] = [
      ['a page the document does not have', [page({ sourceIndex: 3 })]],
      ['two page slots of one id', [page({}), page({ sourceIndex: 1 })]],
      ['a turn that is no step of 90°', [page({ rotation: 45 })]],
      ['two marks of one id', [page({ markups: [mark] }), page({ id: 'page-1', markups: [mark] })]],
      [
        'two drawings of one id',
        [page({ drawings: [drawing] }), page({ id: 'page-1', sourceIndex: 1, drawings: [drawing] })],
      ],
      [
        'two measurements of one id',
        [
          page({ measurements: [measurement] }),
          page({ id: 'page-1', sourceIndex: 1, measurements: [measurement] }),
        ],
      ],
      ['no page at all', []],
    ];

    for (const [what, order] of refused) {
      expect(applyKeptWork(doc, { ...work, order }), what).toBeNull();
    }
  });

  it('AT-T06 brings the pages back in their order with their ink, unsaved against the file', () => {
    const doc = makeDocState();
    const inked: KeptDocument = {
      ...work,
      order: [page({ id: 'page-2', sourceIndex: 2, rotation: 90, markups: [mark] }), page({ sourceIndex: 0 })],
    };

    const applied = applyKeptWork(doc, inked);

    expect(applied?.order).toEqual(inked.order);
    expect(applied?.order[0]).not.toBe(inked.order[0]);
    expect(applied?.formValues).toEqual({ 'invoice.recipient': 'ACME' });
    expect(applied?.metadata.title).toBe('Q3');
    expect(applied?.stripMetadata).toBe(true);
    expect(isDirty(applied ?? null)).toBe(true);
    // The file itself is the one that was opened: its pages and its name stay.
    expect(applied?.pageCount).toBe(3);
    expect(applied?.name).toBe('sample.pdf');
  });

  it('Issue #83: brings the drawings and the measurements of a page back with it', () => {
    const doc = makeDocState();
    const drawn: KeptDocument = {
      ...work,
      order: [page({ drawings: [drawing], measurements: [measurement] })],
    };

    const applied = applyKeptWork(doc, drawn);

    expect(applied?.order[0]?.drawings).toEqual([drawing]);
    expect(applied?.order[0]?.measurements).toEqual([measurement]);
    // The work is a copy of its own: the entry of the record is not the entry of the document.
    expect(applied?.order[0]?.drawings?.[0]).not.toBe(drawn.order[0]?.drawings?.[0]);
  });

  it('AT-T07 shows the last page when the active page lies beyond the order', () => {
    const applied = applyKeptWork(makeDocState(), { ...work, active: 99 });

    expect(applied?.active).toBe(2);
  });
});

describe('the restore of the session', () => {
  const brought: DocumentState = { ...makeDocState(), id: 'doc-7-a.pdf', name: 'a.pdf' };

  it('AT-T08 leaves the open document the active one and takes the active one of the record otherwise', () => {
    const withOpen = reducer(opened(), {
      type: 'session/restore',
      docs: [brought],
      activeId: 'doc-7-a.pdf',
      settings,
      lost: [],
      sealed: [],
    });
    expect(withOpen.activeDocId).toBe('doc-1');
    expect(withOpen.order).toEqual(['doc-1', 'doc-7-a.pdf']);

    const empty = reducer(initialState, {
      type: 'session/restore',
      docs: [brought],
      activeId: 'doc-7-a.pdf',
      settings,
      lost: [],
      sealed: [],
    });
    expect(empty.activeDocId).toBe('doc-7-a.pdf');
    expect(empty.docs['doc-7-a.pdf']).toBe(brought);

    const unnamed = reducer(initialState, {
      type: 'session/restore',
      docs: [brought],
      activeId: null,
      settings,
      lost: [],
      sealed: [],
    });
    expect(unnamed.activeDocId).toBe('doc-7-a.pdf');
  });

  it('AT-T17 brings the export settings with the documents and names them in the notice', () => {
    const state = reducer(initialState, {
      type: 'session/restore',
      docs: [brought],
      activeId: 'doc-7-a.pdf',
      settings,
      lost: ['notes.pdf'],
      sealed: [],
    });

    expect(state.bates.prefix).toBe('INV-');
    expect(state.batesEnabled).toBe(true);
    expect(state.batesScope).toBe('selection');
    expect(state.flattenForms).toBe(true);
    expect(state.watermark.text).toBe('DRAFT');
    expect(state.watermark.angle).toBe(40);
    expect(state.watermarkEnabled).toBe(true);
    expect(state.notice).toEqual({
      restored: [{ id: 'doc-7-a.pdf', name: 'a.pdf' }],
      lost: ['notes.pdf'],
      unreadable: false,
    });
  });

  it('AT-T11 shows the notice while a brought-back document is open, and not after it closed', () => {
    const notice = { restored: [{ id: 'doc-7-a.pdf', name: 'a.pdf' }], lost: [], unreadable: false };
    const state = reducer(
      reducer(opened(), { type: 'session/restore', docs: [brought], activeId: null, settings, lost: [], sealed: [] }),
      { type: 'notice/set', notice },
    );

    expect(keptNotice(state)).toBe(notice);
    expect(keptNotice(reducer(state, { type: 'doc/close', id: 'doc-7-a.pdf' }))).toBeNull();

    // Work that could not be brought back is still said.
    expect(
      keptNotice({ ...state, notice: { ...notice, restored: [], lost: ['notes.pdf'] } }),
    ).toBeTruthy();
    expect(keptNotice({ ...state, notice: null })).toBeNull();
  });
});
