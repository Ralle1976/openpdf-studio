/**
 * Stamp presets for quick visual approvals and workflow tags (§4.9, Wave 2).
 *
 * All inks are sourced from `palette.ts` so content colour tokens remain
 * single-sourced across workbench previews, canvas overlays, and PDF output.
 */
import { STAMP_INKS } from './palette';

export interface StampPreset {
  id: 'approved' | 'available' | 'draft' | 'confidential' | 'urgent';
  de: string;
  en: string;
  color: string;
}

export const STAMP_PRESETS: readonly StampPreset[] = [
  { id: 'approved', de: 'GEPRÜFT', en: 'APPROVED', color: STAMP_INKS.approved },
  { id: 'available', de: 'VERFÜGBAR', en: 'AVAILABLE', color: STAMP_INKS.available },
  { id: 'draft', de: 'ENTWURF', en: 'DRAFT', color: STAMP_INKS.draft },
  { id: 'confidential', de: 'VERTRAULICH', en: 'CONFIDENTIAL', color: STAMP_INKS.confidential },
  { id: 'urgent', de: 'EILT', en: 'URGENT', color: STAMP_INKS.urgent },
];

export type StampLocale = 'de' | 'en';

export function stampPresetLabel(preset: StampPreset, locale: StampLocale): string {
  return locale === 'de' ? preset.de : preset.en;
}

/** Local YYYY-MM-DD date string suitable for a stamp subline. */
export function defaultStampDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Measures the recommended stamp box (points) around its text and optional subline. */
export function stampDimensions(text: string, fontSize: number, subline = ''): { width: number; height: number } {
  const titleChars = Math.max(4, text.trim().length);
  const subChars = subline.trim().length;
  const maxWidth = Math.max(titleChars * fontSize * 0.72, subChars * fontSize * 0.44);
  const paddingX = Math.max(22, fontSize * 1.4);
  const width = Math.max(132, Math.round(maxWidth + paddingX * 2));
  const height = Math.max(subChars > 0 ? 52 : 40, Math.round(fontSize * (subChars > 0 ? 3.2 : 2.35)));
  return { width, height };
}
