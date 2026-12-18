/**
 * Grade-by-grade questions for the first three repairs. Every job has one
 * question for each starting grade, kindergarten to grade 6 (tier = grade),
 * each built on that grade's core work in the standards' learning
 * progressions (Common Core critical areas) and taught the way the
 * research recommends (design/GRADE_CURRICULUM.md): concrete pictures, then
 * number lines and bar models, then symbols; precise maths words; word
 * problems that name their structure; hints that model a strategy; worked
 * solutions. Each variant is generated from one parameter object, so prompt,
 * exact answer, hints, worked solution, picture and misconception feedback
 * cannot disagree. Geometry and reward never depend on the variant.
 */
import { rational, toString, type Rational, type ResponseSchema } from '../math/rational.ts';

export type SliceSkillId =
  | 'count_objects'
  | 'add_within_20'
  | 'subtract_within_20'
  | 'equal_groups'
  | 'two_step_problem'
  | 'area_rect'
  | 'divide_equal'
  | 'fraction_of_quantity'
  | 'fraction_equivalence'
  | 'fraction_add_sub'
  | 'multiplicative_compare'
  | 'decimal_operations'
  | 'ratio_share'
  | 'unit_rate'
  | 'percent_of_quantity'
  | 'one_step_equation'
  | 'factors_multiples'
  | 'numerical_patterns';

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
  /** the picture's style: deck tiles, water jars, energy or water dots, the marks round a dial */
  readonly look: 'tiles' | 'jars' | 'energy' | 'water' | 'dial' | 'bells' | 'beats';
}

export const DECK_TILES: Things = { one: 'tile', many: 'tiles', all: 'deck tiles', group: 'row', groups: 'rows', topic: 'the deck', look: 'tiles' };
/** The deck seen by its columns (2 tiles across), for skip-counting. */
export const DECK_COLUMNS: Things = { one: 'tile', many: 'tiles', all: 'deck tiles', group: 'column', groups: 'columns', topic: 'the deck', look: 'tiles' };
export const ENERGY_UNITS: Things = { one: 'unit', many: 'units', all: 'energy units', group: 'part', groups: 'parts', topic: 'the energy', look: 'energy' };
export const WATER_CONTAINERS: Things = { one: 'container', many: 'containers', all: 'containers', group: 'group', groups: 'groups', topic: 'the containers', look: 'jars' };
export const WATER_UNITS: Things = { one: 'unit', many: 'units', all: 'units of water', group: 'garden', groups: 'gardens', topic: 'the water', look: 'water' };
/** The regulator's dial: one mark for each unit of energy its store holds when full, in equal sections. */
export const DIAL_MARKS: Things = { one: 'mark', many: 'marks', all: 'marks on the dial', group: 'section', groups: 'sections', topic: 'the dial', look: 'dial' };

/** The listening station's beat board: one bell for each beat, in two rows. */
export const BOARD_BELLS: Things = { one: 'bell', many: 'bells', all: 'bells on the board', group: 'row', groups: 'rows', topic: 'the beat board', look: 'bells' };
/** The beats on a number line: each jump is the wait between two chimes. */
export const BEATS: Things = { one: 'beat', many: 'beats', all: 'beats', group: 'wait', groups: 'waits', topic: 'the chimes', look: 'beats' };
/** The beats shared out to the chimes (for a rate: beats for each chime). */
export const BEATS_PER_CHIME: Things = { one: 'beat', many: 'beats', all: 'beats', group: 'chime', groups: 'chimes', topic: 'the chimes', look: 'beats' };

/** What the question panel draws. Counts come from the same parameters as the answer. */
export type Representation =
  | { readonly kind: 'array'; readonly rows: number; readonly cols: number; readonly groupsOf?: number; readonly things: Things }
  | { readonly kind: 'shares'; readonly total: number; readonly parts: readonly number[]; readonly labels: readonly string[]; readonly things: Things }
  /** a number line from 0 with equal jumps (skip-counting, repeated addition) */
  | { readonly kind: 'line'; readonly step: number; readonly jumps: number; readonly things: Things };

export interface Misconception {
  /** normalized submitted answer, e.g. "6", "6, 6" or "2/3, 8" */
  readonly answer: string;
  readonly tag: string;
  readonly feedback: string;
}

export interface VariantInstance {
  readonly skillId: SliceSkillId;
  readonly templateId: string;
  /** the starting grade this question is written for (0 = kindergarten); also paces its read-aloud */
  readonly grade: number;
  /** the standard it practises (Common Core code), for the private progress view and review */
  readonly standard: string;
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

/** Kindergarten (0) to grade 6. */
export const GRADE_COUNT = 7;

const FRACTION_NAME: Readonly<Record<number, readonly [string, string]>> = {
  2: ['half', 'halves'], 3: ['third', 'thirds'], 4: ['fourth', 'fourths'], 12: ['twelfth', 'twelfths'],
};
const NUMBER_WORD: Readonly<Record<number, string>> = { 1: 'one', 2: 'two', 3: 'three', 4: 'four' };

function exactDiv(a: number, b: number, what: string): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || b <= 0 || a % b !== 0) {
    throw new RangeError(`${what}: ${a} is not evenly divisible by ${b}`);
  }
  return a / b;
}

const one = (n: number): readonly Rational[] => [rational(n)];
const num: ResponseSchema = { kind: 'number' };
const repeat = (n: number, v: number): number[] => Array.from({ length: n }, () => v);
/** A submitted answer as the evaluator normalizes it, so a misconception matches whatever form the child typed. */
const said = (...values: readonly (number | Rational)[]): string => values.map((v) => toString(typeof v === 'number' ? rational(v) : v)).join(', ');
const cap = (s: string): string => `${s[0]!.toUpperCase()}${s.slice(1)}`;
function fractionName(den: number): readonly [string, string] {
  const n = FRACTION_NAME[den];
  if (!n) throw new RangeError(`unsupported denominator ${den}`);
  return n;
}

export interface BridgePlanParams {
  readonly rows: number;
  readonly length: number;
  readonly sourceEnergy: number;
  readonly ratio: readonly [number, number];
}

/**
 * The deck plan: a deck of rows × length tiles, and the stabilizer energy
 * split between channels A and B in a ratio (12 units, 1:2 in the slice).
 * K counts the tiles; grade 1 adds a doubles fact; grade 2 skip-counts the
 * columns on a number line; grade 3 finds the deck's area; grade 4 takes a
 * unit and a non-unit fraction of the energy; grade 5 solves a "twice as
 * much" bar model; grade 6 shares in a ratio (or, as the same-grade
 * alternative, solves x + 2x = 12).
 */
/** One feedback per wrong answer: when two mistakes give the same number, the first explanation is kept. */
function distinctFeedback(vs: VariantInstance[]): VariantInstance[] {
  return vs.map((v) => {
    const right = v.answer.map((a) => toString(a)).join(', ');
    const seen = new Set<string>([right]);
    return { ...v, misconceptions: v.misconceptions.filter((m) => !seen.has(m.answer) && seen.add(m.answer)) };
  });
}

export function bridgeVariants(p: BridgePlanParams): VariantInstance[] {
  const total = p.rows * p.length;
  const parts = p.ratio[0] + p.ratio[1];
  const unit = exactDiv(p.sourceEnergy, parts, 'ratio share');
  const [a, b] = [unit * p.ratio[0], unit * p.ratio[1]];
  const rowsSum = repeat(p.rows, p.length).join(' + ');
  const deck: Representation = { kind: 'array', rows: p.rows, cols: p.length, things: DECK_TILES };
  const energy: Representation = { kind: 'shares', total: p.sourceEnergy, parts: [a, b], labels: ['A', 'B'], things: ENERGY_UNITS };
  const [fa, fb] = [rational(p.ratio[0], parts), rational(p.ratio[1], parts)];
  const [partName, partsName] = fractionName(parts);
  const times = exactDiv(p.ratio[1], p.ratio[0], 'times as much');
  if (p.ratio[0] !== 1) throw new RangeError('channel A must be one part');
  const timesWord = times === 2 ? 'twice' : `${times} times`;
  const columnsSum = repeat(p.length, p.rows).join(' + ');
  const doubles = p.rows === 2;
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_array', grade: 0, standard: 'K.CC.B.5',
      prompt: 'Count the deck tiles. How many tiles does the deck need?',
      schema: num, answer: one(total), fieldLabels: ['Tiles'],
      hints: ['Touch each tile once and say one number for it. Start with the first row.', `The first row has ${p.length} tiles. Keep counting on the next row: ${p.length + 1}, ${p.length + 2}, …`],
      worked: `${p.rows === 2 ? 'One row has' : 'Each row has'} ${p.length} tiles. Counting every row gives ${total} tiles. The last number we say tells how many.`,
      representation: deck,
      misconceptions: [{ answer: said(p.length), tag: 'counted_one_row', feedback: `That is one row. There ${p.rows === 2 ? 'is another row' : 'are more rows'} to count too.` }],
    },
    {
      skillId: 'add_within_20', templateId: doubles ? 'add_doubles' : 'add_repeated', grade: 1, standard: doubles ? '1.OA.C.6' : '1.OA.A.2',
      prompt: `Each row of the deck needs ${p.length} tiles. There are ${p.rows} rows. ${rowsSum} = ?`,
      schema: num, answer: one(total), fieldLabels: ['Tiles in all'],
      hints: doubles
        ? [`${p.length} + ${p.length} is a double. Do you know ${p.length - 1} + ${p.length - 1}? Then each row has 1 more.`, `Start at ${p.length} and count on ${p.length} more: ${p.length + 1}, ${p.length + 2}, …`]
        : [`Add two rows first: ${p.length} + ${p.length} = ${2 * p.length}.`, `Then count on ${p.length} more for each row that is left.`],
      worked: `${rowsSum} = ${total}. The deck needs ${total} tiles.`,
      representation: deck,
      misconceptions: [
        { answer: said(p.length), tag: 'one_addend', feedback: 'That is how many are in one row. How many in all the rows together?' },
        { answer: said(total - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${p.length}, the first number we say is ${p.length + 1}.` },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'skip_count_line', grade: 2, standard: '2.OA.C.4',
      prompt: `The deck has ${p.length} columns, with ${p.rows} tiles in each column. Skip-count by ${p.rows}s on the number line. How many tiles in all?`,
      schema: num, answer: one(total), fieldLabels: ['Tiles'],
      hints: [`Each jump is one column of ${p.rows} tiles. Count by ${p.rows}s: ${p.rows}, ${2 * p.rows}, ${3 * p.rows}, …`, `That is ${columnsSum}. Make ${p.length} jumps of ${p.rows}. Where do you land?`],
      worked: `${columnsSum} = ${total}. ${p.length} jumps of ${p.rows} land on ${total}, so the deck needs ${total} tiles.`,
      representation: { kind: 'line', step: p.rows, jumps: p.length, things: DECK_COLUMNS },
      misconceptions: [
        { answer: said(p.length), tag: 'counted_jumps', feedback: `${p.length} is how many columns there are. Each column has ${p.rows} tiles, so count by ${p.rows}s.` },
        { answer: said(total - p.rows), tag: 'missed_a_jump', feedback: `Count the jumps again. Did you make all ${p.length}?` },
      ],
    },
    {
      skillId: 'area_rect', templateId: 'area_rows_by_length', grade: 3, standard: '3.MD.C.7',
      prompt: `The deck is ${p.rows} tiles wide and ${p.length} tiles long. What is its area in square tiles?`,
      schema: num, answer: one(total), fieldLabels: ['Square tiles'],
      hints: [`Area is how many square tiles cover the whole deck. Each row has ${p.length} squares.`, `${p.rows} rows of ${p.length} squares: ${p.rows} × ${p.length}.`],
      worked: `Area = ${p.rows} × ${p.length} = ${total} square tiles. The deck needs ${total} tiles.`,
      representation: deck,
      misconceptions: [
        { answer: said(p.rows + p.length), tag: 'added_sides', feedback: `That adds the two sides, ${p.rows} + ${p.length}. Area counts every square inside, so multiply the rows by the length.` },
        { answer: said(2 * (p.rows + p.length)), tag: 'found_perimeter', feedback: 'That is the distance all the way around the deck, its perimeter. Area counts the squares inside.' },
      ],
    },
    {
      skillId: 'fraction_of_quantity', templateId: 'fraction_times_whole', grade: 4, standard: '4.NF.B.4',
      prompt: `Channel A takes ${toString(fa)} of the ${p.sourceEnergy} units of stabilizer energy. Channel B takes ${toString(fb)}. How many units go to each channel?`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(a), rational(b)], fieldLabels: ['Channel A', 'Channel B'],
      hints: [
        `${toString(fa)} of ${p.sourceEnergy} means: split ${p.sourceEnergy} into ${parts} equal parts and take 1 part.`,
        `${p.sourceEnergy} ÷ ${parts} is one ${partName}. ${toString(fb)} is ${p.ratio[1]} of those ${partsName}.`,
      ],
      worked: `${toString(fa)} × ${p.sourceEnergy} = ${a}, so A gets ${a} units. ${toString(fb)} × ${p.sourceEnergy} = ${b}, so B gets ${b} units. ${a} + ${b} = ${p.sourceEnergy}, all the energy.`,
      representation: energy,
      misconceptions: [
        { answer: said(b, a), tag: 'fractions_swapped', feedback: `Check which channel takes ${toString(fb)}. B takes the bigger share.` },
        { answer: said(p.ratio[0], p.ratio[1]), tag: 'numerators_as_amounts', feedback: `Those are the tops of the fractions. Find ${toString(fa)} of ${p.sourceEnergy} and ${toString(fb)} of ${p.sourceEnergy}.` },
        { answer: said(a, a), tag: 'unit_fraction_only', feedback: `Channel A is right! Channel B takes ${toString(fb)}, which is ${p.ratio[1]} of the ${partsName}, not just 1.` },
      ],
    },
    {
      skillId: 'multiplicative_compare', templateId: 'bar_model_times_as_much', grade: 5, standard: '5.NF.B.5',
      prompt: `Channel B needs ${timesWord} as much stabilizer energy as channel A. Together they use all ${p.sourceEnergy} units. How many units does each channel get?`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(a), rational(b)], fieldLabels: ['Channel A', 'Channel B'],
      hints: [
        `Draw a bar model. A is 1 bar. B is ${timesWord} as much, so B is ${times} bars the same size. That makes ${parts} equal bars.`,
        `${p.sourceEnergy} units ÷ ${parts} bars = the units in one bar.`,
      ],
      worked: `${parts} equal bars hold ${p.sourceEnergy} units, so 1 bar is ${p.sourceEnergy} ÷ ${parts} = ${unit}. A gets ${a} and B gets ${times} × ${unit} = ${b}. Check: ${b} is ${timesWord} ${a}, and ${a} + ${b} = ${p.sourceEnergy}.`,
      representation: energy,
      misconceptions: [
        { answer: said(p.sourceEnergy / 2, p.sourceEnergy / 2), tag: 'equal_split', feedback: `Those are equal. B needs ${timesWord} as much as A.` },
        { answer: said(b, a), tag: 'comparison_reversed', feedback: 'Close! B is the channel that needs more.' },
        ...(Number.isInteger(p.sourceEnergy / 2) ? [{ answer: said(p.sourceEnergy / 2, p.sourceEnergy), tag: 'ignored_total', feedback: `B is ${timesWord} A there, but together that is more than ${p.sourceEnergy}. Both channels share the same ${p.sourceEnergy} units.` }] : []),
      ],
    },
    {
      skillId: 'ratio_share', templateId: 'ratio_allocate', grade: 6, standard: '6.RP.A.3',
      prompt: `Split ${p.sourceEnergy} units of stabilizer energy between channels A and B in a ${p.ratio[0]}:${p.ratio[1]} ratio.`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(a), rational(b)], fieldLabels: ['Channel A', 'Channel B'],
      hints: [
        `${p.ratio[0]}:${p.ratio[1]} means B gets ${p.ratio[1]} parts for every ${p.ratio[0]} part A gets. That is ${parts} parts in all. A tape diagram or a ratio table helps.`,
        `${p.sourceEnergy} units ÷ ${parts} parts = ${unit} units in each part.`,
      ],
      worked: `A gets ${p.ratio[0]} part = ${a} units. B gets ${p.ratio[1]} parts = ${b} units. ${a}:${b} is the same ratio as ${p.ratio[0]}:${p.ratio[1]}, and ${a} + ${b} = ${p.sourceEnergy}, so no energy is lost or made up.`,
      representation: energy,
      misconceptions: [
        { answer: said(b, a), tag: 'ratio_reversed', feedback: 'Close! Check which channel should get more. B gets the bigger share.' },
        { answer: said(p.sourceEnergy / 2, p.sourceEnergy / 2), tag: 'equal_split', feedback: `Those shares are equal. In ${p.ratio[0]}:${p.ratio[1]}, B gets ${p.ratio[1]} times as much as A.` },
        { answer: said(p.ratio[0], p.ratio[1]), tag: 'ratio_as_amounts', feedback: `${p.ratio[0]} and ${p.ratio[1]} only make ${parts} units. All ${p.sourceEnergy} units need to be shared out.` },
      ],
    },
    {
      skillId: 'one_step_equation', templateId: 'equation_x_plus_kx', grade: 6, standard: '6.EE.B.7',
      prompt: `Channel A gets x units and channel B gets ${times}x units. Together they use ${p.sourceEnergy} units: x + ${times}x = ${p.sourceEnergy}. What is x?`,
      schema: num, answer: one(a), fieldLabels: ['x'],
      hints: [`x + ${times}x is the same as ${parts}x, because 1 x and ${times} more make ${parts}.`, `${parts}x = ${p.sourceEnergy}. What number times ${parts} is ${p.sourceEnergy}?`],
      worked: `x + ${times}x = ${parts}x, and ${parts}x = ${p.sourceEnergy}, so x = ${p.sourceEnergy} ÷ ${parts} = ${a}. Channel A gets ${a} units and channel B gets ${times} × ${a} = ${b}.`,
      representation: energy,
      misconceptions: [
        { answer: said(p.sourceEnergy / 2), tag: 'ignored_coefficient', feedback: `If x were ${p.sourceEnergy / 2}, ${times}x would be ${times * p.sourceEnergy / 2}, and together that is more than ${p.sourceEnergy}.` },
        { answer: said(b), tag: 'solved_for_b', feedback: `That is channel B's share, ${times}x. The question asks for x, which is channel A's share.` },
      ],
    },
  ]);
}

export interface WheelParams {
  readonly sourceEnergy: number;
  readonly gardens: number;
}

/**
 * Sharing the tank's water equally among the gardens (12 units, 3 gardens).
 * K counts the jars; grade 1 adds three numbers; grade 2 solves a two-step
 * word problem; grade 3 divides (12 ÷ 3, or 3 × ? = 12); grade 4 finds an
 * equivalent fraction (1/3 = ?/12); grade 5 subtracts fractions of the tank;
 * grade 6 finds a unit rate (or shares in a 1:1:1 ratio, the same-grade
 * alternative).
 */
export function wheelVariants(p: WheelParams): VariantInstance[] {
  const share = exactDiv(p.sourceEnergy, p.gardens, 'equal share');
  const countWord = NUMBER_WORD[p.gardens];
  if (!countWord || p.gardens < 3) throw new RangeError('unsupported garden count');
  fractionName(p.gardens);
  fractionName(p.sourceEnergy);
  const sum = repeat(p.gardens, share).join(' + ');
  const total = share * p.gardens;
  const unitFraction = rational(1, p.gardens);
  const others = p.gardens - 1;
  const othersGet = rational(others, p.gardens);
  const groups: Representation = { kind: 'array', rows: p.gardens, cols: share, things: WATER_CONTAINERS };
  const sharesRep: Representation = { kind: 'shares', total: p.sourceEnergy, parts: repeat(p.gardens, share), labels: ['1', '2', '3', '4'].slice(0, p.gardens), things: WATER_UNITS };
  const firstTwo = repeat(others, share).join(' + ');
  const [twelfth, twelfths] = fractionName(p.sourceEnergy);
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_array', grade: 0, standard: 'K.CC.B.5',
      prompt: `There are ${p.gardens} groups of water jars. Count all the jars. How many jars are there?`,
      schema: num, answer: one(total), fieldLabels: ['Jars'],
      hints: ['Count one group, then keep counting into the next group. Do not start again at 1.', `The first group has ${share}. Keep going: ${share + 1}, ${share + 2}, …`],
      worked: `${p.gardens} groups of ${share} jars make ${total} jars.`, representation: groups,
      misconceptions: [{ answer: said(share), tag: 'counted_one_group', feedback: 'That is one group. Keep counting the other groups too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'add_three', grade: 1, standard: '1.OA.A.2',
      prompt: `Each of the ${p.gardens} gardens needs ${share} units of water. ${sum} = ?`,
      schema: num, answer: one(total), fieldLabels: ['Units in all'],
      hints: [`Add two of them first: ${share} + ${share} = ${share * 2}.`, `Then add the last ${share}. Count on from ${share * 2}: ${share * 2 + 1}, ${share * 2 + 2}, …`],
      worked: `${sum} = ${total}. The tank must give out ${total} units.`, representation: groups,
      misconceptions: [{ answer: said(share * 2), tag: 'missed_addend', feedback: `Count how many ${share}s there are. Did every one get added?` }],
    },
    {
      skillId: 'two_step_problem', templateId: 'two_step_take_away', grade: 2, standard: '2.OA.A.1',
      prompt: `The tank holds ${p.sourceEnergy} units of water. Garden 1 gets ${share} units and garden 2 gets ${share} units. How many units are left for garden 3?`,
      schema: num, answer: one(share), fieldLabels: ['Left for garden 3'],
      hints: [`Step 1: how many do gardens 1 and 2 get together? ${firstTwo} = ?`, `Step 2: take that away from the ${p.sourceEnergy} in the tank.`],
      worked: `Step 1: ${firstTwo} = ${share * others}. Step 2: ${p.sourceEnergy} − ${share * others} = ${share}. Garden 3 gets ${share} units, the same as the others.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(share * others), tag: 'stopped_after_step_one', feedback: `${share * others} is what gardens 1 and 2 get together. Now take that away from ${p.sourceEnergy}.` },
        { answer: said(p.sourceEnergy - share), tag: 'took_away_once', feedback: 'Two gardens have had water already. Take away both of their shares.' },
        { answer: said(p.sourceEnergy + share * others), tag: 'added_instead', feedback: 'Water that goes out leaves less in the tank, so take it away.' },
      ],
    },
    {
      skillId: 'divide_equal', templateId: 'equal_share', grade: 3, standard: '3.OA.A.2',
      prompt: `Share ${p.sourceEnergy} units of water equally among ${p.gardens} gardens. ${p.sourceEnergy} ÷ ${p.gardens} = ?`,
      schema: num, answer: one(share), fieldLabels: ['Per garden'],
      hints: [`Give each garden one unit at a time until all ${p.sourceEnergy} are given out.`, `Think of the multiplication fact: ${p.gardens} × ? = ${p.sourceEnergy}.`],
      worked: `${p.gardens} × ${share} = ${p.sourceEnergy}, so ${p.sourceEnergy} ÷ ${p.gardens} = ${share}. Each garden gets ${share} units.`, representation: sharesRep,
      misconceptions: [
        { answer: said(p.sourceEnergy - p.gardens), tag: 'subtracted', feedback: 'Sharing equally means splitting into equal groups, not taking some away.' },
        { answer: said(p.sourceEnergy * p.gardens), tag: 'multiplied_not_divided', feedback: `Each garden gets only part of the ${p.sourceEnergy} units, so the answer is less than ${p.sourceEnergy}.` },
      ],
    },
    {
      skillId: 'fraction_equivalence', templateId: 'equivalent_unit_fraction', grade: 4, standard: '4.NF.A.1',
      prompt: `Each garden gets ${toString(unitFraction)} of the tank. The tank holds ${p.sourceEnergy} units, so 1 unit is 1/${p.sourceEnergy} of the tank. Fill in: ${toString(unitFraction)} = ?/${p.sourceEnergy}.`,
      schema: num, answer: one(share), fieldLabels: [cap(twelfths)],
      hints: [`To get ${p.sourceEnergy} on the bottom, multiply ${p.gardens} by some number: ${p.gardens} × ? = ${p.sourceEnergy}.`, 'Multiply the top by that same number. The fraction stays the same size.'],
      worked: `${p.gardens} × ${share} = ${p.sourceEnergy}, so multiply the top and the bottom of ${toString(unitFraction)} by ${share}. ${toString(unitFraction)} = ${share}/${p.sourceEnergy}. Each garden gets ${share} ${twelfths} of the tank, ${share} units.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(1), tag: 'kept_numerator', feedback: `1/${p.sourceEnergy} is just one ${twelfth}, a much smaller part. Multiply the top and the bottom by the same number.` },
        { answer: said(p.gardens), tag: 'used_denominator', feedback: `What do you multiply ${p.gardens} by to get ${p.sourceEnergy}? Multiply the top by that number too.` },
      ],
    },
    {
      skillId: 'fraction_add_sub', templateId: 'fraction_left_and_units', grade: 5, standard: '5.NF.A.2',
      prompt: `${others === 2 ? 'Gardens 1 and 2 each get' : `The first ${others} gardens each get`} ${toString(unitFraction)} of the tank. What fraction of the tank is left for garden ${p.gardens}, and how many of the ${p.sourceEnergy} units is that?`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [unitFraction, rational(share)], fieldLabels: ['Fraction of the tank', 'Units'],
      hints: [
        `The full tank is 1 whole, ${p.gardens}/${p.gardens}. Together the first ${others} gardens get ${repeat(others, 0).map(() => toString(unitFraction)).join(' + ')}.`,
        `1 − ${toString(othersGet)} is the fraction left. Then find that fraction of ${p.sourceEnergy} units.`,
      ],
      worked: `${repeat(others, 0).map(() => toString(unitFraction)).join(' + ')} = ${toString(othersGet)}. 1 − ${toString(othersGet)} = ${toString(unitFraction)}, and ${toString(unitFraction)} of ${p.sourceEnergy} is ${p.sourceEnergy} ÷ ${p.gardens} = ${share} units.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(othersGet, share * others), tag: 'found_used_not_left', feedback: `That is what the first ${others} gardens get together. How much of the tank is left?` },
        { answer: said(unitFraction, p.gardens), tag: 'units_from_denominator', feedback: `The fraction is right! Now find ${toString(unitFraction)} of ${p.sourceEnergy}: split ${p.sourceEnergy} into ${p.gardens} equal parts.` },
      ],
    },
    {
      skillId: 'unit_rate', templateId: 'unit_rate_per_one', grade: 6, standard: '6.RP.A.2',
      prompt: `The tank sends ${p.sourceEnergy} units of water to ${p.gardens} gardens, the same to each. What is the unit rate, in units per garden?`,
      schema: num, answer: one(share), fieldLabels: ['Units per garden'],
      hints: [`A unit rate tells how much for 1. Here: how many units for 1 garden?`, `${p.sourceEnergy} units for ${p.gardens} gardens is the same rate as ? units for 1 garden. Divide both numbers by ${p.gardens}.`],
      worked: `${p.sourceEnergy} units for ${p.gardens} gardens: ${p.sourceEnergy} ÷ ${p.gardens} = ${share}, so the unit rate is ${share} units per garden.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(rational(p.gardens, p.sourceEnergy)), tag: 'rate_inverted', feedback: 'That is gardens per unit of water. The question asks for units per garden.' },
        { answer: said(p.sourceEnergy * p.gardens), tag: 'multiplied_not_divided', feedback: `One garden gets only part of the ${p.sourceEnergy} units, so the rate is less than ${p.sourceEnergy}.` },
      ],
    },
    {
      skillId: 'ratio_share', templateId: 'ratio_allocate', grade: 6, standard: '6.RP.A.3',
      prompt: `Split ${p.sourceEnergy} units into ${countWord} equal shares (${repeat(p.gardens, 1).join(':')}). Give all ${countWord} shares.`,
      schema: { kind: 'number_tuple', length: p.gardens }, answer: repeat(p.gardens, share).map((v) => rational(v)),
      fieldLabels: repeat(p.gardens, 0).map((_, i) => `Garden ${i + 1}`),
      hints: [`${repeat(p.gardens, 1).join(':')} means every share is the same size.`, `${p.sourceEnergy} ÷ ${p.gardens} = ?`],
      worked: `Each share is ${share}. ${sum} = ${p.sourceEnergy}.`, representation: sharesRep,
      misconceptions: [],
    },
  ]);
}

export interface DialParams {
  /** marks round the dial: one for each unit of energy the full store holds */
  readonly marks: number;
  /** equal sections; one turn of the dial lets out one section */
  readonly sections: number;
}

/**
 * Drawing energy from the old regulator's store, asked again on every draw.
 * Its dial has one mark for each unit the full store holds, in equal
 * sections, and one turn of the dial lets out one section. K counts the
 * marks; grade 1 takes one section away from a full dial; grade 2 adds equal
 * groups on a number line; grade 3 finds a missing factor; grade 4 finds an
 * equivalent fraction (1/4 = ?/12); grade 5 multiplies by a decimal
 * (0.25 × 12); grade 6 finds a percent (25% of 12). The draw itself is fixed
 * by the encounter rules (up to one section, never more than the lantern
 * has room for or the store still holds), whatever the question.
 */
export function dialVariants(p: DialParams): VariantInstance[] {
  const section = exactDiv(p.marks, p.sections, 'dial section');
  const unitFraction = rational(1, p.sections);
  const percent = exactDiv(100, p.sections, 'percent of the dial');
  const decimal = percent / 100;
  fractionName(p.sections);
  const [, twelfths] = fractionName(p.marks);
  const sum = repeat(p.sections, section).join(' + ');
  const ring: Representation = { kind: 'array', rows: p.sections, cols: section, things: DIAL_MARKS };
  const sharesRep: Representation = { kind: 'shares', total: p.marks, parts: repeat(p.sections, section), labels: repeat(p.sections, 0).map((_, i) => String(i + 1)), things: DIAL_MARKS };
  const oneDraw = `One turn of the dial lets out one section: ${section} units of energy.`;
  const left = p.marks - section;
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_array', grade: 0, standard: 'K.CC.B.5',
      prompt: `The dial has ${p.sections} sections of marks. Count all the marks. How many marks are there?`,
      schema: num, answer: one(p.marks), fieldLabels: ['Marks'],
      hints: ['Count one section first. Then keep counting into the next section.', `The first section has ${section}. Keep going: ${section + 1}, ${section + 2}, …`],
      worked: `${p.sections} sections of ${section} marks make ${p.marks} marks. ${oneDraw}`, representation: ring,
      misconceptions: [{ answer: said(section), tag: 'counted_one_group', feedback: 'That is one section. Keep counting the other sections too.' }],
    },
    {
      skillId: 'subtract_within_20', templateId: 'take_from', grade: 1, standard: '1.OA.A.1',
      prompt: `A full dial has ${p.marks} lit marks. One turn lets out one section of ${section} marks. How many marks stay lit? ${p.marks} − ${section} = ?`,
      schema: num, answer: one(left), fieldLabels: ['Marks still lit'],
      hints: [`Start at ${p.marks} and count back ${section}: ${p.marks - 1}, ${p.marks - 2}, …`, `Or think: ${section} + ? = ${p.marks}.`],
      worked: `${p.marks} − ${section} = ${left}. ${left} marks stay lit, because ${section} + ${left} = ${p.marks}. ${oneDraw}`, representation: ring,
      misconceptions: [
        { answer: said(p.marks + section), tag: 'added_instead', feedback: 'Letting energy out takes marks away, so fewer stay lit.' },
        { answer: said(left + 1), tag: 'counted_back_from_start', feedback: `So close! When we count back from ${p.marks}, the first number we say is ${p.marks - 1}.` },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'repeated_addition_line', grade: 2, standard: '2.OA.C.4',
      prompt: `The dial has ${p.sections} sections with ${section} marks in each. ${sum} = ? Jump by ${section}s on the number line.`,
      schema: num, answer: one(p.marks), fieldLabels: ['Marks in all'],
      hints: [`Skip-count by ${section}s: ${section}, ${2 * section}, …`, `Or use doubles: ${section} + ${section} = ${2 * section}. Then double that.`],
      worked: `${sum} = ${p.marks}. ${p.sections} jumps of ${section} land on ${p.marks}. ${oneDraw}`,
      representation: { kind: 'line', step: section, jumps: p.sections, things: DIAL_MARKS },
      misconceptions: [
        { answer: said(section * (p.sections - 1)), tag: 'missed_addend', feedback: `Count how many ${section}s there are. Did every one get added?` },
        { answer: said(section + p.sections), tag: 'added_factors', feedback: `That adds ${section} and ${p.sections}. There are ${p.sections} groups of ${section}: add ${section} again for every section.` },
      ],
    },
    {
      skillId: 'divide_equal', templateId: 'missing_factor', grade: 3, standard: '3.OA.A.4',
      prompt: `The dial's ${p.marks} marks are in ${p.sections} equal sections. ${p.sections} × ? = ${p.marks}. How many marks are in one section?`,
      schema: num, answer: one(section), fieldLabels: ['In one section'],
      hints: [`Put the marks into the ${p.sections} sections one at a time until all ${p.marks} are used.`, `Count by ${p.sections}s until you reach ${p.marks}: ${p.sections}, ${2 * p.sections}, … How many ${p.sections}s did you say?`],
      worked: `${p.sections} × ${section} = ${p.marks}, so ${p.marks} ÷ ${p.sections} = ${section}. ${oneDraw}`, representation: sharesRep,
      misconceptions: [
        { answer: said(p.marks - p.sections), tag: 'subtracted', feedback: 'Equal sections means splitting into equal groups, not taking some away.' },
        { answer: said(p.marks * p.sections), tag: 'multiplied_not_divided', feedback: `One section is smaller than the whole dial of ${p.marks}.` },
      ],
    },
    {
      skillId: 'fraction_equivalence', templateId: 'equivalent_unit_fraction', grade: 4, standard: '4.NF.A.1',
      prompt: `One section is ${toString(unitFraction)} of the dial. Each mark is 1/${p.marks} of the dial. Fill in: ${toString(unitFraction)} = ?/${p.marks}.`,
      schema: num, answer: one(section), fieldLabels: [cap(twelfths)],
      hints: [`To get ${p.marks} on the bottom, multiply ${p.sections} by some number: ${p.sections} × ? = ${p.marks}.`, 'Multiply the top by that same number. The fraction stays the same size.'],
      worked: `${p.sections} × ${section} = ${p.marks}, so multiply the top and the bottom of ${toString(unitFraction)} by ${section}. ${toString(unitFraction)} = ${section}/${p.marks}. One section is ${section} marks. ${oneDraw}`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(1), tag: 'kept_numerator', feedback: `1/${p.marks} is just one mark. One section is bigger. Multiply the top and the bottom by the same number.` },
        { answer: said(p.sections), tag: 'used_denominator', feedback: `What do you multiply ${p.sections} by to get ${p.marks}? Multiply the top by that number too.` },
      ],
    },
    {
      skillId: 'decimal_operations', templateId: 'decimal_times_whole', grade: 5, standard: '5.NBT.B.7',
      prompt: `One turn lets out ${decimal} of the full store. The full store is ${p.marks} units. ${decimal} × ${p.marks} = ?`,
      schema: num, answer: one(section), fieldLabels: ['Units'],
      hints: [`${decimal} is ${percent} hundredths, the same as ${toString(unitFraction)}.`, `So find ${toString(unitFraction)} of ${p.marks}: ${p.marks} ÷ ${p.sections}.`],
      worked: `${decimal} = ${percent}/100 = ${toString(unitFraction)}, and ${toString(unitFraction)} of ${p.marks} is ${p.marks} ÷ ${p.sections} = ${section}. So ${decimal} × ${p.marks} = ${section}. ${oneDraw}`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(percent * p.marks), tag: 'ignored_decimal_point', feedback: `That is ${percent} × ${p.marks}. ${decimal} is less than 1, so the answer is less than ${p.marks}.` },
        { answer: said(p.marks * p.sections), tag: 'divided_by_decimal', feedback: `Multiplying by a number less than 1 makes it smaller, so the answer is less than ${p.marks}.` },
      ],
    },
    {
      skillId: 'percent_of_quantity', templateId: 'percent_of_whole', grade: 6, standard: '6.RP.A.3.C',
      prompt: `One turn lets out ${percent}% of the full store. The full store holds ${p.marks} units. How many units is ${percent}% of ${p.marks}?`,
      schema: num, answer: one(section), fieldLabels: ['Units'],
      hints: [`${percent}% means ${percent} out of 100. That is the same as ${toString(unitFraction)}, because ${p.sections} × ${percent}% = 100%.`, `So ${percent}% of ${p.marks} is ${toString(unitFraction)} of ${p.marks}.`],
      worked: `${percent}% = ${toString(unitFraction)}, and ${toString(unitFraction)} of ${p.marks} is ${p.marks} ÷ ${p.sections} = ${section} units. ${oneDraw}`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(percent), tag: 'percent_as_amount', feedback: `${percent} is the percent, not the units. Find ${percent} out of every 100, from a store of ${p.marks}.` },
        { answer: said(left), tag: 'found_the_rest', feedback: `${left} is what stays in the store, ${100 - percent}%. One turn lets out ${percent}%.` },
      ],
    },
  ]);
}

/** The tiers of a context, one per grade (index = grade), and any same-grade alternatives. */
export function byGrade(all: readonly VariantInstance[]): { tiers: VariantInstance[]; alternates: VariantInstance[] } {
  const tiers: VariantInstance[] = [];
  const alternates: VariantInstance[] = [];
  for (const v of all) {
    if (tiers[v.grade]) alternates.push(v);
    else tiers[v.grade] = v;
  }
  for (let g = 0; g < GRADE_COUNT; g++) if (!tiers[g]) throw new Error(`no question for grade ${g}`);
  return { tiers, alternates };
}

export interface BeatPlanParams {
  /** bells on the board (one per beat) */
  readonly beats: number;
  /** the chime-wings chime every this many beats */
  readonly every: number;
  /** the crow taps every this many beats (the second pattern, grade 4) */
  readonly other: number;
  /** the board's bells are hung in this many rows (the counting picture) */
  readonly rows: number;
}

function lcm(a: number, b: number): number {
  const g = (x: number, y: number): number => (y === 0 ? x : g(y, x % y));
  return (a * b) / g(a, b);
}

/**
 * The listening station's beat board (chapter 2, quest 1): 12 bells, one for
 * each beat; the chime-wings chime every 3 beats, so the catch-cups belong
 * on beats 3, 6, 9 and 12. Every grade's question is about that same board
 * and rhythm; whatever the question, the cups must still be hung on the
 * chiming beats before the station can listen (rhythm.ts).
 * K counts the bells; grade 1 adds on to the next chime; grade 2 adds equal
 * jumps to find the last chime; grade 3 divides the board by the wait;
 * grade 4 finds the first common multiple with the crow's taps; grade 5
 * relates two patterns; grade 6 finds the unit rate.
 */
export function beatVariants(p: BeatPlanParams): VariantInstance[] {
  const chimes = exactDiv(p.beats, p.every, 'chimes on the board');
  const perRow = exactDiv(p.beats, p.rows, 'bells per row');
  const together = lcm(p.every, p.other);
  if (together > p.beats) throw new RangeError('the two patterns must meet on the board');
  if (chimes < 3) throw new RangeError('need at least 3 chimes');
  const second = 2 * p.every;
  const chimeList = (n: number) => Array.from({ length: n }, (_, i) => (i + 1) * p.every);
  const sum = repeat(chimes, p.every).join(' + ');
  const bells: Representation = { kind: 'array', rows: p.rows, cols: perRow, things: BOARD_BELLS };
  const line: Representation = { kind: 'line', step: p.every, jumps: chimes, things: BEATS };
  const ordinal = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_array', grade: 0, standard: 'K.CC.B.5',
      prompt: 'The listening station has a bell for every beat. Count the bells. How many bells are on the board?',
      schema: num, answer: one(p.beats), fieldLabels: ['Bells'],
      hints: ['Touch each bell once and say one number for it. Start with the top row.', `The top row has ${perRow} bells. Keep counting on the next row: ${perRow + 1}, ${perRow + 2}, …`],
      worked: `Each row has ${perRow} bells. Counting every row gives ${p.beats} bells. The last number we say tells how many.`,
      representation: bells,
      misconceptions: [{ answer: said(perRow), tag: 'counted_one_row', feedback: 'That is one row. Keep counting the bells on the next row too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'add_on_next_chime', grade: 1, standard: '1.OA.C.6',
      prompt: `The first chime comes on beat ${p.every}. The next chime comes ${p.every} beats later. ${p.every} + ${p.every} = ? On which beat is the next chime?`,
      schema: num, answer: one(second), fieldLabels: ['Beat'],
      hints: [`${p.every} + ${p.every} is a double. Do you know it?`, `Start at ${p.every} and count on ${p.every} more: ${p.every + 1}, ${p.every + 2}, …`],
      worked: `${p.every} + ${p.every} = ${second}. The next chime comes on beat ${second}.`,
      representation: { kind: 'line', step: p.every, jumps: 2, things: BEATS },
      misconceptions: [
        { answer: said(p.every + 1), tag: 'next_beat', feedback: `That is the very next beat. The chime-wings wait ${p.every} beats, so count on ${p.every}.` },
        { answer: said(second - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${p.every}, the first number we say is ${p.every + 1}.` },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'repeated_addition_line', grade: 2, standard: '2.OA.C.4',
      prompt: `The chime-wings chime every ${p.every} beats. ${sum} = ? Jump by ${p.every}s on the number line. On which beat is the ${ordinal(chimes)} chime?`,
      schema: num, answer: one(p.beats), fieldLabels: ['Beat'],
      hints: [`Skip-count by ${p.every}s: ${chimeList(2).join(', ')}, …`, `Make ${chimes} jumps of ${p.every}. Say where each one lands.`],
      worked: `${sum} = ${p.beats}. ${chimes} jumps of ${p.every} land on ${p.beats}, so the ${ordinal(chimes)} chime is on beat ${p.beats}: the last bell.`,
      representation: line,
      misconceptions: [
        { answer: said(p.every * (chimes - 1)), tag: 'missed_a_jump', feedback: `That is the ${ordinal(chimes - 1)} chime. Make one more jump.` },
        { answer: said(p.every + chimes), tag: 'added_factors', feedback: `That adds ${p.every} and ${chimes}. Add ${p.every} again for every chime.` },
      ],
    },
    {
      skillId: 'divide_equal', templateId: 'measure_divide_line', grade: 3, standard: '3.OA.A.2',
      prompt: `The board has ${p.beats} beats. The chime-wings chime every ${p.every} beats. How many chimes is that? ${p.beats} ÷ ${p.every} = ?`,
      schema: num, answer: one(chimes), fieldLabels: ['Chimes'],
      hints: [`${p.beats} ÷ ${p.every} asks: how many jumps of ${p.every} make ${p.beats}?`, `Think multiplication: ? × ${p.every} = ${p.beats}.`],
      worked: `${chimes} × ${p.every} = ${p.beats}, so ${p.beats} ÷ ${p.every} = ${chimes}. The chime-wings chime ${chimes} times on the board.`,
      representation: line,
      misconceptions: [
        { answer: said(p.beats - p.every), tag: 'subtracted', feedback: `Dividing asks how many ${p.every}s fit in ${p.beats}, not what is left after one.` },
        { answer: said(p.beats * p.every), tag: 'multiplied_not_divided', feedback: `There are fewer chimes than beats, so the answer is less than ${p.beats}.` },
      ],
    },
    {
      skillId: 'factors_multiples', templateId: 'first_common_multiple', grade: 4, standard: '4.OA.B.4',
      prompt: `The chime-wings chime every ${p.every} beats. The crow taps every ${p.other} beats. Both start counting at 0. On which beat do they first sound together?`,
      schema: num, answer: one(together), fieldLabels: ['Beat'],
      hints: [`List the multiples of ${p.every}. They go ${chimeList(3).join(', ')}, and on. Then list the multiples of ${p.other} the same way.`, 'Look for the first number that is on both lists.'],
      worked: `The multiples of ${p.every} are ${chimeList(together / p.every).join(', ')}. The multiples of ${p.other} are ${Array.from({ length: together / p.other }, (_, i) => (i + 1) * p.other).join(', ')}. The first number on both lists is ${together}, so they first sound together on beat ${together}.`,
      representation: line,
      misconceptions: [
        { answer: said(p.every + p.other), tag: 'added', feedback: `Is ${p.every + p.other} a multiple of ${p.every}? Find a number that is on both lists.` },
        ...(p.every * p.other !== together ? [{ answer: said(p.every * p.other), tag: 'product_not_least', feedback: `They do sound together then, but they meet earlier. Find the first number on both lists.` }] : []),
      ],
    },
    {
      skillId: 'numerical_patterns', templateId: 'corresponding_terms', grade: 5, standard: '5.OA.B.3',
      prompt: `Chime number: 1, 2, 3, ${chimes}. Beat: ${chimeList(chimes - 1).join(', ')}, ?. Each beat is how many times its chime number? On which beat is chime ${chimes}?`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(p.every), rational(p.beats)], fieldLabels: ['Times as much', `Beat of chime ${chimes}`],
      hints: ['Line the two patterns up: chime 1 goes with the first beat, chime 2 with the second.', `Divide each beat by its chime number. Then use that rule for chime ${chimes}.`],
      worked: `${p.every} ÷ 1 = ${p.every}, ${second} ÷ 2 = ${p.every}, ${3 * p.every} ÷ 3 = ${p.every}: every beat is ${p.every} times its chime number. So chime ${chimes} is on beat ${chimes} × ${p.every} = ${p.beats}.`,
      representation: line,
      misconceptions: [
        { answer: said(p.every, p.every * (chimes - 1) + 1), tag: 'added_one', feedback: `The rule is right! The beats grow by ${p.every} each time, not by 1.` },
        { answer: said(p.every - 1, p.beats), tag: 'difference_not_ratio', feedback: `Beat ${p.beats} is right! Check the first part: how many times chime number 1 is beat ${p.every}?` },
      ],
    },
    {
      skillId: 'unit_rate', templateId: 'unit_rate_per_one', grade: 6, standard: '6.RP.A.2',
      prompt: `The chime-wings chimed ${chimes} times in ${p.beats} beats, always the same wait. What is the unit rate, in beats per chime?`,
      schema: num, answer: one(p.every), fieldLabels: ['Beats per chime'],
      hints: ['A unit rate tells how much for 1. Here: how many beats for 1 chime?', `${p.beats} beats for ${chimes} chimes is the same rate as ? beats for 1 chime. Divide both numbers by ${chimes}.`],
      worked: `${p.beats} beats for ${chimes} chimes: ${p.beats} ÷ ${chimes} = ${p.every}, so the unit rate is ${p.every} beats per chime.`,
      representation: { kind: 'shares', total: p.beats, parts: repeat(chimes, p.every), labels: Array.from({ length: chimes }, (_, i) => String(i + 1)), things: BEATS_PER_CHIME },
      misconceptions: [
        { answer: said(rational(chimes, p.beats)), tag: 'rate_inverted', feedback: 'That is chimes per beat. The question asks for beats per chime.' },
        { answer: said(p.beats * chimes), tag: 'multiplied_not_divided', feedback: `One chime takes only part of the ${p.beats} beats, so the rate is less than ${p.beats}.` },
      ],
    },
  ]);
}
