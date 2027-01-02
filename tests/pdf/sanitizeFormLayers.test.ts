/**
 * The hidden layers a form XObject carries in its own resources (§2.6, #168).
 *
 * A page draws a form by its name, and the form brings its own resources: a
 * property it marks a block of its content with can stand hidden in the
 * document. The sanitize scrubbed the forms a page draws only where the
 * resources of the page itself named a hidden property, and read the subtype
 * of a form only where it stood as a direct name.
 */
import { PDFDocument, PDFName, PDFString, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { decodedFile } from './objectModel';
import { exportPage, xObjectContent } from './support';

const FORM =
  '/OC /L1 BDC BT /F1 14 Tf 72 700 Td (TOP SECRET FORM) Tj ET EMC BT /F1 14 Tf 72 680 Td (PUBLIC FORM) Tj ET';

/**
 * A document of one page that draws a form whose marked block names the layer
 * the document hides. The property stands in the resources of the form or in
 * those of the page; the subtype of the form stands as a direct name or
 * behind a reference. Where the form is nested, the page draws an empty form
 * that draws the marked one - the form with the hidden block is reached only
 * through the resources of another form.
 */
async function drawingForm(shape: { property: 'form' | 'page'; indirectSubtype: boolean; nested?: boolean; hidden: boolean }): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const context = doc.context;
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);

  const layer = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('Internal') }));
  doc.catalog.set(PDFName.of('OCProperties'), context.obj({ OCGs: [layer], D: { OFF: shape.hidden ? [layer] : [] } }));

  const resources = page.node.Resources()!;
  resources.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
  if (shape.property === 'page') resources.set(PDFName.of('Properties'), context.obj({ L1: layer }));
  const formResources = { Font: { F1: helv.ref }, ...(shape.property === 'form' ? { Properties: { L1: layer } } : {}) };
  const marked = context.register(
    context.stream(FORM, {
      Type: 'XObject',
      Subtype: shape.indirectSubtype ? context.register(PDFName.of('Form')) : 'Form',
      BBox: [0, 0, 595, 842],
      Resources: formResources,
    }),
  );
  const drawn = shape.nested
    ? context.register(context.stream('/X1 Do', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 595, 842], Resources: { XObject: { X1: marked } } }))
    : marked;
  resources.set(PDFName.of('XObject'), context.obj({ X0: drawn }));
  page.node.set(PDFName.of('Contents'), context.stream('/X0 Do'));

  return doc.save();
}

const sanitize = { hiddenLayers: true };

describe('the hidden layers of a form a page draws', () => {
  it.each([
    { property: 'form', indirectSubtype: false, nested: false },
    { property: 'page', indirectSubtype: true, nested: false },
    // The page and the form it draws name no hidden property: only the nested form does.
    { property: 'form', indirectSubtype: false, nested: true },
  ] as const)('AT-T88 takes the hidden block out of a form whose property stands in its $property, subtype indirect: $indirectSubtype, nested: $nested', async (shape) => {
    const source = await loadPdf(await drawingForm({ ...shape, hidden: true }));

    const { bytes, sanitizeReport } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], { sanitize });

    const out = await loadPdf(bytes);
    expect(sanitizeReport?.hiddenLayersRemoved).toBe(1);
    expect(decodedFile(bytes)).not.toContain('TOP SECRET FORM');
    // What the page draws stays: the marked form itself, or the form that draws it.
    expect(xObjectContent(out, 0, 'X0')).toContain(shape.nested ? '/X1 Do' : 'PUBLIC FORM');
    expect(decodedFile(bytes)).toContain('PUBLIC FORM');
  });

  it('leaves the marked block of a form where the layer is shown: the control', async () => {
    const source = await loadPdf(await drawingForm({ property: 'form', indirectSubtype: false, hidden: false }));

    const { bytes, sanitizeReport } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], { sanitize });

    const out = await loadPdf(bytes);
    expect(sanitizeReport?.hiddenLayersRemoved).toBe(0);
    expect(xObjectContent(out, 0, 'X0')).toContain('TOP SECRET FORM');
  });
});
