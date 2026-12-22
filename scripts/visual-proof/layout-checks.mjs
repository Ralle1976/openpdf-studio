/**
 * scripts/visual-proof/layout-checks.mjs — what the proof measures before a shot.
 *
 * A screenshot shows a defect only to somebody who looks closely, so the
 * promises of the layout are measured in the page: the pages of the strip keep
 * their proportions (AT-U50), the name of the document shares a row with the
 * export (AT-U51), and between a phone and a desk no control leaves the window,
 * no zone loses its width and the toolbar breaks its rows cleanly (AT-U98 to
 * AT-U102). The same is measured on the first screen, where the zoom shows no
 * readout (AT-U55), the drop area is a button (AT-U106) and the hint of the
 * keyboard stands only where something hovers (AT-U108). A page turned onto
 * its side is measured apart from the open document (`turned-page.mjs`,
 * AT-U100).
 */

/**
 * Measures the two promises of the narrow view before its shot is taken.
 *
 * A screenshot shows a defect only to somebody who looks closely, so the pages
 * of the strip are measured (they keep their proportions, AT-U50) and the name
 * of the document is compared with the export (they share a row, AT-U51).
 */
export async function checkNarrowView(page) {
  const frames = await page.locator('.rail__frame').evaluateAll((nodes) =>
    nodes.map((frame) => {
      const canvas = frame.querySelector('.thumb');
      const box = frame.getBoundingClientRect();
      return {
        // The shape of the page, as the frame names it: "595 / 842".
        shape: frame.style.aspectRatio,
        width: box.width,
        height: box.height,
        // The painter is lazy: a page it has not reached yet has no size.
        painted: canvas !== null && canvas.style.width !== '',
        bitmapWidth: canvas?.width ?? 0,
        bitmapHeight: canvas?.height ?? 0,
      };
    }),
  );
  if (frames.length === 0) throw new Error('The strip shows no page.');
  if (!frames.some((frame) => frame.painted)) throw new Error('The strip shows no painted page.');

  // Every frame keeps the shape of its page, and the painter scales a page
  // into its frame without squeezing it; a page the painter has not reached
  // yet is judged by its frame alone.
  const squeezed = frames.filter(({ shape, width, height, painted, bitmapWidth, bitmapHeight }) => {
    const [pageWidth, pageHeight] = shape.split('/').map(Number);
    const ratio = pageWidth / pageHeight;
    return (
      Math.abs(width / height - ratio) > 0.01 ||
      (painted && Math.abs(bitmapWidth / bitmapHeight - ratio) > 0.01)
    );
  });
  if (squeezed.length > 0) {
    const first = squeezed[0];
    throw new Error(
      `${squeezed.length} of ${frames.length} pages of the strip are squeezed, ` +
        `the first one to ${Math.round(first.width)} x ${Math.round(first.height)} px.`,
    );
  }

  // The toolbar centres what lies in a row, so one row means one centre.
  const centre = async (selector) => {
    const box = await page.locator(selector).first().boundingBox();
    if (!box) throw new Error(`${selector} was not found.`);
    return box.y + box.height / 2;
  };
  const name = await centre('.toolbar__document');
  const exportButton = await centre('.toolbar__export');
  if (Math.abs(name - exportButton) > 1) {
    throw new Error(
      `The export left the row of the document name (${Math.round(name)} against ${Math.round(exportButton)} px).`,
    );
  }
}

/**
 * The shapes of the layout between a phone and a desk.
 *
 * A large phone, a phone on its side and a tablet in portrait stack their
 * zones. Half of a wide screen keeps three columns under a toolbar of two
 * rows, a title row and a tool row; a small laptop window and a laptop keep
 * them under one row or under two, by the length of the name of the document.
 */
const SHAPES = [
  { width: 375, height: 812, stacked: true },
  { width: 412, height: 915, stacked: true },
  { width: 667, height: 375, stacked: true },
  { width: 800, height: 600, stacked: false },
  { width: 820, height: 1180, stacked: true },
  { width: 960, height: 800, stacked: false },
  { width: 1024, height: 768, stacked: false },
];

/** The phone of the proof: a finger, nothing that hovers. */
export const PHONE = { width: 390, height: 844 };

/**
 * Measures what one size promises, in the page.
 *
 * The function is handed to the page, so it reaches for nothing outside its
 * own arguments. The first screen (`empty`) shares the promises of the toolbar
 * with the open document and has promises of its own.
 */
function measureLayout({ width, height, stacked, empty }) {
  const problems = [];
  // A missing element is a fault of the proof, not a fault of the layout: the
  // measure would read the box of nothing and the run would end in a null
  // dereference that names no element at all.
  const rect = (selector) => {
    const element = document.querySelector(selector);
    if (!element) throw new Error(`The proof found no "${selector}" in the page.`);
    return element.getBoundingClientRect();
  };
  // Boxes lie on fractions of a pixel; half a pixel is rounding, not a defect.
  const inside = (box) => box.left >= -0.5 && box.right <= width + 0.5;
  const middle = (box) => box.top + box.height / 2;
  // Buttons of one row share their top to a tenth of a pixel.
  const rowOf = (button) => Math.round(button.getBoundingClientRect().top * 10) / 10;

  const toolbar = document.querySelector('.toolbar');
  const bar = toolbar.getBoundingClientRect();
  const buttons = [...toolbar.querySelectorAll('button')];
  for (const button of buttons) {
    const box = button.getBoundingClientRect();
    const label = button.getAttribute('aria-label');
    if (!inside(box)) {
      problems.push(
        `the button "${label}" leaves the window (${Math.round(box.left)} to ${Math.round(box.right)} px)`,
      );
    }
    if (box.bottom > bar.bottom + 0.5) {
      // A grid row that may shrink under its content presses the rows of the
      // toolbar over the canvas.
      problems.push(`the button "${label}" stands below the toolbar`);
    }
  }

  // Every control a finger has to reach is a target of 44 × 44 px. The hidden
  // file inputs carry no box of their own and are left out. The switch of the
  // keeping is reached by its row: the box of the checkbox alone is too small.
  const targets = [
    ...document.querySelectorAll(
      '.workbench button, .workbench .input, .workbench .swatch, .workbench .watermarkpanel__colour, .workbench .keepswitch__row',
    ),
  ];
  for (const target of targets) {
    const box = target.getBoundingClientRect();
    if (box.width === 0 && box.height === 0) continue;
    if (box.width < 43.5 || box.height < 43.5) {
      const name = target.getAttribute('aria-label') ?? target.className;
      problems.push(
        `the target "${name}" is ${Math.round(box.width)} x ${Math.round(box.height)} px, under 44 x 44 px`,
      );
    }
  }

  if (!empty) {
    const canvas = rect('.canvas');
    if (canvas.top < bar.bottom - 0.5) problems.push('the toolbar reaches into the canvas');
  }

  // On desktop & narrow viewports, the export actions stay inside the header
  // aligned with the document name row when width < 1024, or inside the header actions.
  const exportBox = rect('.toolbar__export');
  const partner = width < 1024 ? rect('.toolbar__document') : rect('.toolbar__header .toolbar__locale');
  if (Math.abs(middle(exportBox) - middle(partner)) > 2) {
    problems.push(`the export left the row of the ${width < 1024 ? 'document name' : 'header actions'}`);
  }

  // No row of the ribbon operations holds one button alone.
  const perRow = new Map();
  for (const button of toolbar.querySelectorAll('.toolbar__ops button')) {
    const row = rowOf(button);
    perRow.set(row, (perRow.get(row) ?? 0) + 1);
  }
  if ([...perRow.values()].includes(1)) problems.push('a row of the operations holds one button alone');

  const name = document.querySelector('.toolbar__name');
  if (name.scrollWidth > name.clientWidth + 1) problems.push('the name of the document is cut');

  // The well of the watermark carries the paper: the default ink of the mark
  // is the colour of the panel it stands on, so a well of the panel shows a
  // square with a border and nothing inside. The well is measured only where
  // the panel is open — the first screen has no document and no watermark.
  const well = document.querySelector('.watermarkpanel__colour');
  if (well) {
    const surface = getComputedStyle(well).backgroundColor;
    const inspector = well.closest('.inspector');
    const panel = inspector ? getComputedStyle(inspector).backgroundColor : '';
    if (surface === panel) {
      problems.push('the colour well of the watermark is the panel it stands on');
    }
  }

  if (empty) {
    // The first screen: the zoom shows no readout, the drop area is a button
    // that lies whole between the toolbar and the status bar, and the hint of
    // the keyboard stands only where something hovers.
    const readout = toolbar.querySelector('.toolbar__zoom');
    if (readout) problems.push(`the zoom reads "${readout.textContent}" without a document`);
    const area = document.querySelector('.stage__target');
    if (!area) {
      problems.push('the first screen shows no drop area');
      return problems;
    }
    const box = area.getBoundingClientRect();
    if (area.tagName !== 'BUTTON') problems.push('the drop area is not a button');
    if (!inside(box)) {
      problems.push(
        `the drop area leaves the window (${Math.round(box.left)} to ${Math.round(box.right)} px)`,
      );
    }
    const status = rect('.status');
    if (box.top < bar.bottom - 0.5 || box.bottom > status.top + 0.5) {
      problems.push('the drop area does not lie whole between the toolbar and the status bar');
    }
    const keys = document.querySelector('.stage__keys');
    const named = keys !== null && getComputedStyle(keys).display !== 'none';
    if (named === matchMedia('(hover: none)').matches) {
      problems.push(
        named ? 'the first screen names a key where nothing hovers' : 'the first screen names no key',
      );
    }
    return problems;
  }

  const canvas = rect('.canvas');
  if (stacked) {
    if (canvas.left > 0.5 || canvas.right < width - 0.5) {
      problems.push(`the canvas is ${Math.round(canvas.width)} px wide instead of ${width} px`);
    }
    // Two fifths of the window left a tablet with 472 of 1180 px and a phone
    // with 298 of 844 px: the page is the work.
    if (canvas.height < height * 0.5) {
      problems.push(
        `the canvas is ${Math.round(canvas.height)} px high, under half of the ${height} px of the window`,
      );
    }
    const rail = rect('.rail');
    const inspector = rect('.inspector');
    if (rail.top < canvas.bottom - 0.5 || inspector.top < rail.bottom - 0.5) {
      problems.push('the zones do not stack in the order canvas, rail, inspector');
    }
    const frame = document.querySelector('.rail__frame').getBoundingClientRect();
    const number = document.querySelector('.rail__number').getBoundingClientRect();
    if (number.top < frame.bottom - 0.5) problems.push('the number of a page does not stand under its thumbnail');
  } else if (canvas.width < 300) {
    problems.push(`the canvas is ${Math.round(canvas.width)} px wide, under the 300 px a page needs`);
  }

  // A page brought into view has to stop below the bar of the page operations,
  // and the bar changes its height with the layout.
  const railNode = document.querySelector('.rail');
  const ops = document.querySelector('.rail__ops');
  if (railNode && ops) {
    const padding = Number.parseFloat(getComputedStyle(railNode).scrollPaddingTop);
    const barHeight = ops.getBoundingClientRect().height;
    if (Math.abs(padding - barHeight) > 1) {
      problems.push(
        `the rail keeps ${Math.round(padding)} px for a bar that is ${Math.round(barHeight)} px high`,
      );
    }
  }

  return problems;
}

/**
 * Measures the promises of the layout between a phone and a desk.
 *
 * At every size every button of the toolbar lies inside the window and inside
 * the toolbar (AT-U99), the toolbar stands above the canvas, and the name of
 * the document is written out. Where the zones stack, the canvas takes the
 * whole width, the rail follows the canvas and the inspector the rail (AT-U98),
 * and the number of a page stands under its thumbnail (AT-U100). Up to 1023 px
 * the export ends the row of the name, from 1024 px the row of the operations
 * (AT-U51, AT-U99). The rows of the toolbar lie at one distance (AT-U101), and
 * no row of the operations holds one button alone (AT-U102).
 */
export async function checkLayout(page) {
  for (const { width, height, stacked } of SHAPES) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(600);
    const problems = await page.evaluate(measureLayout, { width, height, stacked, empty: false });
    if (problems.length > 0) throw new Error(`At ${width} x ${height}: ${problems.join('; ')}.`);
  }
}

/**
 * Measures what the inspector shows of a document that was just opened.
 *
 * The inspector is one long scroll. The headings of the panels of the document
 * used to push the tools out of view: at 1440 × 900 the heading *Markup* stood
 * at 973 px, below the 828 px the inspector is high, so a document that opened
 * showed no tool at all.
 */
export async function checkInspector(page) {
  const problems = await page.evaluate(() => {
    const problems = [];
    const inspector = document.querySelector('.inspector');
    if (!inspector) return ['the workbench shows no inspector'];
    const view = inspector.getBoundingClientRect();
    for (const name of ['Markup', 'Flatten']) {
      const heading = [...inspector.querySelectorAll('h2')].find(
        (candidate) => candidate.textContent?.trim() === name,
      );
      if (!heading) {
        problems.push(`the inspector has no heading "${name}"`);
        continue;
      }
      const box = heading.getBoundingClientRect();
      if (box.top < view.top - 0.5 || box.bottom > view.bottom + 0.5) {
        problems.push(
          `the heading "${name}" is not in view (${Math.round(box.top)} to ${Math.round(box.bottom)} px ` +
            `in ${Math.round(view.top)} to ${Math.round(view.bottom)} px)`,
        );
      }
    }
    return problems;
  });
  if (problems.length > 0) {
    throw new Error(`After a document was opened: ${problems.join('; ')}.`);
  }
}

/**
 * Measures the end of the status bar over an open document: the link to the
 * source lies whole inside the bar, a finger reaches it at the edge of the bar
 * and over its height, and the measure strip lies whole before it (AT-U162).
 *
 * Whole is what the strip is in the windows of the proof: they leave the strip
 * room beside the link. The ellipsis is the last resort of a bar that is
 * narrower still (§13), not of these.
 *
 * Returns the problems found, for the caller that shoots its picture first.
 * The warning that nothing is kept hides both; it is measured where it stands
 * (`kept-work.mjs`).
 */
export async function stripBeforeLink(page) {
  const measured = await page.evaluate(() => {
    const bar = document.querySelector('.status');
    const strip = bar?.querySelector('.status__measure');
    const link = bar?.querySelector('.status__link');
    if (!bar || !strip || !link) return null;
    const shown = (node) => getComputedStyle(node).display !== 'none';
    const barBox = bar.getBoundingClientRect();
    const barRight = Math.min(barBox.right, window.innerWidth);
    // The link is aimed at where the padding of the bar is, and beside its word.
    const aimedAt = (x, y) => document.elementFromPoint(x, y)?.closest('.status__link') === link;
    return {
      barRight,
      linkShown: shown(link),
      linkLeft: link.getBoundingClientRect().left,
      linkRight: link.getBoundingClientRect().right,
      linkAimed:
        shown(link) &&
        aimedAt(barRight - 2, barBox.top + 3) &&
        aimedAt(link.getBoundingClientRect().left - 4, barBox.top + barBox.height / 2),
      stripShown: shown(strip),
      stripRight: strip.getBoundingClientRect().right,
      stripCut: strip.scrollWidth - strip.clientWidth,
    };
  });
  if (!measured) throw new Error('The status bar names neither the measure strip nor the link to the source.');
  const problems = [];
  if (measured.linkShown && measured.linkRight > measured.barRight + 0.5) {
    problems.push(
      `the link to the source ends at ${Math.round(measured.linkRight)} px, the bar at ${Math.round(measured.barRight)} px`,
    );
  }
  if (measured.linkShown && !measured.linkAimed) {
    problems.push('the link to the source is not reached at the edge and the height of the bar');
  }
  if (measured.linkShown && measured.stripShown) {
    if (measured.stripCut > 0) problems.push('the measure strip is cut off before the link to the source');
    if (measured.stripRight > measured.linkLeft) problems.push('the measure strip runs under the link to the source');
  }
  return problems;
}

/**
 * Measures the promises of the first screen, before a document is open.
 *
 * The screen is measured at the desk and at every size between a phone and a
 * desk: every button of the toolbar lies inside the window (AT-U99), the
 * export shares the row of the document name or of the operations (AT-U51,
 * AT-U99), the rows of the toolbar lie at one distance (AT-U101) and no row of
 * the operations holds one button alone (AT-U102). The zoom shows no readout
 * (AT-U55), the drop area is a button that lies whole between the toolbar and
 * the status bar (AT-U106) and the hint of the keyboard stands where something
 * hovers. The last is measured twice: at the desk, where the hint stands, and
 * on the phone of `phone` — a finger, nothing that hovers — where it stays
 * away (AT-U108).
 */
export async function checkFirstRun(page, phone) {
  const sizes = [{ width: 1440, height: 900, stacked: false }, ...SHAPES, PHONE];
  for (const { width, height, stacked } of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    // A measure that throws names the element it misses; without the size a
    // failure would point at the page and not at the window that broke it.
    let problems;
    try {
      problems = await page.evaluate(measureLayout, { width, height, stacked, empty: true });
    } catch (cause) {
      throw new Error(`On the first screen at ${width} x ${height}: ${cause.message}`);
    }
    if (problems.length > 0) {
      throw new Error(`On the first screen at ${width} x ${height}: ${problems.join('; ')}.`);
    }
  }

  await phone.waitForTimeout(500);
  const touch = await phone.evaluate(measureLayout, { ...PHONE, stacked: true, empty: true });
  if (touch.length > 0) throw new Error(`On the first screen of a phone: ${touch.join('; ')}.`);
}
