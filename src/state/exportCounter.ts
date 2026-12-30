/**
 * The counter of the files that leave the workbench.
 *
 * §4.11: a second export of the same document carries a counter of its own,
 * so the browser never numbers a file by its own rules — it would call it
 * `report-edited (1).pdf`, and the workbench promised a name.
 *
 * The count belongs to the name of the file the buyer opened, and it is kept
 * in the profile of the browser: a buyer who exports, reloads the page and
 * exports again gets a file of his own and not the name of the first one.
 * Two documents of one name are counted together, so no two files that leave
 * the workbench ever carry the same name.
 *
 * Where the browser keeps nothing, or cannot be written to, the count lives in
 * the page alone — and the page keeps counting on its own.
 */

import { KEEP_SETTING_KEY } from './keepSetting';

/** The entry of the profile of the browser that holds the counts. */
export const EXPORT_COUNT_STORAGE_KEY = 'openpdf-studio-export-count';

/** The counts of this page, whether the profile holds them or not. */
const memory = new Map<string, number>();

/**
 * The profile of the browser, or nothing when it cannot be reached or when
 * opt-in browser keeping is turned off (Tier-2 privacy: never persist document
 * filenames into `localStorage` without explicit Keeping opt-in).
 */
function profile(): Storage | null {
  try {
    if (window.localStorage.getItem(KEEP_SETTING_KEY) !== 'on') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The counts of the profile of the browser, stored in a prototype-free map so
 * filenames like `constructor.pdf` or `toString.pdf` never read inherited
 * properties from `Object.prototype`.
 */
function stored(store: Storage): Record<string, number> {
  const out = Object.create(null) as Record<string, number>;
  try {
    const parsed: unknown = JSON.parse(store.getItem(EXPORT_COUNT_STORAGE_KEY) ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        if (typeof v === 'number' && Number.isFinite(v) && Number.isInteger(v) && v >= 0) {
          out[k] = v;
        }
      }
    }
  } catch {
    // The profile holds nothing that can be read.
  }
  return out;
}

/** Whether any export-filename counters currently exist in memory or browser storage. */
export function hasExportCounts(): boolean {
  if (memory.size > 0) return true;
  const store = profile();
  if (!store) return false;
  try {
    const raw = store.getItem(EXPORT_COUNT_STORAGE_KEY);
    if (!raw) return false;
    const parsed: unknown = JSON.parse(raw);
    return Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length > 0);
  } catch {
    return false;
  }
}

/**
 * Removes all stored export-filename counters from memory and `localStorage`.
 */
export function clearExportCounts(): void {
  memory.clear();
  try {
    window.localStorage.removeItem(EXPORT_COUNT_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors in restricted browser contexts.
  }
}

/**
 * How often the file of this name was written from this browser.
 *
 * The next count of the file of this name: one for the first file, two for the
 * second, and so on. The name of the file is the name that is written, so two
 * names that differ in nothing but their case are one file.
 */
export function nextExportCount(name: string): number {
  const key = name.replace(/\.pdf$/i, '').toLowerCase();
  const store = profile();
  const counts = store ? stored(store) : (Object.create(null) as Record<string, number>);

  // The page counts on its own as well, so a profile that cannot be written
  // still counts up — and a profile that holds less than the page does is
  // lifted to what the page knows.
  const persisted = Object.prototype.hasOwnProperty.call(counts, key) ? counts[key]! : 0;
  const count = Math.max(persisted, memory.get(key) ?? 0) + 1;
  counts[key] = count;
  memory.set(key, count);

  if (store) {
    try {
      store.setItem(EXPORT_COUNT_STORAGE_KEY, JSON.stringify(counts));
    } catch {
      // The count lives in the page alone.
    }
  }
  return count;
}
