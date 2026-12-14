/**
 * The ink of the workbench — content colours, never chrome.
 *
 * The colours of the annotations and the colours of the burned layers are one
 * palette with one spelling. The stylesheet owns the colours of the interface;
 * these are the colours of the *content*, so they live here, where the file
 * that carries them can ask for them by name.
 */

export interface Ink {
  /** The name the swatch carries. */
  name: string;
  /** The colour, as the file that carries it wants it. */
  color: string;
}

const AMBER: Ink = { name: 'Amber', color: '#f2c14e' };
const GREEN: Ink = { name: 'Green', color: '#5fbf7f' };
const CYAN: Ink = { name: 'Cyan', color: '#4cc2e0' };
const MAGENTA: Ink = { name: 'Magenta', color: '#d977c8' };
const BLUE: Ink = { name: 'Blue', color: '#6b9bf0' };
const RED: Ink = { name: 'Red', color: '#ef6a5c' };

/** The six annotation colours — ink choices, the way a highlighter has colours. */
export const MARKUP_INK: readonly Ink[] = [AMBER, GREEN, CYAN, MAGENTA, BLUE, RED];

/**
 * The ink of the burned layers.
 *
 * Burned ink is read on white paper, so it starts dark, and it leaves cyan
 * out: a cyan word cannot be read on white paper.
 */
export const BURN_INK: readonly Ink[] = [
  { name: 'Slate', color: '#1b1f27' },
  { name: 'Black', color: '#14171d' },
  AMBER,
  GREEN,
  MAGENTA,
  BLUE,
  RED,
];

/** The colour a new annotation carries. */
export const DEFAULT_MARKUP_INK = AMBER;

/**
 * The ink of the note. A note is the one annotation that stands on the page as
 * its own thing — not a stroke in the ink the swatch holds — so it carries the
 * accent teal of the interface at every colour the swatch shows.
 */
export const NOTE_INK: Ink = { name: 'Teal', color: '#0f9c8e' };

/** Quick sticky-note colour presets pairing ink swatches with short intent tags. */
export interface NotePreset {
  ink: Ink;
  label: string;
}

export const NOTE_PRESETS: readonly NotePreset[] = [
  { ink: NOTE_INK, label: 'Note' },
  { ink: AMBER, label: 'Review' },
  { ink: GREEN, label: 'Approved' },
  { ink: CYAN, label: 'Info' },
  { ink: BLUE, label: 'Question' },
  { ink: RED, label: 'Urgent' },
  { ink: MAGENTA, label: 'Follow-up' },
];

/** High-contrast paper stamp inks (>= 5.4:1 contrast on white sheets). */
export const STAMP_INKS = {
  approved: '#1f7a4c',
  available: '#0b6e64',
  draft: '#8a5a00',
  urgent: '#b42b23',
  confidential: '#1b1f27',
  cobalt: '#1f4f9e',
} as const;

/** The colour a new burned layer carries. */
export const DEFAULT_BURN_INK = BURN_INK[0]!;
