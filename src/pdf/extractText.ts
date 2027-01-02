/**
 * Local full-document text extractor (.txt / .md) using pdf.js text runs (Wave P4).
 */
import type { PDFDocumentProxy } from 'pdfjs-dist';

import type { TextSpan } from '../core/types';
import { escapeMarkdown } from './markdown';
import { readTextSpans } from './render';

export type TextExportFormat = 'txt' | 'md';

/** Groups spans with similar Y baselines into left-to-right reading lines. */
export function spansToLines(spans: readonly TextSpan[]): string[] {
  if (spans.length === 0) return [];
  const sorted = [...spans].sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > 3) return dy;
    return a.x - b.x;
  });

  const lines: string[] = [];
  let currentY: number | null = null;
  let currentLine: TextSpan[] = [];

  const flush = () => {
    if (currentLine.length === 0) return;
    currentLine.sort((a, b) => a.x - b.x);
    let line = '';
    for (let i = 0; i < currentLine.length; i += 1) {
      const span = currentLine[i]!;
      if (i > 0) {
        const prev = currentLine[i - 1]!;
        const gap = span.x - (prev.x + prev.width);
        if (gap > Math.max(1.5, span.height * 0.2) && !line.endsWith(' ') && !span.str.startsWith(' ')) {
          line += ' ';
        }
      }
      line += span.str;
    }
    const trimmed = line.trim();
    if (trimmed) lines.push(trimmed);
    currentLine = [];
  };

  for (const span of sorted) {
    if (currentY === null || Math.abs(span.y - currentY) <= 3.5) {
      currentY ??= span.y;
      currentLine.push(span);
    } else {
      flush();
      currentY = span.y;
      currentLine.push(span);
    }
  }
  flush();
  return lines;
}

/**
 * Extracts readable text across active page entries as plain text or Markdown.
 * The words of the document are the same in both; in the Markdown they stand
 * escaped, so no line of the document turns into markup.
 */
export async function extractDocumentText(
  viewer: PDFDocumentProxy,
  pages: readonly { sourceIndex: number }[],
  format: TextExportFormat,
  documentTitle?: string,
): Promise<string> {
  const sections: string[] = [];
  if (format === 'md' && documentTitle?.trim()) {
    sections.push(`# ${escapeMarkdown(documentTitle.trim())}`);
  }

  for (let i = 0; i < pages.length; i += 1) {
    const page = await viewer.getPage(pages[i]!.sourceIndex + 1);
    const spans = await readTextSpans(page);
    const lines = spansToLines(spans);
    const body = format === 'md' ? lines.map(escapeMarkdown).join('\n') : lines.join('\n');
    if (format === 'md') {
      sections.push(`## Page ${i + 1}\n\n${body || '_No selectable text on this page._'}`);
    } else {
      sections.push(`--- Page ${i + 1} ---\n${body}`);
    }
  }
  return sections.join('\n\n') + '\n';
}
