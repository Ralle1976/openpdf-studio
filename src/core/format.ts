/**
 * Value formatting for the status bar (§4.1).
 */

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;
const UNIT_STEP = 1000;

/**
 * Formats a byte count for display: `999 B`, `1.0 KB`, `2.5 MB`.
 *
 * Bytes below one kilobyte are shown as whole numbers, larger units carry one
 * decimal.
 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return '0 B';

  const sign = bytes < 0 ? '-' : '';
  let value = Math.abs(bytes);

  if (value < UNIT_STEP) return `${sign}${Math.round(value)} B`;

  let unit = 0;
  while (value >= UNIT_STEP && unit < UNITS.length - 1) {
    value /= UNIT_STEP;
    unit += 1;
  }

  return `${sign}${value.toFixed(1)} ${UNITS[unit]}`;
}
