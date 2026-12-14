import { useEffect, useRef } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { PageViewport } from 'pdfjs-dist';

import { checkboxValue, fieldValue, isChecked } from '../core/acroform';
import type { FormField, FormValues } from '../core/acroform';
import { inkCss } from '../core/fieldInk';
import {
  radioInputGroupName,
  widgetCleared,
  type PageFormWidget,
} from '../core/formLayout';
import { useWords } from './locale';
import { familyStack, fieldFamily } from './measure';
import { viewportBox } from './overlayGeometry';
import { fillWords } from './words';

export interface PageFormLayerProps {
  pageId: string;
  pageNumber: number;
  widgets: readonly PageFormWidget[];
  values: FormValues;
  viewport: PageViewport | null;
  scale: number;
  /** Whether interactive fields on the page carry a subtle highlight wash. */
  highlight: boolean;
  /** Shows 1..N tab-order badges directly on interactive widgets. */
  showTabOrder?: boolean;
  /** Resolved custom or default field tab order (field names in sequence). */
  tabOrder?: readonly string[];
  /** Field currently focused on the page or in the inspector. */
  activeFieldName: string | null;
  /** Monotonic request to focus and scroll a field on this sheet into view. */
  focusRequest: { name: string; seq: number } | null;
  /** Disables interaction while a drawing, markup, crop or field tool is armed. */
  disabled: boolean;
  onChange: (name: string, value: string) => void;
  onFocusField: (name: string | null) => void;
}

type WidgetStyle = CSSProperties & {
  '--widget-paper'?: string;
  '--widget-ink'?: string;
};

/** Default font size in points when a PDF widget names no size of its own. */
function defaultFontPoints(field: FormField, widgetHeight: number): number {
  if (field.fontSize !== null) return field.fontSize;
  return Math.min(14, Math.max(8, widgetHeight * 0.65));
}

function blurOnEscape(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === 'Escape') event.currentTarget.blur();
}

/**
 * Interactive AcroForm controls layered directly over a rendered PDF sheet.
 *
 * Widgets appear in visual reading order so `Tab` and `Shift+Tab` traverse
 * the page naturally. Text and choice fields stay visually transparent when
 * blurred so either the source PDF appearance or `TypedFieldShape` shines
 * through without double text, and switch to an opaque tinted paper wash
 * while focused for crisp editing.
 */
export function PageFormLayer({
  pageId,
  pageNumber,
  widgets,
  values,
  viewport,
  scale,
  highlight,
  showTabOrder = false,
  tabOrder,
  activeFieldName,
  focusRequest,
  disabled,
  onChange,
  onFocusField,
}: PageFormLayerProps) {
  const t = useWords();
  const refs = useRef(new Map<string, HTMLElement>());

  useEffect(() => {
    if (!focusRequest) return;
    const target = refs.current.get(focusRequest.name);
    if (!target) return;
    target.scrollIntoView?.({ block: 'center', inline: 'nearest' });
    target.focus({ preventScroll: true });
  }, [focusRequest]);

  if (!viewport || widgets.length === 0) return null;

  const firstRefByField = new Set<string>();
  const rankMap = new Map<string, number>();
  tabOrder?.forEach((name, idx) => {
    if (!rankMap.has(name)) rankMap.set(name, idx + 1);
  });

  return (
    <div
      className={`sheet__form${highlight ? ' sheet__form--highlighted' : ''}`}
      role="group"
      aria-label={t('Interactive form fields')}
    >
      {showTabOrder &&
        widgets.map(({ field, widget, widgetIndex }) => {
          const box = viewportBox(viewport, widget.rect);
          if (box.width < 2 || box.height < 2) return null;
          const rank = rankMap.get(field.name);
          if (!rank) return null;
          return (
            <span
              key={`tab-${field.name}-${widgetIndex}`}
              className="sheet__tabbadge num"
              style={{ left: `${box.left}px`, top: `${Math.max(0, box.top - 16)}px` }}
              aria-hidden="true"
            >
              {rank}
            </span>
          );
        })}
      {widgets.map(({ field, widget, widgetIndex }) => {
        const box = viewportBox(viewport, widget.rect);
        if (box.width < 2 || box.height < 2) return null;

        const isFirstForField = !firstRefByField.has(field.name);
        if (isFirstForField) firstRefByField.add(field.name);
        const setFirstRef = isFirstForField
          ? (node: HTMLElement | null) => {
              if (node) refs.current.set(field.name, node);
              else refs.current.delete(field.name);
            }
          : undefined;

        const value = fieldValue(field, values);
        const active = activeFieldName === field.name;
        const tabIndex = disabled ? -1 : 0;
        const fontPx = Math.max(8, defaultFontPoints(field, widget.rect.height) * scale);

        const style: WidgetStyle = {
          left: `${box.left}px`,
          top: `${box.top}px`,
          width: `${box.width}px`,
          height: `${box.height}px`,
          fontFamily: familyStack(fieldFamily(field.font)),
          fontSize: `${fontPx}px`,
        };
        if (widget.tint) style['--widget-paper'] = inkCss(widget.tint);
        if (field.textColor) style['--widget-ink'] = inkCss(field.textColor);

        const commonProps = {
          'data-field-name': field.name,
          tabIndex,
          onFocus: () => onFocusField(field.name),
          onBlur: () => onFocusField(null),
          onPointerDown: (event: React.PointerEvent) => event.stopPropagation(),
          onKeyDown: blurOnEscape,
        };

        if (field.kind === 'checkbox') {
          const cleared = widgetCleared(field, values);
          return (
            <input
              key={`${field.name}-${widgetIndex}`}
              ref={setFirstRef}
              type="checkbox"
              className={[
                'sheet__field',
                'sheet__field--check',
                active ? 'sheet__field--active' : '',
                cleared ? 'sheet__field--cleared' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={style}
              aria-label={fillWords(t, '{name} on page {n}', { name: field.name, n: pageNumber })}
              aria-required={field.required || undefined}
              checked={isChecked(value)}
              onChange={(event) => onChange(field.name, checkboxValue(event.target.checked))}
              {...commonProps}
            />
          );
        }

        if (field.kind === 'radio') {
          const option = widget.onValue!;
          return (
            <input
              key={`${field.name}-${widgetIndex}`}
              ref={setFirstRef}
              type="radio"
              name={radioInputGroupName(pageId, field.name)}
              value={option}
              className={`sheet__field sheet__field--radio${active ? ' sheet__field--active' : ''}`}
              style={style}
              aria-label={fillWords(t, '{name}: {option} on page {n}', {
                name: field.name,
                option,
                n: pageNumber,
              })}
              aria-required={field.required || undefined}
              checked={value === option}
              onChange={() => onChange(field.name, option)}
              {...commonProps}
            />
          );
        }

        if (field.kind === 'dropdown' || field.kind === 'optionlist') {
          const known = field.options.includes(value);
          return (
            <select
              key={`${field.name}-${widgetIndex}`}
              ref={setFirstRef}
              className={`sheet__field sheet__field--select${active ? ' sheet__field--active' : ''}`}
              style={style}
              aria-label={fillWords(t, '{name} on page {n}', { name: field.name, n: pageNumber })}
              aria-required={field.required || undefined}
              value={value}
              onChange={(event) => onChange(field.name, event.target.value)}
              {...commonProps}
            >
              <option value="">—</option>
              {field.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
              {!known && value !== '' && <option value={value}>{value}</option>}
            </select>
          );
        }

        if (field.multiline) {
          return (
            <textarea
              key={`${field.name}-${widgetIndex}`}
              ref={setFirstRef}
              className={`sheet__field sheet__field--area${active ? ' sheet__field--active' : ''}`}
              style={style}
              aria-label={fillWords(t, '{name} on page {n}', { name: field.name, n: pageNumber })}
              aria-required={field.required || undefined}
              maxLength={field.maxLength ?? undefined}
              value={value}
              onChange={(event) => onChange(field.name, event.target.value)}
              {...commonProps}
            />
          );
        }

        return (
          <input
            key={`${field.name}-${widgetIndex}`}
            ref={setFirstRef}
            type="text"
            className={`sheet__field sheet__field--text${active ? ' sheet__field--active' : ''}`}
            style={style}
            aria-label={fillWords(t, '{name} on page {n}', { name: field.name, n: pageNumber })}
            aria-required={field.required || undefined}
            maxLength={field.maxLength ?? undefined}
            value={value}
            onChange={(event) => onChange(field.name, event.target.value)}
            {...commonProps}
          />
        );
      })}
    </div>
  );
}
