#!/usr/bin/env node
/**
 * scripts/fetch-ocr-assets.mjs — the assets of the pixel proof.
 *
 * The proof of a redacted picture page reads its own pixels back with a local
 * OCR engine (tesseract.js, Apache-2.0), and the engine travels with the
 * workbench: its worker, its WebAssembly cores and the language data of the
 * two tongues it reads are files of the tree, served from the page's own
 * origin. Nothing of the proof is asked from a host the page does not live on
 * (§ *The asset rule* of the blueprint; AT-U06 keeps its promise with the
 * assets named as same-origin proof assets).
 *
 * The script lays the files into `public/ocr/`:
 *
 * - `engine/worker.min.js` — the worker of tesseract.js, corrected in three
 *   places. Upstream 6.0.1 hands the raw bytes of a language entry to
 *   `Init` where it should hand the language name (`{code, data}` entries are
 *   the documented shape, but the worker maps them to `.data` instead of
 *   `.code` — the engine then looks for a file named like a string of
 *   numbers). The workbench loads the language data as bytes by hand, with
 *   the check of § *The asset rule* before them, so the corrected worker is
 *   what makes the bytes usable at all. And upstream, started without the
 *   address of its core or of its language data, asks a public CDN for them;
 *   that address is replaced by a path beside the worker where nothing lies.
 *   Every correction is applied by exact match, not by a fuzzy edit, and is
 *   asserted to hit exactly as often as it must.
 * - `engine/tesseract-core-simd-lstm.wasm.js` and
 *   `engine/tesseract-core-lstm.wasm.js` — the LSTM-only cores, each with the
 *   WebAssembly embedded. The SIMD core serves the browsers that have it
 *   (Chrome 91+, Firefox 89+, Safari 16.4+); the plain core serves the floor
 *   of §8 (Chrome 80) that has not.
 * - `lang/eng.traineddata.gz`, `lang/deu.traineddata.gz` — the fast language
 *   data of tesseract-ocr (tessdata_fast, Apache-2.0), gzipped here so the
 *   workbench can check the gzip signature before it hands the bytes over.
 *
 * The worker and the cores come from `node_modules` (the versions
 * `package.json` names). The language data is downloaded from the
 * tesseract-ocr repository when it is not already there — the tree carries
 * the files, so a build needs no network; the download exists for the one who
 * renews them.
 */
import { gzipSync } from 'node:zlib';
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OCR = join(ROOT, 'public', 'ocr');
const ENGINE = join(OCR, 'engine');
const LANG = join(OCR, 'lang');

/** The versions the assets are cut from, named in one place. */
export const ENGINE_VERSION = '6.0.1';
export const CORE_VERSION = '6.1.2';

/** The tongues the proof reads, and where their fast data comes from. */
export const LANGUAGES = [
  { code: 'eng', url: 'https://github.com/tesseract-ocr/tessdata_fast/raw/main/eng.traineddata' },
  { code: 'deu', url: 'https://github.com/tesseract-ocr/tessdata_fast/raw/main/deu.traineddata' },
];

/**
 * The lines of the worker that carry a fault or a door, and what they say in
 * the tree.
 *
 * The first is a fault: the worker builds the language string of `Init` from
 * the entries it was given, and an entry that is not a string must contribute
 * its name, but upstream contributes its bytes. The second is a door: the
 * address of the core and the address of the language data that upstream
 * falls back to lie on a public CDN. The workbench always hands both
 * (AT-V05), and in the tree the worker has nowhere else to look — started
 * without its addresses it finds nothing beside itself and says so.
 *
 * Every match is exact and is counted: if an upstream build changes a line,
 * the script stops instead of guessing.
 */
const WORKER_FIXES = [
  {
    from: 'return"string"==typeof t?t:t.data})).join("+")',
    to: 'return"string"==typeof t?t:t.code})).join("+")',
    times: 1,
  },
  { from: 'https://cdn.jsdelivr.net/npm/', to: './not-shipped/', times: 2 },
];
const WORKER_NOTICE =
  '/* Same-origin proof asset of OpenPDF Studio. Corrected against tesseract.js\n' +
  ' * 6.0.1 by scripts/fetch-ocr-assets.mjs: the worker hands the bytes of a\n' +
  ' * {code, data} language entry to Init where it must hand the code, and it\n' +
  ' * asks no public CDN by default: the address of a core or a language data\n' +
  ' * it is started without is a path beside this file where nothing lies.\n' +
  ' * Upstream: https://github.com/naptha/tesseract.js */\n';

/**
 * The worker of upstream with the corrections of the tree and the notice at
 * its head. A line that is not where it was said to be refuses by name.
 */
export function correctWorker(upstream) {
  let corrected = upstream;
  for (const fix of WORKER_FIXES) {
    const hits = corrected.split(fix.from).length - 1;
    if (hits !== fix.times) {
      throw new Error(
        `The line to correct appears ${hits} times in the worker of tesseract.js ` +
          `(expected ${fix.times}): ${fix.from}. Read scripts/fetch-ocr-assets.mjs and renew the correction.`,
      );
    }
    corrected = corrected.split(fix.from).join(fix.to);
  }
  return WORKER_NOTICE + corrected;
}

/** Copies a file of the engine out of `node_modules`, byte for byte. */
function copyEngineFile(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, readFileSync(source));
  return statSync(destination).size;
}

/** Writes the corrected worker into the tree. */
function writeWorker(source) {
  const corrected = correctWorker(readFileSync(source, 'utf8'));
  mkdirSync(ENGINE, { recursive: true });
  writeFileSync(join(ENGINE, 'worker.min.js'), corrected);
  return Buffer.byteLength(corrected);
}

/** Fetches one language file unless the tree already carries it. */
async function fetchLanguage(language) {
  const destination = join(LANG, `${language.code}.traineddata.gz`);
  if (existsSync(destination)) {
    return { bytes: readFileSync(destination), fetched: false };
  }
  const response = await fetch(language.url);
  if (!response.ok) {
    throw new Error(`The download of ${language.code} failed: ${response.status} ${response.url}`);
  }
  const plain = Buffer.from(await response.arrayBuffer());
  return { bytes: gzipSync(plain), fetched: true };
}

/** Checks the two signatures the workbench checks when it loads the data. */
function assertGzip(bytes, name) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) {
    throw new Error(`${name} carries no gzip signature — the workbench would refuse it.`);
  }
  if (bytes.length < 200_000) {
    throw new Error(`${name} is ${bytes.length} bytes — far too small for language data.`);
  }
}

/**
 * Lays every asset of the proof into `public/ocr/`. Returns the bytes each
 * step wrote, for the report of the run.
 */
export async function fetchOcrAssets() {
  const workerSize = writeWorker(
    join(ROOT, 'node_modules', 'tesseract.js', 'dist', 'worker.min.js'),
  );
  const cores = [
    'tesseract-core-simd-lstm.wasm.js',
    'tesseract-core-lstm.wasm.js',
  ].map((name) => ({
    name,
    bytes: copyEngineFile(
      join(ROOT, 'node_modules', 'tesseract.js-core', name),
      join(ENGINE, name),
    ),
  }));

  mkdirSync(LANG, { recursive: true });
  const languages = [];
  for (const language of LANGUAGES) {
    const { bytes, fetched } = await fetchLanguage(language);
    assertGzip(bytes, `${language.code}.traineddata.gz`);
    writeFileSync(join(LANG, `${language.code}.traineddata.gz`), bytes);
    languages.push({ code: language.code, bytes: bytes.length, fetched });
  }
  return { workerSize, cores, languages };
}

/** Writes the notice the licences ask for. */
export function writeNotice() {
  writeFileSync(
    join(OCR, 'NOTICE.md'),
    readFileSync(join(ROOT, 'scripts', 'visual-proof', 'ocr-notice-template.md')),
  );
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('fetch-ocr-assets.mjs')) {
  const report = await fetchOcrAssets();
  writeNotice();
  console.log(`engine/worker.min.js        ${report.workerSize} bytes (corrected by exact match)`);
  for (const core of report.cores) {
    console.log(`engine/${core.name.padEnd(32)} ${core.bytes} bytes`);
  }
  for (const language of report.languages) {
    console.log(
      `lang/${language.code}.traineddata.gz   ${language.bytes} bytes` +
        (language.fetched ? ' (downloaded)' : ' (already in the tree)'),
    );
  }
  console.log('NOTICE.md written');
  console.log('the assets of the proof stand in public/ocr/');
}
