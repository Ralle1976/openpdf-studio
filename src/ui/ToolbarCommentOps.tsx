import type { JSX } from 'react';

import type { Tool } from '../core/types';
import { NOTE_PRESETS } from '../core/palette';
import { MARKUP_INK } from '../core/palette';
import { DRAWING_STROKE_WIDTHS } from '../core/drawing';
import { MEASURE_SCALE_PRESETS } from '../core/measure';
import { fillWords } from './words';
import { useWords } from './locale';
import { MarkupToolIcon } from './ToolbarParts';
import { MARKUP_ITEMS } from './ToolbarProps';
import type { MeasureUnit } from '../core/measure';

interface ToolbarCommentOpsProps {
  onTool?: (tool: Tool | null) => void;
  tool: Tool | null;
  onNoteColor?: (color: string) => void;
  onColor?: (color: string) => void;
  onDrawStrokeWidth?: (width: number) => void;
  onMeasureConfig?: (unit: MeasureUnit, scaleRatio: number) => void;
  drawStrokeWidth?: number;
  color?: string;
  noteColor?: string;
  highlightFields?: boolean;
  onHighlightFields?: (highlight: boolean) => void;
  showFormTabOrder?: boolean;
  onToggleFormTabOrder?: (show: boolean) => void;
  onOpenSection?: (heading: string) => void;
  ready: boolean;
  measureUnit?: string;
  measureScaleRatio?: number;
}

export function ToolbarCommentOps({
  onTool,
  tool,
  onNoteColor,
  onColor,
  onDrawStrokeWidth,
  onMeasureConfig,
  drawStrokeWidth,
  color,
  noteColor,
  highlightFields,
  onHighlightFields,
  showFormTabOrder,
  onToggleFormTabOrder,
  onOpenSection,
  ready,
  measureUnit,
  measureScaleRatio,
}: ToolbarCommentOpsProps): JSX.Element {
  const t = useWords();

  return (
    <>
      {onTool && (
        <div className="toolbar__group">
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Select and pan')}
            aria-pressed={Boolean(ready && tool === null)}
            disabled={!ready}
            onClick={() => onTool(null)}
          >
            <span className="toolbar__btnlabel">{t('Select / Pan')}</span>
          </button>
        </div>
      )}
      <div className="toolbar__group">
        {MARKUP_ITEMS.map((item) => (
          <button
            key={item.kind}
            type="button"
            className="btn toolbar__btn"
            aria-label={fillWords(t, '{label} ({key})', { label: t(item.label), key: item.key })}
            aria-pressed={tool === item.kind}
            disabled={!ready || !onTool}
            onClick={() => onTool?.(tool === item.kind ? null : item.kind)}
          >
            <MarkupToolIcon kind={item.kind} />
            <span className="toolbar__btnlabel">{t(item.label)}</span>
          </button>
        ))}
      </div>
      {tool === 'note' && onNoteColor ? (
        <div className="toolbar__group toolbar__swatches" role="group" aria-label={t('Sticky note colour presets')}>
          {NOTE_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="swatch"
              style={{ '--swatch': preset.ink.color } as React.CSSProperties}
              aria-label={fillWords(t, '{label} note ink', { label: t(preset.label) })}
              title={t(preset.label)}
              aria-pressed={noteColor === preset.ink.color}
              disabled={!ready}
              onClick={() => onNoteColor(preset.ink.color)}
            />
          ))}
        </div>
      ) : (
        onColor && (
          <div className="toolbar__group toolbar__swatches" role="group" aria-label={t('Markup colour')}>
            {MARKUP_INK.map((swatch) => (
              <button
                key={swatch.color}
                type="button"
                className="swatch"
                style={{ '--swatch': swatch.color } as React.CSSProperties}
                aria-label={fillWords(t, '{name} ink', { name: t(swatch.name) })}
                title={t(swatch.name)}
                aria-pressed={color === swatch.color}
                disabled={!ready}
                onClick={() => onColor(swatch.color)}
              />
            ))}
          </div>
        )
      )}
      {onTool && (
        <div className="toolbar__group" role="group" aria-label={t('Drawing and measure tools')}>
          {(
            [
              ['draw-line', 'Line'],
              ['draw-arrow', 'Arrow'],
              ['draw-ellipse', 'Ellipse'],
              ['draw-ink', 'Freehand ink'],
              ['measure-distance', 'Measure'],
            ] as const
          ).map(([drawTool, label]) => (
            <button
              key={drawTool}
              type="button"
              className="btn toolbar__btn"
              aria-label={t(label)}
              aria-pressed={tool === drawTool}
              disabled={!ready}
              onClick={() => onTool(tool === drawTool ? null : drawTool)}
            >
              <span className="toolbar__btnlabel">{t(label)}</span>
            </button>
          ))}
          {onDrawStrokeWidth && (
            <select
              className="input toolbar__zoomselect num"
              aria-label={t('Stroke width')}
              title={t('Stroke width')}
              disabled={!ready}
              value={drawStrokeWidth}
              onChange={(event) => onDrawStrokeWidth(Number(event.target.value) || 2)}
            >
              {DRAWING_STROKE_WIDTHS.map((w) => (
                <option key={w} value={w}>
                  {w} pt
                </option>
              ))}
            </select>
          )}
          {onMeasureConfig && (
            <select
              className="input toolbar__zoomselect"
              aria-label={t('Measurement scale')}
              title={t('Measurement scale')}
              disabled={!ready}
              value={`${measureScaleRatio}:${measureUnit}`}
              onChange={(event) => {
                const [ratioRaw, unitRaw] = event.target.value.split(':');
                onMeasureConfig((unitRaw as MeasureUnit) || 'mm', Number(ratioRaw) || 1);
              }}
            >
              {MEASURE_SCALE_PRESETS.map((preset) => (
                <option key={preset.id} value={`${preset.ratio}:${preset.unit}`}>
                  {preset.label}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      <div className="toolbar__group">
        {onHighlightFields && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Highlight form fields')}
            aria-pressed={Boolean(highlightFields)}
            disabled={!ready}
            onClick={() => onHighlightFields(!highlightFields)}
          >
            <span>{t('Highlight fields')}</span>
          </button>
        )}
        {onToggleFormTabOrder && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Show tab order badges')}
            aria-pressed={Boolean(showFormTabOrder)}
            disabled={!ready}
            onClick={() => onToggleFormTabOrder(!showFormTabOrder)}
          >
            <span>{t('Tab order')}</span>
          </button>
        )}
        {onOpenSection && (
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Form fields')}
            disabled={!ready}
            onClick={() => onOpenSection('Form')}
          >
            <span>{t('Form')}</span>
          </button>
        )}
      </div>
    </>
  );
}
