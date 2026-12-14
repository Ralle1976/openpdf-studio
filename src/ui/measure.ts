/**
 * Measuring text in the browser.
 *
 * The export writes its text with the standard fonts of the PDF format. The
 * browser has no access to them, but the faces it draws beside them share
 * their widths: Helvetica and Arial measure what Helvetica writes, Times New
 * Roman what Times writes, Courier New what Courier writes. A wrap is decided
 * with the family the value will be drawn with, so the lines the page breaks
 * are the lines the drawing keeps.
 */
let context: CanvasRenderingContext2D | null = null;

/** The families a line of the workbench is drawn with. */
export type TextFamily = 'sans' | 'serif' | 'mono';

const STACKS: Record<TextFamily, string> = {
  sans: 'Helvetica, Arial, sans-serif',
  serif: '"Times New Roman", Times, serif',
  mono: '"Courier New", Courier, monospace',
};

/** The stack of a family, for a drawing that wants to measure what it draws. */
export function familyStack(family: TextFamily): string {
  return STACKS[family];
}

/** The font family corresponding to a PDF field font face name. */
export function fieldFamily(face: string | null | undefined): TextFamily {
  if (/^Times/i.test(face ?? '')) return 'serif';
  if (/^Courier/i.test(face ?? '')) return 'mono';
  return 'sans';
}

/** The width of a character when no canvas measures: half its size, and for
 * Courier the width the face names itself — six hundred parts of a thousand. */
const SANS_WIDTH = 0.5;
const MONO_WIDTH = 0.6;

/**
 * The width of a text, in the units the size is given in.
 */
export function measureText(text: string, size: number, family: TextFamily = 'sans'): number {
  const perChar = family === 'mono' ? MONO_WIDTH : SANS_WIDTH;
  if (typeof document === 'undefined') return text.length * size * perChar;

  context ??= document.createElement('canvas').getContext('2d');
  if (!context) return text.length * size * perChar;

  context.font = `${size}px ${STACKS[family]}`;
  return context.measureText(text).width;
}
