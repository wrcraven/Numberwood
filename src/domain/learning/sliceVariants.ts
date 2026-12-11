/**
 * Readiness variants for the first two repairs. Each variant is generated
 * from one parameter object, so prompt wording, exact answer, hints, worked
 * solution, picture and misconception feedback cannot disagree.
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

/** What the pictured things are called, so captions and explainers talk about the real thing (deck tiles, water containers). */
export interface Things {
  /** 'tile', 'container', 'unit' */
  readonly one: string;
  readonly many: string;
  /** how the whole set is named in a sentence: 'deck tiles', 'energy units' */
  readonly all: string;
  /** what one row of the picture is: 'row', 'group', 'part' */
  readonly group: string;
  readonly groups: string;
  /** what is being worked on, for an explainer's title: 'the deck' */
  readonly topic: string;
  /** the picture's style: deck tiles, water jars, energy or water dots */
  readonly look: 'tiles' | 'jars' | 'energy' | 'water';
}

export const DECK_TILES: Things = { one: 'tile', many: 'tiles', all: 'deck tiles', group: 'row', groups: 'rows', topic: 'the deck', look: 'tiles' };
export const ENERGY_UNITS: Things = { one: 'unit', many: 'units', all: 'energy units', group: 'part', groups: 'parts', topic: 'the energy', look: 'energy' };
export const WATER_CONTAINERS: Things = { one: 'container', many: 'containers', all: 'containers', group: 'group', groups: 'groups', topic: 'the containers', look: 'jars' };
export const WATER_UNITS: Things = { one: 'unit', many: 'units', all: 'units of water', group: 'garden', groups: 'gardens', topic: 'the water', look: 'water' };

/** What the question panel draws. Counts come from the same parameters as the answer. */
export type Representation =
  | { readonly kind: 'array'; readonly rows: number; readonly cols: number; readonly groupsOf?: number; readonly things: Things }
  | { readonly kind: 'shares'; readonly total: number; readonly parts: readonly number[]; readonly labels: readonly string[]; readonly things: Things };

export interface Misconception {
  /** normalized submitted answer, e.g. "6" or "6, 6" */
  readonly answer: string;
  readonly tag: string;
  readonly feedback: string;
}

export interface VariantInstance {
  readonly skillId: SliceSkillId;
  readonly templateId: string;
  readonly prompt: string;
  readonly schema: ResponseSchema;
  readonly answer: readonly Rational[];
  /** short labels for each answer box, e.g. "Channel A" */
  readonly fieldLabels: readonly string[];
  /** ordered: a nudge, a partial step; the worked solution is separate */
  readonly hints: readonly string[];
  readonly worked: string;
  readonly representation: Representation;
  readonly misconceptions: readonly Misconception[];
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
const repeat = (n: number, v: number): number[] => Array.from({ length: n }, () => v);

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
  const [a, b] = [unit * p.ratio[0], unit * p.ratio[1]];
  const rowsSum = repeat(p.rows, p.length).join(' + ');
  const third = exactDiv(total, p.fractionDenominator, 'fraction of deck');
  const deck: Representation = { kind: 'array', rows: p.rows, cols: p.length, things: DECK_TILES };
  return [
    {
      skillId: 'count_objects',
      templateId: 'count_array',
      prompt: 'Count the highlighted deck tiles.',
      schema: num,
      answer: one(total),
      fieldLabels: ['Tiles'],
      hints: [`Count one row first. Then keep counting along the next row.`, `The first row has ${p.length} tiles. Keep going: ${p.length + 1}, ${p.length + 2}, …`],
      worked: `${p.rows === 2 ? 'One row has' : 'Each row has'} ${p.length} tiles. Counting every row gives ${total} tiles.`,
      representation: deck,
      misconceptions: [{ answer: String(p.length), tag: 'counted_one_row', feedback: `That is one row. There ${p.rows === 2 ? 'is another row' : 'are more rows'} to count too.` }],
    },
    {
      skillId: 'add_within_20',
      templateId: 'add_pair',
      prompt: `There are ${p.length} tiles in each of ${p.rows} rows. How many in all?`,
      schema: num,
      answer: one(total),
      fieldLabels: ['Tiles in all'],
      hints: [`Add the rows together: ${rowsSum}.`, `Start at ${p.length} and count on ${p.length} more.`],
      worked: `${rowsSum} = ${total}. The deck needs ${total} tiles.`,
      representation: deck,
      misconceptions: [{ answer: String(p.length), tag: 'one_addend', feedback: 'That is how many are in one row. How many in both rows together?' }],
    },
    {
      skillId: 'multiply_facts',
      templateId: 'multiply_pair',
      prompt: `How many deck tiles are in ${p.rows} rows of ${p.length}?`,
      schema: num,
      answer: one(total),
      fieldLabels: ['Tiles'],
      hints: [`${p.rows} rows of ${p.length} means ${p.rows} groups of ${p.length}.`, `${p.rows} × ${p.length} is the same as ${rowsSum}.`],
      worked: `${p.rows} × ${p.length} = ${total}. The deck needs ${total} tiles.`,
      representation: deck,
      misconceptions: [{ answer: String(p.rows + p.length), tag: 'added_factors', feedback: `It looks like the ${p.rows} and the ${p.length} were added. Each row has ${p.length} tiles, and there are ${p.rows} rows.` }],
    },
    {
      skillId: 'fraction_of_quantity',
      templateId: 'fraction_of_set',
      prompt: `What is ${fractionWord} of the ${total} deck tiles?`,
      schema: num,
      answer: one(third),
      fieldLabels: ['Tiles'],
      hints: [`${fractionWord[0]!.toUpperCase()}${fractionWord.slice(1)} means split the tiles into ${p.fractionDenominator} equal groups.`, `${total} tiles in ${p.fractionDenominator} equal groups. How many in each group?`],
      worked: `${total} ÷ ${p.fractionDenominator} = ${third}, so ${fractionWord} of ${total} is ${third}.`,
      representation: { kind: 'array', rows: p.rows, cols: p.length, groupsOf: third, things: DECK_TILES },
      misconceptions: [
        { answer: String(total * p.fractionDenominator), tag: 'multiplied_not_divided', feedback: `One ${fractionWord.split(' ')[1]} is a smaller part of the deck, so the answer is less than ${total}.` },
        { answer: String(total - p.fractionDenominator), tag: 'subtracted_denominator', feedback: `Not quite. Split all ${total} tiles into ${p.fractionDenominator} equal groups instead.` },
      ],
    },
    {
      skillId: 'ratio_share',
      templateId: 'ratio_allocate',
      prompt: `Split ${p.sourceEnergy} units of stabilizer energy between channels A and B in a ${p.ratio[0]}:${p.ratio[1]} ratio.`,
      schema: { kind: 'number_tuple', length: 2 },
      answer: [rational(a), rational(b)],
      fieldLabels: ['Channel A', 'Channel B'],
      hints: [
        `${p.ratio[0]}:${p.ratio[1]} means B gets ${p.ratio[1]} parts for every ${p.ratio[0]} part A gets. That is ${parts} parts in all.`,
        `${p.sourceEnergy} units ÷ ${parts} parts = ${unit} units in each part.`,
      ],
      worked: `A gets ${p.ratio[0]} part = ${a} units. B gets ${p.ratio[1]} parts = ${b} units. ${a} + ${b} = ${p.sourceEnergy}, so no energy is lost or made up.`,
      representation: { kind: 'shares', total: p.sourceEnergy, parts: [a, b], labels: ['A', 'B'], things: ENERGY_UNITS },
      misconceptions: [
        { answer: `${b}, ${a}`, tag: 'ratio_reversed', feedback: 'Close! Check which channel should get more. B gets the bigger share.' },
        { answer: `${p.sourceEnergy / 2}, ${p.sourceEnergy / 2}`, tag: 'equal_split', feedback: `Those shares are equal. In ${p.ratio[0]}:${p.ratio[1]}, B gets ${p.ratio[1]} times as much as A.` },
        { answer: `${p.ratio[0]}, ${p.ratio[1]}`, tag: 'ratio_as_amounts', feedback: `${p.ratio[0]} and ${p.ratio[1]} only make ${parts} units. All ${p.sourceEnergy} units need to be shared out.` },
      ],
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
  const sum = repeat(p.gardens, share).join(' + ');
  const groups: Representation = { kind: 'array', rows: p.gardens, cols: share, things: WATER_CONTAINERS };
  const sharesRep: Representation = { kind: 'shares', total: p.sourceEnergy, parts: repeat(p.gardens, share), labels: ['1', '2', '3', '4'].slice(0, p.gardens), things: WATER_UNITS };
  const total = share * p.gardens;
  return [
    {
      skillId: 'count_objects', templateId: 'count_array',
      prompt: `Count ${share} marked containers in each of ${p.gardens} groups. How many containers in all?`,
      schema: num, answer: one(total), fieldLabels: ['Containers'],
      hints: ['Count one group, then keep counting into the next group.', `The first group has ${share}. Keep going: ${share + 1}, ${share + 2}, …`],
      worked: `${p.gardens} groups of ${share} containers make ${total} containers.`, representation: groups,
      misconceptions: [{ answer: String(share), tag: 'counted_one_group', feedback: 'That is one group. Keep counting the other groups too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'add_pair',
      prompt: `${sum} = ?`,
      schema: num, answer: one(total), fieldLabels: ['Total'],
      hints: [`Add two of them first: ${share} + ${share} = ${share * 2}.`, `Then add the last ${share}.`],
      worked: `${sum} = ${total}.`, representation: groups,
      misconceptions: [{ answer: String(share * 2), tag: 'missed_addend', feedback: `Count how many ${share}s there are. Did every one get added?` }],
    },
    {
      skillId: 'divide_equal', templateId: 'equal_share',
      prompt: `Share ${p.sourceEnergy} units equally among ${p.gardens} gardens. How many per garden?`,
      schema: num, answer: one(share), fieldLabels: ['Per garden'],
      hints: [`Give each garden one unit at a time until all ${p.sourceEnergy} are given out.`, `${p.gardens} × ? = ${p.sourceEnergy}.`],
      worked: `${p.sourceEnergy} ÷ ${p.gardens} = ${share}. Each garden gets ${share} units.`, representation: sharesRep,
      misconceptions: [{ answer: String(p.sourceEnergy - p.gardens), tag: 'subtracted', feedback: 'Sharing equally means splitting into equal groups, not taking some away.' }],
    },
    {
      skillId: 'fraction_of_quantity', templateId: 'fraction_of_set',
      prompt: `Each garden receives ${fractionWord} of ${p.sourceEnergy} units. How many units is that?`,
      schema: num, answer: one(share), fieldLabels: ['Units'],
      hints: [`${fractionWord[0]!.toUpperCase()}${fractionWord.slice(1)} means ${p.gardens} equal parts.`, `${p.sourceEnergy} split into ${p.gardens} equal parts: how many in each?`],
      worked: `${p.sourceEnergy} ÷ ${p.gardens} = ${share}, so ${fractionWord} of ${p.sourceEnergy} is ${share}.`, representation: sharesRep,
      misconceptions: [{ answer: String(p.sourceEnergy * p.gardens), tag: 'multiplied_not_divided', feedback: `One part is smaller than the whole ${p.sourceEnergy}.` }],
    },
    {
      skillId: 'ratio_share', templateId: 'ratio_allocate',
      prompt: `Split ${p.sourceEnergy} units into ${countWord} equal shares (${repeat(p.gardens, 1).join(':')}). Give all ${countWord} shares.`,
      schema: { kind: 'number_tuple', length: p.gardens }, answer: repeat(p.gardens, share).map((v) => rational(v)),
      fieldLabels: repeat(p.gardens, 0).map((_, i) => `Garden ${i + 1}`),
      hints: [`${repeat(p.gardens, 1).join(':')} means every share is the same size.`, `${p.sourceEnergy} ÷ ${p.gardens} = ?`],
      worked: `Each share is ${share}. ${sum} = ${p.sourceEnergy}.`, representation: sharesRep,
      misconceptions: [],
    },
  ];
}
