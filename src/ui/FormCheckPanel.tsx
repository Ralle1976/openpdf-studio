import type { JSX } from 'react';

import { fieldLabel } from '../core/acroform';
import { say } from '../core/formScriptLex';
import type { FormField } from '../core/acroform';
import type { FormIssue, FormIssueKind, FormRange, ResolvedForm } from '../core/formCalc';
import { useWords } from './locale';
import { InspectorGroup } from './InspectorGroup';
import { fillWords } from './words';
import type { Words } from './words';

export interface FormCheckPanelProps {
  fields: readonly FormField[];
  form: ResolvedForm;
  onLocateField?: (name: string, pageIndex: number) => void;
}

const KIND_WORDS: Readonly<Record<FormIssueKind, string>> = {
  empty: 'Empty',
  invalid: 'Invalid',
  'not run': 'Not run',
  unsettled: 'Unsettled',
  circle: 'Circle',
};

/** The sentence of a range, the way the validation names it. */
function rangeHint(t: Words, range: FormRange): string | null {
  const { greaterThan, lessThan } = range;
  if (greaterThan !== null && lessThan !== null) {
    return fillWords(t, 'The value must be greater than {min} and less than {max}.', {
      min: greaterThan,
      max: lessThan,
    });
  }
  if (greaterThan !== null) return fillWords(t, 'The value must be greater than {min}.', { min: greaterThan });
  if (lessThan !== null) return fillWords(t, 'The value must be less than {max}.', { max: lessThan });
  return null;
}

/** What a rule of the form says about one field. */
function hintOf(t: Words, issue: FormIssue): string {
  switch (issue.kind) {
    case 'empty':
      return t('This field must be filled in.');
    case 'invalid':
      if (issue.range) return rangeHint(t, issue.range) ?? t('The field refuses this value.');
      return issue.detail
        ? fillWords(t, 'The field refuses the value: "{hint}".', { hint: issue.detail })
        : t('The field refuses this value.');
    case 'not run':
      return fillWords(t, 'The script of this field did not run: {reason}.', {
        reason: issue.reason ? say(issue.reason, t) : issue.detail,
      });
    case 'unsettled':
      return t('The calculation gives another value on every run. The field keeps its value.');
    case 'circle':
      return fillWords(t, 'This field calculates in a circle with {names}.', { names: issue.detail });
  }
}

/**
 * The rules of the form and what they say about its fields (§11.3).
 *
 * A form that calculates or validates says so here: which fields it calculates,
 * which value it refuses, which script did not run and which fields read each
 * other in a circle. The workbench never shows a dialog for a rule — the hint
 * stands beside the field, and a button brings the field into view. A form
 * without a rule has no group.
 */
export function FormCheckPanel({ fields, form, onLocateField }: FormCheckPanelProps): JSX.Element | null {
  const t = useWords();
  if (!form.hasRules) return null;

  return (
    <InspectorGroup label="Form rules" open={form.issues.length > 0 || undefined}>
      <section className="formcheck" aria-label={t('Form rules')}>
        {form.issues.length === 0 ? (
          <p className="formcheck__note">{t('Every field of the form is valid.')}</p>
        ) : (
          <ul className="formcheck__list">
            {form.issues.map((issue) => {
              const page = fields.find((field) => field.name === issue.field)?.widgets[0]?.pageIndex;
              return (
                <li key={`${issue.field}:${issue.kind}`} className="formcheck__item">
                  <div className="formcheck__head">
                    <span className="formcheck__kind">{t(KIND_WORDS[issue.kind])}</span>
                    <span className="formcheck__field">{fieldLabel(issue.field)}</span>
                    {page !== undefined && onLocateField && (
                      <button
                        type="button"
                        className="btn btn--ghost formcheck__locate"
                        aria-label={fillWords(t, 'Locate {name} (p. {n})', {
                          name: fieldLabel(issue.field),
                          n: page + 1,
                        })}
                        onClick={() => onLocateField(issue.field, page)}
                      >
                        {t('Locate')}
                      </button>
                    )}
                  </div>
                  <p className="formcheck__hint">{hintOf(t, issue)}</p>
                </li>
              );
            })}
          </ul>
        )}
        {form.calculated.size > 0 && (
          <p className="formcheck__note">
            {fillWords(t, 'Calculated by the form and not to be typed into: {names}.', {
              names: [...form.calculated].join(', '),
            })}
          </p>
        )}
      </section>
    </InspectorGroup>
  );
}
