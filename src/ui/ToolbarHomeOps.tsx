import type { JSX } from 'react';

import {
  ChevronDownIcon,
  ChevronUpIcon,
  CursorHandIcon,
  EditTextIcon,
  MergeIcon,
  SplitIcon,
  ExtractIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from './icons';
import {
  RotateBackIcon,
  RotateForwardIcon,
} from './railIcons';
import { useWords } from './locale';
import { ToolbarLayoutGroup } from './ToolbarLayoutGroup';
import { ToolbarCompareGroup } from './ToolbarCompareGroup';
import type { Tool } from '../core/types';
import type { ZoomMode } from '../state/types';

interface ToolbarHomeOpsProps {
  onTool?: (tool: Tool | null) => void;
  tool: Tool | null;
  onGoToPage?: (position: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoom?: (zoom: number) => void;
  onRotate?: (delta: 90 | -90) => void;
  onSplit: () => void;
  onExtract: () => void;
  onMerge: () => void;
  onCompare?: () => void;
  onOcr?: () => void;
  ready: boolean;
  zoom: number;
  zoomMode: ZoomMode;
  twoPages: boolean;
  coverPage: boolean;
  onFitWidth: () => void;
  onFitPage: () => void;
  onToggleTwoPages: () => void;
  onToggleCoverPage: () => void;
  hasLivePages: boolean;
  prevLive: number | null;
  nextLive: number | null;
  pageDraft: string;
  setPageDraft: (value: string) => void;
  commitPageJump: () => void;
  totalPages: number;
}

export function ToolbarHomeOps({
  onTool,
  tool,
  onGoToPage,
  onZoomIn,
  onZoomOut,
  onSetZoom,
  onRotate,
  onSplit,
  onExtract,
  onMerge,
  onCompare,
  onOcr,
  ready,
  zoom,
  zoomMode,
  twoPages,
  coverPage,
  onFitWidth,
  onFitPage,
  onToggleTwoPages,
  onToggleCoverPage,
  hasLivePages,
  prevLive,
  nextLive,
  pageDraft,
  setPageDraft,
  commitPageJump,
  totalPages,
}: ToolbarHomeOpsProps): JSX.Element {
  const t = useWords();

  return (
    <>
      {onTool && (
        <div className="toolbar__group">
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Select and pan')}
            title={t('Select and pan')}
            aria-pressed={Boolean(ready && tool === null)}
            disabled={!ready}
            onClick={() => onTool(null)}
          >
            <CursorHandIcon />
            <span className="toolbar__btnlabel">{t('Select / Pan')}</span>
          </button>
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Edit text')}
            title={t('Click any text on the page to edit inline')}
            aria-pressed={Boolean(ready && tool === 'edit-text')}
            disabled={!ready}
            onClick={() => onTool(tool === 'edit-text' ? null : 'edit-text')}
          >
            <EditTextIcon />
            <span className="toolbar__btnlabel">{t('Edit Text')}</span>
          </button>
        </div>
      )}

      {onGoToPage && (
        <div className="toolbar__group toolbar__nav">
          <button
            type="button"
            className="btn btn--icon"
            aria-label={t('Previous page')}
            title={t('Previous page')}
            disabled={!hasLivePages || prevLive === null}
            onClick={() => prevLive !== null && onGoToPage!(prevLive)}
          >
            <ChevronUpIcon />
          </button>
          <div className="toolbar__pagejump">
            <input
              type="text"
              inputMode="numeric"
              className="input toolbar__page-input num"
              aria-label={t('Page jump')}
              title={!hasLivePages ? t('Open a document to jump to a page') : t('Page jump')}
              disabled={!hasLivePages}
              value={hasLivePages ? pageDraft : '—'}
              onChange={(event) => setPageDraft(event.target.value)}
              onBlur={commitPageJump}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitPageJump();
                }
              }}
            />
            <span className="toolbar__pagetotal num">
              {hasLivePages ? `/ ${totalPages}` : '/ —'}
            </span>
          </div>
          <button
            type="button"
            className="btn btn--icon"
            aria-label={t('Next page')}
            title={t('Next page')}
            disabled={!hasLivePages || nextLive === null}
            onClick={() => nextLive !== null && onGoToPage!(nextLive)}
          >
            <ChevronDownIcon />
          </button>
        </div>
      )}

      <div className="toolbar__group">
        <button
          type="button"
          className="btn btn--icon"
          aria-label={t('Zoom out')}
          title={t('Zoom out')}
          onClick={onZoomOut}
          disabled={!ready || zoom <= 50}
        >
          <ZoomOutIcon />
        </button>
        {ready && (
          <span className="toolbar__zoom num" data-testid="zoom-level">
            {`${Math.round(zoom)}%`}
          </span>
        )}
        {onSetZoom && (
          <span className="toolbar__zoomwrap">
            <select
              className="input toolbar__zoomselect num"
              aria-label={t('Zoom presets')}
              title={t('Zoom presets')}
              disabled={!ready}
              value=""
              onChange={(event) => {
                const next = Number(event.target.value);
                if (Number.isFinite(next) && next > 0) onSetZoom(next);
              }}
            >
              <option value="" disabled aria-hidden="true" />
              {[50, 75, 100, 125, 150, 200].map((preset) => (
                <option key={preset} value={preset}>
                  {preset}%
                </option>
              ))}
            </select>
            <span className="toolbar__zoomcaret" aria-hidden="true">
              <ChevronDownIcon />
            </span>
          </span>
        )}
        <button
          type="button"
          className="btn btn--icon"
          aria-label={t('Zoom in')}
          title={t('Zoom in')}
          onClick={onZoomIn}
          disabled={!ready || zoom >= 200}
        >
          <ZoomInIcon />
        </button>
      </div>

      <ToolbarLayoutGroup
        ready={ready}
        zoomMode={zoomMode}
        twoPages={twoPages}
        coverPage={coverPage}
        onFitWidth={onFitWidth}
        onFitPage={onFitPage}
        onToggleTwoPages={onToggleTwoPages}
        onToggleCoverPage={onToggleCoverPage}
      />

      {onRotate && (
        <div className="toolbar__group">
          <button
            type="button"
            className="btn btn--icon"
            aria-label={t('Rotate counter-clockwise')}
            title={t('Rotate counter-clockwise')}
            disabled={!ready}
            onClick={() => onRotate(-90)}
          >
            <RotateBackIcon />
          </button>
          <button
            type="button"
            className="btn btn--icon"
            aria-label={t('Rotate clockwise')}
            title={t('Rotate clockwise')}
            disabled={!ready}
            onClick={() => onRotate(90)}
          >
            <RotateForwardIcon />
          </button>
        </div>
      )}

      <div className="toolbar__pair">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Split document')}
          title={t('Split document')}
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
          title={t('Extract pages')}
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
          title={t('Merge documents')}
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
        onTemplates={undefined}
      />
    </>
  );
}
