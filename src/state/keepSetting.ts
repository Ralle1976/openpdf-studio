/**
 * The switch of the keeping (§2.14, §4.20).
 *
 * It is one entry in the local storage of the origin: it outlives a reload,
 * and the other tabs of the origin hear of it. The keeping is opt-in: only
 * the entry that says 'on' turns it on, and a start that finds no entry — or
 * any other value — keeps nothing.
 */

export const KEEP_SETTING_KEY = 'openpdf-studio-keeping';

export interface KeepSetting {
  /** Whether the keeping is turned off. It is off unless the entry says 'on'. */
  off(): boolean;
  turn(off: boolean): void;
}

/**
 * Where the entry cannot be read the keeping is off. Where it cannot be
 * written the switch holds for the tab that threw it alone.
 */
export function openKeepSetting(): KeepSetting {
  return {
    off: () => {
      try {
        return window.localStorage.getItem(KEEP_SETTING_KEY) !== 'on';
      } catch {
        return true;
      }
    },
    turn: (off) => {
      try {
        // Off is the state of an origin that was never asked: the entry is
        // taken away, so nothing of the switch outlives the turning off.
        if (off) window.localStorage.removeItem(KEEP_SETTING_KEY);
        else window.localStorage.setItem(KEEP_SETTING_KEY, 'on');
      } catch {
        // Nothing lasts beyond this tab.
      }
    },
  };
}
