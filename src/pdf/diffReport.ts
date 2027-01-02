/**
 * The report of the word compare, in the three forms it leaves the machine
 * (§11, Wave P6): Markdown for reading, JSON for the machine, PDF for paper.
 *
 * The words of the head lines and of the kinds come from the words table of
 * the report (diffReportWords.ts), so a report reads the language of the
 * session. The PDF is written with the standard fonts, whose encoding carries
 * the German umlauts; a sign outside the encoding becomes a question mark
 * rather than a broken file. Every passage of the PDF carries the mark of its
 * kind in the colour its sheet is marked with.
 */
import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import type { PDFFont, RGB } from '@cantoo/pdf-lib';

import type { DiffWords } from '../core/diffReportWords';
import type { WordDiffReport, WordPassage } from '../core/wordDiff';
import { escapeMarkdown } from './markdown';
import { encodable } from './winAnsi';

/** The page of the report: A4 portrait with a margin a printer can bind. */
const PAGE_SIZE = { width: 595.28, height: 841.89 };
const MARGIN = 48;
/** The room the mark of a passage takes before its line. */
const MARK_ROOM = 12;

/** The similarity in percent, none of its decimals. */
const percent = (similarity: number): number => Math.round(similarity * 100);

/**
 * The report as Markdown. The names of the documents and the words of every
 * passage are escaped: what a document says is written as it says it, and no
 * line of it becomes markup in the report.
 */
export function diffReportMarkdown(
  report: WordDiffReport,
  leftName: string,
  rightName: string,
  words: DiffWords,
): string {
  const left = escapeMarkdown(leftName);
  const right = escapeMarkdown(rightName);
  const lines: string[] = [`# ${words.title}`, '', words.documents(left, right), '', words.similarity(percent(report.similarity))];
  for (const page of report.pages) {
    lines.push('', `## ${words.page(page.pageIndex + 1)} — ${words.similarity(percent(page.similarity))}`, '');
    for (const passage of page.passages) {
      if (passage.kind === 'added') lines.push(`- ${words.added}: **${escapeMarkdown(passage.rightText)}**`);
      else if (passage.kind === 'removed') lines.push(`- ${words.removed}: ~~${escapeMarkdown(passage.leftText)}~~`);
      else lines.push(`- ${words.changed}: ~~${escapeMarkdown(passage.leftText)}~~ **${escapeMarkdown(passage.rightText)}**`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export function diffReportJson(
  report: WordDiffReport,
  leftName: string,
  rightName: string,
): string {
  return `${JSON.stringify(
    {
      schema: 'openpdf-studio.word-diff',
      version: 1,
      left: leftName,
      right: rightName,
      similarity: report.similarity,
      pages: report.pages.map((page) => ({
        pageIndex: page.pageIndex,
        leftWords: page.leftWords,
        rightWords: page.rightWords,
        matched: page.matched,
        similarity: page.similarity,
        passages: page.passages.map(({ kind, leftText, rightText }) => ({ kind, leftText, rightText })),
      })),
    },
    null,
    2,
  )}\n`;
}

/**
 * Makes a text the standard fonts can encode. The umlauts and the signs of
 * WinAnsi stay as they are; a sign outside the encoding has no glyph in
 * Helvetica and becomes a question mark, after the table the tree carries
 * (winAnsi.ts) and not after the engine.
 */
function winAnsiSafe(text: string): string {
  let safe = '';
  for (const sign of text) {
    if (sign === '\n' || sign === '\r') {
      safe += ' ';
      continue;
    }
    safe += encodable(sign.codePointAt(0)!) ? sign : '?';
  }
  return safe;
}

/** Wraps a text into the lines the width of the page holds. */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const token of text.split(' ')) {
    const candidate = line.length > 0 ? `${line} ${token}` : token;
    if (font.widthOfTextAtSize(candidate, size) <= width) {
      line = candidate;
      continue;
    }
    if (line.length > 0) lines.push(line);
    // A token alone wider than the page — a long name, a place without air —
    // is broken by its signs rather than written over the edge.
    let piece = token;
    while (font.widthOfTextAtSize(piece, size) > width && piece.length > 1) {
      let cut = piece.length - 1;
      while (cut > 1 && font.widthOfTextAtSize(piece.slice(0, cut), size) > width) cut -= 1;
      lines.push(piece.slice(0, cut));
      piece = piece.slice(cut);
    }
    line = piece;
  }
  if (line.length > 0) lines.push(line);
  return lines.length > 0 ? lines : [''];
}

export async function diffReportPdf(
  report: WordDiffReport,
  leftName: string,
  rightName: string,
  words: DiffWords,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.09, 0.1, 0.12);
  // The colours of the two sheets (compareWords.ts): crimson for the base, teal for the revision.
  const sheet = (red: number, green: number, blue: number): RGB => rgb(red / 255, green / 255, blue / 255);
  const MARK: Record<WordPassage['kind'], RGB> = {
    added: sheet(15, 156, 142),
    removed: sheet(220, 38, 38),
    changed: ink,
  };

  let page = doc.addPage([PAGE_SIZE.width, PAGE_SIZE.height]);
  let y = PAGE_SIZE.height - MARGIN;
  const width = PAGE_SIZE.width - 2 * MARGIN;

  const write = (text: string, font: PDFFont, size: number, mark?: RGB): void => {
    const start = mark ? MARGIN + MARK_ROOM : MARGIN;
    // The mark stands beside the first line of the text, on the page that line ends on.
    let unmarked = mark !== undefined;
    for (const line of wrap(winAnsiSafe(text), font, size, width - start + MARGIN)) {
      if (y - size < MARGIN) {
        page = doc.addPage([PAGE_SIZE.width, PAGE_SIZE.height]);
        y = PAGE_SIZE.height - MARGIN;
      }
      if (mark && unmarked) {
        page.drawRectangle({ x: MARGIN, y: y - size + 2.5, width: 6, height: 6, color: mark });
        unmarked = false;
      }
      page.drawText(line, { x: start, y: y - size, size, font, color: ink });
      y -= size * 1.5;
    }
  };

  write(words.title, bold, 16);
  write(words.documents(leftName, rightName), regular, 10);
  write(words.similarity(percent(report.similarity)), regular, 10);
  y -= 10;

  for (const pageDiff of report.pages) {
    write(`${words.page(pageDiff.pageIndex + 1)} — ${words.similarity(percent(pageDiff.similarity))}`, bold, 12);
    for (const passage of pageDiff.passages) {
      const text =
        passage.kind === 'added'
          ? `${words.added}: ${passage.rightText}`
          : passage.kind === 'removed'
            ? `${words.removed}: ${passage.leftText}`
            : `${words.changed}: ${passage.leftText} > ${passage.rightText}`;
      write(text, regular, 10, MARK[passage.kind]);
    }
  }

  return doc.save();
}
