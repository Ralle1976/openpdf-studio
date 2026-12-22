/**
 * scripts/visual-proof/kept-work.mjs — the work a reload brings back.
 *
 * The record of the browser is written by the keeper and read by the next
 * start. Whether the two agree cannot be seen on a picture: the page of the
 * proof carries a signature, a note, a watermark and typed properties when it
 * arrives here, and what stands on the page after a reload is compared with
 * what stood there before, on the page the user had gone to (AT-T27). A change
 * made right before the reload has to come back as well (AT-T28), and *Discard*
 * leaves nothing behind (AT-T29).
 * A browser without a storage keeps nothing: its warning is measured on a
 * phone, and it asks before the page is left (AT-T26).
 * The switch of the keeping is measured where it stands (AT-T43) and walked
 * once against the bundle: thrown on from the opt-in of a first visitor, a
 * document kept, a question put when it is thrown off, the copy gone and
 * nothing brought back by the next start. The way out of everything is walked
 * once as well: the button of the toolbar closes the documents, empties the
 * browser and throws the switch off.
 */
import { join } from 'node:path';

import { parkPointer, unfoldGroup } from './steps.mjs';

const SWITCH = 'Keep unsaved work in this browser';

/**
 * Measures the switch of the keeping where it stands (AT-T43): one control of
 * that name, with the word that says what the keeping does and what the switch
 * costs, and a row a finger reaches.
 */
export async function checkSwitch(page, place) {
  const control = page.getByRole('switch', { name: SWITCH });
  const found = await control.count();
  if (found !== 1) throw new Error(`The ${place} shows ${found} switches named "${SWITCH}".`);
  const word = await control.evaluate(
    (node) => document.getElementById(node.getAttribute('aria-describedby') ?? '')?.textContent ?? '',
  );
  for (const part of [
    'stored in this browser unless',
    'kept in the browser profile',
    'not encrypted',
    'a reload or a closed tab loses the unsaved work',
  ]) {
    if (!word.includes(part)) {
      throw new Error(`The word of the switch on the ${place} does not say "${part}": "${word}".`);
    }
  }
  const row = await control.evaluate((node) => {
    const box = node.closest('label')?.getBoundingClientRect();
    return box ? { width: box.width, height: box.height } : null;
  });
  if (!row) throw new Error(`The switch on the ${place} stands in no row.`);
  if (row.width < 43.5 || row.height < 43.5) {
    throw new Error(
      `The row of the switch on the ${place} is ${Math.round(row.width)} x ${Math.round(row.height)} px, under 44 x 44 px.`,
    );
  }
}

/** The keys of the store the keeper writes, read from the browser itself. */
export function keptKeys(page) {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('openpdf-studio');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('kept')) {
            resolve([]);
            db.close();
            return;
          }
          const read = db.transaction('kept').objectStore('kept').getAllKeys();
          read.onsuccess = () => {
            resolve(read.result);
            db.close();
          };
          read.onerror = () => reject(read.error);
        };
      }),
  );
}

/**
 * Walks the switch of the keeping once against the bundle, in a context of
 * its own: the entry of the switch must not reach the other flows of the
 * proof. The keeping is opt-in, so the walk begins on the first screen: the
 * switch stands as off for a first visitor and the entry says nothing. Thrown
 * on, a document with a change is kept and the entry says "on"; thrown off, a
 * question comes first (AT-T35), the copy is gone from the browser and the
 * document stays open (AT-T34), the entry is taken away, and the next start
 * brings nothing back and finds the switch off (AT-T37).
 */
export async function checkSwitchOff(browser, base, bytes) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  /** The entry of the switch in the local storage of the origin. */
  const entryOf = (page) =>
    page.evaluate(() => window.localStorage.getItem('openpdf-studio-keeping'));
  try {
    const page = await context.newPage();
    const dialogs = listen(page);
    await page.goto(base, { waitUntil: 'networkidle' });
    // The keeping is opt-in: a first visitor finds the switch off, and the
    // browser says nothing about the visitor before it is turned on.
    await checkSwitch(page, 'first screen');
    if (await page.getByRole('switch', { name: SWITCH }).isChecked()) {
      throw new Error('The switch stands as on for a first visitor.');
    }
    if ((await entryOf(page)) !== null) {
      throw new Error('The entry of the switch stands before the keeping was turned on.');
    }

    await page.getByRole('switch', { name: SWITCH }).click();
    if (!(await page.getByRole('switch', { name: SWITCH }).isChecked())) {
      throw new Error('The switch stands as off after it was turned on.');
    }
    if ((await entryOf(page)) !== 'on') {
      throw new Error('The entry of the switch does not say "on" while the keeping stands.');
    }

    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'quarterly-report.pdf',
      mimeType: 'application/pdf',
      buffer: bytes,
    });
    await page.waitForSelector('.sheet__canvas');

    // A change of the hand: the document is unsaved now, the keeping holds it,
    // and the warning of the status bar has something to speak about when the
    // switch is thrown off.
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await page.locator('[data-testid="kept-indicator"]').waitFor();
    await page.waitForTimeout(800);
    if ((await keptKeys(page)).length < 2) {
      throw new Error('The browser holds no copy of the kept work to throw away.');
    }

    await checkSwitch(page, 'inspector');
    await page.getByRole('switch', { name: SWITCH }).click();
    await page.locator('[data-testid="keep-warning"]').waitFor();

    const asked = dialogs.filter((dialog) => dialog.type === 'confirm');
    if (asked.length !== 1 || !asked[0].message.includes('Turn the keeping off?')) {
      throw new Error(`The switch asked ${asked.length} time(s): ${JSON.stringify(asked)}.`);
    }
    const warning = (await page.locator('[data-testid="keep-warning"]').textContent()) ?? '';
    if (!warning.includes('Nothing is kept in this browser')) {
      throw new Error(`The status bar reads "${warning}" with the switch off.`);
   }
    if ((await page.locator('.sheet__canvas').count()) === 0) {
      throw new Error('The switch closed the open document.');
    }
    if ((await entryOf(page)) !== null) {
      throw new Error('The entry of the switch stands after the keeping was thrown off.');
    }
    let keys = await keptKeys(page);
    for (let wait = 0; wait < 20 && keys.length > 0; wait += 1) {
      await page.waitForTimeout(100);
      keys = await keptKeys(page);
    }
    if (keys.length > 0) throw new Error(`${keys.length} key(s) of the kept copy stayed in the browser.`);

    // The switch outlives the page: the browser asks before it is left, and
    // the next start brings nothing back.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="empty-state"]');
    if (!dialogs.some((dialog) => dialog.type === 'beforeunload')) {
      throw new Error('The browser did not ask before a page with unkept work was left.');
    }
    if ((await page.locator('[data-testid="kept-notice"], .sheet__canvas').count()) !== 0) {
      throw new Error('A start with the switch off brought work back.');
    }
    await checkSwitch(page, 'first screen');
    if (await page.getByRole('switch', { name: SWITCH }).isChecked()) {
      throw new Error('The switch stands as on after a start that found it off.');
    }
  } finally {
    await context.close();
  }
}

/** Reads what the page shows of the open document. */
async function shown(page) {
  return page.evaluate(() => ({
    title: document.querySelector('[aria-label="Title"]')?.value ?? null,
    author: document.querySelector('[aria-label="Author"]')?.value ?? null,
    watermark: document.querySelector('[aria-label="Watermark the exported pages"]')?.checked ?? null,
    signatures: document.querySelectorAll('.sheet__overlay .burn--signature').length,
    notes: document.querySelectorAll('.sheet__overlay .burn--text').length,
    page: document.querySelector('[data-testid="active-page"]')?.textContent ?? null,
    notice: document.querySelector('[data-testid="kept-notice"]')?.textContent ?? null,
    warning: document.querySelector('[data-testid="keep-warning"]')?.textContent ?? null,
  }));
}

/** Accepts every dialog and notes it: a question denied by the proof would stop the proof. */
export function listen(page) {
  const dialogs = [];
  page.on('dialog', (dialog) => {
    dialogs.push({ type: dialog.type(), message: dialog.message() });
    void dialog.accept();
  });
  return dialogs;
}

/** Waits for the work of the record to stand on the page. */
async function broughtBack(page) {
  await page.waitForSelector('[data-testid="kept-notice"]');
  await page.waitForSelector('.sheet__canvas');
  await page.waitForTimeout(1200);
}

/**
 * Waits until the page canvas has stopped moving. A page is scrolled to
 * smoothly: half a second after the click the canvas was still on its way in
 * eight of eight measurements, and a picture taken there shows another page.
 */
async function rested(page) {
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        const port = document.querySelector('.canvas');
        if (!port) {
          resolve();
          return;
        }
        let top = port.scrollTop;
        let still = 0;
        const tick = () => {
          still = port.scrollTop === top ? still + 1 : 0;
          top = port.scrollTop;
          if (still >= 10) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

export async function checkKeptWork(page, out) {
  const dialogs = listen(page);

  // The keeping is opt-in: the proof throws the switch on before the work is
  // kept, and throwing it on takes the unsaved work of this moment at once
  // (AT-T36). Nothing of the keeping was written before this click.
  await page.getByRole('switch', { name: SWITCH }).click();
  // The writes settle: the status bar says that the work is kept.
  await page.locator('[data-testid="kept-indicator"]').waitFor();
  await page.waitForTimeout(800);
  // The first page as it stands: the signature and the note are its ink.
  const first = await shown(page);
  if (first.signatures === 0 || first.notes === 0) {
    throw new Error('The proof arrives at the kept work without a signature and a note on the page.');
  }
  // The page the user is on is part of what comes back. The proof goes to the
  // third page and reloads: a start that always began at the first page, or a
  // page written only when the page is left, would show.
  await page.locator('.rail__list [aria-label="Page 3"]').click();
  await page.waitForTimeout(500);
  const before = await shown(page);
  if (before.page === first.page) {
    throw new Error(`The third page was opened and the status bar still reads "${before.page}".`);
  }

  await page.reload({ waitUntil: 'networkidle' });
  await broughtBack(page);
  const after = await shown(page);
  if (after.page !== before.page) {
    throw new Error(
      `After the reload the status bar reads the page as "${after.page}", before it as "${before.page}".`,
    );
  }
  if (after.warning) throw new Error(`The work came back and is not kept: "${after.warning}".`);
  if (!after.notice?.includes('Brought back the unsaved work on quarterly-report.pdf.')) {
    throw new Error(`The notice after the reload reads "${after.notice}", not as one that names the document.`);
  }

  // Back to the first page: its ink, its properties and the watermark came back.
  await page.locator('.rail__list [aria-label="Page 1"]').click();
  await page.locator('.sheet__overlay .burn--signature').first().waitFor();
  await rested(page);
  const back = await shown(page);
  for (const key of ['title', 'author', 'watermark', 'signatures', 'notes']) {
    if (first[key] !== back[key]) {
      throw new Error(
        `After the reload the workbench shows "${key}" as ${back[key]}, before it as ${first[key]}.`,
      );
    }
  }

  await parkPointer(page);
  await page.screenshot({ path: join(out, 'kept-work.png') });

  // A change right before the reload: the first change after a closed window is written at once.
  // The properties stand folded away after the reload, so the group is opened
  // before the field in it is filled.
  await unfoldGroup(page, 'Properties');
  await page.getByLabel('Title', { exact: true }).fill('Kept across a reload');
  // The write goes out at once, but the browser tears the page down before a
  // transaction in its store is over. The proof gives the transaction a
  // moment - less than the quiet window of 400 ms a change would wait for if
  // it were not written at once - so that it measures the moment of the
  // write and not the speed of the machine.
  await page.waitForTimeout(250);
  await page.reload({ waitUntil: 'networkidle' });
  await broughtBack(page);
  const rushed = await shown(page);
  if (rushed.title !== 'Kept across a reload') {
    throw new Error(`The title right before the reload was lost: the page shows "${rushed.title}".`);
  }

  // Discard closes the brought-back document after a question, and nothing stays in the browser.
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.waitForSelector('[data-testid="empty-state"]');
  await page.waitForTimeout(800);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="empty-state"]');
  const left = await page.locator('[data-testid="kept-notice"], .sheet__canvas').count();
  if (left !== 0) throw new Error('Something of the discarded work is still in the browser.');

  const questions = dialogs.filter((dialog) => dialog.type === 'confirm');
  if (questions.length !== 1 || !questions[0].message.includes('kept in this browser')) {
    throw new Error(`Discard asked ${questions.length} time(s): ${JSON.stringify(questions)}.`);
  }
  // AT-T27 and AT-T28: while the work is kept, the tab closes without a question.
  const asked = dialogs.filter((dialog) => dialog.type === 'beforeunload');
  if (asked.length > 0) throw new Error('The browser asked before a page with kept work was left.');
}

export async function checkNotKept(browser, base, bytes) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    // A browser without a storage can keep nothing, and has to say so.
    await context.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
    });
    const page = await context.newPage();
    const dialogs = listen(page);
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'quarterly-report.pdf',
      mimeType: 'application/pdf',
      buffer: bytes,
    });
    await page.waitForSelector('.sheet__canvas');
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await page.locator('[data-testid="keep-warning"]').waitFor();

    // On a phone the warning is read whole, and the measure strip and the link
    // to the source make room for it.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(700);
    const measured = await page.evaluate(() => {
      const bar = document.querySelector('.status');
      const warning = document.querySelector('[data-testid="keep-warning"]');
      const measure = document.querySelector('.status__measure');
      const link = document.querySelector('.status__link');
      if (!bar || !warning || !warning.firstChild || !measure || !link) return null;
      const range = document.createRange();
      range.selectNode(warning.firstChild);
      return {
        text: warning.firstChild.textContent,
        left: range.getBoundingClientRect().left,
        right: range.getBoundingClientRect().right,
        edge: Math.min(bar.getBoundingClientRect().right, window.innerWidth),
        strip: getComputedStyle(measure).display,
        link: getComputedStyle(link).display,
      };
    });
    if (!measured) throw new Error('The status bar shows no warning although nothing can be kept.');
    if (measured.text !== 'Not kept — export to save') {
      throw new Error(`The warning of the status bar reads "${measured.text}".`);
    }
    if (measured.strip !== 'none') throw new Error('The measure strip leaves no room for the warning.');
    if (measured.link !== 'none') throw new Error('The link to the source leaves no room for the warning.');
    if (measured.left < 0 || measured.right > measured.edge) {
      throw new Error(
        `The warning runs from ${Math.round(measured.left)} to ${Math.round(measured.right)} px in a window of ${Math.round(measured.edge)} px.`,
      );
    }

    // The work would be lost: the browser is asked before the page is left, and nothing comes back.
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="empty-state"]');
    if (!dialogs.some((dialog) => dialog.type === 'beforeunload')) {
      throw new Error('The browser did not ask before a page with unkept work was left.');
    }
    const left = await page.locator('[data-testid="kept-notice"], .sheet__canvas').count();
    if (left !== 0) throw new Error('A browser without a storage brought work back.');
  } finally {
    await context.close();
  }
}

/**
 * Walks the way out of everything once against the bundle, in a context of its
 * own: a document with a change stands open and its work is kept, the button
 * of the toolbar asks (the work is unsaved), and the first screen that follows
 * says so. The browser is left without a copy of the work and without the
 * entry of the switch: a reload brings nothing back and finds the switch off.
 */
export async function checkClearAll(browser, base, bytes) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  const entryOf = (page) =>
    page.evaluate(() => window.localStorage.getItem('openpdf-studio-keeping'));
  try {
    const page = await context.newPage();
    const dialogs = listen(page);
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('switch', { name: SWITCH }).click();
    await page.setInputFiles('.toolbar input[type="file"]', {
      name: 'quarterly-report.pdf',
      mimeType: 'application/pdf',
      buffer: bytes,
    });
    await page.waitForSelector('.sheet__canvas');
    await page.getByRole('button', { name: 'Rotate page clockwise' }).click();
    await page.locator('[data-testid="kept-indicator"]').waitFor();
    await page.waitForTimeout(800);
    if ((await keptKeys(page)).length < 2) {
      throw new Error('The browser holds no copy of the kept work to clear.');
    }
    if ((await entryOf(page)) !== 'on') {
      throw new Error('The entry of the switch does not say "on" while the keeping stands.');
    }

    const clear = page.getByRole('button', { name: 'Close everything and clear this browser' });
    if ((await clear.count()) !== 1) {
      throw new Error(`The toolbar shows ${(await clear.count())} button(s) of the clear-out.`);
    }
    await clear.click();
    await page.waitForSelector('[data-testid="empty-state"]');
    const asked = dialogs.filter((dialog) => dialog.type === 'confirm');
    if (asked.length !== 1 || !asked[0].message.includes('throw away what is kept in this browser')) {
      throw new Error(`Clear all asked ${asked.length} time(s): ${JSON.stringify(asked)}.`);
    }
    // The word of the clearing stands under the box of the first screen.
    const word = (await page.locator('[data-testid="empty-state"]').textContent()) ?? '';
    if (!word.includes('All documents were closed. Nothing is kept in this browser.')) {
      throw new Error(`The first screen says "${word}" after everything was cleared.`);
    }

    let keys = await keptKeys(page);
    for (let wait = 0; wait < 20 && keys.length > 0; wait += 1) {
      await page.waitForTimeout(100);
      keys = await keptKeys(page);
    }
    if (keys.length > 0) throw new Error(`${keys.length} key(s) of the kept copy stayed in the browser.`);
    if ((await entryOf(page)) !== null) {
      throw new Error('The entry of the switch stands after everything was cleared.');
    }

    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="empty-state"]');
    if ((await page.locator('[data-testid="kept-notice"], .sheet__canvas').count()) !== 0) {
      throw new Error('A reload after the clear-out brought work back.');
    }
    if (await page.getByRole('switch', { name: SWITCH }).isChecked()) {
      throw new Error('The switch stands as on after everything was cleared.');
    }
  } finally {
    await context.close();
  }
}
