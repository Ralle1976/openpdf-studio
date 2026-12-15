import { describe, expect, it } from 'vitest';

import { orderOf } from '../../src/core/formOrder';
import type { Ordered } from '../../src/core/formOrder';

/** A field that calculates and reads the fields its script names, as the order needs it. */
function reading(name: string, reads: readonly string[], order?: number): Ordered {
  return { field: { name, ...(order === undefined ? {} : { script: { order } }) }, program: { dependencies: reads } };
}

const chain = (count: number): Ordered[] =>
  Array.from({ length: count }, (_unused, index) => reading(`f${index}`, index + 1 < count ? [`f${index + 1}`] : []));

describe('AT-J05 the order of a form of thousands of fields is built without a stack of its own', () => {
  it('a chain of six thousand fields is ordered from its end, each after the field it reads', () => {
    const { order, circles, blocked } = orderOf(chain(6000));
    expect(order).toHaveLength(6000);
    expect(order[0]!.field.name).toBe('f5999');
    expect(order[5999]!.field.name).toBe('f0');
    expect(circles).toEqual([]);
    expect(blocked.size).toBe(0);
  });

  it('ten thousand fields in one circle are named as one circle, and nothing is calculated', () => {
    const count = 10_000;
    const ring = Array.from({ length: count }, (_unused, index) => reading(`f${index}`, [`f${(index + 1) % count}`]));
    const { order, circles } = orderOf(ring);
    expect(order).toEqual([]);
    expect(circles).toHaveLength(1);
    expect(circles[0]!.map((rule) => rule.field.name)).toEqual(ring.map((rule) => rule.field.name));
  });

  it('a circle that reads a long chain blocks the field that reads it, and the chain is calculated', () => {
    const rules = [...chain(3000), reading('turn', ['return', 'f0']), reading('return', ['turn']), reading('after', ['turn'])];
    const { order, circles, blocked } = orderOf(rules);
    expect(order.map((rule) => rule.field.name)).toEqual(
      Array.from({ length: 3000 }, (_unused, index) => `f${2999 - index}`),
    );
    expect(circles.map((circle) => circle.map((rule) => rule.field.name))).toEqual([['turn', 'return']]);
    expect([...blocked].map(([rule, circle]) => [rule.field.name, circle.map((member) => member.field.name)])).toEqual([
      ['after', ['turn', 'return']],
    ]);
  });
});
