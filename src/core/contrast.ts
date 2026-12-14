/**
 * WCAG 2.1 contrast maths (§6).
 *
 * The workbench claims AA for every piece of text it shows, so the ratio has
 * to be checkable rather than a matter of taste.
 */

/** Parses `#rgb`, `#rrggbb` or `rrggbb` into its three channels (0…255). */
export function parseChannels(hex: string): [number, number, number] | null {
  const raw = hex.trim().replace(/^#/, '');
  if (raw.length === 3 || raw.length === 4) {
    if (raw.length === 4) return null;
    const expanded = raw.replace(/./g, (char) => char + char);
    return [
      Number.parseInt(expanded.slice(0, 2), 16),
      Number.parseInt(expanded.slice(2, 4), 16),
      Number.parseInt(expanded.slice(4, 6), 16),
    ];
  }
  if (raw.length !== 6) return null;
  const value = Number.parseInt(raw, 16);
  if (!Number.isFinite(value)) return null;
  return [
    Number.parseInt(raw.slice(0, 2), 16),
    Number.parseInt(raw.slice(2, 4), 16),
    Number.parseInt(raw.slice(4, 6), 16),
  ];
}

function channel(value: number): number {
  const normalised = value / 255;
  return normalised <= 0.03928
    ? normalised / 12.92
    : ((normalised + 0.055) / 1.055) ** 2.4;
}

/**
 * The relative luminance of a colour, 0 (black) to 1 (white).
 */
export function relativeLuminance(hex: string): number {
  const channels = parseChannels(hex);
  if (!channels) return 0;
  const [r, g, b] = channels;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/**
 * The contrast ratio of two colours, from 1 to 21.
 */
export function contrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Minimum ratio for body text (§6). */
export const AA_BODY = 4.5;
/** Minimum ratio for interface chrome and large text (§6). */
export const AA_UI = 3;
