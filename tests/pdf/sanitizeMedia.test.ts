/**
 * The files that travel as media, and the files an annotation names (§2.6,
 * #168).
 *
 * A file can travel in a document as more than a FileAttachment: a rich media
 * clip, a sound, a movie, a screen, a 3D model carry their assets in the
 * document all the same, and any annotation names associated files under /AF.
 * The sanitize took the FileAttachment out and let the rest travel, and read
 * the subtype of an annotation only where it stood as a direct name.
 */
import { PDFDocument, PDFName, PDFString } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDict, PDFObject } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { loadPdf } from '../../src/pdf/document';
import { exportPdf } from '../../src/pdf/export';
import { decodedFile } from './objectModel';
import { annotationCount, annotations, annotationSubtype, exportPage } from './support';

const ASSET = 'MEDIA-ASSET-BYTES';
const RECT = [72, 700, 172, 740];

/** A file specification that carries its file in the document. */
function embeddedFile(context: PDFContext, name: string): PDFDict {
  return context.obj({
    Type: 'Filespec',
    F: PDFString.of(name),
    EF: { F: context.stream(new TextEncoder().encode(ASSET), { Type: 'EmbeddedFile' }) },
  });
}

const MEDIA: Record<string, (context: PDFContext) => PDFObject> = {
  RichMedia: (context) => context.obj({ Assets: { Names: [PDFString.of('clip'), embeddedFile(context, 'clip.mp4')] } }),
  Sound: (context) => embeddedFile(context, 'sound.wav'),
  Movie: (context) => context.obj({ F: PDFString.of('movie.mov'), Poster: context.obj({ F: PDFString.of('movie.png') }) }),
  Screen: (context) => context.obj({ S: 'Launch', F: PDFString.of('screen.exe') }),
  // The default view of a 3D stream names its artwork by a file specification.
  '3D': (context) => context.obj({ Type: '3D', DV: context.obj({ Type: '3D', VA: embeddedFile(context, 'model.u3d') }) }),
};

/** The dictionary of a media annotation, the way the format writes each kind. */
function mediaAnnotation(context: PDFContext, subtype: string): PDFDict {
  const body = MEDIA[subtype]!(context);
  const entry = subtype === 'Screen' ? 'A' : subtype;
  return context.obj({ Type: 'Annot', Subtype: subtype, Rect: RECT, [entry]: body }) as PDFDict;
}

/** A document of one page that carries the annotations a function adds. */
async function documentWith(add: (context: PDFContext, annots: PDFObject[]) => void): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const annots: PDFObject[] = [];
  add(doc.context, annots);
  page.node.set(PDFName.of('Annots'), doc.context.obj(annots));
  return doc.save();
}

const sanitize = { attachmentsAndScripts: true };
const subtypesOf = (doc: PDFDocument): string[] => annotations(doc, 0).map(annotationSubtype);

describe('the files that travel as media', () => {
  it.each(Object.keys(MEDIA))('AT-T70 takes a %s annotation with its asset out of a sanitized export', async (subtype) => {
    const source = await loadPdf(await documentWith((context, annots) => annots.push(context.register(mediaAnnotation(context, subtype)))));

    const { bytes, sanitizeReport } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], { sanitize });

    const out = await loadPdf(bytes);
    expect(annotationCount(out, 0)).toBe(0);
    expect(sanitizeReport?.attachmentsRemoved).toBe(1);
    expect(decodedFile(bytes)).not.toContain(ASSET);
  });

  it('AT-T71 takes the associated files off an annotation that stays', async () => {
    const source = await loadPdf(
      await documentWith((context, annots) =>
        annots.push(context.register(context.obj({ Type: 'Annot', Subtype: 'Text', Rect: RECT, Contents: PDFString.of('A note'), AF: [embeddedFile(context, 'note.csv')] }))),
      ),
    );

    const { bytes, sanitizeReport } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], { sanitize });

    const out = await loadPdf(bytes);
    // The note stays, as a note; the file it named does not.
    expect(subtypesOf(out)).toEqual(['Text']);
    expect(annotations(out, 0)[0]!.has(PDFName.of('AF'))).toBe(false);
    expect(sanitizeReport?.attachmentsRemoved).toBe(1);
    expect(decodedFile(bytes)).not.toContain(ASSET);
  });

  it('AT-T72 reads the subtype of an attachment through the reference it may stand at', async () => {
    const source = await loadPdf(
      await documentWith((context, annots) =>
        annots.push(context.register(context.obj({ Type: 'Annot', Subtype: context.register(PDFName.of('FileAttachment')), Rect: RECT, FS: embeddedFile(context, 'data.zip') }))),
      ),
    );

    const { bytes, sanitizeReport } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], { sanitize });

    expect(annotationCount(await loadPdf(bytes), 0)).toBe(0);
    expect(sanitizeReport?.attachmentsRemoved).toBe(1);
    expect(decodedFile(bytes)).not.toContain(ASSET);
  });

  it('leaves a link that leads to a page: the control', async () => {
    const source = await loadPdf(
      await documentWith((context, annots) =>
        annots.push(context.register(context.obj({ Type: 'Annot', Subtype: 'Link', Rect: RECT, A: { S: 'URI', URI: PDFString.of('https://example.org/docs') } }))),
      ),
    );

    const { bytes, sanitizeReport } = await exportPdf([{ docId: 'a', document: source }], [exportPage('a', 0)], { sanitize });

    expect(subtypesOf(await loadPdf(bytes))).toEqual(['Link']);
    expect(sanitizeReport?.attachmentsRemoved).toBe(0);
  });
});
