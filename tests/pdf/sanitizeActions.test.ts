import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRef, PDFString } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { sanitizeActionEntry } from '../../src/pdf/sanitizeActions';
import { sanitizeDocument } from '../../src/pdf/sanitize';
import { walk } from '../../src/pdf/walk';

/**
 * The bounds of the script engine the tests run in were measured before they
 * were used: a spread of 496,837 arguments and a recursion of 33,203 frames is
 * what the worker of the test runner takes, and a browser takes less. Every
 * number here stands above them, so each test fails where the walk spreads
 * and the chain recurses.
 */
const DICTIONARY_ENTRIES = 600_000;
const CHAIN_LINKS = 100_000;

describe('a file that writes more than a call stack takes (AT-X111)', () => {
  it('Issue #151 walks a dictionary with very many entries', async () => {
    const doc = await PDFDocument.create();
    const dict = doc.context.obj({});
    // A number is an object of its own each time; a name is cached by the
    // library, and one value under every key would be walked once.
    for (let index = 0; index < DICTIONARY_ENTRIES; index += 1) {
      dict.set(PDFName.of(`k${index}`), PDFNumber.of(index));
    }
    let visited = 0;

    walk(doc.context, dict, () => {
      visited += 1;
    });

    expect(visited).toBe(DICTIONARY_ENTRIES + 1);
  });

  it('Issue #151 cuts the unsafe end of a /Next chain longer than any call stack', async () => {
    const doc = await PDFDocument.create();
    const context = doc.context;
    const page = doc.addPage([300, 300]);
    const links: PDFRef[] = [];
    for (let index = 0; index < CHAIN_LINKS; index += 1) {
      links.push(context.register(context.obj({ S: 'GoTo', D: [page.ref, PDFName.of('Fit')] })));
    }
    for (let index = 0; index + 1 < CHAIN_LINKS; index += 1) {
      context.lookup(links[index]!, PDFDict).set(PDFName.of('Next'), links[index + 1]!);
    }
    // The end of the chain runs a program.
    context.lookup(links[CHAIN_LINKS - 1], PDFDict).set(
      PDFName.of('Next'),
      context.register(context.obj({ S: 'Launch', F: PDFString.of('calc.exe') })),
    );
    const holder = context.obj({ S: 'GoTo', D: [page.ref, PDFName.of('Fit')], Next: links[0] });
    const ref = context.register(holder);
    page.node.set(PDFName.of('Annots'), context.obj([context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 10], A: ref })]));

    const report = sanitizeDocument(doc, [], {
      metadata: false,
      hiddenAnnotations: false,
      hiddenLayers: false,
      attachmentsAndScripts: true,
      privateData: false,
    });

    expect(report.scriptsAndActionsRemoved).toBe(1);
    expect(context.lookup(links[CHAIN_LINKS - 1], PDFDict).has(PDFName.of('Next'))).toBe(false);
    expect(context.lookup(links[0], PDFDict).has(PDFName.of('Next'))).toBe(true);
  });

  it('Issue #151 cuts the link of every branch that names one unsafe action', async () => {
    const doc = await PDFDocument.create();
    const context = doc.context;
    const page = doc.addPage([300, 300]);
    const launch = context.register(context.obj({ S: 'Launch', F: PDFString.of('calc.exe') }));
    const first = context.register(context.obj({ S: 'GoTo', D: [page.ref, PDFName.of('Fit')], Next: launch }));
    const second = context.register(context.obj({ S: 'GoTo', D: [page.ref, PDFName.of('Fit')], Next: launch }));
    const head = context.register(context.obj({ S: 'GoTo', D: [page.ref, PDFName.of('Fit')], Next: context.obj([first, second]) }));

    const removed = sanitizeActionEntry(context, context.obj({ A: head }), PDFName.of('A'));

    expect(removed).toBe(2);
    expect(context.lookup(first, PDFDict).has(PDFName.of('Next'))).toBe(false);
    expect(context.lookup(second, PDFDict).has(PDFName.of('Next'))).toBe(false);
  });
});
