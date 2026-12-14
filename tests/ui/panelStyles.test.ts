import { describe, expect, it } from 'vitest';

import { sheet, theme } from './styleSheets';

/**
 * The panels of the inspector: the watermark, the metadata and the form. The
 * zones of the workbench are proven in `zoneStyles.test.ts`.
 */
describe('the stylesheets of the panels', () => {
  it('AT-U75 gives the label of a check box the height of a target', () => {
    // The box stays at the size of the browser; the label around it is the target.
    for (const file of ['panels/bates.css', 'panels/watermark.css', 'panels/form.css']) {
      const toggle = sheet(file).match(/__toggle\s*\{([^}]*)\}/)?.[1];
      expect(toggle, file).toContain('min-height: var(--target)');
    }
    // The row of a form field is a label as well.
    const field = sheet('panels/form.css').match(/\.formpanel__check\s*\{([^}]*)\}/)?.[1];
    expect(field).toContain('min-height: var(--target)');
  });

  it('AT-U76 lets a long name of a program wrap instead of ending in dots', () => {
    const text = sheet('panels/metadata.css').match(/^\.metadatapanel__text\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(text).not.toContain('white-space: nowrap');
    expect(text).toContain('-webkit-line-clamp: 3');
  });

  it('AT-U90 reads a wrapped value of the properties from the left', () => {
    // A wrapped value that is flush right staggers its lines into a ragged left edge.
    const text = sheet('panels/metadata.css').match(/^\.metadatapanel__text\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(text).toContain('text-align: left');
  });

  it('AT-U92 breaks a value of the properties at a boundary of the text', () => {
    const text = sheet('panels/metadata.css').match(/^\.metadatapanel__text\s*\{([^}]*)\}/m)?.[1] ?? '';
    // A break in the middle of a word cuts the name of a program in two, and two
    // values of the same name would break in two different places.
    expect(text).toContain('overflow-wrap: normal');
    expect(text).not.toContain('overflow-wrap: anywhere');

    // A value that carries no boundary at all is broken anywhere, or the panel
    // would cut it off at its edge.
    const long = sheet('panels/metadata.css').match(/^\.metadatapanel__text--long\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(long).toContain('overflow-wrap: break-word');
  });

  it('AT-U95 gives the value of a property the whole width of the panel', () => {
    const meta = sheet('panels/metadata.css');
    // A value that shares its row with the label gets half the panel, and a long
    // path would be cut at the edge of it.
    const row = meta.match(/^\.metadatapanel__value\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(row).toContain('flex-wrap: wrap');
    expect(meta.match(/^\.metadatapanel__text\s*\{([^}]*)\}/m)?.[1]).toContain('flex: 1 1 100%');
  });

  it('AT-U128 stands the colour well of the watermark on paper', () => {
    // The default ink of the mark is #1b1f27, the colour of the panel it stands
    // on: a well of the panel leaves a square with a border and nothing inside
    // that anybody could read. The well shows the colour on the paper the
    // mark is written on, so a dark mark and a white one are both told from
    // the panel around them.
    const well = sheet('panels/watermark.css').match(/^\.watermarkpanel__colour\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(well).toContain('background: var(--paper)');
    // The ring of paper has to be wide enough to be seen beside the swatch of
    // the browser, which fills the content box of the well.
    expect(well).toContain('padding: 4px');

    const preview = sheet('panels/watermark.css').match(/^\.watermarkpanel__sheet\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(preview).toContain('fill: var(--paper)');

    // The token is the paper of the page, not another grey of the panel.
    expect(theme.match(/--paper:\s*(#[0-9a-fA-F]{6})\s*;/)?.[1]?.toLowerCase()).toBe('#ffffff');
  });
});
