import { describe, expect, it } from 'vitest';

import { EMPTY_METADATA } from '../../src/core/metadata';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { initialState, reducer } from '../../src/state/reducer';
import { exportSettings, isDirty } from '../../src/state/selectors';
import type { SessionState } from '../../src/state/types';
import { makeDocState } from './fixture';

/** A document that carries the properties of the file it was opened from. */
const TITLED = { ...EMPTY_METADATA, title: 'Annual report', author: 'R. Alle' };

function opened(metadata = EMPTY_METADATA): SessionState {
  return reducer(initialState, {
    type: 'doc/open',
    doc: makeDocState({ metadata: { ...metadata } }),
  });
}

describe('the v0.4 session state', () => {
  it('AT-C13 keeps the title the user typed', () => {
    const state = reducer(opened(), { type: 'doc/metadata/set', patch: { title: 'Annual report' } });
    expect(state.docs['doc-1']?.metadata.title).toBe('Annual report');
  });

  it('AT-C14 reports a changed title as unsaved', () => {
    const state = reducer(opened(), { type: 'doc/metadata/set', patch: { title: 'Annual report' } });
    expect(isDirty(state.docs['doc-1'] ?? null)).toBe(true);
  });

  it('AT-C15 undoes a changed title', () => {
    const changed = reducer(opened(), { type: 'doc/metadata/set', patch: { title: 'Annual report' } });
    const undone = reducer(changed, { type: 'doc/undo' });
    expect(undone.docs['doc-1']?.metadata.title).toBe('');
    expect(isDirty(undone.docs['doc-1'] ?? null)).toBe(false);
  });

  it('AT-C16 takes a whole title back with one undo', () => {
    let state = opened();
    for (const title of ['A', 'An', 'Ann', 'Annual']) {
      state = reducer(state, { type: 'doc/metadata/set', patch: { title } });
    }
    const undone = reducer(state, { type: 'doc/undo' });
    expect(undone.docs['doc-1']?.metadata.title).toBe('');
  });

  it('AT-C17 empties the properties when they are stripped', () => {
    const titled = reducer(opened(TITLED), { type: 'doc/metadata/strip' });
    expect(titled.docs['doc-1']?.metadata).toEqual(EMPTY_METADATA);
    expect(titled.docs['doc-1']?.stripMetadata).toBe(true);
  });

  it('AT-C18 brings the properties of the file back', () => {
    const stripped = reducer(opened(TITLED), { type: 'doc/metadata/strip' });
    const restored = reducer(stripped, { type: 'doc/metadata/restore' });
    expect(restored.docs['doc-1']?.metadata).toEqual(TITLED);
    expect(restored.docs['doc-1']?.stripMetadata).toBe(false);
  });

  it('AT-C19 keeps the parts of the watermark that were not changed', () => {
    const state = reducer(initialState, { type: 'watermark/set', config: { text: 'DRAFT' } });
    expect(state.watermark.text).toBe('DRAFT');
    expect(state.watermark.angle).toBe(DEFAULT_WATERMARK.angle);
    expect(state.watermark.scope).toBe('all');
  });

  it('AT-C20 switches the watermark on and off', () => {
    const on = reducer(initialState, { type: 'watermark/toggle', enabled: true });
    expect(on.watermarkEnabled).toBe(true);
    expect(reducer(on, { type: 'watermark/toggle', enabled: false }).watermarkEnabled).toBe(false);
  });

  it('AT-C21 hands the watermark to the export only while it is on', () => {
    const state = reducer(opened(), { type: 'watermark/toggle', enabled: true });
    expect(exportSettings(state).watermark).not.toBeNull();
    expect(exportSettings(reducer(state, { type: 'watermark/toggle', enabled: false })).watermark).toBeNull();
  });

  it('AT-C22 hands the properties of the active document to the export', () => {
    const state = reducer(opened(), { type: 'doc/metadata/set', patch: { title: 'Annual report' } });
    expect(exportSettings(state).metadata?.title).toBe('Annual report');
  });

  it('AT-C23 reports the stripped properties to the export', () => {
    const state = reducer(opened(), { type: 'doc/metadata/strip' });
    expect(exportSettings(state).stripMetadata).toBe(true);
  });

  it('AT-C24 takes an undone strip back', () => {
    const stripped = reducer(opened(TITLED), { type: 'doc/metadata/strip' });
    const undone = reducer(stripped, { type: 'doc/undo' });
    expect(undone.docs['doc-1']?.metadata).toEqual(TITLED);
    expect(undone.docs['doc-1']?.stripMetadata).toBe(false);
    expect(exportSettings(undone).stripMetadata).toBe(false);
  });

  it('AT-C25 strips again when the undo is taken back', () => {
    const stripped = reducer(opened(TITLED), { type: 'doc/metadata/strip' });
    const undone = reducer(stripped, { type: 'doc/undo' });
    const redone = reducer(undone, { type: 'doc/redo' });
    expect(redone.docs['doc-1']?.metadata).toEqual(EMPTY_METADATA);
    expect(redone.docs['doc-1']?.stripMetadata).toBe(true);
    expect(exportSettings(redone).stripMetadata).toBe(true);
  });

  it('AT-C26 writes a property that was typed after a strip', () => {
    let state = reducer(opened(TITLED), { type: 'doc/metadata/strip' });
    state = reducer(state, { type: 'doc/metadata/set', patch: { title: 'Fresh' } });
    expect(state.docs['doc-1']?.stripMetadata).toBe(false);
    expect(exportSettings(state).metadata?.title).toBe('Fresh');
    expect(exportSettings(state).stripMetadata).toBe(false);
  });

  it('AT-C27 keeps the watermark inside its bounds', () => {
    const state = reducer(initialState, {
      type: 'watermark/set',
      config: { fontSize: 9999, opacity: 4, angle: 315 },
    });
    expect(state.watermark.fontSize).toBe(200);
    expect(state.watermark.opacity).toBe(1);
    expect(state.watermark.angle).toBe(-45);
  });

  it('AT-C28 strips one document and leaves the other alone', () => {
    let state = opened(TITLED);
    state = reducer(state, {
      type: 'doc/open',
      doc: makeDocState({ id: 'doc-2', metadata: { ...TITLED } }),
    });
    state = reducer(state, { type: 'doc/activate', id: 'doc-1' });
    state = reducer(state, { type: 'doc/metadata/strip' });
    expect(state.docs['doc-1']?.stripMetadata).toBe(true);
    expect(state.docs['doc-2']?.stripMetadata).toBe(false);
  });
});
