import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROBE = join(ROOT, 'scripts', 'privacy-probe.mjs');
const RUN = join(ROOT, 'scripts', 'privacy-probe', 'proof-run.mjs');
const REGISTERS = join(ROOT, 'scripts', 'privacy-probe', 'registers.mjs');

/**
 * AT-V05 is proven by the privacy probe and by no test of the suite: only a
 * browser runs the engine. A gate nothing holds to its walk passes without
 * measuring — and it did: before this test no walk of the probe ever wrote a
 * page as its picture, so no request of a proof run was ever seen. The probe is
 * read here the way `visualProof.test.ts` reads the proof.
 */
describe('the privacy probe', () => {
  it('AT-V05 drives a proof run before it holds the requests of one to the origin', () => {
    const probe = readFileSync(PROBE, 'utf8');
    const run = probe.indexOf('await checkProofRun(report, { browser, base, network, scan });');
    expect(run).toBeGreaterThan(0);
    // A proof run in a browser that keeps work, and the way out of it, are
    // walked too: the proof is the one part of the export that could keep a
    // cache of its own.
    expect(probe.indexOf('await checkKeptProof(report, { browser, base, network, scan });')).toBeGreaterThan(run);

    // A request is held to the origin by its address, and to "only reads" by
    // its method: a run that sends is a run that leaves the machine.
    const registers = readFileSync(REGISTERS, 'utf8');
    expect(registers).toContain('method: request.method()');
  });

  it('AT-V05 writes a page that is only a picture, and reads the proof line off the banner', () => {
    const run = readFileSync(RUN, 'utf8');
    // The words of the scan are pixels, so no cut can take them out and the
    // page takes the way of the picture. The box is drawn by the drag of a
    // pointer, not put into the file by hand.
    expect(run).toContain("getByRole('button', { name: /^Redact/ })");
    expect(run).toContain('await dragOnPage(page, BOX);');
    // The proof line is read from the page: a run whose proof was waved
    // through says nothing of reading the picture back.
    expect(run).toContain("'The picture was proven by reading it back'");
    // The engine and its language data are named: a run that asked for
    // neither proved nothing about where they come from.
    expect(run).toContain("'/ocr/engine/worker.min.js'");
    expect(run).toContain("'/ocr/lang/eng.traineddata.gz'");
    expect(run).toContain("'/ocr/lang/deu.traineddata.gz'");
    // The address of an asset is joined to the base the way the browser joins
    // it. The base ends in a slash and the asset begins with one: a plain
    // concatenation made a doubled slash, and no request of a proof run ever
    // matched the engine it had asked for.
    expect(run).toContain('new URL(asset, base).href');
    // A write that is refused is read by the word of the banner and not by the
    // budget running out: the wait for the file stands against the banner.
    expect(run).toContain('no file was written: the page says');
  });

  it('AT-V04 refuses the export by name when the origin carries no language data and no engine', () => {
    const run = readFileSync(RUN, 'utf8');
    expect(run).toContain("'**/ocr/lang/*.traineddata.gz'");
    expect(run).toContain("'**/ocr/engine/**'");
    expect(run).toContain("/language data \\((eng|deu)\\)/");
    // A refusal that still writes the file is the failure the criterion names.
    expect(run).toContain('file(s) were written beside the refusal');
  });
});
