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
      case 'multiply_facts':
        return {
          title: `${t.groups[0]!.toUpperCase()}${t.groups.slice(1)} of ${t.many}`,
          steps: [
            { kind: 'say', text: `${rows} ${t.groups} of ${cols} means ${rows} equal groups, with ${cols} in each group.` },
            { kind: 'rows', text: `Here is one group of ${cols}.`, rows: [0], label: String(cols) },
            ...(rows > 1 ? [{ kind: 'rows' as const, text: `And another group of ${cols}.`, rows: range(1, rows), label: String(cols) }] : []),
            { kind: 'say', text: `So ${rows} × ${cols} is the same as ${sum}.` },
            { kind: 'ask', text: `What is ${rows} × ${cols}? You can add the ${t.groups} if that helps.` },
          ],
        };
      case 'fraction_of_quantity': {
        const groups = rep.groupsOf ? total / rep.groupsOf : 3;
        return {
          title: 'Equal groups',
          steps: [
            { kind: 'say', text: `To find one ${groups === 3 ? 'third' : 'part'}, we share all ${total} ${t.many} into ${groups} equal groups.` },
            { kind: 'deal', text: 'Deal them out like cards: one to each group, again and again, until none are left.', items: total, groups },
            { kind: 'say', text: `Every group got the same number of ${t.many}. Count the ${t.many} of one colour.` },
            { kind: 'ask', text: `How many ${t.many} are in one group? That is one ${groups === 3 ? 'third' : 'part'} of ${total}.` },
          ],
        };
      }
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
  if (v.skillId === 'ratio_share' && !equal && n === 2) {
    const [la, lb] = rep.labels;
    return {
      title: 'Sharing in a ratio',
      steps: [
        { kind: 'say', text: `${counts[0]}:${counts[1]} means ${la} gets ${counts[0]} part and ${lb} gets ${counts[1]} parts. That is ${parts} parts, all the same size.` },
        { kind: 'deal', text: `Share the ${rep.total} ${t.many} out one at a time: one into each part, round and round.`, items: rep.total, groups: parts },
        { kind: 'say', text: `Every part got the same amount. Count the ${t.many} in one part.` },
        { kind: 'ask', text: `How many ${t.many} are in one part? Then ${la} gets ${counts[0]} part, and ${lb} gets ${counts[1]} parts.` },
      ],
    };
  }
  if (!equal) return null;
  // equal shares: every part the same size, so deal the units out one at a time
  switch (v.skillId) {
    case 'ratio_share':
      return {
        title: 'Sharing equally',
        steps: [
          { kind: 'say', text: `${counts.join(':')} means each ${t.group} gets 1 part. That is ${n} parts, all the same size.` },
          { kind: 'deal', text: `Share the ${rep.total} ${t.many} out one at a time: one into each part, round and round.`, items: rep.total, groups: n },
          { kind: 'say', text: `Every part got the same amount. Count the ${t.many} in one part.` },
          { kind: 'ask', text: `How many ${t.many} are in one part? Each ${t.group} gets one part.` },
        ],
      };
    case 'divide_equal':
      return {
        title: 'Sharing equally',
        steps: [
          { kind: 'say', text: `Sharing equally means every ${t.group} gets the same amount.` },
          { kind: 'deal', text: `Share the ${rep.total} ${t.many} out one at a time: one to each ${t.group}, round and round.`, items: rep.total, groups: n },
          { kind: 'say', text: `Every ${t.group} got the same amount. Count the ${t.many} in one ${t.group}.` },
          { kind: 'ask', text: `How many ${t.many} does one ${t.group} get?` },
        ],
      };
    case 'fraction_of_quantity':
      return {
        title: 'Equal parts',
        steps: [
          { kind: 'say', text: `${third[0]!.toUpperCase()}${third.slice(1)} means we share all ${rep.total} ${t.many} into ${n} equal parts.` },
          { kind: 'deal', text: 'Deal them out like cards: one to each part, again and again, until none are left.', items: rep.total, groups: n },
          { kind: 'say', text: `Every part got the same number of ${t.many}. Count the ${t.many} in one part.` },
          { kind: 'ask', text: `How many ${t.many} are in one part? That is ${third} of ${rep.total}.` },
        ],
      };
    default:
      return null;
  }
}

const UNIT_FRACTION: Readonly<Record<number, string>> = { 2: 'one half', 3: 'one third', 4: 'one quarter' };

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
    const shown = s.kind === 'count' ? s.labels : [];
    if (answers.length === 1 && (shown.includes(answers[0]!) || new RegExp(`(^|[^\\d])${answers[0]}([^\\d]|$)`).test(s.text)))
      errors.push(`${v.templateId}: step gives away the answer ${answers[0]}`);
  }
  if (v.representation.kind === 'array') {
    const total = v.representation.rows * v.representation.cols;
    for (const s of e.steps) if (s.kind === 'count' && s.tiles.some((t) => t < 0 || t >= total)) errors.push(`${v.templateId}: tile out of range`);
  }
  return errors;
}
