/**
 * What became of a clear of the keeping: the one answer the user is given,
 * from what became of the slot and of the copy in the vault.
 */
import type { VaultClearOutcome } from './signatureVaultStore';

export type ClearOutcome = 'cleared' | 'held-by-other-tab' | 'sweep-failed' | 'unsupported';

/** The answer is the worst of the two; a browser that cannot clear the slot says so first. */
export function combineClearOutcome(slot: ClearOutcome, vault: VaultClearOutcome): ClearOutcome {
  if (slot === 'unsupported') return 'unsupported';
  if (slot === 'held-by-other-tab' || vault === 'held-by-other-tab') return 'held-by-other-tab';
  if (slot === 'sweep-failed' || vault === 'sweep-failed') return 'sweep-failed';
  return 'cleared';
}
