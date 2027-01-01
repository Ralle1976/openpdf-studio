/**
 * A sweep of the slot of the profile, without a keeper standing.
 *
 * The lock is asked for: a tab that holds the slot says so, and the answer of
 * the clear names that instead of promising a copy that stayed.
 */
import type { ClearOutcome } from './clearOutcome';
import type { KeepSlot } from './keepStore';

export async function sweepSlot(slot: KeepSlot): Promise<ClearOutcome> {
  let claim: Awaited<ReturnType<KeepSlot['claim']>>;
  try {
    claim = await slot.claim();
  } catch {
    return 'sweep-failed';
  }
  if (claim === 'unsupported') return 'unsupported';
  if (claim === 'taken') return 'held-by-other-tab';
  try {
    await slot.commit(null);
  } catch {
    return 'sweep-failed';
  } finally {
    slot.giveUp();
  }
  return 'cleared';
}
