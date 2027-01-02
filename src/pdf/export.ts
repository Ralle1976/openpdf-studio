/**
 * Writing the working document back to a PDF.
 *
 * The file format itself belongs to pdf-lib; this module only translates the
 * domain model into it. Markups are written as *real* PDF annotations so an
 * exported file stays a first class PDF instead of a wrapper around one.
 * Burned-in ink is written into the page itself, because that is what ink is.
 */

import { PDFDocument, PDFImage, PDFPage, StandardFonts, degrees } from '@cantoo/pdf-lib';
import type { PDFRef } from '@cantoo/pdf-lib';

import type { ExportPage } from '../core/types';
import { attachAnnotations, buildAnnotation, uniqueName } from './annotation';
import { batesBurnLayers } from './bates';
import { drawBurns, drawsInk } from './burn';
import {
  computeDocumentDigestPreview,
  drawSignatureAuditFooter,
  embedBurnImages,
  formatSignatureAuditFooter,
} from './burnImage';
import { headerFooterBurnLayers } from './drawHeaderFooter';
import { drawVectorMarkups } from './drawMarkups';
import { writeFileOutline } from './writeOutlines';
import { headerFooterTargetPages } from '../core/headerFooter';
import { compressPageImages } from './compressImages';
import { pageCopier } from './copyPage';
import type { BurnFonts } from './faces';
import { PdfError } from './document';
import { orderLosses } from '../core/exportLoss';
import { cloneFormValues } from '../core/formValues';
import { exportLosses } from './exportLoss';
import { unicodeGate } from './unicodeGate';
import { writeCrop } from './pageCrop';
import { readForm, stripAnnots, hiddenFieldNames, widgetAnnotsOf } from './formRead';
import type { FormSource } from './formRead';
import { flattenForm } from './formFlatten';
import { writeFormFields } from './formWrite';
import { writePlacedFields } from './formCreate';
import { clearMetadata, writeMetadata } from './metadata';
import { applyFormTabOrder } from './formTabOrder';
import { writePdfAXmpMetadata } from './pdfaXmp';
import { redactionRects, removeAnnotationsUnderRedactions, underRedaction } from './redactBoxes';
import { hiddenAnnotationsOf, stripHiddenAnnotations } from './hiddenFlags';
import { dropPrivatePageKeys } from './pageKeys';
import { carryOptionalContent } from './optionalContent';
import { inkInBlack, provePagesOf, regionsOfCopiedPage, regionsOfPicturePage } from './bakePlan';
import type { BakeRegion, ProofReport, UnprovenPage } from './bakePlan';
import { redactPage, cutPageText } from './redactPage';
import type { CutPage } from './redactPage';
import { cutRedactedText } from './redact';
import { drawTextEdits, embedEditFonts } from './textEdits';
import { foreignForms, leadToPagesOfFile, sweepUnreachable } from './sweep';
import { pruneUnusedResources } from './pruneResources';
import { dedupeIdenticalStreams } from './dedupeStreams';
import { sanitizeDocument } from './sanitize';
import type { SanitizeReport } from './sanitize';
import type { RestTextRegion } from './restTextProof';
import { watermarkBurnLayers } from './watermark';
import { normalizeRotation } from '../core/frame';
import { batesOffsetsOf, pageBox, redactionsLast } from './exportGeometry';
import { estimateOf, SEALED_EXPORT_DOOR_BYTES, sealWaitSecondsOf } from './budget';
import type { ExportPermissions, PdfSource, ExportOptions, ExportResult } from './exportTypes';

// The contract of the export stands in its own file; callers read it there.
export type { ExportPermissions, PdfSource, ExportOptions, PictureRequest, ExportResult } from './exportTypes';

/**
 * Builds the output PDF: copies the requested pages in the given order, applies each page's
 * rotation and its markups as real PDF annotations, burns its ink into the page and returns
 * the encoded bytes beside what the file did not carry.
 */
export async function exportPdf(
  sources: readonly PdfSource[],
  pages: readonly ExportPage[],
  options: ExportOptions = {},
): Promise<ExportResult> {
  throwIfAborted(options.pixelProof?.signal);
  if (options.blackInkOnly && !options.pixelProof?.verifyBake) {
    throw new PdfError('unsupported', 'The black-ink-only bake cannot be verified without its written-file verifier.');
  }
  // The output carries the properties the workbench was given, not the ones
  // the engine would write on its own.
  const output = await PDFDocument.create({ updateMetadata: false });
  // The ink of the pages and the marks of the export reach past the wall of
  // the Latin encodings: the export embeds the faces it needs once, as
  // subsets, and refuses a sign neither the standard fonts nor they carry.
  const unicode = await unicodeGate(output, pages, options);
  const fonts: BurnFonts = options.pdfa
    ? {
        regular: unicode!.face('latin', 'regular')!.font,
        bold: unicode!.face('latin', 'bold')!.font,
        oblique: unicode!.face('latin', 'oblique')!.font,
        times: unicode!.face('latin', 'regular')!.font,
        courier: unicode!.face('latin', 'regular')!.font,
        unicode: unicode ?? undefined,
      }
    : {
        regular: await output.embedFont(StandardFonts.Helvetica),
        bold: await output.embedFont(StandardFonts.HelveticaBold),
        oblique: await output.embedFont(StandardFonts.HelveticaOblique),
        times: await output.embedFont(StandardFonts.TimesRoman),
        courier: await output.embedFont(StandardFonts.Courier),
        ...(unicode ? { unicode } : {}),
      };
  const allTextEdits = pages.flatMap((entry) => entry.textEdits ?? []);
  const extraEditFonts = allTextEdits.length > 0 ? await embedEditFonts(output, allTextEdits) : {};

  const byDocId = new Map<string, PdfSource>();
  for (const source of sources) {
    byDocId.set(source.docId, source);
  }

  const usedNames = new Set<string>();
  const forms = new Map<string, FormSource>();
  const outputPages = new Map<string, PDFPage[]>();
  const batesOffsets = batesOffsetsOf(pages.length, options.batesPages ?? []);
  const marked = new Set(options.watermarkPages ?? []);
  const hfMarked = options.headerFooter?.enabled
    ? new Set(
        options.headerFooterPages ??
          headerFooterTargetPages(options.headerFooter.pageRange, pages.length).pages.map(
            (n) => n - 1,
          ),
      )
    : new Set<number>();
  const hfDate = options.dateText ?? new Date().toISOString().slice(0, 10);
  const hfFilename = options.filename ?? 'document.pdf';
  const written: ExportPage[] = [];
  // The pages whose words were hidden in a picture wait for their proof; the
  // regions the written ink of the bake is read back over collect as the
  // pages are written (O1, O7).
  const unproven: UnprovenPage[] = [];
  const bakeRegions: BakeRegion[] = [];
  const restRegions: RestTextRegion[] = [];
  let translucentInk = 0;
  let proofs: ProofReport[] = [];
  let compressionKeptOriginal: boolean | undefined;

  // The names the fields of the sources carry already: a field of the
  // workbench stands beside them under a name of its own.
  const usedFieldNames = new Set<string>();
  for (const source of sources) {
    const form = readForm(source.document);
    if (form) for (const field of form.fields) usedFieldNames.add(field.name);
  }
  let fieldsUnderRedactions = false;
  let placedWritten = false;
  // What the redaction hygiene of the pages took out, counted by kind: the
  // report says so, and the counts are the evidence (AT-P2-B06, B10, B11, B14).
  const hygiene = {
    droppedPageKeys: 0,
    orphanAnnotations: 0,
    clearedOptions: 0,
    contentGroups: 0,
    hiddenGroups: 0,
  };
  let wroteRedaction = false;

  // One copier per source document, so the objects several pages name are
  // carried once in the written file (AT-P2-A06).
  const copyOf = pageCopier(output);
  const embeddedBurnImages = new Map<string, PDFImage>();
  // The signature images that could not be embedded, and the signature layers
  // that stand without any ink: the report of the losses names them.
  const lostSignatureImages = new Set<string>();
  let inklessSignature = false;
  const sourceDigests = new Map<string, string>();
  const auditOption = options.signatureAuditFooter;
  const auditMeta = typeof auditOption === 'object' && auditOption !== null ? auditOption : {};
  const canYield = Boolean(options.onProgress || options.pixelProof?.signal);
  let lastYield = Date.now();
  const maybeYield = async (force = false): Promise<void> => {
    if (!canYield) return;
    if (!force && Date.now() - lastYield < 16) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    lastYield = Date.now();
    throwIfAborted(options.pixelProof?.signal);
  };

  for (const [index, entry] of pages.entries()) {
    throwIfAborted(options.pixelProof?.signal);
    options.onProgress?.(index + 1, pages.length);
    await maybeYield(index === 0 && pages.length >= 100);
    const source = byDocId.get(entry.sourceDocId);
    if (!source) {
      throw new PdfError(
        'unsupported',
        `No open document matches "${entry.sourceDocId}" for the requested page.`,
      );
    }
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
    // A field the workbench authored under a box is left out: what the box
    // hides cannot be read from the file, and the field is part of the file.
    const placed = (entry.fields ?? []).filter((field) => {
      const kept = !underRedaction(field.rect, redactions);
      if (!kept) fieldsUnderRedactions = true;
      return kept;
    });
    if (placed.length > 0) placedWritten = true;
    // A markup that lies under a box is left out: what the box hides cannot
    // be read from the file, and a note carries its words with it.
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
      rawBurns.push(...batesBurnLayers(options.bates, batesOffsets.get(index)!, box, rotation, fonts));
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

    // The black bake asks every mark of the page in black, after the marks of
    // the export joined the ink of the slot (O6); what the user asked
    // translucent stays translucent, in black, and is named in the report.
    const baked = options.blackInkOnly ? inkInBlack(burns) : { burns, translucent: 0 };
    const ink = baked.burns;
    translucentInk += baked.translucent;
    await embedBurnImages(output, ink, {
      blackInkOnly: options.blackInkOnly,
      cache: embeddedBurnImages,
      lost: lostSignatureImages,
    });
    // A signature image that is not in the file and a signature layer that
    // draws nothing are named in the report: the file leaves without them,
    // and the user is told.
    for (const burn of ink) {
      if (burn.kind !== 'signature') continue;
      if (!drawsInk(burn, embeddedBurnImages)) inklessSignature = true;
    }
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

    // A redaction takes the words under its box out of the page. A page the
    // walker cannot follow falls back to the picture of the page, which hides
    // the words under the box in every case.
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
      // A flattened page is made anew: it carries the picture, the ink and the
      // markups of the workbench, and nothing of the page it was made of.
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
      // The picture is the sheet as a reader sees it; the crop of the slot
      // travels through the rotation into the frame of the fresh page.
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
      attachAnnotations(output.context, fresh, refs);
      if (placed.length > 0) {
        writePlacedFields(
          output,
          placed,
          fresh,
          box,
          rotation,
          options.formValues?.[entry.sourceDocId] ?? {},
          usedFieldNames,
          'displayed',
        );
      }
      // The page whose words went into a picture waits for its proof, and the
      // regions of its written ink wait for the read-back of the file (O7).
      if (redactions.length > 0) {
        if (!options.pixelProof) {
          throw new PdfError('unsupported', 'The picture redaction cannot be written without its pixel proof.');
        }
        if (picture.painted?.length !== redactions.length) {
          throw new PdfError('unsupported', 'The pixel proof cannot find the rectangles the redaction painted.');
        }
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
    // The copied page keeps the user space of its source; the crop is the
    // part of that sheet the written file keeps (§4.24).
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

    // The form of the source is written again further down, so the widgets of
    // the copied page are dropped here.
    const form = formOf(source, forms);
    if (form) stripAnnots(copied, widgetAnnotsOf(form, entry.sourceIndex));

    // An annotation of the source that lies under a box goes with the words
    // it holds: a note under a box can be opened, and what it says is read.
    if (redactions.length > 0) {
      wroteRedaction = true;
      const strip = removeAnnotationsUnderRedactions(copied, redactions);
      hygiene.orphanAnnotations += strip.orphan;
      // A redacted page keeps only what draws and places it: its content,
      // its resources, its boxes and its rotation. Every other key of the
      // source's page — a thumbnail, the producer's private data, the
      // page's metadata, its own attachments — can each carry the redacted
      // words, so it goes and is counted (C6, AT-P2-B14).
      hygiene.droppedPageKeys += dropPrivatePageKeys(copied);
    }

    // The fields the workbench authored join the form of the output: a field
    // is not ink, it stays interactive in the file.
    if (placed.length > 0) {
      writePlacedFields(
        output,
        placed,
        copied,
        box,
        rotation,
        options.formValues?.[entry.sourceDocId] ?? {},
        usedFieldNames,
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
        // A copied page is no JPEG when its pictures were written again: the
        // ink is vector black and its read-back is lossless, so it is measured
        // exactly (AT-L03).
        tolerant: false,
      });
    }
    const key = `${entry.sourceDocId}:${entry.sourceIndex}`;
    outputPages.set(key, [...(outputPages.get(key) ?? []), copied]);
  }

  // The gate of the proof runs before anything leaves the export: a page
  // that cannot be shown clean refuses the export by name, and no byte of
  // it reaches the user (§1). One engine serves the whole file.
  if (options.pixelProof && unproven.length > 0) {
    proofs = await provePagesOf(unproven, options.pixelProof);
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

  const hiddenFields = hiddenFieldNames(forms, pages);

  for (const [docId, form] of forms) {
    // The values are copied onto an object that inherits nothing: a field
    // named `__proto__` would set the prototype of a plain object instead of
    // its own value, and the redacted value would reach the file.
    const values = cloneFormValues(options.formValues?.[docId]);
    // The value of a field whose widget lies under a box is not written: what
    // the box hides cannot be read from the file, and the value of a field is
    // written into it twice - in the form and in the look of the widget.
    const hidden = hiddenFields.get(docId);
    for (const name of hidden ?? []) {
      Object.defineProperty(values, name, {
        value: '',
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    // A field the workbench cannot render is marked for the reader; the export
    // itself is not held up by it.
    const omitOptions = hidden ? new Set(hidden) : undefined;
    if (omitOptions) {
      hygiene.clearedOptions += form.fields.filter(
        (field) =>
          omitOptions.has(field.name) &&
          (field.kind === 'optionlist' || field.kind === 'dropdown') &&
          field.options.length > 0,
      ).length;
    }
    writeFormFields(
      output,
      form,
      values,
      (sourceIndex) => outputPages.get(`${docId}:${sourceIndex}`) ?? [],
      fonts,
      options.blackInkOnly,
      omitOptions,
    );
  }

  applyFormTabOrder(output, options.formTabOrder);

  writeFileOutline(output, options, sources, outputPages);

  const shouldFlatten = Boolean(options.flattenForms || options.pdfa);
  // A field the export cannot bake stays fillable, and the reader draws it.
  const keptFields =
    shouldFlatten && (forms.size > 0 || placedWritten) ? flattenForm(output, fonts) : [];

  const effectiveStripMetadata = options.pdfa ? false : options.stripMetadata;
  let sanitizeReport: SanitizeReport | undefined;
  if (options.sanitize) {
    const sanitizeOpts = options.pdfa
      ? { ...options.sanitize, metadata: false, hiddenAnnotations: true }
      : options.sanitize;
    if (sanitizeOpts.metadata === false) {
      if (effectiveStripMetadata) {
        clearMetadata(output);
      } else if (options.metadata) {
        writeMetadata(output, options.metadata);
      }
    }
    sanitizeReport = sanitizeDocument(output, sources, sanitizeOpts);
    if (sanitizeOpts.hiddenLayers === false) {
      const optionalContent = carryOptionalContent(output, sources);
      if (optionalContent) {
        hygiene.contentGroups = optionalContent.groups;
        hygiene.hiddenGroups = optionalContent.hidden;
      }
    }
  } else {
    if (effectiveStripMetadata) {
      clearMetadata(output);
    } else if (options.metadata) {
      writeMetadata(output, options.metadata);
    }

    if (options.stripHiddenAnnotations || options.pdfa) stripHiddenAnnotations(output);

    // A hidden layer stays hidden: the layer configuration of the source
    // travels into the fresh catalog, and the report counts what the file
    // carries of it (C6, AT-P2-B06, B13).
    const optionalContent = carryOptionalContent(output, sources);
    if (optionalContent) {
      hygiene.contentGroups = optionalContent.groups;
      hygiene.hiddenGroups = optionalContent.hidden;
    }
  }

  if (options.pdfa) {
    writePdfAXmpMetadata(output, options.pdfa, options.metadata);
  }

  const optimize = options.optimizeResources ?? true;
  await maybeYield();
  const resourcesPruned = optimize ? pruneUnusedResources(output) : 0;
  await maybeYield();
  const streamsDeduped = optimize ? dedupeIdenticalStreams(output) : 0;

  // A jump names the page it leads to, and behind it stands a second copy of
  // that page as it was in its document. The jump is led to the page the file
  // carries, or to none - and the copy goes with the sweep below.
  const pageOf = new Map<PDFRef, PDFRef>();
  output.getPages().forEach((sheet, slot) => {
    const entry = written[slot];
    const source = entry && byDocId.get(entry.sourceDocId);
    const standIn = source && copyOf.standIn(source.document, entry.sourceIndex);
    // A page the rail holds twice is led to by its first sheet.
    if (standIn && !pageOf.has(standIn)) pageOf.set(standIn, sheet.ref);
  });
  const lostJumps = leadToPagesOfFile(output, pageOf);

  // What the export copies and does not use is taken out of the file: the text
  // of a page that was not exported must not be readable out of it.
  await maybeYield();
  sweepUnreachable(output);
  // A second form in the file is the form of the source, with every field of
  // every page and its value. The export wrote the one form the file has;
  // what came in beside it behind another link is not written.
  if (foreignForms(output) > 0) {
    throw new PdfError('unsupported', 'The export carries a second form beside its own, so no file was written.');
  }
  const hiddenAnnotations = hiddenAnnotationsOf(output);
  const askedHiddenStrip = Boolean(
    options.stripHiddenAnnotations ||
      options.pdfa ||
      (options.sanitize && (options.sanitize.hiddenAnnotations ?? true)),
  );
  // A hidden mark that is still in the table after the sweep is in the file,
  // behind a link the strip does not know. The strip was asked for, so the
  // file is not written: the promise of §4 is the file, not the attempt.
  if (askedHiddenStrip && hiddenAnnotations > 0) {
    throw new PdfError(
      'unsupported',
      'The export could not take every hidden annotation out of the file, so no file was written.',
    );
  }

  let effectivePermissions: ExportPermissions | undefined;
  const effectivePassword = options.pdfa ? undefined : options.password;
  if (effectivePassword) {
    const estimate = estimateOf(sources);
    if (estimate > SEALED_EXPORT_DOOR_BYTES) {
      // The refusal names the size and the wait the seal is measured to take,
      // so the user sees both before they choose the unsealed write.
      throw new PdfError(
        'unsupported',
        `This document is too large for the seal in this browser (${Math.round(estimate / (1024 * 1024))} MB; the seal is refused above ${Math.round(SEALED_EXPORT_DOOR_BYTES / (1024 * 1024))} MB, and sealing this size is expected to take about ${sealWaitSecondsOf(estimate)} seconds). Write the file unsealed, or write fewer pages.`,
      );
    }
    const permissions: ExportPermissions = {
      printing: options.permissions?.printing ?? true,
      copying: options.permissions?.copying ?? true,
      modifying: options.permissions?.modifying ?? true,
    };
    const allGranted = permissions.printing && permissions.copying && permissions.modifying;
    effectivePermissions = permissions;
    await output.encrypt({
      userPassword: effectivePassword,
      ownerPassword: options.ownerPassword ?? (allGranted ? effectivePassword : randomOwnerSecret()),
      permissions: {
        printing: permissions.printing ? 'highResolution' : false,
        modifying: permissions.modifying,
        copying: permissions.copying,
        annotating: permissions.modifying,
        fillingForms: permissions.modifying,
        contentAccessibility: true,
        documentAssembly: permissions.modifying,
      },
    });
  }

  // `addDefaultPage: false` keeps the output free of a stray blank page when
  // the selection is empty.
  const bytes = await output.save({
    addDefaultPage: false,
    updateFieldAppearances: false,
    ...(options.pdfa === 'pdfa-1b' ? { useObjectStreams: false } : {}),
  });
  if (options.blackInkOnly) {
    await options.pixelProof!.verifyBake!({
      bytes,
      regions: bakeRegions,
      password: effectivePassword,
      signal: options.pixelProof!.signal,
    });
  }
  if (restRegions.length > 0 && options.pixelProof?.verifyRestText) {
    await options.pixelProof.verifyRestText({
      bytes,
      regions: restRegions,
      password: effectivePassword,
      signal: options.pixelProof.signal,
    });
  }

  const losses = orderLosses([
    ...exportLosses(sources, written),
    ...(lostJumps > 0 ? ['links-to-pages' as const] : []),
    ...(fieldsUnderRedactions ? ['fields-under-redactions' as const] : []),
    ...(keptFields.length > 0 ? ['fields-not-flattened' as const] : []),
    ...(lostSignatureImages.size > 0 ? ['signature-images' as const] : []),
    ...(inklessSignature ? ['signatures-without-ink' as const] : []),
  ]);
  // The proof, the shrink and the sealing all await: a pull that came in one
  // of them ends the export here, before the file is handed out.
  throwIfAborted(options.pixelProof?.signal);
  return {
    bytes,
    losses,
    proofs,
    translucentInk,
    hiddenAnnotations,
    sealed: Boolean(effectivePassword),
    permissions: effectivePermissions,
    sanitizeReport,
    resourcesPruned: resourcesPruned || undefined,
    streamsDeduped: streamsDeduped || undefined,
    compressionKeptOriginal,
    ...(options.pdfa ? { pdfa: options.pdfa } : {}),
    redactionHygiene: wroteRedaction
      ? hygiene
      : optionalContentPresent(sanitizeReport, hygiene)
        ? { ...hygiene, droppedPageKeys: 0, orphanAnnotations: 0, clearedOptions: 0 }
        : undefined,
  };
}

function optionalContentPresent(
  sanitizeReport: SanitizeReport | undefined,
  hygiene: { contentGroups: number; hiddenGroups: number },
): boolean {
  if (sanitizeReport) return false;
  return hygiene.contentGroups > 0 || hygiene.hiddenGroups > 0;
}

function randomOwnerSecret(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Ends the export when its signal was pulled: nothing of it is written (AT-V09). */
function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('The export was cancelled.', 'AbortError');
}

/**
 * The form of a source document, read once per export.
 */
function formOf(source: PdfSource, forms: Map<string, FormSource>): FormSource | null {
  const known = forms.get(source.docId);
  if (known) return known;
  const form = readForm(source.document);
  if (form) forms.set(source.docId, form);
  return form;
}


