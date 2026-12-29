/**
 * Colour helpers.
 *
 * The palette of the workbench is written as `#rrggbb`; the PDF format wants
 * the three channels between 0 and 1.
 */

/**
 * Parses a hex colour into its red, green and blue channels.
 *
 * A short form (`#abc`) is expanded, and a value that cannot be read falls
 * back to black.
 */
export function parseHexColor(hex: string): [number, number, number] {
  const raw = hex.trim().replace(/^#/, '');
  const expanded = raw.length === 3 ? raw.replace(/./g, (char) => char + char) : raw;

  const channel = (index: number): number => {
    const parsed = Number.parseInt(expanded.slice(index * 2, index * 2 + 2), 16);
    if (!Number.isFinite(parsed)) return 0;
    return Math.min(255, Math.max(0, parsed)) / 255;
  };

  return [channel(0), channel(1), channel(2)];
}

/**
 * The opacity a PDF takes: a number between 0 and 1.
 *
 * The engine stops at any other number, so a value that came from somewhere
 * else is brought into the range before it is drawn.
 */
export function clampOpacity(opacity: number): number {
  if (!Number.isFinite(opacity)) {
    return 1;
  }
  return Math.min(1, Math.max(0, opacity));
}
