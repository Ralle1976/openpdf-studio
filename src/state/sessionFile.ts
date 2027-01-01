/**
 * The session as a file (§2.17).
 *
 * The workbench writes the record of the unsaved work (§2.13) and the file of
 * every document of the record into one envelope, and reads such an envelope
 * strictly: a file that does not speak the word, that carries another
 * version, wrong lengths or a record of another shape is refused before any
 * engine sees a byte of it. A document inside the session that does not open
 * is lost work, named by the bring-back.
 */
import { readSessionFile, writeSessionFile } from '../core/sessionFile';
import type { KeptDrop, KeptExport } from '../core/keep';
import { bringBackRecord } from './keepRestore';
import type { BroughtWork } from './keepRestore';
import { keptSession, unsavedDocuments } from './keepRecord';
import type { OpenedDocument } from './opening';
import type { SessionState } from './types';

/** The name a session file carries. */
const SESSION_SUFFIX = '.opsession';

/** The name of the session file, derived from a document of the session. */
export function sessionFileName(name: string): string {
  return `${name.replace(/\.pdf$/i, '')}-session${SESSION_SUFFIX}`;
}

/** What a session file brought back, with the export settings it carried. */
export type BroughtSession = BroughtWork & { settings: KeptExport; dropped: KeptDrop[] };

/** What the writer of the session hands the browser. */
export interface SavedSession {
  bytes: Uint8Array;
  name: string;
}

/**
 * The bytes of the session file, and the name it is written under.
 *
 * Every document that carries a change travels — a document the browser could
 * not keep is not left out here, because the file does not live in the
 * browser. Work kept on a sealed file travels with its file: the machine that
 * reads the session asks for the password as this one does (§4.22). Null
 * while no document carries a change and nothing waits.
 */
export async function buildSessionFile(state: SessionState): Promise<SavedSession | null> {
  const documents = unsavedDocuments(state);
  const waiting = state.waiting;
  if (documents.length === 0 && waiting.length === 0) return null;

  const keys = new Map(documents.map((doc, index) => [doc.id, `file-${index}`]));
  const carried = waiting.map((entry, index) => ({ ...entry.kept, file: `file-${documents.length + index}` }));
  const record = keptSession(state, [], (id) => keys.get(id) ?? `file-${documents.length}`, carried);
  if (!record) return null;

  const sources = [...documents.map((doc) => doc.source), ...waiting.map((entry) => entry.file)];
  const files = await Promise.all(
    sources.map(async (source, index) => ({
      key: `file-${index}`,
      bytes: new Uint8Array(await source.arrayBuffer()),
    })),
  );
  const named = documents.find((doc) => doc.id === state.activeDocId) ?? documents[0] ?? waiting[0]!.kept;
  return { bytes: writeSessionFile(record, files), name: sessionFileName(named.name) };
}

/**
 * Reads a session file and brings its documents back (§2.13).
 *
 * The refusal of a file that is no session is the reader's; a document inside
 * the session that does not open is lost work, named by the bring-back. Work
 * on a sealed file waits for the password here as it does at a start (§4.22).
 * Null when the run of the bring-back was dropped.
 */
export async function openSessionFile(
  bytes: Uint8Array,
  open: (id: string, file: File) => Promise<OpenedDocument>,
  alive: () => boolean = () => true,
): Promise<BroughtSession | null> {
  const { record, files, dropped } = readSessionFile(bytes);
  const brought = await bringBackRecord(
    record,
    {
      fetch: (key) => {
        const payload = files.get(key);
        return Promise.resolve(payload ? new Blob([payload as unknown as BlobPart]) : null);
      },
    },
    open,
    alive,
    false,
  );
  if (!brought) return null;
  return { ...brought, settings: record.export, dropped };
}
