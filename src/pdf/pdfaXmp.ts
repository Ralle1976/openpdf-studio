/**
 * PDF/A-1b and PDF/A-2b XMP packet generation and catalog normalization.
 */
import { PDFDict, PDFDocument, PDFName } from '@cantoo/pdf-lib';

import { normalizeMetadata } from '../core/metadata';
import type { PdfMetadata } from '../core/metadata';
import type { PdfAConformanceTarget } from '../core/pdfa';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function isoNow(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Builds an XMP metadata packet declaring `pdfaid:part` and `pdfaid:conformance`. */
export function buildPdfAXmpPacket(
  target: PdfAConformanceTarget,
  metadata?: PdfMetadata | null,
  fallbackTitle = 'Untitled PDF',
): string {
  const part = target === 'pdfa-1b' ? '1' : '2';
  const clean = normalizeMetadata(metadata ?? {});
  const title = clean.title || fallbackTitle;
  const author = clean.author;
  const subject = clean.subject;
  const keywords = clean.keywords;
  const creator = clean.creator || 'OpenPDF Studio';
  const producer = clean.producer || 'OpenPDF Studio';
  const stamp = isoNow();

  return [
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '  <rdf:Description rdf:about=""',
    '    xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/"',
    '    xmlns:dc="http://purl.org/dc/elements/1.1/"',
    '    xmlns:xmp="http://ns.adobe.com/xap/1.0/"',
    '    xmlns:pdf="http://ns.adobe.com/pdf/1.3/">',
    `   <pdfaid:part>${part}</pdfaid:part>`,
    '   <pdfaid:conformance>B</pdfaid:conformance>',
    '   <dc:format>application/pdf</dc:format>',
    `   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(title)}</rdf:li></rdf:Alt></dc:title>`,
    ...(author
      ? [`   <dc:creator><rdf:Seq><rdf:li>${escapeXml(author)}</rdf:li></rdf:Seq></dc:creator>`]
      : []),
    ...(subject
      ? [
          `   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${escapeXml(subject)}</rdf:li></rdf:Alt></dc:description>`,
        ]
      : []),
    ...(keywords ? [`   <pdf:Keywords>${escapeXml(keywords)}</pdf:Keywords>`] : []),
    `   <pdf:Producer>${escapeXml(producer)}</pdf:Producer>`,
    `   <xmp:CreatorTool>${escapeXml(creator)}</xmp:CreatorTool>`,
    `   <xmp:CreateDate>${stamp}</xmp:CreateDate>`,
    `   <xmp:ModifyDate>${stamp}</xmp:ModifyDate>`,
    '  </rdf:Description>',
    ' </rdf:RDF>',
    '</x:xmpmeta>',
    '<?xpacket end="w"?>',
  ].join('\n');
}

/**
 * Attaches an uncompressed XMP `/Metadata` stream declaring PDF/A conformance
 * and strips disallowed `/NeedAppearances` from AcroForm if present.
 */
export function writePdfAXmpMetadata(
  output: PDFDocument,
  target: PdfAConformanceTarget,
  metadata?: PdfMetadata | null,
  fallbackTitle?: string,
): void {
  const xml = buildPdfAXmpPacket(target, metadata, fallbackTitle);
  const bytes = new TextEncoder().encode(xml);
  const stream = output.context.stream(bytes, {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  const ref = output.context.register(stream);
  output.catalog.set(PDFName.of('Metadata'), ref);

  const acroForm = output.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  if (acroForm) {
    acroForm.delete(PDFName.of('NeedAppearances'));
  }
}
