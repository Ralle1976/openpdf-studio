import type { JSX } from 'react';

import type { FormField, FormValues } from '../core/acroform';
import { checkboxValue, fieldLabel, fieldValue, isChecked } from '../core/acroform';
import { firstVisiblePageIndex } from '../core/formLayout';
import { ownFormValue } from '../core/formValues';
import {
  buildTabOrderItems,
  defaultTabOrder,
  moveFieldTabOrder,
  resolveTabOrder,
  setFieldTabPosition,
  type TabOrderPageSize,
} from '../core/formTabOrder';
import type { PageEntry, PlacedField } from '../core/types';
import { useWords } from './locale';
import { PlacedFieldRow } from './PlacedFieldRow';
import { fillWords } from './words';

export interface FormPanelProps {
  fields: readonly FormField[];
  values: FormValues;
  changed: readonly string[];
  flatten: boolean;
  onChange: (name: string, value: string) => void;
  onReset: (name: string) => void;
  onResetAll?: () => void;
  onFlatten: (flatten: boolean) => void;
  /** The fields the workbench authored on the pages of the document. */
  placed?: readonly PlacedField[];
  /** Renames a field the workbench authored. */
  onRenameField?: (id: string, name: string) => void;
  /** Lays new options into a radio group the workbench authored. */
  onFieldOptions?: (id: string, options: string[]) => void;
  /** Updates properties such as required or default value on an authored field. */
  onUpdateField?: (id: string, patch: Partial<PlacedField>) => void;
  /** Takes a field the workbench authored off its page. */
  onRemoveField?: (id: string) => void;
  /** Whether interactive fields on the PDF sheet are highlighted. */
  highlight?: boolean;
  /** Toggles visual highlighting of interactive fields on the PDF sheet. */
  onHighlight?: (highlight: boolean) => void;
  /** Field currently focused across the sheet and the panel. */
  activeFieldName?: string | null;
  /** Updates which field holds focus. */
  onFocusField?: (name: string | null) => void;
  /** Scrolls the sheet to the field widget and focuses it on the page. */
  onLocateField?: (name: string, pageIndex: number) => void;
  /** Custom tab order of editable form fields (field names in sequence). */
  tabOrder?: readonly string[];
  /** Whether 1..N tab-order badges are shown on page widgets. */
  showTabOrder?: boolean;
  /** Toggles tab-order overlay badges on page widgets. */
  onToggleTabOrder?: (show: boolean) => void;
  /** Updates the document form tab order. */
  onTabOrderChange?: (order: string[]) => void;
  /** Page order and sizes for tab-order resolution. */
  order?: readonly PageEntry[];
  pageSizes?: readonly TabOrderPageSize[];
}

/**
 * The editable control of a field.
 *
 * Read-only fields never reach this function: they show their value as text.
 */
function editableControl(
  field: FormField,
  value: string,
  onChange: (name: string, value: string) => void,
): JSX.Element {
  switch (field.kind) {
    case 'dropdown':
    case 'optionlist':
    case 'radio': {
      const known = field.options.includes(value);
      return (
        <select
          className="input"
          aria-label={field.name}
          title={field.name}
          value={value}
          onChange={(event) => onChange(field.name, event.target.value)}
        >
          <option value="">—</option>
          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
          {/* A value the document carries but the options do not list would be lost otherwise. */}
          {!known && <option value={value}>{value}</option>}
        </select>
      );
    }
    case 'text':
      return field.multiline ? (
        <textarea
          className="input input--area"
          aria-label={field.name}
          title={field.name}
          maxLength={field.maxLength ?? undefined}
          value={value}
          onChange={(event) => onChange(field.name, event.target.value)}
        />
      ) : (
        <input
          className="input"
          aria-label={field.name}
          title={field.name}
          maxLength={field.maxLength ?? undefined}
          value={value}
          onChange={(event) => onChange(field.name, event.target.value)}
        />
      );
    default:
      return <span className="formpanel__value">{value}</span>;
  }
}

/**
 * The interactive form of the document.
 *
 * Every field keeps the name the document gave it; the short name is only a
 * label, so the user can still see which field a row stands for.
 */
export function FormPanel({
  fields,
  values,
  changed,
  flatten,
  onChange,
  onReset,
  onResetAll,
  onFlatten,
  placed,
  onRenameField,
  onFieldOptions,
  onUpdateField,
  onRemoveField,
  highlight = true,
  onHighlight,
  activeFieldName = null,
  onFocusField,
  onLocateField,
  tabOrder,
  showTabOrder = false,
  onToggleTabOrder,
  onTabOrderChange,
  order = [],
  pageSizes = [],
}: FormPanelProps): JSX.Element {
  const t = useWords();
  const changedNames = new Set(changed);
  const changedCount = fields.filter((field) => changedNames.has(field.name)).length;
  const created = placed ?? [];
  const holdsFields = fields.length > 0 || created.length > 0;
  const resolvedOrder = resolveTabOrder(tabOrder, fields, order, pageSizes);
  const tabItems = buildTabOrderItems(resolvedOrder, fields, order);
  const defaultOrder = defaultTabOrder(fields, order, pageSizes);
  const hasCustomOrder =
    resolvedOrder.length === defaultOrder.length &&
    resolvedOrder.some((name, idx) => name !== defaultOrder[idx]);

  return (
    <section className="formpanel" aria-label={t('Form fields')}>
      <div className="formpanel__header">
        <span className="formpanel__count">
          <span className="num">{fields.length}</span> {t('fields')} ·{' '}
          <span className="num">{changedCount}</span> {t('changed')}
        </span>
        {fields.length > 0 && onResetAll && (
          <button
            type="button"
            className="btn btn--ghost formpanel__reset"
            aria-label={t('Reset all fields')}
            disabled={changedCount === 0}
            onClick={onResetAll}
          >
            {t('Reset all')}
          </button>
        )}
      </div>

      {fields.length > 0 && onHighlight && (
        <label className="formpanel__toggle">
          <input
            type="checkbox"
            aria-label={t('Highlight form fields')}
            checked={highlight}
            onChange={(event) => onHighlight(event.target.checked)}
          />
          <span>{t('Highlight form fields')}</span>
        </label>
      )}

      {fields.length === 0 ? (
        <p className="formpanel__note">{t('This document has no form fields.')}</p>
      ) : (
        <div className="formpanel__fields">
          {fields.map((field) => {
            const value = fieldValue(field, values);
            const isChanged = changedNames.has(field.name);
            const isCheck = field.kind === 'checkbox' && !field.readOnly;
            const hiddenBoxes = field.widgets.filter((widget) => widget.hidden).length;
            const allHidden = hiddenBoxes === field.widgets.length;
            const visiblePage = firstVisiblePageIndex(field);
            const isActive = activeFieldName === field.name;

            return (
              <div
                className={`formpanel__row${isActive ? ' formpanel__row--active' : ''}`}
                key={field.name}
                onFocus={() => onFocusField?.(field.name)}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) onFocusField?.(null);
                }}
              >
                <div className="formpanel__rowhead">
                  {isCheck ? (
                    <label className="formpanel__check">
                      <input
                        type="checkbox"
                        aria-label={field.name}
                        title={field.name}
                        checked={isChecked(value)}
                        onChange={(event) => onChange(field.name, checkboxValue(event.target.checked))}
                      />
                      <span className="formpanel__label" title={field.name}>
                        {fieldLabel(field.name)}
                      </span>
                    </label>
                  ) : (
                    <span className="formpanel__label" title={field.name}>
                      {fieldLabel(field.name)}
                    </span>
                  )}

                  {field.required && <span className="formpanel__required">{t('required')}</span>}

                  {/* A field the document hides is named where the user fills
                   * it in, so a value typed into an invisible box is no
                   * surprise; the sentence under the word names what is
                   * hidden (§2.7). */}
                  {hiddenBoxes > 0 && (
                    <span
                      className="formpanel__hidden"
                      title={
                        allHidden
                          ? t('The document hides this field on the page.')
                          : t('The document hides a box of this field on the page.')
                      }
                    >
                      {t('hidden')}
                    </span>
                  )}

                  {isChanged && <span className="formpanel__changed">{t('changed')}</span>}

                  {visiblePage !== null && onLocateField && (
                    <button
                      type="button"
                      className="btn btn--ghost formpanel__locate num"
                      aria-label={fillWords(t, 'Locate {name} (p. {n})', {
                        name: field.name,
                        n: visiblePage + 1,
                      })}
                      onClick={() => onLocateField(field.name, visiblePage)}
                    >
                      {fillWords(t, 'p. {n}', { n: visiblePage + 1 })}
                    </button>
                  )}

                  {isChanged && (
                    <button
                      type="button"
                      className="btn btn--ghost formpanel__reset"
                      aria-label={fillWords(t, 'Reset {name}', { name: field.name })}
                      onClick={() => onReset(field.name)}
                    >
                      {t('Reset')}
                    </button>
                  )}
                </div>

                {field.readOnly ? (
                  <span className="formpanel__value">{value}</span>
                ) : isCheck ? null : (
                  editableControl(field, value, onChange)
                )}
              </div>
            );
          })}
        </div>
      )}

      {created.length > 0 && (
        <div className="formpanel__placed">
          <span className="formpanel__placedhead">{t('Created fields')}</span>
          {created.map((field) => (
            <PlacedFieldRow
              key={field.id}
              field={field}
              value={ownFormValue(values, field.name) ?? ''}
              onRename={onRenameField}
              onOptions={onFieldOptions}
              onUpdate={onUpdateField}
              onValue={onChange}
              onRemove={onRemoveField}
            />
          ))}
        </div>
      )}

      {holdsFields && (
        <>
          {onToggleTabOrder && (
            <label className="formpanel__toggle">
              <input
                type="checkbox"
                aria-label={t('Show tab order badges')}
                checked={showTabOrder}
                onChange={(event) => onToggleTabOrder(event.target.checked)}
              />
              <span>{t('Show tab order badges')}</span>
            </label>
          )}

          {onTabOrderChange && tabItems.length > 0 && (
            <details className="formpanel__taborder" data-testid="form-tab-order">
              <summary className="formpanel__tabhead">
                <span className="label">{t('Tab order')}</span>
                <span className="formpanel__count num">{tabItems.length}</span>
              </summary>
              <div className="formpanel__tabbody">
                <button
                  type="button"
                  className="btn btn--ghost formpanel__reset"
                  aria-label={t('Reset tab order')}
                  disabled={!hasCustomOrder}
                  onClick={() => onTabOrderChange(defaultOrder)}
                >
                  {t('Reset order')}
                </button>
                <ol className="formpanel__tablist">
                  {tabItems.map((item, idx) => (
                    <li key={item.name} className="formpanel__tabrow">
                      <input
                        type="number"
                        className="input formpanel__tabpos num"
                        aria-label={fillWords(t, 'Tab slot {n} position', { n: item.position })}
                        title={item.name}
                        min={1}
                        max={tabItems.length}
                        value={item.position}
                        onChange={(event) => {
                          const next = Number.parseInt(event.target.value, 10);
                          if (Number.isFinite(next)) {
                            onTabOrderChange(setFieldTabPosition(resolvedOrder, item.name, next));
                          }
                        }}
                      />
                      <span className="formpanel__tabname" title={item.name}>
                        {fieldLabel(item.name)}
                      </span>
                      <span className="formpanel__tabpage num">
                        {fillWords(t, 'p. {n}', { n: item.pageNumber })}
                      </span>
                      <button
                        type="button"
                        className="btn btn--ghost formpanel__tabbtn"
                        aria-label={fillWords(t, 'Move slot {n} earlier in tab order', { n: item.position })}
                        title={item.name}
                        disabled={idx === 0}
                        onClick={() => onTabOrderChange(moveFieldTabOrder(resolvedOrder, item.name, 'up'))}
                      >
                        ▲
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost formpanel__tabbtn"
                        aria-label={fillWords(t, 'Move slot {n} later in tab order', { n: item.position })}
                        title={item.name}
                        disabled={idx === tabItems.length - 1}
                        onClick={() => onTabOrderChange(moveFieldTabOrder(resolvedOrder, item.name, 'down'))}
                      >
                        ▼
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            </details>
          )}

          <div className="formpanel__footer">
            <label className="formpanel__toggle">
              <input
                type="checkbox"
                aria-label={t('Flatten fields on export')}
                checked={flatten}
                onChange={(event) => onFlatten(event.target.checked)}
              />
              <span>{t('Flatten fields on export')}</span>
            </label>
            <p className="formpanel__note">
              {t('Flattening bakes the values into the pages, so they can no longer be edited.')}
            </p>
          </div>
        </>
      )}
    </section>
  );
}
