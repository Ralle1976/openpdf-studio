/**
 * The run of a form script inside the sandbox (§11.1).
 *
 * The tree of a script is walked statement by statement, and every step is
 * counted: a script that never ends stops at its budget, one that calls itself
 * without an end stops at the depth, and the field keeps its value. A run
 * reaches the form through the `Sandbox` it is handed and through nothing else.
 */
import { ScriptError } from './formScriptLex';
import type { ScriptReason } from './formScriptLex';
import type { ExpressionNode, ScriptProgram, StatementNode } from './formScriptAst';
import type { Sandbox } from './formScriptBuiltins';
import { rootObjects } from './formScriptHost';
import { memberOf, placeOf, writeMember } from './formScriptPlaces';
import {
  applyOperator,
  charge,
  describe,
  emptyArray,
  isHostObject,
  isUserFunction,
  MAX_ARRAY_LENGTH,
  setArrayPlace,
  setMeter,
  toNumber,
  toText,
  truthy,
  typeofValue,
} from './formScriptValues';
import type { UserFunction, Value } from './formScriptValues';

/** The steps one run may take; a calculation of a form takes a few hundred. */
export const STEP_BUDGET = 50_000;
/** The calls one run may stack: a function that calls itself without an end stops here. */
export const MAX_CALL_DEPTH = 24;
/** How many steps elapse between wall-clock deadline checks. */
const CLOCK_CHECK_STRIDE = 256;

const defaultNow = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

/** Shared document-wide step and wall-clock budget across all script runs of one form resolution. */
export interface ScriptBudget {
  /** Total steps spent so far across the document resolution. */
  steps: number;
  /** Maximum total steps allowed across the document resolution. */
  readonly maxSteps: number;
  /** Wall-clock limit in milliseconds (reported when exceeded). */
  readonly timeLimitMs: number;
  /** Deadline timestamp on the same clock as `now()`. */
  readonly deadline: number;
  /** Monotonic clock in milliseconds. */
  readonly now: () => number;
  /** Steps remaining before the next clock check. */
  nextClockCheck: number;
  /** Latched once the deadline passes so subsequent fields stop immediately without extra clock calls. */
  timedOut: boolean;
}

/** Creates a shared document-wide step and wall-clock budget for one resolution pass. */
export function createScriptBudget(
  maxSteps: number,
  timeLimitMs: number,
  now: () => number = defaultNow,
): ScriptBudget {
  return {
    steps: 0,
    maxSteps,
    timeLimitMs,
    deadline: now() + timeLimitMs,
    now,
    nextClockCheck: CLOCK_CHECK_STRIDE,
    timedOut: false,
  };
}

/** Throws a limit `ScriptError` if the shared document budget has run out of steps or time. */
export function checkBudget(budget: ScriptBudget): void {
  if (budget.timedOut) {
    throw ScriptError.of('limit', 'the form took longer than {limit} ms', { limit: budget.timeLimitMs });
  }
  if (budget.steps >= budget.maxSteps) {
    throw ScriptError.of('limit', 'the form took more than {budget} steps', { budget: budget.maxSteps });
  }
  if (budget.now() >= budget.deadline) {
    budget.timedOut = true;
    throw ScriptError.of('limit', 'the form took longer than {limit} ms', { limit: budget.timeLimitMs });
  }
}

const ASSIGNMENTS = new Set(['=', '+=', '-=', '*=', '/=', '%=']);

const failure = (word: string, args: ScriptReason['args'] = {}): ScriptError =>
  ScriptError.of('failure', word, args);

/** The names of one function: above it stands the script, and a block makes no scope of its own. */
class Scope {
  private readonly values = new Map<string, Value>();

  constructor(readonly parent: Scope | null, entries?: ReadonlyMap<string, Value>) {
    for (const [name, value] of entries ?? []) this.values.set(name, value);
  }

  has(name: string): boolean {
    return this.values.has(name) || (this.parent?.has(name) ?? false);
  }

  get(name: string): Value {
    const owner = this.ownerOf(name);
    return owner ? owner.values.get(name)! : undefined;
  }

  set(name: string, value: Value): void {
    const owner = this.ownerOf(name);
    if (!owner) throw failure('"{name}" is not declared', { name });
    owner.values.set(name, value);
  }

  declare(name: string, value: Value): void {
    this.values.set(name, value);
  }

  private ownerOf(name: string): Scope | null {
    if (this.values.has(name)) return this;
    return this.parent ? this.parent.ownerOf(name) : null;
  }
}

interface Run {
  sandbox: Sandbox;
  /** The scope of the script; a function sees it and no other. */
  globals: Scope;
  steps: number;
  depth: number;
  returned: Value;
  budget: ScriptBudget | null;
}

/**
 * Runs a parsed script for the field of the sandbox.
 *
 * The result stands in `sandbox.eventValue`, a refusal in `sandbox.eventRc`,
 * the hints in `sandbox.alerts` and `sandbox.range`. Throws a `ScriptError`
 * when the script fails or stops at a limit; what it wrote until then is not
 * a result — the caller keeps the value the field had.
 */
export function runScript(program: ScriptProgram, sandbox: Sandbox, budget?: ScriptBudget): void {
  if (budget) checkBudget(budget);
  // What a run writes stands in a copy first: a run that stops leaves no half of a value behind.
  const working: Sandbox = { ...sandbox, alerts: [], range: null };
  const globals = new Scope(null, rootObjects(working));
  const run: Run = { sandbox: working, globals, steps: 0, depth: 0, returned: undefined, budget: budget ?? null };
  // What a script builds or walks is charged to the same budget as its steps.
  setMeter((steps) => tick(run, steps));
  try {
    declareFunctions(program.body, globals);
    for (const statement of program.body) {
      if (execute(statement, globals, run)) break;
    }
  } catch (error) {
    // A built-in of the platform may throw its own error; the run reports it in one word.
    if (error instanceof ScriptError) throw error;
    throw failure('the script failed in a way the sandbox did not foresee: {message}', {
      message: error instanceof Error ? error.message : String(error),
    });
  } finally {
    setMeter(null);
  }
  sandbox.eventValue = working.eventValue;
  sandbox.eventRc = working.eventRc;
  sandbox.alerts.push(...working.alerts);
  sandbox.range = working.range;
}

/** Counts `steps` of the run; one where none are named. */
function tick(run: Run, steps = 1): void {
  run.steps += steps;
  if (run.budget) {
    if (run.budget.steps + steps > run.budget.maxSteps) {
      run.budget.steps = run.budget.maxSteps;
      throw ScriptError.of('limit', 'the form took more than {budget} steps', {
        budget: run.budget.maxSteps,
      });
    }
    run.budget.steps += steps;
    run.budget.nextClockCheck -= steps;
    if (run.budget.nextClockCheck <= 0) {
      run.budget.nextClockCheck = CLOCK_CHECK_STRIDE;
      if (run.budget.now() >= run.budget.deadline) {
        run.budget.timedOut = true;
        throw ScriptError.of('limit', 'the form took longer than {limit} ms', {
          limit: run.budget.timeLimitMs,
        });
      }
    }
  }
  if (run.steps > STEP_BUDGET) {
    throw ScriptError.of('limit', 'the run took more than {budget} steps', { budget: STEP_BUDGET });
  }
}

/** Runs a statement; true when a `return` ended the function or the script. */
function execute(statement: StatementNode, scope: Scope, run: Run): boolean {
  tick(run);
  switch (statement.type) {
    case 'empty':
      return false;
    case 'block':
      for (const inner of statement.body as readonly StatementNode[]) {
        if (execute(inner, scope, run)) return true;
      }
      return false;
    case 'var':
      for (const { name, init } of statement.declarations!) {
        scope.declare(name, init ? evaluate(init, scope, run) : undefined);
      }
      return false;
    case 'expr':
      evaluate(statement.expression!, scope, run);
      return false;
    case 'if':
      if (truthy(evaluate(statement.test!, scope, run))) return execute(statement.consequent!, scope, run);
      return statement.alternate ? execute(statement.alternate, scope, run) : false;
    case 'for':
    case 'while':
      return loop(statement, scope, run);
    case 'function':
      // The functions of a block stand from its start; the declaration itself does nothing here.
      return false;
    case 'return':
      run.returned = statement.argument ? evaluate(statement.argument, scope, run) : undefined;
      return true;
  }
}

/** The two loops of the subset: a `for` with its first part, and a `while`. */
function loop(statement: StatementNode, scope: Scope, run: Run): boolean {
  if (statement.type === 'for' && statement.init) {
    if (statement.init.type === 'var') execute(statement.init, scope, run);
    else if (statement.init.type === 'expr') evaluate(statement.init.expression!, scope, run);
  }
  for (;;) {
    tick(run);
    if (statement.test && !truthy(evaluate(statement.test, scope, run))) return false;
    if (execute(statement.body as StatementNode, scope, run)) return true;
    if (statement.update) evaluate(statement.update, scope, run);
  }
}

function evaluate(node: ExpressionNode, scope: Scope, run: Run): Value {
  tick(run);
  switch (node.type) {
    case 'literal':
      return node.value as Value;
    case 'name':
      if (!scope.has(node.name!)) throw failure('"{name}" is not declared', { name: String(node.name) });
      return scope.get(node.name!);
    case 'array':
      return newArray(node.elements!.map((element) => evaluate(element, scope, run)));
    case 'newArray': {
      const args = node.elements!.map((element) => evaluate(element, scope, run));
      if (args.length === 1 && typeof args[0] === 'number') return newArray(undefined, args[0]);
      return newArray(args);
    }
    case 'unary': {
      const value = evaluate(node.argument!, scope, run);
      if (node.name === '!') return !truthy(value);
      if (node.name === '+') return toNumber(value);
      if (node.name === '-') return -toNumber(value);
      return typeofValue(value);
    }
    case 'update': {
      const before = toNumber(readTarget(node.argument!, scope, run));
      const after = node.name === '++' ? before + 1 : before - 1;
      assignTo(node.argument!, after, scope, run);
      return node.prefix ? after : before;
    }
    case 'binary':
      return binary(node, scope, run);
    case 'logical': {
      const left = evaluate(node.left!, scope, run);
      // The right side is read only where it decides: a field that is missing stays unread.
      if (node.name === '&&') return truthy(left) ? evaluate(node.right!, scope, run) : left;
      return truthy(left) ? left : evaluate(node.right!, scope, run);
    }
    case 'cond':
      return truthy(evaluate(node.test!, scope, run))
        ? evaluate(node.consequent!, scope, run)
        : evaluate(node.alternate!, scope, run);
    case 'member':
      return memberOf(evaluate(node.object!, scope, run), node.name!, run.sandbox);
    case 'index':
      return placeOf(
        evaluate(node.object!, scope, run),
        evaluate(node.argument!, scope, run),
        run.sandbox,
      );
    case 'call': {
      const callee = evaluate(node.callee!, scope, run);
      const args = node.args!.map((argument) => evaluate(argument, scope, run));
      if (isHostObject(callee)) {
        if (!callee.call) throw failure('{what} is not a function', { what: describe(callee) });
        return callee.call(args);
      }
      if (isUserFunction(callee)) return invoke(callee, args, run);
      throw failure('{what} is not a function', { what: describe(callee) });
    }
  }
}

/** `new Array(n)` is `n` empty places; every other array is built of its values. */
function newArray(items: readonly Value[] | undefined, length = 0): readonly Value[] {
  if (items && items.length > MAX_ARRAY_LENGTH) {
    throw ScriptError.of('limit', 'an array of {count} places is too long', { count: items.length });
  }
  const made = items ?? emptyArray(length);
  charge(made.length);
  return made;
}

function binary(node: ExpressionNode, scope: Scope, run: Run): Value {
  const operator = node.name!;
  if (!ASSIGNMENTS.has(operator)) {
    return applyOperator(operator, evaluate(node.left!, scope, run), evaluate(node.right!, scope, run));
  }
  // A compound assignment reads its place once and writes it once.
  const before = operator === '=' ? undefined : readTarget(node.left!, scope, run);
  const right = evaluate(node.right!, scope, run);
  const value = operator === '=' ? right : applyOperator(operator.slice(0, -1), before!, right);
  assignTo(node.left!, value, scope, run);
  return value;
}

/** Reads the value of a place a script writes to. */
function readTarget(target: ExpressionNode, scope: Scope, run: Run): Value {
  if (target.type === 'name') {
    if (!scope.has(target.name!)) throw failure('"{name}" is not declared', { name: String(target.name) });
    return scope.get(target.name!);
  }
  return evaluate(target, scope, run);
}

function assignTo(target: ExpressionNode, value: Value, scope: Scope, run: Run): void {
  if (target.type === 'name') {
    scope.set(target.name!, value);
    return;
  }
  if (target.type === 'member') {
    writeMember(evaluate(target.object!, scope, run), target.name!, value);
    return;
  }
  if (target.type !== 'index') throw failure('this value cannot be assigned');

  const place = toNumber(evaluate(target.argument!, scope, run));
  const holder = target.object!;
  // An array is a value of the sandbox: a place is written by building the array anew.
  if (holder.type === 'name' || holder.type === 'index') {
    const items = evaluate(holder, scope, run);
    const next = Array.isArray(items) ? setArrayPlace(items, place, value) : undefined;
    if (next) {
      if (holder.type === 'name') scope.set(holder.name!, next);
      else assignTo(holder, next, scope, run);
      return;
    }
  }
  writeMember(evaluate(holder, scope, run), toText(place), value);
}

/** The functions of a block stand from its start, as in JavaScript; the other statements run in order. */
function declareFunctions(body: readonly StatementNode[], scope: Scope): void {
  // The body is walked at every call, whatever it does first.
  charge(body.length);
  for (const statement of body) {
    if (statement.type === 'function') {
      scope.declare(statement.name!, {
        script: 'function',
        params: statement.params!,
        body: statement.body as readonly StatementNode[],
      });
    }
  }
}

function invoke(functionValue: UserFunction, args: readonly Value[], run: Run): Value {
  run.depth += 1;
  try {
    if (run.depth > MAX_CALL_DEPTH) {
      throw ScriptError.of('limit', 'the calls nest deeper than {depth}', { depth: MAX_CALL_DEPTH });
    }
    const scope = new Scope(run.globals);
    functionValue.params.forEach((param, index) => scope.declare(param, args[index]));
    declareFunctions(functionValue.body, scope);
    for (const statement of functionValue.body) {
      if (execute(statement, scope, run)) break;
    }
    const result = run.returned;
    run.returned = undefined;
    return result;
  } finally {
    run.depth -= 1;
  }
}
