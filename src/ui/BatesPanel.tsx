import type { JSX } from 'react';

import type { BatesConfig, BatesPosition } from '../core/bates';
import { batesLabel, DEFAULT_BATES } from '../core/bates';
import type { BatesScope } from '../state/types';
import { NumberField } from './NumberField';
import { useWords } from './locale';

export interface BatesPanelProps {
  config: BatesConfig;
  enabled: boolean;
  scope: BatesScope;
  onConfig: (config: Partial<BatesConfig>) => void;
  onEnabled: (enabled: boolean) => void;
  onScope: (scope: BatesScope) => void;
}

const POSITIONS: readonly { value: BatesPosition; label: string }[] = [
  { value: 'top-left', label: 'Top left' },
  { value: 'top-center', label: 'Top center' },
  { value: 'top-right', label: 'Top right' },
  { value: 'bottom-left', label: 'Bottom left' },
  { value: 'bottom-center', label: 'Bottom center' },
  { value: 'bottom-right', label: 'Bottom right' },
];

function positionOf(value: string): BatesPosition {
  const match = POSITIONS.find((entry) => entry.value === value);
  return match ? match.value : DEFAULT_BATES.position;
}

/**
 * The Bates stamp of the export.
 *
 * The panel shows the first stamp of the run, so the user sees what the
 * numbers will look like before the file is written.
 */
export function BatesPanel({
  config,
  enabled,
  scope,
  onConfig,
  onEnabled,
  onScope,
}: BatesPanelProps): JSX.Element {
  const t = useWords();

  return (
    <section className="batespanel" aria-label={t('Bates numbering')}>
      <label className="batespanel__toggle">
        <input
          type="checkbox"
          aria-label={t('Stamp pages with a Bates number')}
          checked={enabled}
          onChange={(event) => onEnabled(event.target.checked)}
        />
        <span>{t('Stamp pages with a Bates number')}</span>
      </label>

      {enabled && (
        <div className="batespanel__settings">
          <label className="batespanel__field">
            <span className="label">{t('Prefix')}</span>
            <input
              className="input"
              aria-label={t('Bates prefix')}
              title={t('Bates prefix')}
              value={config.prefix}
              onChange={(event) => onConfig({ prefix: event.target.value })}
            />
          </label>

          <NumberField
            className="batespanel__field"
            label={t('Start number')}
            ariaLabel={t('Bates start number')}
            value={config.start}
            min={0}
            max={999999999}
            onChange={(start) => onConfig({ start })}
          />

          <NumberField
            className="batespanel__field"
            label={t('Digits')}
            ariaLabel={t('Bates digits')}
            value={config.digits}
            min={1}
            max={12}
            onChange={(digits) => onConfig({ digits })}
          />

          <label className="batespanel__field">
            <span className="label">{t('Position')}</span>
            <select
              className="input"
              aria-label={t('Bates position')}
              title={t('Bates position')}
              value={config.position}
              onChange={(event) => onConfig({ position: positionOf(event.target.value) })}
            >
              {POSITIONS.map((entry) => (
                <option key={entry.value} value={entry.value}>
                  {t(entry.label)}
                </option>
              ))}
            </select>
          </label>

          <label className="batespanel__field">
            <span className="label">{t('Footer text')}</span>
            <input
              className="input"
              aria-label={t('Bates footer text')}
              title={t('Bates footer text')}
              value={config.footer}
              onChange={(event) => onConfig({ footer: event.target.value })}
            />
          </label>

          <p className="batespanel__preview">
            <span className="label">{t('First stamp')}</span>
            <span className="num">{batesLabel(config, 0)}</span>
          </p>

          <div className="batespanel__scope" role="group" aria-label={t('Pages that carry a stamp')}>
            <span className="label">{t('Pages')}</span>
            <label className="batespanel__radio">
              <input
                type="radio"
                name="bates-scope"
                aria-label={t('Stamp all pages')}
                checked={scope === 'all'}
                onChange={() => onScope('all')}
              />
              <span>{t('All pages')}</span>
            </label>
            <label className="batespanel__radio">
              <input
                type="radio"
                name="bates-scope"
                aria-label={t('Stamp selected pages')}
                checked={scope === 'selection'}
                onChange={() => onScope('selection')}
              />
              <span>{t('Selected pages')}</span>
            </label>
          </div>

          <p className="batespanel__note">
            {t('The numbers run over the stamped pages in the order of the export.')}
          </p>
        </div>
      )}
    </section>
  );
}
