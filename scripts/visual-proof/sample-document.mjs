/**
 * scripts/visual-proof/sample-document.mjs — the document of the screenshots.
 *
 * The document is built in code, so the repository carries no binary fixture:
 * the same document is produced on every run.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const INK = rgb(0.11, 0.13, 0.17);
const MUTED = rgb(0.42, 0.46, 0.52);
const RULE = rgb(0.78, 0.8, 0.83);

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 64;

/**
 * Breaks a paragraph into lines that fit the width of the text column.
 */
function wrap(text, font, size, width) {
  const words = text.split(' ');
  const lines = [];
  let line = '';

  for (const word of words) {
    const candidate = line.length === 0 ? word : `${line} ${word}`;
    if (font.widthOfTextAtSize(candidate, size) > width && line.length > 0) {
      lines.push(line);
      line = word;
      continue;
    }
    line = candidate;
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

/**
 * A short report, used as the document of the screenshots.
 */
export async function sampleDocument() {
  const doc = await PDFDocument.create();
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);

  // Page one — the cover.
  const cover = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  cover.drawLine({
    start: { x: MARGIN, y: PAGE_HEIGHT - MARGIN },
    end: { x: PAGE_WIDTH - MARGIN, y: PAGE_HEIGHT - MARGIN },
    thickness: 1.5,
    color: INK,
  });
  cover.drawText('QUARTERLY REPORT', { x: MARGIN, y: 640, size: 30, font: sansBold, color: INK });
  cover.drawText('Operations review, third quarter', {
    x: MARGIN,
    y: 606,
    size: 15,
    font: sans,
    color: MUTED,
  });
  cover.drawLine({
    start: { x: MARGIN, y: 560 },
    end: { x: MARGIN + 180, y: 560 },
    thickness: 0.75,
    color: RULE,
  });
  cover.drawText('Prepared with OpenPDF Studio', { x: MARGIN, y: 520, size: 12, font: sans, color: MUTED });
  cover.drawText('Every page stays on the machine it was opened on.', {
    x: MARGIN,
    y: 502,
    size: 12,
    font: sans,
    color: MUTED,
  });

  // Page two — a paragraph.
  const scope = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  scope.drawText('1. Scope of work', { x: MARGIN, y: 760, size: 19, font: sansBold, color: INK });
  scope.drawLine({
    start: { x: MARGIN, y: 748 },
    end: { x: PAGE_WIDTH - MARGIN, y: 748 },
    thickness: 0.75,
    color: RULE,
  });

  const paragraphs = [
    'The review covered the three sites that run the assembly line, the warehouse and the dispatch office. Every station was measured over six weeks, and the readings were compared with the figures of the previous quarter.',
    'Where the numbers moved, the cause was traced back to the process rather than to the people. Two thirds of the difference came from a single waiting step in the dispatch office, which is described in the next chapter.',
    'The findings are written down in a way that the next shift can pick up without a handover meeting. Nothing in this report needs a phone call to be understood.',
  ];

  let y = 706;
  for (const paragraph of paragraphs) {
    for (const line of wrap(paragraph, serif, 12, PAGE_WIDTH - MARGIN * 2)) {
      scope.drawText(line, { x: MARGIN, y, size: 12, font: serif, color: INK });
      y -= 17;
    }
    y -= 14;
  }

  // Page three — a table.
  const table = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  table.drawText('2. Measurements', { x: MARGIN, y: 760, size: 19, font: sansBold, color: INK });
  const rows = [
    ['Site', 'Units', 'Last quarter', 'This quarter'],
    ['Assembly', '14 820', '96.4 %', '98.1 %'],
    ['Warehouse', '8 310', '91.2 %', '95.8 %'],
    ['Dispatch', '22 140', '88.7 %', '93.4 %'],
    ['Returns', '1 205', '72.5 %', '79.0 %'],
  ];
  const columns = [MARGIN, MARGIN + 180, MARGIN + 280, MARGIN + 400];
  let row = 700;
  rows.forEach((cells, index) => {
    if (index === 0) {
      table.drawLine({
        start: { x: MARGIN, y: row + 16 },
        end: { x: PAGE_WIDTH - MARGIN, y: row + 16 },
        thickness: 1,
        color: INK,
      });
    }
    table.drawLine({
      start: { x: MARGIN, y: row - 12 },
      end: { x: PAGE_WIDTH - MARGIN, y: row - 12 },
      thickness: 0.5,
      color: RULE,
    });
    cells.forEach((cell, cellIndex) => {
      table.drawText(cell, {
        x: columns[cellIndex],
        y: row,
        size: 11.5,
        font: index === 0 ? sansBold : sans,
        color: index === 0 ? INK : MUTED,
      });
    });
    row -= 34;
  });

  // Page four — a list.
  const findings = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  findings.drawText('3. Findings', { x: MARGIN, y: 760, size: 19, font: sansBold, color: INK });
  const items = [
    'The dispatch office waits for a paper sheet that the warehouse already has.',
    'Two stations report their figures by hand, which costs a shift of work a day.',
    'The returns are counted twice, once in the hall and once in the office.',
    'The night shift has no copy of the plan, so it works from the last one.',
    'A measurement is written on the board and never moved into the system.',
  ];
  let itemY = 710;
  items.forEach((item, index) => {
    findings.drawText(`${index + 1}.`, { x: MARGIN, y: itemY, size: 12, font: sansBold, color: INK });
    for (const line of wrap(item, serif, 12, PAGE_WIDTH - MARGIN * 2 - 28)) {
      findings.drawText(line, { x: MARGIN + 28, y: itemY, size: 12, font: serif, color: INK });
      itemY -= 17;
    }
    itemY -= 10;
  });

  // Page five — the signature.
  const approval = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  approval.drawText('4. Approval', { x: MARGIN, y: 760, size: 19, font: sansBold, color: INK });
  approval.drawText('The report is signed below and the signature is burned into the file.', {
    x: MARGIN,
    y: 720,
    size: 12,
    font: serif,
    color: INK,
  });
  approval.drawLine({
    start: { x: MARGIN, y: 520 },
    end: { x: MARGIN + 260, y: 520 },
    thickness: 0.75,
    color: RULE,
  });
  approval.drawText('Signature', { x: MARGIN, y: 502, size: 11, font: sans, color: MUTED });
  approval.drawLine({
    start: { x: MARGIN, y: 470 },
    end: { x: MARGIN + 260, y: 470 },
    thickness: 0.75,
    color: RULE,
  });
  approval.drawText('Date', { x: MARGIN, y: 452, size: 11, font: sans, color: MUTED });

  // Page six — the appendix.
  const appendix = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  appendix.drawText('Appendix A — Glossary', { x: MARGIN, y: 760, size: 19, font: sansBold, color: INK });
  const glossary = [
    ['Unit', 'One finished item that left the line.'],
    ['Cycle', 'The time between two units leaving the same station.'],
    ['Yield', 'The share of the units that needed no rework.'],
    ['Lead time', 'The days between the order and the dispatch.'],
  ];
  let glossY = 706;
  for (const [term, meaning] of glossary) {
    appendix.drawText(term, { x: MARGIN, y: glossY, size: 12, font: sansBold, color: INK });
    for (const line of wrap(meaning, serif, 12, PAGE_WIDTH - MARGIN * 2 - 130)) {
      appendix.drawText(line, { x: MARGIN + 130, y: glossY, size: 12, font: serif, color: INK });
      glossY -= 17;
    }
    glossY -= 12;
  }

  doc.setCreationDate(new Date('2026-01-01T00:00:00.000Z'));
  doc.setModificationDate(new Date('2026-01-01T00:00:00.000Z'));
  return Buffer.from(await doc.save());
}
