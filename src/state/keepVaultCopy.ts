/**
 * The copy in the signature vault, beside the copy in the slot.
 *
 * It goes with the keeping: at a start that finds the switch off, when the
 * switch is thrown, and at a Clear all. Whether it was discarded is remembered
 * until it works: a failure that is not remembered is a failure that never ends.
 */
import { signatureVaultStore } from './signatureVaultStore';
import type { VaultClearOutcome } from './signatureVaultStore';

export class VaultCopy {
  /** The copy was discarded; a failure is remembered until it works. */
  cleared = true;
  /** The clear that is running; a second one waits for it. */
  private clearing: Promise<VaultClearOutcome> | null = null;

  /**
   * Discards the copy and remembers whether it worked.
   *
   * A clear that runs already is waited for instead of a second one being
   * started: the browser queues a second delete request behind the first, and
   * a queued request is never told that it is blocked.
   */
  discard(): Promise<VaultClearOutcome> {
    if (this.clearing) return this.clearing;
    const clearing = (async () => {
      try {
        const outcome = await signatureVaultStore.clear();
        this.cleared = outcome === 'cleared';
        return outcome;
      } finally {
        this.clearing = null;
      }
    })();
    this.clearing = clearing;
    return clearing;
  }
}
