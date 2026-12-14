import { describe, expect, it } from 'vitest';

import { mediaBlock, sheet } from './styleSheets';

const shell = sheet('workbench/shell.css');
const toolbar = sheet('workbench/toolbar.css');
const narrow = sheet('workbench/narrow.css');
// The rules of the toolbar up to 1023 px, and the rules of the stacked view
// wherever its query applies.
const split = mediaBlock(narrow, 'max-width: 1023px)');
const stacked = mediaBlock(narrow, 'max-width: 799px');

describe('the layout between a phone and a desk', () => {
  it('AT-U98 stacks the zones wherever three columns would leave the page a sliver', () => {
    // The rail and the inspector take 496 px together. Below 800 px they would
    // leave the page under 304 px — on a large phone nothing at all. A portrait
    // window up to 1023 px is a tablet and reads better with the whole width.
    expect(narrow).toMatch(/^@media \(max-width: 799px\), \(max-width: 1023px\) and \(orientation: portrait\)/m);
    const columns = stacked.match(/^\s*\.workbench\s*\{[^}]*grid-template-columns:\s*([^;]+);/m)?.[1];
    expect(columns).toBe('minmax(0, 1fr)');
  });

  it('AT-U99 lets the toolbar break its row instead of running out of the window', () => {
    // Desktop header + ribbon rows wrap cleanly instead of pushing export out of the window.
    expect(toolbar.match(/^\.toolbar\s*\{([^}]*)\}/m)?.[1]).toContain('flex-direction: column');
    expect(toolbar.match(/^\.toolbar__header\s*\{([^}]*)\}/m)?.[1]).toContain('flex-wrap: wrap');
    const actions = toolbar.match(/^\.toolbar__actions\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(actions).toContain('flex-wrap: wrap');
    expect(actions).toContain('margin-left: auto');
    // Up to 1023 px the actions block dissolves so export stays on the row of the document name.
    expect(split.match(/\.toolbar__actions\s*\{([^}]*)\}/)?.[1]).toContain('display: contents');
    const ops = split.match(/\.toolbar__ops\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(ops).toContain('flex-basis: 100%');
    expect(ops).toContain('flex-wrap: wrap');
    expect(split.match(/\.toolbar__export\s*\{([^}]*)\}/)?.[1]).toContain('margin-left: auto');
    // The row of the grid follows the toolbar once it has grown.
    expect(shell.match(/^\.workbench\s*\{[^}]*grid-template-rows:\s*([^;]+);/m)?.[1]).toBe(
      'auto minmax(0, 1fr) var(--status-height)',
    );
  });

  it('AT-U100 sets the number of a page under its thumbnail, on the line of the other numbers', () => {
    // Beside the thumbnail the number spends 42 px of the strip on every page:
    // three of six pages fit a phone, and the last number is cut in half.
    const item = stacked.match(/\.rail__item\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(item).toContain('flex-direction: column');
    const meta = stacked.match(/\.rail__meta\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(meta).toContain('flex-direction: row');
    // A page turned onto its side is a flat thumbnail. Its number hung in the
    // air above the line of the other numbers; it now stands on the line.
    expect(meta).toContain('margin-top: auto');
  });

  it('AT-U101 keeps the rows of the toolbar at consistent spacing', () => {
    expect(toolbar.match(/^\.toolbar__header\s*\{([^}]*)\}/m)?.[1]).toContain('gap: 8px 12px');
    expect(toolbar.match(/^\.toolbar__actions\s*\{([^}]*)\}/m)?.[1]).toContain('gap: 8px 10px');
    expect(split.match(/\.toolbar__ops\s*\{([^}]*)\}/)?.[1]).toContain('row-gap: 8px');
  });

  it('AT-U102 keeps document assembly operations in a non-wrapping pair group', () => {
    const pair = toolbar.match(/^\.toolbar__pair\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(pair).toContain('display: flex');
    expect(pair).toContain('gap: 4px');
    expect(pair).not.toContain('wrap');
  });

  it('AT-U103 gives the row of a phone to the name of the document, not to the name of the app', () => {
    // The name of the app takes 97 px; beside it a name of nineteen letters
    // and the marker of the unsaved document were cut at 375 px.
    const phone = mediaBlock(narrow, 'max-width: 479px)');
    expect(phone).not.toBe('');
    expect(phone.match(/\.toolbar__title\s*\{([^}]*)\}/)?.[1]).toContain('display: none');
    // The mark of the app stays.
    expect(phone).not.toContain('.toolbar__mark');
  });

  it('AT-U104 cuts the name of the document only where its row is too narrow for it', () => {
    // A cap of its own cut a name of 407 px to an ellipsis in a row that had
    // 600 px of air. The name now takes the room of its row; the row gives way
    // by shrinking, which a flex item refuses to do below its content unless
    // it is allowed to.
    const document = toolbar.match(/^\.toolbar__document\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(document).toContain('min-width: 0');
    const name = toolbar.match(/^\.toolbar__name\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(name).toContain('text-overflow: ellipsis');
    expect(name).not.toContain('max-width');
  });
});
