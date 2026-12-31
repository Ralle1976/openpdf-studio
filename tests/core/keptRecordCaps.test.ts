/**
 * The boundary of a kept record reads what the studio itself wrote (§2.13):
 * a text, a stroke or a placed field past its cap costs that text, stroke or
 * field and never the record (#131).
 */
import { describe, expect, it } from 'vitest';

import { normalizeFieldName } from '../../src/core/acroform';
import type { KeptDocument, KeptSession } from '../../src/core/keep';
import { UNTITLED_BOOKMARK } from '../../src/core/outline';
import { renameOutlineEntry } from '../../src/core/outlineEdit';
import {
  MAX_FIELD_NAME_LENGTH,
  MAX_STROKES,
  MAX_STROKE_POINTS,
  MAX_SVG_PATH_LENGTH,
  MAX_TEXT_LENGTH,
  parseKeptSession,
} from '../../src/core/keptRecord';
import { EMPTY_METADATA } from '../../src/core/metadata';
import type { BurnLayer, Markup, PlacedField, TextEdit } from '../../src/core/types';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { keptSession } from '../../src/state/keepRecord';
import { initialState, reducer } from '../../src/state/reducer';
import type { Action, SessionState } from '../../src/state/types';
import { makeDocState } from '../state/fixture';

const LONG = MAX_TEXT_LENGTH + 1;
const rect = { x: 10, y: 10, width: 120, height: 60 };
const USUAL_NAME = 'invoice.recipient';

function opened(overrides: Parameters<typeof makeDocState>[0] = {}): SessionState {
  return reducer(initialState, { type: 'doc/open', doc: makeDocState(overrides) });
}

function run(state: SessionState, ...actions: Action[]): SessionState {
  return actions.reduce((current, action) => reducer(current, action), state);
}

/** What a reload reads back out of the record the keeper writes for this state. */
function reread(state: SessionState): KeptSession {
  const record = keptSession(state, [], () => 'file-1');
  expect(record).not.toBeNull();
  const parsed = parseKeptSession(JSON.parse(JSON.stringify(record)));
  expect(parsed).not.toBeNull();
  return parsed!;
}

const first = (record: KeptSession): KeptDocument => record.documents[0]!;

const note: Markup = { id: 'note-1', kind: 'note', rect, color: '#ffd54a', opacity: 1, text: 'Read this', author: '', quads: [] };
const addNote: Action = { type: 'doc/markup/add', pageId: 'page-0', markup: note };

const bookmark = { id: 'bm-1', title: 'Chapter 1', pageIndex: 0, children: [] };
const chapterTwo = { ...bookmark, id: 'bm-2', title: 'Chapter 2' };

const layer = (patch: Partial<BurnLayer> = {}): BurnLayer => ({
  id: 'burn-1',
  kind: 'signature',
  pageId: 'page-0',
  rect,
  text: '',
  color: '#1b1f27',
  fontSize: 12,
  opacity: 1,
  angle: 0,
  strokes: [],
  author: '',
  ...patch,
});

const placed = (patch: Partial<PlacedField> = {}): PlacedField => ({
  id: 'field-1',
  kind: 'text',
  name: 'Text field',
  options: [],
  rect,
  ...patch,
});

const textEdit = (patch: Partial<TextEdit> = {}): TextEdit => ({
  id: 'edit-1',
  pageId: 'page-0',
  rect,
  sourceRect: rect,
  anchor: { x: 10, y: 60 },
  text: 'New',
  originalText: 'Old',
  fontSize: 12,
  color: '#1b1f27',
  bgColor: '#ffffff',
  fontFamily: 'sans',
  bold: false,
  italic: false,
  angle: 0,
  ...patch,
});

/** A change of the page, so that a setting of the export stands in a record at all. */
const rotate: Action = { type: 'doc/rotate', delta: 90 };

const TEXT_PAST_ITS_CAP: [string, Action[], (record: KeptSession) => unknown][] = [
  ['the body of a note', [addNote, { type: 'doc/markup/update', id: 'note-1', patch: { text: 'x'.repeat(LONG) } }], (r) => first(r).order[0]!.markups[0]!.text],
  ['the author of a note', [addNote, { type: 'doc/markup/update', id: 'note-1', patch: { author: 'x'.repeat(LONG) } }], (r) => first(r).order[0]!.markups[0]!.author],
  ['a property of the metadata', [{ type: 'doc/metadata/set', patch: { title: 'x'.repeat(LONG) } }], (r) => first(r).metadata.title],
  ['the text of a text edit', [{ type: 'doc/textEdit/add', pageId: 'page-0', edit: textEdit({ text: 'x'.repeat(LONG) }) }], (r) => first(r).order[0]!.textEdits![0]!.text],
  ['the original text of a text edit', [{ type: 'doc/textEdit/add', pageId: 'page-0', edit: textEdit({ originalText: 'x'.repeat(LONG) }) }], (r) => first(r).order[0]!.textEdits![0]!.originalText],
  ['the text of a layer', [{ type: 'doc/burn/add', layer: layer({ kind: 'stamp', text: 'x'.repeat(LONG) }) }], (r) => first(r).order[0]!.burns[0]!.text],
  ['the subline of a layer', [{ type: 'doc/burn/add', layer: layer({ kind: 'stamp', subline: 'x'.repeat(LONG) }) }], (r) => first(r).order[0]!.burns[0]!.subline],
  ['the author of a layer', [{ type: 'doc/burn/add', layer: layer({ author: 'x'.repeat(LONG) }) }], (r) => first(r).order[0]!.burns[0]!.author],
  ['an option of a placed field', [{ type: 'doc/field/add', pageId: 'page-0', field: placed({ kind: 'dropdown', options: ['x'.repeat(LONG)] }) }], (r) => first(r).order[0]!.fields![0]!.options[0]],
  ['the default value of a placed field', [{ type: 'doc/field/add', pageId: 'page-0', field: placed({ defaultValue: 'x'.repeat(LONG) }) }], (r) => first(r).order[0]!.fields![0]!.defaultValue],
  ['the text of the watermark', [rotate, { type: 'watermark/set', config: { ...DEFAULT_WATERMARK, text: 'x'.repeat(LONG) } }], (r) => r.export.watermark.text],
  ['the page range of the watermark', [rotate, { type: 'watermark/set', config: { ...DEFAULT_WATERMARK, range: 'x'.repeat(LONG) } }], (r) => r.export.watermark.range],
  ['the prefix of the numbering', [rotate, { type: 'bates/set', config: { prefix: 'x'.repeat(LONG) } }], (r) => r.export.bates.prefix],
  ['the footer of the numbering', [rotate, { type: 'bates/set', config: { footer: 'x'.repeat(LONG) } }], (r) => r.export.bates.footer],
  ['a slot of the header and footer', [rotate, { type: 'headerFooter/set', config: { enabled: true, slots: { topLeft: 'x'.repeat(LONG), topCenter: '', topRight: '', bottomLeft: '', bottomCenter: '', bottomRight: '' } } }], (r) => r.export.headerFooter!.slots.topLeft],
  ['the page range of the header and footer', [rotate, { type: 'headerFooter/set', config: { enabled: true, pageRange: 'x'.repeat(LONG) } }], (r) => r.export.headerFooter!.pageRange],
];

describe('a text the studio wrote past its cap (#131)', () => {
  it.each(TEXT_PAST_ITS_CAP)('%s costs the text and keeps the rest of the record', (_, write, read) => {
    // A form value beside the text: the work the record is kept for.
    const state = run(opened(), { type: 'doc/form/set', name: USUAL_NAME, value: 'ACME' }, ...write);

    const record = reread(state);

    expect(read(record)).toBe('');
    expect(first(record).formValues[USUAL_NAME]).toBe('ACME');
  });

  it.each([
    ['typed', renameOutlineEntry([bookmark, chapterTwo], 'bm-1', 'x'.repeat(LONG))],
    ['carried by the file', [{ ...bookmark, title: 'x'.repeat(LONG) }, chapterTwo]],
  ])('costs a bookmark its %s title alone, and the bookmark stands as one without a title', (_, outline) => {
    const state = run(opened(), { type: 'doc/outline/edit', outline });

    expect(first(reread(state)).outline).toEqual([{ ...bookmark, title: UNTITLED_BOOKMARK }, chapterTwo]);
  });

  it('is read as it is at its cap', () => {
    const atCap = 'x'.repeat(MAX_TEXT_LENGTH);
    const state = run(opened(), addNote, { type: 'doc/markup/update', id: 'note-1', patch: { text: atCap } });

    expect(first(reread(state)).order[0]!.markups[0]!.text).toBe(atCap);
  });

  it('costs the work of no other document', () => {
    const two = run(
      opened(),
      { type: 'doc/open', doc: { ...makeDocState(), id: 'doc-2', name: 'other.pdf' } },
      { type: 'doc/activate', id: 'doc-1' },
      { type: 'doc/metadata/set', patch: { author: 'x'.repeat(LONG) } },
      { type: 'doc/activate', id: 'doc-2' },
      { type: 'doc/rotate', delta: 90 },
    );

    const record = reread(two);

    expect(record.documents.map((document) => document.name)).toEqual(['sample.pdf', 'other.pdf']);
    expect(record.documents[0]!.metadata.author).toBe('');
    expect(record.documents[1]!.order[0]!.rotation).toBe(90);
  });

  it('comes back from a file that carries it: the property is empty and the pages are as they were kept', () => {
    const state = run(
      opened({
        metadata: { ...EMPTY_METADATA, title: 'x'.repeat(LONG) },
        outline: [{ ...bookmark, title: 'x'.repeat(LONG) }],
      }),
      rotate,
    );

    const document = first(reread(state));

    expect(document.metadata.title).toBe('');
    expect(document.outline).toEqual([{ ...bookmark, title: UNTITLED_BOOKMARK }]);
    expect(document.order[0]!.rotation).toBe(90);
  });
});

describe('the ink of a layer past a cap (#131)', () => {
  it('a stroke with more points than the cap costs the strokes and keeps the layer', () => {
    const points = Array.from({ length: MAX_STROKE_POINTS + 1 }, (_value, index) => ({ x: index % 500, y: index % 400 }));
    const state = run(opened(), { type: 'doc/burn/add', layer: layer({ strokes: [points] }) });

    expect(first(reread(state)).order[0]!.burns).toEqual([layer({ strokes: [] })]);
  });

  it('more strokes than the cap cost the strokes and keep the layer', () => {
    const strokes = Array.from({ length: MAX_STROKES + 1 }, () => [{ x: 1, y: 1 }, { x: 2, y: 2 }]);
    const state = run(opened(), { type: 'doc/burn/add', layer: layer({ strokes }) });

    expect(first(reread(state)).order[0]!.burns).toEqual([layer({ strokes: [] })]);
  });

  it('a path past its cap costs the path and the layer keeps its strokes', () => {
    const strokes = [[{ x: 1, y: 1 }, { x: 2, y: 2 }]];
    const state = run(opened(), { type: 'doc/burn/add', layer: layer({ strokes, svgPath: 'M'.repeat(MAX_SVG_PATH_LENGTH + 1) }) });

    expect(first(reread(state)).order[0]!.burns).toEqual([layer({ strokes })]);
  });
});

describe('the name of a placed field past its cap (#131)', () => {
  it('costs the field alone, and the fields beside it stay', () => {
    const beside = placed({ id: 'field-2', name: 'Signature' });
    const state = run(
      opened(),
      { type: 'doc/field/add', pageId: 'page-0', field: placed({ name: 'n'.repeat(MAX_FIELD_NAME_LENGTH + 1) }) },
      { type: 'doc/field/add', pageId: 'page-0', field: beside },
    );

    expect(first(reread(state)).order[0]!.fields).toEqual([beside]);
  });

  it('is never written by the inspector: it cuts the name to its own length first', () => {
    const wanted = 'n'.repeat(MAX_FIELD_NAME_LENGTH + 1);
    const state = run(
      opened(),
      { type: 'doc/field/add', pageId: 'page-0', field: placed() },
      { type: 'doc/field/update', id: 'field-1', patch: { name: normalizeFieldName(wanted, 'Field') } },
    );

    expect(first(reread(state)).order[0]!.fields![0]!.name).toBe(wanted.slice(0, 256));
  });
});

/** The document of a record, loose where a test puts a value the studio writes as another type. */
interface Spoiled {
  order: { markups: { text: unknown }[]; burns: { strokes: unknown }[]; fields: { name: unknown }[] }[];
  metadata: { title: unknown };
}

describe('the shape of a value the studio does not write', () => {
  it.each([
    ['a note whose body is a number', (document: Spoiled) => { document.order[0]!.markups[0]!.text = 42; }],
    ['a placed field without a name', (document: Spoiled) => { document.order[0]!.fields[0]!.name = ''; }],
    ['strokes that are not a list', (document: Spoiled) => { document.order[0]!.burns[0]!.strokes = 'M 1 2'; }],
    ['a point that is not a point', (document: Spoiled) => { document.order[0]!.burns[0]!.strokes = [[{ x: '1', y: 2 }]]; }],
    ['a property of the metadata that is null', (document: Spoiled) => { document.metadata.title = null; }],
  ])('%s still refuses the record whole', (_, spoil) => {
    const state = run(
      opened(),
      addNote,
      { type: 'doc/burn/add', layer: layer({ strokes: [[{ x: 1, y: 1 }]] }) },
      { type: 'doc/field/add', pageId: 'page-0', field: placed() },
    );
    const record = JSON.parse(JSON.stringify(keptSession(state, [], () => 'file-1')));
    spoil(record.documents[0] as Spoiled);

    expect(parseKeptSession(record)).toBeNull();
  });
});
