/**
 * Builds burned vector text layers for the 6-slot Header & Footer editor (Wave P4).
 */
import { ascent } from '../core/burn';
import { displayedRectToUser, displayedSize } from '../core/frame';
import type { PageBox } from '../core/frame';
import {
  HEADER_FOOTER_SLOTS,
  hasHeaderFooterContent,
  normalizeHeaderFooter,
  resolveHeaderFooterTokens,
} from '../core/headerFooter';
import type { HeaderFooterConfig, HeaderFooterSlot } from '../core/headerFooter';
import type { BurnLayer } from '../core/types';
import { widthOfText } from './faces';
import type { BurnFonts } from './faces';

/**
 * Collects every resolved text string needed across pages so `unicodeGate`
 * embeds all required Noto Sans glyphs before drawing headers and footers.
 */
export function headerFooterTextsForExport(
  config: HeaderFooterConfig,
  totalPages: number,
  filename: string,
  dateText: string,
): string[] {
  if (!config.enabled || !hasHeaderFooterContent(config)) return [];
  const norm = normalizeHeaderFooter(config);
  const texts: string[] = [];
  const safeTotal = Math.max(1, totalPages);
  for (let page = 1; page <= safeTotal; page += 1) {
    for (const slot of HEADER_FOOTER_SLOTS) {
      const raw = norm.slots[slot].trim();
      if (!raw) continue;
      texts.push(resolveHeaderFooterTokens(raw, { page, total: safeTotal, date: dateText, filename }));
    }
  }
  return texts;
}

function slotCoordinates(
  slot: HeaderFooterSlot,
  textWidth: number,
  fontSize: number,
  sheetWidth: number,
  sheetHeight: number,
  marginX: number,
  marginY: number,
): { x: number; y: number } {
  const isTop = slot.startsWith('top');
  const baselineY = isTop ? Math.max(8, sheetHeight - marginY - ascent(fontSize)) : marginY;
  if (slot.endsWith('Left')) {
    return { x: marginX, y: baselineY };
  }
  if (slot.endsWith('Center')) {
    return { x: Math.max(8, (sheetWidth - textWidth) / 2), y: baselineY };
  }
  return { x: Math.max(8, sheetWidth - marginX - textWidth), y: baselineY };
}

/**
 * Converts populated Header & Footer slots for one output page into crisp vector BurnLayers.
 */
export function headerFooterBurnLayers(
  config: HeaderFooterConfig,
  pageNumber: number,
  totalPages: number,
  filename: string,
  dateText: string,
  box: PageBox,
  rotation: number,
  fonts: BurnFonts,
): BurnLayer[] {
  if (!config.enabled || !hasHeaderFooterContent(config)) return [];
  const norm = normalizeHeaderFooter(config);
  const sheet = displayedSize(box, rotation);
  const layers: BurnLayer[] = [];

  for (const slot of HEADER_FOOTER_SLOTS) {
    const raw = norm.slots[slot].trim();
    if (!raw) continue;
    const text = resolveHeaderFooterTokens(raw, {
      page: pageNumber,
      total: Math.max(1, totalPages),
      date: dateText,
      filename,
    });
    if (!text.trim()) continue;

    const textWidth = Math.max(4, widthOfText(text, fonts, 'regular', norm.fontSize));
    const anchor = slotCoordinates(
      slot,
      textWidth,
      norm.fontSize,
      sheet.width,
      sheet.height,
      norm.marginX,
      norm.marginY,
    );
    const displayed = {
      x: anchor.x,
      y: anchor.y + ascent(norm.fontSize) - norm.fontSize,
      width: textWidth,
      height: norm.fontSize,
    };
    layers.push({
      id: `hf-${slot}`,
      kind: 'text',
      pageId: '',
      rect: displayedRectToUser(box, rotation, displayed),
      text,
      color: norm.color,
      fontSize: norm.fontSize,
      opacity: 1,
      angle: rotation,
      strokes: [],
      author: 'HeaderFooter',
    });
  }
  return layers;
}
