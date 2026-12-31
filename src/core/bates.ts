/**
 * Bates numbering (§4.14, v0.3).
 *
 * A Bates stamp is a number that identifies a page of a file: `INV-000042`.
 * The numbers run in the order of the stamped pages, so a set of pages can be
 * pulled out of a file and still be told apart.
 *
 * The rules live here, without a PDF engine: the label of a number, the place
 * it sits on the sheet and the anchors of the optional footer line.
 */
import type { Point } from './types';

/** The corners of the sheet a stamp can sit in. */
export const BATES_POSITIONS = [
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
] as const;

export type BatesPosition = (typeof BATES_POSITIONS)[number];

/** What a stamp can cover: every page, or the selection. */
export const BATES_SCOPES = ['all', 'selection'] as const;

export type BatesScope = (typeof BATES_SCOPES)[number];

/** How the stamps are numbered and where they sit. */
export interface BatesConfig {
  /** The text in front of the number, e.g. `INV-`. */
  prefix: string;
  /** The number of the first stamped page. */
  start: number;
  /** How many digits the number has. */
  digits: number;
  position: BatesPosition;
  /** A second line below the number; empty when there is none. */
  footer: string;
  /** The size of the label, in points. */
  fontSize: number;
  /** The size of the footer line, in points. */
  footerSize: number;
  /** `#rrggbb`. */
  color: string;
}

/** The sheet a stamp is placed on, in points. */
export interface BatesSheet {
  width: number;
  height: number;
}

/** The baseline of the label and of the footer, in displayed space. */
export interface BatesPlacement {
  label: Point;
  footer: Point | null;
}

/** The distance between the stamp and the edge of the sheet, in points. */
export const BATES_MARGIN = 18;

/** The smallest and the largest number of digits. */
export const BATES_MIN_DIGITS = 1;
export const BATES_MAX_DIGITS = 12;

/** The configuration a fresh session starts with. */
export const DEFAULT_BATES: BatesConfig = {
  prefix: '',
  start: 1,
  digits: 4,
  position: 'bottom-right',
  footer: '',
  fontSize: 9,
  footerSize: 7,
  color: '#1b1f27',
};

/**
 * The number of a stamp, zero-padded to the configured width.
 */
export function batesNumber(config: BatesConfig, offset: number): string {
  const digits = clampDigits(config.digits);
  const value = Math.max(0, Math.trunc(config.start) + offset);
  return String(value).padStart(digits, '0');
}

/**
 * The label of a stamp: the prefix in front of the number.
 */
export function batesLabel(config: BatesConfig, offset: number): string {
  return `${config.prefix}${batesNumber(config, offset)}`;
}

/**
 * The labels of `count` consecutive stamps.
 */
export function batesLabels(config: BatesConfig, count: number): string[] {
  const labels: string[] = [];
  for (let offset = 0; offset < count; offset += 1) labels.push(batesLabel(config, offset));
  return labels;
}

/**
 * Where the label and the footer sit on the sheet.
 *
 * The anchors are baselines in displayed space: the place a reader sees the
 * text standing on. The width of the texts is needed to centre or to right
 * align them, and only the PDF layer knows how wide a text really is.
 */
export function batesPlacement(
  config: BatesConfig,
  sheet: BatesSheet,
  labelWidth: number,
  footerWidth: number,
): BatesPlacement {
  const margin = BATES_MARGIN;
  const labelHeight = config.fontSize;
  const footerHeight = config.footerSize;
  const hasFooter = config.footer.trim().length > 0;

  const horizontal = (width: number): number => {
    switch (config.position) {
      case 'top-left':
      case 'bottom-left':
        return margin;
      case 'top-center':
      case 'bottom-center':
        return (sheet.width - width) / 2;
      default:
        return sheet.width - margin - width;
    }
  };

  const bottom = config.position.startsWith('bottom');
  const labelX = horizontal(labelWidth);
  const footerX = horizontal(footerWidth);

  if (bottom) {
    // The footer is the lower line, the label stands on it.
    const footerY = margin;
    const labelY = hasFooter ? margin + footerHeight * 1.4 : margin;
    return {
      label: { x: labelX, y: labelY },
      footer: hasFooter ? { x: footerX, y: footerY } : null,
    };
  }

  // At the top the label is the upper line, the footer hangs below it.
  const labelY = sheet.height - margin - labelHeight;
  const footerY = labelY - footerHeight * 1.4;
  return {
    label: { x: labelX, y: labelY },
    footer: hasFooter ? { x: footerX, y: footerY } : null,
  };
}

/** The smallest and the largest text size for Bates stamps, in points. */
export const BATES_MIN_SIZE = 4;
export const BATES_MAX_SIZE = 200;

/**
 * A configuration with the digits and the sizes inside their bounds.
 */
export function normalizeBates(config: BatesConfig): BatesConfig {
  return {
    ...config,
    digits: clampDigits(config.digits),
    start: Number.isFinite(config.start) ? Math.max(0, Math.trunc(config.start)) : DEFAULT_BATES.start,
    fontSize: clampSize(config.fontSize, DEFAULT_BATES.fontSize),
    footerSize: clampSize(config.footerSize, DEFAULT_BATES.footerSize),
  };
}

function clampSize(size: number, fallback: number): number {
  if (!Number.isFinite(size)) return fallback;
  return Math.min(BATES_MAX_SIZE, Math.max(BATES_MIN_SIZE, size));
}

function clampDigits(digits: number): number {
  if (!Number.isFinite(digits)) return DEFAULT_BATES.digits;
  return Math.min(BATES_MAX_DIGITS, Math.max(BATES_MIN_DIGITS, Math.trunc(digits)));
}
