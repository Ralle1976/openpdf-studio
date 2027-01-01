import { describe, expect, it } from 'vitest';

import { parseKeptSession } from '../../src/core/keptRecord';
import { applyDocument } from '../../src/state/document';
import { applyKeptWork, keptSession, workSignature } from '../../src/state/keepRecord';
import { KeepWriter } from '../../src/state/keepWrite';
import type { KeepSlot } from '../../src/state/keepStore';
import { initialState, reducer } from '../../src/state/reducer';
import type { SessionState } from '../../src/state/types';
import { makeDocState, makeOrder } from './fixture';

describe('Issue #29: kept session persistence for TextEdit duplicate, source replacement, outline & headerFooter', () => {
  it('assigns fresh IDs and pageId to textEdits and burns when duplicating a page so applyKeptWork succeeds', () => {
    const base = makeDocState();
    const order = makeOrder(1);
    order[0]!.textEdits = [
      {
        id: 'te-orig',
        pageId: order[0]!.id,
        rect: { x: 10, y: 20, width: 100, height: 14 },
        sourceRect: { x: 10, y: 20, width: 100, height: 14 },
        anchor: { x: 10, y: 20 },
        text: 'Updated text',
        originalText: 'Old text',
        fontSize: 12,
        color: '#000000',
        bgColor: '#ffffff',
        fontFamily: 'sans',
        bold: false,
        italic: false,
        angle: 0,
      },
    ];
    order[0]!.burns = [
      {
        id: 'burn-orig',
        kind: 'text',
        pageId: order[0]!.id,
        rect: { x: 10, y: 40, width: 80, height: 20 },
        text: 'Stamp',
        color: '#000000',
        fontSize: 12,
        opacity: 1,
        angle: 0,
        strokes: [],
        author: 'Studio',
      },
    ];
    const doc = { ...base, pageCount: 1, order, active: 0, selection: [0] };
    const dup = applyDocument(doc, { type: 'doc/duplicate' })!;

    expect(dup.order).toHaveLength(2);
    const [first, second] = dup.order;
    expect(second!.id).not.toBe(first!.id);
    expect(second!.textEdits?.[0]?.id).not.toBe(first!.textEdits?.[0]?.id);
    expect(second!.textEdits?.[0]?.pageId).toBe(second!.id);
    expect(second!.burns[0]?.pageId).toBe(second!.id);

    const state: SessionState = {
      ...initialState,
      docs: { [dup.id]: dup },
      order: [dup.id],
      activeDocId: dup.id,
    };
    const record = keptSession(state, [], () => 'file-1');
    expect(record).not.toBeNull();
    const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
    expect(parsed).not.toBeNull();
    const restored = applyKeptWork(base, parsed!.documents[0]!);
    expect(restored).not.toBeNull();
    expect(restored!.order).toHaveLength(2);
  });

  it('re-stores doc.source in KeepWriter when insert/replace replaces the underlying PDF File', async () => {
    const stored = new Map<string, Blob>();
    let committed: unknown = null;
    const slot: KeepSlot = {
      claim: async () => 'held',
      giveUp: () => undefined,
      read: async () => committed,
      fetch: async (key) => stored.get(key) ?? null,
      store: async (key, file) => {
        stored.set(key, file);
        return true;
      },
      commit: async (record) => {
        committed = record;
      },
    };

    const file1 = new File([new Uint8Array([1, 2, 3, 4])], 'doc.pdf', { type: 'application/pdf' });
    const file2 = new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], 'doc.pdf', { type: 'application/pdf' });
    const base = makeDocState();
    const doc1 = {
      ...base,
      source: file1,
      sizeBytes: file1.size,
      order: [{ ...base.order[0]!, rotation: 90 as const }],
    };
    let currentState: SessionState = {
      ...initialState,
      docs: { [doc1.id]: doc1 },
      order: [doc1.id],
      activeDocId: doc1.id,
    };

    const writer = new KeepWriter(slot, {
      state: () => currentState,
      generation: () => 1,
      ready: () => true,
      off: () => false,
      publish: () => undefined,
      release: () => undefined,
    });

    writer.touch();
    await writer.settled();
    const firstKey = (committed as { documents: { file: string; sizeBytes: number }[] }).documents[0]!.file;
    expect(stored.get(firstKey)?.size).toBe(4);

    // Simulate insertBlankPage replacing doc.source with a larger File
    const doc2 = {
      ...doc1,
      source: file2,
      sizeBytes: file2.size,
      pageCount: 2,
      order: [...doc1.order, { ...makeOrder(1)[0]!, id: 'page-inserted', sourceIndex: 1 }],
    };
    currentState = {
      ...currentState,
      docs: { [doc2.id]: doc2 },
    };
    expect(writer.behind(currentState)).toBe(true);
    writer.clearTimer();
    writer.flush();
    await writer.settled();

    const secondDoc = (committed as { documents: { file: string; sizeBytes: number }[] }).documents[0]!;
    expect(secondDoc.sizeBytes).toBe(8);
    expect(stored.get(secondDoc.file)?.size).toBe(8);
  });

  it('persists and restores bookmarks (outline) and headerFooter through keptSession & session/restore', () => {
    const base = makeDocState();
    const outline = [
      { id: 'bm-1', title: 'Chapter 1', pageIndex: 0, children: [{ id: 'bm-1-1', title: 'Section 1.1', pageIndex: 0, children: [] }] },
    ];
    const doc = { ...base, outline };
    const headerFooter = {
      ...initialState.headerFooter,
      enabled: true,
      slots: { ...initialState.headerFooter.slots, topLeft: 'CONFIDENTIAL HEADER' },
    };
    const state: SessionState = {
      ...initialState,
      docs: { [doc.id]: doc },
      order: [doc.id],
      activeDocId: doc.id,
      headerFooter,
    };

    const record = keptSession(state, [], () => 'file-1');
    expect(record).not.toBeNull();
    const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
    expect(parsed).not.toBeNull();
    expect(parsed!.documents[0]!.outline).toEqual(outline);
    expect(parsed!.export.headerFooter?.enabled).toBe(true);
    expect(parsed!.export.headerFooter?.slots.topLeft).toBe('CONFIDENTIAL HEADER');

    const restoredDoc = applyKeptWork(base, parsed!.documents[0]!);
    expect(restoredDoc?.outline).toEqual(outline);

    const restoredState = reducer(initialState, {
      type: 'session/restore',
      docs: [restoredDoc!],
      activeId: restoredDoc!.id,
      settings: parsed!.export,
      lost: [],
      sealed: [],
    });
    expect(restoredState.headerFooter.enabled).toBe(true);
    expect(restoredState.headerFooter.slots.topLeft).toBe('CONFIDENTIAL HEADER');
    expect(workSignature(state)).toContain(headerFooter);
    expect(workSignature(state)).toContain(outline);
  });

  it('Issue #83: keeps the drawings and the measurements of a page through a reload', () => {
    const base = makeDocState();
    const order = makeOrder(1);
    order[0]!.drawings = [
      {
        id: 'draw-1',
        kind: 'line',
        start: { x: 10, y: 10 },
        end: { x: 120, y: 60 },
        strokes: [],
        color: '#1b1f27',
        strokeWidth: 2,
        opacity: 1,
      },
    ];
    order[0]!.measurements = [
      {
        id: 'meas-1',
        start: { x: 10, y: 10 },
        end: { x: 110, y: 10 },
        unit: 'm',
        scaleRatio: 100,
        color: '#b3261e',
      },
    ];
    const doc = { ...base, pageCount: 1, order, active: 0, selection: [] };
    const state: SessionState = {
      ...initialState,
      docs: { [doc.id]: doc },
      order: [doc.id],
      activeDocId: doc.id,
    };

    // What the keeper writes into the slot, and what a reload reads back out of it.
    const record = keptSession(state, [], () => 'file-1');
    expect(record).not.toBeNull();
    const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
    expect(parsed).not.toBeNull();

    const restored = applyKeptWork(base, parsed!.documents[0]!);
    expect(restored).not.toBeNull();
    expect(restored!.order[0]!.drawings).toEqual(order[0]!.drawings);
    expect(restored!.order[0]!.measurements).toEqual(order[0]!.measurements);
  });
});
