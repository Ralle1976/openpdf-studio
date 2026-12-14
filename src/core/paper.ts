/**
 * Paper formats for the measure strip (§5).
 *
 * The status bar reads the real page geometry (`595 × 842 pt · A4`). The
 * format name is a convenience on top of the exact numbers.
 */

interface PaperSize {
  name: string;
  width: number;
  height: number;
}

/** Portrait formats in points. */
const FORMATS: readonly PaperSize[] = [
  { name: 'A3', width: 841.89, height: 1190.55 },
  { name: 'A4', width: 595.28, height: 841.89 },
  { name: 'A5', width: 419.53, height: 595.28 },
  { name: 'A6', width: 297.64, height: 419.53 },
  { name: 'B5', width: 498.9, height: 708.66 },
  { name: 'Letter', width: 612, height: 792 },
  { name: 'Legal', width: 612, height: 1008 },
  { name: 'Tabloid', width: 792, height: 1224 },
];

/** A page may differ from the nominal format by a fraction of a point. */
const TOLERANCE = 2;

/**
 * The name of the paper format a page matches, in either orientation.
 *
 * Returns `null` for a custom size — the measure strip then shows the exact
 * dimensions alone.
 */
export function paperName(width: number, height: number): string | null {
  for (const format of FORMATS) {
    const portrait =
      Math.abs(format.width - width) <= TOLERANCE && Math.abs(format.height - height) <= TOLERANCE;
    const landscape =
      Math.abs(format.width - height) <= TOLERANCE && Math.abs(format.height - width) <= TOLERANCE;
    if (portrait || landscape) return format.name;
  }
  return null;
}
