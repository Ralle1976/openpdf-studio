/**
 * The members and places a script may read and write (§11.1).
 *
 * A member is read from the value it stands on and from nowhere else: a
 * string answers its methods, a field answers its value, an object the
 * workbench lends answers what it offers. There is no prototype above a value,
 * so `constructor` is a member like any other the sandbox does not have.
 */
import { ScriptError } from './formScriptLex';
import type { ScriptReason } from './formScriptLex';
import type { Sandbox } from './formScriptBuiltins';
import { memberOf as memberOfPrimitive } from './formScriptMembers';
import { describe, isFieldRef, isHostObject, toNumber, toText } from './formScriptValues';
import type { Value } from './formScriptValues';

const failure = (word: string, args: ScriptReason['args'] = {}): ScriptError =>
  ScriptError.of('failure', word, args);

/** Reads `object.member`. */
export function memberOf(object: Value, member: string, sandbox: Sandbox): Value {
  if (isHostObject(object)) {
    const found = object.get(member);
    if (found === undefined) throw failure('no member "{member}" is offered here', { member });
    return found;
  }
  if (isFieldRef(object)) {
    const field = sandbox.field(object.field);
    if (!field) throw failure('the field "{name}" is not in the form', { name: object.field });
    if (member === 'value') return field.value;
    if (member === 'valueAsString') return field.valueAsString;
    if (member === 'name') return object.field;
    throw failure('a field offers value, valueAsString and name, and not "{member}"', { member });
  }
  const found = memberOfPrimitive(object, member);
  if (found === undefined) {
    throw failure('{what} has no member "{member}" in the sandbox', { what: describe(object), member });
  }
  return found;
}

/** Reads `object[place]`: a place of an array, a sign of a string, or a member of a lent object. */
export function placeOf(object: Value, place: Value, sandbox: Sandbox): Value {
  const index = toNumber(place);
  if (Array.isArray(object)) {
    return Number.isInteger(index) && index >= 0 && index < object.length ? object[index]! : undefined;
  }
  if (typeof object === 'string') {
    return Number.isInteger(index) && index >= 0 && index < object.length ? object[index]! : undefined;
  }
  if (isHostObject(object)) return memberOf(object, toText(place), sandbox);
  throw failure('{what} has no places in the sandbox', { what: describe(object) });
}

/** Writes `object.member = value`; a lent object decides what it takes, a value of the sandbox takes nothing. */
export function writeMember(object: Value, member: string, value: Value): void {
  if (isHostObject(object) && object.set && object.set(member, value)) return;
  throw failure('the member "{member}" of {what} cannot be written in the sandbox', {
    member,
    what: describe(object),
  });
}
