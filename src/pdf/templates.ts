import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';
import type { PDFFont, PDFPage } from '@cantoo/pdf-lib';

import { scannedInvoiceOcrTemplate } from './templateScan';

export { scannedInvoiceOcrTemplate };

export type TemplateId =
  | 'contract-4p'
  | 'acceptance-form-2p'
  | 'offer-diff-pair'
  | 'scanned-invoice-ocr';

const A4 = { width: 595.28, height: 841.89 };
const DARK_SLATE = rgb(0.08, 0.14, 0.22);
const TEAL_ACCENT = rgb(0.06, 0.61, 0.56);
const INK = rgb(0.11, 0.13, 0.17);
const MUTED = rgb(0.38, 0.43, 0.5);
const ROW_ALT = rgb(0.95, 0.97, 0.98);
const BORDER = rgb(0.81, 0.85, 0.89);
const WHITE = rgb(1, 1, 1);
const CALLOUT_BG = rgb(0.94, 0.98, 0.97);

interface Faces {
  regular: PDFFont;
  bold: PDFFont;
  oblique: PDFFont;
}

async function embedFaces(doc: PDFDocument): Promise<Faces> {
  return {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    oblique: await doc.embedFont(StandardFonts.HelveticaOblique),
  };
}

function drawChrome(
  page: PDFPage,
  faces: Faces,
  company: string,
  subtitle: string,
  refBadge: string,
  pageNumber: number,
  totalPages: number,
): void {
  page.drawRectangle({ x: 0, y: A4.height - 68, width: A4.width, height: 68, color: DARK_SLATE });
  page.drawRectangle({ x: 0, y: A4.height - 71, width: A4.width, height: 3, color: TEAL_ACCENT });
  page.drawText(company, { x: 44, y: A4.height - 32, size: 13, font: faces.bold, color: WHITE });
  page.drawText(subtitle, { x: 44, y: A4.height - 50, size: 9, font: faces.regular, color: rgb(0.76, 0.82, 0.88) });
  page.drawRectangle({ x: A4.width - 178, y: A4.height - 48, width: 134, height: 22, color: TEAL_ACCENT });
  page.drawText(refBadge, { x: A4.width - 170, y: A4.height - 41, size: 8.5, font: faces.bold, color: WHITE });

  // Crisp page footer
  page.drawLine({ start: { x: 44, y: 42 }, end: { x: A4.width - 44, y: 42 }, thickness: 0.8, color: BORDER });
  page.drawText(`${company}  |  Confidential Commercial Document`, {
    x: 44,
    y: 26,
    size: 8.5,
    font: faces.regular,
    color: MUTED,
  });
  page.drawText(`Page ${pageNumber} of ${totalPages}`, {
    x: A4.width - 102,
    y: 26,
    size: 8.5,
    font: faces.bold,
    color: MUTED,
  });
}

function drawSectionHead(page: PDFPage, faces: Faces, title: string, y: number): number {
  page.drawRectangle({ x: 44, y: y - 5, width: A4.width - 88, height: 22, color: rgb(0.92, 0.95, 0.97) });
  page.drawRectangle({ x: 44, y: y - 5, width: 4, height: 22, color: TEAL_ACCENT });
  page.drawText(title, { x: 56, y: y + 2, size: 10.5, font: faces.bold, color: DARK_SLATE });
  return y - 24;
}

function drawTable(
  page: PDFPage,
  faces: Faces,
  topY: number,
  columns: readonly { label: string; width: number }[],
  rows: readonly (readonly string[])[],
): number {
  const rowH = 22;
  let x = 44;
  const totalW = columns.reduce((s, c) => s + c.width, 0);
  page.drawRectangle({ x, y: topY - rowH, width: totalW, height: rowH, color: DARK_SLATE });
  for (const col of columns) {
    page.drawText(col.label, { x: x + 8, y: topY - 14.5, size: 9, font: faces.bold, color: WHITE });
    x += col.width;
  }

  let y = topY - rowH;
  rows.forEach((row, idx) => {
    y -= rowH;
    page.drawRectangle({
      x: 44,
      y,
      width: totalW,
      height: rowH,
      color: idx % 2 === 0 ? WHITE : ROW_ALT,
      borderColor: BORDER,
      borderWidth: 0.6,
    });
    let cx = 44;
    columns.forEach((col, cIdx) => {
      page.drawText(row[cIdx] ?? '', {
        x: cx + 8,
        y: y + 7,
        size: 9,
        font: cIdx === columns.length - 1 ? faces.bold : faces.regular,
        color: INK,
      });
      cx += col.width;
    });
  });

  return y - 14;
}

function drawParagraph(page: PDFPage, font: PDFFont, text: string, x: number, startY: number, width: number, size = 10): number {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  let y = startY;
  for (const line of lines) {
    page.drawText(line, { x, y, size, font, color: INK });
    y -= size * 1.45;
  }
  return y;
}

/**
 * 1. 4-page IT & Construction Master Agreement for Inline Text Edit, Organize,
 * Split, Redaction and Signature workflows.
 */
export async function projectContractTemplate(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const faces = await embedFaces(doc);
  doc.setTitle('Master Turnkey IT & Facility Construction Agreement');
  doc.setAuthor('Kronos Engineering & Architecture GmbH');
  doc.setSubject('Fixed-Price Implementation Contract CONTRACT-2026-0419');

  // Page 1: Parties & Scope
  const p1 = doc.addPage([A4.width, A4.height]);
  drawChrome(p1, faces, 'KRONOS ENGINEERING GMBH', 'Munich · Frankfurt · Zurich', 'CONTRACT-2026-0419', 1, 4);
  p1.drawText('TURNKEY FACILITY & IT INFRASTRUCTURE CONTRACT', {
    x: 44,
    y: 724,
    size: 16,
    font: faces.bold,
    color: DARK_SLATE,
  });
  p1.drawText('Master Service & Construction Agreement — Effective 2026-12-15', {
    x: 44,
    y: 704,
    size: 10.5,
    font: faces.oblique,
    color: MUTED,
  });

  let y = drawSectionHead(p1, faces, '1. CONTRACTING PARTIES & PROJECT OVERVIEW', 670);
  y = drawTable(
    p1,
    faces,
    y,
    [
      { label: 'ROLE', width: 140 },
      { label: 'LEGAL ENTITY', width: 210 },
      { label: 'REPRESENTATIVE', width: 157 },
    ],
    [
      ['Client (Principal)', 'AlpenTech Systems AG, Munich', 'Dr. Hannah Richter (COO)'],
      ['Contractor', 'Kronos Engineering GmbH, Munich', 'Marcus Lindner (Director)'],
      ['Site Location', 'Campus Nord Building C4, 80939', 'Site Code: MUC-C4-2026'],
      ['Target Handover', '2027-04-30 (Binding Milestone M5)', 'Penalty: 0.2% / Week'],
    ],
  );

  y = drawSectionHead(p1, faces, '2. EXECUTIVE SCOPE & TECHNICAL MANDATE', y - 10);
  y = drawParagraph(
    p1,
    faces.regular,
    'The Contractor agrees to design, supply, install, commission and certify the complete MEP power distribution, redundant fiber backbone, clean-room cooling loops and building security automation for Campus Nord Building C4 in strict accordance with DIN VDE 0100 and ISO/IEC 27001 controls.',
    44,
    y,
    A4.width - 88,
  );
  y = drawParagraph(
    p1,
    faces.regular,
    'Any changes to scope, unit rates, target completion dates or named project leads require documented amendment directly on this schedule (use Edit Text to adjust figures inline before countersigning).',
    44,
    y - 6,
    A4.width - 88,
  );

  p1.drawRectangle({ x: 44, y: 120, width: A4.width - 88, height: 82, color: CALLOUT_BG, borderColor: TEAL_ACCENT, borderWidth: 1 });
  p1.drawText('PROJECT CONTROL NOTICE (EDITABLE CLAUSE)', { x: 58, y: 180, size: 9.5, font: faces.bold, color: TEAL_ACCENT });
  p1.drawText('Internal Access Token Reference: AURORA-904-STRICT (Redact prior to external distribution)', {
    x: 58,
    y: 160,
    size: 10,
    font: faces.regular,
    color: INK,
  });
  p1.drawText('Insurance Coverage Minimum: EUR 10,000,000 General Liability + EUR 5,000,000 Cyber.', {
    x: 58,
    y: 140,
    size: 10,
    font: faces.regular,
    color: INK,
  });

  // Page 2: Milestones & Pricing
  const p2 = doc.addPage([A4.width, A4.height]);
  drawChrome(p2, faces, 'KRONOS ENGINEERING GMBH', 'Schedule of Deliverables & Pricing', 'CONTRACT-2026-0419', 2, 4);
  let y2 = drawSectionHead(p2, faces, '3. MILESTONE SCHEDULE & FIXED-PRICE COMPENSATION', 730);
  y2 = drawTable(
    p2,
    faces,
    y2,
    [
      { label: 'ID', width: 52 },
      { label: 'DELIVERABLE MILESTONE', width: 235 },
      { label: 'DUE DATE', width: 100 },
      { label: 'AMOUNT (NET)', width: 120 },
    ],
    [
      ['M1', 'Engineering Blueprints & Permits', '2027-01-15', 'EUR 18,500.00'],
      ['M2', 'Primary Substation & Redundant UPS', '2027-02-12', 'EUR 34,000.00'],
      ['M3', 'Fiber Core & Rack Infrastructure', '2027-03-10', 'EUR 29,500.00'],
      ['M4', 'Integrated Cooling & Security Tests', '2027-04-05', 'EUR 20,000.00'],
      ['M5', 'Final Acceptance & As-Built Handover', '2027-04-30', 'EUR 24,000.00'],
      ['', 'Net Contract Sum (Fixed Ceiling)', '', 'EUR 126,000.00'],
      ['', 'Statutory German VAT (19%)', '', 'EUR 23,940.00'],
      ['', 'Gross Contract Total', '', 'EUR 149,940.00'],
    ],
  );
  drawParagraph(
    p2,
    faces.regular,
    'Invoices fall due 30 calendar days after written acceptance of the respective milestone protocol (Annex QA-2026-B). Retention of 5% guarantees defect remediation through final warranty release.',
    44,
    y2 - 12,
    A4.width - 88,
  );

  // Page 3: SLA & Legal Clauses
  const p3 = doc.addPage([A4.width, A4.height]);
  drawChrome(p3, faces, 'KRONOS ENGINEERING GMBH', 'Service Levels, Warranty & Confidentiality', 'CONTRACT-2026-0419', 3, 4);
  let y3 = drawSectionHead(p3, faces, '4. SERVICE LEVEL AGREEMENT & ESCALATION TIERS', 730);
  y3 = drawTable(
    p3,
    faces,
    y3,
    [
      { label: 'SEVERITY', width: 95 },
      { label: 'DEFINITION', width: 222 },
      { label: 'RESPONSE', width: 95 },
      { label: 'RESOLUTION', width: 95 },
    ],
    [
      ['Priority P1', 'Critical power or core outage', '30 minutes', '4 hours'],
      ['Priority P2', 'Single failover path degraded', '2 hours', '12 hours'],
      ['Priority P3', 'Non-critical telemetry warning', '1 business day', '5 business days'],
    ],
  );
  y3 = drawSectionHead(p3, faces, '5. CONFIDENTIALITY & INTELLECTUAL PROPERTY', y3 - 10);
  y3 = drawParagraph(
    p3,
    faces.regular,
    '5.1 Both parties treat network topologies, access credentials (including facility security profile AURORA-904), pricing schedules and test reports as strictly confidential for five (5) years beyond contract termination.',
    44,
    y3,
    A4.width - 88,
  );
  drawParagraph(
    p3,
    faces.regular,
    '5.2 Upon full payment of Milestone M5, Client receives an irrevocable, transferable license to all As-Built CAD schematics, PLC control logic and operational runbooks produced under this agreement.',
    44,
    y3 - 8,
    A4.width - 88,
  );

  // Page 4: Signatures
  const p4 = doc.addPage([A4.width, A4.height]);
  drawChrome(p4, faces, 'KRONOS ENGINEERING GMBH', 'Execution & Execution Sign-Off', 'CONTRACT-2026-0419', 4, 4);
  let y4 = drawSectionHead(p4, faces, '6. FINAL PROVISIONS & BINDING SIGNATURES', 730);
  y4 = drawParagraph(
    p4,
    faces.regular,
    'This Agreement is governed exclusively by the laws of the Federal Republic of Germany. Exclusive place of jurisdiction is Munich. Amendments must be recorded in writing or signed electronically.',
    44,
    y4,
    A4.width - 88,
  );

  const boxY = 380;
  p4.drawRectangle({ x: 44, y: boxY, width: 242, height: 150, color: WHITE, borderColor: DARK_SLATE, borderWidth: 1.2 });
  p4.drawText('FOR CLIENT (ALPENTECH SYSTEMS AG)', { x: 56, y: boxY + 126, size: 9, font: faces.bold, color: DARK_SLATE });
  p4.drawText('Munich, Date: ________________________', { x: 56, y: boxY + 96, size: 9, font: faces.regular, color: INK });
  p4.drawLine({ start: { x: 56, y: boxY + 42 }, end: { x: 270, y: boxY + 42 }, thickness: 0.9, color: DARK_SLATE });
  p4.drawText('Dr. Hannah Richter, COO', { x: 56, y: boxY + 24, size: 9, font: faces.oblique, color: MUTED });

  p4.drawRectangle({ x: 309, y: boxY, width: 242, height: 150, color: WHITE, borderColor: DARK_SLATE, borderWidth: 1.2 });
  p4.drawText('FOR CONTRACTOR (KRONOS GMBH)', { x: 321, y: boxY + 126, size: 9, font: faces.bold, color: DARK_SLATE });
  p4.drawText('Munich, Date: ________________________', { x: 321, y: boxY + 96, size: 9, font: faces.regular, color: INK });
  p4.drawLine({ start: { x: 321, y: boxY + 42 }, end: { x: 535, y: boxY + 42 }, thickness: 0.9, color: DARK_SLATE });
  p4.drawText('Marcus Lindner, Managing Director', { x: 321, y: boxY + 24, size: 9, font: faces.oblique, color: MUTED });

  return doc.save();
}

/**
 * 2. 2-page Interactive AcroForm Acceptance Certificate (real fillable
 * text, multiline, checkbox, dropdown & radio widgets).
 */
export async function acceptanceFormTemplate(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const faces = await embedFaces(doc);
  doc.setTitle('Technical Acceptance & Handover Form QA-2026-B');
  doc.setAuthor('Kronos Quality Assurance');

  const form = doc.getForm();
  const p1 = doc.addPage([A4.width, A4.height]);
  drawChrome(p1, faces, 'KRONOS QUALITY ASSURANCE', 'Technical Acceptance & Commissioning Certificate', 'FORM-QA-2026-B', 1, 2);

  let y = drawSectionHead(p1, faces, '1. PROJECT IDENTIFICATION & CLASSIFICATION', 728);

  const labelAndBox = (page: PDFPage, label: string, x: number, boxY: number, w: number, h: number) => {
    page.drawText(label, { x, y: boxY + h + 6, size: 8.5, font: faces.bold, color: MUTED });
    page.drawRectangle({ x, y: boxY, width: w, height: h, color: WHITE, borderColor: BORDER, borderWidth: 1 });
  };

  labelAndBox(p1, 'PROJECT REFERENCE *', 44, y - 34, 240, 24);
  const refField = form.createTextField('ProjectReference');
  refField.setText('KEA-2026-0419');
  refField.enableRequired();
  refField.addToPage(p1, { x: 46, y: y - 33, width: 236, height: 22 });

  labelAndBox(p1, 'INSPECTION DATE *', 309, y - 34, 242, 24);
  const dateField = form.createTextField('InspectionDate');
  dateField.setText('2026-12-12');
  dateField.enableRequired();
  dateField.addToPage(p1, { x: 311, y: y - 33, width: 238, height: 22 });

  y -= 66;
  labelAndBox(p1, 'FACILITY / SITE LOCATION', 44, y - 34, 240, 24);
  const siteField = form.createTextField('FacilitySite');
  siteField.setText('Campus Nord Building C4, Munich');
  siteField.addToPage(p1, { x: 46, y: y - 33, width: 236, height: 22 });

  labelAndBox(p1, 'LEAD INSPECTOR NAME *', 309, y - 34, 242, 24);
  const inspectorField = form.createTextField('InspectorName');
  inspectorField.enableRequired();
  inspectorField.addToPage(p1, { x: 311, y: y - 33, width: 238, height: 22 });

  y -= 66;
  labelAndBox(p1, 'DISCIPLINE / SYSTEM CATEGORY', 44, y - 34, 240, 24);
  const catDropdown = form.createDropdown('SystemCategory');
  catDropdown.addOptions(['IT Core Network', 'MEP & Power', 'Structural Works', 'Fire & Life Safety']);
  catDropdown.select('IT Core Network');
  catDropdown.addToPage(p1, { x: 46, y: y - 33, width: 236, height: 22 });

  p1.drawText('INSPECTION PRIORITY', { x: 309, y: y - 4, size: 8.5, font: faces.bold, color: MUTED });
  const priority = form.createRadioGroup('PriorityTier');
  priority.addOptionToPage('Standard', p1, { x: 311, y: y - 32, width: 16, height: 16 });
  p1.drawText('Standard', { x: 334, y: y - 28, size: 9.5, font: faces.regular, color: INK });
  priority.addOptionToPage('Urgent', p1, { x: 422, y: y - 32, width: 16, height: 16 });
  p1.drawText('Urgent', { x: 445, y: y - 28, size: 9.5, font: faces.regular, color: INK });
  priority.select('Standard');

  y -= 68;
  y = drawSectionHead(p1, faces, '2. MANDATORY SAFETY & ENGINEERING CHECKLIST', y);

  const checks: readonly { name: string; label: string; checked: boolean }[] = [
    { name: 'CheckElectrical', label: 'DIN VDE 0100 electrical grounding & thermal load protocol verified', checked: true },
    { name: 'CheckUpsFailover', label: 'Redundant UPS & backup generator 45-minute full-load failover passed', checked: true },
    { name: 'CheckNetworkAudit', label: 'Dual-fiber OTDR attenuation logs & core firewall failback approved', checked: false },
    { name: 'CheckAsBuiltDocs', label: 'Complete As-Built schematics & maintenance manuals archived on site', checked: false },
  ];

  checks.forEach((item, index) => {
    const cy = y - 28 - index * 36;
    p1.drawRectangle({ x: 44, y: cy - 4, width: A4.width - 88, height: 28, color: index % 2 === 0 ? WHITE : ROW_ALT, borderColor: BORDER, borderWidth: 0.6 });
    const cb = form.createCheckBox(item.name);
    if (item.checked) cb.check();
    cb.addToPage(p1, { x: 54, y: cy + 2, width: 16, height: 16 });
    p1.drawText(item.label, { x: 82, y: cy + 6, size: 9.5, font: faces.regular, color: INK });
  });

  // Page 2: Punch List & Decision
  const p2 = doc.addPage([A4.width, A4.height]);
  drawChrome(p2, faces, 'KRONOS QUALITY ASSURANCE', 'Observations, Verdict & Sign-Off', 'FORM-QA-2026-B', 2, 2);
  let y2 = drawSectionHead(p2, faces, '3. OPEN PUNCH-LIST OBSERVATIONS & DEFECT NOTES', 728);
  labelAndBox(p2, 'DETAILED INSPECTOR NOTES', 44, y2 - 190, A4.width - 88, 178);
  const notes = form.createTextField('InspectorNotes');
  notes.enableMultiline();
  notes.setText('Cable tray labels on Rack Row B verified. Recommend adding biometric lock audit in Annex B.');
  notes.addToPage(p2, { x: 46, y: y2 - 188, width: A4.width - 92, height: 174 });

  y2 -= 214;
  y2 = drawSectionHead(p2, faces, '4. FORMAL ACCEPTANCE VERDICT', y2);
  labelAndBox(p2, 'FINAL ACCEPTANCE STATUS *', 44, y2 - 36, 260, 24);
  const verdict = form.createDropdown('AcceptanceVerdict');
  verdict.addOptions(['Unconditional Acceptance', 'Conditional Approval', 'Hold / Rectify Defects']);
  verdict.select('Conditional Approval');
  verdict.enableRequired();
  verdict.addToPage(p2, { x: 46, y: y2 - 35, width: 256, height: 22 });

  labelAndBox(p2, 'NEXT FOLLOW-UP DATE', 325, y2 - 36, 226, 24);
  const followUp = form.createTextField('FollowUpDate');
  followUp.setText('2027-01-10');
  followUp.addToPage(p2, { x: 327, y: y2 - 35, width: 222, height: 22 });

  p2.drawRectangle({ x: 44, y: 200, width: A4.width - 88, height: 120, color: WHITE, borderColor: DARK_SLATE, borderWidth: 1 });
  p2.drawText('AUTHORIZED INSPECTOR SIGNATURE', { x: 58, y: 298, size: 9, font: faces.bold, color: DARK_SLATE });
  p2.drawText('Use Fill & Sign -> Sign or Signature Field to place an electronic signature below:', {
    x: 58,
    y: 278,
    size: 8.5,
    font: faces.oblique,
    color: MUTED,
  });

  return doc.save();
}

/**
 * 3. Commercial Offer Revision v1 vs v2 pair crafted for rich Side-by-Side
 * & Pixel Overlay Diff comparison.
 */
async function buildOfferRevision(version: 'v1' | 'v2'): Promise<Uint8Array> {
  const isV2 = version === 'v2';
  const doc = await PDFDocument.create();
  const faces = await embedFaces(doc);
  doc.setTitle(`Enterprise Cloud & Network Offer — ${isV2 ? 'Revision 2.0' : 'Revision 1.0'}`);

  const p1 = doc.addPage([A4.width, A4.height]);
  drawChrome(
    p1,
    faces,
    'VECTRA CLOUD INFRASTRUCTURE GMBH',
    isV2 ? 'Commercial Proposal · Revision 2.0 (Updated)' : 'Commercial Proposal · Revision 1.0 (Initial)',
    isV2 ? 'QUOTE-2026-310-V2' : 'QUOTE-2026-310-V1',
    1,
    2,
  );
  p1.drawText(
    isV2 ? 'ENTERPRISE ROLLOUT PROPOSAL — REVISION 2.0 FINAL' : 'ENTERPRISE ROLLOUT PROPOSAL — REVISION 1.0 DRAFT',
    { x: 44, y: 724, size: 15, font: faces.bold, color: DARK_SLATE },
  );
  p1.drawText(
    isV2 ? 'Valid Through: 2027-01-31  |  Status: Approved for Contracting' : 'Valid Through: 2026-12-20  |  Status: Initial Review Copy',
    { x: 44, y: 704, size: 10, font: faces.oblique, color: MUTED },
  );

  let y = drawSectionHead(p1, faces, '1. HARDWARE & INFRASTRUCTURE SCHEDULE', 672);
  const rows: [string, string, string, string][] = isV2
    ? [
        ['10', 'Cloud Core Compute Cluster (HA Gen-4)', '3', 'EUR 21,600.00'],
        ['20', 'Dual-Region Active Failover Interconnect', '1', 'EUR 5,850.00'],
        ['30', 'Managed Hardware Security Modules (HSM)', '2', 'EUR 6,400.00'],
        ['40', '24/7 SRE Incident Response & Runbook Pack', '1', 'EUR 3,600.00'],
        ['', 'Total Net Proposal Value', '', 'EUR 37,450.00'],
      ]
    : [
        ['10', 'Cloud Core Compute Cluster (HA Gen-4)', '2', 'EUR 14,400.00'],
        ['20', 'Dedicated Regional Failover Link (10G)', '1', 'EUR 4,200.00'],
        ['30', 'Managed Hardware Security Modules (HSM)', '2', 'EUR 6,400.00'],
        ['35', 'Legacy Infrastructure Migration Credit', '1', '-EUR 1,500.00'],
        ['', 'Total Net Proposal Value', '', 'EUR 23,500.00'],
      ];

  drawTable(
    p1,
    faces,
    y,
    [
      { label: 'POS', width: 52 },
      { label: 'ITEM DESCRIPTION', width: 270 },
      { label: 'QTY', width: 65 },
      { label: 'EXTENDED NET', width: 120 },
    ],
    rows,
  );

  const p2 = doc.addPage([A4.width, A4.height]);
  drawChrome(
    p2,
    faces,
    'VECTRA CLOUD INFRASTRUCTURE GMBH',
    'Commercial Terms, SLA & Timeline',
    isV2 ? 'QUOTE-2026-310-V2' : 'QUOTE-2026-310-V1',
    2,
    2,
  );
  let y2 = drawSectionHead(p2, faces, '2. SERVICE TERMS & COMMERCIAL SCHEDULE', 728);
  y2 = drawParagraph(
    p2,
    faces.regular,
    isV2
      ? 'Availability Guarantee: 99.95% monthly uptime measured across both active Frankfurt and Munich availability zones with automated DNS cutover under 45 seconds.'
      : 'Availability Guarantee: 99.50% monthly uptime measured at the primary Frankfurt availability zone with manual failover escalation.',
    44,
    y2,
    A4.width - 88,
  );
  drawParagraph(
    p2,
    faces.regular,
    isV2
      ? 'Payment Schedule: 30% on order placement, 40% upon cluster burn-in certification, 30% Net 30 days after final acceptance sign-off.'
      : 'Payment Schedule: 50% on order placement, 50% Net 14 days after hardware delivery to site.',
    44,
    y2 - 12,
    A4.width - 88,
  );

  return doc.save();
}

export async function offerRevisionDiffPair(): Promise<{
  v1Name: string;
  v1Bytes: Uint8Array;
  v2Name: string;
  v2Bytes: Uint8Array;
}> {
  const [v1Bytes, v2Bytes] = await Promise.all([
    buildOfferRevision('v1'),
    buildOfferRevision('v2'),
  ]);
  return {
    v1Name: 'offer-revision-v1.pdf',
    v1Bytes,
    v2Name: 'offer-revision-v2.pdf',
    v2Bytes,
  };
}
