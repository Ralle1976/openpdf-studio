/**
 * scripts/buyer-veto/harness.mjs — the tools of the walk.
 *
 * The walk drives the built bundle the way a hand does: a file is dropped on
 * the page through the protocol of the browser, a key is pressed, a file is
 * written and read back with the engine. Nothing here reaches into the code
 * of the workbench — the walk only sees what a person sees.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The standard fonts pdf.js reads from the disk when it opens a file in Node. */
const STANDARD_FONT_DATA_URL = `${join(ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts')}/`;

/**
 * The report of the walk: every check with its verdict.
 */
export class Report {
  constructor() {
    this.checks = [];
  }

  /** Runs a check and notes what it found. */
  async check(name, run) {
    try {
      await run();
      this.checks.push({ name, ok: true });
      console.log(`  ok      ${name}`);
    } catch (cause) {
      this.checks.push({ name, ok: false, cause });
      console.log(`  FAILED  ${name}`);
      console.log(`          ${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  /** The checks that found something. */
  get red() {
    return this.checks.filter((check) => !check.ok);
  }
}

/**
 * A file on the disk, so that the browser can deliver it as a drop.
 */
export function fileOnDisk(directory, name, bytes, mimeType) {
  mkdirSync(directory, { recursive: true });
  const path = join(directory, name);
  writeFileSync(path, bytes);
  return { path, name, mimeType };
}

/**
 * A drop that the browser itself delivers.
 *
 * The protocol of the browser hands the file to the page as a drop of a hand
 * would: the page gets the event, the file and the place it was let go.
 */
export async function dropFile(context, page, file, x, y) {
  const session = await context.newCDPSession(page);
  const data = {
    items: [{ mimeType: file.mimeType, data: '' }],
    files: [file.path],
    dragOperationsMask: 1,
  };
  try {
    await session.send('Input.dispatchDragEvent', { type: 'dragEnter', x, y, data });
    await session.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data });
    await session.send('Input.dispatchDragEvent', { type: 'drop', x, y, data });
  } finally {
    await session.detach();
  }
}

/**
 * Watches the drops the page takes.
 *
 * A drop nobody takes sends the browser to the file and leaves the page, so
 * the page has to prevent it. The listener stands on the window and reads the
 * flag after the workbench had its say.
 */
export async function watchDrops(page) {
  await page.evaluate(() => {
    window.__drops = [];
    for (const name of ['dragover', 'drop']) {
      window.addEventListener(name, (event) => {
        window.__drops.push({ name, taken: event.defaultPrevented });
      });
    }
  });
}

/** The drops the page took, as the page saw them. */
export function dropsTaken(page) {
  return page.evaluate(() => window.__drops ?? []);
}

/**
 * The file that an action writes.
 *
 * The wait stands before the action, so the download is not missed, and a
 * failing action does not leave a promise of a download nobody made. A write
 * that proves its pages by reading them back takes longer than a plain one on
 * a slow machine, so it names its own wait.
 */
export async function downloadFrom(page, action, timeout = 30000) {
  const waiting = page.waitForEvent('download', { timeout });
  try {
    await action();
  } catch (cause) {
    waiting.catch(() => {});
    throw cause;
  }
  return waiting;
}

/**
 * The files that an action writes, when it writes more than one.
 */
export async function downloadsFrom(page, count, action) {
  const found = [];
  const listener = (download) => found.push(download);
  page.on('download', listener);
  try {
    await action();
    const deadline = Date.now() + 30000;
    while (found.length < count && Date.now() < deadline) {
      await page.waitForTimeout(100);
    }
  } finally {
    page.off('download', listener);
  }
  if (found.length < count) {
    throw new Error(`${found.length} file(s) were written and ${count} were expected.`);
  }
  return found;
}

/**
 * The file a download wrote, read back.
 */
export async function bytesOf(download) {
  const path = await download.path();
  if (!path) throw new Error('the download wrote no file.');
  return readFileSync(path);
}

/**
 * The files a download wrote, read back.
 */
export async function bytesOfAll(downloads) {
  return Promise.all(downloads.map(bytesOf));
}

/**
 * The pages of a file, counted by the engine.
 */
export async function pagesOf(bytes) {
  const { PDFDocument } = await import('pdf-lib');
  return (await PDFDocument.load(bytes)).getPageCount();
}

/**
 * The text of every page of a file, read by the engine of pdf.js.
 */
export async function textsOf(bytes) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await getDocument({
    data: new Uint8Array(bytes),
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
  }).promise;
  const texts = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const page = await document.getPage(number);
    const content = await page.getTextContent();
    texts.push(content.items.map((item) => item.str).join(' '));
  }
  return texts;
}

/**
 * The names of the faces a file carries, the way its resources name them.
 */
export async function fontNames(bytes) {
  const { PDFDict, PDFDocument, PDFName } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const names = [];
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    const base = object.lookupMaybe(PDFName.of('BaseFont'), PDFName);
    if (base) names.push(base.asString());
  }
  return names;
}

/**
 * The place of an element, in the coordinates of the page.
 */
export async function placeOf(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('the element stands nowhere.');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/**
 * Where a hand reaches an element: the centre of the part of it that stands in
 * the window.
 *
 * A sheet stands taller than the window on some platforms and at some widths,
 * and its centre lies below the fold, where the browser delivers no drop.
 */
export async function reachOf(locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('the element stands nowhere.');
  const viewport = locator.page().viewportSize();
  const left = Math.max(box.x, 0);
  const top = Math.max(box.y, 0);
  const right = Math.min(box.x + box.width, viewport?.width ?? Number.POSITIVE_INFINITY);
  const bottom = Math.min(box.y + box.height, viewport?.height ?? Number.POSITIVE_INFINITY);
  if (right <= left || bottom <= top) throw new Error('the element stands outside the window.');
  return { x: Math.round((left + right) / 2), y: Math.round((top + bottom) / 2) };
}
