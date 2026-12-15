/**
 * The order of the calculations of a form (§11.3).
 *
 * A field is calculated after the calculated fields its script reads (Kahn's
 * algorithm); among the fields that are ready, the ones the order of
 * calculation of the form names (`/CO`) come first, and the others as the
 * form lists them. What is left when nothing is ready reads itself: a circle.
 * A field outside every circle that reads one is blocked by it.
 *
 * The graph is walked without a stack of its own. A form of thousands of
 * fields, in one chain or in one circle, is ordered as flatly as a small one.
 */
import type { FormField } from './acroform';
import type { ScriptProgram } from './formScriptAst';

/** What the order needs of a rule: the field it calculates and the fields its script reads. */
export interface Ordered {
  readonly field: Pick<FormField, 'name' | 'script'>;
  readonly program: Pick<ScriptProgram, 'dependencies'>;
}

/** A field and the calculated fields it reads, in the order the form wants them. */
export interface Order<T> {
  /** The fields that come to rest, each after the fields it reads. */
  readonly order: readonly T[];
  /** The circles: fields that read each other, none of them calculated. */
  readonly circles: readonly (readonly T[])[];
  /** The fields outside every circle that read one, with the circle they read. */
  readonly blocked: ReadonlyMap<T, readonly T[]>;
}

/** The ready places of a list, the least first. */
class Ready {
  private readonly places: number[] = [];

  get size(): number {
    return this.places.length;
  }

  enter(place: number): void {
    this.places.push(place);
    for (let at = this.places.length - 1; at > 0; ) {
      const above = (at - 1) >> 1;
      if (this.places[above]! <= this.places[at]!) break;
      [this.places[at], this.places[above]] = [this.places[above]!, this.places[at]!];
      at = above;
    }
  }

  leave(): number {
    const first = this.places[0]!;
    const last = this.places.pop()!;
    if (this.places.length > 0) {
      this.places[0] = last;
      for (let at = 0; ; ) {
        const left = at * 2 + 1;
        if (left >= this.places.length) break;
        const right = left + 1;
        const below = right < this.places.length && this.places[right]! < this.places[left]! ? right : left;
        if (this.places[at]! <= this.places[below]!) break;
        [this.places[at], this.places[below]] = [this.places[below]!, this.places[at]!];
        at = below;
      }
    }
    return first;
  }
}

/**
 * The groups of nodes that read each other (Tarjan's algorithm), each as
 * tight as it can be: the walk keeps its own stack instead of the stack of
 * the engine, so a long chain of reads ends in no overflow.
 */
function components<T>(nodes: readonly T[], readsOf: (node: T) => readonly T[]): T[][] {
  const index = new Map<T, number>();
  const low = new Map<T, number>();
  const onStack = new Set<T>();
  const stack: T[] = [];
  const groups: T[][] = [];
  let next = 0;
  for (const root of nodes) {
    if (index.has(root)) continue;
    // Every frame: the node it stands on and the read it stands at.
    const frames = [{ node: root, reads: readsOf(root), at: 0 }];
    index.set(root, next);
    low.set(root, next);
    next += 1;
    stack.push(root);
    onStack.add(root);
    while (frames.length > 0) {
      const frame = frames[frames.length - 1]!;
      if (frame.at < frame.reads.length) {
        const read = frame.reads[frame.at]!;
        frame.at += 1;
        if (!index.has(read)) {
          index.set(read, next);
          low.set(read, next);
          next += 1;
          stack.push(read);
          onStack.add(read);
          frames.push({ node: read, reads: readsOf(read), at: 0 });
        } else if (onStack.has(read)) {
          low.set(frame.node, Math.min(low.get(frame.node)!, index.get(read)!));
        }
        continue;
      }
      frames.pop();
      const parent = frames[frames.length - 1];
      if (parent) low.set(parent.node, Math.min(low.get(parent.node)!, low.get(frame.node)!));
      // A node that is its own root closes the group it started.
      if (low.get(frame.node) === index.get(frame.node)) {
        const group: T[] = [];
        for (let member = stack.pop(); ; member = stack.pop()) {
          onStack.delete(member!);
          group.push(member!);
          if (member === frame.node) break;
        }
        groups.push(group);
      }
    }
  }
  return groups;
}

export function orderOf<T extends Ordered>(rules: readonly T[]): Order<T> {
  const byName = new Map(rules.map((rule) => [rule.field.name, rule]));
  const readsOf = (rule: T): T[] =>
    rule.program.dependencies.flatMap((name) => {
      const read = byName.get(name);
      return read ? [read] : [];
    });
  // The sort is stable: a field the form names comes where the form lists it among its equals.
  const wanted = [...rules].sort(
    (left, right) => (left.field.script?.order ?? Infinity) - (right.field.script?.order ?? Infinity),
  );
  const place = new Map(wanted.map((rule, index) => [rule, index]));

  // Kahn: of the fields that are ready, the one with the first place is taken.
  const readers = new Map(wanted.map((rule) => [rule, [] as T[]]));
  const waiting = new Map<T, number>();
  const ready = new Ready();
  for (const rule of wanted) {
    const reads = new Set(readsOf(rule));
    waiting.set(rule, reads.size);
    for (const read of reads) readers.get(read)!.push(rule);
    if (reads.size === 0) ready.enter(place.get(rule)!);
  }
  const order: T[] = [];
  while (ready.size > 0) {
    const rule = wanted[ready.leave()]!;
    order.push(rule);
    for (const reader of readers.get(rule)!) {
      const left = waiting.get(reader)! - 1;
      waiting.set(reader, left);
      if (left === 0) ready.enter(place.get(reader)!);
    }
  }

  const settled = new Set(order);
  const left = wanted.filter((rule) => !settled.has(rule));
  const edges = new Map(left.map((rule) => [rule, readsOf(rule).filter((read) => !settled.has(read))]));

  const circles: T[][] = [];
  const members = new Set<T>();
  for (const group of components(left, (rule) => edges.get(rule)!)) {
    // One field alone is a circle only where it reads itself.
    if (group.length === 1 && !edges.get(group[0]!)!.includes(group[0]!)) continue;
    group.forEach((member) => members.add(member));
    circles.push(group);
  }
  // A circle reads as the form lists its members, and stands where its first member stands.
  circles.forEach((circle) => circle.sort((one, two) => place.get(one)! - place.get(two)!));
  circles.sort((one, two) => place.get(one[0]!)! - place.get(two[0]!)!);

  // From every circle the walk goes backwards over what is left: whoever reads it is blocked by it, by the first circle it reads.
  const blocker = new Map<T, readonly T[]>();
  if (circles.length > 0) {
    const readersOf = new Map(left.map((rule) => [rule, [] as T[]]));
    for (const rule of left) {
      for (const read of edges.get(rule)!) readersOf.get(read)!.push(rule);
    }
    for (const circle of circles) {
      const seen = new Set<T>(circle);
      const stack = [...circle];
      while (stack.length > 0) {
        for (const reader of readersOf.get(stack.pop()!) ?? []) {
          if (seen.has(reader)) continue;
          seen.add(reader);
          if (!members.has(reader) && !blocker.has(reader)) blocker.set(reader, circle);
          stack.push(reader);
        }
      }
    }
  }
  const blocked = new Map(left.filter((rule) => blocker.has(rule)).map((rule) => [rule, blocker.get(rule)!] as const));
  return { order, circles, blocked };
}
