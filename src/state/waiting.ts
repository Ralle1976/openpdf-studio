/**
 * Work kept on a sealed file (§4.22): how it waits in the session.
 *
 * A start, or a session file, hands such work to the session with the file it
 * was kept on. The session asks for the password, one file at a time, as it
 * asks for a file of a drop; a question turned down leaves the work waiting,
 * and the notice says where it stands.
 */
import type { NoticeWords } from '../core/keep';
import type { PasswordRequest, SealedWork } from './types';

/** The question a waiting file asks. */
export function questionFor(entry: SealedWork): PasswordRequest {
  return { file: entry.file, wrong: false, rest: [], kept: entry };
}

/**
 * What the work is, not the key the envelope gave it: a session file names its
 * files by their place, so the same work arrives under another key from that
 * source than from the slot of this browser, and must not be asked twice.
 */
function workKey(kept: SealedWork['kept']): string {
  return JSON.stringify([
    kept.name,
    kept.sizeBytes,
    kept.active,
    kept.order,
    kept.formValues,
    kept.metadata,
    kept.stripMetadata,
  ]);
}

/** Whether two hand-overs carry the same work. */
export function sameWork(a: SealedWork, b: SealedWork): boolean {
  return workKey(a.kept) === workKey(b.kept);
}

/** The waiting work after a bring-back: work that waits already is not added twice. */
export function addWaiting(waiting: readonly SealedWork[], brought: readonly SealedWork[]): SealedWork[] {
  const seen: SealedWork[] = [...waiting];
  const added: SealedWork[] = [];
  for (const entry of brought) {
    // A record can name the same work twice; it is one work here.
    if (seen.some((one) => sameWork(one, entry))) continue;
    seen.push(entry);
    added.push(entry);
  }
  return [...waiting, ...added];
}

/** The first file of a bring-back that did not wait already; undefined when every one did. */
export function newcomer(waiting: readonly SealedWork[], brought: readonly SealedWork[]): SealedWork | undefined {
  return brought.find((entry) => !waiting.some((one) => sameWork(one, entry)));
}

/** The waiting work without `entry`: it came back, or was thrown away. */
export function withoutWaiting(waiting: readonly SealedWork[], entry: SealedWork): SealedWork[] {
  return waiting.filter((one) => !sameWork(one, entry));
}

/** The question that stands after the question of `entry` closes: the file waiting behind it, or none. */
export function questionBehind(waiting: readonly SealedWork[], entry: SealedWork): PasswordRequest | null {
  const index = waiting.findIndex((one) => sameWork(one, entry));
  const behind = index === -1 ? undefined : waiting[index + 1];
  return behind ? questionFor(behind) : null;
}

/** The question that stands after `entry` is settled: unchanged unless its own stood. */
export function questionAfter(
  waiting: readonly SealedWork[],
  request: PasswordRequest | null,
  entry: SealedWork,
): PasswordRequest | null {
  return request?.kept && sameWork(request.kept, entry) ? questionBehind(waiting, entry) : request;
}

/** The sentences over the work that waits for its password, one for each place it stands in; empty when nothing waits. */
export function waitingText(waiting: readonly SealedWork[], words: NoticeWords): string {
  const named = (inSlot: boolean) =>
    waiting.filter((entry) => entry.inSlot === inSlot).map((entry) => entry.kept.name).join(', ');
  return [
    waiting.some((entry) => entry.inSlot) ? words.waitingHere(named(true)) : '',
    waiting.some((entry) => !entry.inSlot) ? words.waitingInFile(named(false)) : '',
  ]
    .filter((part) => part.length > 0)
    .join(' ');
}
