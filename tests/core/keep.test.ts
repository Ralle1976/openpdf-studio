import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import { EMPTY_METADATA } from '../../src/core/metadata';
import type { BurnLayer, Markup, PageEntry } from '../../src/core/types';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import {
  KEEP_WARNING,
  KEPT_TEXT,
  KEPT_VERSION,
  keptNoticeText,
  keepReason,
} from '../../src/core/keep';
import type { KeptNotice } from '../../src/core/keep';
import {
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_STROKES,
  MAX_STROKE_POINTS,
  parseKeptSession,
  sanitizeDocumentName,
} from '../../src/core/keptRecord';
import { MAX_OUTLINE_DEPTH } from '../../src/core/outline';

const markup: Markup = {
  id: 'mk-1',
  kind: 'highlight',
  rect: { x: 10, y: 10, width: 100, height: 20 },
  color: '#f2c14e',
  opacity: 0.6,
  text: '',
  author: 'Studio',
  quads: [{ x1: 10, y1: 10, x2: 110, y2: 10 }],
};

const burn: BurnLayer = {
  id: 'burn-1',
  kind: 'signature',
  pageId: 'page-0',
  rect: { x: 10, y: 10, width: 120, height: 60 },
  text: '',
  color: '#1b1f27',
  fontSize: 12,
  opacity: 1,
  angle: 0,
  strokes: [[{ x: 10, y: 10 }, { x: 40, y: 50 }]],
  author: 'Studio',
};

const entry: PageEntry = {
  id: 'page-0',
  sourceIndex: 0,
  rotation: 90,
  deleted: false,
  markups: [markup],
  burns: [burn],
};

/** A record as the studio writes it, with two documents. */
function record(): Record<string, unknown> {
  return {
    version: KEPT_VERSION,
    savedAt: 1_700_000_000_000,
    active: 0,
    export: {
      bates: { ...DEFAULT_BATES, prefix: 'INV-' },
      batesEnabled: true,
      batesScope: 'selection',
      flattenForms: true,
      watermark: { ...DEFAULT_WATERMARK, text: 'DRAFT' },
      watermarkEnabled: true,
    },
    documents: [
      {
        name: 'quarterly-report.pdf',
        sizeBytes: 2048,
        file: 'file-a',
        active: 0,
        order: [structuredClone(entry)],
        formValues: { 'invoice.recipient': 'ACME' },
        metadata: { ...EMPTY_METADATA, title: 'Q3' },
        stripMetadata: true,
      },
      {
        name: 'notes.pdf',
        sizeBytes: 512,
        file: 'file-b',
        active: 0,
        order: [{ id: 'notes-page', sourceIndex: 0, rotation: 0, deleted: true, markups: [], burns: [] }],
        formValues: {},
        metadata: { ...EMPTY_METADATA },
        stripMetadata: false,
      },
    ],
  };
}

/** The record with one value changed; `path` walks into it and `set` is applied. */
function changed(path: (string | number)[], set: (value: unknown) => unknown): unknown {
  const value = record();
  let at: Record<string, unknown> = value;
  for (const key of path.slice(0, -1)) {
    at = at[key] as Record<string, unknown>;
  }
  at[path[path.length - 1]!] = set(at[path[path.length - 1]!]);
  return value;
}

const without = () => undefined;
const to = (value: unknown) => () => value;

describe('the record of a kept session', () => {
  it('AT-T04 reads every document of a record of the version of the studio', () => {
    const parsed = parseKeptSession(record());

    expect(parsed?.version).toBe(KEPT_VERSION);
    expect(parsed?.active).toBe(0);
    expect(parsed?.documents.map((document) => document.name)).toEqual([
      'quarterly-report.pdf',
      'notes.pdf',
    ]);
    expect(parsed?.documents[0]?.order).toEqual([entry]);
    expect(parsed?.documents[0]?.formValues).toEqual({ 'invoice.recipient': 'ACME' });
    expect(parsed?.documents[0]?.file).toBe('file-a');
    expect(parsed?.export.bates.prefix).toBe('INV-');
    expect(parsed?.export.watermark.text).toBe('DRAFT');
  });

  it('AT-T50 reads the crop a record carries for a page', () => {
    const crop = { x: 72, y: 120, width: 300, height: 400 };
    const withCrop = changed(['documents', 0, 'order', 0, 'crop'], to(crop));

    expect(parseKeptSession(withCrop)?.documents[0]?.order[0]?.crop).toEqual(crop);
  });

  it('AT-T04 refuses a record of another version', () => {
    expect(parseKeptSession(changed(['version'], () => KEPT_VERSION + 1))).toBeNull();
    expect(parseKeptSession(changed(['version'], () => '1'))).toBeNull();
    expect(parseKeptSession(changed(['version'], without))).toBeNull();
    expect(parseKeptSession(null)).toBeNull();
    expect(parseKeptSession('kept')).toBeNull();
  });

  it('AT-T04 refuses a shape the studio does not know', () => {
    const page = ['documents', 0, 'order', 0];
    const refused: [string, unknown][] = [
      ['an active document beyond the list', changed(['active'], () => 2)],
      ['no active document that is not null', changed(['active'], () => 'none')],
      ['a stamp time that is no number', changed(['savedAt'], () => 'now')],
      ['no documents', changed(['documents'], () => [])],
      ['no export settings', changed(['export'], without)],
      ['a Bates prefix that is no text', changed(['export', 'bates', 'prefix'], () => 3)],
      ['a Bates corner the sheet does not have', changed(['export', 'bates', 'position'], () => 'middle')],
      ['a Bates scope that is no scope', changed(['export', 'batesScope'], () => 'odd')],
      ['a switch that is no switch', changed(['export', 'batesEnabled'], () => 'yes')],
      ['a watermark scope that is no scope', changed(['export', 'watermark', 'scope'], () => 'weekly')],
      ['a file key that is empty', changed(['documents', 0, 'file'], () => '')],
      ['a size that is negative', changed(['documents', 0, 'sizeBytes'], () => -1)],
      ['a negative page', changed(['documents', 0, 'active'], () => -1)],
      ['a page the order does not have', changed(['documents', 0, 'active'], () => 1)],
      ['a document without a page', changed(['documents', 1, 'order'], () => [])],
      ['a property that is no text', changed(['documents', 0, 'metadata', 'title'], () => 7)],
      ['a missing property', changed(['documents', 0, 'metadata', 'producer'], without)],
      ['a form value that is no text', changed(['documents', 0, 'formValues'], to({ paid: true }))],
      ['a strip flag that is no flag', changed(['documents', 0, 'stripMetadata'], () => 'no')],
      ['a page without a slot', changed(page, (value) => ({ ...(value as object), id: 3 }))],
      ['a turn that is no step of 90°', changed([...page, 'rotation'], () => 45)],
      ['a turn that is no number', changed([...page, 'rotation'], () => 'flat')],
      ['a page that is no page index', changed([...page, 'sourceIndex'], () => 1.5)],
      ['a crop that is no rectangle', changed([...page, 'crop'], () => 'wide')],
      ['a crop without a side', changed([...page, 'crop'], to({ x: 0, y: 0, width: 10 }))],
      ['marks that are no list', changed([...page, 'markups'], () => 'none')],
      ['a mark of an unknown kind', changed([...page, 'markups', 0, 'kind'], () => 'circle')],
      ['a mark without its colour', changed([...page, 'markups', 0, 'color'], without)],
      ['a quad without its second point', changed(
        [...page, 'markups', 0, 'quads', 0],
        (value) => ({ ...(value as object), x2: undefined }),
      )],
      ['ink without its strokes', changed([...page, 'burns', 0, 'strokes'], without)],
      ['a stroke point without a place', changed(
        [...page, 'burns', 0, 'strokes', 0, 0],
        (value) => ({ ...(value as object), y: undefined }),
      )],
      ['ink of an unknown kind', changed([...page, 'burns', 0, 'kind'], () => 'paint')],
      ['ink without a size', changed([...page, 'burns', 0, 'fontSize'], () => 'big')],
    ];

    for (const [what, value] of refused) {
      expect(parseKeptSession(value), what).toBeNull();
    }
  });

  it('Issue #55: refuses crafted names, remote imageDataUrl schemes, and strips unknown fields', () => {
    const invalidNames: [string, string][] = [
      ['path traversal ../', '../../escape.pdf'],
      ['exact single dot', '.'],
      ['exact double dot', '..'],
      ['backslash separator', 'dir\\escape.pdf'],
      ['NUL byte', 'safe\u0000evil.pdf'],
      ['control char', 'line\nbreak.pdf'],
      ['10,000-character name', `${'a'.repeat(10_000)}.pdf`],
    ];
    for (const [label, badName] of invalidNames) {
      expect(parseKeptSession(changed(['documents', 0, 'name'], to(badName))), label).toBeNull();
    }

    // Legitimate filenames containing consecutive dots are accepted verbatim.
    for (const legitimate of ['Vertrag..pdf', 'report...2026.pdf', 'v1..v2.pdf']) {
      expect(
        parseKeptSession(changed(['documents', 0, 'name'], to(legitimate)))?.documents[0]?.name,
        legitimate,
      ).toBe(legitimate);
    }

    // OS filenames legal on Linux/macOS (e.g. containing `\`) normalize cleanly at ingestion.
    expect(sanitizeDocumentName('Vertrag..pdf')).toBe('Vertrag..pdf');
    expect(sanitizeDocumentName('Q1\\Q2-report.pdf')).toBe('Q1_Q2-report.pdf');
    expect(sanitizeDocumentName('..')).toBe('document.pdf');
    expect(sanitizeDocumentName(`${'x'.repeat(300)}.pdf`).length).toBeLessThanOrEqual(255);

    // Remote or script imageDataUrl schemes are refused; raster data:image/ is accepted.
    const badUrls = [
      'http://evil.example/track.png',
      'https://evil.example/track.png',
      'javascript:alert(1)',
      'data:image/svg+xml,<svg onload=alert(1)>',
    ];
    for (const badUrl of badUrls) {
      expect(
        parseKeptSession(changed(['documents', 0, 'order', 0, 'burns', 0, 'imageDataUrl'], to(badUrl))),
        badUrl,
      ).toBeNull();
    }
    const validImg =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(
      parseKeptSession(changed(['documents', 0, 'order', 0, 'burns', 0, 'imageDataUrl'], to(validImg)))
        ?.documents[0]?.order[0]?.burns[0]?.imageDataUrl,
    ).toBe(validImg);

    // Oversized valid raster imageDataUrl drops only the oversized URL instead of losing the whole record.
    const oversizedImg = `data:image/png;base64,${'A'.repeat(MAX_IMAGE_DATA_URL_LENGTH + 16)}`;
    const withOversizedImg = parseKeptSession(
      changed(['documents', 0, 'order', 0, 'burns', 0, 'imageDataUrl'], to(oversizedImg)),
    );
    expect(withOversizedImg).not.toBeNull();
    expect(withOversizedImg?.documents[0]?.order[0]?.burns[0]?.imageDataUrl).toBeUndefined();

    // Long hierarchical AcroForm field names (>256 chars) round-trip cleanly without losing the record.
    const longFieldName = `topmostSubform[0].${'Section[0].'.repeat(30)}ApplicantName[0]`;
    expect(longFieldName.length).toBeGreaterThan(256);
    const withLongField = parseKeptSession(
      changed(['documents', 0, 'formValues'], to({ [longFieldName]: 'Ada' })),
    );
    expect(withLongField?.documents[0]?.formValues[longFieldName]).toBe('Ada');

    // Deeply nested outlines (> MAX_OUTLINE_DEPTH) truncate beyond the depth cap rather than failing whole.
    let deepNode: Record<string, unknown> = { id: 'o-leaf', title: 'Leaf', pageIndex: 0, children: [] };
    for (let depth = MAX_OUTLINE_DEPTH + 4; depth >= 0; depth -= 1) {
      deepNode = { id: `o-${depth}`, title: `Level ${depth}`, pageIndex: 0, children: [deepNode] };
    }
    const withDeepOutline = parseKeptSession(changed(['documents', 0, 'outline'], to([deepNode])));
    expect(withDeepOutline).not.toBeNull();
    let cursor = withDeepOutline?.documents[0]?.outline?.[0];
    let seenDepth = 0;
    while (cursor && cursor.children.length > 0) {
      seenDepth += 1;
      cursor = cursor.children[0];
    }
    expect(seenDepth).toBe(MAX_OUTLINE_DEPTH);

    // Unknown fields at top level, document level, and nested markups/burns are dropped.
    const withExtras = record();
    withExtras.injectedTop = 'evil';
    (withExtras.documents as Record<string, unknown>[])[0]!.injectedDoc = 'evil';
    const parsed = parseKeptSession(withExtras);
    expect(parsed).not.toBeNull();
    expect(parsed).not.toHaveProperty('injectedTop');
    expect(parsed?.documents[0]).not.toHaveProperty('injectedDoc');
  });
});

describe('the words of the kept work', () => {
  const notice = (patch: Partial<KeptNotice>): KeptNotice => ({
    restored: [],
    lost: [],
    unreadable: false,
    ...patch,
  });

  it('AT-T09 names the one document that was brought back', () => {
    expect(
      keptNoticeText(notice({ restored: [{ id: 'doc-1', name: 'quarterly-report.pdf' }] })),
    ).toBe('Brought back the unsaved work on quarterly-report.pdf.');
  });

  it('AT-T10 counts the documents that were brought back and names the lost one', () => {
    const restored = ['a.pdf', 'b.pdf', 'quarterly-report.pdf'].map((name, index) => ({
      id: `doc-${index}-${name}`,
      name,
    }));

    expect(keptNoticeText(notice({ restored, lost: ['notes.pdf'] }))).toBe(
      'Brought back the unsaved work on 3 documents. The work on notes.pdf could not be brought back.',
    );
    expect(keptNoticeText(notice({ restored }))).toBe(
      'Brought back the unsaved work on 3 documents.',
    );
    expect(keptNoticeText(notice({ lost: ['notes.pdf'] }))).toBe(
      'The work on notes.pdf could not be brought back.',
    );
    expect(keptNoticeText(notice({}))).toBe('');
  });

  it('says of a record that could not be read that it was left as it is', () => {
    const text = keptNoticeText(notice({ unreadable: true }));

    expect(text).toContain('could not be read');
    expect(text).toContain('left as it is');
  });

  it('AT-T12 names a reason while the keeping does not stand, and none while it stands', () => {
    expect(KEEP_WARNING).toBe('Not kept — export to save');
    expect(keepReason('blocked')).toMatch(/another tab/i);
    expect(keepReason('unavailable')).toBeTruthy();
    expect(keepReason('on')).toBeNull();
    expect(keepReason('storing')).toBeNull();
    expect(keepReason('restoring')).toBeNull();
    expect(keepReason('checking')).toBeNull();
  });

  it('AT-T30 says of kept work that it is kept in this browser', () => {
    expect(KEPT_TEXT).toBe('Kept in this browser');
  });
});

describe('the drawings and the measurements of a page (Issue #83)', () => {
  const drawing = {
    id: 'draw-1',
    kind: 'ink',
    start: { x: 10, y: 10 },
    end: { x: 40, y: 50 },
    strokes: [[{ x: 10, y: 10 }, { x: 40, y: 50 }]],
    color: '#1b1f27',
    strokeWidth: 2,
    opacity: 1,
  };
  const measurement = {
    id: 'meas-1',
    start: { x: 10, y: 10 },
    end: { x: 110, y: 10 },
    unit: 'm',
    scaleRatio: 100,
    color: '#b3261e',
  };
  const page = ['documents', 0, 'order', 0];

  /** The record with the work on its first page. */
  function worked(): Record<string, unknown> {
    return changed(page, (value) => ({
      ...(value as object),
      drawings: [structuredClone(drawing)],
      measurements: [structuredClone(measurement)],
    })) as Record<string, unknown>;
  }

  /** The worked record with one value inside the work changed. */
  function altered(path: (string | number)[], set: (value: unknown) => unknown): unknown {
    const value = worked();
    const keys = [...page, ...path];
    let at: Record<string, unknown> = value;
    for (const key of keys.slice(0, -1)) at = at[key] as Record<string, unknown>;
    at[keys[keys.length - 1]!] = set(at[keys[keys.length - 1]!]);
    return value;
  }

  it('reads the drawings and the measurements of a page back whole', () => {
    const parsed = parseKeptSession(worked())?.documents[0]?.order[0];

    expect(parsed?.drawings).toEqual([drawing]);
    expect(parsed?.measurements).toEqual([measurement]);
  });

  it('leaves a record of an older version without them', () => {
    const parsed = parseKeptSession(record())?.documents[0]?.order[0];

    expect(parsed).not.toHaveProperty('drawings');
    expect(parsed).not.toHaveProperty('measurements');
  });

  it('refuses a drawing or a measurement of a shape the studio does not know', () => {
    const refused: [string, unknown][] = [
      ['drawings that are no list', altered(['drawings'], () => 'none')],
      ['a drawing of an unknown kind', altered(['drawings', 0, 'kind'], () => 'circle')],
      ['a drawing without its strokes', altered(['drawings', 0, 'strokes'], without)],
      [
        'a drawing stroke without a place',
        altered(['drawings', 0, 'strokes', 0, 0], (value) => ({ ...(value as object), y: undefined })),
      ],
      ['a drawing without its width', altered(['drawings', 0, 'strokeWidth'], () => 'thick')],
      ['a drawing without its opacity', altered(['drawings', 0, 'opacity'], without)],
      ['a drawing without its colour', altered(['drawings', 0, 'color'], without)],
      ['measurements that are no list', altered(['measurements'], () => 'none')],
      ['a measurement of an unknown unit', altered(['measurements', 0, 'unit'], () => 'furlong')],
      ['a measurement whose scale is not positive', altered(['measurements', 0, 'scaleRatio'], () => 0)],
      ['a measurement without its colour', altered(['measurements', 0, 'color'], without)],
    ];

    for (const [what, value] of refused) {
      expect(parseKeptSession(value), what).toBeNull();
    }
  });
});

describe('the numbers a record carries into the PDF engine (Issue #86)', () => {
  const drawing = {
    id: 'draw-1',
    kind: 'ink',
    start: { x: 10, y: 10 },
    end: { x: 40, y: 50 },
    strokes: [[{ x: 10, y: 10 }, { x: 40, y: 50 }]],
    color: '#1b1f27',
    strokeWidth: 2,
    opacity: 1,
  };
  const page = ['documents', 0, 'order', 0];
  const burn = ['documents', 0, 'order', 0, 'burns', 0];

  /** The record with a drawing on its first page. */
  function worked(): Record<string, unknown> {
    return changed(page, (value) => ({
      ...(value as object),
      drawings: [structuredClone(drawing)],
    })) as Record<string, unknown>;
  }

  /** The worked record with one value inside the drawing changed. */
  function altered(path: (string | number)[], set: (value: unknown) => unknown): unknown {
    const value = worked();
    const keys = [...page, ...path];
    let at: Record<string, unknown> = value;
    for (const key of keys.slice(0, -1)) at = at[key] as Record<string, unknown>;
    at[keys[keys.length - 1]!] = set(at[keys[keys.length - 1]!]);
    return value;
  }

  const points = (count: number): { x: number; y: number }[] =>
    Array.from({ length: count }, (_, index) => ({ x: index, y: index }));

  it('refuses an opacity outside 0 … 1 and a stroke width that is not positive', () => {
    const refused: [string, unknown][] = [
      ['a drawing opacity above 1', altered(['drawings', 0, 'opacity'], () => 1.01)],
      ['a drawing opacity below 0', altered(['drawings', 0, 'opacity'], () => -0.01)],
      ['a drawing width of zero', altered(['drawings', 0, 'strokeWidth'], () => 0)],
      ['a drawing width below zero', altered(['drawings', 0, 'strokeWidth'], () => -2)],
      ['an ink opacity above 1', changed(burn, (value) => ({ ...(value as object), opacity: 5 }))],
      ['an ink opacity below 0', changed(burn, (value) => ({ ...(value as object), opacity: -1 }))],
    ];

    for (const [what, value] of refused) {
      expect(parseKeptSession(value), what).toBeNull();
    }
  });

  it('reads the values that lie inside their bounds', () => {
    const seeThrough = altered(['drawings', 0, 'opacity'], () => 0);
    expect(parseKeptSession(seeThrough)?.documents[0]?.order[0]?.drawings?.[0]?.opacity).toBe(0);

    const opaque = altered(['drawings', 0, 'opacity'], () => 1);
    expect(parseKeptSession(opaque)?.documents[0]?.order[0]?.drawings?.[0]?.opacity).toBe(1);

    const thin = altered(['drawings', 0, 'strokeWidth'], () => 1);
    expect(parseKeptSession(thin)?.documents[0]?.order[0]?.drawings?.[0]?.strokeWidth).toBe(1);

    // The watermark a user drags onto a page is the translucent ink of the studio.
    const watermark = changed(burn, (value) => ({ ...(value as object), opacity: 0.35 }));
    expect(parseKeptSession(watermark)?.documents[0]?.order[0]?.burns[0]?.opacity).toBe(0.35);
  });

  it('reads strokes past the cap of the boundary as none, and keeps the drawing and the layer (#131)', () => {
    const many = Array.from({ length: MAX_STROKES + 1 }, () => [{ x: 1, y: 1 }]);
    const strokesOf = (record: unknown, kind: 'drawings' | 'burns') =>
      parseKeptSession(record)?.documents[0]?.order[0]?.[kind]?.[0]?.strokes;

    expect(strokesOf(altered(['drawings', 0, 'strokes'], () => [points(MAX_STROKE_POINTS + 1)]), 'drawings')).toEqual([]);
    expect(strokesOf(altered(['drawings', 0, 'strokes'], () => many), 'drawings')).toEqual([]);
    expect(strokesOf(changed([...burn, 'strokes'], () => [points(MAX_STROKE_POINTS + 1)]), 'burns')).toEqual([]);

    // A stroke of the cap itself is still read.
    expect(parseKeptSession(altered(['drawings', 0, 'strokes'], () => [points(MAX_STROKE_POINTS)]))).not.toBeNull();
  });
});

describe('angles, magnitudes and signature images at the boundary (Issues #88, #89, #90)', () => {
  const page = ['documents', 0, 'order', 0];
  const burnPath = ['documents', 0, 'order', 0, 'burns', 0];
  const textEdit = {
    id: 'te-1',
    pageId: 'page-0',
    rect: { x: 40, y: 500, width: 140, height: 18 },
    sourceRect: { x: 40, y: 500, width: 140, height: 18 },
    anchor: { x: 40, y: 504 },
    text: 'Replacement',
    originalText: 'Original',
    fontSize: 12,
    color: '#1b1f27',
    bgColor: '#ffffff',
    fontFamily: 'sans',
    bold: false,
    italic: false,
    angle: 0,
  };

  // Valid 1x1 PNG and valid minimal 1x1 baseline JPEG.
  const validPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const validJpeg =
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxAA/9k=';

  it('Issue #88: refuses an angle outside -360 … 360 on a burned layer or text edit', () => {
    const refused: [string, unknown][] = [
      ['burn angle 1e308', changed([...burnPath, 'angle'], () => 1e308)],
      ['burn angle -1e308', changed([...burnPath, 'angle'], () => -1e308)],
      ['burn angle 6e307', changed([...burnPath, 'angle'], () => 6e307)],
      ['burn angle 361', changed([...burnPath, 'angle'], () => 361)],
      ['burn angle -361', changed([...burnPath, 'angle'], () => -361)],
      [
        'textEdit angle 1e308',
        changed(page, (value) => ({ ...(value as object), textEdits: [{ ...textEdit, angle: 1e308 }] })),
      ],
      [
        'textEdit angle -1e308',
        changed(page, (value) => ({ ...(value as object), textEdits: [{ ...textEdit, angle: -1e308 }] })),
      ],
    ];

    for (const [what, value] of refused) {
      expect(parseKeptSession(value), what).toBeNull();
    }

    // Angles inside -360 … 360 are still read cleanly.
    for (const goodAngle of [-360, -180, -45, 0, 90, 270, 360]) {
      expect(
        parseKeptSession(changed([...burnPath, 'angle'], () => goodAngle))?.documents[0]?.order[0]?.burns[0]
          ?.angle,
      ).toBe(goodAngle);
      expect(
        parseKeptSession(
          changed(page, (value) => ({ ...(value as object), textEdits: [{ ...textEdit, angle: goodAngle }] })),
        )?.documents[0]?.order[0]?.textEdits?.[0]?.angle,
      ).toBe(goodAngle);
    }
  });

  it('Issue #89, #127: a signature imageDataUrl that is not a valid PNG or JPEG costs the image and keeps the record', () => {
    const refused: [string, string][] = [
      ['truncated PNG signature only', 'data:image/png;base64,iVBORw0KGgo='],
      ['garbage JPEG bytes', 'data:image/jpeg;base64,AAAA'],
      ['non-base64 payload', 'data:image/png;base64,####'],
      ['truncated JPEG APP0 without SOF', 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='],
      ['empty base64 payload', 'data:image/png;base64,'],
      ['PNG with zero-width IHDR', 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAAAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='],
    ];

    for (const [what, badUrl] of refused) {
      const burn = parseKeptSession(changed([...burnPath, 'imageDataUrl'], to(badUrl)))?.documents[0]?.order[0]
        ?.burns[0];
      expect(burn, what).toBeDefined();
      expect(burn?.imageDataUrl, what).toBeUndefined();
    }

    expect(
      parseKeptSession(changed([...burnPath, 'imageDataUrl'], to(validPng)))?.documents[0]?.order[0]
        ?.burns[0]?.imageDataUrl,
    ).toBe(validPng);
    expect(
      parseKeptSession(changed([...burnPath, 'imageDataUrl'], to(validJpeg)))?.documents[0]?.order[0]
        ?.burns[0]?.imageDataUrl,
    ).toBe(validJpeg);
  });

  it('Issue #90: refuses extreme coordinates, dimensions, strokes and font sizes at the boundary', () => {
    const refused: [string, unknown][] = [
      [
        'burn rect overflowing sum',
        changed([...burnPath, 'rect'], to({ x: 1e308, y: 10, width: 1e308, height: 20 })),
      ],
      [
        'burn strokes near MAX_VALUE',
        changed([...burnPath, 'strokes'], to([[{ x: 1e308, y: 10 }, { x: 1e308, y: 50 }]])),
      ],
      ['burn fontSize 1e308', changed([...burnPath, 'fontSize'], () => 1e308)],
      ['burn fontSize 0', changed([...burnPath, 'fontSize'], () => 0)],
      ['burn fontSize negative', changed([...burnPath, 'fontSize'], () => -12)],
      ['burn strokeWidth 1e308', changed([...burnPath, 'strokeWidth'], () => 1e308)],
      ['burn strokeWidth 0', changed([...burnPath, 'strokeWidth'], () => 0)],
      [
        'textEdit fontSize 1e308',
        changed(page, (value) => ({ ...(value as object), textEdits: [{ ...textEdit, fontSize: 1e308 }] })),
      ],
      [
        'textEdit rect near MAX_VALUE',
        changed(page, (value) => ({
          ...(value as object),
          textEdits: [{ ...textEdit, rect: { x: 1e308, y: 10, width: 1e308, height: 20 } }],
        })),
      ],
    ];

    for (const [what, value] of refused) {
      expect(parseKeptSession(value), what).toBeNull();
    }
  });
});
