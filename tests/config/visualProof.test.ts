import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROOF = join(ROOT, 'scripts', 'visual-proof.mjs');
const PICTURES_MODULE = join(ROOT, 'scripts', 'visual-proof', 'pictures.mjs');

/**
 * The proof script and the browser flags it hands to Chromium.
 */
function launchArguments(): string[] {
  const source = readFileSync(PROOF, 'utf8');
  const flags = /chromium\.launch\(\{[^}]*args:\s*\[([^\]]*)\]/.exec(source);
  if (!flags) throw new Error('the proof launches the browser without arguments');
  return [...flags[1]!.matchAll(/'([^']+)'/g)].map((match) => match[1]!);
}

describe('the visual proof', () => {
  it('AT-H08 paints the pictures in tiles of one, so a run repeats itself', () => {
    // Partial rasterisation paints a layer in tiles, and the tile boundary
    // rounds the antialiasing of a rounded border differently from one run to
    // the next. The border of the "Strip metadata" button then sits on
    // different pixels and the picture changes although nothing in the
    // workbench did.
    expect(launchArguments()).toContain('--disable-partial-raster');
  });

  it('AT-H09 starts its preview next to a preview of the tree that is open', () => {
    // The command lock of Vite refuses a second preview for a tree: a preview
    // that a developer has open would leave the proof waiting for a server
    // that never starts.
    expect(readFileSync(PROOF, 'utf8')).toMatch(/'preview',[^\]]*'--bypass-lock'/);
  });

  it('AT-H10 and AT-U108 measure the layout between a phone and a desk before the shots', () => {
    // The measurement lives in a module of its own. A proof that stopped
    // calling it would still write its pictures, and the defect it stands for
    // — a control outside the window — would come back unnoticed.
    const driver = readFileSync(PROOF, 'utf8');
    const measured = driver.indexOf('await checkLayout(page);');
    expect(measured).toBeGreaterThan(0);
    expect(measured).toBeLessThan(driver.indexOf('tablet-workbench.png'));

    // The criterion names the sizes, so the test names them as well.
    const checks = readFileSync(
      join(ROOT, 'scripts', 'visual-proof', 'layout-checks.mjs'),
      'utf8',
    );
    for (const width of [375, 412, 667, 800, 820, 960, 1024]) {
      expect(checks).toContain(`width: ${width},`);
    }
    // The pictures show no page turned onto its side, so the number of such a
    // page is measured in a window of its own.
    expect(driver).toContain('await checkTurnedPage(context, BASE, bytes);');

    // The first screen is measured before a document is opened — at the desk
    // and as a phone, with a finger instead of a mouse — and its pictures are
    // written by name, as are the view a document opens with and the refused
    // file.
    const firstScreen = driver.indexOf('await checkFirstRun(page, phonePage);');
    expect(firstScreen).toBeGreaterThan(0);
    expect(firstScreen).toBeLessThan(driver.indexOf("waitForSelector('.sheet__canvas')"));
    expect(driver).toContain('hasTouch: true');
    for (const name of [
      'first-run.png',
      'first-run-phone.png',
      'as-opened.png',
      'error-banner.png',
    ]) {
      expect(driver).toContain(`'${name}'`);
    }
  });

  it('AT-U111, AT-U114 and AT-U123 measure the targets, the tools and the share of the canvas', () => {
    const driver = readFileSync(PROOF, 'utf8');
    // A picture shows a small button only to somebody who looks closely, so
    // the promise is measured: after a document opens, the tools of the
    // inspector stand in view.
    const inspector = driver.indexOf('await checkInspector(page);');
    expect(inspector).toBeGreaterThan(0);
    expect(inspector).toBeLessThan(driver.indexOf("'as-opened.png'"));

    const checks = readFileSync(
      join(ROOT, 'scripts', 'visual-proof', 'layout-checks.mjs'),
      'utf8',
    );
    // Every control a finger has to reach is a target of 44 × 44 px.
    expect(checks).toContain('under 44 x 44 px');
    // The page takes more than half of the height of a stacked window.
    expect(checks).toContain('under half of the');
    // A page brought into view stops below a bar whose height the layout owns.
    expect(checks).toContain('scrollPaddingTop');
  });

  it('AT-U128 measures the well of the watermark against the panel it stands on', () => {
    // The default ink of the mark is the colour of the panel, so a well of the
    // panel is a square with a border and nothing readable inside. The proof
    // reads the rendered surface of the well — the stylesheet alone would not
    // show that it reached the browser — and it reads it after the watermark
    // is switched on, because the first screen has no well.
    const driver = readFileSync(PROOF, 'utf8');
    const enabled = driver.indexOf("getByLabel('Watermark the exported pages').check()");
    expect(enabled).toBeGreaterThan(0);
    expect(driver.indexOf('await checkLayout(page);')).toBeGreaterThan(enabled);

    const checks = readFileSync(
      join(ROOT, 'scripts', 'visual-proof', 'layout-checks.mjs'),
      'utf8',
    );
    expect(checks).toContain("document.querySelector('.watermarkpanel__colour')");
    expect(checks).toContain('the colour well of the watermark is the panel it stands on');
  });

  it('AT-T26, AT-T27, AT-T28 and AT-T29 reload the page and find the kept work, or the warning', () => {
    // The promises live in a module of its own, as the layout checks do: a
    // proof that stopped calling it would still write its pictures.
    const driver = readFileSync(PROOF, 'utf8');
    const kept = driver.indexOf('await checkKeptWork(page, OUT);');
    expect(kept).toBeGreaterThan(driver.indexOf("'error-banner.png'"));
    expect(driver.indexOf('await checkNotKept(browser, BASE, bytes);')).toBeGreaterThan(kept);

    const checks = readFileSync(
      join(ROOT, 'scripts', 'visual-proof', 'kept-work.mjs'),
      'utf8',
    );
    expect(checks).toContain('page.reload(');
    // The change of AT-T28 is made right before the page is left.
    const rushed = checks.indexOf("fill('Kept across a reload')");
    expect(rushed).toBeGreaterThan(0);
    expect(checks.indexOf('page.reload(', rushed)).toBeGreaterThan(rushed);
    // Whether the browser asks is read from the questions it puts, not assumed.
    expect(checks).toContain("page.on('dialog'");
    expect(checks).toContain("'beforeunload'");
    expect(checks).toContain("'kept-work.png'");
  });

  it('AT-T43 measures the switch of the keeping where it stands, and AT-T34, AT-T35, AT-T36 and AT-T37 walk it once', () => {
    const checks = readFileSync(
      join(ROOT, 'scripts', 'visual-proof', 'layout-checks.mjs'),
      'utf8',
    );
    // The row of the switch is the target at every size the proof visits: the
    // checkbox alone is too small for a finger.
    expect(checks).toContain('.workbench .keepswitch__row');

    const kept = readFileSync(
      join(ROOT, 'scripts', 'visual-proof', 'kept-work.mjs'),
      'utf8',
    );
    expect(kept).toContain("const SWITCH = 'Keep unsaved work in this browser';");
    expect(kept).toContain("getByRole('switch', { name: SWITCH })");
    // What the keeping does, and what the switch costs. The keeping is
    // opt-in: the word says nothing is stored before it is turned on.
    expect(kept).toContain("'stored in this browser unless'");
    expect(kept).toContain("'kept in the browser profile'");
    expect(kept).toContain("'not encrypted'");
    expect(kept).toContain("'a reload or a closed tab loses the unsaved work'");
    // The question is read from the dialogs the page puts, and the copy is
    // read from the store of the browser, not from what the page says.
    expect(kept).toContain("'Turn the keeping off?'");
    expect(kept).toContain('getAllKeys');

    const driver = readFileSync(PROOF, 'utf8');
    expect(driver).toContain("await checkSwitch(phonePage, 'first screen of a phone')");
    expect(driver).toContain("await checkSwitch(page, 'first screen')");
    expect(driver).toContain("await checkSwitch(page, 'inspector')");
    expect(driver.indexOf('await checkSwitchOff(browser, BASE, bytes);')).toBeGreaterThan(
      driver.indexOf('await checkNotKept(browser, BASE, bytes);'),
    );
    // The way out of everything is walked once against the bundle, after the
    // walk of the switch.
    expect(driver).toContain('await checkClearAll(browser, BASE, bytes);');
    expect(driver.indexOf('await checkClearAll(browser, BASE, bytes);')).toBeGreaterThan(
      driver.indexOf('await checkSwitchOff(browser, BASE, bytes);'),
    );
    // The walk reads the button from the workbench, the question from the
    // dialogs the page puts, and the store of the browser, not from what the
    // page says.
    expect(kept).toContain("getByRole('button', { name: 'Close everything and clear this browser' }");
    expect(kept).toContain("'throw away what is kept in this browser'");
    expect(kept).toContain("'All documents were closed. Nothing is kept in this browser.'");
  });

  it('AT-H14 renews the pictures of the tree only by the command that says so', () => {
    // A run that writes into the tree rewrites the pictures it is compared
    // with, and the next run finds its own drawings and calls them the
    // pictures of the tree. The pictures of the tree are renewed by one
    // command, and a run without a flag writes into a scratch directory.
    const pictures = readFileSync(PICTURES_MODULE, 'utf8');
    expect(pictures).toContain("'--commit'");
    expect(pictures).toContain("'--out'");
    expect(pictures).toContain('mkdtempSync');

    // And the run compares its pictures with the ones of the tree, and says so
    // when they differ.
    const driver = readFileSync(PROOF, 'utf8');
    expect(driver).toContain('comparePictures');
    expect(driver).toContain('process.exitCode = 1');
  });

  it('AT-H15 draws the picture without the text stack of the operating system', () => {
    // The letters of the interface are drawn by the operating system, and two
    // machines draw them differently. The flags take the subpixel antialiasing,
    // the hinting and the subpixel position away, so the picture is a function
    // of the letter shapes of the fonts that travel with the bundle.
    const source = readFileSync(PICTURES_MODULE, 'utf8');
    for (const flag of [
      '--disable-lcd-text',
      '--disable-font-subpixel-positioning',
      '--font-render-hinting=none',
      '--force-color-profile=srgb',
      '--disable-gpu',
    ]) {
      expect(source, flag).toContain(`'${flag}'`);
    }
    // The flags have to reach the browser, not stand in the source.
    const driver = readFileSync(PROOF, 'utf8');
    expect(driver).toContain('...DETERMINISTIC');
  });

  it('Issues #118 and #119: measures form field touch targets at 393x852 and hilfe.html sticky-topbar anchors', () => {
    const driver = readFileSync(PROOF, 'utf8');
    expect(driver).toContain('await checkFormFieldsTouch(browser, BASE);');
    expect(driver).toContain('await checkHilfeAnchors(browser, BASE);');
    const checks = readFileSync(
      join(ROOT, 'scripts', 'visual-proof', 'form-help-checks.mjs'),
      'utf8',
    );
    expect(checks).toContain('open-form-demo');
    expect(checks).toContain('width: 393, height: 852');
    expect(checks).toContain('elementFromPoint');
    expect(checks).toContain('hilfe.html');
  });
});
