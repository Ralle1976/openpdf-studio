import { useState } from 'react';

import type { Rect, Tool } from '../core/types';
import { InspectorGroup } from './InspectorGroup';
import { useWords } from './locale';
import { fillWords } from './words';

interface InspectorPageProps {
  /** The size of the active page in points, `undefined` when it is unknown. */
  size: { width: number; height: number } | undefined;
  /** The name of the paper format, `null` when the size fits no format. */
  format: string | null;
  /** The part of the active page the written file keeps; null keeps the whole sheet. */
  crop: Rect | null;
  /** The tool the canvas has armed. */
  tool: Tool | null;
  onTool: (tool: Tool | null) => void;
  /** Turns the page by a quarter turn. */
  onRotate: (delta: 90 | -90) => void;
  onDuplicate: () => void;
  onRemovePages: () => void;
  onRestorePages: () => void;
  /** Takes the crop off the active page. */
  onResetCrop: () => void;
  /** The pages that are deleted; `Restore` is on while there is one. */
  deletedCount: number;
  /** Exports the pages of the expression, e.g. `1-3, 5`. */
  onExportRange: (expression: string) => void;
}

/**
 * The page: its geometry, the operations on it and the export of a range of
 * pages.
 */
export function InspectorPage({
  size,
  format,
  crop,
  tool,
  onTool,
  onRotate,
  onDuplicate,
  onRemovePages,
  onRestorePages,
  onResetCrop,
  deletedCount,
  onExportRange,
}: InspectorPageProps) {
  const t = useWords();
  const [range, setRange] = useState('');

  return (
    <InspectorGroup label="Page" open>
      <p className="inspector__note num">
        {size ? `${Math.round(size.width)} × ${Math.round(size.height)} pt` : t('unknown size')}
        {format ? ` · ${format}` : ''}
      </p>
      <div className="inspector__row">
        <button type="button" className="btn" aria-label={t('Rotate counter-clockwise')} onClick={() => onRotate(-90)}>
          ⟲ 90°
        </button>
        <button type="button" className="btn" aria-label={t('Rotate clockwise')} onClick={() => onRotate(90)}>
          ⟳ 90°
        </button>
        <button type="button" className="btn" aria-label={t('Duplicate page')} onClick={onDuplicate}>
          {t('Duplicate')}
        </button>
      </div>
      <div className="inspector__row">
        <button type="button" className="btn" aria-label={t('Delete selected pages')} onClick={onRemovePages}>
          {t('Delete pages')}
        </button>
        {/* A button that is on while nothing is deleted reads as the equal of
         * "Delete pages" beside it, and does nothing. */}
        <button
          type="button"
          className="btn"
          aria-label={t('Restore deleted pages')}
          disabled={deletedCount === 0}
          onClick={onRestorePages}
        >
          {t('Restore')}
        </button>
      </div>

      <div className="inspector__row">
        <button
          type="button"
          className="btn"
          aria-pressed={tool === 'crop'}
          aria-label={t('Crop page')}
          onClick={() => onTool(tool === 'crop' ? null : 'crop')}
        >
          {t('Crop')}
        </button>
        <button
          type="button"
          className="btn"
          aria-label={t('Reset crop')}
          disabled={!crop}
          onClick={onResetCrop}
        >
          {t('Reset crop')}
        </button>
      </div>
      {crop ? (
        <>
          <p className="inspector__note num">
            {fillWords(t, 'Cropped to {width} × {height} pt', {
              width: Math.round(crop.width),
              height: Math.round(crop.height),
            })}
          </p>
          {/* A crop is a view of the page, not a cut: a user who takes it for
           * a redaction would leave words in the file they meant to be gone. */}
          <p className="inspector__note">
            {t('What lies outside the crop stays in the file — redact it to take it out.')}
          </p>
        </>
      ) : (
        <p className="inspector__note">{t('Drag on the page to keep the part the file carries.')}</p>
      )}

      <label className="inspector__field">
        <span className="label">{t('Export pages')}</span>
        <input
          className="input"
          aria-label={t('Pages to export')}
          placeholder="1-3, 5"
          value={range}
          onChange={(event) => setRange(event.target.value)}
        />
      </label>
      <button
        type="button"
        className="btn"
        aria-label={t('Export the listed pages')}
        disabled={range.trim().length === 0}
        onClick={() => {
          onExportRange(range);
          setRange('');
        }}
      >
        {t('Export pages')}
      </button>
    </InspectorGroup>
  );
}
