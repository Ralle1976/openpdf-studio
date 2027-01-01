/**
 * The session file (§2.17).
 *
 * A session file carries the record of a kept session (§2.13) and the file of
 * every document of that record in one file, so the work can travel to another
 * machine. The record is the one the keeping writes; the file around it is a
 * plain envelope: the word the file speaks, its version, a header of plain
 * JSON, and the bytes of the documents behind the header, in the order the
 * header names them.
 */
import type { KeptDrop, KeptSession } from './keep';
import { readKeptSession } from './keptRecord';

/** The word a session file starts with. */
export const SESSION_MAGIC = 'OPDFSESS';

/** The version of the envelope the studio writes. An envelope of another version is not read. */
export const SESSION_VERSION = 1;

/** How many bytes the word and the version take. */
const WORD_BYTES = SESSION_MAGIC.length + 1;
/** How many bytes the length of the header takes. */
const LENGTH_BYTES = 4;
/** Where the header starts. */
const HEADER_OFFSET = WORD_BYTES + LENGTH_BYTES;

/** Why a session file is refused. */
export type SessionFileFault =
  | 'short'
  | 'word'
  | 'version'
  | 'header'
  | 'record'
  | 'files';

/** The refusal of a file that does not carry a session the studio wrote. */
export class SessionFileError extends Error {
  readonly fault: SessionFileFault;

  constructor(fault: SessionFileFault) {
    super(`The session file was refused: ${fault}`);
    this.name = 'SessionFileError';
    this.fault = fault;
  }
}

/** One file of the envelope, as the writer is handed it. */
export interface SessionFileEntry {
  key: string;
  bytes: Uint8Array;
}

/** What a session file holds, read back whole. */
export interface SessionFile {
  record: KeptSession;
  /** The file of each key the record's documents name. */
  files: Map<string, Uint8Array>;
  /** What the boundary of the record could not keep (§2.13). */
  dropped: KeptDrop[];
}

/** One file of the envelope, as the header names it. */
interface ListedFile {
  key: string;
  length: number;
}

/**
 * Writes the record and the files into one envelope.
 *
 * The writer refuses a record of no documents: a file that carries no work
 * must not be written, and a reader would refuse it anyway.
 */
export function writeSessionFile(
  record: KeptSession,
  files: readonly SessionFileEntry[],
): Uint8Array {
  if (record.documents.length === 0) throw new SessionFileError('record');

  const listed: ListedFile[] = files.map(({ key, bytes }) => ({ key, length: bytes.byteLength }));
  const header = new TextEncoder().encode(JSON.stringify({ record, files: listed }));
  const payload = files.reduce((sum, file) => sum + file.bytes.byteLength, 0);

  const out = new Uint8Array(HEADER_OFFSET + header.byteLength + payload);
  for (let index = 0; index < SESSION_MAGIC.length; index += 1) {
    out[index] = SESSION_MAGIC.charCodeAt(index);
  }
  out[SESSION_MAGIC.length] = SESSION_VERSION;
  new DataView(out.buffer).setUint32(SESSION_MAGIC.length + 1, header.byteLength, false);
  out.set(header, HEADER_OFFSET);

  let at = HEADER_OFFSET + header.byteLength;
  for (const file of files) {
    out.set(file.bytes, at);
    at += file.bytes.byteLength;
  }
  return out;
}

/**
 * Whether a file speaks for a session: the word decides, not the name.
 *
 * A PDF starts with `%PDF`, so the word cannot stand in front of one; a file
 * that carries the word and is refused later is named as the session it
 * claims to be, not as the PDF it is not.
 */
export function speaksSession(bytes: Uint8Array): boolean {
  if (bytes.byteLength < SESSION_MAGIC.length) return false;
  for (let index = 0; index < SESSION_MAGIC.length; index += 1) {
    if (bytes[index] !== SESSION_MAGIC.charCodeAt(index)) return false;
  }
  return true;
}

/**
 * Reads an envelope whole: the record, and the file of every key it names.
 *
 * A file that is short, that does not speak the word, that speaks another
 * version, whose header does not fit, whose record is of another shape, or
 * whose files run past the end of the file is refused before any engine sees
 * a byte of it.
 */
export function readSessionFile(bytes: Uint8Array): SessionFile {
  if (bytes.byteLength < HEADER_OFFSET) throw new SessionFileError('short');
  if (!speaksSession(bytes)) throw new SessionFileError('word');
  if (bytes[SESSION_MAGIC.length] !== SESSION_VERSION) throw new SessionFileError('version');

  const headerLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
    SESSION_MAGIC.length + 1,
    false,
  );
  if (headerLength > bytes.byteLength - HEADER_OFFSET) throw new SessionFileError('header');

  let header: unknown;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(HEADER_OFFSET, HEADER_OFFSET + headerLength)));
  } catch {
    throw new SessionFileError('header');
  }
  if (typeof header !== 'object' || header === null || Array.isArray(header)) {
    throw new SessionFileError('header');
  }

  const read = readKeptSession((header as { record?: unknown }).record);
  const record = read.session;
  if (!record) throw new SessionFileError('record');

  const listed = (header as { files?: unknown }).files;
  if (!Array.isArray(listed)) throw new SessionFileError('header');
  const seen = new Set<string>();
  let payload = 0;
  for (const entry of listed) {
    if (typeof entry !== 'object' || entry === null) throw new SessionFileError('header');
    const { key, length } = entry as { key?: unknown; length?: unknown };
    if (typeof key !== 'string' || key.length === 0) throw new SessionFileError('header');
    if (typeof length !== 'number' || !Number.isInteger(length) || length < 0) {
      throw new SessionFileError('header');
    }
    if (seen.has(key)) throw new SessionFileError('header');
    seen.add(key);
    payload += length;
  }
  const start = HEADER_OFFSET + headerLength;
  if (payload > bytes.byteLength - start) throw new SessionFileError('files');

  // Bind the record's document file references to the envelope's file list:
  // every document must reference a listed file, and no two documents may share one.
  const referenced = new Set<string>();
  for (const doc of record.documents) {
    if (!seen.has(doc.file) || referenced.has(doc.file)) {
      throw new SessionFileError('files');
    }
    referenced.add(doc.file);
  }

  const files = new Map<string, Uint8Array>();
  let at = start;
  for (const { key, length } of listed as ListedFile[]) {
    files.set(key, bytes.subarray(at, at + length));
    at += length;
  }
  return { record, files, dropped: read.dropped };
}
