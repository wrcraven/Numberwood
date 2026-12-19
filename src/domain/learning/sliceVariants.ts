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
  | 'fraction_unit'
  | 'add_within_100'
  | 'add_within_20'
  | 'subtract_within_20'
  | 'equal_groups'
  | 'two_step_problem'
  | 'area_rect'
  | 'perimeter_rect'
  | 'volume_rect'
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
  | 'sequence_pattern'
  | 'numerical_patterns'
  | 'coordinate_first_quadrant'
  | 'signed_numbers'
  | 'missing_value';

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
  readonly look: 'tiles' | 'jars' | 'energy' | 'water' | 'dial' | 'bells' | 'beats' | 'blocks' | 'tally' | 'beds';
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
/** The beats on a number line for the shutter's knocks (chapter 2, quest 2). */
export const KNOCK_BEATS: Things = { one: 'beat', many: 'beats', all: 'beats', group: 'wait', groups: 'waits', topic: 'the knocks', look: 'beats' };
/** The second listening post's blocks, seen row by row (chapter 2, quest 3). */
export const POST_BLOCKS: Things = { one: 'block', many: 'blocks', all: 'blocks in the post', group: 'row', groups: 'rows', topic: 'the plot', look: 'blocks' };
/** The same blocks, one layer at a time. */
export const POST_LAYERS: Things = { one: 'block', many: 'blocks', all: 'blocks in the post', group: 'layer', groups: 'layers', topic: 'the post', look: 'blocks' };
/** The night's records (chapter 2, quest 4): a tally mark for every chime, one row for each listening turn. */
export const RECORD_TALLIES: Things = { one: 'mark', many: 'marks', all: 'tally marks in the record', group: 'turn', groups: 'turns', topic: 'the record', look: 'tally' };
/** The orchard's water (chapter 3): buckets in rows, and units shared between the rows of trees. */
export const ORCHARD_BUCKETS: Things = { one: 'bucket', many: 'buckets', all: 'buckets of water', group: 'row', groups: 'rows', topic: 'the buckets', look: 'jars' };
export const ORCHARD_WATER: Things = { one: 'unit', many: 'units', all: 'units of water', group: 'row', groups: 'rows', topic: 'the water', look: 'water' };
/** The sapling beds (chapter 3, quest 2): one spot for each sapling, 4 to a bed. */
export const BED_SPOTS: Things = { one: 'spot', many: 'spots', all: 'spots in the beds', group: 'bed', groups: 'beds', topic: 'the beds', look: 'beds' };
/** The sluice's surges on the number line (chapter 3, quest 3). */
export const SURGE_BEATS: Things = { one: 'beat', many: 'beats', all: 'beats', group: 'wait', groups: 'waits', topic: 'the surges', look: 'beats' };
/** The orchard's water shared fairly between rows and beds (chapter 3, quest 4). */
export const FAIR_WATER: Things = { one: 'unit', many: 'units', all: 'units of water', group: 'gate', groups: 'gates', topic: 'the water', look: 'water' };
/** Chapter 4: steps along the field mouse's path, the roots' beats, the waymarkers and the ridge's mornings. */
export const PATH_STEPS: Things = { one: 'step', many: 'steps', all: 'steps along the path', group: 'stretch', groups: 'stretches', topic: 'the path', look: 'beats' };
export const ROOT_BEATS: Things = { one: 'beat', many: 'beats', all: 'beats', group: 'wait', groups: 'waits', topic: 'the roots', look: 'beats' };
export const MARKER_BLOCKS: Things = { one: 'block', many: 'blocks', all: 'blocks in the waymarkers', group: 'waymarker', groups: 'waymarkers', topic: 'the waymarkers', look: 'blocks' };
export const RIDGE_STEPS: Things = { one: 'step', many: 'steps', all: 'steps from the stump', group: 'morning', groups: 'mornings', topic: 'the ridge', look: 'beats' };

/** The beats shared out to the chimes (for a rate: beats for each chime). */
export const PROP_BLOCKS: Things = { one: 'block', many: 'blocks', all: 'blocks in the props', group: 'prop', groups: 'props', topic: 'the props', look: 'blocks' };
export const FLUME_STEPS: Things = { one: 'step', many: 'steps', all: 'steps of flume', group: 'flume', groups: 'flumes', topic: 'the flumes', look: 'beats' };
export const CELLAR_WATER: Things = { one: 'unit', many: 'units', all: 'units of water', group: 'flume', groups: 'flumes', topic: 'the cellar water', look: 'water' };
export const HUM_BEATS: Things = { one: 'beat', many: 'beats', all: 'beats', group: 'wait', groups: 'waits', topic: 'the hum', look: 'beats' };
export const RING_BEATS: Things = { one: 'beat', many: 'beats', all: 'beats', group: 'wait', groups: 'waits', topic: 'the rings', look: 'beats' };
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

export interface KnockPlanParams {
  /** bells on the board (one per beat) */
  readonly beats: number;
  /** the shutter knocks every this many beats */
  readonly every: number;
  /** the chime-wings chime every this many beats (the pattern it is compared with) */
  readonly chimeEvery: number;
}

/**
 * The shutter's row on the listening station (chapter 2, quest 2): the loose
 * mill-hut shutter knocks every 4 beats on the same 12-beat board where the
 * chime-wings chime every 3. Every grade's question is about those two
 * patterns; whatever the question, the knock cups must then be hung on beats
 * 4, 8 and 12 before the station can listen (rhythm.ts).
 * K counts on to the next knock; grade 1 adds three equal numbers; grade 2
 * skip-counts by 4s; grade 3 divides the board by the wait; grade 4 extends
 * the pattern past the board; grade 5 compares the two patterns at beat 12;
 * grade 6 writes the ratio of chimes to knocks.
 */
export function knockVariants(p: KnockPlanParams): VariantInstance[] {
  const knocks = exactDiv(p.beats, p.every, 'knocks on the board');
  const chimes = exactDiv(p.beats, p.chimeEvery, 'chimes on the board');
  if (knocks !== 3) throw new RangeError('the shutter questions are written for 3 knocks on the board');
  const second = 2 * p.every;
  const sum = repeat(knocks, p.every).join(' + ');
  const line: Representation = { kind: 'line', step: p.every, jumps: knocks, things: KNOCK_BEATS };
  const next = [p.beats + p.every, p.beats + 2 * p.every];
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_on_line', grade: 0, standard: 'K.CC.A.2',
      prompt: `The shutter knocks on beat ${p.every}. Then it waits ${p.every} beats. Count on from ${p.every}: on which beat is the next knock?`,
      schema: num, answer: one(second), fieldLabels: ['Beat'],
      hints: [`Put your finger on ${p.every}. Say the next numbers: ${p.every + 1}, ${p.every + 2}, …`, `Say ${p.every} more numbers after ${p.every}. The last one you say is the beat.`],
      worked: `${Array.from({ length: p.every }, (_, i) => p.every + i + 1).join(', ')}. Counting on ${p.every} from ${p.every} lands on ${second}. The next knock is on beat ${second}.`,
      representation: { kind: 'line', step: p.every, jumps: 2, things: KNOCK_BEATS },
      misconceptions: [
        { answer: said(p.every + 1), tag: 'next_beat', feedback: `That is the very next beat. The shutter waits ${p.every} beats, so count on ${p.every}.` },
        { answer: said(second - 1), tag: 'counted_start', feedback: `So close! Start counting with the number after ${p.every}.` },
      ],
    },
    {
      skillId: 'add_within_20', templateId: 'add_three_equal', grade: 1, standard: '1.OA.A.2',
      prompt: `The shutter knocks ${knocks} times on the board, waiting ${p.every} beats each time. ${sum} = ?`,
      schema: num, answer: one(p.beats), fieldLabels: ['Beats'],
      hints: [`Add two of them first: ${p.every} + ${p.every} = ${second}.`, `Then count on ${p.every} more from ${second}.`],
      worked: `${p.every} + ${p.every} = ${second}, and ${second} + ${p.every} = ${p.beats}. So ${sum} = ${p.beats}: the last knock is on the last bell.`,
      representation: line,
      misconceptions: [
        { answer: said(second), tag: 'two_addends', feedback: `That adds two of them. There are ${knocks} to add.` },
        { answer: said(p.beats - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${second}, the first number we say is ${second + 1}.` },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'skip_count_line', grade: 2, standard: '2.OA.C.4',
      prompt: `Skip-count by ${p.every}s on the number line, one jump for each knock. ${p.every}, ${second}, ? On which beat is the ${knocks}rd knock?`,
      schema: num, answer: one(p.beats), fieldLabels: ['Beat'],
      hints: [`Each jump is ${p.every} beats. From ${second}, jump ${p.every} more.`, `${second} + ${p.every} = ?`],
      worked: `${p.every}, ${second}, ${p.beats}. ${knocks} jumps of ${p.every} land on ${p.beats}, so the ${knocks}rd knock is on beat ${p.beats}.`,
      representation: line,
      misconceptions: [
        { answer: said(second + 1), tag: 'counted_by_one', feedback: `Each jump is ${p.every} beats, not 1. Jump ${p.every} from ${second}.` },
        { answer: said(second + p.chimeEvery), tag: 'chime_wait', feedback: `${p.chimeEvery} is the chime-wings' wait. The shutter waits ${p.every} beats.` },
      ],
    },
    {
      skillId: 'divide_equal', templateId: 'measure_divide_line', grade: 3, standard: '3.OA.A.2',
      prompt: `The board has ${p.beats} beats, and the shutter knocks every ${p.every} beats. How many knocks is that? ${p.beats} ÷ ${p.every} = ?`,
      schema: num, answer: one(knocks), fieldLabels: ['Knocks'],
      hints: [`${p.beats} ÷ ${p.every} asks: how many jumps of ${p.every} make ${p.beats}?`, `Think multiplication: ? × ${p.every} = ${p.beats}.`],
      worked: `${knocks} × ${p.every} = ${p.beats}, so ${p.beats} ÷ ${p.every} = ${knocks}. The shutter knocks ${knocks} times on the board.`,
      representation: line,
      misconceptions: [
        { answer: said(chimes), tag: 'chime_count', feedback: `That is how many times the chime-wings chime. Count the shutter's jumps of ${p.every}.` },
        { answer: said(p.beats - p.every), tag: 'subtracted', feedback: `Dividing asks how many ${p.every}s fit in ${p.beats}, not what is left after one.` },
      ],
    },
    {
      skillId: 'sequence_pattern', templateId: 'extend_pattern', grade: 4, standard: '4.OA.C.5',
      prompt: `The knocks go ${p.every}, ${second}, ${p.beats}, and the rule is "add ${p.every}". If the board kept going, on which beats would the next two knocks be?`,
      schema: { kind: 'number_tuple', length: 2 }, answer: next.map((n) => rational(n)), fieldLabels: ['Next knock', 'The one after'],
      hints: [`Use the rule: ${p.beats} + ${p.every} is the next knock.`, 'Then add the same again to that number.'],
      worked: `${p.beats} + ${p.every} = ${next[0]}, and ${next[0]} + ${p.every} = ${next[1]}. Every knock is a multiple of ${p.every}, so the knocks are always on multiples of ${p.every}.`,
      representation: line,
      misconceptions: [
        { answer: said(p.beats + 1, p.beats + 2), tag: 'counted_by_one', feedback: `The rule is add ${p.every}, not add 1.` },
        { answer: said(next[0]!, next[0]! + 1), tag: 'second_by_one', feedback: `The first one is right! Use the same rule again: add ${p.every}.` },
      ],
    },
    {
      skillId: 'numerical_patterns', templateId: 'two_patterns_at', grade: 5, standard: '5.OA.B.3',
      prompt: `The chime-wings chime every ${p.chimeEvery} beats and the shutter knocks every ${p.every} beats. By beat ${p.beats}, how many chimes and how many knocks have there been?`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(chimes), rational(knocks)], fieldLabels: ['Chimes', 'Knocks'],
      hints: [`Write each pattern: add ${p.chimeEvery} from 0, and add ${p.every} from 0. Stop at ${p.beats}.`, 'Count the numbers in each list (not counting 0).'],
      worked: `Chimes: ${Array.from({ length: chimes }, (_, i) => (i + 1) * p.chimeEvery).join(', ')}, that is ${chimes}. Knocks: ${Array.from({ length: knocks }, (_, i) => (i + 1) * p.every).join(', ')}, that is ${knocks}. The faster pattern (the shorter wait) sounds more often.`,
      representation: line,
      misconceptions: [
        { answer: said(knocks, chimes), tag: 'swapped', feedback: 'Close! Check which one waits longer. The one with the longer wait sounds fewer times.' },
        { answer: said(p.chimeEvery, p.every), tag: 'waits_not_counts', feedback: 'Those are the waits. Count how many times each one sounds by beat 12.' },
      ],
    },
    {
      skillId: 'ratio_share', templateId: 'ratio_of_counts', grade: 6, standard: '6.RP.A.1',
      prompt: `In ${p.beats} beats the chime-wings chime ${chimes} times and the shutter knocks ${knocks} times. Write the ratio of chimes to knocks, ? : ?.`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(chimes), rational(knocks)], fieldLabels: ['Chimes', 'Knocks'],
      hints: ['A ratio compares two amounts in order. The first number is the chimes.', `"Chimes to knocks" means chimes first, then knocks.`],
      worked: `${chimes} chimes to ${knocks} knocks is the ratio ${chimes} : ${knocks}. For every ${chimes} chimes there are ${knocks} knocks.`,
      representation: line,
      misconceptions: [
        { answer: said(knocks, chimes), tag: 'ratio_reversed', feedback: 'The order matters in a ratio. Chimes come first here.' },
        { answer: said(p.chimeEvery, p.every), tag: 'waits_not_counts', feedback: 'Those are the waits between sounds. The ratio compares how many chimes and knocks there are.' },
      ],
    },
  ]);
}

export interface PostPlanParams {
  /** the plot's length and width (blocks), and the post's layers */
  readonly length: number;
  readonly width: number;
  readonly layers: number;
}

/**
 * The second listening post (chapter 2, quest 3): a block post on a staked
 * plot by the old regulator, `length` × `width` blocks and `layers` high
 * (3 × 2 × 2 = 12 blocks, one for each bell). Every grade's question is about
 * that plot and post; whatever the question, every outlined spot must then be
 * filled with a block before the bells can be hung (Game.postBuilt).
 * K counts the bottom layer; grade 1 adds the two layers; grade 2 adds equal
 * rows; grade 3 finds the plot's area; grade 4 the rope round it (perimeter);
 * grade 5 the post's volume; grade 6 solves for its height.
 */
export function postVariants(p: PostPlanParams): VariantInstance[] {
  const { length: l, width: w, layers: h } = p;
  if (h !== 2 || w !== 2) throw new RangeError('the post questions are written for a post 2 wide and 2 layers high');
  const layer = l * w;
  const total = layer * h;
  const rowsAll = w * h;
  const perimeter = 2 * (l + w);
  const plot: Representation = { kind: 'array', rows: w, cols: l, things: POST_BLOCKS };
  const allRows: Representation = { kind: 'array', rows: rowsAll, cols: l, things: POST_BLOCKS };
  const rowSum = repeat(rowsAll, l).join(' + ');
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_plot', grade: 0, standard: 'K.CC.B.5',
      prompt: `The stakes mark the bottom layer of the post: ${w} rows of ${l} spots. Count the spots. How many blocks go in the bottom layer?`,
      schema: num, answer: one(layer), fieldLabels: ['Blocks'],
      hints: ['Touch each spot once and say one number for it. Start with the top row.', `The first row has ${l} spots. Keep counting on the next row: ${l + 1}, …`],
      worked: `Each row has ${l} spots. Counting both rows gives ${layer}. The bottom layer takes ${layer} blocks.`,
      representation: plot,
      misconceptions: [{ answer: said(l), tag: 'counted_one_row', feedback: 'That is one row. Keep counting the spots on the next row too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'add_two_layers', grade: 1, standard: '1.OA.C.6',
      prompt: `The bottom layer of the post takes ${layer} blocks. The top layer takes ${layer} more. ${layer} + ${layer} = ? How many blocks is that?`,
      schema: num, answer: one(total), fieldLabels: ['Blocks'],
      hints: [`${layer} + ${layer} is a double. Do you know it?`, `Start at ${layer} and count on ${layer} more: ${layer + 1}, ${layer + 2}, …`],
      worked: `${layer} + ${layer} = ${total}. The post takes ${total} blocks, one for each bell.`,
      representation: { kind: 'array', rows: h, cols: layer, things: POST_LAYERS },
      misconceptions: [
        { answer: said(layer + 1), tag: 'added_one', feedback: `That adds 1. The top layer has ${layer} blocks, so count on ${layer}.` },
        { answer: said(total - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${layer}, the first number we say is ${layer + 1}.` },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'add_equal_rows', grade: 2, standard: '2.OA.C.4',
      prompt: `The post has ${rowsAll} rows of ${l} blocks: ${w} rows in each layer. ${rowSum} = ? How many blocks does the post take?`,
      schema: num, answer: one(total), fieldLabels: ['Blocks'],
      hints: [`Skip-count by ${l}s, one row at a time: ${l}, ${2 * l}, …`, `Say one number for each of the ${rowsAll} rows.`],
      worked: `${Array.from({ length: rowsAll }, (_, i) => (i + 1) * l).join(', ')}. ${rowSum} = ${total}, so the post takes ${total} blocks.`,
      representation: allRows,
      misconceptions: [
        { answer: said(l * (rowsAll - 1)), tag: 'missed_a_row', feedback: `That is ${rowsAll - 1} rows. Count on ${l} more for the last row.` },
        { answer: said(l + rowsAll), tag: 'added_factors', feedback: `That adds ${l} and ${rowsAll}. Add ${l} again for every row.` },
      ],
    },
    {
      skillId: 'area_rect', templateId: 'area_of_plot', grade: 3, standard: '3.MD.C.7',
      prompt: `The plot is ${l} blocks long and ${w} blocks wide. What is its area, in squares? ${w} × ${l} = ?`,
      schema: num, answer: one(layer), fieldLabels: ['Squares'],
      hints: [`Area counts the squares that cover the plot. There are ${w} rows of ${l}.`, `${w} × ${l} is the same as ${repeat(w, l).join(' + ')}.`],
      worked: `${w} rows of ${l} squares: ${w} × ${l} = ${layer}. The plot's area is ${layer} squares, so each layer takes ${layer} blocks.`,
      representation: plot,
      misconceptions: [
        { answer: said(l + w), tag: 'added_sides', feedback: `That adds the sides. Area counts every square: ${w} rows of ${l}.` },
        { answer: said(perimeter), tag: 'perimeter_not_area', feedback: 'That is the distance around the edge. Area counts the squares inside.' },
      ],
    },
    {
      skillId: 'perimeter_rect', templateId: 'rope_round_plot', grade: 4, standard: '4.MD.A.3',
      prompt: `A rope goes once around the plot, from stake to stake. The plot is ${l} blocks long and ${w} blocks wide. How long is the rope? 2 × (${l} + ${w}) = ?`,
      schema: num, answer: one(perimeter), fieldLabels: ['Blocks long'],
      hints: [`Walk around the edge: ${l}, then ${w}, then ${l}, then ${w}.`, `${l} + ${w} is half-way round. Double it.`],
      worked: `${l} + ${w} = ${l + w} is half-way round, and 2 × ${l + w} = ${perimeter}. The rope is ${perimeter} blocks long.`,
      representation: plot,
      misconceptions: [
        { answer: said(l + w), tag: 'half_way_round', feedback: 'That goes half-way round. The rope goes all the way round.' },
        { answer: said(layer), tag: 'area_not_perimeter', feedback: 'That is the area, the squares inside. The rope goes around the edge.' },
      ],
    },
    {
      skillId: 'volume_rect', templateId: 'volume_of_post', grade: 5, standard: '5.MD.C.5',
      prompt: `The post is ${l} blocks long, ${w} blocks wide and ${h} blocks tall. What is its volume, in blocks? ${l} × ${w} × ${h} = ?`,
      schema: num, answer: one(total), fieldLabels: ['Blocks'],
      hints: [`One layer is ${l} × ${w} blocks.`, `There are ${h} layers the same size. Multiply one layer by ${h}.`],
      worked: `One layer is ${l} × ${w} = ${layer} blocks, and ${h} layers make ${layer} × ${h} = ${total}. The post's volume is ${total} blocks.`,
      representation: allRows,
      misconceptions: [
        { answer: said(l + w + h), tag: 'added_edges', feedback: 'That adds the edges. Volume counts every block: multiply them.' },
        { answer: said(layer), tag: 'one_layer', feedback: `That is one layer. The post is ${h} layers tall.` },
      ],
    },
    {
      skillId: 'one_step_equation', templateId: 'post_height', grade: 6, standard: '6.EE.B.7',
      prompt: `The post must hold ${total} blocks, one for each bell. Its plot is ${l} by ${w}, so each layer takes ${layer} blocks. Solve ${layer} × h = ${total} to find h, the number of layers.`,
      schema: num, answer: one(h), fieldLabels: ['h'],
      hints: [`h is how many layers of ${layer} make ${total}.`, `Undo the multiplying: divide ${total} by ${layer}.`],
      worked: `${layer} × h = ${total}, so h = ${total} ÷ ${layer} = ${h}. The post is ${h} layers high.`,
      representation: allRows,
      misconceptions: [
        { answer: said(total - layer), tag: 'subtracted', feedback: `h counts layers of ${layer}. Divide ${total} by ${layer} instead of taking ${layer} away.` },
        { answer: said(total * layer), tag: 'multiplied_not_divided', feedback: `To find h, undo the multiplying: divide ${total} by ${layer}.` },
      ],
    },
  ]);
}

export interface RecordPlanParams {
  /** listening turns on each record (each turn is one 12-beat board) */
  readonly turns: number;
  /** chimes in one turn (12 beats, a chime every 3) */
  readonly perTurn: number;
  /** turns in the whole night */
  readonly nightTurns: number;
  /** the crow's own record, turn by turn (she counts with more enthusiasm than care) */
  readonly crow: readonly number[];
}

/**
 * The midnight record (chapter 2, quest 4): the listening station's record and
 * the second post's record, laid side by side, plus the crow's. Each record is
 * a row of tally marks for every listening turn. Every grade reads the
 * records; whatever the question, the second post's record must then be
 * copied onto the station's board (rhythm.ts) before the two can be compared.
 * K counts a record's marks; grade 1 adds its turns; grade 2 puts the two
 * records together; grade 3 reads a scaled picture graph; grade 4 compares the
 * night with one turn; grade 5 evaluates an expression for both records;
 * grade 6 finds the mean of the crow's record.
 */
export function recordVariants(p: RecordPlanParams): VariantInstance[] {
  const { turns, perTurn: k } = p;
  if (turns !== 3) throw new RangeError('the record questions are written for 3 turns');
  const one = turns * k;
  const both = 2 * one;
  const night = p.nightTurns * k;
  const crowTotal = p.crow.reduce((a, b) => a + b, 0);
  const mean = exactDiv(crowTotal, p.crow.length, "the crow's mean");
  if (mean === k) throw new RangeError("the crow's record should not agree with the posts");
  const rec: Representation = { kind: 'array', rows: turns, cols: k, things: RECORD_TALLIES };
  const sum = repeat(turns, k).join(' + ');
  const answer1 = (n: number) => [rational(n)] as const;
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_record', grade: 0, standard: 'K.CC.B.5',
      prompt: `The second post made a tally mark for every chime it heard: ${turns} rows of marks, one row for each listening turn. Count all the marks. How many chimes did it record?`,
      schema: num, answer: answer1(one), fieldLabels: ['Chimes'],
      hints: ['Touch each mark once and say one number for it. Start with the top row.', `The first row has ${k} marks. Keep counting on the next row: ${k + 1}, …`],
      worked: `Each row has ${k} marks. Counting every row gives ${one}. The second post recorded ${one} chimes.`,
      representation: rec,
      misconceptions: [{ answer: said(k), tag: 'counted_one_row', feedback: 'That is one row. Keep counting the marks on the other rows too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'add_turns', grade: 1, standard: '1.OA.A.2',
      prompt: `The station's record has ${k} chimes in each of its ${turns} listening turns. ${sum} = ? How many chimes did it record?`,
      schema: num, answer: answer1(one), fieldLabels: ['Chimes'],
      hints: [`Add two of them first: ${k} + ${k} = ${2 * k}.`, `Then count on ${k} more from ${2 * k}.`],
      worked: `${k} + ${k} = ${2 * k}, and ${2 * k} + ${k} = ${one}. The station recorded ${one} chimes.`,
      representation: rec,
      misconceptions: [
        { answer: said(2 * k), tag: 'two_addends', feedback: `That adds two turns. There are ${turns} turns to add.` },
        { answer: said(one - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${2 * k}, the first number we say is ${2 * k + 1}.` },
      ],
    },
    {
      skillId: 'add_within_100', templateId: 'add_two_records', grade: 2, standard: '2.NBT.B.5',
      prompt: `The station recorded ${one} chimes. The second post recorded ${one} chimes too. ${one} + ${one} = ? How many chimes are in both records together?`,
      schema: num, answer: answer1(both), fieldLabels: ['Chimes'],
      hints: [`Add the tens, then the ones.`, `${one} is 10 and ${one - 10}. Add 10 + 10, then ${one - 10} + ${one - 10}.`],
      worked: `10 + 10 = 20 and ${one - 10} + ${one - 10} = ${2 * (one - 10)}, so ${one} + ${one} = ${both}. Both records together have ${both} chimes.`,
      representation: { kind: 'array', rows: 2, cols: one, things: RECORD_TALLIES },
      misconceptions: [
        { answer: said(one), tag: 'one_record', feedback: 'That is one record. Add the other record too.' },
        { answer: said(20 + one - 10), tag: 'missed_ones', feedback: 'You added the tens. Add the ones from both records too.' },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'picture_graph', grade: 3, standard: '3.MD.B.3',
      prompt: `In the hedgehog's picture graph, each bell picture stands for ${k} chimes. The second post's row has ${turns} bell pictures. How many chimes did the second post record?`,
      schema: num, answer: answer1(one), fieldLabels: ['Chimes'],
      hints: [`Each bell is worth ${k} chimes, not 1.`, `Count by ${k}s, one bell at a time.`],
      worked: `${turns} bells of ${k} chimes: ${turns} × ${k} = ${one}. The second post recorded ${one} chimes.`,
      representation: rec,
      misconceptions: [
        { answer: said(turns), tag: 'counted_pictures', feedback: `That counts the bell pictures. Each one stands for ${k} chimes.` },
        { answer: said(turns + k), tag: 'added_key', feedback: `Each bell is worth ${k} chimes. Add ${k} for every bell.` },
      ],
    },
    {
      skillId: 'multiplicative_compare', templateId: 'night_vs_turn', grade: 4, standard: '4.OA.A.2',
      prompt: `In one listening turn the station records ${k} chimes. In the whole night it recorded ${night} chimes. The night's record is how many times as many as one turn's?`,
      schema: num, answer: answer1(p.nightTurns), fieldLabels: ['Times as many'],
      hints: [`"How many times as many" asks: how many ${k}s make ${night}?`, `Think: ? × ${k} = ${night}.`],
      worked: `${p.nightTurns} × ${k} = ${night}, so ${night} is ${p.nightTurns} times as many as ${k}. The night was ${p.nightTurns} listening turns long.`,
      representation: { kind: 'array', rows: p.nightTurns, cols: k, things: RECORD_TALLIES },
      misconceptions: [
        { answer: said(night - k), tag: 'subtracted', feedback: `That is how many more. "Times as many" asks how many ${k}s fit in ${night}.` },
        { answer: said(night * k), tag: 'multiplied_not_divided', feedback: `The whole night is more than one turn, so find how many ${k}s make ${night}.` },
      ],
    },
    {
      skillId: 'two_step_problem', templateId: 'both_records_expression', grade: 5, standard: '5.OA.A.1',
      prompt: `Each record has ${turns} turns of ${k} chimes. The chimes in both records are (${sum}) × 2. Work it out: brackets first.`,
      schema: num, answer: answer1(both), fieldLabels: ['Chimes'],
      hints: ['Work inside the brackets first.', `${sum} = ${one}. Then multiply by 2.`],
      worked: `${sum} = ${one}, and ${one} × 2 = ${both}. Both records together have ${both} chimes.`,
      representation: { kind: 'array', rows: 2 * turns, cols: k, things: RECORD_TALLIES },
      misconceptions: [
        { answer: said(k + k + k * 2), tag: 'ignored_brackets', feedback: 'Brackets first: add all three turns, then multiply by 2.' },
        { answer: said(one), tag: 'one_record', feedback: 'That is one record. The × 2 counts both.' },
      ],
    },
    {
      skillId: 'divide_equal', templateId: 'crow_mean', grade: 6, standard: '6.SP.B.5c',
      prompt: `The crow kept a record too: ${p.crow.join(', ')} chimes in her ${p.crow.length} turns. What is the mean number of chimes per turn in her record?`,
      schema: num, answer: answer1(mean), fieldLabels: ['Mean'],
      hints: ['The mean is the total shared out equally between the turns.', `Add her turns: ${p.crow.join(' + ')}. Then divide by ${p.crow.length}.`],
      worked: `${p.crow.join(' + ')} = ${crowTotal}, and ${crowTotal} ÷ ${p.crow.length} = ${mean}. Her mean is ${mean} chimes a turn, but the posts heard ${k} every turn: her record is not as careful as theirs.`,
      representation: { kind: 'array', rows: p.crow.length, cols: mean, things: RECORD_TALLIES },
      misconceptions: [
        { answer: said(crowTotal), tag: 'total_not_mean', feedback: `That is her total. Share it out equally between her ${p.crow.length} turns.` },
        { answer: said(k), tag: 'posts_mean', feedback: `That is what the posts heard each turn. Work out the crow's own mean from her numbers.` },
      ],
    },
  ]);
}

export interface OrchardParams {
  /** units the sluice gives a morning, and the rows of trees */
  readonly source: number;
  readonly rows: number;
}

/**
 * Sharing the sluice's water equally between the orchard's rows (chapter 3,
 * quest 1: 12 units, 4 rows of 3 trees). Whatever the question, the gates must
 * then send 3 units to every row (flow.ts) before the trees straighten.
 * K counts the buckets; grade 1 adds the rows; grade 2 finds what is left for
 * the last row; grade 3 divides; grade 4 finds an equivalent fraction; grade 5
 * the fraction and units left; grade 6 the unit rate.
 */
export function orchardVariants(p: OrchardParams): VariantInstance[] {
  const share = exactDiv(p.source, p.rows, 'equal share');
  if (p.rows !== 4) throw new RangeError('the orchard questions are written for 4 rows');
  const sum = repeat(p.rows, share).join(' + ');
  const unitFraction = rational(1, p.rows);
  const othersGet = rational(p.rows - 1, p.rows);
  const buckets: Representation = { kind: 'array', rows: p.rows, cols: share, things: ORCHARD_BUCKETS };
  const sharesRep: Representation = { kind: 'shares', total: p.source, parts: repeat(p.rows, share), labels: ['A1', 'A2', 'P1', 'P2'], things: ORCHARD_WATER };
  const [twelfth, twelfths] = fractionName(p.source);
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_buckets', grade: 0, standard: 'K.CC.B.5',
      prompt: `The field mouse lined up buckets of water: ${p.rows} rows of buckets, ${share} in each row. Count all the buckets. How many are there?`,
      schema: num, answer: one(p.source), fieldLabels: ['Buckets'],
      hints: ['Count one row, then keep counting into the next row. Do not start again at 1.', `The first row has ${share}. Keep going: ${share + 1}, ${share + 2}, …`],
      worked: `${p.rows} rows of ${share} buckets make ${p.source} buckets.`, representation: buckets,
      misconceptions: [{ answer: said(share), tag: 'counted_one_row', feedback: 'That is one row. Keep counting the other rows too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'add_four_rows', grade: 1, standard: '1.OA.A.2',
      prompt: `Each of the ${p.rows} rows of trees needs ${share} units of water. ${sum} = ?`,
      schema: num, answer: one(p.source), fieldLabels: ['Units in all'],
      hints: [`Add two of them first: ${share} + ${share} = ${share * 2}.`, `Then add the next ${share}, and the last ${share}.`],
      worked: `${sum} = ${p.source}. The sluice must give out ${p.source} units.`, representation: buckets,
      misconceptions: [{ answer: said(share * (p.rows - 1)), tag: 'missed_addend', feedback: `Count how many ${share}s there are. Did every row get added?` }],
    },
    {
      skillId: 'two_step_problem', templateId: 'left_for_last_row', grade: 2, standard: '2.OA.A.1',
      prompt: `The sluice gives ${p.source} units of water. The two apple rows get ${share} units each, and the first pear row gets ${share}. How many units are left for the last pear row?`,
      schema: num, answer: one(share), fieldLabels: ['Left for the last row'],
      hints: [`Step 1: how many do the first three rows get together? ${repeat(p.rows - 1, share).join(' + ')} = ?`, `Step 2: take that away from the ${p.source} units.`],
      worked: `Step 1: ${repeat(p.rows - 1, share).join(' + ')} = ${share * (p.rows - 1)}. Step 2: ${p.source} − ${share * (p.rows - 1)} = ${share}. The last row gets ${share} units, the same as the others.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(share * (p.rows - 1)), tag: 'stopped_after_step_one', feedback: `That is what the first three rows get together. Now take it away from ${p.source}.` },
        { answer: said(p.source - share), tag: 'took_away_once', feedback: 'Three rows have had water already. Take away all of their shares.' },
      ],
    },
    {
      skillId: 'divide_equal', templateId: 'rows_equal_share', grade: 3, standard: '3.OA.A.2',
      prompt: `Share ${p.source} units of water equally between ${p.rows} rows of trees. ${p.source} ÷ ${p.rows} = ?`,
      schema: num, answer: one(share), fieldLabels: ['Per row'],
      hints: [`Give each row one unit at a time until all ${p.source} are given out.`, `Think of the multiplication fact: ${p.rows} × ? = ${p.source}.`],
      worked: `${p.rows} × ${share} = ${p.source}, so ${p.source} ÷ ${p.rows} = ${share}. Each row gets ${share} units.`, representation: sharesRep,
      misconceptions: [
        { answer: said(p.source - p.rows), tag: 'subtracted', feedback: 'Sharing equally means splitting into equal groups, not taking some away.' },
        { answer: said(p.source * p.rows), tag: 'multiplied_not_divided', feedback: `Each row gets only part of the ${p.source} units, so the answer is less than ${p.source}.` },
      ],
    },
    {
      skillId: 'fraction_equivalence', templateId: 'row_fraction', grade: 4, standard: '4.NF.A.1',
      prompt: `Each row gets ${toString(unitFraction)} of the sluice's water. The sluice gives ${p.source} units, so 1 unit is 1/${p.source}. Fill in: ${toString(unitFraction)} = ?/${p.source}.`,
      schema: num, answer: one(share), fieldLabels: [cap(twelfths)],
      hints: [`To get ${p.source} on the bottom, multiply ${p.rows} by some number: ${p.rows} × ? = ${p.source}.`, 'Multiply the top by that same number. The fraction stays the same size.'],
      worked: `${p.rows} × ${share} = ${p.source}, so ${toString(unitFraction)} = ${share}/${p.source}. Each row gets ${share} ${twelfths} of the water: ${share} units.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(1), tag: 'kept_numerator', feedback: `1/${p.source} is just one ${twelfth}, a much smaller part. Multiply the top and the bottom by the same number.` },
        { answer: said(p.rows), tag: 'used_denominator', feedback: `What do you multiply ${p.rows} by to get ${p.source}? Multiply the top by that number too.` },
      ],
    },
    {
      skillId: 'fraction_add_sub', templateId: 'row_fraction_left', grade: 5, standard: '5.NF.A.2',
      prompt: `The first ${p.rows - 1} rows each get ${toString(unitFraction)} of the water. What fraction is left for the last row, and how many of the ${p.source} units is that?`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [unitFraction, rational(share)], fieldLabels: ['Fraction left', 'Units'],
      hints: [`All the water is 1 whole, ${p.rows}/${p.rows}. The first ${p.rows - 1} rows get ${toString(othersGet)} together.`, `1 − ${toString(othersGet)} is the fraction left. Then find that fraction of ${p.source} units.`],
      worked: `1 − ${toString(othersGet)} = ${toString(unitFraction)}, and ${toString(unitFraction)} of ${p.source} is ${p.source} ÷ ${p.rows} = ${share} units.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(othersGet, share * (p.rows - 1)), tag: 'found_used_not_left', feedback: `That is what the first ${p.rows - 1} rows get together. How much is left?` },
        { answer: said(unitFraction, p.rows), tag: 'units_from_denominator', feedback: `The fraction is right! Now find ${toString(unitFraction)} of ${p.source}: split ${p.source} into ${p.rows} equal parts.` },
      ],
    },
    {
      skillId: 'unit_rate', templateId: 'units_per_row', grade: 6, standard: '6.RP.A.2',
      prompt: `The sluice sends ${p.source} units of water to ${p.rows} rows, the same to each. What is the unit rate, in units per row?`,
      schema: num, answer: one(share), fieldLabels: ['Units per row'],
      hints: ['A unit rate tells how much for 1. Here: how many units for 1 row?', `${p.source} units for ${p.rows} rows is the same rate as ? units for 1 row. Divide both by ${p.rows}.`],
      worked: `${p.source} ÷ ${p.rows} = ${share}, so the unit rate is ${share} units per row.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(rational(p.rows, p.source)), tag: 'rate_inverted', feedback: 'That is rows per unit of water. The question asks for units per row.' },
        { answer: said(p.source * p.rows), tag: 'multiplied_not_divided', feedback: `One row gets only part of the ${p.source} units, so the rate is less than ${p.source}.` },
      ],
    },
  ]);
}

export interface BedParams {
  /** beds, and saplings (blocks) in each */
  readonly beds: number;
  readonly length: number;
}

/**
 * The sapling beds (chapter 3, quest 2): 2 beds, each 4 blocks long and 1
 * wide, one sapling to a block. Whatever the question, every outlined spot
 * must then hold a block (a build site) before the saplings are planted.
 */
export function bedVariants(p: BedParams): VariantInstance[] {
  if (p.beds !== 2 || p.length !== 4) throw new RangeError('the bed questions are written for 2 beds of 4');
  const L = p.length;
  const all = p.beds * L;
  const both: Representation = { kind: 'array', rows: p.beds, cols: L, things: BED_SPOTS };
  const bed: Representation = { kind: 'array', rows: 1, cols: L, things: BED_SPOTS };
  const perimeter = 2 * (L + 1);
  const half = rational(1, 2);
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_bed_spots', grade: 0, standard: 'K.CC.B.5',
      prompt: `There are ${p.beds} beds, with ${L} spots in each bed for a sapling. Count all the spots. How many saplings can be planted?`,
      schema: num, answer: one(all), fieldLabels: ['Saplings'],
      hints: ['Touch each spot once and say one number for it.', `The first bed has ${L} spots. Keep counting on the next bed: ${L + 1}, …`],
      worked: `Each bed has ${L} spots. Counting both beds gives ${all}.`, representation: both,
      misconceptions: [{ answer: said(L), tag: 'counted_one_bed', feedback: 'That is one bed. Keep counting the spots in the other bed too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'add_two_beds', grade: 1, standard: '1.OA.C.6',
      prompt: `The apple bed holds ${L} saplings and the pear bed holds ${L} saplings. ${L} + ${L} = ?`,
      schema: num, answer: one(all), fieldLabels: ['Saplings'],
      hints: [`${L} + ${L} is a double. Do you know it?`, `Start at ${L} and count on ${L} more.`],
      worked: `${L} + ${L} = ${all}. The two beds hold ${all} saplings.`, representation: both,
      misconceptions: [{ answer: said(L + 1), tag: 'added_one', feedback: `That adds 1. The pear bed holds ${L}, so count on ${L}.` }],
    },
    {
      skillId: 'equal_groups', templateId: 'pairs_of_saplings', grade: 2, standard: '2.OA.C.3',
      prompt: `The ${all} saplings are planted in pairs: one apple and one pear, side by side across the two beds. How many pairs are there?`,
      schema: num, answer: one(all / 2), fieldLabels: ['Pairs'],
      hints: ['A pair is two saplings.', `Count the saplings in twos until you reach ${all}. Count how many twos you said.`],
      worked: `${Array.from({ length: all / 2 }, (_, i) => 2 * (i + 1)).join(', ')}: that is ${all / 2} twos, so ${all / 2} pairs. ${all} is even: every sapling has a partner.`,
      representation: both,
      misconceptions: [
        { answer: said(all), tag: 'counted_saplings', feedback: 'That counts every sapling. Count the pairs: two saplings make one pair.' },
        { answer: said(2), tag: 'counted_beds', feedback: 'That is the number of beds. Count how many pairs of saplings there are.' },
      ],
    },
    {
      skillId: 'fraction_unit', templateId: 'block_of_bed', grade: 3, standard: '3.NF.A.1',
      prompt: `A bed is ${L} blocks long, all the same size. One block is what fraction of the bed?`,
      schema: num, answer: [rational(1, L)], fieldLabels: ['Fraction of the bed'],
      hints: [`The bed is cut into ${L} equal parts.`, 'One part out of all the equal parts: write 1 on top and the number of parts underneath.'],
      worked: `The bed has ${L} equal blocks. One block is 1 of ${L} equal parts: 1/${L} of the bed.`,
      representation: bed,
      misconceptions: [
        { answer: said(L), tag: 'whole_number', feedback: `That is how many blocks there are. Write one block as a fraction of the bed: 1 over how many?` },
        { answer: said(rational(L, 1)), tag: 'upside_down', feedback: 'Turn it over: one part goes on top, the number of equal parts underneath.' },
      ],
    },
    {
      skillId: 'perimeter_rect', templateId: 'rope_round_bed', grade: 4, standard: '4.MD.A.3',
      prompt: `A bed is ${L} blocks long and 1 block wide. A little fence goes all the way around it. How long is the fence? 2 × (${L} + 1) = ?`,
      schema: num, answer: one(perimeter), fieldLabels: ['Blocks long'],
      hints: [`Walk around the edge: ${L}, then 1, then ${L}, then 1.`, `${L} + 1 is half-way round. Double it.`],
      worked: `${L} + 1 = ${L + 1} is half-way round, and 2 × ${L + 1} = ${perimeter}. The fence is ${perimeter} blocks long.`,
      representation: bed,
      misconceptions: [
        { answer: said(L + 1), tag: 'half_way_round', feedback: 'That goes half-way round. The fence goes all the way round.' },
        { answer: said(L), tag: 'area_not_perimeter', feedback: 'That is the area, the squares inside. The fence goes around the edge.' },
      ],
    },
    {
      skillId: 'fraction_of_quantity', templateId: 'water_for_bed', grade: 5, standard: '5.NF.B.4',
      prompt: `Each sapling needs 1/2 unit of water a morning. A bed has ${L} saplings. ${L} × 1/2 = ? How many units does a bed need?`,
      schema: num, answer: one(L / 2), fieldLabels: ['Units'],
      hints: [`${L} × 1/2 means ${L} halves.`, 'Two halves make one whole unit.'],
      worked: `${L} × 1/2 = ${L}/2 = ${L / 2}. A bed needs ${L / 2} units of water a morning.`,
      representation: bed,
      misconceptions: [
        { answer: said(L * 2), tag: 'multiplied_by_two', feedback: 'Each sapling needs less than a whole unit, so the bed needs less than 4 units.' },
        { answer: said(half), tag: 'one_sapling', feedback: `That is one sapling. The bed has ${L} of them.` },
      ],
    },
    {
      skillId: 'two_step_problem', templateId: 'perimeter_formula', grade: 6, standard: '6.EE.A.2c',
      prompt: `The fence around a bed is P = 2 × (l + w). Find P when l = ${L} and w = 1.`,
      schema: num, answer: one(perimeter), fieldLabels: ['P'],
      hints: [`Put the numbers in: 2 × (${L} + 1).`, 'Brackets first, then multiply.'],
      worked: `P = 2 × (${L} + 1) = 2 × ${L + 1} = ${perimeter}.`,
      representation: bed,
      misconceptions: [
        { answer: said(2 * L + 1), tag: 'ignored_brackets', feedback: 'Brackets first: add l and w, then multiply by 2.' },
        { answer: said(L + 1), tag: 'forgot_double', feedback: 'That is the brackets. Now multiply by 2.' },
      ],
    },
  ]);
}

export interface SurgeParams {
  readonly beats: number;
  readonly every: number;
  /** the inventor's old pump thumps every so many beats (grade 5 compares it) */
  readonly pumpEvery: number;
  /** grade 6 scales the rate up to this many beats */
  readonly longer: number;
}

/**
 * The sluice's surges (chapter 3, quest 3): a surge every 3 beats on the
 * 12-beat board, the same rhythm as the chime-wings. Whatever the question,
 * the cups must then hang on the surging beats (rhythm.ts).
 */
export function surgeVariants(p: SurgeParams): VariantInstance[] {
  const surges = exactDiv(p.beats, p.every, 'surges on the board');
  if (surges !== 4) throw new RangeError('the surge questions are written for 4 surges');
  const line: Representation = { kind: 'line', step: p.every, jumps: surges, things: SURGE_BEATS };
  const longer = exactDiv(p.longer, p.every, 'surges in the longer time');
  const times = exactDiv(p.pumpEvery, p.every, 'pump to surge');
  const pump = Array.from({ length: 4 }, (_, i) => (i + 1) * p.pumpEvery);
  const surge = Array.from({ length: 4 }, (_, i) => (i + 1) * p.every);
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_surges', grade: 0, standard: 'K.CC.B.5',
      prompt: `The sluice surges every ${p.every} beats. On the number line, every jump ends in a surge. Count the jumps to beat ${p.beats}. How many surges are there?`,
      schema: num, answer: one(surges), fieldLabels: ['Surges'],
      hints: ['Touch each jump once and say one number for it.', 'Count the arches, not the numbers under them.'],
      worked: `There are ${surges} jumps to beat ${p.beats}, so the sluice surges ${surges} times.`, representation: line,
      misconceptions: [{ answer: said(p.beats), tag: 'counted_beats', feedback: 'That is the number of beats. Count the jumps: one for each surge.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'next_surge', grade: 1, standard: '1.OA.C.6',
      prompt: `A surge comes on beat ${2 * p.every}. The next one comes ${p.every} beats later. ${2 * p.every} + ${p.every} = ?`,
      schema: num, answer: one(3 * p.every), fieldLabels: ['Beat'],
      hints: [`Start at ${2 * p.every}. Count on ${p.every} more.`, `${2 * p.every + 1}, ${2 * p.every + 2}, …`],
      worked: `${2 * p.every} + ${p.every} = ${3 * p.every}. The next surge is on beat ${3 * p.every}.`,
      representation: { kind: 'line', step: p.every, jumps: 3, things: SURGE_BEATS },
      misconceptions: [{ answer: said(2 * p.every + 1), tag: 'next_beat', feedback: `That is the very next beat. The sluice waits ${p.every} beats, so count on ${p.every}.` }],
    },
    {
      skillId: 'equal_groups', templateId: 'surges_skip_count', grade: 2, standard: '2.OA.C.4',
      prompt: `Skip-count by ${p.every}s: ${surge.slice(0, 3).join(', ')}, ? On which beat is the ${surges}th surge?`,
      schema: num, answer: one(p.beats), fieldLabels: ['Beat'],
      hints: [`Each jump is ${p.every} beats. From ${surge[2]}, jump ${p.every} more.`, `${surge[2]} + ${p.every} = ?`],
      worked: `${surge.join(', ')}. The ${surges}th surge is on beat ${p.beats}, the last bell of the board.`,
      representation: line,
      misconceptions: [{ answer: said(surge[2]! + 1), tag: 'counted_by_one', feedback: `Each jump is ${p.every} beats, not 1.` }],
    },
    {
      skillId: 'fraction_unit', templateId: 'board_quarters', grade: 3, standard: '3.NF.A.1',
      prompt: `The ${p.beats}-beat board splits into ${surges} equal waits of ${p.every} beats, each ending in a surge. What fraction of the board is one wait?`,
      schema: num, answer: [rational(1, surges)], fieldLabels: ['Fraction of the board'],
      hints: [`The board is cut into ${surges} equal waits.`, 'One part out of all the equal parts: 1 on top, the number of parts underneath.'],
      worked: `There are ${surges} equal waits, so one wait is 1/${surges} of the board.`,
      representation: line,
      misconceptions: [
        { answer: said(rational(1, p.every)), tag: 'beats_not_waits', feedback: `${p.every} is the beats in one wait. How many equal waits are there on the board?` },
        { answer: said(surges), tag: 'whole_number', feedback: 'That is how many waits there are. Write one wait as a fraction of the board.' },
      ],
    },
    {
      skillId: 'fraction_equivalence', templateId: 'surge_fraction', grade: 4, standard: '4.NF.A.1',
      prompt: `${surges} of the ${p.beats} beats have a surge: ${surges}/${p.beats} of the beats. Write ${surges}/${p.beats} as 1/?.`,
      schema: num, answer: one(p.every), fieldLabels: ['Bottom number'],
      hints: [`Divide the top and the bottom by the same number. What turns ${surges} into 1?`, `Divide ${p.beats} by that number too.`],
      worked: `${surges} ÷ ${surges} = 1 and ${p.beats} ÷ ${surges} = ${p.every}, so ${surges}/${p.beats} = 1/${p.every}. One beat in every ${p.every} surges.`,
      representation: line,
      misconceptions: [
        { answer: said(surges), tag: 'used_surges', feedback: `Divide the bottom by the same number you divided the top by: ${p.beats} ÷ ${surges}.` },
        { answer: said(p.beats - surges), tag: 'subtracted', feedback: 'Equal fractions come from dividing (or multiplying) the top and the bottom by the same number.' },
      ],
    },
    {
      skillId: 'numerical_patterns', templateId: 'pump_and_surge', grade: 5, standard: '5.OA.B.3',
      prompt: `The sluice surges on beats ${surge.join(', ')}. The inventor's old pump thumps on beats ${pump.join(', ')}. Each thump's beat is how many times the surge beat with the same number?`,
      schema: num, answer: one(times), fieldLabels: ['Times as much'],
      hints: ['Line them up: the first surge with the first thump, the second with the second.', 'Divide each thump beat by its surge beat.'],
      worked: `${pump[0]} ÷ ${surge[0]} = ${times}, ${pump[1]} ÷ ${surge[1]} = ${times}, and so on. Every thump beat is ${times} times its surge beat.`,
      representation: line,
      misconceptions: [
        { answer: said(p.pumpEvery - p.every), tag: 'difference_not_ratio', feedback: `That is how far apart they are. Divide each thump beat by its surge beat instead.` },
      ],
    },
    {
      skillId: 'unit_rate', templateId: 'surges_in_longer', grade: 6, standard: '6.RP.A.3b',
      prompt: `${surges} surges in ${p.beats} beats. At the same rate, how many surges are there in ${p.longer} beats?`,
      schema: num, answer: one(longer), fieldLabels: ['Surges'],
      hints: [`Find the rate first: ${p.beats} beats ÷ ${surges} surges = beats for one surge.`, `Then find how many of those fit in ${p.longer} beats.`],
      worked: `${p.beats} ÷ ${surges} = ${p.every} beats for each surge, and ${p.longer} ÷ ${p.every} = ${longer}. There are ${longer} surges in ${p.longer} beats.`,
      representation: line,
      misconceptions: [
        { answer: said(p.longer - p.beats + surges), tag: 'added_difference', feedback: 'Adding the extra beats does not keep the rate. Find the beats for one surge first.' },
        { answer: said(surges * p.longer), tag: 'multiplied', feedback: 'That is far too many. Find the beats for one surge, then divide.' },
      ],
    },
  ]);
}

export interface FairParams {
  readonly rows: number;
  readonly treesPerRow: number;
  readonly beds: number;
  readonly saplingsPerBed: number;
}

/**
 * Fair, not equal (chapter 3, quest 4): 1 unit for each tree (3 to a row, 4
 * rows) and half a unit for each sapling (4 to a bed, 2 beds): 16 units as
 * 3, 3, 3, 3, 2, 2. Whatever the question, the six gates must then be set to
 * that share (flow.ts).
 */
export function fairVariants(p: FairParams): VariantInstance[] {
  const rowWater = p.rows * p.treesPerRow;
  const bedEach = exactDiv(p.saplingsPerBed, 2, 'half a unit a sapling');
  const bedWater = p.beds * bedEach;
  const total = rowWater + bedWater;
  if (total !== 16 || rowWater !== 12) throw new RangeError('the fair-share questions are written for 12 + 4 units');
  const saplings = p.beds * p.saplingsPerBed;
  const parts = [...repeat(p.rows, p.treesPerRow), ...repeat(p.beds, bedEach)];
  const sharesRep: Representation = { kind: 'shares', total, parts, labels: ['A1', 'A2', 'P1', 'P2', 'AB', 'PB'], things: FAIR_WATER };
  const g = 4; // gcd of 12 and 4
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_fair_units', grade: 0, standard: 'K.CC.B.5',
      prompt: `This morning the sluice holds ${total} units of water, drawn in ${4} rows of ${4}. Count them all. How many units are there?`,
      schema: num, answer: one(total), fieldLabels: ['Units'],
      hints: ['Count one row, then keep counting into the next row.', 'Do not start again at 1.'],
      worked: `${4} rows of ${4} units make ${total} units.`,
      representation: { kind: 'array', rows: 4, cols: 4, things: ORCHARD_BUCKETS },
      misconceptions: [{ answer: said(4), tag: 'counted_one_row', feedback: 'That is one row. Keep counting the other rows too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'rows_and_beds', grade: 1, standard: '1.OA.C.6',
      prompt: `The rows of trees need ${rowWater} units and the two beds need ${bedWater}. ${rowWater} + ${bedWater} = ?`,
      schema: num, answer: one(total), fieldLabels: ['Units in all'],
      hints: [`Start at ${rowWater}.`, `Count on ${bedWater} more: ${rowWater + 1}, ${rowWater + 2}, …`],
      worked: `${rowWater} + ${bedWater} = ${total}. The sluice must give out ${total} units.`,
      representation: sharesRep,
      misconceptions: [{ answer: said(total - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${rowWater}, the first number we say is ${rowWater + 1}.` }],
    },
    {
      skillId: 'two_step_problem', templateId: 'left_for_pear_bed', grade: 2, standard: '2.OA.A.1',
      prompt: `The sluice has ${total} units. The rows of trees take ${rowWater}. The apple bed takes ${bedEach}. How many units are left for the pear bed?`,
      schema: num, answer: one(bedEach), fieldLabels: ['Left for the pear bed'],
      hints: [`Step 1: ${total} − ${rowWater} = ? That is what is left for both beds.`, `Step 2: take away the apple bed's ${bedEach}.`],
      worked: `Step 1: ${total} − ${rowWater} = ${bedWater}. Step 2: ${bedWater} − ${bedEach} = ${bedEach}. The pear bed gets ${bedEach} units, the same as the apple bed.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(bedWater), tag: 'stopped_after_step_one', feedback: `That is what is left for both beds. Now take away the apple bed's ${bedEach}.` },
        { answer: said(total - bedEach), tag: 'took_away_once', feedback: 'The rows of trees take their water too. Take away both.' },
      ],
    },
    {
      skillId: 'divide_equal', templateId: 'rows_share_fair', grade: 3, standard: '3.OA.A.2',
      prompt: `The ${p.rows} rows of trees share ${rowWater} units equally. ${rowWater} ÷ ${p.rows} = ? How many units does each row get?`,
      schema: num, answer: one(p.treesPerRow), fieldLabels: ['Per row'],
      hints: ['Give each row one unit at a time, round and round.', `Think: ${p.rows} × ? = ${rowWater}.`],
      worked: `${p.rows} × ${p.treesPerRow} = ${rowWater}, so each row gets ${p.treesPerRow} units: 1 for each of its ${p.treesPerRow} trees.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(rowWater - p.rows), tag: 'subtracted', feedback: 'Sharing equally means splitting into equal groups, not taking some away.' },
        ...(Number.isInteger(total / p.rows) && total / p.rows !== p.treesPerRow
          ? [{ answer: said(total / p.rows), tag: 'shared_all_water', feedback: `Only the ${p.rows} rows share these ${rowWater} units. The beds have their own.` }]
          : []),
      ],
    },
    {
      skillId: 'fraction_of_quantity', templateId: 'bed_halves', grade: 4, standard: '4.NF.B.4',
      prompt: `Each sapling needs 1/2 unit of water. Both beds together have ${saplings} saplings. ${saplings} × 1/2 = ? How many units do the beds need?`,
      schema: num, answer: one(bedWater), fieldLabels: ['Units'],
      hints: [`${saplings} × 1/2 means ${saplings} halves.`, 'Every two halves make one whole unit.'],
      worked: `${saplings} × 1/2 = ${saplings}/2 = ${bedWater}. The beds need ${bedWater} units: ${bedEach} each.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(saplings), tag: 'whole_unit_each', feedback: 'That gives each sapling a whole unit. A sapling needs only half a unit.' },
        { answer: said(saplings * 2), tag: 'multiplied_by_two', feedback: 'Half a unit each means less water than saplings, not more.' },
      ],
    },
    {
      skillId: 'fraction_add_sub', templateId: 'share_as_fraction', grade: 5, standard: '5.NF.B.3',
      prompt: `The beds get ${bedWater} units for ${saplings} saplings. Share them equally: ${bedWater} ÷ ${saplings} = ? Write it as a fraction in simplest form.`,
      schema: num, answer: [rational(bedWater, saplings)], fieldLabels: ['Units per sapling'],
      hints: [`A division can be written as a fraction: ${bedWater} ÷ ${saplings} = ${bedWater}/${saplings}.`, `Simplify ${bedWater}/${saplings}: divide the top and the bottom by ${bedWater}.`],
      worked: `${bedWater} ÷ ${saplings} = ${bedWater}/${saplings} = 1/2. Each sapling gets half a unit.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(rational(saplings, bedWater)), tag: 'divided_the_wrong_way', feedback: `Each sapling gets less than 1 unit: ${bedWater} units shared by ${saplings} saplings. Put ${bedWater} on top.` },
      ],
    },
    {
      skillId: 'ratio_share', templateId: 'rows_to_beds_ratio', grade: 6, standard: '6.RP.A.1',
      prompt: `The rows get ${rowWater} units and the beds get ${bedWater}. Write the ratio of row water to bed water in simplest form, ? : ?.`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(rowWater / g), rational(bedWater / g)], fieldLabels: ['Rows', 'Beds'],
      hints: ['A ratio keeps its order: rows first, then beds.', `Divide both numbers by the biggest number that goes into both: ${g}.`],
      worked: `${rowWater} : ${bedWater}. Divide both by ${g}: ${rowWater / g} : ${bedWater / g}. For every ${rowWater / g} units the trees get, the saplings get ${bedWater / g}.`,
      representation: sharesRep,
      misconceptions: [
        { answer: said(bedWater / g, rowWater / g), tag: 'ratio_reversed', feedback: 'The order matters in a ratio. Row water comes first.' },
        { answer: said(rowWater, bedWater), tag: 'not_simplified', feedback: 'That is the right ratio! Now write it in simplest form: divide both numbers by the same number.' },
      ],
    },
  ]);
}

export interface PathParams {
  /** steps from the stump to the flower patch */
  readonly steps: number;
  /** where the root ridge crosses it */
  readonly ridgeStep: number;
  /** the hedgehog's map: steps in one square */
  readonly perSquare: number;
}

/** Chapter 4, quest 1: how long is the field mouse's path (where does the end waymarker go)? */
export function pathVariants(p: PathParams): VariantInstance[] {
  const squares = exactDiv(p.steps, p.perSquare, 'map squares');
  const beyond = p.steps - p.ridgeStep;
  const old = p.steps - p.perSquare;
  const startX = 2, startY = 3;
  const left = -4;
  const steps: Representation = { kind: 'line', step: 1, jumps: p.steps, things: PATH_STEPS };
  const map: Representation = { kind: 'line', step: p.perSquare, jumps: squares, things: PATH_STEPS };
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_path_steps', grade: 0, standard: 'K.CC.B.5',
      prompt: 'The field mouse walks her path from the old stump to the flower patch. Every jump on the line is one step. Count the jumps. How many steps long is the path?',
      schema: num, answer: one(p.steps), fieldLabels: ['Steps'],
      hints: ['Touch each jump once and say one number for it.', 'Count the arches, not the numbers under them.'],
      worked: `There are ${p.steps} jumps, so the path is ${p.steps} steps long.`, representation: steps,
      misconceptions: [{ answer: said(p.steps + 1), tag: 'counted_numbers', feedback: 'Count the jumps, not the numbers. The line starts at 0, the stump.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'path_two_parts', grade: 1, standard: '1.OA.C.6',
      prompt: `From the stump to the root ridge is ${p.ridgeStep} steps. From the ridge to the flower patch is ${beyond} more. ${p.ridgeStep} + ${beyond} = ?`,
      schema: num, answer: one(p.steps), fieldLabels: ['Steps'],
      hints: [`Start at ${p.ridgeStep}.`, `Count on ${beyond} more: ${p.ridgeStep + 1}, ${p.ridgeStep + 2}, …`],
      worked: `${p.ridgeStep} + ${beyond} = ${p.steps}. The path is ${p.steps} steps long.`, representation: steps,
      misconceptions: [{ answer: said(p.steps - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${p.ridgeStep}, the first number we say is ${p.ridgeStep + 1}.` }],
    },
    {
      skillId: 'add_within_100', templateId: 'path_grew_longer', grade: 2, standard: '2.MD.B.5',
      prompt: `Yesterday the path was ${old} steps long. The ridge pushed it round, and now it is ${p.perSquare} steps longer. How many steps long is the path now?`,
      schema: num, answer: one(p.steps), fieldLabels: ['Steps'],
      hints: ['Longer means more steps: add.', `${old} + ${p.perSquare} = ?`],
      worked: `${old} + ${p.perSquare} = ${p.steps}. The path is ${p.steps} steps long now.`, representation: steps,
      misconceptions: [{ answer: said(old - p.perSquare), tag: 'subtracted', feedback: 'The path got longer, so the new number is bigger than the old one. Add.' }],
    },
    {
      skillId: 'equal_groups', templateId: 'map_squares', grade: 3, standard: '3.OA.A.3',
      prompt: `On the hedgehog's map, each square is ${p.perSquare} steps. The path crosses ${squares} squares. ${squares} × ${p.perSquare} = ? How many steps long is the path?`,
      schema: num, answer: one(p.steps), fieldLabels: ['Steps'],
      hints: [`${squares} squares of ${p.perSquare} steps: ${repeat(squares, p.perSquare).join(' + ')}.`, `Or skip-count by ${p.perSquare}s, ${squares} times.`],
      worked: `${squares} × ${p.perSquare} = ${p.steps}. The path is ${p.steps} steps long.`, representation: map,
      misconceptions: [{ answer: said(squares + p.perSquare), tag: 'added_not_multiplied', feedback: `There are ${squares} squares of ${p.perSquare} steps each. Multiply, or add ${p.perSquare} again and again.` }],
    },
    {
      skillId: 'multiplicative_compare', templateId: 'path_times_as_long', grade: 4, standard: '4.OA.A.2',
      prompt: `The first stretch, up to the first square's line on the map, is ${p.perSquare} steps. The whole path is ${squares} times as long. How many steps long is the whole path?`,
      schema: num, answer: one(p.steps), fieldLabels: ['Steps'],
      hints: [`"${squares} times as long" means ${squares} × ${p.perSquare}.`, `Multiply: ${squares} × ${p.perSquare} = ?`],
      worked: `${squares} × ${p.perSquare} = ${p.steps}. The whole path is ${p.steps} steps long.`, representation: map,
      misconceptions: [{ answer: said(squares + p.perSquare), tag: 'added_times', feedback: `"Times as long" means multiply, not add.` }],
    },
    {
      skillId: 'coordinate_first_quadrant', templateId: 'path_on_grid', grade: 5, standard: '5.G.A.2',
      prompt: `On the hedgehog's grid map, the stump is at (${startX}, ${startY}) and the flower patch at (${startX + p.steps}, ${startY}). How many steps is it along the path, from one to the other?`,
      schema: num, answer: one(p.steps), fieldLabels: ['Steps'],
      hints: ['Both points have the same second number, so the path runs straight along the first axis.', `Find the distance between the first numbers: ${startX + p.steps} − ${startX} = ?`],
      worked: `${startX + p.steps} − ${startX} = ${p.steps}. The path is ${p.steps} steps long.`, representation: steps,
      misconceptions: [{ answer: said(startX + p.steps), tag: 'read_coordinate', feedback: `That is where the flower patch is on the grid. The stump is not at 0: take away its first number, ${startX}.` }],
    },
    {
      skillId: 'signed_numbers', templateId: 'path_across_zero', grade: 6, standard: '6.NS.C.8',
      prompt: `The hedgehog puts the root ridge's line at 0 on its map. The stump is at (${left}, 1) and the flower patch at (${left + p.steps}, 1). How many steps apart are they?`,
      schema: num, answer: one(p.steps), fieldLabels: ['Steps'],
      hints: ['They have the same second number, so find the distance along the first axis.', `From ${left} to 0 is ${-left} steps. Then from 0 to ${left + p.steps}.`],
      worked: `From ${left} to 0 is ${-left} steps, and from 0 to ${left + p.steps} is ${left + p.steps}. ${-left} + ${left + p.steps} = ${p.steps} steps.`, representation: steps,
      misconceptions: [
        { answer: said(left + p.steps + left), tag: 'subtracted_absolute_wrong', feedback: `Distances are never less than 0. From ${left} up to 0 counts as ${-left} steps too.` },
        { answer: said(left + p.steps), tag: 'stopped_at_zero', feedback: `That is only from 0 to the flower patch. Add the steps from the stump to 0.` },
      ],
    },
  ]);
}

export interface RootParams {
  readonly beats: number;
  readonly every: number;
  /** the chime-wings' rhythm, to compare */
  readonly chimeEvery: number;
}

/** Chapter 4, quest 2: the roots creak every 4 beats (12-beat board). */
export function rootVariants(p: RootParams): VariantInstance[] {
  const creaks = exactDiv(p.beats, p.every, 'creaks on the board');
  if (creaks !== 3) throw new RangeError('the root questions are written for 3 creaks');
  const beat = Array.from({ length: creaks }, (_, i) => (i + 1) * p.every);
  const line: Representation = { kind: 'line', step: p.every, jumps: creaks, things: ROOT_BEATS };
  let together = p.every;
  while (together % p.chimeEvery !== 0) together += p.every;
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_creaks', grade: 0, standard: 'K.CC.B.5',
      prompt: `The roots creak every ${p.every} beats. On the number line, every jump ends in a creak. Count the jumps to beat ${p.beats}. How many creaks are there?`,
      schema: num, answer: one(creaks), fieldLabels: ['Creaks'],
      hints: ['Touch each jump once and say one number for it.', 'Count the arches, not the numbers under them.'],
      worked: `There are ${creaks} jumps to beat ${p.beats}, so the roots creak ${creaks} times.`, representation: line,
      misconceptions: [{ answer: said(p.beats), tag: 'counted_beats', feedback: 'That is the number of beats. Count the jumps: one for each creak.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'next_creak', grade: 1, standard: '1.OA.C.6',
      prompt: `The first creak is on beat ${p.every}. The next one comes ${p.every} beats later. ${p.every} + ${p.every} = ?`,
      schema: num, answer: one(2 * p.every), fieldLabels: ['Beat'],
      hints: [`Start at ${p.every}. Count on ${p.every} more.`, `${p.every + 1}, ${p.every + 2}, …`],
      worked: `${p.every} + ${p.every} = ${2 * p.every}. The next creak is on beat ${2 * p.every}.`,
      representation: { kind: 'line', step: p.every, jumps: 2, things: ROOT_BEATS },
      misconceptions: [{ answer: said(p.every + 1), tag: 'next_beat', feedback: `That is the very next beat. The roots wait ${p.every} beats, so count on ${p.every}.` }],
    },
    {
      skillId: 'equal_groups', templateId: 'creaks_skip_count', grade: 2, standard: '2.OA.C.4',
      prompt: `Skip-count by ${p.every}s: ${beat.slice(0, 2).join(', ')}, ? On which beat is the ${creaks}rd creak?`,
      schema: num, answer: one(p.beats), fieldLabels: ['Beat'],
      hints: [`Each jump is ${p.every} beats. From ${beat[1]}, jump ${p.every} more.`, `${beat[1]} + ${p.every} = ?`],
      worked: `${beat.join(', ')}. The ${creaks}rd creak is on beat ${p.beats}, the last bell of the board.`, representation: line,
      misconceptions: [{ answer: said(beat[1]! + 1), tag: 'counted_by_one', feedback: `Each jump is ${p.every} beats, not 1.` }],
    },
    {
      skillId: 'divide_equal', templateId: 'creaks_divide', grade: 3, standard: '3.OA.A.2',
      prompt: `The board has ${p.beats} beats, and the roots creak every ${p.every} beats. ${p.beats} ÷ ${p.every} = ? How many creaks?`,
      schema: num, answer: one(creaks), fieldLabels: ['Creaks'],
      hints: [`How many jumps of ${p.every} fit into ${p.beats}?`, `Think: ? × ${p.every} = ${p.beats}.`],
      worked: `${creaks} × ${p.every} = ${p.beats}, so ${p.beats} ÷ ${p.every} = ${creaks}. The roots creak ${creaks} times.`, representation: line,
      misconceptions: [{ answer: said(p.beats - p.every), tag: 'subtracted', feedback: 'Dividing means finding how many equal jumps fit, not taking one jump away.' }],
    },
    {
      skillId: 'factors_multiples', templateId: 'creak_meets_chime', grade: 4, standard: '4.OA.B.4',
      prompt: `The roots creak every ${p.every} beats. The chime-wings chime every ${p.chimeEvery} beats. On which beat do they first sound together?`,
      schema: num, answer: one(together), fieldLabels: ['Beat'],
      hints: [`List the creaks: ${p.every}, ${2 * p.every}, … and the chimes: ${p.chimeEvery}, ${2 * p.chimeEvery}, …`, 'Find the first number in both lists.'],
      worked: `Creaks: ${beat.join(', ')}. Chimes: ${Array.from({ length: p.beats / p.chimeEvery }, (_, i) => (i + 1) * p.chimeEvery).join(', ')}. The first beat in both lists is ${together}.`,
      representation: line,
      misconceptions: [{ answer: said(p.every + p.chimeEvery), tag: 'added_rhythms', feedback: 'Adding the two waits does not find a beat they share. List the multiples of each.' }],
    },
    {
      skillId: 'numerical_patterns', templateId: 'creak_pattern', grade: 5, standard: '5.OA.B.3',
      prompt: `Creak number 1, 2, 3 comes on beat ${beat.slice(0, 2).join(', ')}, ? Each beat is how many times its creak number? Write that number, then the beat of creak 3.`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(p.every), rational(p.beats)], fieldLabels: ['Times', 'Beat of creak 3'],
      hints: [`${beat[0]} ÷ 1 = ?, ${beat[1]} ÷ 2 = ?`, 'Multiply 3 by that same number.'],
      worked: `Each beat is ${p.every} times its creak number: 1 × ${p.every} = ${beat[0]}, 2 × ${p.every} = ${beat[1]}, so creak 3 is on beat 3 × ${p.every} = ${p.beats}.`,
      representation: line,
      misconceptions: [{ answer: said(p.every, beat[1]! + 1), tag: 'next_number', feedback: `The rule is right! Now use it: creak 3 is 3 × ${p.every}.` }],
    },
    {
      skillId: 'unit_rate', templateId: 'beats_per_creak', grade: 6, standard: '6.RP.A.2',
      prompt: `${creaks} creaks in ${p.beats} beats, evenly spaced. What is the unit rate, in beats per creak?`,
      schema: num, answer: one(p.every), fieldLabels: ['Beats per creak'],
      hints: [`Share the ${p.beats} beats equally between the ${creaks} creaks.`, `${p.beats} ÷ ${creaks} = ?`],
      worked: `${p.beats} ÷ ${creaks} = ${p.every}: one creak every ${p.every} beats.`, representation: line,
      misconceptions: [{ answer: said(rational(creaks, p.beats)), tag: 'creaks_per_beat', feedback: 'That is creaks per beat. The question asks for beats per creak: put the beats first.' }],
    },
  ]);
}

export interface MarkerParams {
  readonly steps: number;
  readonly every: number;
  /** blocks in each waymarker */
  readonly height: number;
}

/** Chapter 4, quest 3: waymarkers every 4 steps along the 12-step path, both ends included (one already stands at the far end). */
export function markerVariants(p: MarkerParams): VariantInstance[] {
  const gaps = exactDiv(p.steps, p.every, 'gaps between waymarkers');
  const markers = gaps + 1;
  const more = markers - 1;
  const at = Array.from({ length: markers }, (_, i) => i * p.every);
  const line: Representation = { kind: 'line', step: p.every, jumps: gaps, things: PATH_STEPS };
  const blocks: Representation = { kind: 'array', rows: more, cols: p.height, things: MARKER_BLOCKS };
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_marker_spots', grade: 0, standard: 'K.CC.B.5',
      prompt: `A waymarker goes at every number on the line: at the stump, every ${p.every} steps, and at the flower patch. Count the numbers on the line. How many waymarkers?`,
      schema: num, answer: one(markers), fieldLabels: ['Waymarkers'],
      hints: ['Count the numbers under the line, the 0 too.', 'Touch each number once.'],
      worked: `${at.join(', ')}: that is ${markers} numbers, so ${markers} waymarkers.`, representation: line,
      misconceptions: [{ answer: said(gaps), tag: 'counted_jumps', feedback: 'That counts the jumps. A waymarker goes at each number, and there is one at the stump too.' }],
    },
    {
      skillId: 'subtract_within_20', templateId: 'markers_still_to_build', grade: 1, standard: '1.OA.A.1',
      prompt: `The path needs ${markers} waymarkers. One already stands at the flower patch. How many more must you build?`,
      schema: num, answer: one(more), fieldLabels: ['More to build'],
      hints: [`Take away the one already built: ${markers} − 1.`, `Count back 1 from ${markers}.`],
      worked: `${markers} − 1 = ${more}. Build ${more} more waymarkers.`, representation: line,
      misconceptions: [{ answer: said(markers), tag: 'forgot_built_one', feedback: 'One waymarker is already standing at the flower patch. Take it away.' }],
    },
    {
      skillId: 'equal_groups', templateId: 'marker_skip_count', grade: 2, standard: '2.NBT.A.2',
      prompt: `Skip-count by ${p.every}s from the stump: ${at.slice(0, gaps).join(', ')}, ? At which step is the last waymarker?`,
      schema: num, answer: one(p.steps), fieldLabels: ['Step'],
      hints: [`From ${at[gaps - 1]}, jump ${p.every} more.`, `${at[gaps - 1]} + ${p.every} = ?`],
      worked: `${at.join(', ')}. The last waymarker is at step ${p.steps}, the flower patch.`, representation: line,
      misconceptions: [{ answer: said(at[gaps - 1]! + 1), tag: 'counted_by_one', feedback: `Each jump is ${p.every} steps, not 1.` }],
    },
    {
      skillId: 'two_step_problem', templateId: 'gaps_and_markers', grade: 3, standard: '3.OA.D.8',
      prompt: `The path is ${p.steps} steps long, with a waymarker every ${p.every} steps and one at each end. How many waymarkers are there in all?`,
      schema: num, answer: one(markers), fieldLabels: ['Waymarkers'],
      hints: [`Step 1: how many gaps of ${p.every}? ${p.steps} ÷ ${p.every} = ?`, 'Step 2: there is one more waymarker than gaps, because both ends have one.'],
      worked: `${p.steps} ÷ ${p.every} = ${gaps} gaps, and ${gaps} + 1 = ${markers} waymarkers.`, representation: line,
      misconceptions: [{ answer: said(gaps), tag: 'fencepost', feedback: `That is the number of gaps. Both ends need a waymarker too: there is one more waymarker than gaps.` }],
    },
    {
      skillId: 'two_step_problem', templateId: 'marker_blocks', grade: 4, standard: '4.OA.A.3',
      prompt: `${markers} waymarkers go along the path, and one is already built. Each one is ${p.height} blocks high. How many blocks must you place?`,
      schema: num, answer: one(more * p.height), fieldLabels: ['Blocks'],
      hints: [`Step 1: ${markers} − 1 waymarkers still to build.`, `Step 2: each needs ${p.height} blocks: multiply.`],
      worked: `${markers} − 1 = ${more} waymarkers, and ${more} × ${p.height} = ${more * p.height} blocks.`, representation: blocks,
      misconceptions: [
        { answer: said(markers * p.height), tag: 'forgot_built_one', feedback: 'One waymarker is already standing. Count only the ones still to build.' },
        { answer: said(more + p.height), tag: 'added_not_multiplied', feedback: `Each of the ${more} waymarkers needs ${p.height} blocks: multiply.` },
      ],
    },
    {
      skillId: 'numerical_patterns', templateId: 'marker_positions', grade: 5, standard: '5.OA.B.3',
      prompt: `Waymarker number 1, 2, 3, 4 stands at step ${at.slice(0, 2).join(', ')}, ?, ${p.steps}. The rule: start at 0 and add ${p.every}. At which step is waymarker 3?`,
      schema: num, answer: one(at[2]!), fieldLabels: ['Step'],
      hints: [`Waymarker 1 is at 0. Add ${p.every} for each one after it.`, `Waymarker 3 is 2 jumps of ${p.every} from the stump.`],
      worked: `0, ${at[1]}, ${at[2]}, ${p.steps}: waymarker 3 is at step ${at[2]}.`, representation: line,
      misconceptions: [{ answer: said(3 * p.every), tag: 'times_number', feedback: `Waymarker 1 is at step 0, not ${p.every}. So waymarker 3 is only 2 jumps along.` }],
    },
    {
      skillId: 'one_step_equation', templateId: 'marker_formula', grade: 6, standard: '6.EE.A.2c',
      prompt: `For a path s steps long with a waymarker every ${p.every} steps and one at each end, the waymarkers are w = s ÷ ${p.every} + 1. Find w when s = ${p.steps}.`,
      schema: num, answer: one(markers), fieldLabels: ['w'],
      hints: [`Put ${p.steps} in place of s.`, `Divide first, then add 1.`],
      worked: `w = ${p.steps} ÷ ${p.every} + 1 = ${gaps} + 1 = ${markers}.`, representation: line,
      misconceptions: [{ answer: said(gaps - 1), tag: 'took_one_away', feedback: 'The formula adds 1 after dividing: one more waymarker than gaps.' }],
    },
  ]);
}

export interface RidgeParams {
  /** the ridge's steps from the stump on the hedgehog's mornings, in order */
  readonly mornings: readonly number[];
}

/** Chapter 4, quest 4: the ridge moves 1 step each morning; where will it surface tomorrow? */
export function ridgeVariants(p: RidgeParams): VariantInstance[] {
  const m = p.mornings;
  if (m.length !== 4 || m.some((v, i) => i > 0 && v !== m[i - 1]! + 1)) throw new RangeError('the ridge questions are written for 4 mornings, 1 step each');
  const today = m[3]!;
  const next = today + 1;
  const first = m[0]!;
  const shift = first - 1; // position = morning + shift
  const line: Representation = { kind: 'line', step: 1, jumps: next, things: RIDGE_STEPS };
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_on_ridge', grade: 0, standard: 'K.CC.A.2',
      prompt: `This morning the root ridge is at step ${today}. Tomorrow it will be 1 step further. Count on from ${today}: ${today}, ?`,
      schema: num, answer: one(next), fieldLabels: ['Step'],
      hints: [`Say ${today}, then the next number.`, 'Look at the number line: one jump on.'],
      worked: `${today}, ${next}. Tomorrow the ridge will be at step ${next}.`, representation: line,
      misconceptions: [{ answer: said(today - 1), tag: 'counted_back', feedback: 'The ridge moves on, away from the stump. Count forward.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'ridge_plus_one', grade: 1, standard: '1.OA.C.5',
      prompt: `The ridge is at step ${today} today, and it moves 1 step every morning. ${today} + 1 = ?`,
      schema: num, answer: one(next), fieldLabels: ['Step'],
      hints: [`Start at ${today} and count on 1.`, 'Adding 1 is the next counting number.'],
      worked: `${today} + 1 = ${next}. Tomorrow the ridge will be at step ${next}.`, representation: line,
      misconceptions: [{ answer: said(today), tag: 'no_change', feedback: 'That is where it is today. Add the 1 step it moves.' }],
    },
    {
      skillId: 'subtract_within_20', templateId: 'ridge_moved_so_far', grade: 2, standard: '2.MD.B.5',
      prompt: `On the first morning the ridge was at step ${first}. This morning it is at step ${today}. How many steps has it moved? ${today} − ${first} = ?`,
      schema: num, answer: one(today - first), fieldLabels: ['Steps moved'],
      hints: [`Count up from ${first} to ${today}.`, `Or take away: ${today} − ${first}.`],
      worked: `${today} − ${first} = ${today - first}. The ridge has moved ${today - first} steps, 1 each morning.`, representation: line,
      misconceptions: [{ answer: said(today + first), tag: 'added', feedback: 'How far it moved is the difference: take away the smaller number.' }],
    },
    {
      skillId: 'sequence_pattern', templateId: 'ridge_sequence', grade: 3, standard: '3.OA.D.9',
      prompt: `The hedgehog's record of the ridge, one number each morning: ${m.join(', ')}, ? What comes next?`,
      schema: num, answer: one(next), fieldLabels: ['Next'],
      hints: ['How much bigger is each number than the one before?', `Add that to ${today}.`],
      worked: `Each morning adds 1: ${m.join(', ')}, ${next}.`, representation: line,
      misconceptions: [{ answer: said(today + 2), tag: 'added_two', feedback: `Check the record: ${m[2]} to ${m[3]} is 1 step, not 2.` }],
    },
    {
      skillId: 'sequence_pattern', templateId: 'records_disagree', grade: 4, standard: '4.OA.C.5',
      prompt: `The field mouse wrote ${m.map((_, i) => first + 2 * i).join(', ')}. The hedgehog measured ${m.join(', ')}. The rule that fits the hedgehog's numbers is "start at ${first}, add 1". What is the 5th number by that rule?`,
      schema: num, answer: one(next), fieldLabels: ['5th number'],
      hints: [`Write the rule's numbers, starting ${first}, then ${first + 1}, and so on.`, 'Keep adding 1 until you have 5 numbers.'],
      worked: `${m.join(', ')}, ${next}. The 5th number is ${next}. The mouse's record added 2 each time, so it ran ahead.`, representation: line,
      misconceptions: [{ answer: said(first + 2 * 4), tag: 'used_mouse_rule', feedback: 'That follows the mouse\'s record, adding 2. The rule is add 1.' }],
    },
    {
      skillId: 'coordinate_first_quadrant', templateId: 'ridge_points', grade: 5, standard: '5.G.A.2',
      prompt: `The hedgehog graphs (morning, step): ${m.map((v, i) => `(${i + 1}, ${v})`).join(', ')}. The points make a straight line. What is the step for the point (5, ?)?`,
      schema: num, answer: one(next), fieldLabels: ['Step'],
      hints: ['When the first number goes up by 1, how much does the second go up?', `From (4, ${today}), go 1 across and that much up.`],
      worked: `Each point is 1 across and 1 up from the last, so (5, ${next}).`, representation: line,
      misconceptions: [{ answer: said(5), tag: 'copied_first', feedback: 'That is the morning. The step is always more than the morning on this graph.' }],
    },
    {
      skillId: 'one_step_equation', templateId: 'ridge_rule', grade: 6, standard: '6.EE.C.9',
      prompt: `On morning m the ridge is at step s = m + ${shift}. Check it with the record (${m.map((v, i) => `${i + 1} → ${v}`).join(', ')}). Where is it on morning 5?`,
      schema: num, answer: one(5 + shift), fieldLabels: ['s'],
      hints: [`Put 5 in place of m.`, `5 + ${shift} = ?`],
      worked: `s = 5 + ${shift} = ${5 + shift}. On morning 5 the ridge will be at step ${5 + shift}.`, representation: line,
      misconceptions: [{ answer: said(5 * shift), tag: 'multiplied', feedback: `m + ${shift} means add, not multiply.` }],
    },
  ]);
}

export interface PropsParams {
  /** props, one each side of the cellar hatch */
  readonly props: number;
  /** blocks in one prop (from the floor up to the sagging beam) */
  readonly height: number;
  /** blocks the explorer carries in (for the take-away question) */
  readonly carried: number;
  /** the barn's roof ridge is this many times as high as the beam */
  readonly ridgeTimes: number;
}

/** Chapter 5, quest 1: two props, 3 blocks high, under the old barn's sagging beam. */
export function propsVariants(p: PropsParams): VariantInstance[] {
  if (p.props !== 2) throw new RangeError('the prop questions are written for 2 props');
  const blocks = p.props * p.height;
  const left = p.carried - blocks;
  if (left <= 0) throw new RangeError('carry more blocks than the props need');
  const ridge = p.ridgeTimes * p.height;
  const array: Representation = { kind: 'array', rows: p.props, cols: p.height, things: PROP_BLOCKS };
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_prop_blocks', grade: 0, standard: 'K.CC.B.5',
      prompt: `The picture shows both props, one in each row. Count every block. How many blocks do the ${p.props} props need?`,
      schema: num, answer: one(blocks), fieldLabels: ['Blocks'],
      hints: ['Touch each block once and say one number for it.', 'Count the first row, then keep counting into the second row.'],
      worked: `${p.props} rows of ${p.height} blocks make ${blocks} blocks.`, representation: array,
      misconceptions: [{ answer: said(p.height), tag: 'counted_one_prop', feedback: 'That is one prop. Keep counting the other prop too.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'prop_doubles', grade: 1, standard: '1.OA.C.6',
      prompt: `Each prop is ${p.height} blocks tall, from the floor up to the beam. There is one on each side of the hatch. ${p.height} + ${p.height} = ?`,
      schema: num, answer: one(blocks), fieldLabels: ['Blocks'],
      hints: ['Adding a number to itself is a doubles fact.', `Start at ${p.height} and count on ${p.height} more.`],
      worked: `${p.height} + ${p.height} = ${blocks}. The props need ${blocks} blocks.`, representation: array,
      misconceptions: [{ answer: said(blocks - 1), tag: 'counted_on_from_start', feedback: `So close! When we count on from ${p.height}, the first number we say is ${p.height + 1}.` }],
    },
    {
      skillId: 'two_step_problem', templateId: 'blocks_left_after_props', grade: 2, standard: '2.OA.A.1',
      prompt: `You carry ${p.carried} blocks into the barn. The first prop takes ${p.height} blocks, and the second prop takes ${p.height} more. How many blocks are left in your arms?`,
      schema: num, answer: one(left), fieldLabels: ['Blocks left'],
      hints: [`Step 1: ${p.carried} − ${p.height} = ? That is after the first prop.`, `Step 2: take away ${p.height} more for the second prop.`],
      worked: `Step 1: ${p.carried} − ${p.height} = ${p.carried - p.height}. Step 2: ${p.carried - p.height} − ${p.height} = ${left}. ${left} blocks are left.`,
      representation: array,
      misconceptions: [
        { answer: said(p.carried - p.height), tag: 'stopped_after_step_one', feedback: 'That is after the first prop. Take away the second prop too.' },
        { answer: said(blocks), tag: 'found_blocks_used', feedback: 'That is how many blocks the props use. The question asks how many are left in your arms.' },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'props_equal_groups', grade: 3, standard: '3.OA.A.3',
      prompt: `There are ${p.props} props, and each one is ${p.height} blocks tall. ${p.props} × ${p.height} = ? How many blocks in all?`,
      schema: num, answer: one(blocks), fieldLabels: ['Blocks'],
      hints: [`${p.props} groups of ${p.height}: ${repeat(p.props, p.height).join(' + ')}.`, `Or skip-count by ${p.height}s, ${p.props} times.`],
      worked: `${p.props} × ${p.height} = ${blocks}. The props need ${blocks} blocks.`, representation: array,
      misconceptions: [{ answer: said(p.props + p.height), tag: 'added_not_multiplied', feedback: `There are ${p.props} props of ${p.height} blocks each. Multiply, or add ${p.height} again and again.` }],
    },
    {
      skillId: 'multiplicative_compare', templateId: 'ridge_times_as_high', grade: 4, standard: '4.OA.A.2',
      prompt: `The props hold the beam ${p.height} blocks above the floor. The barn's roof ridge is ${p.ridgeTimes} times as high as the beam. How many blocks high is the ridge?`,
      schema: num, answer: one(ridge), fieldLabels: ['Blocks high'],
      hints: [`"${p.ridgeTimes} times as high" means ${p.ridgeTimes} × ${p.height}.`, `Multiply: ${p.ridgeTimes} × ${p.height} = ?`],
      worked: `${p.ridgeTimes} × ${p.height} = ${ridge}. The ridge is ${ridge} blocks high.`, representation: array,
      misconceptions: [{ answer: said(p.ridgeTimes + p.height), tag: 'added_times', feedback: '"Times as high" means multiply, not add.' }],
    },
    {
      skillId: 'volume_rect', templateId: 'props_volume', grade: 5, standard: '5.MD.C.5',
      prompt: `Each prop is a tower of cubes, 1 block long, 1 block wide and ${p.height} blocks tall. What is the volume of both props together, in cubic blocks?`,
      schema: num, answer: one(blocks), fieldLabels: ['Cubic blocks'],
      hints: [`Volume of one prop: length × width × height = 1 × 1 × ${p.height}.`, `Then add the volume of the second prop.`],
      worked: `One prop: 1 × 1 × ${p.height} = ${p.height} cubic blocks. Two props: ${p.height} + ${p.height} = ${blocks} cubic blocks.`, representation: array,
      misconceptions: [{ answer: said(p.height), tag: 'one_prop_only', feedback: 'That is the volume of one prop. There are two.' }],
    },
    {
      skillId: 'one_step_equation', templateId: 'prop_height_equation', grade: 6, standard: '6.EE.B.7',
      prompt: `The two props are the same height, h, and together they use ${blocks} blocks: ${p.props} × h = ${blocks}. Solve for h. How many blocks tall is each prop?`,
      schema: num, answer: one(p.height), fieldLabels: ['h'],
      hints: [`h is the height of one prop, and there are ${p.props} props.`, `Undo the multiplying: divide both sides by ${p.props}.`],
      worked: `${p.props} × h = ${blocks}, so h = ${blocks} ÷ ${p.props} = ${p.height}. Each prop is ${p.height} blocks tall.`, representation: array,
      misconceptions: [
        { answer: said(blocks - p.props), tag: 'subtracted_coefficient', feedback: `${p.props} × h means ${p.props} times h. Undo it by dividing, not by taking away.` },
        { answer: said(blocks * p.props), tag: 'multiplied_back', feedback: `Each prop must be shorter than both together. Divide by ${p.props}.` },
      ],
    },
  ]);
}

export interface FlumeParams {
  /** units of water in the flooded cellar */
  readonly source: number;
  /** steps in each flume, shortest first (each step holds 1 unit) */
  readonly lengths: readonly [number, number, number];
}

/** Chapter 5, quest 2: 12 units of cellar water for flumes 2, 4 and 6 steps long. */
export function flumeVariants(p: FlumeParams): VariantInstance[] {
  const [short, middle, long] = p.lengths;
  if (short + middle + long !== p.source) throw new RangeError('the flumes must hold all the cellar water');
  if (middle !== 2 * short || long !== 3 * short) throw new RangeError('the flume questions are written for lengths in the ratio 1 : 2 : 3');
  const third = exactDiv(p.source, 3, 'a third of the cellar water');
  if (third !== middle) throw new RangeError('the middle flume must take a third of the water');
  const steps: Representation = { kind: 'line', step: 1, jumps: long, things: FLUME_STEPS };
  const water: Representation = { kind: 'array', rows: 2, cols: p.source / 2, things: CELLAR_WATER };
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_long_flume', grade: 0, standard: 'K.CC.B.5',
      prompt: 'Every jump on the line is one step of the long flume, and every step holds 1 unit of water. Count the jumps. How many units does the long flume hold?',
      schema: num, answer: one(long), fieldLabels: ['Units'],
      hints: ['Touch each jump once and say one number for it.', 'Count the arches, not the numbers under them.'],
      worked: `There are ${long} jumps, so the long flume holds ${long} units.`, representation: steps,
      misconceptions: [{ answer: said(long + 1), tag: 'counted_numbers', feedback: 'Count the jumps, not the numbers. The line starts at 0, at the barn.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'short_and_middle', grade: 1, standard: '1.OA.C.6',
      prompt: `The short flume holds ${short} units and the middle flume holds ${middle}. ${short} + ${middle} = ? How much do they hold together?`,
      schema: num, answer: one(short + middle), fieldLabels: ['Units'],
      hints: [`Start at the bigger number, ${middle}.`, `Count on ${short} more: ${middle + 1}, …`],
      worked: `${short} + ${middle} = ${short + middle}. Together they hold ${short + middle} units.`, representation: water,
      misconceptions: [{ answer: said(middle - short), tag: 'subtracted', feedback: 'Together means adding the two amounts.' }],
    },
    {
      skillId: 'two_step_problem', templateId: 'left_for_long_flume', grade: 2, standard: '2.OA.A.1',
      prompt: `The cellar holds ${p.source} units of water. The short flume takes ${short} and the middle flume takes ${middle}. How many units are left for the long flume?`,
      schema: num, answer: one(long), fieldLabels: ['Units left'],
      hints: [`Step 1: ${p.source} − ${short} = ?`, `Step 2: take away the middle flume's ${middle}.`],
      worked: `Step 1: ${p.source} − ${short} = ${p.source - short}. Step 2: ${p.source - short} − ${middle} = ${long}. The long flume gets ${long} units.`,
      representation: water,
      misconceptions: [
        { answer: said(p.source - short), tag: 'stopped_after_step_one', feedback: `That is after the short flume. Take away the middle flume's ${middle} too.` },
        { answer: said(p.source - middle), tag: 'took_away_once', feedback: 'The short flume takes its water too. Take away both.' },
      ],
    },
    {
      skillId: 'equal_groups', templateId: 'long_flume_groups', grade: 3, standard: '3.OA.A.3',
      prompt: `The long flume is as long as ${long / short} short flumes laid end to end, and the short flume holds ${short} units. ${long / short} × ${short} = ? How many units does the long flume hold?`,
      schema: num, answer: one(long), fieldLabels: ['Units'],
      hints: [`${long / short} groups of ${short}: ${repeat(long / short, short).join(' + ')}.`, `Or skip-count by ${short}s, ${long / short} times.`],
      worked: `${long / short} × ${short} = ${long}. The long flume holds ${long} units.`, representation: water,
      misconceptions: [{ answer: said(long / short + short), tag: 'added_not_multiplied', feedback: `That is ${long / short} groups of ${short}. Multiply, or add ${short} again and again.` }],
    },
    {
      skillId: 'fraction_of_quantity', templateId: 'middle_flume_third', grade: 4, standard: '4.NF.B.4',
      prompt: `The middle flume takes 1/3 of the cellar's ${p.source} units. 1/3 × ${p.source} = ? How many units is that?`,
      schema: num, answer: one(middle), fieldLabels: ['Units'],
      hints: [`1/3 of ${p.source} means ${p.source} shared into 3 equal parts.`, `${p.source} ÷ 3 = ?`],
      worked: `1/3 × ${p.source} = ${p.source} ÷ 3 = ${middle}. The middle flume takes ${middle} units.`, representation: water,
      misconceptions: [{ answer: said(p.source * 3), tag: 'multiplied_by_denominator', feedback: 'A third of something is smaller than the whole. Divide by 3.' }],
    },
    {
      skillId: 'fraction_equivalence', templateId: 'middle_flume_fraction', grade: 5, standard: '5.NF.B.3',
      prompt: `The middle flume takes ${middle} of the cellar's ${p.source} units: ${middle}/${p.source} of the water. Write that fraction in simplest form.`,
      schema: { kind: 'number', requireSimplified: true }, answer: [rational(middle, p.source)], fieldLabels: ['Fraction of the water'],
      hints: [`Find a number that divides both ${middle} and ${p.source}.`, `Divide the top and the bottom by ${middle}.`],
      worked: `${middle}/${p.source}: divide the top and the bottom by ${middle}. ${middle} ÷ ${middle} = 1 and ${p.source} ÷ ${middle} = 3, so it is 1/3 of the water.`,
      representation: water,
      misconceptions: [{ answer: said(rational(p.source, middle)), tag: 'fraction_upside_down', feedback: `The flume gets less than all the water, so the fraction is less than 1. Put ${middle} on top.` }],
    },
    {
      skillId: 'ratio_share', templateId: 'flumes_ratio_share', grade: 6, standard: '6.RP.A.3',
      prompt: `The flumes' lengths are in the ratio 1 : 2 : 3. Share the cellar's ${p.source} units in that ratio. How many units go to the short, the middle and the long flume?`,
      schema: { kind: 'number_tuple', length: 3 }, answer: [rational(short), rational(middle), rational(long)], fieldLabels: ['Short', 'Middle', 'Long'],
      hints: [`1 + 2 + 3 = 6 parts in all. One part is ${p.source} ÷ 6.`, `Then the short flume gets 1 part, the middle 2 parts, the long 3 parts.`],
      worked: `1 + 2 + 3 = 6 parts, and ${p.source} ÷ 6 = ${short}, so one part is ${short} units. Short: ${short}, middle: ${middle}, long: ${long}.`,
      representation: water,
      misconceptions: [
        { answer: said(4, 4, 4), tag: 'shared_equally', feedback: 'Equal shares would spill the short flume. Share in the ratio 1 : 2 : 3: count the parts first.' },
        { answer: said(1, 2, 3), tag: 'wrote_the_ratio', feedback: 'That is the ratio itself, and it only uses 6 units. Find how many units are in one part.' },
      ],
    },
  ]);
}

export interface HumParams {
  readonly beats: number;
  readonly every: number;
  /** the chime-wings' rhythm and the roots', to compare */
  readonly chimeEvery: number;
  readonly rootEvery: number;
}

/** Chapter 5, quest 3: something under the barn hums every 6 beats (12-beat board). */
export function humVariants(p: HumParams): VariantInstance[] {
  const hums = exactDiv(p.beats, p.every, 'hums on the board');
  if (hums !== 2) throw new RangeError('the hum questions are written for 2 hums');
  const perChime = exactDiv(p.every, p.chimeEvery, 'chimes in one hum');
  const line: Representation = { kind: 'line', step: p.every, jumps: hums, things: HUM_BEATS };
  let together = p.every;
  while (together % p.rootEvery !== 0) together += p.every;
  const longer = 2 * p.beats;
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_hums', grade: 0, standard: 'K.CC.B.5',
      prompt: `The hum comes every ${p.every} beats. On the number line, every jump ends in a hum. Count the jumps to beat ${p.beats}. How many hums are there?`,
      schema: num, answer: one(hums), fieldLabels: ['Hums'],
      hints: ['Touch each jump once and say one number for it.', 'Count the arches, not the numbers under them.'],
      worked: `There are ${hums} jumps to beat ${p.beats}, so it hums ${hums} times.`, representation: line,
      misconceptions: [{ answer: said(p.beats), tag: 'counted_beats', feedback: 'That is the number of beats. Count the jumps: one for each hum.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'next_hum', grade: 1, standard: '1.OA.C.6',
      prompt: `The first hum is on beat ${p.every}. The next one comes ${p.every} beats later. ${p.every} + ${p.every} = ?`,
      schema: num, answer: one(2 * p.every), fieldLabels: ['Beat'],
      hints: [`Start at ${p.every}. Count on ${p.every} more.`, `${p.every + 1}, ${p.every + 2}, …`],
      worked: `${p.every} + ${p.every} = ${2 * p.every}. The next hum is on beat ${2 * p.every}.`, representation: line,
      misconceptions: [{ answer: said(p.every + 1), tag: 'next_beat', feedback: `That is the very next beat. The hum waits ${p.every} beats, so count on ${p.every}.` }],
    },
    {
      skillId: 'equal_groups', templateId: 'hum_every_other_chime', grade: 2, standard: '2.OA.C.4',
      prompt: `The chime-wings chime every ${p.chimeEvery} beats: ${[1, 2, 3, 4].map((k) => k * p.chimeEvery).join(', ')}. The hum comes on every second chime. Skip-count by ${p.every}s: on which beat is the second hum?`,
      schema: num, answer: one(2 * p.every), fieldLabels: ['Beat'],
      hints: [`The first hum is on the second chime, beat ${p.every}.`, `Jump ${p.every} more: ${p.every} + ${p.every} = ?`],
      worked: `Every second chime: ${p.every}, then ${2 * p.every}. The second hum is on beat ${2 * p.every}.`,
      representation: line,
      misconceptions: [{ answer: said(2 * p.chimeEvery), tag: 'second_chime', feedback: `That is the second chime, where the first hum is. The second hum is ${p.every} beats later.` }],
    },
    {
      skillId: 'divide_equal', templateId: 'hums_on_board', grade: 3, standard: '3.OA.A.2',
      prompt: `The board has ${p.beats} beats and the hum comes every ${p.every} beats. ${p.beats} ÷ ${p.every} = ? How many hums does the board catch?`,
      schema: num, answer: one(hums), fieldLabels: ['Hums'],
      hints: [`How many jumps of ${p.every} fit into ${p.beats}?`, `Think: ${p.every} × ? = ${p.beats}.`],
      worked: `${p.every} × ${hums} = ${p.beats}, so ${p.beats} ÷ ${p.every} = ${hums}. The board catches ${hums} hums.`, representation: line,
      misconceptions: [{ answer: said(p.beats - p.every), tag: 'subtracted', feedback: 'Dividing asks how many equal jumps fit, not what is left after one.' }],
    },
    {
      skillId: 'factors_multiples', templateId: 'hum_meets_roots', grade: 4, standard: '4.OA.B.4',
      prompt: `The hum comes every ${p.every} beats and the roots creak every ${p.rootEvery} beats. On which beat do they first sound together?`,
      schema: num, answer: one(together), fieldLabels: ['Beat'],
      hints: [`List the multiples of ${p.every}: ${p.every}, ${2 * p.every}, …`, `List the multiples of ${p.rootEvery}. Which number is in both lists first?`],
      worked: `Multiples of ${p.every}: ${p.every}, ${2 * p.every}. Multiples of ${p.rootEvery}: ${p.rootEvery}, ${2 * p.rootEvery}, ${3 * p.rootEvery}. The first in both is ${together}.`,
      representation: line,
      misconceptions: [{ answer: said(p.every * p.rootEvery), tag: 'multiplied_numbers', feedback: `They meet before that. List the multiples of each and find the first one in both lists.` }],
    },
    {
      skillId: 'numerical_patterns', templateId: 'hum_and_chime_rule', grade: 5, standard: '5.OA.B.3',
      prompt: `Chime number n comes on beat ${p.chimeEvery} × n. Hum number n comes on beat ${p.every} × n. Each hum's beat is how many times the beat of the chime with the same number?`,
      schema: num, answer: one(perChime), fieldLabels: ['Times'],
      hints: [`Chime 1 is on beat ${p.chimeEvery} and hum 1 on beat ${p.every}.`, `Divide: ${p.every} ÷ ${p.chimeEvery} = ? Check it with number 2.`],
      worked: `Chime 1: ${p.chimeEvery}, hum 1: ${p.every}. Chime 2: ${2 * p.chimeEvery}, hum 2: ${2 * p.every}. Each hum's beat is ${perChime} times the chime's.`,
      representation: line,
      misconceptions: [{ answer: said(p.every - p.chimeEvery), tag: 'difference_not_ratio', feedback: 'That is how much bigger, not how many times as big. Divide the hum beat by the chime beat.' }],
    },
    {
      skillId: 'unit_rate', templateId: 'beats_per_hum', grade: 6, standard: '6.RP.A.2',
      prompt: `The hedgehog listened for ${longer} beats and heard the hum ${2 * hums} times, evenly spaced. How many beats are there for each hum?`,
      schema: num, answer: one(p.every), fieldLabels: ['Beats per hum'],
      hints: ['A rate per hum means divide by the number of hums.', `${longer} ÷ ${2 * hums} = ?`],
      worked: `${longer} ÷ ${2 * hums} = ${p.every}. There are ${p.every} beats for each hum.`, representation: line,
      misconceptions: [{ answer: said(rational(2 * hums, longer)), tag: 'rate_inverted', feedback: 'That is hums per beat. The question asks how many beats for each hum.' }],
    },
  ]);
}

export interface StoneParams {
  readonly beats: number;
  /** the beats each ring marks, in gate order (3, 4, 6) */
  readonly rings: readonly [number, number, number];
}

/** Chapter 5, quest 4: the counting stone's rings mark every 3, 4 and 6 beats of 12; one unit of water for each cup. */
export function stoneVariants(p: StoneParams): VariantInstance[] {
  const [a, b, c] = p.rings;
  const cups = p.rings.map((r) => exactDiv(p.beats, r, 'cups on a ring')) as [number, number, number];
  const total = cups[0] + cups[1] + cups[2];
  if (total !== 9) throw new RangeError('the counting stone questions are written for 9 cups');
  const ringLine = (every: number, jumps: number): Representation => ({ kind: 'line', step: every, jumps, things: RING_BEATS });
  const g = cups[0] / cups[2];
  if (!Number.isInteger(g)) throw new RangeError('the ratio question wants whole numbers');
  return distinctFeedback([
    {
      skillId: 'count_objects', templateId: 'count_ring_cups', grade: 0, standard: 'K.CC.B.5',
      prompt: `The first ring has a cup on every ${a}rd beat. On the number line, every jump ends at a cup. Count the jumps to beat ${p.beats}. How many cups does the ring have?`,
      schema: num, answer: one(cups[0]), fieldLabels: ['Cups'],
      hints: ['Touch each jump once and say one number for it.', 'Count the arches, not the numbers under them.'],
      worked: `There are ${cups[0]} jumps to beat ${p.beats}, so the ring has ${cups[0]} cups.`, representation: ringLine(a, cups[0]),
      misconceptions: [{ answer: said(p.beats), tag: 'counted_beats', feedback: 'That is the number of beats. Count the jumps: one for each cup.' }],
    },
    {
      skillId: 'add_within_20', templateId: 'cups_in_all', grade: 1, standard: '1.OA.A.2',
      prompt: `The three rings have ${cups[0]} cups, ${cups[1]} cups and ${cups[2]} cups. Each cup takes 1 unit of water. ${cups[0]} + ${cups[1]} + ${cups[2]} = ?`,
      schema: num, answer: one(total), fieldLabels: ['Units'],
      hints: [`Add two numbers first: ${cups[0]} + ${cups[1]} = ?`, `Then count on ${cups[2]} more.`],
      worked: `${cups[0]} + ${cups[1]} = ${cups[0] + cups[1]}, and ${cups[0] + cups[1]} + ${cups[2]} = ${total}. The basin must hold ${total} units.`,
      representation: ringLine(a, cups[0]),
      misconceptions: [{ answer: said(cups[0] + cups[1]), tag: 'added_two', feedback: `Add all three rings. Do not forget the ring with ${cups[2]} cups.` }],
    },
    {
      skillId: 'equal_groups', templateId: 'cups_on_four_ring', grade: 2, standard: '2.OA.C.4',
      prompt: `The second ring has a cup on every ${b}th beat. Skip-count by ${b}s up to ${p.beats}: ${b}, ${2 * b}, … How many cups does that ring have?`,
      schema: num, answer: one(cups[1]), fieldLabels: ['Cups'],
      hints: [`Say the numbers: ${b}, ${2 * b}, then one more jump of ${b}.`, 'Count how many numbers you said.'],
      worked: `${Array.from({ length: cups[1] }, (_, k) => (k + 1) * b).join(', ')}. That is ${cups[1]} numbers, so the ring has ${cups[1]} cups.`,
      representation: ringLine(b, cups[1]),
      misconceptions: [{ answer: said(p.beats), tag: 'last_number_said', feedback: `That is the last beat you said. Count how many numbers you said instead.` }],
    },
    {
      skillId: 'divide_equal', templateId: 'cups_on_six_ring', grade: 3, standard: '3.OA.A.2',
      prompt: `The third ring has a cup on every ${c}th beat of ${p.beats}. ${p.beats} ÷ ${c} = ? How many cups does it have?`,
      schema: num, answer: one(cups[2]), fieldLabels: ['Cups'],
      hints: [`How many jumps of ${c} fit into ${p.beats}?`, `Think: ${c} × ? = ${p.beats}.`],
      worked: `${c} × ${cups[2]} = ${p.beats}, so ${p.beats} ÷ ${c} = ${cups[2]}. The ring has ${cups[2]} cups.`, representation: ringLine(c, cups[2]),
      misconceptions: [{ answer: said(p.beats - c), tag: 'subtracted', feedback: 'Dividing asks how many equal jumps fit, not what is left after one.' }],
    },
    {
      skillId: 'two_step_problem', templateId: 'water_for_stone', grade: 4, standard: '4.OA.A.3',
      prompt: `The rings mark every ${a}, every ${b} and every ${c} beats, up to beat ${p.beats}, with one cup on each mark. Each cup takes 1 unit. How many units must the basin hold? ${p.beats} ÷ ${a} + ${p.beats} ÷ ${b} + ${p.beats} ÷ ${c} = ?`,
      schema: num, answer: one(total), fieldLabels: ['Units'],
      hints: ['Divide first: find the cups on each ring.', 'Then add the three numbers.'],
      worked: `${p.beats} ÷ ${a} = ${cups[0]}, ${p.beats} ÷ ${b} = ${cups[1]}, ${p.beats} ÷ ${c} = ${cups[2]}. ${cups[0]} + ${cups[1]} + ${cups[2]} = ${total} units.`,
      representation: ringLine(a, cups[0]),
      misconceptions: [{ answer: said(a + b + c), tag: 'added_the_rings', feedback: `That adds the ring numbers. First find how many cups each ring has: divide ${p.beats} by each.` }],
    },
    {
      skillId: 'divide_equal', templateId: 'cups_on_each_ring', grade: 5, standard: '5.OA.A.2',
      prompt: `Up to beat ${p.beats}, the rings mark every ${a}, every ${b} and every ${c} beats. Work out ${p.beats} ÷ ${a}, ${p.beats} ÷ ${b} and ${p.beats} ÷ ${c}. How many cups does each ring have?`,
      schema: { kind: 'number_tuple', length: 3 }, answer: cups.map((n) => rational(n)), fieldLabels: [`Ring of ${a}`, `Ring of ${b}`, `Ring of ${c}`],
      hints: ['A ring with a longer wait has fewer cups.', `Think: ${a} × ? = ${p.beats}, ${b} × ? = ${p.beats}, ${c} × ? = ${p.beats}.`],
      worked: `${p.beats} ÷ ${a} = ${cups[0]}, ${p.beats} ÷ ${b} = ${cups[1]}, ${p.beats} ÷ ${c} = ${cups[2]}. The rings have ${cups.join(', ')} cups.`,
      representation: ringLine(a, cups[0]),
      misconceptions: [{ answer: said(a, b, c), tag: 'copied_the_waits', feedback: 'Those are the waits between cups. Divide the 12 beats by each wait to find the cups.' }],
    },
    {
      skillId: 'ratio_share', templateId: 'ring_cups_ratio', grade: 6, standard: '6.RP.A.1',
      prompt: `The ring of ${a} beats has ${cups[0]} cups and the ring of ${c} beats has ${cups[2]}. Write the ratio of the ring of ${a}'s cups to the ring of ${c}'s cups in simplest form, ? : ?.`,
      schema: { kind: 'number_tuple', length: 2 }, answer: [rational(g), rational(1)], fieldLabels: [`Ring of ${a}`, `Ring of ${c}`],
      hints: [`The ratio is ${cups[0]} : ${cups[2]}. Keep that order.`, `Divide both numbers by ${cups[2]}.`],
      worked: `${cups[0]} : ${cups[2]}. Divide both by ${cups[2]}: ${g} : 1. The ring of ${a} tips ${g} times for every tip of the ring of ${c}.`,
      representation: ringLine(a, cups[0]),
      misconceptions: [
        { answer: said(1, g), tag: 'ratio_reversed', feedback: `The order matters in a ratio. The ring of ${a} comes first.` },
        { answer: said(cups[0], cups[2]), tag: 'not_simplified', feedback: 'That is the right ratio! Now write it in simplest form: divide both numbers by the same number.' },
      ],
    },
  ]);
}
