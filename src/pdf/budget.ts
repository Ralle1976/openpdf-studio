/**
 * The budgets of an export, named in one place.
 *
 * The seal is the fork's own JavaScript cipher on the main thread: measured,
 * a 60 MiB output peaked at +1,298 MiB of memory and blocked the tab for
 * seconds, 20 MiB at +516 MiB (C19). No sealed export above the door ships
 * before the owner's question 6 — the seal off the main thread — is
 * answered; the walk of the blueprint seals a 40 MB export, and the door
 * stands at the size the walk proves (AT-P2-C08).
 */
import { PDFRawStream } from '@cantoo/pdf-lib';

import type { PdfSource } from './exportTypes';

/** The size above which a sealed export is refused, by name, before the write. */
export const SEALED_EXPORT_DOOR_BYTES = 40 * 1024 * 1024;

/** How long the seal of one MiB of output takes, as the walk measured it — the wait the panel names. */
export const SEAL_MILLIS_PER_MIB = 170;

/**
 * The size an export is expected to write, read from the streams it copies.
 *
 * The estimate is the sum of the stream bytes and a share for the objects
 * around them; it is the accounting the refusal stands on, not a promise
 * about the exact bytes.
 */
export function estimateOf(sources: readonly PdfSource[]): number {
  let streams = 0;
  for (const source of sources) {
    for (const [, object] of source.document.context.enumerateIndirectObjects()) {
      if (object instanceof PDFRawStream) streams += object.contents.byteLength;
    }
  }
  return streams + Math.ceil(streams / 8);
}

/**
 * How long the seal of an output of this size is measured to take, in whole
 * seconds — the wait the refusal names beside the size (AT-P2-C08).
 */
export function sealWaitSecondsOf(estimateBytes: number): number {
  return Math.round((estimateBytes / (1024 * 1024)) * (SEAL_MILLIS_PER_MIB / 1000));
}
