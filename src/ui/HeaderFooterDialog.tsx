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
  const today = new Date().toISOString().slice(0, 10);

  const insertToken = (token: string) => {
    setDraft((prev) => ({
      ...prev,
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
      <div className="dialog__panel dialog__panel--wide" ref={panel}>
        <div className="dialog__head">
          <h2 className="dialog__title">{t('Header and footer')}</h2>
          <p className="dialog__lead">
            {t('Configure six header and footer slots with dynamic page tokens baked cleanly into exported PDFs.')}
          </p>
        </div>

        <label className="exportpanel__toggle" style={{ marginBottom: 10 }}>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })}
          />
          <span>{t('Include header and footer on export')}</span>
        </label>

        <div className="dialog__group" style={{ marginBottom: 10 }}>
          <span className="label">{t('Insert token')}</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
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

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 8,
            marginBottom: 12,
          }}
        >
          {HEADER_FOOTER_SLOTS.map((slot) => (
            <label key={slot} className="inspector__field">
              <span className="label">{t(SLOT_LABELS[slot])}</span>
              <input
                className="input"
                aria-label={t(SLOT_LABELS[slot])}
                value={draft.slots[slot]}
                onFocus={() => setActiveSlot(slot)}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    slots: { ...draft.slots, [slot]: event.target.value },
                  })
                }
              />
            </label>
          ))}
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 8,
            marginBottom: 12,
          }}
        >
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
          className="dialog__preview"
          data-testid="hf-live-preview"
          style={{
            background: '#ffffff',
            color: draft.color,
            padding: 12,
            borderRadius: 6,
            border: '1px solid #cbd5e1',
            fontSize: Math.min(16, Math.max(9, draft.fontSize)),
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', minHeight: 18 }}>
            <span>{previewResolve('topLeft')}</span>
            <span>{previewResolve('topCenter')}</span>
            <span>{previewResolve('topRight')}</span>
          </div>
          <div style={{ textAlign: 'center', color: '#94a3b8', padding: '16px 0', fontSize: 11 }}>
            {t('Page preview')}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', minHeight: 18 }}>
            <span>{previewResolve('bottomLeft')}</span>
            <span>{previewResolve('bottomCenter')}</span>
            <span>{previewResolve('bottomRight')}</span>
          </div>
        </div>

        <div className="dialog__actions">
          <button
            type="button"
            className="btn"
            onClick={() =>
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
              })
            }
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
              onApply({ ...draft, enabled: true });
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
