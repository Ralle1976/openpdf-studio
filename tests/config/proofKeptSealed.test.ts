/**
 * tests/config/proofKeptSealed.test.ts — the proof of the work kept on a
 * sealed file.
 *
 * The proof walks the work kept on a sealed file against the built bundle
 * (`scripts/visual-proof/kept-sealed.mjs`) and writes eight pictures. A
 * picture cannot say whether a way lies whole under a finger or whether a
 * notice stands over a way of the tools: the walk measures it. This file
 * reads that the walk still asks.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const PROOF = join(ROOT, 'scripts', 'visual-proof.mjs');
const WALK = join(ROOT, 'scripts', 'visual-proof', 'kept-sealed.mjs');
const REACH = join(ROOT, 'scripts', 'visual-proof', 'reach.mjs');

describe('the visual proof of the work kept on a sealed file', () => {
  it('AT-H16 measures the ways of the work kept on a sealed file, from the desk to a phone', () => {
    // The promises live in modules of their own, as the layout checks do: a
    // proof that stopped calling them would still write its pictures.
    const driver = readFileSync(PROOF, 'utf8');
    const sealedAt = driver.indexOf('await checkKeptSealed(browser, BASE, bytes, OUT);');
    expect(sealedAt).toBeGreaterThan(driver.indexOf('await checkKeptWork(page, OUT);'));
    expect(driver.indexOf('await checkNotKept(browser, BASE, bytes);')).toBeGreaterThan(sealedAt);

    const walk = readFileSync(WALK, 'utf8');
    // What the question and the notice say is read from the page: the work
    // comes back with the password, the way out is no refusal, and the notice
    // of work kept in this browser cannot be waved away.
    expect(walk).toContain("'The work kept on it comes back with the password.'");
    expect(walk).toContain("'Not now'");
    expect(walk).toContain("name: 'Dismiss message'");
    // The windows the walk visits: a desk, a laptop, the smallest window that
    // keeps the columns of a desk, and a phone with a finger.
    expect(walk).toContain('width: 1280,');
    expect(walk).toContain('width: 1024,');
    expect(walk).toContain('hasTouch: true');
    for (const name of [
      'kept-sealed-question.png',
      'kept-sealed-notice.png',
      'kept-sealed-open.png',
      'kept-sealed-open-laptop.png',
      'kept-sealed-open-landscape.png',
      'kept-sealed-question-phone.png',
      'kept-sealed-notice-phone.png',
      'kept-sealed-open-phone.png',
    ]) {
      expect(walk).toContain(`'${name}'`);
    }
    // A notice over a page may not stand over a way of the tools.
    for (const zone of ['.toolbar', '.rail__ops', '.inspector', '.status']) {
      expect(walk).toContain(`selector: '${zone}'`);
    }

    const reach = readFileSync(REACH, 'utf8');
    // A label that broke into two lines was the defect of a phone: the lines
    // of a label are counted, not looked at.
    expect(reach).toContain('breaks into');
    expect(reach).toContain('is covered');
    // The middle of a button says nothing about a button that lies half under
    // a notice, as the swatches of the inspector did.
    expect(reach).toContain('touches(');
  });
});
