import { useEffect, useRef, useState, type JSX } from 'react';

import {
  CheckboxFieldIcon,
  ChevronDownIcon,
  CursorHandIcon,
  DropdownFieldIcon,
  InitialsIcon,
  RadioFieldIcon,
  SigFieldIcon,
  SignaturePenIcon,
  TextFieldIcon,
  VaultListIcon,
} from './icons';
import {
  VaultThumb,
  BurnToolIcon,
  QuickMarkIcon,
} from './ToolbarParts';
import { fillWords } from './words';
import { useLocale, useWords } from './locale';
import { defaultStampDate, stampPresetLabel, STAMP_PRESETS } from '../core/stamps';
import { useSignatureVault } from '../state/signatureVaultStore';
import type { SignatureVaultStore } from '../state/signatureVaultStore';
import type { SignatureDraft } from '../state/types';
import { QUICK_MARK_ITEMS, BURN_ITEMS } from './ToolbarProps';
import type { Tool } from '../core/types';
import { savedSignatureToPayload } from '../core/signatureVault';

interface ToolbarSignOpsProps {
  onTool?: (tool: Tool | null) => void;
  tool: Tool | null;
  onSignature?: () => void;
  onInitials?: () => void;
  onPlaceSavedSignature?: (draft: SignatureDraft) => void;
  vaultStore?: SignatureVaultStore;
  onSelectStampPreset?: (text: string, color: string, subline: string) => void;
  highlightFields?: boolean;
  onHighlightFields?: (highlight: boolean) => void;
  showFormTabOrder?: boolean;
  onToggleFormTabOrder?: (show: boolean) => void;
  onOpenSection?: (heading: string) => void;
  ready: boolean;
}

export function ToolbarSignOps({
  onTool,
  tool,
  onSignature,
  onInitials,
  onPlaceSavedSignature,
  vaultStore,
  onSelectStampPreset,
  highlightFields,
  onHighlightFields,
  showFormTabOrder,
  onToggleFormTabOrder,
  onOpenSection,
  ready,
}: ToolbarSignOpsProps): JSX.Element {
  const t = useWords();
  const locale = useLocale();
  const vault = useSignatureVault(vaultStore);
  const [vaultOpen, setVaultOpen] = useState(false);
  const vaultWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!vaultOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (vaultWrapRef.current && !vaultWrapRef.current.contains(event.target as Node)) {
        setVaultOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setVaultOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [vaultOpen]);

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
            <CursorHandIcon />
            <span className="toolbar__btnlabel">{t('Select / Pan')}</span>
          </button>
        </div>
      )}
      <div className="toolbar__group">
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Signature (draw or type)')}
          disabled={!ready || !onSignature}
          onClick={() => onSignature?.()}
        >
          <SignaturePenIcon />
          <span className="toolbar__btnlabel">{t('Sign')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={t('Create initials')}
          disabled={!ready || (!onInitials && !onSignature)}
          onClick={() => (onInitials ? onInitials() : onSignature?.())}
        >
          <InitialsIcon />
          <span className="toolbar__btnlabel">{t('Initials')}</span>
        </button>
        <div className="toolbar__vaultwrap" ref={vaultWrapRef}>
          <button
            type="button"
            className="btn toolbar__btn"
            aria-label={t('Saved signatures')}
            aria-expanded={vaultOpen}
            aria-haspopup="true"
            disabled={!ready}
            onClick={() => setVaultOpen((open) => !open)}
          >
            <VaultListIcon />
            <span className="toolbar__btnlabel">{t('Saved signatures')}</span>
            {vault.items.length > 0 && (
              <span className="toolbar__vaultcount num">{vault.items.length}</span>
            )}
            <ChevronDownIcon />
          </button>
          {vaultOpen && ready && (
            <div
              className="toolbar__popover"
              role="region"
              aria-label={t('Saved signatures')}
            >
              {vault.items.length === 0 ? (
                <div className="toolbar__vaultempty">
                  <p>{t('No saved signatures yet.')}</p>
                  {onSignature && (
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={() => {
                        setVaultOpen(false);
                        onSignature();
                      }}
                    >
                      {t('Create signature')}
                    </button>
                  )}
                </div>
              ) : (
                <ul className="toolbar__vaultlist">
                  {vault.items.map((item) => (
                    <li key={item.id} className="toolbar__vaultrow">
                      <button
                        type="button"
                        className="toolbar__vaultuse"
                        aria-label={fillWords(t, 'Place saved {name}', { name: item.name })}
                        onClick={() => {
                          onPlaceSavedSignature?.(savedSignatureToPayload(item));
                          setVaultOpen(false);
                        }}
                      >
                        <span className="toolbar__vaultthumb">
                          <VaultThumb item={item} />
                        </span>
                        <span className="toolbar__vaultmeta">
                          <span className="toolbar__vaultname">{item.name}</span>
                          <span className="toolbar__vaultkind">
                            {t(item.kind === 'initials' ? 'Initials' : 'Signature')}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn--danger toolbar__vaultdel"
                        aria-label={fillWords(t, 'Delete saved {name}', { name: item.name })}
                        onClick={() => vaultStore!.remove(item.id)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        {vault.items.length > 0 && !vaultOpen && (
          <div className="toolbar__sigstrip" role="group" aria-label={t('Saved signatures')}>
            {vault.items.slice(0, 3).map((item) => (
              <span key={item.id} className="toolbar__sigpair">
                <button
                  type="button"
                  className="btn toolbar__sigchip"
                  aria-label={fillWords(t, 'Place saved {name}', { name: item.name })}
                  disabled={!ready}
                  onClick={() => onPlaceSavedSignature?.(savedSignatureToPayload(item))}
                >
                  <span className="toolbar__sigchiplabel">{item.name}</span>
                </button>
                <button
                  type="button"
                  className="btn btn--danger toolbar__sigchipdel"
                  aria-label={fillWords(t, 'Delete saved {name}', { name: item.name })}
                  disabled={!ready}
                  onClick={() => vaultStore!.remove(item.id)}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      {onTool && (
        <div className="toolbar__group" role="group" aria-label={t('Quick marks')}>
          {QUICK_MARK_ITEMS.map((item) => (
            <button
              key={item.tool}
              type="button"
              className="btn toolbar__btn"
              aria-label={t(item.label)}
              aria-pressed={tool === item.tool}
              disabled={!ready}
              onClick={() => onTool(tool === item.tool ? null : item.tool)}
            >
              <QuickMarkIcon tool={item.tool} />
              <span className="toolbar__btnlabel">{t(item.label)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="toolbar__group">
        {BURN_ITEMS.map((item) => (
          <button
            key={item.kind}
            type="button"
            className="btn toolbar__btn"
            aria-label={fillWords(t, '{label} ({hint})', { label: t(item.label), hint: t(item.hint) })}
            aria-pressed={tool === item.kind}
            disabled={!ready || !onTool}
            onClick={() => onTool?.(tool === item.kind ? null : item.kind)}
          >
            <BurnToolIcon kind={item.kind} />
            <span className="toolbar__btnlabel">{t(item.label)}</span>
          </button>
        ))}
      </div>
      {onSelectStampPreset && (
        <div className="toolbar__group" role="group" aria-label={t('Stamp presets')}>
          {STAMP_PRESETS.map((preset) => {
            const label = stampPresetLabel(preset, locale);
            const glyph =
              preset.id === 'approved'
                ? '✓'
                : preset.id === 'available'
                  ? '●'
                  : preset.id === 'draft'
                    ? '✎'
                    : preset.id === 'confidential'
                      ? '■'
                      : '!';
            return (
              <button
                key={preset.id}
                type="button"
                className="btn toolbar__btn"
                aria-label={fillWords(t, 'Stamp {label}', { label })}
                disabled={!ready}
                onClick={() => onSelectStampPreset(label, preset.color, defaultStampDate())}
              >
                <span
                  className="stamppresets__dot"
                  style={{ background: preset.color }}
                  aria-hidden="true"
                />
                <span className="stamppresets__glyph" aria-hidden="true">
                  {glyph}
                </span>
                <span className="stamppresets__label">{label}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="toolbar__group" role="group" aria-label={t('Create fields')}>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={fillWords(t, '{label} ({hint})', {
            label: t('Text field'),
            hint: t('Drag on the page'),
          })}
          aria-pressed={tool === 'text-field'}
          disabled={!ready || !onTool}
          onClick={() => onTool?.(tool === 'text-field' ? null : 'text-field')}
        >
          <TextFieldIcon />
          <span className="toolbar__btnlabel">{t('Text field')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={fillWords(t, '{label} ({hint})', {
            label: t('Checkbox'),
            hint: t('Drag on the page'),
          })}
          aria-pressed={tool === 'checkbox-field'}
          disabled={!ready || !onTool}
          onClick={() => onTool?.(tool === 'checkbox-field' ? null : 'checkbox-field')}
        >
          <CheckboxFieldIcon />
          <span className="toolbar__btnlabel">{t('Checkbox')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={fillWords(t, '{label} ({hint})', {
            label: t('Dropdown'),
            hint: t('Drag on the page'),
          })}
          aria-pressed={tool === 'dropdown-field'}
          disabled={!ready || !onTool}
          onClick={() => onTool?.(tool === 'dropdown-field' ? null : 'dropdown-field')}
        >
          <DropdownFieldIcon />
          <span className="toolbar__btnlabel">{t('Dropdown')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={fillWords(t, '{label} ({hint})', {
            label: t('Radio group'),
            hint: t('Drag on the page'),
          })}
          aria-pressed={tool === 'radio-group'}
          disabled={!ready || !onTool}
          onClick={() => onTool?.(tool === 'radio-group' ? null : 'radio-group')}
        >
          <RadioFieldIcon />
          <span className="toolbar__btnlabel">{t('Radio group')}</span>
        </button>
        <button
          type="button"
          className="btn toolbar__btn"
          aria-label={fillWords(t, '{label} ({hint})', {
            label: t('Signature field'),
            hint: t('Drag on the page'),
          })}
          aria-pressed={tool === 'signature-field'}
          disabled={!ready || !onTool}
          onClick={() => onTool?.(tool === 'signature-field' ? null : 'signature-field')}
        >
          <SigFieldIcon />
          <span className="toolbar__btnlabel">{t('Signature field')}</span>
        </button>
      </div>
      {(onHighlightFields || onToggleFormTabOrder || onOpenSection) && (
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
      )}
    </>
  );
}
