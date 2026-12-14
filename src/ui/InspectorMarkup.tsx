import type { CSSProperties } from 'react';

import { MARKUP_INK, NOTE_INK, NOTE_PRESETS } from '../core/palette';
import type { Markup, MarkupKind, Tool } from '../core/types';
import type { MarkupEntry } from '../state/selectors';
import {
  BoxShapeIcon,
  HighlightIcon,
  StickyNoteIcon,
  StrikeoutIcon,
  UnderlineIcon,
} from './icons';
import { MARKUP_TOOLS } from './inspectorTools';
import { InspectorGroup } from './InspectorGroup';
import { useWords } from './locale';
import { fillWords } from './words';

function ToolIcon({ kind }: { kind: MarkupKind }) {
  switch (kind) {
    case 'highlight':
      return <HighlightIcon />;
    case 'underline':
      return <UnderlineIcon />;
    case 'strikeout':
      return <StrikeoutIcon />;
    case 'box':
      return <BoxShapeIcon />;
    case 'note':
      return <StickyNoteIcon />;
  }
}

interface InspectorMarkupToolsProps {
  /** The tool that is armed, `null` when no tool is armed. */
  tool: Tool | null;
  /** The ink of the next markup. */
  color: string;
  /** The colour carried by newly placed sticky notes. */
  noteColor?: string;
  onTool: (tool: Tool | null) => void;
  onColor: (color: string) => void;
  onNoteColor?: (color: string) => void;
}

/**
 * The annotation tools and the ink they write with.
 */
export function InspectorMarkupTools({
  tool,
  color,
  noteColor = NOTE_INK.color,
  onTool,
  onColor,
  onNoteColor,
}: InspectorMarkupToolsProps) {
  const t = useWords();

  return (
    <InspectorGroup label="Markup" open>
      <div className="tools" role="group" aria-label={t('Markup tools')}>
        {MARKUP_TOOLS.map((markupTool) => (
          <button
            key={markupTool.kind}
            type="button"
            className="btn tools__btn"
            aria-label={fillWords(t, '{label} ({key})', { label: t(markupTool.label), key: markupTool.key })}
            aria-pressed={tool === markupTool.kind}
            onClick={() => onTool(tool === markupTool.kind ? null : markupTool.kind)}
          >
            <ToolIcon kind={markupTool.kind} />
            <span className="tools__label">{t(markupTool.label)}</span>
          </button>
        ))}
      </div>

      <div className="swatches" role="group" aria-label={t('Markup colour')}>
        {MARKUP_INK.map((swatch) => (
          <button
            key={swatch.color}
            type="button"
            className="swatch"
            style={{ '--swatch': swatch.color } as CSSProperties}
            aria-label={`${swatch.name} ink`}
            aria-pressed={color === swatch.color}
            onClick={() => onColor(swatch.color)}
          />
        ))}
      </div>

      {tool === 'note' && (
        <div className="inspector__notepresets">
          <span className="label">{t('Note colour preset')}</span>
          <div className="swatches" role="group" aria-label={t('Sticky note colour presets')}>
            {NOTE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="swatch"
                style={{ '--swatch': preset.ink.color } as CSSProperties}
                aria-label={fillWords(t, '{label} note ink', { label: t(preset.label) })}
                title={t(preset.label)}
                aria-pressed={noteColor === preset.ink.color}
                onClick={() => onNoteColor?.(preset.ink.color)}
              />
            ))}
          </div>
        </div>
      )}
    </InspectorGroup>
  );
}

interface InspectorSelectedMarkupProps {
  /** The markup the user picked, `null` when nothing is picked. */
  selected: MarkupEntry | null;
  onUpdateMarkup: (id: string, patch: Partial<Markup>) => void;
  onRemoveMarkup: (id: string) => void;
  onSelectMarkup: (id: string | null) => void;
}

/**
 * The markup the user picked, so that a note can be rewritten and a markup
 * can be taken off the page.
 */
export function InspectorSelectedMarkup({
  selected,
  onUpdateMarkup,
  onRemoveMarkup,
  onSelectMarkup,
}: InspectorSelectedMarkupProps) {
  const t = useWords();

  if (!selected) return null;

  return (
    <InspectorGroup label="Selected markup" open>
      {selected.markup.kind === 'note' ? (
        <>
          <textarea
            className="input input--area"
            aria-label={t('Note body')}
            value={selected.markup.text}
            onChange={(event) => onUpdateMarkup(selected.markup.id, { text: event.target.value })}
          />
          <div className="swatches" role="group" aria-label={t('Selected note colour')}>
            {NOTE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="swatch"
                style={{ '--swatch': preset.ink.color } as CSSProperties}
                aria-label={fillWords(t, '{label} note ink', { label: t(preset.label) })}
                title={t(preset.label)}
                aria-pressed={selected.markup.color === preset.ink.color}
                onClick={() => onUpdateMarkup(selected.markup.id, { color: preset.ink.color })}
              />
            ))}
          </div>
        </>
      ) : (
        <p className="inspector__note">
          {fillWords(t, '{kind} on page {n}', { kind: t(selected.markup.kind), n: selected.sourceIndex + 1 })}
        </p>
      )}
      <button
        type="button"
        className="btn"
        aria-label={t('Delete markup')}
        onClick={() => {
          onRemoveMarkup(selected.markup.id);
          onSelectMarkup(null);
        }}
      >
        {t('Delete markup')}
      </button>
    </InspectorGroup>
  );
}
