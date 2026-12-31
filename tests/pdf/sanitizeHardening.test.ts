import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNull,
  PDFRawStream,
  PDFRef,
  PDFString,
  StandardFonts,
} from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { sanitizeDocument } from '../../src/pdf/sanitize';
import { decodedFile } from './objectModel';
import { exportPage } from './support';

describe('sanitize hardening (R2: OCMD, Image/Annot /OC, linear DAG, nested /Next)', () => {
  it('F1: strips OCMD hidden content in /Properties across /AnyOn, /AllOn, /AnyOff, /AllOff, /VE, and unknown policies', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);

    const visibleOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('VisibleLayer') }));
    const hiddenOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('HiddenLayer') }));
    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({
        OCGs: [visibleOcg, hiddenOcg],
        D: { ON: [visibleOcg], OFF: [hiddenOcg] },
      }),
    );

    const ocmdAnyOnHidden = context.register(context.obj({ Type: 'OCMD', OCGs: [hiddenOcg] }));
    const ocmdAllOnHidden = context.register(
      context.obj({ Type: 'OCMD', OCGs: [visibleOcg, hiddenOcg], P: 'AllOn' }),
    );
    const ocmdAnyOnVisible = context.register(
      context.obj({ Type: 'OCMD', OCGs: [visibleOcg, hiddenOcg], P: 'AnyOn' }),
    );
    const ocmdAllOffHidden = context.register(
      context.obj({ Type: 'OCMD', OCGs: [visibleOcg], P: 'AllOff' }),
    );
    const ocmdAnyOffHidden = context.register(
      context.obj({ Type: 'OCMD', OCGs: [visibleOcg], P: 'AnyOff' }),
    );
    const ocmdVeAndHidden = context.register(
      context.obj({ Type: 'OCMD', VE: [PDFName.of('And'), visibleOcg, hiddenOcg] }),
    );
    const ocmdVeOrVisible = context.register(
      context.obj({ Type: 'OCMD', VE: [PDFName.of('Or'), visibleOcg, hiddenOcg] }),
    );
    const ocmdVeNotHidden = context.register(
      context.obj({ Type: 'OCMD', VE: [PDFName.of('Not'), visibleOcg] }),
    );
    const ocmdUnknownPolicy = context.register(
      context.obj({ Type: 'OCMD', OCGs: [visibleOcg], P: 'BogusPolicy' }),
    );

    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
    page.node.Resources()!.set(
      PDFName.of('Properties'),
      context.obj({
        P1: ocmdAnyOnHidden,
        P2: ocmdAllOnHidden,
        P3: ocmdAnyOnVisible,
        P4: ocmdAllOffHidden,
        P5: ocmdAnyOffHidden,
        P6: ocmdVeAndHidden,
        P7: ocmdVeOrVisible,
        P8: ocmdVeNotHidden,
        P9: ocmdUnknownPolicy,
      }),
    );
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        [
          'BT /F1 12 Tf 72 780 Td (PUBLIC_BODY) Tj ET',
          '/OC /P1 BDC BT /F1 12 Tf 72 760 Td (OCMD_ANYON_SECRET) Tj ET EMC',
          '/OC /P2 BDC BT /F1 12 Tf 72 740 Td (OCMD_ALLON_SECRET) Tj ET EMC',
          '/OC /P3 BDC BT /F1 12 Tf 72 720 Td (OCMD_ANYON_VISIBLE) Tj ET EMC',
          '/OC /P4 BDC BT /F1 12 Tf 72 700 Td (OCMD_ALLOFF_SECRET) Tj ET EMC',
          '/OC /P5 BDC BT /F1 12 Tf 72 680 Td (OCMD_ANYOFF_SECRET) Tj ET EMC',
          '/OC /P6 BDC BT /F1 12 Tf 72 660 Td (OCMD_VE_AND_SECRET) Tj ET EMC',
          '/OC /P7 BDC BT /F1 12 Tf 72 640 Td (OCMD_VE_OR_VISIBLE) Tj ET EMC',
          '/OC /P8 BDC BT /F1 12 Tf 72 620 Td (OCMD_VE_NOT_SECRET) Tj ET EMC',
          '/OC /P9 BDC BT /F1 12 Tf 72 600 Td (OCMD_UNKNOWN_POLICY_SECRET) Tj ET EMC',
        ].join('\n'),
      ),
    );

    const loaded = await loadPdf(await doc.save());
    const exported = await exportPdf([{ docId: 'ocmd', document: loaded }], [exportPage('ocmd', 0)], {
      sanitize: {
        hiddenLayers: true,
        metadata: false,
        hiddenAnnotations: false,
        attachmentsAndScripts: false,
        privateData: false,
      },
    });

    const decoded = decodedFile(exported.bytes);
    expect(exported.sanitizeReport?.hiddenLayersRemoved).toBe(1);
    expect(decoded).toContain('PUBLIC_BODY');
    expect(decoded).toContain('OCMD_ANYON_VISIBLE');
    expect(decoded).toContain('OCMD_VE_OR_VISIBLE');
    expect(decoded).not.toContain('OCMD_ANYON_SECRET');
    expect(decoded).not.toContain('OCMD_ALLON_SECRET');
    expect(decoded).not.toContain('OCMD_ALLOFF_SECRET');
    expect(decoded).not.toContain('OCMD_ANYOFF_SECRET');
    expect(decoded).not.toContain('OCMD_VE_AND_SECRET');
    expect(decoded).not.toContain('OCMD_VE_NOT_SECRET');
    expect(decoded).not.toContain('OCMD_UNKNOWN_POLICY_SECRET');
  });

  it('F2: removes hidden /OC Image XObjects (page & nested Form) and hidden /OC page annotations with accurate counts', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);

    const visibleOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('VisibleMedia') }));
    const hiddenOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('HiddenMedia') }));
    const hiddenOcmd = context.register(context.obj({ Type: 'OCMD', OCGs: [hiddenOcg] }));
    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({
        OCGs: [visibleOcg, hiddenOcg],
        D: { ON: [visibleOcg], OFF: [hiddenOcg] },
      }),
    );

    const enc = new TextEncoder();
    const makeImage = (marker: string, ocRef: typeof hiddenOcg) =>
      context.register(
        PDFRawStream.of(
          context.obj({
            Type: 'XObject',
            Subtype: 'Image',
            Width: 8,
            Height: 1,
            ColorSpace: 'DeviceRGB',
            BitsPerComponent: 8,
            Length: enc.encode(marker).length,
            OC: ocRef,
          }),
          enc.encode(marker),
        ),
      );

    const hiddenPageImg = makeImage('HIDDEN_PAGE_IMAGE_SECRET', hiddenOcg);
    const visiblePageImg = makeImage('VISIBLE_PAGE_IMAGE_KEEP!', visibleOcg);
    const hiddenFormImg = makeImage('HIDDEN_FORM_IMAGE_SECRET', hiddenOcmd);

    const formWithHiddenImg = context.register(
      context.flateStream('BT /F1 12 Tf 10 10 Td (FORM_KEEP) Tj ET q 50 0 0 50 0 0 cm /ImFormSec Do Q', {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 200, 100],
        Resources: {
          Font: { F1: font.ref },
          XObject: { ImFormSec: hiddenFormImg },
        },
      }),
    );

    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
    page.node.Resources()!.set(
      PDFName.of('XObject'),
      context.obj({
        ImSec: hiddenPageImg,
        ImVis: visiblePageImg,
        FmHost: formWithHiddenImg,
      }),
    );
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        'BT /F1 12 Tf 72 740 Td (PAGE_TEXT_KEEP) Tj ET q 50 0 0 50 72 600 cm /ImSec Do Q q 50 0 0 50 150 600 cm /ImVis Do Q /FmHost Do',
      ),
    );

    const hiddenOcAnnot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [50, 50, 70, 70],
        Contents: PDFString.of('OC_ANNOT_SECRET_NOTE'),
        OC: hiddenOcg,
      }),
    );
    const linkedPopup = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Popup',
        Rect: [70, 50, 180, 120],
        Parent: hiddenOcAnnot,
      }),
    );
    const hiddenOcmdAnnot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [90, 50, 110, 70],
        Contents: PDFString.of('OCMD_ANNOT_SECRET_NOTE'),
        OC: hiddenOcmd,
      }),
    );
    const visibleOcAnnot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [130, 50, 150, 70],
        Contents: PDFString.of('OC_ANNOT_VISIBLE_NOTE'),
        OC: visibleOcg,
      }),
    );
    page.node.set(
      PDFName.of('Annots'),
      context.obj([hiddenOcAnnot, linkedPopup, hiddenOcmdAnnot, visibleOcAnnot]),
    );

    const loaded = await loadPdf(await doc.save());
    const exported = await exportPdf([{ docId: 'media', document: loaded }], [exportPage('media', 0)], {
      sanitize: {
        hiddenLayers: true,
        hiddenAnnotations: false,
        metadata: false,
        attachmentsAndScripts: false,
        privateData: false,
      },
    });

    const decoded = decodedFile(exported.bytes);
    expect(exported.sanitizeReport?.hiddenLayersRemoved).toBe(1);
    expect(exported.sanitizeReport?.hiddenAnnotationsRemoved).toBe(3);

    expect(decoded).toContain('PAGE_TEXT_KEEP');
    expect(decoded).toContain('FORM_KEEP');
    expect(decoded).toContain('VISIBLE_PAGE_IMAGE_KEEP!');
    expect(decoded).toContain('OC_ANNOT_VISIBLE_NOTE');

    expect(decoded).not.toContain('HIDDEN_PAGE_IMAGE_SECRET');
    expect(decoded).not.toContain('HIDDEN_FORM_IMAGE_SECRET');
    expect(decoded).not.toContain('/ImSec Do');
    expect(decoded).not.toContain('/ImFormSec Do');
    expect(decoded).not.toContain('OC_ANNOT_SECRET_NOTE');
    expect(decoded).not.toContain('OCMD_ANNOT_SECRET_NOTE');

    const outDoc = await loadPdf(exported.bytes);
    const outPage = outDoc.getPages()[0]!;
    const outXObj = outPage.node.Resources()?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    expect(outXObj?.has(PDFName.of('ImSec'))).toBe(false);
    expect(outXObj?.has(PDFName.of('ImVis'))).toBe(true);
    const outAnnots = outPage.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    expect(outAnnots?.size()).toBe(1);
  });

  it('F4: recursively sanitizes /Next chains attached to nested safe actions directly via sanitizeDocument', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const page = doc.addPage([595, 842]);

    const nestedONextJs = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [10, 10, 40, 30],
        A: {
          S: 'GoTo',
          D: [page.ref, PDFName.of('Fit')],
          O: {
            S: 'GoTo',
            D: [page.ref, PDFName.of('Fit')],
            Next: { S: 'JavaScript', JS: PDFString.of('app.alert("nested-o-next")') },
          },
        },
      }),
    );

    const nextThenNestedOArray = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [50, 10, 80, 30],
        A: {
          S: 'GoTo',
          D: [page.ref, PDFName.of('Fit')],
          Next: {
            S: 'GoTo',
            D: [page.ref, PDFName.of('Fit')],
            O: {
              S: 'URI',
              URI: PDFString.of('https://example.org/outer'),
              Next: [
                { S: 'Launch', F: PDFString.of('calc.exe') },
                { S: 'URI', URI: PDFString.of('https://example.org/keep') },
              ],
            },
          },
        },
      }),
    );

    const paNestedNextJs = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [90, 10, 120, 30],
        PA: {
          S: 'GoTo',
          D: [page.ref, PDFName.of('Fit')],
          O: {
            S: 'GoTo',
            D: [page.ref, PDFName.of('Fit')],
            Next: { S: 'JavaScript', JS: PDFString.of('app.alert("pa-nested-next")') },
          },
        },
      }),
    );

    const sharedJsAction = context.register(
      context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert("shared-next")') }),
    );
    const sharedUnsafeNextAnnot = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [130, 10, 160, 30],
        A: {
          S: 'GoTo',
          D: [page.ref, PDFName.of('Fit')],
          Next: sharedJsAction,
          O: {
            S: 'GoTo',
            D: [page.ref, PDFName.of('Fit')],
            Next: sharedJsAction,
          },
        },
      }),
    );

    page.node.set(
      PDFName.of('Annots'),
      context.obj([nestedONextJs, nextThenNestedOArray, paNestedNextJs, sharedUnsafeNextAnnot]),
    );

    const fieldWithNestedNext = context.register(
      context.obj({
        FT: 'Btn',
        T: PDFString.of('SafeBtn'),
        A: {
          S: 'GoTo',
          D: [page.ref, PDFName.of('Fit')],
          O: {
            S: 'GoTo',
            D: [page.ref, PDFName.of('Fit')],
            Next: { S: 'JavaScript', JS: PDFString.of('app.alert("field-nested-next")') },
          },
        },
      }),
    );
    doc.catalog.set(PDFName.of('AcroForm'), context.obj({ Fields: [fieldWithNestedNext] }));

    const report = sanitizeDocument(doc, [], {
      metadata: false,
      hiddenAnnotations: false,
      hiddenLayers: false,
      attachmentsAndScripts: true,
      privateData: false,
    });

    expect(report.scriptsAndActionsRemoved).toBe(6);

    const a1 = context.lookup(nestedONextJs, PDFDict).lookup(PDFName.of('A'), PDFDict);
    expect(a1.lookup(PDFName.of('S'), PDFName).decodeText()).toBe('GoTo');
    expect(a1.lookup(PDFName.of('O'), PDFDict).has(PDFName.of('Next'))).toBe(false);

    const a2 = context.lookup(nextThenNestedOArray, PDFDict).lookup(PDFName.of('A'), PDFDict);
    const a2NextO = a2.lookup(PDFName.of('Next'), PDFDict).lookup(PDFName.of('O'), PDFDict);
    const a2NextArr = a2NextO.lookup(PDFName.of('Next'), PDFArray);
    expect(a2NextArr.size()).toBe(1);
    expect(a2NextArr.lookup(0, PDFDict).lookup(PDFName.of('URI'), PDFString).decodeText()).toBe(
      'https://example.org/keep',
    );

    const pa3 = context.lookup(paNestedNextJs, PDFDict).lookup(PDFName.of('PA'), PDFDict);
    expect(pa3.lookup(PDFName.of('O'), PDFDict).has(PDFName.of('Next'))).toBe(false);

    const a4 = context.lookup(sharedUnsafeNextAnnot, PDFDict).lookup(PDFName.of('A'), PDFDict);
    expect(a4.has(PDFName.of('Next'))).toBe(false);
    expect(a4.lookup(PDFName.of('O'), PDFDict).has(PDFName.of('Next'))).toBe(false);

    const fieldA = context.lookup(fieldWithNestedNext, PDFDict).lookup(PDFName.of('A'), PDFDict);
    expect(fieldA.lookup(PDFName.of('O'), PDFDict).has(PDFName.of('Next'))).toBe(false);

    // Clear unreferenced indirect object before raw byte check (exportPdf runs sweepUnreachable).
    context.delete(sharedJsAction);
    const saved = decodedFile(await doc.save());
    expect(saved).not.toContain('app.alert');
    expect(saved).not.toContain('calc.exe');
    expect(saved).toContain('https://example.org/keep');
  });

  it('F3: scrubs a shared Form XObject DAG of depth 26 in linear O(V*K) time (< 200 ms) without exponential blowup', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);

    const hiddenOcgA = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('DagSecretA') }));
    const hiddenOcgB = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('DagSecretB') }));
    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({
        OCGs: [hiddenOcgA, hiddenOcgB],
        D: { OFF: [hiddenOcgA, hiddenOcgB] },
      }),
    );

    let childRef = context.register(
      context.flateStream(
        [
          'BT /F1 12 Tf 72 720 Td (DAG_LEAF_PUBLIC) Tj ET',
          '/OC /L1 BDC BT /F1 12 Tf 72 700 Td (DAG_LEAF_SECRET_A) Tj ET EMC',
          '/OC /L2 BDC BT /F1 12 Tf 72 680 Td (DAG_LEAF_SECRET_B) Tj ET EMC',
        ].join('\n'),
        {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 400, 200],
          Resources: { Font: { F1: font.ref } },
        },
      ),
    );

    const depth = 26;
    for (let level = depth - 1; level >= 0; level -= 1) {
      // Introduce a second hidden property mid-DAG to verify multi-key propagation.
      const resources =
        level === 13
          ? {
              XObject: { Left: childRef, Right: childRef },
              Properties: { L2: hiddenOcgB },
            }
          : {
              XObject: { Left: childRef, Right: childRef },
            };
      childRef = context.register(
        context.flateStream('/Left Do /Right Do', {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 400, 200],
          Resources: resources,
        }),
      );
    }

    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
    page.node.Resources()!.set(PDFName.of('Properties'), context.obj({ L1: hiddenOcgA }));
    page.node.Resources()!.set(PDFName.of('XObject'), context.obj({ Root: childRef }));
    page.node.set(PDFName.of('Contents'), context.stream('/Root Do'));

    const startMs = performance.now();
    const report = sanitizeDocument(doc, [], {
      hiddenLayers: true,
      metadata: false,
      hiddenAnnotations: false,
      attachmentsAndScripts: false,
      privateData: false,
    });
    const elapsedMs = performance.now() - startMs;

    expect(elapsedMs).toBeLessThan(200);
    expect(report.hiddenLayersRemoved).toBe(2);

    const saved = decodedFile(await doc.save());
    expect(saved).toContain('DAG_LEAF_PUBLIC');
    expect(saved).not.toContain('DAG_LEAF_SECRET_A');
    expect(saved).not.toContain('DAG_LEAF_SECRET_B');
  });

  it('Audit hardening: fails closed on /Not invalid /VE, memoizes /VE DAGs, handles shared page /Resources, and blocks /Type /Font action spoofing', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);

    const visibleOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('AuditVis') }));
    const hiddenOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('AuditHid') }));
    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({ OCGs: [visibleOcg, hiddenOcg], D: { ON: [visibleOcg], OFF: [hiddenOcg] } }),
    );

    // 1. /Not wrapping an unknown /VE operator must fail closed (hidden), never flip to visible.
    const ocmdNotInvalid = context.register(
      context.obj({ Type: 'OCMD', VE: [PDFName.of('Not'), [PDFName.of('BogusOp'), visibleOcg]] }),
    );

    // 2. Shared /VE DAG of depth 30 (2^30 without memoization) must evaluate linearly.
    let veNode = context.register(context.obj([PDFName.of('And'), visibleOcg, hiddenOcg]));
    for (let i = 0; i < 30; i += 1) {
      veNode = context.register(context.obj([PDFName.of('Or'), veNode, veNode]));
    }
    const ocmdVeDag = context.register(context.obj({ Type: 'OCMD', VE: veNode }));

    // 3. Shared /Resources dict across Page 1 and Page 2 (deferred delete check).
    const enc = new TextEncoder();
    const sharedHiddenImg = context.register(
      PDFRawStream.of(
        context.obj({
          Type: 'XObject',
          Subtype: 'Image',
          Width: 4,
          Height: 1,
          ColorSpace: 'DeviceRGB',
          BitsPerComponent: 8,
          Length: enc.encode('SHARED_IMG_SECRET').length,
          OC: hiddenOcg,
        }),
        enc.encode('SHARED_IMG_SECRET'),
      ),
    );
    const sharedResources = context.register(
      context.obj({
        Font: { F1: font.ref },
        Properties: { PNot: ocmdNotInvalid, PVeDag: ocmdVeDag, PHid: hiddenOcg },
        XObject: { ImShared: sharedHiddenImg },
      }),
    );

    const p1 = doc.addPage([595, 842]);
    const p2 = doc.addPage([595, 842]);
    p1.node.set(PDFName.of('Resources'), sharedResources);
    p2.node.set(PDFName.of('Resources'), sharedResources);
    p1.node.set(
      PDFName.of('Contents'),
      context.stream(
        [
          'BT /F1 12 Tf 72 740 Td (P1_PUBLIC) Tj ET',
          '/OC /PNot BDC BT /F1 12 Tf 72 720 Td (VE_NOT_BOGUS_SECRET) Tj ET EMC',
          '/OC /PVeDag BDC BT /F1 12 Tf 72 700 Td (VE_DAG_30_SECRET) Tj ET EMC',
          '/OC /PHid BDC BT /F1 12 Tf 72 680 Td (SHARED_P1_SECRET) Tj ET EMC',
          'q 20 0 0 20 0 0 cm /ImShared Do Q',
        ].join('\n'),
      ),
    );
    p2.node.set(
      PDFName.of('Contents'),
      context.stream(
        [
          'BT /F1 12 Tf 72 740 Td (P2_PUBLIC) Tj ET',
          '/OC /PHid BDC BT /F1 12 Tf 72 700 Td (SHARED_P2_SECRET) Tj ET EMC',
          'q 20 0 0 20 0 0 cm /ImShared Do Q',
        ].join('\n'),
      ),
    );

    // 4. /Type /Font spoofing on nested unsafe action, nested safe action /Next, and /P action.
    const spoofDirect = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [10, 10, 30, 30],
        A: {
          S: 'GoTo',
          D: [p1.ref, PDFName.of('Fit')],
          O: { Type: 'Font', S: 'JavaScript', JS: PDFString.of('app.alert("spoof-direct")') },
        },
      }),
    );
    const spoofNestedNext = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [40, 10, 60, 30],
        A: {
          S: 'GoTo',
          D: [p1.ref, PDFName.of('Fit')],
          O: {
            Type: 'Font',
            S: 'GoTo',
            D: [p1.ref, PDFName.of('Fit')],
            Next: { S: 'JavaScript', JS: PDFString.of('app.alert("spoof-next")') },
          },
        },
      }),
    );
    const pKeyAction = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [70, 10, 90, 30],
        A: {
          S: 'GoTo',
          D: [p1.ref, PDFName.of('Fit')],
          P: { S: 'JavaScript', JS: PDFString.of('app.alert("p-key-js")') },
        },
      }),
    );
    p1.node.set(PDFName.of('Annots'), context.obj([spoofDirect, spoofNestedNext, pKeyAction]));

    const startMs = performance.now();
    const report = sanitizeDocument(doc, [], {
      hiddenLayers: true,
      attachmentsAndScripts: true,
      metadata: false,
      hiddenAnnotations: false,
      privateData: false,
    });
    const elapsedMs = performance.now() - startMs;

    expect(elapsedMs).toBeLessThan(200);
    expect(report.scriptsAndActionsRemoved).toBe(3);
    expect(context.lookup(spoofDirect, PDFDict).has(PDFName.of('A'))).toBe(false);
    expect(
      context.lookup(spoofNestedNext, PDFDict).lookup(PDFName.of('A'), PDFDict).lookup(PDFName.of('O'), PDFDict).has(PDFName.of('Next')),
    ).toBe(false);
    expect(context.lookup(pKeyAction, PDFDict).has(PDFName.of('A'))).toBe(false);

    const saved = decodedFile(await doc.save());
    expect(saved).toContain('P1_PUBLIC');
    expect(saved).toContain('P2_PUBLIC');
    expect(saved).not.toContain('VE_NOT_BOGUS_SECRET');
    expect(saved).not.toContain('VE_DAG_30_SECRET');
    expect(saved).not.toContain('SHARED_P1_SECRET');
    expect(saved).not.toContain('SHARED_P2_SECRET');
    expect(saved).not.toContain('SHARED_IMG_SECRET');
    expect(saved).not.toContain('/ImShared Do');
    expect(saved).not.toContain('app.alert');
  });

  it('R2-N1: strips OCGs hidden via /Usage /View /ViewState /OFF or /Export /ExportState /OFF while keeping /ViewState /ON', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);

    const viewOffOcg = context.register(
      context.obj({
        Type: 'OCG',
        Name: PDFString.of('UsageViewOff'),
        Usage: { View: { ViewState: 'OFF' } },
      }),
    );
    const exportOffOcg = context.register(
      context.obj({
        Type: 'OCG',
        Name: PDFString.of('UsageExportOff'),
        Usage: { Export: { ExportState: 'OFF' } },
      }),
    );
    const viewOnPrintOffOcg = context.register(
      context.obj({
        Type: 'OCG',
        Name: PDFString.of('UsageViewOnPrintOff'),
        Usage: { View: { ViewState: 'ON' }, Print: { PrintState: 'OFF' } },
      }),
    );

    // Explicitly listed in /D /ON so only /Usage hides viewOffOcg and exportOffOcg.
    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({
        OCGs: [viewOffOcg, exportOffOcg, viewOnPrintOffOcg],
        D: { ON: [viewOffOcg, exportOffOcg, viewOnPrintOffOcg] },
      }),
    );

    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
    page.node.Resources()!.set(
      PDFName.of('Properties'),
      context.obj({ LViewOff: viewOffOcg, LExpOff: exportOffOcg, LViewOn: viewOnPrintOffOcg }),
    );
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        [
          'BT /F1 12 Tf 72 760 Td (USAGE_PUBLIC_KEEP) Tj ET',
          '/OC /LViewOff BDC BT /F1 12 Tf 72 740 Td (USAGE_HIDDEN_SECRET) Tj ET EMC',
          '/OC /LExpOff BDC BT /F1 12 Tf 72 720 Td (USAGE_EXPORT_SECRET) Tj ET EMC',
          '/OC /LViewOn BDC BT /F1 12 Tf 72 700 Td (USAGE_VIEW_ON_KEEP) Tj ET EMC',
        ].join('\n'),
      ),
    );

    const loaded = await loadPdf(await doc.save());
    const exported = await exportPdf([{ docId: 'usage', document: loaded }], [exportPage('usage', 0)], {
      sanitize: {
        hiddenLayers: true,
        metadata: false,
        hiddenAnnotations: false,
        attachmentsAndScripts: false,
        privateData: false,
      },
    });

    const decoded = decodedFile(exported.bytes);
    expect(exported.sanitizeReport?.hiddenLayersRemoved).toBeGreaterThanOrEqual(2);
    expect(decoded).toContain('USAGE_PUBLIC_KEEP');
    expect(decoded).toContain('USAGE_VIEW_ON_KEEP');
    expect(decoded).not.toContain('USAGE_HIDDEN_SECRET');
    expect(decoded).not.toContain('USAGE_EXPORT_SECRET');
  });

  it('R2-N2: fails closed (hidden) on empty OCMD /OCGs [] and /OCGs [null]', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);

    const visibleOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('OnlyVisible') }));
    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({ OCGs: [visibleOcg], D: { ON: [visibleOcg] } }),
    );

    const emptyOcmd = context.register(context.obj({ Type: 'OCMD', OCGs: [] }));
    const nullOnlyOcmd = context.register(context.obj({ Type: 'OCMD', OCGs: [PDFNull] }));
    const danglingAnyOffOcmd = context.register(
      context.obj({ Type: 'OCMD', P: 'AnyOff', OCGs: [PDFRef.of(99999, 0), visibleOcg] }),
    );
    const malformedAllOffOcmd = context.register(
      context.obj({ Type: 'OCMD', P: 'AllOff', OCGs: [123] }),
    );

    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
    page.node.Resources()!.set(
      PDFName.of('Properties'),
      context.obj({
        LVis: visibleOcg,
        LEmpty: emptyOcmd,
        LNull: nullOnlyOcmd,
        LDang: danglingAnyOffOcmd,
        LMal: malformedAllOffOcmd,
      }),
    );
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        [
          '/OC /LVis BDC BT /F1 12 Tf 72 760 Td (EMPTY_OCMD_PUBLIC_KEEP) Tj ET EMC',
          '/OC /LEmpty BDC BT /F1 12 Tf 72 740 Td (EMPTY_OCMD_SECRET) Tj ET EMC',
          '/OC /LNull BDC BT /F1 12 Tf 72 720 Td (NULL_OCMD_SECRET) Tj ET EMC',
          '/OC /LDang BDC BT /F1 12 Tf 72 700 Td (DANGLING_ANYOFF_SECRET) Tj ET EMC',
          '/OC /LMal BDC BT /F1 12 Tf 72 680 Td (MALFORMED_ALLOFF_SECRET) Tj ET EMC',
        ].join('\n'),
      ),
    );

    const loaded = await loadPdf(await doc.save());
    const exported = await exportPdf([{ docId: 'empty', document: loaded }], [exportPage('empty', 0)], {
      sanitize: {
        hiddenLayers: true,
        metadata: false,
        hiddenAnnotations: false,
        attachmentsAndScripts: false,
        privateData: false,
      },
    });

    const decoded = decodedFile(exported.bytes);
    expect(exported.sanitizeReport?.hiddenLayersRemoved).toBe(1);
    expect(decoded).toContain('EMPTY_OCMD_PUBLIC_KEEP');
    expect(decoded).not.toContain('EMPTY_OCMD_SECRET');
    expect(decoded).not.toContain('NULL_OCMD_SECRET');
    expect(decoded).not.toContain('DANGLING_ANYOFF_SECRET');
    expect(decoded).not.toContain('MALFORMED_ALLOFF_SECRET');
  });

  it('R2-N3: tracks hidden OCGs by object ref for nameless OCGs and duplicate-name OCGs', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);

    const namelessHidden = context.register(context.obj({ Type: 'OCG' }));
    const namelessVisible = context.register(context.obj({ Type: 'OCG' }));
    const dupVisible = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('DuplicateLayer') }));
    const dupHidden = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('DuplicateLayer') }));

    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({
        OCGs: [namelessHidden, namelessVisible, dupVisible, dupHidden],
        D: { ON: [namelessVisible, dupVisible], OFF: [namelessHidden, dupHidden] },
      }),
    );

    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
    page.node.Resources()!.set(
      PDFName.of('Properties'),
      context.obj({
        LNamelessOff: namelessHidden,
        LNamelessOn: namelessVisible,
        LDupOn: dupVisible,
        LDupOff: dupHidden,
      }),
    );
    page.node.set(
      PDFName.of('Contents'),
      context.stream(
        [
          '/OC /LNamelessOff BDC BT /F1 12 Tf 72 760 Td (NAMELESS_OCG_SECRET) Tj ET EMC',
          '/OC /LNamelessOn BDC BT /F1 12 Tf 72 740 Td (NAMELESS_OCG_KEEP) Tj ET EMC',
          '/OC /LDupOn BDC BT /F1 12 Tf 72 720 Td (DUP_NAME_VISIBLE_KEEP) Tj ET EMC',
          '/OC /LDupOff BDC BT /F1 12 Tf 72 700 Td (DUP_NAME_HIDDEN_SECRET) Tj ET EMC',
        ].join('\n'),
      ),
    );

    const savedBytes = await doc.save();

    // 1. Export pipeline (cross-context PDFObjectCopier mapping)
    const loaded = await loadPdf(savedBytes);
    const exported = await exportPdf([{ docId: 'ref', document: loaded }], [exportPage('ref', 0)], {
      sanitize: {
        hiddenLayers: true,
        metadata: false,
        hiddenAnnotations: false,
        attachmentsAndScripts: false,
        privateData: false,
      },
    });
    const decoded = decodedFile(exported.bytes);
    expect(exported.sanitizeReport?.hiddenLayersRemoved).toBe(2);
    expect(decoded).toContain('NAMELESS_OCG_KEEP');
    expect(decoded).toContain('DUP_NAME_VISIBLE_KEEP');
    expect(decoded).not.toContain('NAMELESS_OCG_SECRET');
    expect(decoded).not.toContain('DUP_NAME_HIDDEN_SECRET');

    // 2. Direct sanitizeDocument (same-context ref identity)
    const directDoc = await loadPdf(savedBytes);
    const directReport = sanitizeDocument(directDoc, [], {
      hiddenLayers: true,
      metadata: false,
      hiddenAnnotations: false,
      attachmentsAndScripts: false,
      privateData: false,
    });
    const directDecoded = decodedFile(await directDoc.save());
    expect(directReport.hiddenLayersRemoved).toBe(2);
    expect(directDecoded).toContain('NAMELESS_OCG_KEEP');
    expect(directDecoded).toContain('DUP_NAME_VISIBLE_KEEP');
    expect(directDecoded).not.toContain('NAMELESS_OCG_SECRET');
    expect(directDecoded).not.toContain('DUP_NAME_HIDDEN_SECRET');
  });

  it('R2-N4: strips hidden layers in /AP, Tiling /PatternType 1, /ExtGState /SMask /G, and Form /ImX Do without own /XObject', async () => {
    const doc = await PDFDocument.create();
    const { context } = doc;
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const page = doc.addPage([595, 842]);

    const hiddenOcg = context.register(context.obj({ Type: 'OCG', Name: PDFString.of('DeepHidden') }));
    doc.catalog.set(
      PDFName.of('OCProperties'),
      context.obj({ OCGs: [hiddenOcg], D: { OFF: [hiddenOcg] } }),
    );

    // 1. Annotation /AP /N (direct stream) and /AP /D (state sub-dict stream)
    const apNormal = context.register(
      context.flateStream(
        'BT /F1 10 Tf 0 0 Td (AP_VISIBLE_KEEP) Tj ET /OC /LAP BDC BT /F1 10 Tf 0 12 Td (AP_PATTERN_SMASK_SECRET) Tj ET EMC',
        {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 100, 30],
          Resources: { Font: { F1: font.ref }, Properties: { LAP: hiddenOcg } },
        },
      ),
    );
    const apDownOn = context.register(
      context.flateStream(
        'BT /F1 10 Tf 0 0 Td (AP_STATE_KEEP) Tj ET /OC /LState BDC BT /F1 10 Tf 0 12 Td (AP_STATE_SECRET) Tj ET EMC',
        {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 100, 30],
          Resources: { Font: { F1: font.ref }, Properties: { LState: hiddenOcg } },
        },
      ),
    );
    const annotWithAp = context.register(
      context.obj({
        Type: 'Annot',
        Subtype: 'Stamp',
        Rect: [20, 20, 120, 50],
        AP: { N: apNormal, D: { On: apDownOn } },
      }),
    );
    page.node.set(PDFName.of('Annots'), context.obj([annotWithAp]));

    // 2. Tiling Pattern (/PatternType 1)
    const tilingPattern = context.register(
      context.flateStream(
        'BT /F1 10 Tf 0 0 Td (PATTERN_KEEP) Tj ET /OC /LPat BDC BT /F1 10 Tf 0 12 Td (PATTERN_HIDDEN_SECRET) Tj ET EMC',
        {
          Type: 'Pattern',
          PatternType: 1,
          PaintType: 1,
          TilingType: 1,
          BBox: [0, 0, 40, 40],
          XStep: 40,
          YStep: 40,
          Resources: { Font: { F1: font.ref }, Properties: { LPat: hiddenOcg } },
        },
      ),
    );

    // 3. Soft-Mask Transparency Group (/ExtGState -> /SMask -> /G)
    const smaskGroup = context.register(
      context.flateStream(
        'BT /F1 10 Tf 0 0 Td (SMASK_KEEP) Tj ET /OC /LSM BDC BT /F1 10 Tf 0 12 Td (SMASK_HIDDEN_SECRET) Tj ET EMC',
        {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 100, 100],
          Group: { S: 'Transparency' },
          Resources: { Font: { F1: font.ref }, Properties: { LSM: hiddenOcg } },
        },
      ),
    );
    const extGs = context.register(
      context.obj({
        Type: 'ExtGState',
        SMask: { Type: 'Mask', S: 'Luminosity', G: smaskGroup },
      }),
    );
    const extGsNone = context.register(context.obj({ Type: 'ExtGState', SMask: 'None' }));
    const shadingPattern = context.register(context.obj({ Type: 'Pattern', PatternType: 2 }));

    // 4. Form with its OWN /Resources (Font only, NO /XObject) invoking page-level hidden Image /ImPageSec Do
    const enc = new TextEncoder();
    const imgBytes = enc.encode('FORM_OWN_RES_IMG_SECRET');
    const hiddenPageImg = context.register(
      PDFRawStream.of(
        context.obj({
          Type: 'XObject',
          Subtype: 'Image',
          Width: 8,
          Height: 1,
          ColorSpace: 'DeviceRGB',
          BitsPerComponent: 8,
          Length: imgBytes.length,
          OC: hiddenOcg,
        }),
        imgBytes,
      ),
    );
    const formNoXObjRes = context.register(
      context.flateStream(
        'BT /F1 12 Tf 10 10 Td (FORM_OWN_RES_KEEP) Tj ET q 40 0 0 40 0 0 cm /ImPageSec Do Q',
        {
          Type: 'XObject',
          Subtype: 'Form',
          BBox: [0, 0, 200, 100],
          Resources: { Font: { F1: font.ref } },
        },
      ),
    );

    page.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: font.ref }));
    page.node.Resources()!.set(PDFName.of('Pattern'), context.obj({ Pat1: tilingPattern, PatShade: shadingPattern }));
    page.node.Resources()!.set(PDFName.of('ExtGState'), context.obj({ GS1: extGs, GSNone: extGsNone }));
    page.node.Resources()!.set(
      PDFName.of('XObject'),
      context.obj({ ImPageSec: hiddenPageImg, FmNoXObj: formNoXObjRes }),
    );
    page.node.set(
      PDFName.of('Contents'),
      context.stream('q /GS1 gs /Pattern cs /Pat1 scn 0 0 40 40 re f Q /FmNoXObj Do'),
    );

    const loaded = await loadPdf(await doc.save());
    const exported = await exportPdf([{ docId: 'deep', document: loaded }], [exportPage('deep', 0)], {
      sanitize: {
        hiddenLayers: true,
        metadata: false,
        hiddenAnnotations: false,
        attachmentsAndScripts: false,
        privateData: false,
      },
    });

    const decoded = decodedFile(exported.bytes);
    expect(decoded).toContain('AP_VISIBLE_KEEP');
    expect(decoded).toContain('AP_STATE_KEEP');
    expect(decoded).toContain('PATTERN_KEEP');
    expect(decoded).toContain('SMASK_KEEP');
    expect(decoded).toContain('FORM_OWN_RES_KEEP');

    expect(decoded).not.toContain('AP_PATTERN_SMASK_SECRET');
    expect(decoded).not.toContain('AP_STATE_SECRET');
    expect(decoded).not.toContain('PATTERN_HIDDEN_SECRET');
    expect(decoded).not.toContain('SMASK_HIDDEN_SECRET');
    expect(decoded).not.toContain('FORM_OWN_RES_IMG_SECRET');
    expect(decoded).not.toContain('/ImPageSec Do');
  });
});
