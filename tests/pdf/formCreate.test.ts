/**
 * The fields the workbench authors on a page (§2.16, v0.8).
 *
 * A field is not ink: it stays interactive in the exported file. These tests
 * read the written file back and ask the form of the file — a radio group that
 * a reader can click, a signature field a reader can sign.
 */
import { PDFDict, PDFDocument, PDFName, PDFStream } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { radioBoxes } from '../../src/core/acroform';
import { displayedRect } from '../../src/core/frame';
import type { PageBox } from '../../src/core/frame';
import type { PlacedField } from '../../src/core/types';
import { exportPdf } from '../../src/pdf/export';
import { readForm } from '../../src/pdf/formRead';
import { formDocument, threePages } from '../fixtures';
import { annotationText, annotations, exportPage, makeBurn, makePng, streamContent } from './support';

const A4: PageBox = { x: 0, y: 0, width: 595, height: 842 };

/** A radio group with the options of the workbench. */
function radioField(name = 'Choice', rect = { x: 72, y: 500, width: 200, height: 90 }): PlacedField {
  return { id: 'field-1', kind: 'radio', name, options: ['Yes', 'No', 'Maybe'], rect };
}

/** A reader strokes the border half a point outside the rectangle, so pdf-lib widens the written rectangle. */
function widgetRect(place: { x: number; y: number; width: number; height: number }) {
  return { x: place.x - 0.5, y: place.y - 0.5, width: place.width + 1, height: place.height + 1 };
}

/** Exports one page of a source document, with the fields given. */
async function writePage(fields: PlacedField[], options = {}, sourceIndex = 0, rotation = 0) {
  const source = await PDFDocument.load(await threePages());
  const entry = { ...exportPage('doc', sourceIndex, rotation), fields };
  return exportPdf([{ docId: 'doc', document: source }], [entry], options);
}

/** Exports a source document of its own, with the fields on its first page. */
async function writeOfSource(sourceBytes: Promise<Uint8Array>, fields: PlacedField[]) {
  const source = await PDFDocument.load(await sourceBytes);
  const entry = { ...exportPage('doc', 0), fields };
  return exportPdf([{ docId: 'doc', document: source }], [entry]);
}

describe('the fields the workbench authors', () => {
  it('AT-X40 writes a radio group the reader can click', async () => {
    const { bytes } = await writePage([radioField()]);
    const form = (await PDFDocument.load(bytes)).getForm();
    const group = form.getRadioGroup('Choice');

    expect(group.getOptions()).toEqual(['Yes', 'No', 'Maybe']);
    expect(group.acroField.getWidgets()).toHaveLength(3);

    // The options stand inside the rectangle, the first one at the top.
    const places = group.acroField.getWidgets().map((widget) => widget.getRectangle());
    const expected = radioBoxes(radioField().rect, 3).map(widgetRect);
    for (const [index, place] of places.entries()) {
      expect(place.x).toBeCloseTo(expected[index]!.x, 1);
      expect(place.y).toBeCloseTo(expected[index]!.y, 1);
      expect(place.width).toBeCloseTo(expected[index]!.width, 1);
      expect(place.height).toBeCloseTo(expected[index]!.height, 1);
    }
    expect(places[0]!.y).toBeGreaterThan(places[1]!.y);
    expect(places[1]!.y).toBeGreaterThan(places[2]!.y);
  });

  it('AT-X40 carries the value the panel chose into the file', async () => {
    const { bytes } = await writePage([radioField()], { formValues: { doc: { Choice: 'Maybe' } } });
    const group = (await PDFDocument.load(bytes)).getForm().getRadioGroup('Choice');
    expect(group.getSelected()).toBe('Maybe');
  });

  it('AT-X41 writes a signature field with a look of its own', async () => {
    const { bytes } = await writePage([
      { id: 'field-2', kind: 'signature', name: 'Sign here', options: [], rect: { x: 72, y: 300, width: 200, height: 60 } },
    ]);
    const out = await PDFDocument.load(bytes);

    const field = readForm(out)?.fields.find((entry) => entry.name === 'Sign here');
    expect(field?.kind).toBe('signature');
    expect(field?.signed).toBe(false);

    // The widget of the field carries the dashed border as its look.
    const widget = annotations(out, 0).find((annot) => annotationText(annot, 'T') === 'Sign here');
    expect(widget).toBeDefined();
    const look = widget!.lookup(PDFName.of('AP'), PDFDict).lookup(PDFName.of('N'), PDFStream);
    const content = streamContent(look);
    expect(content).toContain('6 3 d');
    expect(content).toContain('re S');
  });

  it('AT-X42 writes a second field of the same base under a name of its own', async () => {
    const second = await PDFDocument.load(await threePages());
    const output = await exportPdf(
      [{ docId: 'doc', document: second }],
      [
        { ...exportPage('doc', 0), fields: [radioField('Choice')] },
        { ...exportPage('doc', 1), fields: [radioField('Choice')] },
      ],
    );

    const names = readForm(await PDFDocument.load(output.bytes))?.fields.map((field) => field.name);
    expect(names).toContain('Choice');
    expect(names).toContain('Choice-2');
  });

  it('AT-X42 keeps the name of the source beside a field built on it', async () => {
    const { bytes } = await writeOfSource(formDocument(), [radioField('invoice.recipient')]);
    const fields = readForm(await PDFDocument.load(bytes))!.fields;

    const source = fields.find((field) => field.name === 'invoice.recipient');
    expect(source?.kind).toBe('text');
    const authored = fields.find((field) => field.name === 'invoice.recipient-2');
    expect(authored?.kind).toBe('radio');
  });

  it('AT-X43 leaves a field under a redaction out of the file and names the loss', async () => {
    const place = { x: 60, y: 745, width: 260, height: 36 };
    const hidden = radioField('Choice', place);
    const source = await PDFDocument.load(await threePages());
    const entry = {
      ...exportPage('doc', 0),
      burns: [makeBurn({ kind: 'redaction', rect: place })],
      fields: [hidden],
    };
    const { bytes, losses } = await exportPdf([{ docId: 'doc', document: source }], [entry]);

    expect(losses).toContain('fields-under-redactions');
    const fields = readForm(await PDFDocument.load(bytes))?.fields ?? [];
    expect(fields.some((field) => field.name === 'Choice')).toBe(false);
  });

  it('AT-X45 lays a field of a turned picture page where the user drew it', async () => {
    const rect = { x: 72, y: 700, width: 200, height: 80 };
    const source = await PDFDocument.load(await threePages());
    const entry = {
      ...exportPage('doc', 0, 90),
      raster: { bytes: makePng(842, 595), format: 'png' as const, width: 842, height: 595 },
      fields: [radioField('Choice', rect)],
    };
    const { bytes } = await exportPdf([{ docId: 'doc', document: source }], [entry]);

    const expected = radioBoxes(displayedRect(A4, 90, rect), 3).map(widgetRect);
    const widgets = (await PDFDocument.load(bytes)).getForm().getRadioGroup('Choice').acroField.getWidgets();
    expect(widgets).toHaveLength(3);
    for (const [index, widget] of widgets.entries()) {
      const place = widget.getRectangle();
      expect(place.x).toBeCloseTo(expected[index]!.x, 1);
      expect(place.y).toBeCloseTo(expected[index]!.y, 1);
    }
    // The first option stands at the top of the turned page as well.
    const [first, second] = widgets.map((widget) => widget.getRectangle().y);
    expect(first!).toBeGreaterThan(second!);
  });

  it('AT-X46 writes the field of a duplicated page beside the field of the page', async () => {
    const source = await PDFDocument.load(await threePages());
    const output = await exportPdf(
      [{ docId: 'doc', document: source }],
      [
        { ...exportPage('doc', 0), fields: [radioField('Choice')] },
        { ...exportPage('doc', 0), fields: [{ ...radioField('Choice'), id: 'field-2' }] },
      ],
    );
    const out = await PDFDocument.load(output.bytes);
    const names = readForm(out)?.fields.map((field) => field.name);
    expect(names).toContain('Choice');
    expect(names).toContain('Choice-2');
    expect(out.getForm().getRadioGroup('Choice').acroField.getWidgets()).toHaveLength(3);
    expect(out.getForm().getRadioGroup('Choice-2').acroField.getWidgets()).toHaveLength(3);
  });
});
