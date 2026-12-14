import { DEFAULT_BATES } from '../core/bates';
import { compressionPreset } from '../core/compression';
import { DEFAULT_HEADER_FOOTER } from '../core/headerFooter';
import { DEFAULT_BURN_INK, DEFAULT_MARKUP_INK, NOTE_INK } from '../core/palette';
import { DEFAULT_WATERMARK } from '../core/watermark';
import type { SessionState } from './types';

/** The session as it stands before anything is opened and before the slot of the browser was read. */
export const initialState: SessionState = {
  docs: {},
  order: [],
  activeDocId: null,
  tool: null,
  color: DEFAULT_MARKUP_INK.color,
  noteColor: NOTE_INK.color,
  fontSize: 12,
  burnText: 'CONFIDENTIAL',
  burnSubline: '',
  burnColor: DEFAULT_BURN_INK.color,
  zoom: 100,
  zoomMode: 'fit-width',
  railOpen: true,
  inspectorOpen: true,
  mergeQueue: [],
  search: { query: '', matches: [], cursor: -1 },
  pendingSignature: null,
  bates: DEFAULT_BATES,
  batesEnabled: false,
  batesScope: 'all',
  flattenForms: false,
  showFormTabOrder: false,
  pdfaMode: 'off',
  watermark: DEFAULT_WATERMARK,
  watermarkEnabled: false,
  compression: compressionPreset('off'),
  exportPassword: '',
  exportPermissions: { printing: true, copying: true, modifying: true },
  sanitizeOnExport: false,
  passwordRequest: null,
  waiting: [],
  keep: { status: 'checking', unkept: [] },
  notice: null,
  exportWarning: null,
  exportBlackInkOnly: false,
  drawStrokeWidth: 2,
  measureUnit: 'mm',
  measureScaleRatio: 1,
  insertPagePreset: 'match',
  headerFooter: DEFAULT_HEADER_FOOTER,
  exportRunning: false,
  exportProgress: null,
  exportMetrics: null,
  error: null,
};
