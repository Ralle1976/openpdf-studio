import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { mediaBlock, narrow, sheet, styles, theme, workbench } from './styleSheets';

/**
 * The zones of the workbench: the narrow grid, the rail, the canvas, the
 * dialog and the panels. The base of the interface is proven in
 * `styles.test.ts`.
 */
describe('the stylesheets of the zones', () => {
  it('AT-U10 reflows to a single column with the canvas first', () => {
    const block = mediaBlock(narrow, 'max-width: 799px');
    expect(block).not.toBe('');

    const columns = block.match(/grid-template-columns:\s*([^;]+);/)?.[1] ?? '';
    expect(columns).not.toContain('var(--rail-width)');
    expect(columns).not.toContain('var(--inspector-width)');

    const areas = block.match(/grid-template-areas:([^;]+);/)?.[1] ?? '';
    expect(areas).toContain('canvas');
    expect(areas.indexOf('canvas')).toBeLessThan(areas.indexOf('rail'));
    expect(areas.indexOf('rail')).toBeLessThan(areas.indexOf('inspector'));
  });

  it('AT-U50 keeps the proportions of a thumbnail in the strip', () => {
    const block = mediaBlock(narrow, 'max-width: 799px');
    // The strip narrows the frame; the page keeps filling it in the shape of
    // the frame, whatever size the painter writes onto it inline.
    expect(block.match(/\.rail__frame\s*\{([^}]*)\}/)?.[1]).toContain('width: 88px');
    const page = sheet('workbench/rail.css').match(/^\.rail__frame > \.thumb\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(page).toContain('height: 100% !important');
  });

  it('AT-U51 keeps the export in the row of the document name', () => {
    const block = mediaBlock(narrow, 'max-width: 1023px)');
    // A basis of zero keeps the name on the first row and hands it the room that is left.
    const document = block.match(/\.toolbar__document\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(document).toContain('flex: 1 1 0');
    // The operations take the next row on their own.
    expect(block.match(/\.toolbar__ops\s*\{([^}]*)\}/)?.[1]).toContain('flex-basis: 100%');
    expect(block.match(/\.toolbar__export\s*\{([^}]*)\}/)?.[1]).toContain('margin-left: auto');
  });

  it('AT-U57 gives every colour swatch a target of 44 px', () => {
    const swatch = sheet('workbench/inspector.css').match(/\.swatch\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(swatch).toContain('width: var(--target)');
    expect(swatch).toContain('height: var(--target)');
  });

  it('AT-U56 lets the signature sheet shrink with the dialog', () => {
    const pad = sheet('workbench/signature-pad.css');
    // The frame stops at the edge of the panel and the sheet gives way inside it.
    expect(pad.match(/\.sigpad\s*\{([^}]*)\}/)?.[1]).toContain('max-width: 100%');
    expect(pad.match(/\.sigpad__canvas\s*\{([^}]*)\}/)?.[1]).toContain('min-width: 0');
  });

  it('AT-U61 hangs a dialog from a fixed top edge and keeps a line for its message', () => {
    const dialog = sheet('workbench/dialog.css');
    // Growing downwards never moves the field that is being typed in.
    expect(dialog.match(/\.dialog\s*\{([^}]*)\}/)?.[1]).toContain('align-items: flex-start');
    expect(dialog.match(/^\.dialog__message\s*\{([^}]*)\}/m)?.[1]).toContain('min-height: 18px');
  });

  it('AT-U69 keeps the stage of the empty workbench in the narrow grid', () => {
    const block = mediaBlock(narrow, 'max-width: 799px');
    // The narrow grid names no stage area: the empty workbench has to bring its own.
    const empty = block.match(/^\s*\.workbench--empty\s*\{([^}]*)\}/m)?.[1] ?? '';
    const areas = empty.match(/grid-template-areas:([^;]+);/)?.[1] ?? '';
    expect(areas).toContain('stage');
    expect(areas).not.toContain('canvas');
  });

  it('AT-U72 marks the page on the canvas with a line around its thumbnail', () => {
    const frame = sheet('workbench/rail.css').match(/\.rail__item--active \.rail__frame\s*\{([^}]*)\}/)?.[1];
    expect(frame).toContain('outline: 1px solid var(--accent)');
  });

  it('AT-U73 keeps the bar of the page operations in view while the list scrolls', () => {
    const ops = sheet('workbench/rail.css').match(/^\.rail__ops\s*\{([^}]*)\}/m)?.[1] ?? '';
    // A bar without a background would let the thumbnails show through it.
    expect(ops).toContain('position: sticky');
    expect(ops).toContain('background: var(--surface)');
  });

  it('AT-U74 lines the page operations up with the thumbnails', () => {
    const rail = sheet('workbench/rail.css');
    // A thumbnail begins at 18 px; an icon of 16 px sits 14 px inside a target
    // of 44 px, so the bar starts 3 px from the edge.
    expect(rail.match(/^\.rail__ops\s*\{([^}]*)\}/m)?.[1]).toContain('padding: 8px 8px 6px 3px');
    expect(rail.match(/^\.rail__ops \.btn\s*\{([^}]*)\}/m)?.[1]).toContain('width: var(--target)');
    // Six targets of 44 px do not fit a rail of 208 px in one row.
    expect(rail.match(/^\.rail__ops\s*\{([^}]*)\}/m)?.[1]).toContain('grid-template-columns: repeat(3, max-content)');
  });

  it('AT-U111 raises the lists and the wells of the panels to a target', () => {
    const inspector = sheet('workbench/inspector.css');
    // A row of a list is a button; a finger has to reach it.
    expect(inspector.match(/^\.docs__name\s*\{([^}]*)\}/m)?.[1]).toContain('min-height: var(--target)');
    expect(inspector.match(/^\.markuplist__item\s*\{([^}]*)\}/m)?.[1]).toContain('min-height: var(--target)');
  });

  it('AT-U80 keeps the strip of the narrow layout as tall as its pages', () => {
    const block = mediaBlock(narrow, 'max-width: 799px');
    // An automatic row leaves a scroll container with no height to grow from.
    const rows = block.match(/^\s*\.workbench\s*\{[^}]*grid-template-rows:\s*([^;]+);/m)?.[1] ?? '';
    expect(rows.match(/max\(240px, 55vh\)\s+(\S+)/)?.[1]).toBe('max-content');
  });

  it('AT-U123 gives the canvas more than half of the height of the window', () => {
    const block = mediaBlock(narrow, 'max-width: 799px');
    // Two fifths left a tablet with 472 of 1180 px and a phone with 298 of 844 px.
    const rows = block.match(/^\s*\.workbench\s*\{[^}]*grid-template-rows:\s*([^;]+);/m)?.[1] ?? '';
    expect(rows).toContain('max(240px, 55vh)');
    // The inspector keeps a third; the rail is as tall as its strip.
    expect(rows).toContain('minmax(96px, 30vh)');
    expect(block.match(/^\s*\.inspector\s*\{([^}]*)\}/m)?.[1]).toContain('max-height: 30vh');
  });

  it('AT-U81 lets no stylesheet but the canvas name the bare class of a page', () => {
    // A second rule under the same name laid the page out as two columns of
    // its own width; the shortcuts name their columns as a child of the dialog.
    const bare = /(^|[^a-z_-])\.sheet\s*\{/gm;
    expect(workbench.match(bare)?.length).toBe(1);
    expect(sheet('workbench/canvas.css')).toMatch(bare);
    expect(sheet('workbench/dialog.css')).toMatch(/^\.dialog__columns\s*\{[^}]*columns: 2/m);
  });

  it('AT-U82 grows the page stack with a page that is wider than the canvas', () => {
    // Centered inside a narrower stack the page would overflow to the left,
    // where no scroll bar can reach it.
    const stack = sheet('workbench/canvas.css').match(/\.canvas__pages\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(stack).toContain('width: max-content');
    expect(stack).toContain('min-width: 100%');
  });

  it('AT-U85 stops a page brought into view below the bar of the page operations', () => {
    // The bar is 105 px high: eight pixels above, two rows of targets, six below
    // and its line. The strip of the narrow view holds one row: 59 px.
    const rail = sheet('workbench/rail.css').match(/^\.rail\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(rail).toContain('scroll-padding-top: var(--rail-ops-height)');
    expect(theme).toMatch(/--rail-ops-height:\s*105px;/);
    const stacked = mediaBlock(narrow, 'max-width: 799px');
    expect(stacked.match(/^\s*\.rail\s*\{([^}]*)\}/m)?.[1]).toContain('--rail-ops-height: 59px');
  });

  it('AT-U86 lets the page fill its frame, whatever size the painter writes onto it', () => {
    // The frame with the shape of its page is the law: the inline size of the
    // painter would make a turned page wider than the others.
    const page = sheet('workbench/rail.css').match(/^\.rail__frame > \.thumb\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(page).toContain('width: 100% !important');
    expect(page).toContain('height: 100% !important');
  });

  it('AT-U87 paints every overlay above the bar of the page operations', () => {
    // The bar is sticky and sits in a layer of its own: an overlay that names
    // no layer is painted below it, in the narrow window over an open dialog.
    const all = [
      theme,
      ...readdirSync(join(styles, 'panels')).map((name) => sheet(`panels/${name}`)),
      workbench,
    ].join('\n');
    const bar = Number(workbench.match(/^\.rail__ops\s*\{[^}]*?z-index:\s*(\d+)/m)?.[1]);
    const overlays = [...all.matchAll(/^(\.[^{}]+)\s*\{([^}]*position:\s*fixed[^}]*)\}/gm)].map(
      ([, selector, body]) => ({
        name: selector?.trim() ?? '',
        layer: Number(body?.match(/z-index:\s*(\d+)/)?.[1]),
      }),
    );
    const layerOf = (name: string) => overlays.find((overlay) => overlay.name === name)?.layer ?? 0;

    expect(overlays.map((overlay) => overlay.name)).toEqual(
      expect.arrayContaining(['.dialog', '.banner']),
    );
    for (const { name, layer } of overlays) {
      expect(layer, name).toBeGreaterThan(bar);
    }
    // A message waits behind an open dialog.
    expect(layerOf('.dialog')).toBeGreaterThan(layerOf('.banner'));
  });

  it('Issue #110: isolates canvas and sheet stacking contexts and keeps modals above every sheet edit layer', () => {
    const canvasCss = sheet('workbench/canvas.css');
    const dialogCss = sheet('workbench/dialog.css');
    const shellCss = sheet('workbench/shell.css');
    const toolbarCss = sheet('workbench/toolbar.css');

    expect(canvasCss.match(/^\.canvas\s*\{([^}]*)\}/m)?.[1]).toContain('isolation: isolate');
    expect(canvasCss.match(/^\.sheet\s*\{([^}]*)\}/m)?.[1]).toContain('isolation: isolate');

    const dialogLayer = Number(dialogCss.match(/^\.dialog\s*\{[^}]*?z-index:\s*(\d+)/m)?.[1]);
    const bannerLayer = Number(shellCss.match(/^\.banner\s*\{[^}]*?z-index:\s*(\d+)/m)?.[1]);
    const popoverLayer = Number(toolbarCss.match(/^\.toolbar__popover\s*\{[^}]*?z-index:\s*(\d+)/m)?.[1]);

    const sheetLayers = [...canvasCss.matchAll(/^\.sheet__[a-z0-9_-]+\s*\{[^}]*?z-index:\s*(\d+)/gm)].map((m) =>
      Number(m[1]),
    );
    expect(sheetLayers.length).toBeGreaterThan(0);
    const maxSheetLayer = Math.max(...sheetLayers);

    expect(dialogLayer).toBeGreaterThan(maxSheetLayer);
    expect(dialogLayer).toBeGreaterThan(bannerLayer);
    expect(dialogLayer).toBeGreaterThan(popoverLayer);
    expect(bannerLayer).toBeGreaterThan(maxSheetLayer);
    expect(popoverLayer).toBeGreaterThan(maxSheetLayer);
  });

  it('AT-U78 keeps the count of the ink on the corner of its thumbnail', () => {
    // The count is placed against the nearest box that is positioned; that has
    // to be the frame of the thumbnail, not the row that also holds its number.
    const frame = sheet('workbench/rail.css').match(/^\.rail__frame\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(frame).toContain('position: relative');
  });

  it('AT-U93 keeps the two ways of reading the page together in the narrow window', () => {
    // On a wide window the wrapper holds no box of its own, so the two buttons
    // keep the place they had in the row of the operations.
    const wide = sheet('workbench/toolbar.css').match(/^\.toolbar__fit\s*\{([^}]*)\}/m)?.[1] ?? '';
    expect(wide).toContain('display: contents');

    // In the narrow window the pair is one item, so the rows of the operations
    // cannot separate the two.
    const narrowBlock = mediaBlock(narrow, 'max-width: 1023px)');
    const narrowRule = narrowBlock.match(/\.toolbar__fit\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(narrowRule).toContain('display: flex');
  });

  it('AT-Y07 prints the names of the way the pages lie only where the ribbon has room', () => {
    // Below the width of a small desk the two printed names cost the ribbon
    // another line as soon as the cover is offered, and the name of the way
    // itself does below 600 px (§12); the buttons keep their name for the
    // pointer and the screen reader.
    const desk = mediaBlock(narrow, 'max-width: 1023px)');
    const cover = desk.match(/\.toolbar__btn--cover \.toolbar__btnlabel\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(cover).toContain('display: none');
    expect(desk).not.toMatch(/\.toolbar__way \.toolbar__btnlabel/);

    const phone = mediaBlock(narrow, 'max-width: 599px)');
    const way = phone.match(/\.toolbar__way \.toolbar__btnlabel\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(way).toContain('display: none');

    // The German words are longer: from 1857 to 1957 px the cover with its name
    // cost the ribbon a line at a desk, 1920 px among them. There it shows its
    // icon only as well — from the sheet of the narrow windows, never from the
    // sheet of the desk.
    const german = narrow.match(
      /@media \(min-width: 1857px\) and \(max-width: 1957px\)\s*\{\s*:lang\(de\) \.toolbar__btn--cover \.toolbar__btnlabel\s*\{([^}]*)\}/,
    )?.[1];
    expect(german).toContain('display: none');

    const wide = sheet('workbench/toolbar.css');
    expect(wide).not.toMatch(/\.toolbar__way|\.toolbar__btn--cover/);
  });

  it('AT-U96 lets no rule dangle at the end of a row of the narrow toolbar', () => {
    const narrowBlock = mediaBlock(narrow, 'max-width: 1023px)');
    // A rule that stands at the edge of a row, with no group on one side of it,
    // is an ornament with no job.
    const rules = narrowBlock.match(/\.toolbar__(?:group|fit)[^{]*\{([^}]*)\}/g)?.join('\n') ?? '';
    expect(rules).toContain('border: none');
    expect(rules).not.toContain('border-left');
    expect(rules).not.toContain('border-right');
  });

  it('AT-U94 lists the pages of the output without a number of its own', () => {
    const parts = sheet('workbench/dialog.css').match(/^\.dialog__parts--pages\s*\{([^}]*)\}/m)?.[1] ?? '';
    // The pages carry their own numbers; a number of the list would contradict them.
    expect(parts).toContain('list-style: none');
  });

  it('keeps the safe area under the header in every window that lies close to the edge', () => {
    // The rules for a short window pad the header less, and used to leave the
    // safe area out: under a notch the first row of the toolbar went.
    const paddings = [...workbench.matchAll(/\.toolbar__header\s*\{([^}]*)\}/g)]
      .map(([, body]) => body ?? '')
      .filter((body) => body.includes('padding'));
    expect(paddings).toHaveLength(4);
    for (const body of paddings) expect(body).toContain('env(safe-area-inset-');
  });

  it('keeps the version of the build in the bar where the zones lie beside each other, and on the first screen', () => {
    const status = sheet('workbench/status.css');
    const stacked = mediaBlock(
      status,
      '@media (max-width: 799px), (max-width: 1023px) and (orientation: portrait)',
    );
    // Only a workbench with a document hides it, and only where the zones stack.
    expect(stacked).toMatch(/\.workbench:not\(\.workbench--empty\) \.status__version/);
    // The width of the window alone takes it from no bar.
    expect(status).not.toMatch(/@media \(max-width: 1023px\)\s*\{\s*\.status__version/);
  });

  it('gives the lines a finger taps in the help the height of a finger', () => {
    const help = sheet('panels/helpCenter.css');
    const transcript = help.match(/\.helpcenter__transcript summary\s*\{([^}]*)\}/)?.[1] ?? '';
    const question = help.match(/\.helpcenter__faqitem summary\s*\{([^}]*)\}/)?.[1] ?? '';
    // The narration and an answer open by a tap on their line: the line of
    // text alone is shorter than a finger.
    expect(transcript).toContain('min-height: var(--target)');
    expect(question).toContain('min-height: var(--target)');
  });
});
