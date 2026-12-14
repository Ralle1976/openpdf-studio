import type { CSSProperties } from 'react';

import { BURN_INK } from '../core/palette';
import { STAMP_PRESETS, defaultStampDate, stampPresetLabel } from '../core/stamps';
import {
  RedactIcon,
  SignaturePenIcon,
  SlantedTextIcon,
  StampIcon,
  TextTypeIcon,
} from './icons';
import { useLocale, useWords } from './locale';
import { fillWords } from './words';
import type { BurnKind, Tool } from '../core/types';

function ToolIcon({ kind }: { kind: BurnKind }) {
  switch (kind) {
    case 'text':
      return <TextTypeIcon />;
    case 'stamp':
      return <StampIcon />;
    case 'watermark':
      return <SlantedTextIcon />;
    case 'redaction':
      return <RedactIcon />;
  }
}

interface BurnToolsProps {
  tool: Tool | null;
  /** The text a new layer carries. */
  text: string;
  /** Optional secondary line (date or reviewer) for stamps. */
  subline?: string;
  fontSize: number;
  color: string;
  onTool: (tool: Tool | null) => void;
  onText: (text: string) => void;
  onSubline?: (subline: string) => void;
  onFontSize: (size: number) => void;
  onColor: (color: string) => void;
  onSignature: () => void;
}

const TOOLS: { kind: BurnKind; label: string; hint: string }[] = [
  { kind: 'text', label: 'Text', hint: 'Drag on the page' },
  { kind: 'stamp', label: 'Stamp', hint: 'Drag on the page' },
  // The mark of the export is the only *Watermark* of the workbench; this tool
  // writes one slanted word across a single page.
  { kind: 'watermark', label: 'Slanted text', hint: 'Click on the page' },
  { kind: 'redaction', label: 'Redact', hint: 'Drag over what to remove' },
];

/**
 * The tools that flatten ink into the page.
 *
 * The ink of these tools becomes part of the exported file, so they are kept
 * apart from the annotations, which stay editable.
 */
export function BurnTools({
  tool,
  text,
  subline = '',
  fontSize,
  color,
  onTool,
  onText,
  onSubline,
  onFontSize,
  onColor,
  onSignature,
}: BurnToolsProps) {
  const t = useWords();
  const locale = useLocale();

  return (
    <>
      <div className="tools" role="group" aria-label={t('Flatten tools')}>
        {TOOLS.map((entry) => (
          <button
            key={entry.kind}
            type="button"
            className="btn tools__btn"
            aria-label={fillWords(t, '{label} ({hint})', { label: t(entry.label), hint: t(entry.hint) })}
            aria-pressed={tool === entry.kind}
            onClick={() => onTool(tool === entry.kind ? null : entry.kind)}
          >
            <ToolIcon kind={entry.kind} />
            <span className="tools__label">{t(entry.label)}</span>
          </button>
        ))}
        <button
          type="button"
          className="btn tools__btn"
          aria-label={t('Signature (draw or type)')}
          onClick={onSignature}
        >
          <SignaturePenIcon />
          <span className="tools__label">{t('Sign')}</span>
        </button>
      </div>

      <div className="burntools">
        <label className="inspector__field">
          {/* The words of the layer. "Ink" named them, but read as the name of
           * the colours that stand beside the field. */}
          <span className="label">{t('Text')}</span>
          <input
            className="input"
            aria-label={t('Text of the burned layer')}
            value={text}
            onChange={(event) => onText(event.target.value)}
          />
        </label>

        <label className="inspector__field">
          <span className="label">{t('Size (pt)')}</span>
          <input
            type="number"
            className="input"
            aria-label={t('Font size in points')}
            min={6}
            max={144}
            value={fontSize}
            onChange={(event) => onFontSize(Number(event.target.value) || 12)}
          />
        </label>
      </div>

      <div className="swatches" role="group" aria-label={t('Ink colour')}>
        {BURN_INK.map((swatch) => (
          <button
            key={swatch.color}
            type="button"
            className="swatch"
            style={{ '--swatch': swatch.color } as CSSProperties}
            aria-label={fillWords(t, '{name} ink', { name: t(swatch.name) })}
            aria-pressed={color === swatch.color}
            onClick={() => onColor(swatch.color)}
          />
        ))}
      </div>

      {tool === 'stamp' && (
        <div className="stamppresets" data-testid="stamp-presets">
          <span className="label">{t('Stamp presets')}</span>
          <div className="stamppresets__grid" role="group" aria-label={t('Stamp presets')}>
            {STAMP_PRESETS.map((preset) => {
              const label = stampPresetLabel(preset, locale);
              const active =
                text.trim().toUpperCase() === label &&
                color.toLowerCase() === preset.color.toLowerCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`btn stamppresets__btn${active ? ' btn--active' : ''}`}
                  aria-pressed={active}
                  onClick={() => {
                    onText(label);
                    onColor(preset.color);
                    if (onSubline && !subline.trim()) onSubline(defaultStampDate());
                  }}
                >
                  <span
                    className="stamppresets__dot"
                    style={{ background: preset.color }}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          {onSubline && (
            <div className="stamppresets__subrow">
              <label className="inspector__field">
                <span className="label">{t('Stamp subline')}</span>
                <input
                  className="input"
                  aria-label={t('Stamp subline')}
                  placeholder="YYYY-MM-DD"
                  value={subline}
                  onChange={(event) => onSubline(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="btn stamppresets__datebtn"
                aria-label={t('Insert today date')}
                onClick={() => onSubline(defaultStampDate())}
              >
                {t('Today')}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
