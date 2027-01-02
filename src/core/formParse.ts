/**
 * Parsing the scripts of a form.
 *
 * A form may carry a script on every field, and many fields share one. The
 * parse is remembered by the text of the script, so a shared script is read
 * once, and a form read again - the export reads it again - parses nothing
 * again. The parse is bounded where the run is: a form that hands over more
 * script than the budget reads stops there, by name, and not in a freeze.
 */
import type { FormField } from './acroform';
import type { ScriptProgram } from './formScriptAst';
import { ScriptError } from './formScriptLex';
import type { ScriptReason } from './formScriptLex';
import { parseScript } from './formScriptParse';

/** How many signs of script one resolution parses at most; a script beyond it does not run, and says so. */
export const FORM_PARSE_BUDGET = 1_000_000;
/** How many scripts the parse of is remembered. */
const PARSE_MEMORY = 32;

export interface Rule {
  readonly field: FormField;
  readonly program: ScriptProgram;
  readonly format?: ScriptProgram;
}

export interface Validation {
  readonly field: FormField;
  readonly program: ScriptProgram;
}

export interface FormParsed {
  readonly rules: readonly Rule[];
  readonly validations: readonly Validation[];
}

/** Says of a field that its script does not run, and why. */
export type NotRun = (field: FormField, reason: ScriptReason) => void;

/** A script as it was read: its program, or the reason the sandbox refuses it. */
type ReadScript = { readonly program: ScriptProgram } | { readonly reason: ScriptReason };

// Keyed by the text, not by the field: forty fields that share a script share
// its parse, and a form read again parses nothing again.
const readScripts = new Map<string, ReadScript>();

const reasonOf = (error: unknown): ScriptReason =>
  error instanceof ScriptError ? error.reason : { word: 'the script failed', args: {} };

/**
 * Parses the scripts of the fields. A script the sandbox refuses, or one
 * beyond the parse budget, is said by `notRun` and counts as absent.
 */
export function parseForm(fields: readonly FormField[], notRun: NotRun): FormParsed {
  const rules: Rule[] = [];
  const validations: Validation[] = [];
  const allowance = { signs: FORM_PARSE_BUDGET };
  for (const field of fields) {
    const scripts = field.script;
    if (!scripts) continue;
    const calculate = parseOrStop(scripts.calculate, field, notRun, allowance);
    if (calculate) {
      rules.push({ field, program: calculate, format: parseOrStop(scripts.format, field, notRun, allowance) });
    } else if (!field.readOnly) {
      // A calculated field is not typed into, so its value is not validated.
      const validate = parseOrStop(scripts.validate, field, notRun, allowance);
      if (validate) validations.push({ field, program: validate });
    }
  }
  return { rules, validations };
}

/** A parsed script; a script read before is not read again. */
function parseOrStop(
  script: string | undefined,
  field: FormField,
  notRun: NotRun,
  allowance: { signs: number },
): ScriptProgram | undefined {
  if (script === undefined) return undefined;
  const stop = (reason: ScriptReason): undefined => {
    notRun(field, reason);
    return undefined;
  };
  let read = readScripts.get(script);
  if (read === undefined) {
    // Every sign parsed is taken off the budget; a form that hands over more
    // script than the budget reads stops here, by name, and not in a freeze.
    if (script.length > allowance.signs) {
      return stop({ word: 'the scripts of the form are longer than {limit} signs', args: { limit: FORM_PARSE_BUDGET } });
    }
    allowance.signs -= script.length;
    try {
      read = { program: parseScript(script) };
    } catch (error) {
      read = { reason: reasonOf(error) };
    }
    if (readScripts.size >= PARSE_MEMORY) readScripts.delete(readScripts.keys().next().value as string);
    readScripts.set(script, read);
  }
  return 'program' in read ? read.program : stop(read.reason);
}
