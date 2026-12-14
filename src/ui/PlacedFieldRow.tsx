import { useState, type JSX } from 'react';

import type { PlacedField } from '../core/types';
import { useWords } from './locale';
import { fillWords } from './words';

export interface PlacedFieldRowProps {
  field: PlacedField;
  /** The value the group starts with in the exported file. */
  value: string;
  onRename?: (id: string, name: string) => void;
  onOptions?: (id: string, options: string[]) => void;
  onUpdate?: (id: string, patch: Partial<PlacedField>) => void;
  onValue?: (name: string, value: string) => void;
  onRemove?: (id: string) => void;
}

function fieldKindLabel(kind: PlacedField['kind']): string {
  switch (kind) {
    case 'text':
      return 'Text field';
    case 'checkbox':
      return 'Checkbox';
    case 'dropdown':
      return 'Dropdown';
    case 'radio':
      return 'Radio group';
    case 'signature':
      return 'Signature field';
  }
}

/**
 * A text that is typed and taken when the focus leaves the input.
 *
 * The draft holds the text while it is typed; the value of the field stands
 * when the focus leaves. A value that changes from elsewhere — the undo of a
 * change — takes the draft with it, so an input never shows a text that the
 * field does not carry.
 */
function useDraft(value: string) {
  const [draft, setDraft] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setDraft(null);
  }
  return {
    text: draft ?? value,
    type: (text: string) => setDraft(text),
    take: (commit: (text: string) => void) => {
      if (draft === null) return;
      commit(draft);
      setDraft(null);
    },
  };
}

/**
 * One field the workbench authored.
 *
 * The name of the field and the options of a radio group are typed and taken
 * in when the input leaves, so a half-written text never reaches the page. A
 * name that another field carries already is refused, and the input falls
 * back to the name the field carries.
 */
export function PlacedFieldRow({
  field,
  value,
  onRename,
  onOptions,
  onUpdate,
  onValue,
  onRemove,
}: PlacedFieldRowProps): JSX.Element {
  const t = useWords();
  const name = useDraft(field.name);
  const options = useDraft(field.options.join(', '));
  const defaultDraft = useDraft(value || field.defaultValue || '');

  const commitName = () => {
    name.take((text) => {
      const cleaned = text.trim();
      if (cleaned.length > 0) onRename?.(field.id, cleaned);
    });
  };

  const commitOptions = () => {
    options.take((text) => {
      const parsed = [
        ...new Set(text.split(',').map((option) => option.trim()).filter((option) => option.length > 0)),
      ];
      if (parsed.length > 0) onOptions?.(field.id, parsed);
    });
  };

  const commitDefault = () => {
    defaultDraft.take((text) => {
      onUpdate?.(field.id, { defaultValue: text });
      onValue?.(field.name, text);
    });
  };

  return (
    <div className="formpanel__row">
      <div className="formpanel__rowhead">
        <span className="formpanel__kind">{t(fieldKindLabel(field.kind))}</span>
        {onRemove && (
          <button
            type="button"
            className="btn btn--ghost formpanel__reset"
            aria-label={fillWords(t, 'Delete {name}', { name: field.name })}
            onClick={() => onRemove(field.id)}
          >
            {t('Delete')}
          </button>
        )}
      </div>

      <label className="inspector__field">
        <span className="label">{t('Name')}</span>
        <input
          className="input"
          aria-label={fillWords(t, 'Name of {name}', { name: field.name })}
          value={name.text}
          onChange={(event) => name.type(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </label>

      {field.kind === 'text' && (
        <label className="inspector__field">
          <span className="label">{t('Default value')}</span>
          <input
            className="input"
            aria-label={fillWords(t, 'Default value of {name}', { name: field.name })}
            value={defaultDraft.text}
            onChange={(event) => defaultDraft.type(event.target.value)}
            onBlur={commitDefault}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
          />
        </label>
      )}

      {field.kind === 'checkbox' && (
        <label className="formpanel__toggle">
          <input
            type="checkbox"
            checked={(value || field.defaultValue || '') === 'Yes'}
            onChange={(event) => {
              const next = event.target.checked ? 'Yes' : '';
              onUpdate?.(field.id, { defaultValue: next });
              onValue?.(field.name, next);
            }}
          />
          <span>{t('Checked by default')}</span>
        </label>
      )}

      {(field.kind === 'radio' || field.kind === 'dropdown') && (
        <>
          <label className="inspector__field">
            <span className="label">{t('Options (comma separated)')}</span>
            <input
              className="input"
              aria-label={fillWords(t, 'Options of {name}', { name: field.name })}
              value={options.text}
              onChange={(event) => options.type(event.target.value)}
              onBlur={commitOptions}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur();
              }}
            />
          </label>
          <label className="inspector__field">
            <span className="label">{t('Value')}</span>
            <select
              className="input"
              aria-label={fillWords(t, 'Value of {name}', { name: field.name })}
              value={field.options.includes(value) ? value : ''}
              onChange={(event) => onValue?.(field.name, event.target.value)}
            >
              <option value="">—</option>
              {field.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {field.kind !== 'signature' && onUpdate && (
        <label className="formpanel__toggle">
          <input
            type="checkbox"
            checked={Boolean(field.required)}
            onChange={(event) => onUpdate(field.id, { required: event.target.checked })}
          />
          <span>{t('Required field')}</span>
        </label>
      )}
    </div>
  );
}
