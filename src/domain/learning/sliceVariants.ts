/**
 * Readiness variants for the first two repairs, generated from one parameter
 * object so prompt wording, answer and (later) hints cannot disagree.
 * Geometry and reward never depend on the variant.
 */
import { rational, type Rational, type ResponseSchema } from '../math/rational.ts';

export type SliceSkillId =
  | 'count_objects'
  | 'add_within_20'
  | 'multiply_facts'
  | 'divide_equal'
  | 'fraction_of_quantity'
  | 'ratio_share';

export interface VariantInstance {
  readonly skillId: SliceSkillId;
  readonly prompt: string;
  readonly schema: ResponseSchema;
  readonly answer: readonly Rational[];
}

const UNIT_FRACTION_WORD: Readonly<Record<number, string>> = { 2: 'one half', 3: 'one third', 4: 'one quarter' };
const NUMBER_WORD: Readonly<Record<number, string>> = { 2: 'two', 3: 'three', 4: 'four' };

function exactDiv(a: number, b: number, what: string): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || b <= 0 || a % b !== 0) {
    throw new RangeError(`${what}: ${a} is not evenly divisible by ${b}`);
  }
  return a / b;
}

const one = (n: number): readonly Rational[] => [rational(n)];
const num: ResponseSchema = { kind: 'number' };

export interface BridgePlanParams {
  readonly rows: number;
  readonly length: number;
  readonly fractionDenominator: number;
  readonly sourceEnergy: number;
  readonly ratio: readonly [number, number];
}

export function bridgeVariants(p: BridgePlanParams): VariantInstance[] {
  const total = p.rows * p.length;
  const fractionWord = UNIT_FRACTION_WORD[p.fractionDenominator];
  if (!fractionWord) throw new RangeError('unsupported fraction denominator');
  const parts = p.ratio[0] + p.ratio[1];
  const unit = exactDiv(p.sourceEnergy, parts, 'ratio share');
  const additionTerms = Array.from({ length: p.rows }, () => p.length).reduce((a, b) => a + b, 0);
  return [
    { skillId: 'count_objects', prompt: 'Count the highlighted deck tiles.', schema: num, answer: one(total) },
    {
      skillId: 'add_within_20',
      prompt: `There are ${p.length} tiles in each of ${p.rows} rows. How many in all?`,
      schema: num,
      answer: one(additionTerms),
    },
    { skillId: 'multiply_facts', prompt: `How many deck tiles are in ${p.rows} rows of ${p.length}?`, schema: num, answer: one(total) },
    {
      skillId: 'fraction_of_quantity',
      prompt: `What is ${fractionWord} of the ${total} deck tiles?`,
      schema: num,
      answer: one(exactDiv(total, p.fractionDenominator, 'fraction of deck')),
    },
    {
      skillId: 'ratio_share',
      prompt: `Split ${p.sourceEnergy} units of stabilizer energy between channels A and B in a ${p.ratio[0]}:${p.ratio[1]} ratio.`,
      schema: { kind: 'number_tuple', length: 2 },
      answer: [rational(unit * p.ratio[0]), rational(unit * p.ratio[1])],
    },
  ];
}

export interface WheelParams {
  readonly sourceEnergy: number;
  readonly gardens: number;
}

export function wheelVariants(p: WheelParams): VariantInstance[] {
  const share = exactDiv(p.sourceEnergy, p.gardens, 'equal share');
  const fractionWord = UNIT_FRACTION_WORD[p.gardens];
  const countWord = NUMBER_WORD[p.gardens];
  if (!fractionWord || !countWord) throw new RangeError('unsupported garden count');
  return [
    {
      skillId: 'count_objects',
      prompt: `Count ${share} marked containers in each of ${p.gardens} groups. How many containers in all?`,
      schema: num,
      answer: one(share * p.gardens),
    },
    {
      skillId: 'add_within_20',
      prompt: `${Array.from({ length: p.gardens }, () => String(share)).join(' + ')} = ?`,
      schema: num,
      answer: one(share * p.gardens),
    },
    {
      skillId: 'divide_equal',
      prompt: `Share ${p.sourceEnergy} units equally among ${p.gardens} gardens. How many per garden?`,
      schema: num,
      answer: one(share),
    },
    {
      skillId: 'fraction_of_quantity',
      prompt: `Each garden receives ${fractionWord} of ${p.sourceEnergy} units. How many units is that?`,
      schema: num,
      answer: one(share),
    },
    {
      skillId: 'ratio_share',
      prompt: `Split ${p.sourceEnergy} units into ${countWord} equal shares (${Array.from({ length: p.gardens }, () => '1').join(':')}). Give all ${countWord} shares.`,
      schema: { kind: 'number_tuple', length: p.gardens },
      answer: Array.from({ length: p.gardens }, () => rational(share)),
    },
  ];
}
