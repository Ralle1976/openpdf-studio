/**
 * 6-Slot Header & Footer Editor Dialog (Top L/C/R, Bottom L/C/R) with one-click
 * token chips, font/margin/range controls, and live page preview (Wave P4).
 */
import { useRef, useState } from 'react';

import {
  DEFAULT_HEADER_FOOTER,
  HEADER_FOOTER_SLOTS,
  HEADER_FOOTER_TOKENS,
  resolveHeaderFooterTokens,
} from '../core/headerFooter';
import type { HeaderFooterConfig, HeaderFooterSlot } from '../core/headerFooter';
import { useWords } from './locale';
import { useDialogFocus } from './useDialogFocus';
import { useEscapeToClose } from './useEscapeToClose';

interface HeaderFooterDialogProps {
  config: HeaderFooterConfig;
  filename: string;
  pageCount: number;
  onApply: (config: HeaderFooterConfig) => void;
  onClose: () => void;
}

const SLOT_LABELS: Record<HeaderFooterSlot, string> = {
  topLeft: 'Top left',
  topCenter: 'Top center',
  topRight: 'Top right',
  bottomLeft: 'Bottom left',
  bottomCenter: 'Bottom center',
  bottomRight: 'Bottom right',
};

export function HeaderFooterDialog({
  config,
  filename,
  pageCount,
  onApply,
  onClose,
}: HeaderFooterDialogProps) {
  const t = useWords();
  const panel = useRef<HTMLDivElement>(null);
  useEscapeToClose(onClose);
  useDialogFocus(panel);

  const [draft, setDraft] = useState<HeaderFooterConfig>(() => ({
    ...config,
    slots: { ...config.slots },
  }));
  const [activeSlot, setActiveSlot] = useState<HeaderFooterSlot>('bottomRight');
  const explicitlyDisabled = useRef(false);
  const today = new Date().toISOString().slice(0, 10);

  const insertToken = (token: string) => {
    setDraft((prev) => ({
      ...prev,
      enabled: prev.enabled || !explicitlyDisabled.current,
      slots: {
        ...prev.slots,
        [activeSlot]: `${prev.slots[activeSlot]}${prev.slots[activeSlot] ? ' ' : ''}${token}`,
      },
    }));
  };

  const previewResolve = (slot: HeaderFooterSlot) =>
    resolveHeaderFooterTokens(draft.slots[slot], {
      page: 1,
      total: Math.max(1, pageCount),
      date: today,
      filename,
    });

  return (
    <div className="dialog" role="dialog" aria-modal="true" aria-label={t('Header and footer')}>
      <div className="dialog__panel dialog__panel--wide dialog__panel--sheet" ref={panel}>
        <div className="dialog__head">
          <div className="compare__headrow">
            <div>
              <h2 className="dialog__title">{t('Header and footer')}</h2>
              <p className="dialog__lead">
                {t('Configure six header and footer slots with dynamic page tokens baked cleanly into exported PDFs.')}
              </p>
            </div>
            <button type="button" className="btn" aria-label={t('Close dialog')} onClick={onClose}>
              {t('Close')}
            </button>
          </div>
        </div>

        <div className="dialog__scroll">
          <label className="exportpanel__toggle hf__toggle">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(event) => {
                explicitlyDisabled.current = !event.target.checked;
                setDraft({ ...draft, enabled: event.target.checked });
              }}
            />
            <span>{t('Include header and footer on export')}</span>
          </label>

          <div className="dialog__group hf__group">
            <span className="label">{t('Insert token')}</span>
            <div className="hf__tokens">
              {HEADER_FOOTER_TOKENS.map((token) => (
                <button
                  key={token}
                  type="button"
                  className="btn"
                  onClick={() => insertToken(token)}
                >
                  {token}
                </button>
              ))}
            </div>
          </div>

          <div className="hf__slots">
            {HEADER_FOOTER_SLOTS.map((slot) => (
              <label key={slot} className="inspector__field">
                <span className="label">{t(SLOT_LABELS[slot])}</span>
                <input
                  className="input"
                  aria-label={t(SLOT_LABELS[slot])}
                  value={draft.slots[slot]}
                  onFocus={() => setActiveSlot(slot)}
                  onChange={(event) => {
                    const value = event.target.value;
                    setDraft({
                      ...draft,
                      enabled: draft.enabled || (value.trim().length > 0 && !explicitlyDisabled.current),
                      slots: { ...draft.slots, [slot]: value },
                    });
                  }}
                />
              </label>
            ))}
          </div>

          <div className="hf__settings">
            <label className="inspector__field">
              <span className="label">{t('Font size (pt)')}</span>
              <input
                type="number"
                min={6}
                max={36}
                className="input num"
                value={draft.fontSize}
                onChange={(event) =>
                  setDraft({ ...draft, fontSize: Number(event.target.value) || 10 })
                }
              />
            </label>
            <label className="inspector__field">
              <span className="label">{t('Text colour')}</span>
              <input
                type="color"
                className="input"
                value={draft.color}
                onChange={(event) => setDraft({ ...draft, color: event.target.value })}
              />
            </label>
            <label className="inspector__field">
              <span className="label">{t('Horizontal margin (pt)')}</span>
              <input
                type="number"
                min={8}
                max={180}
                className="input num"
                value={draft.marginX}
                onChange={(event) =>
                  setDraft({ ...draft, marginX: Number(event.target.value) || 36 })
                }
              />
            </label>
            <label className="inspector__field">
              <span className="label">{t('Page range (all or e.g. 1-3)')}</span>
              <input
                className="input"
                value={draft.pageRange}
                onChange={(event) => setDraft({ ...draft, pageRange: event.target.value })}
              />
            </label>
          </div>

          <div
            className="dialog__preview hf__preview"
            data-testid="hf-live-preview"
            style={{
              color: draft.color,
              fontSize: Math.min(16, Math.max(9, draft.fontSize)),
            }}
          >
            <div className="hf__preview-row">
              <span>{previewResolve('topLeft')}</span>
              <span>{previewResolve('topCenter')}</span>
              <span>{previewResolve('topRight')}</span>
            </div>
            <div className="hf__preview-body">
              {t('Page preview')}
            </div>
            <div className="hf__preview-row">
              <span>{previewResolve('bottomLeft')}</span>
              <span>{previewResolve('bottomCenter')}</span>
              <span>{previewResolve('bottomRight')}</span>
            </div>
          </div>
        </div>

        <div className="dialog__actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              explicitlyDisabled.current = true;
              setDraft({
                ...DEFAULT_HEADER_FOOTER,
                slots: {
                  topLeft: '',
                  topCenter: '',
                  topRight: '',
                  bottomLeft: '',
                  bottomCenter: '',
                  bottomRight: '',
                },
                enabled: false,
              });
            }}
          >
            {t('Clear all slots')}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              onApply({ ...draft });
              onClose();
            }}
          >
            {t('Apply header and footer')}
          </button>
        </div>
      </div>
    </div>
  );
}
