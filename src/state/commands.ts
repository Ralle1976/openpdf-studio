import { useCallback } from 'react';

import type { BurnLayer, Markup, Rect, Tool } from '../core/types';
import type { BatesConfig } from '../core/bates';
import type { CompressionPreset } from '../core/compression';
import type { HeaderFooterConfig } from '../core/headerFooter';
import type { MeasureUnit } from '../core/measure';
import type { PdfMetadata } from '../core/metadata';
import type { PageSizePreset } from '../core/pageOps';
import type { PdfAMode } from '../core/pdfa';
import type { WatermarkConfig } from '../core/watermark';
import type { ExportPermissions } from '../pdf/exportTypes';
import { useSession } from './context';
import type { BatesScope, PageLayout, SignatureDraft, ZoomMode } from './types';

/**
 * The plain commands of the workbench.
 *
 * Every one of them is a single dispatch, so they can be bound to a shortcut,
 * a toolbar button or a menu entry without a detour.
 */
export function useCommands() {
  const { dispatch } = useSession();

  const activateDocument = useCallback(
    (id: string) => dispatch({ type: 'doc/activate', id }),
    [dispatch],
  );
  const setActivePage = useCallback(
    (position: number) => dispatch({ type: 'doc/active', position }),
    [dispatch],
  );
  const setTool = useCallback((tool: Tool | null) => dispatch({ type: 'tool/set', tool }), [dispatch]);
  const setColor = useCallback((color: string) => dispatch({ type: 'color/set', color }), [dispatch]);
  const setNoteColor = useCallback(
    (color: string) => dispatch({ type: 'noteColor/set', color }),
    [dispatch],
  );
  const setFontSize = useCallback(
    (fontSize: number) => dispatch({ type: 'size/set', fontSize }),
    [dispatch],
  );
  const rotate = useCallback(
    (delta: 90 | -90) => dispatch({ type: 'doc/rotate', delta }),
    [dispatch],
  );
  const removePages = useCallback(() => dispatch({ type: 'doc/delete' }), [dispatch]);
  const restorePages = useCallback(() => dispatch({ type: 'doc/restore' }), [dispatch]);
  const duplicatePages = useCallback(() => dispatch({ type: 'doc/duplicate' }), [dispatch]);
  const cropPage = useCallback(
    (pageId: string, rect: Rect | null) => dispatch({ type: 'doc/crop', crops: [{ pageId, rect }] }),
    [dispatch],
  );
  const moveSelected = useCallback(
    (direction: 'up' | 'down') => dispatch({ type: 'doc/move', direction }),
    [dispatch],
  );
  const reorderPages = useCallback(
    (from: number, to: number, positions?: number[]) =>
      dispatch({ type: 'doc/reorder', from, to, positions }),
    [dispatch],
  );
  const updateMarkup = useCallback(
    (id: string, patch: Partial<Markup>) => dispatch({ type: 'doc/markup/update', id, patch }),
    [dispatch],
  );
  const removeMarkup = useCallback(
    (id: string) => dispatch({ type: 'doc/markup/remove', id }),
    [dispatch],
  );
  const updateBurn = useCallback(
    (id: string, patch: Partial<BurnLayer>) => dispatch({ type: 'doc/burn/update', id, patch }),
    [dispatch],
  );
  const removeBurn = useCallback((id: string) => dispatch({ type: 'doc/burn/remove', id }), [dispatch]);
  const undo = useCallback(() => dispatch({ type: 'doc/undo' }), [dispatch]);
  const redo = useCallback(() => dispatch({ type: 'doc/redo' }), [dispatch]);
  const setZoom = useCallback(
    (zoom: number, mode: ZoomMode) => dispatch({ type: 'zoom/set', zoom, mode }),
    [dispatch],
  );
  const setLayout = useCallback(
    (layout: PageLayout) => dispatch({ type: 'layout/set', ...layout }),
    [dispatch],
  );
  const togglePanel = useCallback(
    (panel: 'rail' | 'inspector') => dispatch({ type: 'panel/toggle', panel }),
    [dispatch],
  );
  const setError = useCallback(
    (message: string | null) => dispatch({ type: 'error/set', message }),
    [dispatch],
  );
  const moveSearch = useCallback((delta: 1 | -1) => dispatch({ type: 'search/move', delta }), [dispatch]);
  const setSignature = useCallback(
    (draft: SignatureDraft | null) => dispatch({ type: 'signature/set', draft }),
    [dispatch],
  );
  const armSignature = useCallback(
    (draft: SignatureDraft) => {
      dispatch({ type: 'signature/set', draft });
      dispatch({ type: 'tool/set', tool: 'signature' });
    },
    [dispatch],
  );
  const setBurnText = useCallback((text: string) => dispatch({ type: 'burn/text', text }), [dispatch]);
  const setBurnSubline = useCallback(
    (subline: string) => dispatch({ type: 'burn/subline', subline }),
    [dispatch],
  );
  const setBurnColor = useCallback(
    (color: string) => dispatch({ type: 'burn/color', color }),
    [dispatch],
  );
  const setFieldValue = useCallback(
    (name: string, value: string) => dispatch({ type: 'doc/form/set', name, value }),
    [dispatch],
  );
  const resetField = useCallback(
    (name: string) => dispatch({ type: 'doc/form/reset', name }),
    [dispatch],
  );
  const resetAllFields = useCallback(
    () => dispatch({ type: 'doc/form/resetAll' }),
    [dispatch],
  );
  const setFormTabOrder = useCallback(
    (order: string[]) => dispatch({ type: 'doc/form/tabOrder', order }),
    [dispatch],
  );
  const setShowFormTabOrder = useCallback(
    (show: boolean) => dispatch({ type: 'form/tabOrderOverlay', show }),
    [dispatch],
  );
  const setBates = useCallback(
    (config: Partial<BatesConfig>) => dispatch({ type: 'bates/set', config }),
    [dispatch],
  );
  const setBatesEnabled = useCallback(
    (enabled: boolean) => dispatch({ type: 'bates/toggle', enabled }),
    [dispatch],
  );
  const setBatesScope = useCallback(
    (scope: BatesScope) => dispatch({ type: 'bates/scope', scope }),
    [dispatch],
  );
  const setFlattenForms = useCallback(
    (flatten: boolean) => dispatch({ type: 'form/flatten', flatten }),
    [dispatch],
  );
  const setPdfaMode = useCallback(
    (mode: PdfAMode) => dispatch({ type: 'pdfa/set', mode }),
    [dispatch],
  );
  const setCompression = useCallback(
    (preset: CompressionPreset) => dispatch({ type: 'compression/set', preset }),
    [dispatch],
  );
  /** The password the next export seals the file with; empty leaves it open. */
  const setExportPassword = useCallback(
    (password: string) => dispatch({ type: 'exportPassword/set', password }),
    [dispatch],
  );
  const setExportPermissions = useCallback(
    (permissions: Partial<ExportPermissions>) => dispatch({ type: 'exportPermissions/set', permissions }),
    [dispatch],
  );
  const setSanitizeOnExport = useCallback(
    (sanitize: boolean) => dispatch({ type: 'exportSanitize/set', sanitize }),
    [dispatch],
  );
  /** Whether the next export burns the translucent ink to black alone. */
  const setBlackInk = useCallback(
    (blackInkOnly: boolean) => dispatch({ type: 'exportBlackInk/set', blackInkOnly }),
    [dispatch],
  );
  const setWatermark = useCallback(
    (config: Partial<WatermarkConfig>) => dispatch({ type: 'watermark/set', config }),
    [dispatch],
  );
  const setWatermarkEnabled = useCallback(
    (enabled: boolean) => dispatch({ type: 'watermark/toggle', enabled }),
    [dispatch],
  );
  const setMetadata = useCallback(
    (patch: Partial<PdfMetadata>) => dispatch({ type: 'doc/metadata/set', patch }),
    [dispatch],
  );
  const stripMetadata = useCallback(
    () => dispatch({ type: 'doc/metadata/strip' }),
    [dispatch],
  );
  const restoreMetadata = useCallback(
    () => dispatch({ type: 'doc/metadata/restore' }),
    [dispatch],
  );
  const reversePages = useCallback(() => dispatch({ type: 'doc/reverse' }), [dispatch]);
  const setDrawStrokeWidth = useCallback(
    (width: number) => dispatch({ type: 'drawStrokeWidth/set', width }),
    [dispatch],
  );
  const setMeasureConfig = useCallback(
    (unit?: MeasureUnit, scaleRatio?: number) => dispatch({ type: 'measureConfig/set', unit, scaleRatio }),
    [dispatch],
  );
  const setInsertPagePreset = useCallback(
    (preset: PageSizePreset) => dispatch({ type: 'insertPreset/set', preset }),
    [dispatch],
  );
  const setHeaderFooter = useCallback(
    (config: Partial<HeaderFooterConfig>) => dispatch({ type: 'headerFooter/set', config }),
    [dispatch],
  );

  return {
    activateDocument,
    setActivePage,
    setTool,
    setColor,
    setNoteColor,
    setFontSize,
    rotate,
    removePages,
    restorePages,
    duplicatePages,
    cropPage,
    moveSelected,
    reorderPages,
    updateMarkup,
    removeMarkup,
    updateBurn,
    removeBurn,
    undo,
    redo,
    setZoom,
    setLayout,
    togglePanel,
    setError,
    moveSearch,
    setSignature,
    armSignature,
    setBurnText,
    setBurnSubline,
    setBurnColor,
    setFieldValue,
    resetField,
    resetAllFields,
    setFormTabOrder,
    setShowFormTabOrder,
    setBates,
    setBatesEnabled,
    setBatesScope,
    setFlattenForms,
    setPdfaMode,
    setCompression,
    setExportPassword,
    setExportPermissions,
    setSanitizeOnExport,
    setBlackInk,
    setWatermark,
    setWatermarkEnabled,
    setMetadata,
    stripMetadata,
    restoreMetadata,
    reversePages,
    setDrawStrokeWidth,
    setMeasureConfig,
    setInsertPagePreset,
    setHeaderFooter,
  };
}
