import type { JSX } from 'react';

import {
  SplitIcon,
  ExtractIcon,
  MergeIcon,
  CropIcon,
} from './icons';
import {
  RotateBackIcon,
  RotateForwardIcon,
  DuplicateIcon,
  MoveUpIcon,
  MoveDownIcon,
  DeleteIcon,
} from './railIcons';
import { fillWords } from './words';
import { useWords } from './locale';
import type { PageSizePreset } from '../core/pageOps';
import type { Tool } from '../core/types';
import { OrganizeBar } from './OrganizeBar';
import { ToolbarCompareGroup } from './ToolbarCompareGroup';

interface ToolbarOrganizeOpsProps {
  onRotate?: (delta: 90 | -90) => void;
  onDuplicate?: () => void;
  onRemovePages?: () => void;
  onRestorePages?: () => void;
  onTool?: (tool: Tool | null) => void;
  tool: Tool | null;
  onSelectAll?: () => void;
  onInvertSelection?: () => void;
  onMoveSelected?: (direction: 'up' | 'down') => void;
  onExportSelection?: () => void;
  onSplit: () => void;
  onExtract: () => void;
  onMerge: () => void;
  onCompare?: () => void;
  onOcr?: () => void;
  onTemplates?: () => void;
  insertPagePreset?: PageSizePreset;
  onInsertPagePreset?: (preset: PageSizePreset) => void;
  onInsertBlankPage?: (where: 'before' | 'after') => void;
  onInsertImages?: (files: File[], where: 'after') => void;
  onReplacePageFromPdf?: (file: File, pageNumber1Based: number) => void;
  onReversePages?: () => void;
  onOpenHeaderFooter?: () => void;
  ready: boolean;
  selectionCount: number;
  deletedCount: number;
}

export function ToolbarOrganizeOps({
  onRotate,
  onDuplicate,
  onRemovePages,
  onRestorePages,
  onTool,
  tool,
  onSelectAll,
  onInvertSelection,
  onMoveSelected,
  onExportSelection,
  onSplit,
  onExtract,
  onMerge,
  onCompare,
  onOcr,
  onTemplates,
  insertPagePreset = 'match',
  onInsertPagePreset,
  onInsertBlankPage,
  onInsertImages,
  onReplacePageFromPdf,
  onReversePages,
  onOpenHeaderFooter,
  ready,
  selectionCount,
  deletedCount,
}: ToolbarOrganizeOpsProps): JSX.Element {
  const t = useWords();

  return (
    <>
      <div className="toolbar__group">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Rotate counter-clockwise')}
          disabled={!ready || !onRotate}
          onClick={() => onRotate?.(-90)}
        >
          <RotateBackIcon />
          <span className="toolbar__btnlabel">-90°</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Rotate clockwise')}
          disabled={!ready || !onRotate}
          onClick={() => onRotate?.(90)}
        >
          <RotateForwardIcon />
          <span className="toolbar__btnlabel">+90°</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Duplicate page')}
          disabled={!ready || !onDuplicate}
          onClick={() => onDuplicate?.()}
        >
          <DuplicateIcon />
          <span className="toolbar__btnlabel">{t('Duplicate')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Delete selected pages')}
          disabled={!ready || !onRemovePages}
          onClick={() => onRemovePages?.()}
        >
          <DeleteIcon />
          <span className="toolbar__btnlabel">{t('Delete')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Restore deleted pages')}
          disabled={!ready || deletedCount === 0 || !onRestorePages}
          onClick={() => onRestorePages?.()}
        >
          <span>{t('Restore')}</span>
        </button>
      </div>
      <div className="toolbar__group">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Crop page')}
          aria-pressed={tool === 'crop'}
          disabled={!ready || !onTool}
          onClick={() => onTool?.(tool === 'crop' ? null : 'crop')}
        >
          <CropIcon />
          <span className="toolbar__btnlabel">{t('Crop')}</span>
        </button>
      </div>
      <div className="toolbar__group">
        {onSelectAll && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Select all pages')}
            disabled={!ready}
            onClick={onSelectAll}
          >
            <span>{t('Select all')}</span>
          </button>
        )}
        {onInvertSelection && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Invert selection')}
            disabled={!ready}
            onClick={onInvertSelection}
          >
            <span>{t('Invert')}</span>
          </button>
        )}
        {onMoveSelected && (
          <>
            <button
              type="button"
              className="btn btn--icon"
              aria-label={t('Move page up')}
              title={t('Move page up')}
              disabled={!ready}
              onClick={() => onMoveSelected('up')}
            >
              <MoveUpIcon />
            </button>
            <button
              type="button"
              className="btn btn--icon"
              aria-label={t('Move page down')}
              title={t('Move page down')}
              disabled={!ready}
              onClick={() => onMoveSelected('down')}
            >
              <MoveDownIcon />
            </button>
          </>
        )}
        {onExportSelection && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Export selection')}
            disabled={!ready || selectionCount === 0}
            onClick={onExportSelection}
          >
            <span>
              {selectionCount > 0
                ? fillWords(t, 'Export selection ({n})', { n: selectionCount })
                : t('Export selection')}
            </span>
          </button>
        )}
      </div>
      <div className="toolbar__pair">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Split document')}
          onClick={onSplit}
          disabled={!ready}
        >
          <SplitIcon />
          <span className="toolbar__btnlabel">{t('Split')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Extract pages')}
          onClick={onExtract}
          disabled={!ready}
        >
          <ExtractIcon />
          <span className="toolbar__btnlabel">{t('Extract')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Merge documents')}
          onClick={onMerge}
          disabled={!ready}
        >
          <MergeIcon />
          <span className="toolbar__btnlabel">{t('Merge')}</span>
        </button>
      </div>

      <ToolbarCompareGroup
        ready={ready}
        onCompare={onCompare}
        onOcr={onOcr}
        onTemplates={onTemplates}
      />

      {onInsertPagePreset &&
        onInsertBlankPage &&
        onInsertImages &&
        onReplacePageFromPdf &&
        onReversePages &&
        onOpenHeaderFooter && (
          <OrganizeBar
            ready={ready}
            preset={insertPagePreset}
            onPresetChange={onInsertPagePreset}
            onInsertBlank={onInsertBlankPage}
            onInsertImages={onInsertImages}
            onReplacePageFromPdf={onReplacePageFromPdf}
            onReverseOrder={onReversePages}
            onOpenHeaderFooter={onOpenHeaderFooter}
          />
        )}
    </>
  );
}
