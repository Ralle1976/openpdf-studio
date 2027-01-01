/**
 * The envelope of the session file (§2.17): written whole, read strictly.
 */
import { describe, expect, it } from 'vitest';

import { DEFAULT_BATES } from '../../src/core/bates';
import type { DrawingMark } from '../../src/core/drawing';
import { MAX_PAGES } from '../../src/core/keptParse';
import type { DistanceMeasurement } from '../../src/core/measure';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import type { KeptSession } from '../../src/core/keep';
import {
  readSessionFile,
  SESSION_MAGIC,
  SESSION_VERSION,
  SessionFileError,
  speaksSession,
  writeSessionFile,
} from '../../src/core/sessionFile';
import type { SessionFileFault } from '../../src/core/sessionFile';

const PAGE = { id: 'page-0', sourceIndex: 0, rotation: 0, deleted: false, markups: [], burns: [] };
const METADATA = { title: '', author: '', subject: '', keywords: '', creator: '', producer: '' };

/** A record the studio could have written: one document, two pages. */
function aRecord(): KeptSession {
  return {
    version: 1,
    savedAt: 1,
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
        name: 'a.pdf',
        sizeBytes: 13,
        file: 'file-0',
        active: 0,
        order: [PAGE, { ...PAGE, id: 'page-1', sourceIndex: 1 }],
        formValues: {},
        metadata: { ...METADATA },
        stripMetadata: false,
      },
    ],
  };
}

/** The file of a document, as the envelope hands it to the reader. */
function aFile(word = '%PDF-1.7 doc'): Uint8Array {
  return new TextEncoder().encode(word);
}

/** An envelope built by hand, for the refusals the writer never writes. */
function anEnvelope(
  header: { record: unknown; files?: unknown },
  payloads: Uint8Array[] = [],
): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify(header));
  const payload = payloads.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(13 + head.byteLength + payload);
  for (let index = 0; index < SESSION_MAGIC.length; index += 1) {
    out[index] = SESSION_MAGIC.charCodeAt(index);
  }
  out[8] = SESSION_VERSION;
  new DataView(out.buffer).setUint32(9, head.byteLength, false);
  out.set(head, 13);
  let at = 13 + head.byteLength;
  for (const part of payloads) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

describe('the envelope of the session file', () => {
  it('AT-T45 writes the word, the version, the record and the files, and reads them back whole', () => {
    const record = aRecord();
    const one = aFile('%PDF-1.7 one');
    const two = aFile('%PDF-1.7 two');
    const bytes = writeSessionFile(record, [
      { key: 'file-0', bytes: one },
      { key: 'file-1', bytes: two },
    ]);

    expect(speaksSession(bytes)).toBe(true);
    expect(speaksSession(new TextEncoder().encode('%PDF-1.7'))).toBe(false);
    const read = readSessionFile(bytes);
    expect(read.record).toEqual(record);
    expect(read.files.get('file-0')).toEqual(one);
    expect(read.files.get('file-1')).toEqual(two);
  });

  it('Issue #83: carries the drawings and the measurements of a page through the envelope', () => {
    const drawing: DrawingMark = {
      id: 'draw-1',
      kind: 'ellipse',
      start: { x: 10, y: 10 },
      end: { x: 90, y: 60 },
      strokes: [],
      color: '#1b1f27',
      strokeWidth: 4,
      opacity: 1,
    };
    const measurement: DistanceMeasurement = {
      id: 'meas-1',
      start: { x: 10, y: 10 },
      end: { x: 110, y: 10 },
      unit: 'cm',
      scaleRatio: 50,
      color: '#b3261e',
    };
    const record = aRecord();
    record.documents[0]!.order[0] = { ...PAGE, drawings: [drawing], measurements: [measurement] };

    const read = readSessionFile(writeSessionFile(record, [{ key: 'file-0', bytes: aFile() }]));

    expect(read.record.documents[0]!.order[0]!.drawings).toEqual([drawing]);
    expect(read.record.documents[0]!.order[0]!.measurements).toEqual([measurement]);
  });
});


/** Reads a file and expects the refusal it was built to ask for. */
function refuses(bytes: Uint8Array, wanted: SessionFileFault): void {
  let seen: SessionFileFault | null = null;
  try {
    readSessionFile(bytes);
  } catch (error) {
    seen = error instanceof SessionFileError ? error.fault : null;
  }
  expect(seen, `wanted the refusal ${wanted}`).toBe(wanted);
}

describe('a file that is not a session the studio wrote', () => {
  const record = aRecord();
  const files = [{ key: 'file-0', bytes: aFile() }];

  it('AT-T46 refuses a file that is too short to speak the word', () => {
    refuses(new Uint8Array(12), 'short');
  });

  it('AT-T46 refuses a file that does not speak the word, or speaks another version', () => {
    const whole = writeSessionFile(record, files);
    const word = whole.slice();
    word[0] = 88;
    refuses(word, 'word');
    const version = whole.slice();
    version[8] = 2;
    refuses(version, 'version');
  });

  it('AT-T46 refuses a header that lies about its length or is no JSON of a header', () => {
    const whole = writeSessionFile(record, files);
    const long = whole.slice();
    new DataView(long.buffer).setUint32(9, 4294967295, false);
    refuses(long, 'header');
    const garbage = anEnvelope({
      record: record as unknown,
      files: files.map(({ key, bytes }) => ({ key, length: bytes.byteLength })),
    });
    // The envelope's bytes are the JSON of a string, not of a header.
    const lying = new Uint8Array(garbage.byteLength);
    lying.set(garbage.subarray(0, 13), 0);
    new DataView(lying.buffer).setUint32(9, 3, false);
    lying.set(new TextEncoder().encode('"x"'), 13);
    refuses(lying, 'header');
  });

  it('AT-T46 refuses a record of another shape, and the writer refuses an empty record', () => {
    const shapeless = anEnvelope({ record: { version: 99, documents: [] } });
    refuses(shapeless, 'record');
    // A file that carries no work is not written, and a reader would refuse it anyway.
    expect(() => writeSessionFile({ ...record, documents: [] }, files)).toThrow(SessionFileError);
  });

  it('AT-T65 refuses a record with more pages than a document keeps, by name', () => {
    // Every page of it is one the studio could have kept: only the count is wrong.
    const note = { id: 'note-1', kind: 'note', rect: { x: 10, y: 10, width: 120, height: 60 }, color: '#ffd54a', opacity: 1, text: 'Read this', author: '', quads: [] };
    const hostile = {
      ...record,
      documents: [
        { ...record.documents[0]!, order: Array.from({ length: MAX_PAGES + 1 }, () => ({ ...PAGE, markups: [note] })) },
      ],
    };
    const oversized = anEnvelope({
      record: hostile,
      files: files.map(({ key, bytes }) => ({ key, length: bytes.byteLength })),
    });

    refuses(oversized, 'record');
  });


  it('AT-T46 refuses files that name a key twice, or run past the end of the file', () => {
    const listed = [{ key: 'file-0', length: 13 }, { key: 'file-0', length: 13 }];
    const twice = anEnvelope(
      { record: aRecord() as unknown, files: listed },
      [aFile(), aFile()],
    );
    refuses(twice, 'header');

    const beyond = anEnvelope(
      { record: aRecord() as unknown, files: [{ key: 'file-0', length: 999 }] },
      [],
    );
    refuses(beyond, 'files');
  });

  it('Issue #62: binds record document keys to envelope files (refuses missing or duplicated file keys)', () => {
    // 1) Record names a file key the envelope does not carry.
    const missingKeyRecord = aRecord();
    missingKeyRecord.documents[0]!.file = 'file-missing';
    const missingKeyEnvelope = anEnvelope(
      { record: missingKeyRecord as unknown, files: [{ key: 'file-0', length: 12 }] },
      [aFile('%PDF-1.7 one')],
    );
    refuses(missingKeyEnvelope, 'files');

    // 2) Record names the same file key for two different documents.
    const dupKeyRecord = aRecord();
    dupKeyRecord.documents.push({
      ...dupKeyRecord.documents[0]!,
      name: 'b.pdf',
      file: 'file-0',
    });
    const dupKeyEnvelope = anEnvelope(
      { record: dupKeyRecord as unknown, files: [{ key: 'file-0', length: 12 }] },
      [aFile('%PDF-1.7 one')],
    );
    refuses(dupKeyEnvelope, 'files');

    // 3) Record names distinct keys each carried once in the envelope.
    const twoDocRecord = aRecord();
    const one = aFile('%PDF-1.7 first');
    const two = aFile('%PDF-1.7 second');
    twoDocRecord.documents[0]!.sizeBytes = one.byteLength;
    twoDocRecord.documents.push({
      ...twoDocRecord.documents[0]!,
      name: 'b.pdf',
      file: 'file-1',
      sizeBytes: two.byteLength,
    });
    const validBytes = writeSessionFile(twoDocRecord, [
      { key: 'file-0', bytes: one },
      { key: 'file-1', bytes: two },
    ]);
    const parsed = readSessionFile(validBytes);
    expect(parsed.record.documents.map((d) => d.file)).toEqual(['file-0', 'file-1']);
    expect(parsed.files.get('file-0')).toEqual(one);
    expect(parsed.files.get('file-1')).toEqual(two);
  });
});
