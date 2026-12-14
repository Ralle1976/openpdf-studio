import type { JSX } from 'react';

import { parseRange } from '../core/range';
import type { WatermarkConfig, WatermarkScope } from '../core/watermark';
import { NumberField } from './NumberField';
import { WatermarkPreview } from './WatermarkPreview';
import { useWords } from './locale';
import { fillWords } from './words';

export interface WatermarkPanelProps {
  config: WatermarkConfig;
  enabled: boolean;
  /** The number of pages the document holds; the range is read against them. */
  pageCount?: number;
  onConfig: (config: Partial<WatermarkConfig>) => void;
  onEnabled: (enabled: boolean) => void;
}

const SCOPES: readonly { value: WatermarkScope; label: string }[] = [
  { value: 'all', label: 'All pages' },
  { value: 'range', label: 'Page range' },
  { value: 'even', label: 'Even pages' },
  { value: 'odd', label: 'Odd pages' },
];

/**
 * The watermark of the export.
 *
 * The mark belongs to the export, not to a single page of the document: it can
 * cover every page, a range of them or only the even and the odd ones.
 */
export function WatermarkPanel({
  config,
  enabled,
  pageCount = 0,
  onConfig,
  onEnabled,
}: WatermarkPanelProps): JSX.Element {
  const t = useWords();
  const range = config.scope === 'range' ? parseRange(config.range, pageCount) : null;

  return (
    <section className="watermarkpanel" aria-label={t('Watermark on export')}>
      <label className="watermarkpanel__toggle">
        <input
          type="checkbox"
          aria-label={t('Watermark the exported pages')}
          checked={enabled}
          onChange={(event) => onEnabled(event.target.checked)}
        />
        <span>{t('Watermark the exported pages')}</span>
      </label>

      {enabled && (
        <div className="watermarkpanel__settings">
          <WatermarkPreview config={config} />

          <label className="watermarkpanel__field">
            <span className="label">{t('Text')}</span>
            <input
              className="input"
              aria-label={t('Watermark text')}
              title={t('Watermark text')}
              value={config.text}
              onChange={(event) => onConfig({ text: event.target.value })}
            />
          </label>

          <NumberField
            className="watermarkpanel__field"
            label={t('Size (pt)')}
            ariaLabel={t('Watermark size')}
            value={config.fontSize}
            min={8}
            max={200}
            onChange={(fontSize) => onConfig({ fontSize })}
          />

          <NumberField
            className="watermarkpanel__field"
            label={t('Opacity (0–1)')}
            ariaLabel={t('Watermark opacity')}
            value={config.opacity}
            min={0}
            max={1}
            onChange={(opacity) => onConfig({ opacity })}
          />

          <NumberField
            className="watermarkpanel__field"
            label={t('Angle (°)')}
            ariaLabel={t('Watermark angle')}
            value={config.angle}
            min={-180}
            max={180}
            onChange={(angle) => onConfig({ angle })}
          />

          <label className="watermarkpanel__field">
            <span className="label">{t('Colour')}</span>
            <input
              type="color"
              className="watermarkpanel__colour"
              aria-label={t('Watermark colour')}
              title={t('Watermark colour')}
              value={config.color}
              onChange={(event) => onConfig({ color: event.target.value })}
            />
          </label>

          <div
            className="watermarkpanel__scope"
            role="group"
            aria-label={t('Pages that carry the watermark')}
          >
            <span className="label">{t('Pages')}</span>
            {SCOPES.map((scope) => (
              <label key={scope.value} className="watermarkpanel__radio">
                <input
                  type="radio"
                  name="watermark-scope"
                  checked={config.scope === scope.value}
                  onChange={() => onConfig({ scope: scope.value })}
                />
                <span>{t(scope.label)}</span>
              </label>
            ))}
          </div>

          {config.scope === 'range' && (
            <label className="watermarkpanel__field">
              <span className="label">{t('Page range')}</span>
              <input
                className="input"
                aria-label={t('Watermark page range')}
                title={t('Watermark page range')}
                placeholder="1-3, 5"
                value={config.range}
                onChange={(event) => onConfig({ range: event.target.value })}
              />
            </label>
          )}

          {range?.error && (
            <p className="watermarkpanel__error" role="alert">
              {range.error === 'range-reversed' ? t('The page list must ascend') : t('Not a page number')}
            </p>
          )}

          {/* A range that names no page would drop the mark silently, so the
              panel says so instead of counting nothing. */}
          {range && !range.error && range.pages.length === 0 && pageCount > 0 && (
            <p className="watermarkpanel__error" role="alert">
              {t('The page list names no page')}
            </p>
          )}

          {range && !range.error && range.pages.length > 0 && (
            <p className="watermarkpanel__count num">
              {fillWords(t, range.pages.length === 1 ? 'One page carries the mark.' : '{n} pages carry the mark.', { n: range.pages.length })}
            </p>
          )}

          <p className="watermarkpanel__note">
            {t(
              'The mark is burned into the exported pages and cannot be taken out afterwards. The even and the odd pages count the pages of the exported file, not the pages of the source.',
            )}
          </p>
        </div>
      )}
    </section>
  );
}
