import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { AA_BODY, AA_UI, contrastRatio } from '../../src/core/contrast';
import { DEFAULT_WATERMARK } from '../../src/core/watermark';
import { sheet } from '../ui/styleSheets';

const themeCss = readFileSync(fileURLToPath(new URL('../../src/styles/theme.css', import.meta.url)), 'utf8');

/** The colour tokens of the stylesheet, read from the file itself. */
const tokens = new Map<string, string>();
for (const match of themeCss.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
  tokens.set(match[1]!, match[2]!);
}

function token(name: string): string {
  const value = tokens.get(name);
  if (!value) throw new Error(`The stylesheet has no --${name} token.`);
  return value;
}

/** Text and its surface. The muted level labels fields at 11 px, so it is text too. */
const BODY_PAIRS: [string, string][] = [
  ['text-1', 'canvas'],
  ['text-1', 'surface'],
  ['text-1', 'surface-raised'],
  ['text-1', 'surface-active'],
  ['text-2', 'canvas'],
  ['text-2', 'surface'],
  ['text-2', 'surface-raised'],
  ['text-2', 'surface-active'],
  ['text-3', 'canvas'],
  ['text-3', 'surface'],
  ['text-3', 'surface-raised'],
  ['text-3', 'surface-active'],
  ['accent-ink', 'accent'],
];

/** Interface chrome and status colours against their surface. */
const UI_PAIRS: [string, string][] = [
  ['accent', 'canvas'],
  ['accent', 'surface'],
  ['accent-bright', 'canvas'],
  ['accent-bright', 'surface'],
  ['success', 'surface'],
  ['warning', 'surface'],
];

describe('contrast of the design tokens', () => {
  it('AT-U09 keeps body text at AA against every surface', () => {
    for (const [foreground, background] of BODY_PAIRS) {
      const ratio = contrastRatio(token(foreground), token(background));
      expect(ratio, `${foreground} on ${background}`).toBeGreaterThanOrEqual(AA_BODY);
    }
  });

  it('AT-U65 keeps the message of a dialog at AA against every panel', () => {
    // The message is small text under a field; the panel is the only surface
    // it ever lies on.
    for (const background of ['surface', 'surface-raised']) {
      const ratio = contrastRatio(token('danger'), token(background));
      expect(ratio, `danger on ${background}`).toBeGreaterThanOrEqual(AA_BODY);
    }
  });

  it('AT-U09 keeps interface chrome at AA against every surface', () => {
    for (const [foreground, background] of UI_PAIRS) {
      const ratio = contrastRatio(token(foreground), token(background));
      expect(ratio, `${foreground} on ${background}`).toBeGreaterThanOrEqual(AA_UI);
    }
  });

  it('AT-U09 reads a colour in every notation', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#0e1014', '#0e1014')).toBeCloseTo(1, 5);
  });

  it('AT-U113 tells a control that is off from a control that is on', () => {
    // A blend towards the surface left the two states 1.53:1 apart — both AA,
    // and neither told from the other.
    const on = contrastRatio(token('text-2'), token('surface-raised'));
    const off = contrastRatio(token('text-disabled'), token('surface-sunken'));
    expect(off, 'the words of a control that is off').toBeGreaterThanOrEqual(AA_UI);
    expect(on - off, 'the distance between the two states').toBeGreaterThanOrEqual(3);
  });

  it('AT-U113 gives a control that is off a surface of its own', () => {
    // The surface is the second half of the signal: a control that is off is
    // sunk below the panel it stands on, not raised above it.
    expect(contrastRatio(token('surface-raised'), token('surface-sunken'))).toBeGreaterThan(1.05);
  });

  it('AT-U138 tells a deleted page by its frame and its number, not by fading it', () => {
    // At 42 % the number of a deleted page stood at 2.4:1 and its frame at
    // 1.3:1 — a page was made unreadable to say that it is gone.
    const rail = sheet('workbench/rail.css');
    const rules = [...rail.matchAll(/\.rail__item--deleted[^{]*\{([^}]*)\}/g)];
    expect(rules.length, 'the rules of a deleted page').toBeGreaterThan(0);
    for (const [, body] of rules) expect(body).not.toMatch(/opacity/);

    const frame = rail.match(/^\.rail__item--deleted \.rail__placeholder\s*\{([^}]*)\}/m)?.[1] ?? '';
    const ink = frame.match(/border-color:\s*var\(--([a-z0-9-]+)\)/)?.[1];
    expect(ink, 'the frame of a deleted page has a colour of its own').toBeTruthy();

    const number = rail.match(/^\.rail__number\s*\{([^}]*)\}/m)?.[1] ?? '';
    const numberInk = number.match(/color:\s*var\(--([a-z0-9-]+)\)/)?.[1];
    expect(numberInk).toBeTruthy();

    for (const surface of ['surface', 'surface-raised', 'surface-active']) {
      expect(contrastRatio(token(ink!), token(surface)), `${ink} on ${surface}`).toBeGreaterThanOrEqual(AA_UI);
      expect(
        contrastRatio(token(numberInk!), token(surface)),
        `the number on ${surface}`,
      ).toBeGreaterThanOrEqual(AA_BODY);
    }

    // The cross in the frame is drawn in the colour of the frame, and the
    // number carries a line through it.
    const cross = rail.match(/^\.rail__placeholder svg\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(cross).toContain(`stroke: var(--${ink})`);
    expect(
      rail.match(/^\.rail__item--deleted \.rail__number\s*\{([^}]*)\}/m)?.[1],
    ).toContain('text-decoration: line-through');
  });

  it('AT-U128 reads the colour of the watermark on the paper it is written on', () => {
    // The default ink of the mark is the colour of the panel, so the well has
    // to carry the paper: the ink against the paper, and the paper against the
    // panel around it, are both told apart.
    expect(contrastRatio(DEFAULT_WATERMARK.color, token('paper'))).toBeGreaterThanOrEqual(AA_UI);
    expect(contrastRatio(token('paper'), token('surface-raised'))).toBeGreaterThanOrEqual(AA_UI);
  });
});
