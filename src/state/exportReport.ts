/**
 * What several written files left behind and measured, as one message.
 *
 * A split or an extract by ranges writes a file per part, and the session
 * hears one message for the run. The kinds of the parts are put together and
 * the measurements counted: a hidden annotation in the second file is not
 * less hidden for sitting in the second file.
 */
import { orderLosses } from '../core/exportLoss';
import type { ExportLoss } from '../core/exportLoss';
import type { ExportResult } from '../pdf/export';
import type { ExportMetrics } from './types';

/**
 * The kinds the files left behind, each once.
 *
 * A file names its kinds in the fixed order already. Several files are put
 * in that order as well, so that the message of a split reads the same way
 * as the message of a single file.
 */
export function lossesOf(files: readonly ExportResult[]): ExportLoss[] {
  if (files.length < 2) return [...(files[0]?.losses ?? [])];
  return orderLosses(files.flatMap((file) => file.losses));
}

/**
 * What the files measured together.
 *
 * The measurements stand with the message only when they say something: an
 * export with no proofs and nothing left behind shows none at all.
 */
export function measuredOf(files: readonly ExportResult[]): ExportMetrics | null {
  const proofs = files.flatMap((file) => file.proofs ?? []);
  const count = (measured: (file: ExportResult) => number | undefined) =>
    files.reduce((total, file) => total + (measured(file) ?? 0), 0);
  const hiddenAnnotations = count((file) => file.hiddenAnnotations);
  const translucentInk = count((file) => file.translucentInk);
  const sealed = files.some((file) => file.sealed);
  const permissions = files.find((file) => file.sealed)?.permissions;
  const resourcesPruned = count((file) => file.resourcesPruned);
  const streamsDeduped = count((file) => file.streamsDeduped);
  const compressionKeptOriginal = files.some((file) => file.compressionKeptOriginal);
  const pdfa = files.find((file) => file.pdfa)?.pdfa;
  const sanitized = files.filter((file) => file.sanitizeReport);
  const sanitize = sanitized.length
    ? {
        metadataCleared: count((file) => file.sanitizeReport?.metadataCleared),
        hiddenAnnotationsRemoved: count((file) => file.sanitizeReport?.hiddenAnnotationsRemoved),
        hiddenLayersRemoved: count((file) => file.sanitizeReport?.hiddenLayersRemoved),
        attachmentsRemoved: count((file) => file.sanitizeReport?.attachmentsRemoved),
        scriptsAndActionsRemoved: count((file) => file.sanitizeReport?.scriptsAndActionsRemoved),
        privatePageKeysRemoved: count((file) => file.sanitizeReport?.privatePageKeysRemoved),
        searchIndexesRemoved: count((file) => file.sanitizeReport?.searchIndexesRemoved),
      }
    : undefined;
  const hygiene = files.filter((file) => file.redactionHygiene);
  const redaction = hygiene.length
    ? {
        droppedPageKeys: count((file) => file.redactionHygiene?.droppedPageKeys),
        orphanAnnotations: count((file) => file.redactionHygiene?.orphanAnnotations),
        clearedOptions: count((file) => file.redactionHygiene?.clearedOptions),
        contentGroups: count((file) => file.redactionHygiene?.contentGroups),
        hiddenGroups: count((file) => file.redactionHygiene?.hiddenGroups),
      }
    : undefined;
  if (
    proofs.length === 0 &&
    hiddenAnnotations === 0 &&
    translucentInk === 0 &&
    !sealed &&
    !redaction &&
    !sanitize &&
    !compressionKeptOriginal &&
    !pdfa
  ) {
    return null;
  }
  return {
    proofs,
    hiddenAnnotations,
    translucentInk,
    sealed: sealed || undefined,
    permissions,
    sanitize,
    resourcesPruned: resourcesPruned || undefined,
    streamsDeduped: streamsDeduped || undefined,
    compressionKeptOriginal: compressionKeptOriginal || undefined,
    pdfa,
    redaction,
  };
}
