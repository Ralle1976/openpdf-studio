/**
 * scripts/buyer-veto/composite.mjs — the words a composite font draws.
 *
 * A Type 0 font names its words through a CMap: two bytes of a string stand
 * for one glyph, and the file names what every code means in a /ToUnicode
 * CMap of its own. A cut that cannot read the CMap cannot say where the
 * words stand. This walk carries such a file and asks whether the words the
 * CMap names are taken out of it like any other words - and whether the
 * page stays a page.
 *
 * The file carries no font program at all: the engine reads the words
 * through the /ToUnicode CMap alone, the way the redaction reads the widths
 * through the CMap and the /W array of the descendant font.
 */
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib';

import { bytesOf, downloadFrom, textsOf } from './harness.mjs';
import { openWith } from './ink.mjs';

/** The covered title of the sheet, four codes the /ToUnicode names. */
const COVERED = '機密事項';

/** The line beside the box, four codes of its own. */
const BESIDE = '公開情報';

/** The sheet of the CJK file, in points. */
const SHEET = { width: 595, height: 842 };

/**
 * The sheet rectangle that covers the title.
 *
 * The title stands at x 64, y 700 in a size of 24: four codes of a thousand
 * units each, so the line runs a fifth of the sheet from the left, and the
 * box is drawn wider and taller than the line, the way a hand covers a line
 * of text with a marker.
 */
const BOX = { x: 52, y: 688, width: 200, height: 30 };

/**
 * The CJK file the walk drops on the workbench.
 *
 * The title 機密事項 and the line 公開情報 are written as two-byte codes of
 * the Identity-H CMap; the /ToUnicode CMap names what every code means. The
 * /W array of the descendant font gives every code a width of its own, and
 * the /DW of the font takes the codes it does not name.
 */
async function cjkDocument() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const context = doc.context;

  const meaning = PDFRawStream.of(
    context.obj({ Type: 'CMap', CMapType: 2 }),
    new TextEncoder().encode(
      '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
        '1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' +
        '8 beginbfchar\n' +
        '<0001> <6A52>\n<0002> <5BC6>\n<0003> <4E8B>\n<0004> <9805>\n' +
        '<0005> <516C>\n<0006> <958B>\n<0007> <60C5>\n<0008> <5831>\n' +
        'endbfchar\nendcmap\nCMapName currentdict end end\nend\n',
    ),
  );
  const meaningRef = context.register(meaning);

  const font = context.obj({
    Type: 'Font',
    Subtype: 'Type0',
    BaseFont: 'Test-CJK',
    Encoding: 'Identity-H',
    ToUnicode: meaningRef,
    DescendantFonts: [
      context.obj({
        Type: 'Font',
        Subtype: 'CIDFontType2',
        BaseFont: 'Test-CJK',
        CIDSystemInfo: context.obj({ Registry: 'Adobe', Ordering: 'Japan1', Supplement: 2 }),
        DW: 500,
        W: [1, [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000]],
      }),
    ],
  });
  const fontRef = context.register(font);

  page.node.set(PDFName.of('Resources'), context.obj({ Font: context.obj({ F0: fontRef }) }));
  page.node.set(
    PDFName.of('Contents'),
    context.stream(
      'BT /F0 24 Tf 1 0 0 1 64 700 Tm <0001000200030004> Tj ' +
        '1 0 0 1 64 650 Tm <0005000600070008> Tj ET\n',
    ),
  );

  return Buffer.from(await doc.save());
}

/** The redaction of the CJK words, the way the walk of the redaction runs. */
export async function composite(report, { browser, base }) {
  const written = await cjkDocument();
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1440, height: 900 } });
  try {
    const page = await openWith(context, base, 'cjk.pdf', written);
    let file;

    await report.check('the redaction takes the drag over the CJK words', async () => {
      await page.getByRole('button', { name: /^Redact/ }).click();
      const sheet = await page.locator('.sheet__canvas').first().boundingBox();
      if (!sheet) throw new Error('the sheet stands nowhere.');

      const scale = sheet.width / SHEET.width;
      const left = sheet.x + BOX.x * scale;
      const top = sheet.y + (SHEET.height - (BOX.y + BOX.height)) * scale;
      const right = sheet.x + (BOX.x + BOX.width) * scale;
      const bottom = sheet.y + (SHEET.height - BOX.y) * scale;

      await page.mouse.move(left, top);
      await page.mouse.down();
      await page.mouse.move(right, bottom, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(500);
    });

    await report.check('the words the CMap named are gone from the file', async () => {
      const download = await downloadFrom(page, () =>
        page.getByRole('button', { name: 'Export document' }).click(),
      );
      file = await bytesOf(download);
      const texts = await textsOf(file);
      if (texts[0]?.includes(COVERED)) {
        throw new Error(`the sheet still carries "${COVERED}".`);
      }
    });

    await report.check('the CJK line beside the box keeps standing', async () => {
      if (!file) throw new Error('the file was not written.');
      const texts = await textsOf(file);
      if (!texts[0]?.includes(BESIDE)) {
        throw new Error(`the sheet carries "${texts[0]?.trim().slice(0, 30) ?? 'nothing'}".`);
      }
    });

    await report.check('the CJK page stays a page and not a picture', async () => {
      if (!file) throw new Error('the file was not written.');
      const doc = await PDFDocument.load(file, { updateMetadata: false });
      const cover = doc.getPage(0);
      const xobjects = cover.node.get(PDFName.of('Resources'))?.get(PDFName.of('XObject'));
      const images = [];
      for (const [name, ref] of xobjects?.entries?.() ?? []) {
        void name;
        const stream = doc.context.lookup(ref);
        const dict = stream?.dict ?? stream;
        if (dict?.get(PDFName.of('Subtype'))?.toString() === '/Image') images.push(ref);
      }
      if (images.length > 0) {
        throw new Error('the exported sheet was flattened into a picture.');
      }
    });
  } finally {
    await context.close();
  }
}
