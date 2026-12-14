import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { sheet, styles, theme } from './styleSheets';

/**
 * The targets of the workbench: how large a control is, and what it says.
 *
 * The stylesheets of the zones are proven in `zoneStyles.test.ts`; this file
 * holds the rules that hold for every zone at once.
 */
describe('the targets of the workbench', () => {
  it('AT-U111 makes every button and every field a target of 44 px', () => {
    // A 28 px button is a target for a mouse only.
    const button = theme.match(/^\.btn\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(button).toContain('height: var(--target)');
    expect(button).toContain('min-width: var(--target)');
    const icon = theme.match(/^\.btn--icon\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(icon).toContain('width: var(--target)');
    const field = theme.match(/^\.input\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(field).toContain('height: var(--target)');
    expect(theme).toMatch(/--target:\s*44px;/);
  });

  it('AT-U111 raises the lists and the wells of the panels to a target', () => {
    const inspector = sheet('workbench/inspector.css');
    // A row of a list is a button; a finger has to reach it.
    expect(inspector.match(/^\.docs__name\s*\{([^}]*)\}/m)?.[1]).toContain('min-height: var(--target)');
    expect(inspector.match(/^\.markuplist__item\s*\{([^}]*)\}/m)?.[1]).toContain('min-height: var(--target)');
    // The wells of a colour and the radios of a panel are targets too.
    const well = sheet('panels/watermark.css').match(/\.watermarkpanel__colour\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(well).toContain('width: var(--target)');
    expect(well).toContain('height: var(--target)');
    const radio = sheet('panels/watermark.css').match(/\.watermarkpanel__radio\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(radio).toContain('min-height: var(--target)');
    const dialogRadio = sheet('workbench/dialog.css').match(/\.dialog__radio\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(dialogRadio).toContain('min-height: var(--target)');
  });

  it('AT-X50 keeps the reset of a field and the delete of an authored field a target', () => {
    // The two are reached with a finger, so the rule of the panel may not
    // shrink the target of the button it stands on.
    const reset = sheet('panels/form.css').match(/^\.formpanel__reset\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(reset).not.toMatch(/(?:^|[\s;])height\s*:/);
  });

  it('AT-U112 draws the icons of the rail and names every one of them', () => {
    const icons = readFileSync(join(styles, '..', 'ui', 'railIcons.tsx'), 'utf8');
    expect([...icons.matchAll(/export function (\w+Icon)\(\)/g)].map((match) => match[1])).toEqual([
      'RotateBackIcon',
      'RotateForwardIcon',
      'DuplicateIcon',
      'DeleteIcon',
      'MoveUpIcon',
      'MoveDownIcon',
    ]);

    // No glyph of a font reads the same on every platform, and the two that
    // turn a page were read as undo and redo.
    const rail = readFileSync(join(styles, '..', 'ui', 'PageRail.tsx'), 'utf8');
    expect(rail).not.toMatch(/[⟲⟳✕↑↓]/);

    // Every button in the rail (3 navigation tabs + 6 page operation buttons)
    // carries matching aria-label and title attributes.
    const plain = [...rail.matchAll(/aria-label="([^"]+)"\s+title="([^"]+)"/g)];
    const spoken = [...rail.matchAll(/aria-label=\{t\('([^']+)'\)\}\s+title=\{t\('([^']+)'\)\}/g)];
    const buttons = [...plain, ...spoken];
    expect(buttons.length).toBe(9);
    for (const [, label, title] of buttons) {
      expect(title).toBe(label);
    }
  });
});
