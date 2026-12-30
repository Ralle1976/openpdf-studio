/**
 * The values of a form, kept free of the prototype of `Object`.
 *
 * A field may be named `__proto__`, `constructor` or `toString`. Read on a
 * plain object, such a name hands out a member of `Object.prototype` instead
 * of the value of the field, and written on a plain object `__proto__` sets
 * the prototype of the object instead of the value of the field. The values
 * of the workbench therefore live on objects that inherit nothing.
 */

/** The values the user entered, keyed by the name of the field. */
export type FormValues = Record<string, string>;

/** A new set of values that inherits nothing from `Object.prototype`. */
export function emptyFormValues(): FormValues {
  return Object.create(null) as FormValues;
}

/**
 * A copy of the values that inherits nothing from `Object.prototype`.
 *
 * Only the own entries of the values are copied: an inherited member is not
 * the value of a field.
 */
export function cloneFormValues(values: FormValues | undefined): FormValues {
  const copy = emptyFormValues();
  if (!values) return copy;
  for (const [name, value] of Object.entries(values)) copy[name] = value;
  return copy;
}

/** Whether the values carry an own entry for the field. */
function hasOwnFormValue(values: FormValues | undefined, name: string): boolean {
  return values !== undefined && Object.prototype.hasOwnProperty.call(values, name);
}

/**
 * The own value of the field, or undefined when the field carries none.
 *
 * A member of `Object.prototype` is never the value of a field: a field named
 * `toString` carries what the user typed, not the function of the prototype.
 */
export function ownFormValue(values: FormValues | undefined, name: string): string | undefined {
  if (!hasOwnFormValue(values, name)) return undefined;
  const value = values![name];
  return typeof value === 'string' ? value : undefined;
}
