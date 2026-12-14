/**
 * Cuts the vendored faces down to the alphabets the workbench promises (the
 * wall, §2.6): the Latin alphabet and its extensions, monotonic Greek,
 * Cyrillic with its combining marks, and the punctuation, currency and
 * letterlike signs a document carries beside them — and the Chinese of the
 * first level of GB2312. Everything the promise does not name — IPA, polytonic
 * Greek, Latin Extended Additional, the historic Cyrillic ranges — is cut away,
 * and a sign outside the promise refuses the export with the sign named, the
 * way the wall says.
 *
 * The Arabic face is the exception: it travels whole (see below).
 *
 * The bold face travels beside the regular one, so a stamp or a watermark in a
 * foreign alphabet keeps its weight; the oblique face travels beside them, so
 * a typed signature in a foreign alphabet keeps its slant.
 *
 * Regenerate the faces in `src/pdf/fonts/` with:
 *
 *   node scripts/subset-noto.mjs --src <dir-of-full-faces> [--only <file-of-the-cut>]
 *
 * The full faces of the release this cut was made against are downloaded once:
 *
 *   https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts/NotoSans/hinted/ttf/NotoSans-Regular.ttf
 *   https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts/NotoSans/hinted/ttf/NotoSans-Bold.ttf
 *   https://raw.githubusercontent.com/notofonts/notofonts.github.io/main/fonts/NotoSans/hinted/ttf/NotoSans-Italic.ttf
 *   https://raw.githubusercontent.com/notofonts/noto-cjk/main/Sans/Variable/TTF/Subset/NotoSansSC-VF.ttf
 *   https://raw.githubusercontent.com/google/fonts/main/ofl/ibmplexsansarabic/IBMPlexSansArabic-Regular.ttf
 *
 * The Arabic face is the one that does not come from Noto: its letters are not
 * taken apart into dots and stems, so a line of them can be shaped letter by
 * letter. Its licence keeps the name "Plex" to IBM, so the file speaks the name
 * of the workbench instead (`font-name.mjs`). The face travels whole, because a
 * cut of it cannot be cut again by the engine of the export: measured, a file
 * written from such a cut draws no glyph at all. The export cuts the whole face
 * to the glyphs it draws, and asks the face itself whether it carries every
 * sign of a line.
 *
 * The Chinese face is the only one that comes as a variable font: the script
 * pins it to the regular weight before it cuts it, so the file it writes is a
 * plain face and the export carries no axis of its own. The name table of a
 * variable font names the instance it was built from, so the name of the cut
 * still says "Thin" — the export names the face by its weight instead.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import subsetFont from 'subset-font';

import { renameFace } from './font-name.mjs';

/** The ranges the wall names, block by block. */
const RANGES = [
  [0x0020, 0x007e], // Basic Latin
  [0x00a0, 0x00ff], // Latin-1 Supplement
  [0x0100, 0x024f], // Latin Extended-A and B
  [0x02b0, 0x02ff], // Spacing Modifier Letters
  [0x0300, 0x036f], // Combining Diacritical Marks
  [0x0370, 0x03ff], // Greek and Coptic
  [0x0400, 0x052f], // Cyrillic and Cyrillic Supplement
  [0x2000, 0x206f], // General Punctuation
  [0x2070, 0x209f], // Superscripts and Subscripts
  [0x20a0, 0x20cf], // Currency Symbols
  [0x2100, 0x214f], // Letterlike Symbols
  [0x2150, 0x218f], // Number Forms
  [0x2de0, 0x2dff], // Cyrillic Extended-A (combining)
];

/** The Chinese blocks beside the hanzi. */
const CHINESE_RANGES = [
  [0x3000, 0x303f], // CJK Symbols and Punctuation
  [0xff00, 0xffef], // Halfwidth and Fullwidth Forms
];

/**
 * The hanzi of the first level of GB2312: the 3,755 characters that carry
 * almost every word of a modern Chinese text.
 *
 * The list is not written down here — it is read out of the encoding itself:
 * the first level of GB2312 is the area of the standard whose rows 16 to 55
 * hold the hanzi, and every cell of that area names one character. The cut is
 * therefore the same on every machine, without a list that could drift.
 */
function hanziOfGb2312Level1() {
  const decoder = new TextDecoder('gbk');
  const codes = new Set();
  for (let row = 16; row <= 55; row += 1) {
    for (let cell = 1; cell <= 94; cell += 1) {
      const text = decoder.decode(Uint8Array.from([0xa0 + row, 0xa0 + cell]));
      if (text.length === 1) codes.add(text.codePointAt(0));
    }
  }
  return [...codes];
}

/** The signs of a set of ranges. */
function signsOf(ranges) {
  const codes = [];
  for (const [from, to] of ranges) {
    for (let code = from; code <= to; code += 1) codes.push(code);
  }
  return codes;
}

/**
 * The faces the workbench carries, and where their cut comes from.
 *
 * The Arabic face is the one that does not come from Noto and the one that is
 * not cut here: its letters are not taken apart into dots and stems, so a line
 * of them can be shaped letter by letter, and a cut of it cannot be cut again
 * by the engine of the export. It travels whole and the export cuts it.
 *
 * Its licence keeps the name "Plex" to IBM, so the file speaks the name of the
 * workbench instead (`font-name.mjs`). A line is drawn with one face, so the
 * export asks the face itself whether it carries every sign of the line.
 */
const FACES = [
  { file: 'NotoSans-Regular.ttf', source: 'NotoSans-Regular.ttf', codes: () => signsOf(RANGES) },
  { file: 'NotoSans-Bold.ttf', source: 'NotoSans-Bold.ttf', codes: () => signsOf(RANGES) },
  { file: 'NotoSans-Italic.ttf', source: 'NotoSans-Italic.ttf', codes: () => signsOf(RANGES) },
  {
    file: 'NotoSansSC-Regular.ttf',
    source: 'NotoSansSC-Variable.ttf',
    codes: () => [...hanziOfGb2312Level1(), ...signsOf([...CHINESE_RANGES, ...RANGES])],
    // The Chinese face comes as a variable font; the cut keeps the regular
    // weight, so the file carries no axis.
    axes: { wght: 400 },
  },
  {
    file: 'OpenPDFArabic-Regular.ttf',
    source: 'IBMPlexSansArabic-Regular.ttf',
    // The face travels whole: the cutter of the other faces cannot cut this
    // one without breaking its glyphs, and the engine of the export cannot cut
    // a cut of it — measured, a file written from such a cut draws nothing.
    // The export cuts the face to the glyphs it draws, so the files it writes
    // stay small all the same.
    whole: true,
    // The licence of the face keeps the name "Plex" to IBM: the cut is a
    // modified version and speaks the name of the workbench instead.
    names: {
      family: 'OpenPDF Arabic',
      full: 'OpenPDF Arabic Regular',
      postscript: 'OpenPDFArabic-Regular',
      unique: '1.101;OpenPDF;OpenPDFArabic-Regular',
    },
  },
];

/** The name the licence of the Arabic face keeps to its maker. */
const RESERVED_NAME = 'Plex';

const OUT_DIR = fileURLToPath(new URL('../src/pdf/fonts/', import.meta.url));

const srcIndex = process.argv.indexOf('--src');
const srcDir = resolve(srcIndex >= 0 ? (process.argv[srcIndex + 1] ?? '') : '.');
const onlyIndex = process.argv.indexOf('--only');
const only = process.argv[onlyIndex + 1];
if (srcIndex < 0 || !process.argv[srcIndex + 1] || (onlyIndex >= 0 && !only)) {
  console.error(
    'usage: node scripts/subset-noto.mjs --src <dir-of-full-faces> [--only <file-of-the-cut>]',
  );
  process.exit(1);
}

for (const face of FACES) {
  if (only !== undefined && face.file !== only) continue;
  const source = readFileSync(join(srcDir, face.source));
  const cut = face.whole
    ? source
    : Buffer.from(
        await subsetFont(source, String.fromCodePoint(...face.codes()), {
          targetFormat: 'truetype',
          ...(face.axes ? { variationAxes: face.axes } : {}),
        }),
      );
  const target = join(OUT_DIR, face.file);
  const out = face.names ? renameFace(cut, face.names, RESERVED_NAME) : cut;
  writeFileSync(target, out);
  console.log(
    `${face.file}: ${source.length} -> ${out.length} bytes, ${face.whole ? 'whole face' : `${face.codes().length} signs`}`,
  );
}
