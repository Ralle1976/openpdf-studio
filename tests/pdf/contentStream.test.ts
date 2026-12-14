/**
 * Reading the operators of a content stream.
 *
 * The redaction walks a page with what this reader gives it. A reader that
 * guesses leaves text standing under a black box, so it refuses what it cannot
 * walk — and it says so.
 */
import { describe, expect, it } from 'vitest';

import { readOperators } from '../../src/pdf/contentStream';
import { ContentStreamError } from '../../src/pdf/contentSyntax';

const latin1 = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('the operators of a content stream', () => {
  it('reads the operands of an operator', () => {
    const operators = readOperators(latin1('1 0 0 1 72 760 Tm'));

    expect(operators).toHaveLength(1);
    expect(operators[0]!.name).toBe('Tm');
    expect(operators[0]!.operands.map((operand) => operand.number)).toEqual([1, 0, 0, 1, 72, 760]);
  });

  it('reads a name, a string and a number as themselves', () => {
    const operators = readOperators(latin1('/F1 12 Tf (Hello) Tj'));

    expect(operators.map((operator) => operator.name)).toEqual(['Tf', 'Tj']);
    expect(operators[0]!.operands[0]!.name).toBe('F1');
    expect(operators[1]!.operands[0]!.bytes).toEqual(new Uint8Array([72, 101, 108, 108, 111]));
  });

  it('resolves the escapes of a string', () => {
    const operators = readOperators(latin1('(a\\(b\\)\\n) Tj'));

    expect(operators[0]!.operands[0]!.bytes).toEqual(new Uint8Array([97, 40, 98, 41, 10]));
  });

  it('reads a string in hexadecimal', () => {
    const operators = readOperators(latin1('<50414745> Tj'));

    expect(operators[0]!.operands[0]!.bytes).toEqual(new Uint8Array([80, 65, 71, 69]));
  });

  it('reads the items of an array', () => {
    const operators = readOperators(latin1('[(A) -120 (B)] TJ'));

    const items = operators[0]!.operands[0]!.items ?? [];
    expect(items).toHaveLength(3);
    expect(items[0]!.bytes).toEqual(new Uint8Array([65]));
    expect(items[1]!.number).toBe(-120);
  });

  it('walks past a comment', () => {
    const operators = readOperators(latin1('% a comment\n1 2 m'));

    expect(operators).toHaveLength(1);
    expect(operators[0]!.name).toBe('m');
  });

  it('skips the bytes of an inline image', () => {
    const operators = readOperators(latin1('BI /W 4 /H 4 /L 4 ID \x00\x01\x02\x03 EI 1 2 m'));

    expect(operators.map((operator) => operator.name)).toEqual(['BI', 'EI', 'm']);
  });

  it('refuses a string that runs past the end of the stream', () => {
    expect(() => readOperators(latin1('(unfinished'))).toThrow(ContentStreamError);
  });

  it('refuses a stray delimiter', () => {
    expect(() => readOperators(latin1(')'))).toThrow(ContentStreamError);
  });

  it('refuses an inline image that does not say how long it is', () => {
    expect(() => readOperators(latin1('BI /W 4 ID \x00\x01\x02\x03 EI'))).toThrow(ContentStreamError);
  });
});
