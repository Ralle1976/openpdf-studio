import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { BURN_INK, DEFAULT_BURN_INK, DEFAULT_MARKUP_INK, MARKUP_INK } from '../../src/core/palette';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SRC = join(ROOT, 'src');

/** Every file of the source tree. */
function sourceFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...sourceFiles(path));
    else found.push(path);
  }
  return found;
}

// Read when they are first asked for, not once per colour: read for every
// colour, the walk took two seconds on a busy worker and once ran out of
// the five a test has.
let sourceTree: readonly (readonly [file: string, text: string])[] | undefined;

/** The files of the tree that write the given text. */
function carriersOf(text: string): string[] {
  sourceTree ??= sourceFiles(SRC).map(
    (file) => [relative(ROOT, file).replace(/\\/g, '/'), readFileSync(file, 'utf8')] as const,
  );
  return sourceTree.filter(([, content]) => content.includes(text)).map(([file]) => file);
}

describe('the ink palette', () => {
  it('AT-U124 writes the six annotation colours in one place', () => {
    // The stylesheet used to declare six tokens for the palette of the
    // annotations — and no rule ever read them. The colours themselves were
    // written out twice in the interface, and the accents of the note tool
    // were a second spelling of the accent of the theme.
    const theme = readFileSync(join(SRC, 'styles', 'theme.css'), 'utf8');
    expect(theme).not.toMatch(/--mark-/);

    expect(MARKUP_INK.map((ink) => ink.name)).toEqual([
      'Amber',
      'Green',
      'Cyan',
      'Magenta',
      'Blue',
      'Red',
    ]);
    for (const ink of MARKUP_INK) {
      expect(carriersOf(ink.color), ink.name).toEqual(['src/core/palette.ts']);
    }

    // The accent belongs to the theme, so the interface asks for it by name.
    expect(theme).toMatch(/--accent:\s*#0f9c8e;/);
    // The note carries the accent as *content*: the colour goes into the PDF,
    // and a variable of the stylesheet does not reach into it. The accent is
    // therefore spelled twice on purpose — the interface asks the theme by
    // name, the content carries its literal in the palette (§4.7).
    expect(carriersOf('#0f9c8e').sort()).toEqual(['src/core/palette.ts', 'src/styles/theme.css']);
  });

  it('AT-U124 names the colours of the design in the design', () => {
    // The six annotation colours are §4.7 of the wall. The design and the
    // code have to say the same thing.
    const design = readFileSync(join(ROOT, 'DESIGN.md'), 'utf8');
    for (const ink of MARKUP_INK) {
      expect(design, ink.name).toContain(`\`${ink.color}\``);
    }
  });

  it('AT-U124 reads the burned ink on white paper', () => {
    // Burned ink starts dark, and cyan is left out: a cyan word cannot be
    // read on white paper.
    expect(BURN_INK.slice(0, 2).map((ink) => ink.name)).toEqual(['Slate', 'Black']);
    expect(BURN_INK.map((ink) => ink.name)).not.toContain('Cyan');
    expect(DEFAULT_BURN_INK.name).toBe('Slate');
    expect(DEFAULT_MARKUP_INK.name).toBe('Amber');
  });
});
