/**
 * scripts/generate-standard-widths.mjs — the widths of the standard fonts.
 *
 * The redaction measures the words of a page with the widths of the font they
 * are drawn with. A font that carries its widths in the file is measured with
 * them; the fourteen standard fonts carry none, and a reader falls back to the
 * metrics of the font itself. This script writes those metrics down, so that
 * the workbench measures them the same way a reader does.
 *
 * The metrics are the Adobe Font Metrics of the standard fonts. They live in
 * the `afm` files of a font library; this script reads them and writes
 * `src/pdf/standardWidths.ts`.
 *
 *   node scripts/generate-standard-widths.mjs <directory of afm files>
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The fonts the metrics are written for, in the order they are written in. */
const FONTS = [
  'Courier',
  'Courier-Bold',
  'Courier-BoldOblique',
  'Courier-Oblique',
  'Helvetica',
  'Helvetica-Bold',
  'Helvetica-BoldOblique',
  'Helvetica-Oblique',
  'Symbol',
  'Times-Bold',
  'Times-BoldItalic',
  'Times-Italic',
  'Times-Roman',
  'ZapfDingbats',
];

/** The first code the table holds. */
const FIRST_CODE = 32;

/** The last code the table holds. */
const LAST_CODE = 255;

/**
 * The widths of one font, read from its metrics.
 *
 * A code the metrics do not name has no width: it stands at zero, and the
 * reader falls back to the widest glyph of the font.
 */
function widthsOf(text) {
  const widths = new Array(LAST_CODE - FIRST_CODE + 1).fill(0);
  for (const line of text.split(/\r?\n/)) {
    const match = /^C\s+(-?\d+)\s*;\s*WX\s+(-?[\d.]+)/.exec(line.trim());
    if (!match) continue;
    const code = Number.parseInt(match[1], 10);
    const width = Math.round(Number.parseFloat(match[2]));
    if (code < FIRST_CODE || code > LAST_CODE) continue;
    widths[code - FIRST_CODE] = width;
  }
  return widths;
}

/** The table of one font, written in lines of sixteen numbers. */
function tableOf(widths) {
  const lines = [];
  for (let index = 0; index < widths.length; index += 16) {
    lines.push(`    ${widths.slice(index, index + 16).join(', ')},`);
  }
  return lines.join('\n');
}

function main() {
  const directory = process.argv[2];
  if (!directory) {
    console.error('The directory of the afm files is missing.');
    process.exit(1);
  }

  const available = new Set(readdirSync(directory).filter((name) => name.endsWith('.afm')));
  const tables = [];
  for (const font of FONTS) {
    const file = `${font}.afm`;
    if (!available.has(file)) {
      console.error(`The metrics of "${font}" are missing.`);
      process.exit(1);
    }
    tables.push(`  '${font}': [\n${tableOf(widthsOf(readFileSync(join(directory, file), 'utf8')))}\n  ],`);
  }

  const source = `/**
 * The widths of the standard fonts, in thousandths of an em.
 *
 * A font that carries its widths in the file is measured with them. The
 * fourteen standard fonts carry none: a reader asks the font itself for its
 * metrics, and these are they - the Adobe Font Metrics, in the encoding of
 * the fonts (the StandardEncoding). The table of a font starts at the code 32
 * and holds every code up to the 255; a zero stands for a code the font has
 * no glyph for.
 *
 * Written by \`scripts/generate-standard-widths.mjs\`; the metrics are the
 * Adobe Font Metrics of the standard fonts.
 */
export const STANDARD_WIDTHS: Readonly<Record<string, readonly number[]>> = {
${tables.join('\n')}
};

/**
 * The widths of a standard font, by its name.
 *
 * The name of a font in a file may carry the tag of a subset in front of it
 * ("ABCDEF+Helvetica"); the tag says nothing about the metrics. Null when the
 * font is not one of the fourteen.
 */
export function standardWidths(baseFont: string): readonly number[] | null {
  const name = baseFont.includes('+') ? baseFont.slice(baseFont.indexOf('+') + 1) : baseFont;
  return STANDARD_WIDTHS[name] ?? null;
}
`;

  const target = join(process.cwd(), 'src', 'pdf', 'standardWidths.ts');
  writeFileSync(target, source, 'utf8');
  console.log(`Wrote ${target}.`);
}

main();
