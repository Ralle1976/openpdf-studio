/**
 * Bringing the kept work back (§2.13).
 *
 * Every document of the record is opened from its stored file and laid over
 * with the work it carried. A file that is not whole, or does not open, is
 * lost work: it is named, and nothing is put in its place. A file that opens
 * with its password and no other way is neither: its work waits for the word
 * (§4.22).
 */
import type { KeptDocument, KeptDrop, KeptSession } from '../core/keep';
import { readKeptSession } from '../core/keptRecord';
import { PdfError } from '../pdf/document';
import { keptOnOpened } from './keepRecord';
import { nextDocumentId } from './opening';
import type { OpenedDocument } from './opening';
import type { DocumentState, SealedWork } from './types';

/**
 * The record of the slot, and what the boundary could not keep of it.
 *
 * A value past its cap costs that value and never the record (§2.13): the
 * work of every other field, layer and document is brought back, and the
 * kinds that did not come back are named to the user.
 */
export function recordOfSlot(stored: unknown): { record: KeptSession | null; dropped: KeptDrop[] } {
  if (stored === null) return { record: null, dropped: [] };
  const read = readKeptSession(stored);
  return { record: read.session, dropped: read.dropped };
}

/**
 * Where the files of a record are read from: the slot of the browser for the
 * kept work (§2.13), the envelope of a session file for the work of another
 * machine (§2.17). The reader asks by the key the record names.
 */
export interface RecordFiles {
  fetch(key: string): Promise<Blob | null>;
}

export interface BroughtWork {
  docs: DocumentState[];
  /** The stored file of each brought document, as `[document id, key]`. */
  files: [string, string][];
  activeId: string | null;
  lost: string[];
  /** The work kept on a sealed file: it waits for the password, and is not lost work (§4.22). */
  sealed: SealedWork[];
}

/** Null when the keeper was stopped meanwhile: the work of that run is dropped. */
export async function bringBackRecord(
  record: KeptSession,
  slot: RecordFiles,
  open: (id: string, file: File) => Promise<OpenedDocument>,
  alive: () => boolean,
  /** Whether the files stand in the slot of this browser, where every record keeps naming waiting work. */
  inSlot: boolean,
): Promise<BroughtWork | null> {
  const docs: DocumentState[] = [];
  const files: [string, string][] = [];
  const lost: string[] = [];
  const sealed: SealedWork[] = [];
  let activeId: string | null = null;

  const active = record.active === null ? undefined : record.documents[record.active];
  for (const kept of record.documents) {
    const opened = await openKept(kept, slot, open);
    if (!alive()) return null;
    if (opened.kind === 'sealed') {
      sealed.push({ kept, file: opened.file, inSlot });
      continue;
    }
    if (opened.kind === 'lost') {
      lost.push(kept.name);
      continue;
    }
    docs.push(opened.doc);
    files.push([opened.doc.id, kept.file]);
    if (kept === active) activeId = opened.doc.id;
  }
  return { docs, files, activeId, lost, sealed };
}

/** What the opening of a stored file came to. */
type Opened =
  | { kind: 'open'; doc: DocumentState }
  /** The file opens with its password and no other way: its work waits for the word (§4.22). */
  | { kind: 'sealed'; file: File }
  /** The copy is not the file, or the file does not open. */
  | { kind: 'lost' };

const LOST: Opened = { kind: 'lost' };

async function openKept(
  kept: KeptDocument,
  slot: RecordFiles,
  open: (id: string, file: File) => Promise<OpenedDocument>,
): Promise<Opened> {
  let file: File | null = null;
  try {
    const stored = await slot.fetch(kept.file);
    // A copy that is not the whole file would open as a damaged document.
    if (!stored || stored.size !== kept.sizeBytes) return LOST;
    file = new File([stored], kept.name, { type: 'application/pdf' });
    const doc = keptOnOpened(await open(nextDocumentId(kept.name), file), kept);
    return doc ? { kind: 'open', doc } : LOST;
  } catch (error) {
    // A file that asks for its password is no refusal: its work waits for the word.
    if (file && error instanceof PdfError && (error.code === 'password-required' || error.code === 'password-wrong')) {
      return { kind: 'sealed', file };
    }
    // Anything else that keeps the file from opening is lost work; the notice says so.
    return LOST;
  }
}
