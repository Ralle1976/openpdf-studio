/**
 * PDF/A-1b and PDF/A-2b archival preflight audit over the active workbench document.
 */
import { PDFArray, PDFBool, PDFDict, PDFName, PDFNumber } from '@cantoo/pdf-lib';

import type { PdfACheckItem, PdfAConformanceTarget, PdfAPreflightReport } from '../core/pdfa';
import { hiddenAnnotationsOf } from './hiddenFlags';
import type { DocumentState, ExportSettings } from '../state/types';

function hasEmbeddedFontStream(context: DocumentState['pdf']['context'], fontDict: PDFDict): boolean {
  const subtype = fontDict.lookupMaybe(PDFName.of('Subtype'), PDFName);
  if (subtype === PDFName.of('Type3')) return true;

  if (subtype === PDFName.of('Type0')) {
    const descendants = fontDict.lookupMaybe(PDFName.of('DescendantFonts'), PDFArray);
    if (!descendants || descendants.size() === 0) return false;
    for (let i = 0; i < descendants.size(); i += 1) {
      const cidFont = context.lookupMaybe(descendants.get(i), PDFDict);
      if (cidFont && hasEmbeddedFontStream(context, cidFont)) return true;
    }
    return false;
  }

  const descriptor = fontDict.lookupMaybe(PDFName.of('FontDescriptor'), PDFDict);
  if (!descriptor) return false;
  return Boolean(
    descriptor.get(PDFName.of('FontFile')) ||
      descriptor.get(PDFName.of('FontFile2')) ||
      descriptor.get(PDFName.of('FontFile3')),
  );
}

function countUnembeddedFonts(pdf: DocumentState['pdf']): number {
  let missing = 0;
  for (const page of pdf.getPages()) {
    const resources = page.node.lookupMaybe(PDFName.of('Resources'), PDFDict);
    const fontMap = resources?.lookupMaybe(PDFName.of('Font'), PDFDict);
    if (!fontMap) continue;
    for (const key of fontMap.keys()) {
      const font = fontMap.lookupMaybe(key, PDFDict);
      if (font && !hasEmbeddedFontStream(pdf.context, font)) {
        missing += 1;
      }
    }
  }
  return missing;
}

function pageHasTransparency(pdf: DocumentState['pdf']): boolean {
  for (const page of pdf.getPages()) {
    const group = page.node.lookupMaybe(PDFName.of('Group'), PDFDict);
    if (group?.lookupMaybe(PDFName.of('S'), PDFName) === PDFName.of('Transparency')) {
      return true;
    }
    const resources = page.node.lookupMaybe(PDFName.of('Resources'), PDFDict);
    const extGState = resources?.lookupMaybe(PDFName.of('ExtGState'), PDFDict);
    if (extGState) {
      for (const key of extGState.keys()) {
        const gs = extGState.lookupMaybe(key, PDFDict);
        if (!gs) continue;
        const caStroke = gs.lookupMaybe(PDFName.of('CA'), PDFNumber)?.asNumber();
        const caFill = gs.lookupMaybe(PDFName.of('ca'), PDFNumber)?.asNumber();
        if ((caStroke !== undefined && caStroke < 1) || (caFill !== undefined && caFill < 1)) {
          return true;
        }
        const sMask = gs.lookup(PDFName.of('SMask'));
        if (sMask && sMask !== PDFName.of('None')) {
          return true;
        }
      }
    }
    const xObjects = resources?.lookupMaybe(PDFName.of('XObject'), PDFDict);
    if (xObjects) {
      for (const key of xObjects.keys()) {
        const xo = xObjects.lookupMaybe(key, PDFDict);
        if (!xo) continue;
        if (xo.get(PDFName.of('SMask'))) return true;
        const xoGroup = xo.lookupMaybe(PDFName.of('Group'), PDFDict);
        if (xoGroup?.lookupMaybe(PDFName.of('S'), PDFName) === PDFName.of('Transparency')) {
          return true;
        }
        if (xo.lookupMaybe(PDFName.of('Interpolate'), PDFBool) === undefined && xo.get(PDFName.of('SMaskInData'))) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Runs a real preflight check for PDF/A-1b or PDF/A-2b against the active document and export settings. */
export function auditPdfAConformance(
  doc: DocumentState,
  settings: ExportSettings,
  target: PdfAConformanceTarget,
): PdfAPreflightReport {
  const checks: PdfACheckItem[] = [];

  // 1. Encryption check (disallowed by PDF/A-1 and PDF/A-2).
  if (settings.password) {
    checks.push({ id: 'encryption', status: 'fail', detail: 'password' });
  } else {
    checks.push({ id: 'encryption', status: 'pass' });
  }

  // 2. Metadata & descriptive title check.
  const title = (settings.metadata?.title ?? doc.metadata.title).trim();
  if (settings.stripMetadata) {
    checks.push({ id: 'metadata', status: 'fail', detail: 'stripped' });
  } else if (!title) {
    checks.push({ id: 'metadata', status: 'warn', detail: 'missing-title' });
  } else {
    checks.push({ id: 'metadata', status: 'pass' });
  }

  // 3. Embedded fonts check across source pages.
  const unembedded = countUnembeddedFonts(doc.pdf);
  if (unembedded > 0) {
    checks.push({ id: 'fonts', status: 'warn', detail: String(unembedded) });
  } else {
    checks.push({ id: 'fonts', status: 'pass' });
  }

  // 4. Transparency check (disallowed in PDF/A-1b, allowed in PDF/A-2b).
  const activePages = doc.order.filter((entry) => !entry.deleted);
  const translucentLayers = activePages.reduce(
    (sum, entry) => sum + entry.burns.filter((burn) => burn.opacity < 1).length,
    0,
  );
  const translucentWatermark = settings.watermark && settings.watermark.opacity < 1 ? 1 : 0;
  const sourceAlpha = pageHasTransparency(doc.pdf);
  if (target === 'pdfa-1b') {
    if (sourceAlpha) {
      checks.push({ id: 'transparency', status: 'fail', detail: 'source-alpha' });
    } else if (translucentLayers + translucentWatermark > 0) {
      checks.push({
        id: 'transparency',
        status: 'warn',
        detail: String(translucentLayers + translucentWatermark),
      });
    } else {
      checks.push({ id: 'transparency', status: 'pass' });
    }
  } else {
    checks.push({ id: 'transparency', status: 'pass' });
  }

  // 5. Annotations & unflattened interactive form fields check.
  const placedCount = activePages.reduce((sum, entry) => sum + (entry.fields?.length ?? 0), 0);
  const markupCount = activePages.reduce((sum, entry) => sum + entry.markups.length, 0);
  const hiddenAnnots = hiddenAnnotationsOf(doc.pdf);
  const unflattenedForms = !settings.flattenForms && (doc.formFields.length > 0 || placedCount > 0);
  if (hiddenAnnots > 0 || unflattenedForms || markupCount > 0) {
    const count = hiddenAnnots + markupCount + (unflattenedForms ? doc.formFields.length + placedCount : 0);
    checks.push({ id: 'annotations', status: 'warn', detail: String(count) });
  } else {
    checks.push({ id: 'annotations', status: 'pass' });
  }

  const overall = checks.some((check) => check.status === 'fail')
    ? 'fail'
    : checks.some((check) => check.status === 'warn')
      ? 'warn'
      : 'pass';

  return { target, overall, checks };
}
