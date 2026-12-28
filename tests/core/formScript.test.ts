import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createScriptBudget, MAX_CALL_DEPTH, runScript, STEP_BUDGET } from '../../src/core/formScriptRun';
import { parseScript } from '../../src/core/formScriptParse';
import { MAX_MESSAGE_ARG_LENGTH, ScriptError } from '../../src/core/formScriptLex';
import { MAX_NUMBER_TEXT_LENGTH, parseFormNumber } from '../../src/core/formScriptBuiltins';
import type { Sandbox } from '../../src/core/formScriptBuiltins';
import { MAX_ALERT_LENGTH } from '../../src/core/formScriptHost';
import { MAX_ARRAY_LENGTH, MAX_STRING_LENGTH, toText } from '../../src/core/formScriptValues';
import type { Value } from '../../src/core/formScriptValues';

/** A form of named values, and the field a script runs for. */
function formOf(fields: Record<string, Value>, eventValue: Value = ''): Sandbox {
  const field = (name: string) => {
    const value = fields[name];
    return value === undefined ? null : { value, valueAsString: toText(value) };
  };
  return { eventValue, eventRc: true, fieldName: 'target', alerts: [], range: null, field };
}

function run(source: string, sandbox: Sandbox): void {
  runScript(parseScript(source), sandbox);
}

/** The error of a refused or stopped script; a script that runs makes the test fail here. */
function stopped(source: string, sandbox: Sandbox): ScriptError {
  try {
    run(source, sandbox);
  } catch (error) {
    return error as ScriptError;
  }
  throw new Error(`this script ran: ${source}`);
}

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

function sourceFiles(directory: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) found.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(entry)) found.push(path);
  }
  return found;
}

describe('AT-J02 a script of the subset runs, and the rest is refused before a statement runs', () => {
  it('var, if/else, for, a function declaration, arithmetic and a ternary run to a value', () => {
    const sandbox = formOf({ price: 4, count: 3 });
    run(
      [
        'var total = 0;',
        'for (var i = 0; i < 3; i++) {',
        '  if (i % 2 === 0) total += this.getField("price").value * 2;',
        '  else total -= 1;',
        '}',
        'function label(n) { return n >= 10 ? "many" : "few"; }',
        'event.value = label(total) + ":" + total;',
      ].join('\n'),
      sandbox,
    );
    expect(sandbox.eventValue).toBe('many:15');
  });

  it('a function stands from the start of the script, a while loop ends, and a field that is missing reads as null', () => {
    const sandbox = formOf({});
    run(
      'event.value = double(21); var n = 0; while (n < 2) { n++; }' +
        ' var absent = this.getField("nowhere"); event.value = event.value + n + (absent === null ? "y" : "n");' +
        ' function double(x) { return x * 2; }',
      sandbox,
    );
    expect(sandbox.eventValue).toBe('44y');
  });

  it('arrays, strings and the roots of the sandbox answer the members they offer and no others', () => {
    const sandbox = formOf({});
    run(
      'var parts = new Array(2); parts[0] = "net"; parts[1] = Math.round(1.6);' +
        ' var all = parts.concat(["gross"]);' +
        ' event.value = all.join("-") + " " + "AB".toLowerCase() + " " + (255).toString(16) + " " + Number.parseInt("12px");',
      sandbox,
    );
    expect(sandbox.eventValue).toBe('net-2-gross ab ff 12');

    for (const source of [
      'event.value = "net".constructor;',
      'event.value = "net".__proto__;',
      'event.value = Math.constructor;',
      'event.value = "a".toString.constructor;',
    ]) {
      // A member of a root is refused as the script is read; a member of a value as it is read.
      expect(['unsupported', 'failure']).toContain(stopped(source, sandbox).kind);
    }
    expect(sandbox.eventValue).toBe('net-2-gross ab ff 12');
  });

  it.each([
    ['eval', 'event.value = "half"; var x = eval("1 + 1");'],
    ['Function', 'event.value = "half"; var f = new Function("return 1");'],
    ['the constructor of a root', 'event.value = "half"; var c = this.constructor;'],
    ['a member a root does not offer', 'event.value = "half"; app.execMenuItem("Save");'],
    ['a regular expression', 'event.value = "half"; var ok = /a/.test("a");'],
    ['try', 'event.value = "half"; try { event.value = 1; } catch (e) {}'],
    ['an unknown root', 'event.value = "half"; console.log(1);'],
  ])('%s is refused before a statement runs', (_name, source) => {
    const sandbox = formOf({});
    const error = stopped(source, sandbox);
    expect(error.kind).toBe('unsupported');
    expect(sandbox.eventValue).toBe('');
  });

  it('no file of src calls eval or Function', () => {
    const calls = [/\beval\s*\(/, /\bnew\s+Function\b/, /\bFunction\s*\(/];
    for (const file of sourceFiles(join(ROOT, 'src'))) {
      const source = readFileSync(file, 'utf8');
      for (const call of calls) expect(source, relative(ROOT, file)).not.toMatch(call);
    }
  });
});

describe('AT-J03 a run that has no end stops at its limit, and the field keeps its value', () => {
  it('a loop without an end stops at the step budget', () => {
    const sandbox = formOf({}, 'kept');
    const error = stopped('event.value = "half"; while (true) {}', sandbox);
    expect(error.kind).toBe('limit');
    expect(error.message).toContain(String(STEP_BUDGET));
    expect(sandbox.eventValue).toBe('kept');
  });

  it('a function that calls itself without an end stops at the call depth', () => {
    const sandbox = formOf({}, 'kept');
    const error = stopped('event.value = "half"; function again(n) { return again(n + 1); } again(0);', sandbox);
    expect(error.kind).toBe('limit');
    expect(error.message).toContain(String(MAX_CALL_DEPTH));
    expect(sandbox.eventValue).toBe('kept');
  });

  it('a script nested a hundred brackets deep is refused at the nesting limit', () => {
    const sandbox = formOf({}, 'kept');
    const error = stopped(`event.value = ${'('.repeat(100)}1${')'.repeat(100)};`, sandbox);
    expect(error.kind).toBe('unsupported');
    expect(error.message).toContain('nests deeper');
    expect(sandbox.eventValue).toBe('kept');
  });

  it('a string and an array that grow without an end stop at their size', () => {
    const text = formOf({}, 'kept');
    expect(stopped('var s = "x"; while (true) { s += s; } event.value = s;', text).kind).toBe('limit');
    expect(text.eventValue).toBe('kept');

    const array = formOf({}, 'kept');
    expect(stopped('var a = new Array(2); while (true) { a = a.concat(a); }', array).kind).toBe('limit');
    expect(array.eventValue).toBe('kept');

    expect(MAX_STRING_LENGTH).toBeLessThan(64 * 1024 * 1024);
    expect(MAX_ARRAY_LENGTH).toBeLessThan(1_000_000);
  });

  it('a text is charged where it is walked, so that a few steps over a long one take no longer than the budget says', () => {
    const long = 'var s = "x"; for (var i = 0; i < 19; i++) s += s;';
    const sandbox = formOf({});
    // More than half a million signs, read five times: past the budget.
    const error = stopped(`${long} for (var j = 0; j < 1000; j++) s.indexOf("zz"); event.value = "done";`, sandbox);
    expect(error.kind).toBe('limit');
    expect(error.message).toContain(String(STEP_BUDGET));

    // The same loop over a short text runs to its end.
    const short = formOf({});
    run('for (var j = 0; j < 1000; j++) "abc".indexOf("zz"); event.value = "done";', short);
    expect(short.eventValue).toBe('done');
  });

  it('util.printf refuses a width and a count of decimals without an end, and writes no decimals as one', () => {
    for (const mask of ['%99999999999d', '%.200f', '%.999x']) {
      const sandbox = formOf({}, 'kept');
      const error = stopped(`event.value = util.printf("${mask}", 7);`, sandbox);
      expect(error.kind, mask).toBe('limit');
      expect(sandbox.eventValue).toBe('kept');
    }
    const platform = formOf({});
    run('event.value = util.printf("%.0g", 1234.5);', platform);
    expect(platform.eventValue).toBe('1e+3');
  });

  it('a text cut into more parts than an array may hold stops before the parts are built', () => {
    const sandbox = formOf({}, 'kept');
    const error = stopped('var s = "x"; for (var i = 0; i < 19; i++) s += s; s.split("");', sandbox);
    expect(error.kind).toBe('limit');
    expect(error.message).toContain(String(MAX_ARRAY_LENGTH));
    expect(sandbox.eventValue).toBe('kept');
  });

  it('the text of an array and a replacement that doubles its text stop at the length of a string', () => {
    const joined = formOf({}, 'kept');
    expect(stopped('var s = "x"; for (var i = 0; i < 19; i++) s += s; [s, s].join(s);', joined).kind).toBe('limit');
    expect(joined.eventValue).toBe('kept');

    const replaced = formOf({}, 'kept');
    expect(
      stopped('var s = "axb"; for (var i = 0; i < 40; i++) s = s.replace("x", "$`$`x$\'$\'"); event.value = s;', replaced).kind,
    ).toBe('limit');
    expect(replaced.eventValue).toBe('kept');
  });

  it('a list of thousands of names is charged where it is read: a loop over it stops at the budget', () => {
    const sandbox = formOf({ a: 1 }, 'kept');
    const source =
      'var names = ["a"]; for (var i = 0; i < 12; i++) names = names.concat(names);' +
      ' for (var j = 0; j < 200; j++) AFSimple_Calculate("SUM", names); event.value = "done";';
    expect(stopped(source, sandbox).kind).toBe('limit');
    expect(sandbox.eventValue).toBe('kept');

    // A list of a size a form names is read as often as a form does.
    const form = formOf({ a: 1 });
    run('var names = ["a"]; for (var j = 0; j < 200; j++) AFSimple_Calculate("SUM", names); event.value = "done";', form);
    expect(form.eventValue).toBe('done');
  });

  it('operators in front of operators and a chain of members nest no deeper than the limit', () => {
    for (const [source, word] of [
      [`event.value = ${'!'.repeat(100)}true;`, 'nest deeper'],
      [`event.value = a${'[0]'.repeat(100)};`, 'chain of members'],
    ] as const) {
      const sandbox = formOf({}, 'kept');
      const error = stopped(source, sandbox);
      expect(error.kind).toBe('unsupported');
      expect(error.message).toContain(word);
      expect(sandbox.eventValue).toBe('kept');
    }
  });
});

describe('AT-J04 the built-ins of the platform count and write what their arguments name', () => {
  const fields: Record<string, Value> = { a: 1.5, b: '2', c: 'word', d: '', e: '$1,234.50', f: '1.234,50', g: '12%', h: '(5)' };
  const calculated = (operation: string): Value => {
    const sandbox = formOf(fields);
    run(`AFSimple_Calculate("${operation}", ["a", "b", "c", "d", "nowhere"]);`, sandbox);
    return sandbox.eventValue;
  };

  it('SUM, AVG, MIN, MAX and PRD count the numbers, and a value that is not one counts as nothing', () => {
    expect(calculated('SUM')).toBe(3.5);
    expect(calculated('AVG')).toBe(1.75);
    expect(calculated('MIN')).toBe(1.5);
    expect(calculated('MAX')).toBe(2);
    expect(calculated('PRD')).toBe(3);
  });

  it('a number field is read the way it is written', () => {
    const sum = (names: string[]): Value => {
      const sandbox = formOf(fields);
      run(`AFSimple_Calculate("SUM", ${JSON.stringify(names)});`, sandbox);
      return sandbox.eventValue;
    };
    expect(sum(['e', 'f'])).toBe(2469);
    expect(sum(['g', 'h'])).toBe(-4.88);
    expect(sum(['b', 'a'])).toBeCloseTo(3.5);
    expect(sum(['c', 'd'])).toBe(0);
  });

  it('AFNumber_Format writes the separators and the sign its arguments name', () => {
    const formatted = (value: Value, args: string): Value => {
      const sandbox = formOf({}, value);
      run(`AFNumber_Format(${args});`, sandbox);
      return sandbox.eventValue;
    };
    expect(formatted(1234.5, '2, 0, 0, 0, "", true')).toBe('1,234.50');
    expect(formatted(1234.567, '2, 1, 0, 0, "", true')).toBe('1234.57');
    expect(formatted(1234.5, '2, 2, 0, 0, "", true')).toBe('1.234,50');
    expect(formatted(1234.5, '2, 3, 0, 0, "", true')).toBe('1234,50');
    expect(formatted(-5.25, '0, 0, 2, 0, "", true')).toBe('(5)');
    expect(formatted(-5, '2, 0, 0, 0, "€", false')).toBe('-5.00 €');
    expect(formatted('1.234,50', '2, 0, 0, 0, "", true')).toBe('1,234.50');
    expect(formatted('word', '2, 0, 0, 0, "", true')).toBe('');
  });

  it('AFPercent_Format multiplies by its factor and appends the percent sign', () => {
    const percent = (value: Value, args: string): Value => {
      const sandbox = formOf({}, value);
      run(`AFPercent_Format(${args});`, sandbox);
      return sandbox.eventValue;
    };
    expect(percent(0.1234, '1, 0, 100')).toBe('12.3%');
    expect(percent(12, '0, 0, 1')).toBe('12%');
    expect(percent('word', '1, 0, 100')).toBe('');
  });

  it('AFRange_Validate refuses a value outside its range and names the range as its hint', () => {
    const checked = (value: Value): Sandbox => {
      const sandbox = formOf({}, value);
      run('AFRange_Validate(true, 0, true, 10);', sandbox);
      return sandbox;
    };
    const tooGreat = checked(11);
    expect(tooGreat.eventRc).toBe(false);
    expect(tooGreat.range).toEqual({ greaterThan: null, lessThan: 10 });
    const tooSmall = checked('0');
    expect(tooSmall.eventRc).toBe(false);
    expect(tooSmall.range).toEqual({ greaterThan: 0, lessThan: null });
    const fine = checked(5);
    expect(fine.eventRc).toBe(true);
    expect(fine.range).toBeNull();
  });

  it('util.printf fills its mask', () => {
    const printed = (mask: string, args: string): Value => {
      const sandbox = formOf({});
      run(`event.value = util.printf(${[JSON.stringify(mask), ...args.split(',').filter(Boolean)].join(', ')});`, sandbox);
      return sandbox.eventValue;
    };
    expect(printed('%,0.2f', '1234.5')).toBe('1,234.50');
    expect(printed('%08.2f', '-3.5')).toBe('-0003.50');
    expect(printed('%05d', '42')).toBe('00042');
    expect(printed('%s has %d apples', '"Ann", 3')).toBe('Ann has 3 apples');
    expect(printed('%x', '255')).toBe('ff');
    expect(printed('100%%', '')).toBe('100%');
  });

  it.each([20_000, 40_000, 80_000, 160_000])(
    'parseFormNumber handles adversarial %i-char input without quadratic backtracking (#51)',
    (n) => {
      const dotRun = `.${'x'.repeat(n)}1`;
      const digitRun = `${'1'.repeat(n)}x`;
      const start = performance.now();
      expect(Number.isNaN(parseFormNumber(dotRun))).toBe(true);
      expect(Number.isNaN(parseFormNumber(digitRun))).toBe(true);
      const elapsed = performance.now() - start;
      // Generous ceiling prevents CI jitter while still catching quadratic backtracking (multi-second on 160k).
      expect(elapsed).toBeLessThan(1_000);
      expect(MAX_NUMBER_TEXT_LENGTH).toBeGreaterThanOrEqual(64);
    },
  );

  it('util.printf rejects adversarial flag-digit masks in linear steps without backtracking (#51 sibling)', () => {
    const mask = `%${'0'.repeat(40_000)}!`;
    const sandbox = formOf({ mask }, 'kept');
    const budget = createScriptBudget(STEP_BUDGET, 2_000);
    const start = performance.now();
    let caught: unknown;
    try {
      runScript(parseScript('event.value = util.printf(this.getField("mask").value, 1);'), sandbox, budget);
    } catch (error) {
      caught = error;
    }
    const elapsed = performance.now() - start;
    expect(caught).toBeInstanceOf(ScriptError);
    expect((caught as ScriptError).kind).toBe('failure');
    expect(budget.steps).toBeLessThan(45_000);
    expect(budget.timedOut).toBe(false);
    expect(elapsed).toBeLessThan(1_000);
    expect(sandbox.eventValue).toBe('kept');
  });

  it('caps alert text and error message arguments leaving the sandbox (#52)', () => {
    const huge = 'a'.repeat(100_000);
    const alertBox = formOf({}, huge);
    run('app.alert(event.value);', alertBox);
    expect(alertBox.alerts).toHaveLength(1);
    expect(alertBox.alerts[0]!.length).toBeLessThanOrEqual(MAX_ALERT_LENGTH);

    const failBox = formOf({}, huge);
    const error = stopped('event.value = event.value.noSuchMember;', failBox);
    expect(error.kind).toBe('failure');
    expect(error.detail.length).toBeLessThanOrEqual(MAX_MESSAGE_ARG_LENGTH + 80);
  });
});
