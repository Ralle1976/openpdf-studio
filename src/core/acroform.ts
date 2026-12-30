/**
 * Interactive forms (§4.13, v0.3).
 *
 * A PDF can carry an AcroForm: a set of fields the user fills in. The workbench
 * reads them, lets the user change their values and writes the values back into
 * the exported file.
 *
 * The model in this module is deliberately plain. It knows nothing about
 * pdf-lib; it only describes *what* a field is and *what value* it carries, so
 * the rules can be tested without a PDF engine.
 */
import type { FieldInk } from './fieldInk';
import type { Rect } from './types';

/** The kinds of field the workbench understands. */
export type FormFieldKind =
  | 'text'
  | 'checkbox'
  | 'dropdown'
  | 'optionlist'
  | 'radio'
  | 'button'
  | 'signature';

/** One widget of a field: the little box the user clicks or types into. */
export interface FormWidget {
  /** Index of the source page the widget sits on; -1 when it cannot be resolved. */
  pageIndex: number;
  /** The rectangle of the widget, in PDF user space. */
  rect: Rect;
  /**
   * The place of the widget in the annotations of its page; -1 when it cannot
   * be resolved. The export uses it to drop the widget of a copied page.
   */
  annotIndex: number;
  /**
   * Whether the document keeps the widget off the screen — Invisible, Hidden
   * or NoView. A reader shows nothing for it, the page writes no typed value
   * into it, and the export keeps it that way.
   */
  hidden: boolean;
  /**
   * The hiding flags the file wrote on the widget: Invisible (1), Hidden (2),
   * NoView (32). Left out when the widget hides nothing; the export writes
   * back the flag that hid it, so a box kept off the screen alone keeps its
   * place on paper.
   */
  hideFlags?: number;
  /**
   * The background the widget's mark names (/MK /BG), turned into red, green
   * and blue in 0..1. Left out when the file names no background of its own.
   */
  tint?: { r: number; g: number; b: number };
  /**
   * The value the field carries when this widget is its chosen one: the on
   * state the look of the widget names out of its `/AP`, spoken in the words
   * the field speaks its options. A radio group asks its widgets which of
   * them stands for which option — the field knows the options, the widget
   * knows its own. Left out for a widget whose look names no state.
   */
  onValue?: string;
}

/**
 * The scripts a field carries (§11).
 *
 * Acrobat keeps them as the additional actions of the field: `/AA/C` runs when
 * a field it reads changes, `/AA/V` when a typed value is committed, `/AA/F`
 * after a calculation, `/AA/K` at every keystroke. The workbench runs the first
 * three inside its sandbox and never the keystroke script.
 */
export interface FormScripts {
  calculate?: string;
  validate?: string;
  format?: string;
  keystroke?: string;
  /** The place of the field in the calculation order the form names (`/CO`); left out when it names none. */
  order?: number;
}

/** One field of the interactive form of a document. */
export interface FormField {
  /** The fully qualified name of the field. */
  name: string;
  kind: FormFieldKind;
  /** The value the document carries. */
  value: string;
  /** The options of a choice field. */
  options: string[];
  readOnly: boolean;
  required: boolean;
  multiline: boolean;
  /** The maximum length of a text field; null when the field has none. */
  maxLength: number | null;
  /** The font size of the default appearance; null when the field has none. */
  fontSize: number | null;
  /**
   * The face the default appearance of the field names, in the words the file
   * speaks it: the BaseFont its font resource carries, or the bare word when
   * no resource answers. Null when the file names no face of its own.
   */
  font?: string | null;
  /**
   * The colour the default appearance of the field draws its value with,
   * turned into red, green and blue in 0..1. Left out in a field the file
   * names no colour for — the value is drawn in black then.
   */
  textColor?: FieldInk;
  /**
   * Whether a signature field carries a signature.
   *
   * Only a signature field can: the other kinds carry no signature, and the
   * flag is left out for them.
   */
  signed?: boolean;
  /** The scripts of the field; left out when the file carries none for it. */
  script?: FormScripts;
  /** The widgets of the field; empty when the field has none. */
  widgets: FormWidget[];
}

/** The values the user entered, keyed by the name of the field. */
export type FormValues = Record<string, string>;

/** The kinds the user may change. */
const EDITABLE_KINDS: readonly FormFieldKind[] = [
  'text',
  'checkbox',
  'dropdown',
  'optionlist',
  'radio',
];

/** The value a checked box carries. */
export const CHECKBOX_ON = 'Yes';

/** The value an unchecked box carries. */
export const CHECKBOX_OFF = 'Off';

/**
 * Whether a value means "checked".
 *
 * A checkbox stores a name, not a boolean: `/Yes`, `/On` and `/1` all mean
 * checked, everything else means unchecked.
 */
export function isChecked(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (normalized === '') return false;
  return normalized !== 'off' && normalized !== 'false' && normalized !== '0';
}

/**
 * The value a box carries for the given state.
 */
export function checkboxValue(checked: boolean): string {
  return checked ? CHECKBOX_ON : CHECKBOX_OFF;
}

/**
 * The user's own entry for a field name, or undefined when the map carries
 * none of its own (never reading inherited properties from Object.prototype).
 */
export function ownFieldValue(values: FormValues, name: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(values, name) ? values[name] : undefined;
}

/**
 * The value the user sees: their own entry, or the value of the document.
 */
export function fieldValue(field: FormField, values: FormValues): string {
  const own = ownFieldValue(values, field.name);
  return own === undefined ? field.value : own;
}

/**
 * The fields the user may change.
 */
export function editableFields(fields: readonly FormField[]): FormField[] {
  return fields.filter(
    (field) => !field.readOnly && EDITABLE_KINDS.includes(field.kind),
  );
}

/**
 * The names whose value differs from the value of the document.
 */
export function changedFields(fields: readonly FormField[], values: FormValues): string[] {
  return fields
    .filter((field) => {
      const own = ownFieldValue(values, field.name);
      return own !== undefined && own !== field.value;
    })
    .map((field) => field.name);
}

/**
 * A new set of values with one field changed.
 */
export function withFieldValue(values: FormValues, name: string, value: string): FormValues {
  return { ...values, [name]: value };
}

/**
 * A new set of values without the entry of one field, so the value of the
 * document shows again.
 */
export function withoutFieldValue(values: FormValues, name: string): FormValues {
  const next: FormValues = { ...values };
  delete next[name];
  return next;
}

/**
 * The name a field carries in the user interface.
 *
 * Field names are often paths (`invoice.total.amount`); the last segment is
 * the part that says something to a human.
 */
export function fieldLabel(name: string): string {
  const segments = name.split('.').filter((segment) => segment.length > 0);
  return segments.length > 0 ? segments[segments.length - 1]! : name;
}

/**
 * The value of a choice field, split into the selected options.
 */
export function selectedOptions(field: FormField, values: FormValues): string[] {
  const value = fieldValue(field, values).trim();
  if (value === '') return [];
  return value.split(',').map((option) => option.trim()).filter((option) => option.length > 0);
}

/**
 * The boxes of the options of a radio group, laid out inside its rectangle
 * from the top down: the first option stands where a reader starts.
 */
export function radioBoxes(rect: Rect, count: number): Rect[] {
  const height = rect.height / count;
  return Array.from({ length: count }, (_option, index) => ({
    x: rect.x,
    y: rect.y + rect.height - (index + 1) * height,
    width: rect.width,
    height,
  }));
}

/** The options a new radio group carries, top to bottom. */
export const RADIO_DEFAULT_OPTIONS = ['Yes', 'No'] as const;

/** Maximum length of a user-authored placed field name. */
export const MAX_PLACED_FIELD_NAME_LENGTH = 256;

/**
 * The name a field carries in the file: a dot separates the names inside a
 * form, so the input of the user loses its dots, and an empty name falls
 * back to the kind of the field.
 */
export function normalizeFieldName(name: string, fallback: string): string {
  const cleaned = name
    .replaceAll('.', ' ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, MAX_PLACED_FIELD_NAME_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/**
 * The first name built on the base that none of the given names carries:
 * `Signature`, then `Signature 2`, `Signature 3`, and so on.
 */
export function nextFieldName(names: readonly string[], base: string): string {
  const taken = new Set(names);
  if (!taken.has(base)) return base;
  let count = 2;
  while (taken.has(`${base} ${count}`)) count += 1;
  return `${base} ${count}`;
}

/**
 * What a change of the name of a field does to the field and to the values.
 *
 * A field the workbench authors and a field of the source stand in one form
 * of the exported file, so their names may not lie on each other: a name that
 * another field carries already is refused, and the field keeps the name it
 * had. Two fields under one name would share one value in the panel and one
 * value in the file, and the choice of the one would belong to the other.
 *
 * A name that is free is taken — and the value of the field goes with it: the
 * value of a radio group belongs to the field, not to the name it was
 * written under, so a field that is renamed does not lose the choice the user
 * made.
 */
export function renameField(
  name: string,
  wanted: string | undefined,
  taken: readonly string[],
  values: FormValues,
): { name: string; values: FormValues } {
  if (wanted === undefined || wanted === name) return { name, values };
  const bounded = wanted.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, MAX_PLACED_FIELD_NAME_LENGTH);
  if (bounded.length === 0 || bounded === name) return { name, values };
  if (taken.includes(bounded)) return { name, values };
  const value = ownFieldValue(values, name);
  if (value === undefined) return { name: bounded, values };
  const moved = { ...values, [bounded]: value };
  delete moved[name];
  return { name: bounded, values: moved };
}
