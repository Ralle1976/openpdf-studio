import { PDFDocument } from '@cantoo/pdf-lib';

const A4 = { width: 595.28, height: 841.89 };

// Minimal 1x1 white PNG fallback for non-canvas test runtimes (Node Vitest).
const FALLBACK_PNG = Uint8Array.from([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0,
  0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 8, 215, 99, 248, 255, 255, 63, 0, 5, 254,
  2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function drawInvoiceScanPage1(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#fcfcfa';
  ctx.fillRect(0, 0, w, h);

  // Subtle paper frame
  ctx.strokeStyle = '#d4d8df';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, w - 96, h - 96);

  // Header bar
  ctx.fillStyle = '#142338';
  ctx.fillRect(48, 48, w - 96, 124);
  ctx.fillStyle = 'rgb(15, 156, 142)';
  ctx.fillRect(48, 172, w - 96, 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px Arial, Helvetica, sans-serif';
  ctx.fillText('NORDWERK PRECISION GMBH', 82, 106);
  ctx.font = '20px Arial, Helvetica, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('Industriestrasse 44  |  20457 Hamburg  |  VAT ID: DE294810372', 82, 144);

  // Invoice title + box
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 36px Arial, Helvetica, sans-serif';
  ctx.fillText('INVOICE / RECHNUNG', 82, 250);

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(740, 210, w - 820, 128);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(740, 210, w - 820, 128);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 20px Arial, Helvetica, sans-serif';
  ctx.fillText('Invoice No: RE-2026-88412', 762, 248);
  ctx.font = '19px Arial, Helvetica, sans-serif';
  ctx.fillText('Date: 2026-12-10', 762, 282);
  ctx.fillText('Due Date: 2027-01-09', 762, 314);

  // Recipient
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 18px Arial, Helvetica, sans-serif';
  ctx.fillText('BILL TO:', 82, 315);
  ctx.fillStyle = '#111827';
  ctx.font = '21px Arial, Helvetica, sans-serif';
  ctx.fillText('Kronos Engineering & Architecture GmbH', 82, 348);
  ctx.fillText('Maximilianstrasse 28, 80539 Munich', 82, 378);
  ctx.fillText('Project Ref: KEA-2026-0419', 82, 408);

  // Table header
  const tableTop = 470;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(82, tableTop, w - 164, 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 19px Arial, Helvetica, sans-serif';
  ctx.fillText('POS', 98, tableTop + 31);
  ctx.fillText('DESCRIPTION', 175, tableTop + 31);
  ctx.fillText('QTY', 735, tableTop + 31);
  ctx.fillText('UNIT EUR', 850, tableTop + 31);
  ctx.fillText('TOTAL EUR', 1015, tableTop + 31);

  const rows: readonly [string, string, string, string, string][] = [
    ['01', 'CNC Aluminum Housing Module Type B4', '12', '420.00', '5,040.00'],
    ['02', 'Optical Calibration & Laser Alignment', '4', '650.00', '2,600.00'],
    ['03', 'DIN EN 10204 Material Certificate Pack', '2', '480.00', '960.00'],
    ['04', 'Industrial Sensor Harness Kit MK-II', '10', '290.00', '2,900.00'],
    ['05', 'Cleanroom Packaging & Express Freight', '1', '1,000.00', '1,000.00'],
  ];

  rows.forEach((row, idx) => {
    const y = tableTop + 48 + idx * 58;
    ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(82, y, w - 164, 58);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(82, y, w - 164, 58);
    ctx.fillStyle = '#0f172a';
    ctx.font = '20px Arial, Helvetica, sans-serif';
    ctx.fillText(row[0], 98, y + 36);
    ctx.fillText(row[1], 175, y + 36);
    ctx.fillText(row[2], 742, y + 36);
    ctx.fillText(row[3], 860, y + 36);
    ctx.fillText(row[4], 1025, y + 36);
  });

  // Totals box
  const sumTop = tableTop + 48 + rows.length * 58 + 42;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(720, sumTop, w - 802, 162);
  ctx.strokeStyle = '#64748b';
  ctx.strokeRect(720, sumTop, w - 802, 162);

  ctx.fillStyle = '#0f172a';
  ctx.font = '21px Arial, Helvetica, sans-serif';
  ctx.fillText('Net Total:', 742, sumTop + 42);
  ctx.fillText('EUR 12,500.00', 975, sumTop + 42);
  ctx.fillText('VAT 19%:', 742, sumTop + 82);
  ctx.fillText('EUR 2,375.00', 986, sumTop + 82);
  ctx.font = 'bold 24px Arial, Helvetica, sans-serif';
  ctx.fillText('Gross Due:', 742, sumTop + 132);
  ctx.fillText('EUR 14,875.00', 965, sumTop + 132);

  // Scanned received stamp
  ctx.save();
  ctx.translate(280, sumTop + 82);
  ctx.rotate(-0.14);
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 4;
  ctx.strokeRect(-140, -38, 280, 76);
  ctx.fillStyle = '#b91c1c';
  ctx.font = 'bold 26px Arial, Helvetica, sans-serif';
  ctx.fillText('RECEIVED SCAN', -112, -2);
  ctx.font = '18px Arial, Helvetica, sans-serif';
  ctx.fillText('ACCOUNTING ARCHIVE', -102, 26);
  ctx.restore();

  // Payment footer
  ctx.fillStyle = '#334155';
  ctx.font = '19px Arial, Helvetica, sans-serif';
  ctx.fillText('Bank: Norddeutsche Landesbank  |  IBAN: DE89 3704 0044 0532 0130 00  |  BIC: COBADEFFXXX', 82, h - 140);
  ctx.fillText('Note: Rasterized scan document for client-side OCR text recognition.', 82, h - 104);
}

function drawInvoiceScanPage2(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#fcfcfa';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#d4d8df';
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, w - 96, h - 96);

  ctx.fillStyle = '#142338';
  ctx.fillRect(48, 48, w - 96, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px Arial, Helvetica, sans-serif';
  ctx.fillText('NORDWERK PRECISION GMBH — DELIVERY ANNEX (PAGE 2)', 82, 102);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px Arial, Helvetica, sans-serif';
  ctx.fillText('Quality Inspection & Dispatch Note #DN-2026-991', 82, 200);

  const lines = [
    '1. Goods dispatched via Insured Carrier Express on 2026-12-09.',
    '2. Calibration certificate ISO-9001:2015 batch #440-B enclosed in Crate 1.',
    '3. Serial range: NW-88401 through NW-88412 verified without defect.',
    '4. Payment terms: 30 days net without deduction to IBAN listed on Page 1.',
    '5. Storage instructions: Keep dry between 10 C and 28 C before commissioning.',
  ];
  ctx.font = '21px Arial, Helvetica, sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, 82, 270 + i * 52);
  });

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(82, 580, w - 164, 180);
  ctx.strokeStyle = '#94a3b8';
  ctx.strokeRect(82, 580, w - 164, 180);
  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 20px Arial, Helvetica, sans-serif';
  ctx.fillText('WAREHOUSE DISPATCH CONFIRMATION', 106, 624);
  ctx.font = '19px Arial, Helvetica, sans-serif';
  ctx.fillText('Checked by: M. Weber  |  Gate: Hamburg Port Terminal B  |  Seal: #9041-OK', 106, 674);
  ctx.fillText('Gross Pallet Weight: 184.5 kg  |  Packages: 3 European Pallets', 106, 718);
}

async function canvasToJpegBytes(canvas: HTMLCanvasElement): Promise<Uint8Array | null> {
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.9),
    );
    if (blob) return new Uint8Array(await blob.arrayBuffer());
  }
  return null;
}

/**
 * Generates a realistic 2-page scanned raster invoice PDF with zero embedded
 * vector text so client-side OCR can recognize and export a searchable copy.
 */
export async function scannedInvoiceOcrTemplate(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle('Scanned Incoming Invoice (RE-2026-88412)');
  doc.setAuthor('Nordwerk Precision GmbH');

  const canCanvas = typeof document !== 'undefined';
  const drawers = [drawInvoiceScanPage1, drawInvoiceScanPage2];

  for (const draw of drawers) {
    const page = doc.addPage([A4.width, A4.height]);
    let embedded = false;

    if (canCanvas) {
      const canvas = document.createElement('canvas');
      canvas.width = 1240;
      canvas.height = 1754;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        draw(ctx, canvas.width, canvas.height);
        const bytes = await canvasToJpegBytes(canvas);
        if (bytes) {
          const jpg = await doc.embedJpg(bytes);
          page.drawImage(jpg, { x: 0, y: 0, width: A4.width, height: A4.height });
          embedded = true;
        }
      }
      canvas.width = 0;
      canvas.height = 0;
    }

    if (!embedded) {
      const png = await doc.embedPng(FALLBACK_PNG);
      page.drawImage(png, { x: 0, y: 0, width: A4.width, height: A4.height });
    }
  }

  return doc.save();
}
