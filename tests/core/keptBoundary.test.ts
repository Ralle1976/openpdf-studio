/**
 * The boundary of a kept record (§2.13): what it reads, what it trims and what
 * it names — the ink of a layer past its cap (#141, #142), the title of a
 * bookmark (#143) and the values the boundary had to leave out.
 */
import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import { DEFAULT_HEADER_FOOTER } from '../../src/core/headerFooter';
import { KEPT_VERSION, keptNoticeText } from '../../src/core/keep';
import type { KeptNotice } from '../../src/core/keep';
import {
  MAX_FIELD_NAME_LENGTH,
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_STROKES,
  MAX_STROKE_POINTS,
  MAX_SVG_PATH_LENGTH,
  MAX_TEXT_LENGTH,
  readKeptSession,
} from '../../src/core/keptRecord';
import { EMPTY_METADATA } from '../../src/core/metadata';
import { UNTITLED_BOOKMARK } from '../../src/core/outline';
import type { BurnLayer, PageEntry } from '../../src/core/types';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';

const WEBP = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==';

const layer = (patch: Partial<BurnLayer> = {}): BurnLayer => ({
  id: 'burn-1',
  kind: 'signature',
  pageId: 'page-0',
  rect: { x: 10, y: 10, width: 120, height: 60 },
  text: '',
  color: '#1b1f27',
  fontSize: 12,
  opacity: 1,
  angle: 0,
  strokes: [],
  author: '',
  ...patch,
});

const entry = (patch: Partial<PageEntry> = {}): PageEntry => ({
  id: 'page-0',
  sourceIndex: 0,
  rotation: 0,
  deleted: false,
  markups: [],
  burns: [layer()],
  ...patch,
});

/** A record of the studio, with the one page the case is about. */
function record(page: PageEntry, document: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: KEPT_VERSION,
    savedAt: 1_700_000_000_000,
    active: 0,
    export: {
      bates: { ...DEFAULT_BATES },
      batesEnabled: false,
      batesScope: 'all',
      flattenForms: false,
      watermark: { ...DEFAULT_WATERMARK },
      watermarkEnabled: false,
    },
    documents: [
      {
        name: 'signed.pdf',
        sizeBytes: 2048,
        file: 'file-a',
        active: 0,
        order: [page],
        formValues: { 'invoice.recipient': 'ACME' },
        metadata: { ...EMPTY_METADATA },
        stripMetadata: false,
        ...document,
      },
    ],
  };
}

/** Points of a stroke, each one counting how often it is read. */
function countedPoints(count: number): { points: { x: number; y: number }[]; reads: () => number } {
  let reads = 0;
  const point = {
    get x() {
      reads += 1;
      return 1;
    },
    get y() {
      reads += 1;
      return 1;
    },
  };
  return {
    points: Array.from({ length: count }, () => point) as unknown as { x: number; y: number }[],
    reads: () => reads,
  };
}

describe('AT-T66: the cap of the strokes bounds the read, not only the result (#141)', () => {
  it('reads no point of a stroke past the cap', () => {
    const counted = countedPoints(MAX_STROKE_POINTS + 1);

    const read = readKeptSession(record(entry({ burns: [layer({ strokes: [counted.points] })] })));

    // The layer keeps its place without its strokes, and the points of the
    // stroke were never looked at: a million points must not cost a million
    // objects before they are thrown away.
    expect(read.session?.documents[0]!.order[0]!.burns[0]!.strokes).toEqual([]);
    expect(counted.reads()).toBe(0);
  });

  it('reads no stroke of a layer past the cap', () => {
    const counted = countedPoints(2);
    const strokes = Array.from({ length: MAX_STROKES + 1 }, () => counted.points);

    const read = readKeptSession(record(entry({ burns: [layer({ strokes })] })));

    expect(read.session?.documents[0]!.order[0]!.burns[0]!.strokes).toEqual([]);
    expect(counted.reads()).toBe(0);
  });

  it('reads the points of a stroke at its cap', () => {
    const counted = countedPoints(MAX_STROKE_POINTS);

    const read = readKeptSession(record(entry({ burns: [layer({ strokes: [counted.points] })] })));

    expect(read.session?.documents[0]!.order[0]!.burns[0]!.strokes).toHaveLength(1);
    expect(counted.reads()).toBeGreaterThan(0);
  });
});

describe('AT-T67: the title of a bookmark is trimmed as the reader of a file trims it (#143)', () => {
  it.each([
    ['   ', UNTITLED_BOOKMARK],
    [' Chapter ', 'Chapter'],
    ['Chapter', 'Chapter'],
    ['', UNTITLED_BOOKMARK],
  ])('reads the title %j as %j', (title, expected) => {
    const read = readKeptSession(
      record(entry(), {
        outline: [{ id: 'o1', title, pageIndex: 0, children: [] }],
      }),
    );

    expect(read.session?.documents[0]!.outline).toEqual([
      { id: 'o1', title: expected, pageIndex: 0, children: [] },
    ]);
  });
});

describe('what the boundary could not keep is named (#142)', () => {
  it('names the ink of a layer past its cap', () => {
    const read = readKeptSession(
      record(entry({ burns: [layer({ strokes: [Array.from({ length: MAX_STROKE_POINTS + 1 }, () => ({ x: 1, y: 1 }))] })] })),
    );

    expect(read.session).not.toBeNull();
    expect(read.dropped).toContain('ink');
  });

  it('names the image of a layer that cannot be kept', () => {
    const read = readKeptSession(record(entry({ burns: [layer({ imageDataUrl: WEBP })] })));

    // A raster the vault takes is kept: the export embeds it or names it.
    expect(read.session?.documents[0]!.order[0]!.burns[0]!.imageDataUrl).toBe(WEBP);
    expect(read.dropped).not.toContain('image');
  });

  it('names the image of a layer whose PNG does not decode', () => {
    const read = readKeptSession(
      record(entry({ burns: [layer({ imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' })] })),
    );

    expect(read.session?.documents[0]!.order[0]!.burns[0]!.imageDataUrl).toBeUndefined();
    expect(read.dropped).toContain('image');
  });

  it('names a text past its cap', () => {
    const read = readKeptSession(
      record(entry(), { metadata: { ...EMPTY_METADATA, title: 'x'.repeat(MAX_TEXT_LENGTH + 1) } }),
    );

    expect(read.session?.documents[0]!.metadata.title).toBe('');
    expect(read.dropped).toContain('text');
  });

  it('says the same thing every time: the kinds come in one order', () => {
    const read = readKeptSession(
      record(entry({ burns: [layer({ strokes: [Array.from({ length: MAX_STROKE_POINTS + 1 }, () => ({ x: 1, y: 1 }))] })] })),
    );

    expect(read.dropped).toEqual(['ink']);
  });
});

describe('every path that leaves something out names it (#156)', () => {
  it('names the entry of the tab order it leaves out, and keeps the rest', () => {
    const read = readKeptSession(
      record(entry(), { formTabOrder: ['invoice.recipient', 'Line\nBreak', 'terms'] }),
    );

    expect(read.session?.documents[0]!.formTabOrder).toEqual(['invoice.recipient', 'terms']);
    expect(read.dropped).toContain('text');
  });

  it('names the image of a layer past the cap of the vault', () => {
    const read = readKeptSession(
      record(entry({ burns: [layer({ imageDataUrl: `data:image/png;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH)}` })] })),
    );

    expect(read.session?.documents[0]!.order[0]!.burns[0]!.imageDataUrl).toBeUndefined();
    expect(read.dropped).toContain('image');
  });

  it('names the value of a form field past its cap, and keeps the one beside it', () => {
    const read = readKeptSession(
      record(entry(), { formValues: { 'invoice.recipient': 'ACME', terms: 'x'.repeat(MAX_TEXT_LENGTH + 1) } }),
    );

    expect(read.session?.documents[0]!.formValues).toEqual({ 'invoice.recipient': 'ACME' });
    expect(read.dropped).toContain('text');
  });

  it('names a placed field whose name is past its cap, and keeps the one beside it', () => {
    const field = { id: 'f-1', kind: 'text' as const, name: 'invoice.recipient', options: [], rect: { x: 10, y: 10, width: 100, height: 20 } };
    const read = readKeptSession(
      record(entry({ fields: [field, { ...field, id: 'f-2', name: 'x'.repeat(MAX_FIELD_NAME_LENGTH + 1) }] })),
    );

    expect(read.session?.documents[0]!.order[0]!.fields?.map((one) => one.id)).toEqual(['f-1']);
    expect(read.dropped).toContain('text');
  });

  it('names the path of a layer past its cap; the layer keeps its strokes', () => {
    const read = readKeptSession(
      record(entry({ burns: [layer({ strokes: [[{ x: 1, y: 1 }]], svgPath: 'x'.repeat(MAX_SVG_PATH_LENGTH + 1) })] })),
    );

    expect(read.session?.documents[0]!.order[0]!.burns[0]!.svgPath).toBeUndefined();
    expect(read.session?.documents[0]!.order[0]!.burns[0]!.strokes).toEqual([[{ x: 1, y: 1 }]]);
    expect(read.dropped).toContain('text');
  });
});

describe('the shape of a value the studio does not write is still refused', () => {
  it.each([
    ['the colour of the numbering', { bates: { ...DEFAULT_BATES, color: '' } }],
    ['the colour of the watermark', { watermark: { ...DEFAULT_WATERMARK, color: '' } }],
    ['the colour of the header and footer', { headerFooter: { ...DEFAULT_HEADER_FOOTER, color: '' } }],
  ])('%s', (_what, settings) => {
    const value = record(entry());
    (value.export as Record<string, unknown>) = { ...(value.export as object), ...settings };

    expect(readKeptSession(value).session).toBeNull();
  });
});

describe('the notice names what the boundary could not keep', () => {
  it.each([
    ['ink', 'The ink of a layer past its cap was not kept'],
    ['image', 'The image of a layer could not be kept'],
    ['text', 'A text was not kept'],
  ] as const)('says what the %s of the record cost', (kind, phrase) => {
    const notice: KeptNotice = { restored: [], lost: [], unreadable: false, dropped: [kind] };

    expect(keptNoticeText(notice)).toContain(phrase);
  });

  it('says nothing about a record that came back whole', () => {
    const notice: KeptNotice = { restored: [], lost: [], unreadable: false, dropped: [] };

    expect(keptNoticeText(notice)).toBe('');
  });
});
