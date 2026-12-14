import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { mediaBlock, shell, styles, theme, workbench } from './styleSheets';

/**
 * The base of the interface: the tokens, the shell and the rules that hold for
 * the whole workbench. The rules of the zones themselves are proven in
 * `zoneStyles.test.ts`.
 */
describe('the stylesheets', () => {
  it('AT-U08 disables every transition for reduced motion', () => {
    const block = mediaBlock(theme, 'prefers-reduced-motion: reduce');
    expect(block).not.toBe('');
    expect(block).toContain('transition-duration: 0ms');
    expect(block).toContain('animation-duration: 0ms');
  });

  it('AT-U64 gives a native radio or box the accent of the workbench', () => {
    const controls = theme.match(/input\[type='radio'\],\s*input\[type='checkbox'\]\s*\{([^}]*)\}/)?.[1];
    expect(controls).toContain('accent-color: var(--accent)');
  });

  it('AT-U66 takes the accent off a primary button that is disabled', () => {
    const idle = theme.match(/\.btn--primary:disabled\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(idle).toContain('background: var(--surface-sunken)');
    expect(idle).toContain('color: var(--text-disabled)');
    expect(idle).not.toContain('--accent');
  });

  it('AT-U113 draws a control that is off instead of fading it', () => {
    // An opacity blends the words into whatever they stand on: the state of the
    // control then depends on the panel behind it, and the two states of a
    // button ended 1.53:1 apart.
    const off = theme.match(/^\.btn:disabled\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(off).toContain('background: var(--surface-sunken)');
    expect(off).toContain('color: var(--text-disabled)');
    expect(off).toContain('cursor: not-allowed');
    expect(off).not.toContain('opacity');
  });

  it('AT-U111 makes every button and every field a target of 44 px', () => {
    // A 28 px button is a target for a mouse only.
    const button = theme.match(/^\.btn\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(button).toContain('height: var(--target)');
    expect(button).toContain('min-width: var(--target)');
  });

  it('AT-U91 marks the field of a message in the colour of the message', () => {
    // aria-invalid alone is there for a screen reader and invisible to everybody else.
    const rule = theme.match(/^\.input\[aria-invalid='true'\]\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(rule).toContain('border-color: var(--danger)');
  });

  it('AT-U105 sets an example of what to type in the mono face of the interface', () => {
    // An element without a rule of its own takes the face the browser keeps
    // for code, which is not the face of the workbench.
    const rule = theme.match(/^code\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(rule).toContain('font-family: var(--font-mono)');
  });

  it('keeps the three working zones side by side on a wide screen', () => {
    expect(shell).toContain("'rail canvas inspector'");
    expect(shell).toContain('var(--rail-width)');
    expect(shell).toContain('var(--inspector-width)');
  });

  it('uses the shadow of the paper and nothing else', () => {
    const shadows = workbench.match(/box-shadow:[^;]+;/g) ?? [];
    expect(shadows.length).toBeGreaterThan(0);
    for (const shadow of shadows) {
      expect(shadow).toContain('var(--shadow-sheet)');
    }
  });

  it('never uses transition-all or a rounded-xl container', () => {
    expect(workbench).not.toContain('transition-all');
    expect(theme).not.toContain('transition-all');
    expect(workbench).not.toContain('rounded-2xl');
  });

  it('never names the face of the interface where a page draws what it measured', () => {
    // The wrap is decided with the family the drawing stands at. A rule that
    // names the face of the interface under a text the drawing measures would
    // leave the two apart: the lines the page breaks would not be the lines
    // the drawing keeps. The family comes from the drawing, in one place.
    for (const rule of ['.field__value', '.burn__text']) {
      const block = workbench.match(new RegExp(`${rule}\\s*\\{([^}]*)\\}`, 'm'))?.[1] ?? '';
      expect(block).not.toContain('var(--font-ui)');
    }
  });

  it('imports every sheet that lies in the folders of the styles', () => {
    const entry = readFileSync(fileURLToPath(new URL('../../src/main.tsx', import.meta.url)), 'utf8');
    const imported = [...entry.matchAll(/^import '\.\/styles\/(.+\.css)';$/gm)].map(([, path]) => path);
    const onDisk = ['workbench', 'panels'].flatMap((dir) =>
      readdirSync(join(styles, dir)).map((name) => `${dir}/${name}`),
    );
    expect(imported.sort()).toEqual(['theme.css', ...onDisk.filter((path) => path.endsWith('.css'))].sort());
  });
});
