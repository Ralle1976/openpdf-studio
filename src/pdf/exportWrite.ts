/**
 * Writing the working document back to a PDF — the per-page export loop.
 *
 * Copies each requested page in order, applies its rotation and markups as real
 * PDF annotations, burns its ink into the page, and collects the written pages
 * beside the regions and metadata the finalisation step needs.
 *
 * FileAttachment annotations carried by a page are stripped here (#78): an
 * embedded file a page carries as a FileAttachment annotation must not travel
 * unreported into the export. Every stripped FileAttachment counts toward the
 * `attachments` export loss, reported by `exportLosses` in the caller.
 */
import { PDFArray, PDFDict, PDFImage, PDFName } from '@cantoo/pdf-lib';
import type { PDFContext, PDFDocument, PDFPage, PDFObject } from '@cantoo/pdf-lib';

import type { ExportPage } from '../core/types';
import type { PdfSource, ExportOptions } from './exportTypes';
import { buildAnnotation, attachAnnotations, uniqueName } from './annotation';
import { batesBurnLayers } from './bates';
import {
  computeDocumentDigestPreview,
  drawSignatureAuditFooter,
  embedBurnImages,
  formatSignatureAuditFooter,
} from './burnImage';
import { drawBurns } from './burn';
import { headerFooterBurnLayers } from './drawHeaderFooter';
import { drawVectorMarkups } from './drawMarkups';
import { writeCrop } from './pageCrop';
import { pageCopier } from './copyPage';
import { PdfError } from './document';
import type { BakeRegion, ProofReport, UnprovenPage } from './bakePlan';
import { redactPage, cutPageText } from './redactPage';
import type { CutPage } from './redactPage';
import { cutRedactedText } from './redact';
import { drawTextEdits } from './textEdits';
import type { ExtraEditFonts } from './textEdits';
import { degrees } from '@cantoo/pdf-lib';
import { normalizeRotation } from '../core/frame';
import { pageBox, redactionsLast } from './exportGeometry';
import { batesOffsetsOf } from './exportGeometry';
import { watermarkBurnLayers } from './watermark';
import { compressPageImages } from './compressImages';
import { readForm, stripAnnots, widgetAnnotsOf } from './formRead';
import type { FormSource } from './formRead';
import { writePlacedFields } from './formCreate';
import { redactionRects, removeAnnotationsUnderRedactions, underRedaction } from './redactBoxes';
import { dropPrivatePageKeys } from './pageKeys';
import { inkInBlack, regionsOfCopiedPage, regionsOfPicturePage } from './bakePlan';
import type { BurnFonts } from './faces';
import type { UnicodeFont } from './unicodeFont';

export interface ExportWriteContext {
  sources: readonly PdfSource[];
  pages: readonly ExportPage[];
  options: ExportOptions;
  output: PDFDocument;
  fonts: BurnFonts;
  unicode: UnicodeFont | null;
  extraEditFonts: ExtraEditFonts;
  byDocId: Map<string, PdfSource>;
  usedNames: Set<string>;
  forms: Map<string, FormSource>;
  outputPages: Map<string, PDFPage[]>;
  batesOffsets: ReturnType<typeof batesOffsetsOf>;
  marked: Set<number>;
  hfMarked: Set<number>;
  hfDate: string;
  hfFilename: string;
  copyOf: ReturnType<typeof pageCopier>;
  embeddedBurnImages: Map<string, PDFImage>;
  sourceDigests: Map<string, string>;
  auditOption: ExportOptions['signatureAuditFooter'];
  auditMeta: { signer?: string; signedAt?: string };
  canYield: boolean;
  lastYield: number;
  maybeYield: (force?: boolean) => Promise<void>;
}

export interface ExportWriteResult {
  written: ExportPage[];
  proofs: ProofReport[];
  unproven: UnprovenPage[];
  bakeRegions: BakeRegion[];
  restRegions: RestTextRegion[];
  translucentInk: number;
  fieldsUnderRedactions: boolean;
  placedWritten: boolean;
  fileAttachmentsStripped: number;
  hygiene: {
    droppedPageKeys: number;
    orphanAnnotations: number;
    clearedOptions: number;
    contentGroups: number;
    hiddenGroups: number;
  };
  wroteRedaction: boolean;
  sourceDigests: Map<string, string>;
  outputPages: Map<string, PDFPage[]>;
  compressionKeptOriginal: boolean | undefined;
}

type RestTextRegion = {
  page: number;
  rects: readonly { x: number; y: number; width: number; height: number }[];
  overlayTexts?: string[];
};

export async function writeExportPages(ctx: ExportWriteContext): Promise<ExportWriteResult> {
  const {
    pages,
    options,
    output,
    fonts,
    extraEditFonts,
    byDocId,
    usedNames,
    forms,
    outputPages,
    batesOffsets,
    marked,
    hfMarked,
    hfDate,
    hfFilename,
    copyOf,
    embeddedBurnImages,
    sourceDigests,
    auditOption,
    auditMeta,
  } = ctx;
  const written: ExportPage[] = [];
  const proofs: ProofReport[] = [];
  const unproven: UnprovenPage[] = [];
  const bakeRegions: BakeRegion[] = [];
  const restRegions: RestTextRegion[] = [];
  let translucentInk = 0;
  let fieldsUnderRedactions = false;
  let placedWritten = false;
  let fileAttachmentsStripped = 0;
  const hygiene = {
    droppedPageKeys: 0,
    orphanAnnotations: 0,
    clearedOptions: 0,
    contentGroups: 0,
    hiddenGroups: 0,
  };
  let wroteRedaction = false;
  let compressionKeptOriginal: boolean | undefined;

  for (const [index, entry] of pages.entries()) {
    const source = byDocId.get(entry.sourceDocId);
    if (!source) throw new PdfError('unsupported', `No open document matches "${entry.sourceDocId}".`);
    const pageCount = source.document.getPageCount();
    if (entry.sourceIndex < 0 || entry.sourceIndex >= pageCount) {
      throw new PdfError(
        'unsupported',
        `Page ${entry.sourceIndex} does not exist in document "${entry.sourceDocId}".`,
      );
    }

    const rotation = normalizeRotation(entry.rotation);
    const box = pageBox(source.document.getPage(entry.sourceIndex));
    const redactions = redactionRects(entry);
    const activeTextEdits = (entry.textEdits ?? []).filter(
      (edit) => !underRedaction(edit.rect, redactions),
    );
    const placed = (entry.fields ?? []).filter((field) => {
      const kept = !underRedaction(field.rect, redactions);
      if (!kept) fieldsUnderRedactions = true;
      return kept;
    });
    if (placed.length > 0) placedWritten = true;
    const refs = entry.markups
      .filter((markup) => !underRedaction(markup.rect, redactions))
      .map((markup) =>
        buildAnnotation(
          output.context,
          markup,
          uniqueName(usedNames, markup.id),
          box,
          rotation,
          Boolean(entry.raster),
          options.pdfa,
        ),
      );

    const rawBurns = [...entry.burns];
    if (options.bates && batesOffsets.has(index)) {
      rawBurns.push(
        ...batesBurnLayers(options.bates, batesOffsets.get(index)!, box, rotation, fonts),
      );
    }
    if (options.watermark && marked.has(index)) {
      rawBurns.push(...watermarkBurnLayers(options.watermark, box, rotation));
    }
    if (options.headerFooter?.enabled && hfMarked.has(index)) {
      rawBurns.push(
        ...headerFooterBurnLayers(
          options.headerFooter,
          index + 1,
          pages.length,
          hfFilename,
          hfDate,
          box,
          rotation,
          fonts,
        ),
      );
    }
    const burns =
      options.pdfa === 'pdfa-1b'
        ? rawBurns.map((burn) => (burn.opacity < 1 ? { ...burn, opacity: 1 } : burn))
        : rawBurns;

    const baked = options.blackInkOnly ? inkInBlack(burns) : { burns, translucent: 0 };
    const ink = baked.burns;
    translucentInk += baked.translucent;
    await embedBurnImages(output, ink, {
      blackInkOnly: options.blackInkOnly,
      cache: embeddedBurnImages,
    });
    let auditFooterText: string | null = null;
    if (auditOption && ink.some((burn) => burn.kind === 'signature')) {
      let digestHex = sourceDigests.get(entry.sourceDocId);
      if (!digestHex) {
        const srcBytes = await source.document.save({
          addDefaultPage: false,
          updateFieldAppearances: false,
        });
        digestHex = (await computeDocumentDigestPreview(srcBytes)).sha256;
        sourceDigests.set(entry.sourceDocId, digestHex);
      }
      const signer =
        auditMeta.signer ??
        ink.find((burn) => burn.kind === 'signature' && burn.author.trim().length > 0)?.author;
      auditFooterText = formatSignatureAuditFooter({
        signer,
        signedAt: auditMeta.signedAt ?? hfDate,
        digestHex,
      });
    }

    let picture = entry.raster ?? null;
    let cut: CutPage | null = null;
    if (!picture && redactions.length > 0) {
      const redacted = await redactPage(source.document, entry.sourceIndex, redactions, () =>
        options.pictureOfPage
          ? options.pictureOfPage({
              sourceDocId: entry.sourceDocId,
              sourceIndex: entry.sourceIndex,
              rotation,
              redactions,
            })
          : Promise.resolve(null),
      );
      cut = redacted.cut;
      picture = redacted.picture;
      if (!cut && !picture) {
        throw new PdfError(
          'unsupported',
          `The words under the redaction of page ${entry.sourceIndex + 1} cannot be taken out of this file.`,
        );
      }
      if (cut && activeTextEdits.length > 0) {
        cutRedactedText(
          cut.document.getPage(cut.index),
          activeTextEdits.map((edit) => edit.sourceRect),
        );
      }
    } else if (!picture && activeTextEdits.length > 0) {
      cut = await cutPageText(
        source.document,
        entry.sourceIndex,
        activeTextEdits.map((edit) => edit.sourceRect),
      );
    }

    if (picture) {
      const fresh = output.addPage([picture.width, picture.height]);
      const image =
        picture.format === 'jpeg'
          ? await output.embedJpg(picture.bytes)
          : await output.embedPng(picture.bytes);
      fresh.drawImage(image, {
        x: 0,
        y: 0,
        width: picture.width,
        height: picture.height,
      });
      writeCrop(fresh, entry.crop, box, rotation, true);
      if (activeTextEdits.length > 0) {
        drawTextEdits(fresh, activeTextEdits, box, rotation, fonts, extraEditFonts, 'displayed');
      }
      drawBurns(fresh, redactionsLast(ink), box, rotation, fonts, 'displayed', embeddedBurnImages);
      if (auditFooterText) {
        drawSignatureAuditFooter(fresh, auditFooterText, box, rotation, fonts, 'displayed', Boolean(options.blackInkOnly));
      }
      if ((entry.drawings?.length ?? 0) > 0 || (entry.measurements?.length ?? 0) > 0) {
        drawVectorMarkups(
          fresh,
          entry.drawings ?? [],
          entry.measurements ?? [],
          box,
          rotation,
          fonts,
          'displayed',
        );
      }
      if (placed.length > 0) {
        writePlacedFields(
          output,
          placed,
          fresh,
          box,
          rotation,
          options.formValues?.[entry.sourceDocId] ?? {},
          usedNames,
          'displayed',
        );
      }
      if (redactions.length > 0) {
        unproven.push({ page: output.getPageCount() - 1, raster: picture });
      }
      if (options.blackInkOnly) {
        bakeRegions.push({
          page: output.getPageCount() - 1,
          ...regionsOfPicturePage(ink, box, rotation, pageBox(fresh)),
          tolerant: picture.format === 'jpeg',
        });
      }
      written.push({ ...entry, raster: picture });
      continue;
    }

    const from = cut ? cut.document : source.document;
    const at = cut ? cut.index : entry.sourceIndex;
    const copied = await copyOf(from, at);
    if (!copied) {
      throw new PdfError(
        'unsupported',
        `Page ${entry.sourceIndex} of document "${entry.sourceDocId}" could not be copied.`,
      );
    }

    attachAnnotations(output.context, copied, refs);
    copied.setRotation(degrees(rotation));
    writeCrop(copied, entry.crop, box, rotation, false);
    if (activeTextEdits.length > 0) {
      drawTextEdits(copied, activeTextEdits, box, rotation, fonts, extraEditFonts, 'user');
    }
    drawBurns(copied, redactionsLast(ink), box, rotation, fonts, 'user', embeddedBurnImages);
    if (auditFooterText) {
      drawSignatureAuditFooter(copied, auditFooterText, box, rotation, fonts, 'user', Boolean(options.blackInkOnly));
    }
    if ((entry.drawings?.length ?? 0) > 0 || (entry.measurements?.length ?? 0) > 0) {
      drawVectorMarkups(
        copied,
        entry.drawings ?? [],
        entry.measurements ?? [],
        box,
        rotation,
        fonts,
        'user',
      );
    }

    const form = formOf(source, forms);
    if (form) stripAnnots(copied, widgetAnnotsOf(form, entry.sourceIndex));

    if (redactions.length > 0) {
      wroteRedaction = true;
      const strip = removeAnnotationsUnderRedactions(copied, redactions);
      hygiene.orphanAnnotations += strip.orphan;
      hygiene.droppedPageKeys += dropPrivatePageKeys(copied);
    }

    // Strip FileAttachment annotations from every copied page (#78).
    fileAttachmentsStripped += stripFileAttachments(output.context, copied);

    if (placed.length > 0) {
      writePlacedFields(
        output,
        placed,
        copied,
        box,
        rotation,
        options.formValues?.[entry.sourceDocId] ?? {},
        usedNames,
        'user',
      );
    }

    output.addPage(copied);
    written.push(entry);
    if (redactions.length > 0) {
      const overlayTexts = [
        ...ink
          .filter((burn) => burn.kind !== 'redaction' && burn.text.trim().length > 0)
          .flatMap((burn) => [burn.text, ...(burn.subline ? [burn.subline] : [])])
          .flatMap((text) => text.split(/\r?\n/))
          .map((line) => line.trim())
          .filter((line) => line.length > 0),
        ...activeTextEdits
          .flatMap((edit) => edit.text.split(/\r?\n/))
          .map((line) => line.trim())
          .filter((line) => line.length > 0),
      ];
      restRegions.push({
        page: output.getPageCount() - 1,
        rects: redactions,
        overlayTexts: overlayTexts.length > 0 ? overlayTexts : undefined,
      });
    }
    if (options.blackInkOnly) {
      bakeRegions.push({
        page: output.getPageCount() - 1,
        ...regionsOfCopiedPage(ink, pageBox(copied)),
        tolerant: false,
      });
    }
    const key = `${entry.sourceDocId}:${entry.sourceIndex}`;
    outputPages.set(key, [...(outputPages.get(key) ?? []), copied]);
  }

  if (options.compressImages) {
    const copied = [...outputPages.values()].flat();
    if (copied.length > 0) {
      const outcome = await compressPageImages(output, copied, options.compressImages);
      compressionKeptOriginal = outcome.shrunk === 0;
    } else {
      compressionKeptOriginal = true;
    }
  }

  return {
    written,
    proofs,
    unproven,
    bakeRegions,
    restRegions,
    translucentInk,
    fieldsUnderRedactions,
    placedWritten,
    fileAttachmentsStripped,
    hygiene,
    wroteRedaction,
    sourceDigests,
    outputPages,
    compressionKeptOriginal,
  };
}

/** Removes every FileAttachment annotation from a copied page (#78). */
function stripFileAttachments(context: PDFContext, page: PDFPage): number {
  const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
  if (!annots) return 0;
  const kept: PDFObject[] = [];
  let stripped = 0;
  for (let i = 0; i < annots.size(); i += 1) {
    const raw = annots.get(i);
    const dict = raw instanceof PDFDict ? raw : context.lookupMaybe(raw, PDFDict);
    if (dict) {
      const subtype = dict.get(PDFName.of('Subtype'));
      if (subtype instanceof PDFName && subtype.decodeText() === 'FileAttachment') {
        stripped += 1;
        continue;
      }
    }
    kept.push(raw);
  }
  if (stripped > 0) {
    if (kept.length === 0) page.node.delete(PDFName.of('Annots'));
    else page.node.set(PDFName.of('Annots'), context.obj(kept));
  }
  return stripped;
}

function formOf(source: PdfSource, forms: Map<string, FormSource>): FormSource | null {
  const known = forms.get(source.docId);
  if (known) return known;
  const form = readForm(source.document);
  if (form) forms.set(source.docId, form);
  return form;
}
