/**
 * Exact rational arithmetic and strict child-response parsing.
 * No floating point equality, no eval. Values are normalized:
 * denominator > 0, gcd(|num|, den) = 1.
 */
export interface Rational {
  readonly num: bigint;
  readonly den: bigint;
}

const abs = (v: bigint): bigint => (v < 0n ? -v : v);

export function gcd(a: bigint, b: bigint): bigint {
  let x = abs(a);
  let y = abs(b);
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

export function rational(num: bigint | number, den: bigint | number = 1n): Rational {
  const n = typeof num === 'bigint' ? num : toBigIntStrict(num);
  const d = typeof den === 'bigint' ? den : toBigIntStrict(den);
  if (d === 0n) throw new RangeError('Denominator must not be zero');
  const sign = d < 0n ? -1n : 1n;
  const g = gcd(n, d) || 1n;
  return { num: (sign * n) / g, den: (sign * d) / g };
}

function toBigIntStrict(v: number): bigint {
  if (!Number.isSafeInteger(v)) throw new RangeError(`Not a safe integer: ${v}`);
  return BigInt(v);
}

export const equals = (a: Rational, b: Rational): boolean => a.num * b.den === b.num * a.den;
export const add = (a: Rational, b: Rational): Rational => rational(a.num * b.den + b.num * a.den, a.den * b.den);
export const mul = (a: Rational, b: Rational): Rational => rational(a.num * b.num, a.den * b.den);
export const isInteger = (a: Rational): boolean => a.den === 1n;
export const toString = (a: Rational): string => (a.den === 1n ? a.num.toString() : `${a.num}/${a.den}`);

export type NumberForm = 'integer' | 'decimal' | 'fraction' | 'mixed';
export type ParseFailure = 'empty' | 'too_long' | 'invalid_format' | 'zero_denominator';
export type ParseResult =
  | { ok: true; value: Rational; form: NumberForm; simplified: boolean }
  | { ok: false; reason: ParseFailure };

export const MAX_INPUT_LENGTH = 24;

const INTEGER = /^([+-]?)(\d+)$/;
const DECIMAL = /^([+-]?)(\d*)\.(\d+)$/;
const FRACTION = /^([+-]?)(\d+) ?\/ ?(\d+)$/;
const MIXED = /^([+-]?)(\d+) (\d+) ?\/ ?(\d+)$/;

/**
 * Parse one typed number. Accepts integers, decimals ("0.5", ".5"),
 * fractions ("3/4") and proper mixed numbers ("1 1/2"). Rejects exponents,
 * thousands separators, decimal commas, Infinity/NaN, hex and anything else.
 */
export function parseExactNumber(raw: string): ParseResult {
  const text = raw
    .replace(/[−–]/g, '-') // unicode minus / en dash typed by some keyboards
    .replace(/⁄/g, '/') // fraction slash
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
  if (text.length === 0) return { ok: false, reason: 'empty' };
  if (text.length > MAX_INPUT_LENGTH) return { ok: false, reason: 'too_long' };

  let m = INTEGER.exec(text);
  if (m) {
    return { ok: true, value: rational(signed(m[1], BigInt(m[2]!))), form: 'integer', simplified: true };
  }
  m = DECIMAL.exec(text);
  if (m) {
    const whole = m[2] === '' ? 0n : BigInt(m[2]!);
    const fracDigits = m[3]!;
    const scale = 10n ** BigInt(fracDigits.length);
    const num = whole * scale + BigInt(fracDigits);
    return { ok: true, value: rational(signed(m[1], num), scale), form: 'decimal', simplified: true };
  }
  m = FRACTION.exec(text);
  if (m) {
    const n = BigInt(m[2]!);
    const d = BigInt(m[3]!);
    if (d === 0n) return { ok: false, reason: 'zero_denominator' };
    return { ok: true, value: rational(signed(m[1], n), d), form: 'fraction', simplified: gcd(n, d) === 1n };
  }
  m = MIXED.exec(text);
  if (m) {
    const whole = BigInt(m[2]!);
    const n = BigInt(m[3]!);
    const d = BigInt(m[4]!);
    if (d === 0n) return { ok: false, reason: 'zero_denominator' };
    if (n >= d || n === 0n) return { ok: false, reason: 'invalid_format' }; // "2 5/4" is ambiguous for children
    return { ok: true, value: rational(signed(m[1], whole * d + n), d), form: 'mixed', simplified: gcd(n, d) === 1n };
  }
  return { ok: false, reason: 'invalid_format' };
}

function signed(sign: string | undefined, v: bigint): bigint {
  return sign === '-' ? -v : v;
}

// ---------------------------------------------------------------------------
// Response evaluation against an exact expected answer.

export type ResponseSchema =
  | { kind: 'number'; requireSimplified?: boolean }
  | { kind: 'number_tuple'; length: number };

export type Evaluation =
  | { status: 'correct'; normalized: string }
  | { status: 'incorrect'; normalized: string }
  | { status: 'equivalent_not_simplified'; normalized: string }
  | { status: 'invalid'; reason: ParseFailure | 'wrong_count'; field: number };

export function evaluateResponse(
  schema: ResponseSchema,
  expected: readonly Rational[],
  inputs: readonly string[],
): Evaluation {
  const count = schema.kind === 'number' ? 1 : schema.length;
  if (expected.length !== count) throw new Error('Expected answer does not match schema');
  if (inputs.length !== count) return { status: 'invalid', reason: 'wrong_count', field: inputs.length };

  const parsed: Rational[] = [];
  let simplified = true;
  for (let i = 0; i < count; i++) {
    const r = parseExactNumber(inputs[i]!);
    if (!r.ok) return { status: 'invalid', reason: r.reason, field: i };
    parsed.push(r.value);
    simplified &&= r.simplified;
  }
  const normalized = parsed.map(toString).join(', ');
  const allEqual = parsed.every((p, i) => equals(p, expected[i]!));
  if (!allEqual) return { status: 'incorrect', normalized };
  if (schema.kind === 'number' && schema.requireSimplified && !simplified) {
    return { status: 'equivalent_not_simplified', normalized };
  }
  return { status: 'correct', normalized };
}
