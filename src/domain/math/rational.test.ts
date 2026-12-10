import { describe, expect, it } from 'vitest';
import { add, equals, evaluateResponse, mul, parseExactNumber, rational, toString } from './rational.ts';

describe('rational', () => {
  it('normalizes sign and gcd', () => {
    expect(rational(6, -8)).toEqual({ num: -3n, den: 4n });
    expect(rational(0, 5)).toEqual({ num: 0n, den: 1n });
    expect(() => rational(1, 0)).toThrow();
    expect(() => rational(0.5)).toThrow();
  });
  it('adds and multiplies exactly (no float drift)', () => {
    expect(equals(add(rational(1, 10), rational(2, 10)), rational(3, 10))).toBe(true);
    expect(toString(mul(rational(2, 3), rational(9, 4)))).toBe('3/2');
  });
  it('handles big values without overflow', () => {
    const big = rational(BigInt(Number.MAX_SAFE_INTEGER) * 10n, 10n);
    expect(big.num).toBe(BigInt(Number.MAX_SAFE_INTEGER));
  });
});

describe('parseExactNumber', () => {
  const ok = (s: string) => {
    const r = parseExactNumber(s);
    if (!r.ok) throw new Error(`expected ${s} to parse, got ${r.reason}`);
    return toString(r.value);
  };
  it.each([
    ['12', '12'], [' 12 ', '12'], ['+7', '7'], ['-3', '-3'], ['−3', '-3'], ['007', '7'],
    ['0.5', '1/2'], ['.25', '1/4'], ['-1.75', '-7/4'], ['12.0', '12'],
    ['3/4', '3/4'], ['6/8', '3/4'], ['3 / 4', '3/4'], ['-2/6', '-1/3'], ['1⁄2', '1/2'],
    ['1 1/2', '3/2'], ['-2 3/4', '-11/4'],
  ])('accepts %j as %s', (input, expected) => expect(ok(input)).toBe(expected));

  it.each([
    ['', 'empty'], ['   ', 'empty'], ['1e3', 'invalid_format'], ['Infinity', 'invalid_format'], ['NaN', 'invalid_format'],
    ['0x10', 'invalid_format'], ['1,000', 'invalid_format'], ['1,5', 'invalid_format'], ['3.', 'invalid_format'],
    ['1/0', 'zero_denominator'], ['2 5/4', 'invalid_format'], ['2 0/4', 'invalid_format'], ['12 apples', 'invalid_format'],
    ['1+1', 'invalid_format'], ['--2', 'invalid_format'], ['1234567890123456789012345', 'too_long'],
  ])('rejects %j (%s)', (input, reason) => {
    const r = parseExactNumber(input);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe(reason);
  });

  it('marks unsimplified fractions', () => {
    const r = parseExactNumber('6/8');
    expect(r.ok && r.simplified).toBe(false);
  });

  it('round-trips every fraction n/d for 0<=n<=24, 1<=d<=12 against an independent oracle', () => {
    for (let n = 0; n <= 24; n++) for (let d = 1; d <= 12; d++) {
      const r = parseExactNumber(`${n}/${d}`);
      expect(r.ok).toBe(true);
      if (r.ok) expect(Number(r.value.num) * d).toBe(n * Number(r.value.den));
    }
  });
});

describe('evaluateResponse', () => {
  const twelve = [rational(12)];
  it('grades single numbers', () => {
    expect(evaluateResponse({ kind: 'number' }, twelve, ['12']).status).toBe('correct');
    expect(evaluateResponse({ kind: 'number' }, twelve, ['24/2']).status).toBe('correct');
    expect(evaluateResponse({ kind: 'number' }, twelve, ['11']).status).toBe('incorrect');
    expect(evaluateResponse({ kind: 'number' }, twelve, ['twelve'])).toEqual({ status: 'invalid', reason: 'invalid_format', field: 0 });
    expect(evaluateResponse({ kind: 'number' }, twelve, ['']).status).toBe('invalid');
  });
  it('enforces simplification only when asked', () => {
    const half = [rational(1, 2)];
    expect(evaluateResponse({ kind: 'number' }, half, ['2/4']).status).toBe('correct');
    expect(evaluateResponse({ kind: 'number', requireSimplified: true }, half, ['2/4']).status).toBe('equivalent_not_simplified');
    expect(evaluateResponse({ kind: 'number', requireSimplified: true }, half, ['1/2']).status).toBe('correct');
  });
  it('grades ordered tuples (ratio shares)', () => {
    const shares = [rational(4), rational(8)];
    const schema = { kind: 'number_tuple', length: 2 } as const;
    expect(evaluateResponse(schema, shares, ['4', '8']).status).toBe('correct');
    expect(evaluateResponse(schema, shares, ['8', '4']).status).toBe('incorrect');
    expect(evaluateResponse(schema, shares, ['4']).status).toBe('invalid');
    expect(evaluateResponse(schema, shares, ['4', 'x'])).toEqual({ status: 'invalid', reason: 'invalid_format', field: 1 });
  });
});
