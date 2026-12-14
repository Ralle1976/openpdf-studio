/**
 * scripts/visual-proof/pictures.mjs — where the pictures of a run go.
 *
 * The proof draws its pictures with the browser of a machine that cannot be
 * known, so the flags below take the text stack of the operating system away
 * and the picture becomes a function of the letter shapes of the fonts that
 * travel with the bundle. Two runs of the same tree on the same platform then
 * write the same picture, on every machine.
 *
 * What the flags cannot take away is the rasteriser under them: Linux draws
 * its letters with FreeType and Windows draws them with DirectWrite, and the
 * two draw the same letterforms with a different weight — measured, on the
 * edge of every glyph, with the layout standing still. So the pictures of the
 * tree are carried per platform, and a run compares its pictures with the ones
 * of its own platform.
 *
 * A run writes its pictures into a scratch directory and compares them with
 * the pictures of the tree. The tree stays clean, and the comparison says what
 * a buyer needs to know. The pictures of the tree are renewed by one command,
 * `npm run proof:commit`, and by nothing else — on the platform whose pictures
 * it renews.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { visibleDifferences } from '../picture.mjs';

/** The root the pictures of the tree live under, one directory per platform. */
export const PICTURES_ROOT = 'docs/visual-proof';

/** The directory names of the platforms that do not carry theirs. */
const PLATFORM_DIRECTORIES = { win32: 'windows', darwin: 'macos' };

/**
 * The directory of a platform under the root of the pictures of the tree.
 *
 * `process.platform` names Linux and the BSDs as they are named here;
 * Windows and macOS carry friendlier names.
 */
export function platformDirectory(platform = process.platform) {
  return PLATFORM_DIRECTORIES[platform] ?? platform;
}

/** The pictures of the tree of this platform. */
export const PICTURES = join(PICTURES_ROOT, platformDirectory());

/**
 * The flags that make the drawing of the browser the same on every machine.
 *
 * A picture of the product that differs from one machine to the next cannot
 * tell a buyer whether the product changed. The text of the interface is drawn
 * by the text stack of the operating system: with the subpixel antialiasing
 * of a screen, with the hinting of the font and with the position of a glyph
 * rounded to the pixel, two machines draw the same letter differently. The
 * flags below take those parts away — the text is drawn in grayscale, without
 * a hint and without a subpixel position, and the pages are drawn by the
 * processor and not by the card of the screen.
 */
export const DETERMINISTIC = [
  '--disable-lcd-text',
  '--disable-font-subpixel-positioning',
  '--font-render-hinting=none',
  '--force-color-profile=srgb',
  '--disable-gpu',
];

/**
 * The flag that takes the voice of the browser.
 *
 * The proofs start a real browser on a desk people work at. It starts without
 * a window, and it says nothing out loud either: a page that plays a sound
 * under a proof is heard in the room. Every start of a browser takes this flag,
 * and `tests/config/browserLaunch.test.ts` holds every start to it.
 */
export const SILENT = ['--mute-audio'];

/**
 * Where the pictures of this run are written, and whether they are compared
 * with the pictures of the tree.
 */
export function destination() {
  const out = process.argv.indexOf('--out');
  if (out > -1) {
    const dir = process.argv[out + 1];
    if (!dir) throw new Error('The flag --out wants a directory.');
    return { dir, compare: false, scratch: false };
  }
  if (process.argv.includes('--commit')) return { dir: PICTURES, compare: false, scratch: false };
  return { dir: mkdtempSync(join(tmpdir(), 'openpdf-proof-')), compare: true, scratch: true };
}

/**
 * The pictures of two directories, compared as what they show.
 *
 * The answer names every picture that differs and how far it differs, so the
 * reader knows whether the tree changed or whether the machine drew it
 * differently. A picture that only one of the two holds is a difference as
 * well: the tree that lost a picture is not the tree the run drew.
 */
export function comparePictures(written, tree) {
  const names = new Set([
    ...readdirSync(written).filter((name) => name.endsWith('.png')),
    ...readdirSync(tree).filter((name) => name.endsWith('.png')),
  ]);
  const differences = [];
  for (const name of [...names].sort()) {
    if (!existsSync(join(written, name)) || !existsSync(join(tree, name))) {
      differences.push({ name, count: -1 });
      continue;
    }
    const count = visibleDifferences(readFileSync(join(written, name)), readFileSync(join(tree, name)));
    if (count > 0) differences.push({ name, count });
  }
  return differences;
}
