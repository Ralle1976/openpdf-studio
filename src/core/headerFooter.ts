/**
 * 6-slot Header & Footer domain configuration and token substitution (Wave P4).
 */
import { parseRange } from './range';
import type { RangeErrorCode } from './types';

export const HEADER_FOOTER_SLOTS = [
  'topLeft',
  'topCenter',
  'topRight',
  'bottomLeft',
  'bottomCenter',
  'bottomRight',
] as const;

export type HeaderFooterSlot = (typeof HEADER_FOOTER_SLOTS)[number];

export type HeaderFooterSlots = Record<HeaderFooterSlot, string>;

export const HEADER_FOOTER_TOKENS = [
  '<<Page>>',
  '<<Total>>',
  '<<Date>>',
  '<<Filename>>',
] as const;

export interface HeaderFooterConfig {
  enabled: boolean;
  slots: HeaderFooterSlots;
  fontSize: number;
  color: string;
  marginX: number;
  marginY: number;
  pageRange: string;
}

export const DEFAULT_HEADER_FOOTER: HeaderFooterConfig = {
  enabled: false,
  slots: {
    topLeft: '',
    topCenter: '',
    topRight: '',
    bottomLeft: '',
    bottomCenter: '',
    bottomRight: 'Page <<Page>> / <<Total>>',
  },
  fontSize: 10,
  color: '#334155',
  marginX: 36,
  marginY: 28,
  pageRange: '',
};

export interface HeaderFooterTokenContext {
  page: number;
  total: number;
  date: string;
  filename: string;
}

/**
 * Replaces `<<Page>>`, `<<Total>>`, `<<Date>>`, and `<<Filename>>` placeholders cleanly.
 */
export function resolveHeaderFooterTokens(
  template: string,
  ctx: HeaderFooterTokenContext,
): string {
  return template
    .replace(/<<Page>>/g, String(ctx.page))
    .replace(/<<Total>>/g, String(ctx.total))
    .replace(/<<Date>>/g, ctx.date)
    .replace(/<<Filename>>/g, ctx.filename);
}

/**
 * Clamps numeric Header & Footer sizing options so invalid values cannot leak into exports.
 */
export function normalizeHeaderFooter(config: HeaderFooterConfig): HeaderFooterConfig {
  const fontSize = Math.min(36, Math.max(6, Number.isFinite(config.fontSize) ? config.fontSize : 10));
  const marginX = Math.min(180, Math.max(8, Number.isFinite(config.marginX) ? config.marginX : 36));
  const marginY = Math.min(180, Math.max(8, Number.isFinite(config.marginY) ? config.marginY : 28));
  return {
    ...config,
    fontSize,
    marginX,
    marginY,
    color: /^#[0-9a-f]{6}$/i.test(config.color) ? config.color : '#334155',
    slots: { ...config.slots },
  };
}

/**
 * Reports whether at least one of the 6 slots contains visible non-whitespace content.
 */
export function hasHeaderFooterContent(config: HeaderFooterConfig): boolean {
  return HEADER_FOOTER_SLOTS.some((slot) => config.slots[slot].trim().length > 0);
}

/**
 * Resolves 1-based page numbers where Header & Footer applies.
 * Blank expression means every page `1..totalPages`.
 */
export function headerFooterTargetPages(
  rangeExpr: string,
  totalPages: number,
): { pages: number[]; error: RangeErrorCode | null } {
  if (totalPages <= 0) return { pages: [], error: null };
  const trimmed = rangeExpr.trim();
  if (!trimmed || trimmed.toLowerCase() === 'all') {
    return {
      pages: Array.from({ length: totalPages }, (_, index) => index + 1),
      error: null,
    };
  }
  const parsed = parseRange(trimmed, totalPages);
  return { pages: parsed.pages, error: parsed.error };
}
