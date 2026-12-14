import { deflateSync } from 'node:zlib';
import { PDFDict, PDFDocument, PDFName, PDFRawStream, StandardFonts } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { dedupeIdenticalStreams } from '../../src/pdf/dedupeStreams';
import { exportPdf } from '../../src/pdf/export';
import { pruneUnusedResources } from '../../src/pdf/pruneResources';
import { auditSpaceUsage } from '../../src/pdf/spaceAudit';
import { sweepUnreachable } from '../../src/pdf/sweep';
import { TINY_JPEG } from '../fixtures';
import { exportPage } from './support';

describe('space usage audit, resource pruning, and stream deduplication', () => {
  it('classifies images, fonts, content streams, duplicate streams, and unused resources without mutating the doc', async () => {
    const doc = await PDFDocument.create();
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    const img1 = await doc.embedJpg(TINY_JPEG);
    const img2 = await doc.embedJpg(TINY_JPEG);
    const unusedImg = await doc.embedJpg(TINY_JPEG);

    const page = doc.addPage([595, 842]);
    page.drawText('Audited document body', { x: 72, y: 720, size: 14, font: helv });
    page.drawImage(img1, { x: 72, y: 500, width: 120, height: 80 });
    page.drawImage(img2, { x: 220, y: 500, width: 120, height: 80 });

    // Attach an XObject resource that no operator draws, then materialize indirect streams as loaded PDFs do.
    const xobjs = page.node.Resources()!.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (xobjs) xobjs.set(PDFName.of('UnusedIm'), unusedImg.ref);
    const saved = await doc.save();
    const loaded = await PDFDocument.load(saved);

    const beforeCount = loaded.context.enumerateIndirectObjects().length;
    const audit = auditSpaceUsage(loaded)!;
    expect(audit).not.toBeNull();

    expect(audit.total).toBe(audit.images + audit.fonts + audit.contentStreams + audit.other);
    expect(audit.imageCount).toBe(3);
    expect(audit.images).toBeGreaterThan(0);
    expect(audit.contentStreams).toBeGreaterThan(0);
    expect(audit.fontCount).toBeGreaterThan(0);
    expect(audit.duplicateStreams).toBe(2);
    expect(audit.duplicateBytes).toBeGreaterThan(0);
    expect(audit.unusedResources).toBe(1);
    expect(loaded.context.enumerateIndirectObjects().length).toBe(beforeCount);
  });

  it('prunes unused page resources and consolidates identical streams before sweep', async () => {
    const doc = await PDFDocument.create();
    const context = doc.context;
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    const raw = Buffer.alloc(600);
    let seed = 0x13572468;
    for (let i = 0; i < raw.length; i += 1) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      raw[i] = (seed >>> 24) & 0xff;
    }
    const dupBytes = deflateSync(raw);
    const s1 = PDFRawStream.of(
      context.obj({ Type: 'XObject', Subtype: 'Image', Width: 10, Height: 10, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'FlateDecode' }),
      dupBytes,
    );
    const s2 = PDFRawStream.of(
      context.obj({ Type: 'XObject', Subtype: 'Image', Width: 10, Height: 10, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'FlateDecode' }),
      dupBytes,
    );
    const unused = PDFRawStream.of(
      context.obj({ Type: 'XObject', Subtype: 'Image', Width: 4, Height: 4, ColorSpace: 'DeviceGray', BitsPerComponent: 8 }),
      new Uint8Array(64).fill(9),
    );

    const p1 = doc.addPage([595, 842]);
    p1.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
    p1.node.Resources()!.set(PDFName.of('XObject'), context.obj({ Im1: context.register(s1), Dead: context.register(unused) }));
    p1.node.set(PDFName.of('Contents'), context.stream('BT /F1 12 Tf 72 720 Td (One) Tj ET /Im1 Do'));

    const p2 = doc.addPage([595, 842]);
    p2.node.Resources()!.set(PDFName.of('Font'), context.obj({ F1: helv.ref }));
    p2.node.Resources()!.set(PDFName.of('XObject'), context.obj({ Im2: context.register(s2) }));
    p2.node.set(PDFName.of('Contents'), context.stream('BT /F1 12 Tf 72 720 Td (Two) Tj ET /Im2 Do'));

    const rawBytes = await doc.save();
    const loaded = await PDFDocument.load(rawBytes);

    const pruned = pruneUnusedResources(loaded);
    const deduped = dedupeIdenticalStreams(loaded);
    const swept = sweepUnreachable(loaded);

    expect(pruned).toBeGreaterThanOrEqual(1);
    expect(deduped).toBeGreaterThanOrEqual(1);
    expect(swept).toBeGreaterThanOrEqual(2);

    const exported = await exportPdf([{ docId: 'a', document: await PDFDocument.load(rawBytes) }], [exportPage('a', 0), exportPage('a', 1)]);
    expect(exported.resourcesPruned).toBeGreaterThanOrEqual(1);
    expect(exported.streamsDeduped).toBeGreaterThanOrEqual(1);
    expect(exported.bytes.byteLength).toBeLessThan(rawBytes.byteLength);
  });
});
