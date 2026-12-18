/**
 * Short animated explainers, generated from the exact question the child is
 * working on (same numbers, same picture). Built on well-supported practice
 * for teaching early maths: a worked example the child watches, using the
 * concrete picture of the real deck or energy units (concrete →
 * representational → abstract), with the final step faded so the child
 * finishes it. It never states the final answer, so using it counts as
 * help (assisted), not as a revealed solution.
 */
import type { VariantInstance } from './sliceVariants.ts';

export type ExplainStep =
  /** caption only (the picture stays as it is) */
  | { readonly kind: 'say'; readonly text: string }
  /** light tiles one at a time, writing a number on each */
  | { readonly kind: 'count'; readonly text: string; readonly tiles: readonly number[]; readonly labels: readonly string[] }
  /** glow whole rows and write a label at the end of each */
  | { readonly kind: 'rows'; readonly text: string; readonly rows: readonly number[]; readonly label: string }
  /** deal items one at a time, round robin, into equal groups (tiles recoloured, or dots into part boxes) */
  | { readonly kind: 'deal'; readonly text: string; readonly items: number; readonly groups: number }
  /** light jumps on the number line one at a time, writing where each lands */
  | { readonly kind: 'hops'; readonly text: string; readonly hops: readonly number[]; readonly labels: readonly string[] }
  /** the faded last step: a question, never the answer */
  | { readonly kind: 'ask'; readonly text: string };

export interface Explainer {
  readonly title: string;
  readonly steps: readonly ExplainStep[];
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/** Returns null when this kind of question has no explainer yet (the hints still apply). */
export function explainerFor(v: VariantInstance): Explainer | null {
  const rep = v.representation;
  if (rep.kind === 'line') {
    const t = rep.things;
    const ends = range(1, rep.jumps).map((k) => k * rep.step);
    if (t.look === 'beats') return beatsExplainer(v, rep.step, rep.jumps, ends);
    return {
      title: `Jumping by ${rep.step}s`,
      steps: [
        { kind: 'say', text: `Each jump on the number line is one ${t.group} of ${rep.step} ${t.many}. We start at 0.` },
        { kind: 'hops', text: `Jump, and say where you land: ${ends.join(', then ')}.`, hops: range(0, rep.jumps - 1), labels: ends.map(String) },
        { kind: 'ask', text: `Make the last jump of ${rep.step}. Where do you land? That is how many ${t.many} there are.` },
      ],
    };
  }
  if (rep.kind === 'array') {
    const { rows, cols } = rep;
    const t = rep.things;
    const total = rows * cols;
    const sum = Array(rows).fill(cols).join(' + ');
    switch (v.skillId) {
      case 'count_objects':
        return {
          title: `Counting ${t.topic}`,
          steps: [
            { kind: 'say', text: `Let’s count the ${t.all} together. We touch each ${t.one} once and say the next number.` },
            { kind: 'count', text: `Start at the first ${t.group}: ${range(1, cols + 1).join(', ')}.`, tiles: range(0, cols), labels: range(1, cols + 1).map(String) },
            { kind: 'count', text: `Keep going on the next ${rows > 2 ? t.groups : t.group}. Don’t start again at 1!`, tiles: range(cols, total - 1), labels: range(cols + 1, total).map(String) },
            { kind: 'ask', text: `One ${t.one} is left. What number does it get? That number is how many ${t.many} there are.` },
          ],
        };
      case 'add_within_20':
        return {
          title: `Adding the ${t.groups}`,
          steps: [
            { kind: 'rows', text: `This ${t.group} has ${cols} ${t.many}.`, rows: [0], label: String(cols) },
            ...(rows > 1
              ? [{ kind: 'rows' as const, text: rows > 2 ? `The other ${t.groups} have ${cols} ${t.many} too.` : `The next ${t.group} has ${cols} ${t.many} too.`, rows: range(1, rows), label: String(cols) }]
              : []),
            {
              kind: 'say',
              text: rows > 3
                ? `${sum} means: start at ${cols}, then count on ${cols} more for each of the other ${rows - 1} ${t.groups}.`
                : `${sum} means: start at ${cols}, then count on ${cols} more${rows > 2 ? `, and ${cols} more again` : ''}.`,
            },
            { kind: 'count', text: `${cols}… then ${range(cols + 1, total).join(', ')}…`, tiles: range(cols, total - 1), labels: range(cols + 1, total).map(String) },
            { kind: 'ask', text: `What number comes on the last ${t.one}? That is ${sum}.` },
          ],
        };
      case 'subtract_within_20':
        return {
          title: 'Taking away',
          steps: [
            { kind: 'say', text: `A full dial: every one of its ${t.many} is lit.` },
            { kind: 'rows', text: `One turn lets this ${t.group} of ${cols} go out.`, rows: [0], label: `−${cols}` },
            { kind: 'say', text: `To take away ${cols}, count back ${cols} from ${total}: ${total - 1}, ${total - 2}, and one more.` },
            { kind: 'ask', text: `How many ${t.many} are not in the ${t.group} that goes out? That is how many stay lit.` },
          ],
        };
      case 'area_rect':
        return {
          title: 'Area: squares that cover it',
          steps: [
            { kind: 'say', text: `Area is how many squares cover the whole ${t.topic.replace(/^the /, '')}, with no gaps and no overlaps.` },
            { kind: 'rows', text: `One row has ${cols} squares.`, rows: [0], label: String(cols) },
            ...(rows > 1 ? [{ kind: 'rows' as const, text: `Every row has ${cols} squares.`, rows: range(1, rows), label: String(cols) }] : []),
            { kind: 'say', text: `${rows} rows of ${cols} squares is ${rows} × ${cols}. That is the same as ${sum}.` },
            { kind: 'ask', text: `What is ${rows} × ${cols}? That many square tiles cover the deck.` },
          ],
        };
      default:
        return null;
    }
  }
  const t = rep.things;
  const unit = rep.parts.reduce((a, b) => (b === 0 ? a : gcdN(a, b)));
  const counts = rep.parts.map((p) => p / unit);
  const parts = counts.reduce((a, b) => a + b, 0);
  const equal = counts.every((c) => c === 1);
  const n = rep.parts.length;
  const third = UNIT_FRACTION[n] ?? `one part in ${n}`;
  const dealAll = (into: number): ExplainStep => ({ kind: 'deal', text: `Share the ${rep.total} ${t.many} out one at a time: one into each part, round and round.`, items: rep.total, groups: into });
  if (!equal && n === 2) {
    const [la, lb] = rep.labels;
    const [ca, cb] = counts as [number, number];
    const opening: Partial<Record<VariantInstance['skillId'], string>> = {
      ratio_share: `${ca}:${cb} means ${la} gets ${ca} part and ${lb} gets ${cb} parts. That is ${parts} parts, all the same size.`,
      fraction_of_quantity: `${ca}/${parts} and ${cb}/${parts} split the whole into ${parts} equal parts. ${la} takes ${ca} part and ${lb} takes ${cb} parts.`,
      multiplicative_compare: `Draw ${la} as 1 bar. ${lb} is ${cb} times as much, so ${lb} is ${cb} bars the same size. That is ${parts} equal bars.`,
      one_step_equation: `x + ${cb}x is ${parts}x, so there are ${parts} equal parts. Channel ${la} is 1 part, called x. Channel ${lb} is ${cb} parts, ${cb}x.`,
    };
    const first = opening[v.skillId];
    if (!first) return null;
    return {
      title: v.skillId === 'multiplicative_compare' ? 'A bar model' : v.skillId === 'one_step_equation' ? 'Equal parts in an equation' : v.skillId === 'fraction_of_quantity' ? 'Fractions of the energy' : 'Sharing in a ratio',
      steps: [
        { kind: 'say', text: first },
        dealAll(parts),
        { kind: 'say', text: `Every part got the same amount. Count the ${t.many} in one part.` },
        { kind: 'ask', text: v.skillId === 'one_step_equation' ? `How many ${t.many} are in one part? That is x.` : `How many ${t.many} are in one part? Then ${la} gets ${ca} part, and ${lb} gets ${cb} parts.` },
      ],
    };
  }
  if (!equal) return null;
  const pct = 100 / n;
  // equal shares: every part the same size, so deal the units out one at a time
  switch (v.skillId) {
    case 'ratio_share':
      return {
        title: 'Sharing equally',
        steps: [
          { kind: 'say', text: `${counts.join(':')} means each ${t.group} gets 1 part. That is ${n} parts, all the same size.` },
          dealAll(n),
          { kind: 'say', text: `Every part got the same amount. Count the ${t.many} in one part.` },
          { kind: 'ask', text: `How many ${t.many} are in one part? Each ${t.group} gets one part.` },
        ],
      };
    case 'divide_equal':
    case 'two_step_problem':
    case 'unit_rate':
      return {
        title: v.skillId === 'unit_rate' ? 'How much for one?' : 'Sharing equally',
        steps: [
          { kind: 'say', text: v.skillId === 'two_step_problem' ? `Every ${t.group} gets the same amount. The ${t.group} that is last gets what is left.` : `Sharing equally means every ${t.group} gets the same amount.` },
          { kind: 'deal', text: `Share the ${rep.total} ${t.many} out one at a time: one to each ${t.group}, round and round.`, items: rep.total, groups: n },
          { kind: 'say', text: `Every ${t.group} got the same amount. Count the ${t.many} in one ${t.group}.` },
          { kind: 'ask', text: v.skillId === 'unit_rate' ? `How many ${t.many} for 1 ${t.group}? That is the unit rate.` : `How many ${t.many} does one ${t.group} get?` },
        ],
      };
    case 'fraction_equivalence':
      return {
        title: 'Equivalent fractions',
        steps: [
          { kind: 'say', text: `1/${n} means the whole is split into ${n} equal parts. Each of the ${rep.total} ${t.many} is 1/${rep.total} of the whole.` },
          dealAll(n),
          { kind: 'say', text: `Each part is 1/${n}. Count the ${t.many} in one part: each one is 1/${rep.total}.` },
          { kind: 'ask', text: `How many of those little parts are in one part? That is the top number in 1/${n} = ?/${rep.total}.` },
        ],
      };
    case 'fraction_add_sub':
      return {
        title: 'What is left of the whole?',
        steps: [
          { kind: 'say', text: `The whole ${t.topic.replace(/^the /, '')} is ${n}/${n}. Each ${t.group} gets 1/${n}.` },
          dealAll(n),
          { kind: 'say', text: `${n - 1} ${t.groups} take 1/${n} each. Cover their parts with your hand.` },
          { kind: 'ask', text: `What fraction is left, and how many ${t.many} are in it?` },
        ],
      };
    case 'fraction_of_quantity':
    case 'decimal_operations':
    case 'percent_of_quantity':
      return {
        title: 'Equal parts',
        steps: [
          {
            kind: 'say',
            text: v.skillId === 'percent_of_quantity'
              ? `${pct}% means ${pct} out of every 100. ${n} × ${pct}% = 100%, the whole, so ${pct}% is ${third}.`
              : v.skillId === 'decimal_operations'
                ? `${pct / 100} is ${pct} hundredths. ${n} × ${pct / 100} = 1 whole, so ${pct / 100} is ${third}.`
                : `${third[0]!.toUpperCase()}${third.slice(1)} means we share all ${rep.total} ${t.many} into ${n} equal parts.`,
          },
          { kind: 'deal', text: 'Deal them out like cards: one to each part, again and again, until none are left.', items: rep.total, groups: n },
          { kind: 'say', text: `Every part got the same number of ${t.many}. Count the ${t.many} in one part.` },
          { kind: 'ask', text: `How many ${t.many} are in one part? That is ${third} of ${rep.total}.` },
        ],
      };
    default:
      return null;
  }
}

/** The beat board's rhythm on a number line: each jump is the wait between two chimes. */
function beatsExplainer(v: VariantInstance, step: number, jumps: number, ends: readonly number[]): Explainer | null {
  const intro: ExplainStep = { kind: 'say', text: `Each jump on the number line is one wait of ${step} beats, from one chime to the next. We start at 0.` };
  const hop: ExplainStep = { kind: 'hops', text: `Jump, and say the beat where each chime lands: ${ends.join(', then ')}.`, hops: range(0, jumps - 1), labels: ends.map(String) };
  switch (v.skillId) {
    case 'add_within_20':
    case 'equal_groups':
      return { title: `Jumping by ${step}s`, steps: [intro, hop, { kind: 'ask', text: `Make the last jump of ${step}. On which beat do you land? That is the beat of the last chime.` }] };
    case 'divide_equal':
      return {
        title: `How many jumps of ${step}?`,
        steps: [
          intro,
          { kind: 'hops', text: `Count the jumps as you go: jump 1, jump 2, and on.`, hops: range(0, jumps - 1), labels: range(1, jumps).map((k) => `jump ${k}`) },
          { kind: 'ask', text: 'Make the last jump to the end of the board. How many jumps did you make? Each jump ends in one chime.' },
        ],
      };
    case 'factors_multiples':
      return {
        title: 'Two patterns',
        steps: [
          intro,
          { ...hop, text: `The chime-wings land on the multiples of ${step}. They go ${ends.join(', ')}, and on.` },
          { kind: 'say', text: 'Now write the crow’s taps the same way: count by its number, and make a list.' },
          { kind: 'ask', text: 'Which number is on both lists first? That is when they sound together.' },
        ],
      };
    case 'numerical_patterns':
      return {
        title: 'Two patterns side by side',
        steps: [
          { kind: 'say', text: 'One pattern counts the chimes: 1, 2, 3, and on. The other gives each chime’s beat.' },
          { ...hop, text: 'Jump, and say the beat of each chime: chime 1, chime 2, chime 3.' },
          { kind: 'say', text: 'Put each beat beside its chime number. Divide the beat by the chime number. Is it the same every time?' },
          { kind: 'ask', text: 'What is that number? Use it to find the beat of the last chime.' },
        ],
      };
    default:
      return null;
  }
}

const UNIT_FRACTION: Readonly<Record<number, string>> = { 2: 'one half', 3: 'one third', 4: 'one fourth' };

function gcdN(a: number, b: number): number {
  return b === 0 ? a : gcdN(b, a % b);
}

/** Checks used by content validation: the explainer matches the question and never gives away the answer. */
export function checkExplainer(v: VariantInstance, e: Explainer): string[] {
  const errors: string[] = [];
  const answers = v.answer.map((a) => a.num.toString());
  const last = e.steps[e.steps.length - 1];
  if (!last || last.kind !== 'ask') errors.push(`${v.templateId}: explainer must end with a question`);
  for (const s of e.steps) {
    if (!s.text.trim()) errors.push(`${v.templateId}: empty step`);
    // the full answer must not be spoken or written; for a pair, both values together count as the answer
    const shown = s.kind === 'count' || s.kind === 'hops' ? s.labels : [];
    if (answers.length === 1 && (shown.includes(answers[0]!) || new RegExp(`(^|[^\\d])${answers[0]}([^\\d]|$)`).test(s.text)))
      errors.push(`${v.templateId}: step gives away the answer ${answers[0]}`);
  }
  if (v.representation.kind === 'array') {
    const total = v.representation.rows * v.representation.cols;
    for (const s of e.steps) if (s.kind === 'count' && s.tiles.some((t) => t < 0 || t >= total)) errors.push(`${v.templateId}: tile out of range`);
  }
  if (v.representation.kind === 'line') {
    const jumps = v.representation.jumps;
    for (const s of e.steps) if (s.kind === 'hops' && s.hops.some((h) => h < 0 || h >= jumps)) errors.push(`${v.templateId}: jump out of range`);
  }
  return errors;
}
