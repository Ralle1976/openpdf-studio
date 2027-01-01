/**
 * Kept work (§2.13, §4.19, v0.5).
 *
 * A document that carries a change is kept in the browser profile, so that a
 * reload does not cost the work. The record of a kept session is plain data:
 * what it holds and the words of the workbench about it live here. The reading
 * of a record lives in `keptRecord`.
 */
import type { BatesConfig, BatesScope } from './bates';
import type { FormValues } from './acroform';
import type { HeaderFooterConfig } from './headerFooter';
import type { PdfMetadata } from './metadata';
import type { OutlineEntry } from './outline';
import type { PageEntry } from './types';
import type { WatermarkConfig } from './watermark';

/** The version of the record the studio writes. A record of another version is not read. */
export const KEPT_VERSION = 1;

/** Changes that follow a write within this time are written together. */
export const KEEP_QUIET_MS = 400;

/** A first write of a file that is still open after this time shows as *storing*. */
export const KEEP_SLOW_MS = 250;

/** What the record holds of one changed document. */
export interface KeptDocument {
  name: string;
  sizeBytes: number;
  /** Key of the original file in the slot. */
  file: string;
  /** Position of the page the user was on, inside `order`. */
  active: number;
  order: PageEntry[];
  formValues: FormValues;
  formTabOrder?: string[];
  metadata: PdfMetadata;
  stripMetadata: boolean;
  outline?: OutlineEntry[];
}

/** The export settings of a session, as the record carries them. */
export interface KeptExport {
  bates: BatesConfig;
  batesEnabled: boolean;
  batesScope: BatesScope;
  flattenForms: boolean;
  watermark: WatermarkConfig;
  watermarkEnabled: boolean;
  headerFooter?: HeaderFooterConfig;
}

export interface KeptSession {
  version: typeof KEPT_VERSION;
  /** Milliseconds since the epoch. */
  savedAt: number;
  /** Index into `documents` of the active document; null when none of them is. */
  active: number | null;
  export: KeptExport;
  /** The changed documents, in load order. */
  documents: KeptDocument[];
}

export type KeepStatus =
  /** The start; nothing is known yet about the slot. */
  | 'checking'
  /** A kept record is being brought back. */
  | 'restoring'
  /** The work is kept, or there is nothing to keep. */
  | 'on'
  /** The first write of a file is still open. */
  | 'storing'
  /** Another tab holds the slot. */
  | 'blocked'
  /** The user turned the keeping off; nothing is written. */
  | 'off'
  /** The browser cannot keep the work: no storage, no lock, a failed write. */
  | 'unavailable';

export interface KeepState {
  status: KeepStatus;
  /** Documents the browser has no room for, or whose file can no longer be read. */
  unkept: string[];
}

/**
 * What the boundary of a record could not keep (§2.13).
 *
 * A value past its cap costs that value and never the record. The user is told
 * what did not come back: the ink of a layer, the image of a layer, or a text.
 */
export type KeptDrop = 'ink' | 'image' | 'text';

/** The kinds of loss of the boundary, in the order they are named in. */
export const KEPT_DROPS: readonly KeptDrop[] = ['ink', 'image', 'text'];

/** What the last start brought back, or could not. */
export interface KeptNotice {
  restored: { id: string; name: string }[];
  lost: string[];
  /** A record the studio could not read; it is left as it is. */
  unreadable: boolean;
  /** What the boundary could not keep, named so that the user learns of it. */
  dropped?: KeptDrop[];
}

export const KEEP_WARNING = 'Not kept — export to save';
export const KEPT_TEXT = 'Kept in this browser';

/**
 * The words the keeping is spoken in.
 *
 * The sentences are the words of the specification (§4.19, §4.20); a name of
 * a document stands inside a sentence, and where it stands is the word of the
 * language the workbench speaks.
 */
export interface KeepWords {
  /** The reading while the keeping stands. */
  kept: string;
  /** The reading while it does not. */
  notKept: string;
  /** Why the keeping does not stand, per status that can say so. */
  blocked: string;
  off: string;
  unavailable: string;
  /** The sentence over a document the browser had no room for. */
  couldNotKeep(name: string): string;
}

/** The words the workbench was written in. */
export const ENGLISH_KEEP_WORDS: KeepWords = {
  kept: KEPT_TEXT,
  notKept: KEEP_WARNING,
  blocked: 'Another tab of this site holds the kept work.',
  off: 'Nothing is kept in this browser, and a reload or a closed tab loses the unsaved work.',
  unavailable: 'This browser cannot keep the unsaved work.',
  couldNotKeep: (name) => `This browser could not keep ${name}.`,
};

/**
 * The words a notice of the kept work is written in.
 *
 * A sentence names the documents the notice speaks of, and a name stands
 * inside the sentence in every language differently.
 */
export interface NoticeWords {
  /** The sentence over one document that was brought back. */
  broughtOne(name: string): string;
  /** The sentence over the documents that were brought back, counted. */
  broughtMany(count: number): string;
  /** The sentence over the documents that could not be brought back. */
  lost(names: string): string;
  /** The sentence over a record that could not be read. */
  unreadable: string;
  /** The sentence over work kept on sealed files, waiting in this browser for the password (§4.22). */
  waitingHere(names: string): string;
  /** The sentence over work kept on sealed files, standing in a session file for the password (§4.22). */
  waitingInFile(names: string): string;
  /** The sentence over the ink of a layer the boundary could not keep. */
  droppedInk: string;
  /** The sentence over the image of a layer the boundary could not keep. */
  droppedImage: string;
  /** The sentence over a text the boundary could not keep. */
  droppedText: string;
}

/** The words the workbench was written in. */
export const ENGLISH_NOTICE_WORDS: NoticeWords = {
  broughtOne: (name) => `Brought back the unsaved work on ${name}.`,
  broughtMany: (count) => `Brought back the unsaved work on ${count} documents.`,
  lost: (names) => `The work on ${names} could not be brought back.`,
  unreadable: 'The work kept from the last session could not be read. It was left as it is.',
  waitingHere: (names) => `The work on ${names} is still kept in this browser: it comes back with the password.`,
  waitingInFile: (names) =>
    `The work on ${names} is still in the session file: open the file again and enter the password.`,
  droppedInk: 'The ink of a layer past its cap was not kept: the layer stands without it.',
  droppedImage: 'The image of a layer could not be kept: the layer stands without it.',
  droppedText: 'A text was not kept: it is read as empty or left out.',
};

/** The reason of the warning; null while the keeping stands. */
export function keepReason(status: KeepStatus, words: KeepWords = ENGLISH_KEEP_WORDS): string | null {
  if (status === 'blocked') return words.blocked;
  if (status === 'off') return words.off;
  if (status === 'unavailable') return words.unavailable;
  return null;
}

export function keptNoticeText(notice: KeptNotice, words: NoticeWords = ENGLISH_NOTICE_WORDS): string {
  if (notice.unreadable) return words.unreadable;

  const { restored, lost } = notice;
  const brought =
    restored.length === 1
      ? words.broughtOne(restored[0]!.name)
      : restored.length > 1
        ? words.broughtMany(restored.length)
        : '';
  const sentences = [brought];
  if (lost.length > 0) sentences.push(words.lost(lost.join(', ')));
  // What the boundary could not keep is named as well: a layer that stands
  // without its ink is told apart from one that came back whole.
  for (const kind of KEPT_DROPS) {
    if (notice.dropped?.includes(kind)) sentences.push(dropSentence(kind, words));
  }
  return sentences.filter((part) => part.length > 0).join(' ');
}

/** The sentence over what the boundary could not keep, by kind. */
function dropSentence(kind: KeptDrop, words: NoticeWords): string {
  if (kind === 'ink') return words.droppedInk;
  if (kind === 'image') return words.droppedImage;
  return words.droppedText;
}
