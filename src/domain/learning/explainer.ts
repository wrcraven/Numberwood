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
    const total = rows * cols;
    switch (v.skillId) {
      case 'count_objects':
        return {
          title: 'Counting the deck',
          steps: [
            { kind: 'say', text: 'Let’s count the deck tiles together. We touch each tile once and say the next number.' },
            { kind: 'count', text: `Start at the first row: ${range(1, cols + 1).join(', ')}.`, tiles: range(0, cols), labels: range(1, cols + 1).map(String) },
            { kind: 'count', text: 'Keep going on the next row. Don’t start again at 1!', tiles: range(cols, total - 1), labels: range(cols + 1, total).map(String) },
            { kind: 'ask', text: 'One tile is left. What number does it get? That number is how many tiles there are.' },
          ],
        };
      case 'add_within_20':
        return {
          title: 'Adding the rows',
          steps: [
            { kind: 'rows', text: `This row has ${cols} tiles.`, rows: [0], label: String(cols) },
            ...(rows > 1 ? [{ kind: 'rows' as const, text: `The next row has ${cols} tiles too.`, rows: range(1, rows), label: String(cols) }] : []),
            { kind: 'say', text: `${Array(rows).fill(cols).join(' + ')} means: start at ${cols}, then count on ${cols} more.` },
            { kind: 'count', text: `${cols}… then ${range(cols + 1, total).join(', ')}…`, tiles: range(cols, total - 1), labels: range(cols + 1, total).map(String) },
            { kind: 'ask', text: `What number comes on the last tile? That is ${Array(rows).fill(cols).join(' + ')}.` },
          ],
        };
      case 'multiply_facts':
        return {
          title: 'Rows of tiles',
          steps: [
            { kind: 'say', text: `${rows} rows of ${cols} means ${rows} equal groups, with ${cols} in each group.` },
            { kind: 'rows', text: `Here is one group of ${cols}.`, rows: [0], label: String(cols) },
            ...(rows > 1 ? [{ kind: 'rows' as const, text: `And another group of ${cols}.`, rows: range(1, rows), label: String(cols) }] : []),
            { kind: 'say', text: `So ${rows} × ${cols} is the same as ${Array(rows).fill(cols).join(' + ')}.` },
            { kind: 'ask', text: `What is ${rows} × ${cols}? You can add the rows if that helps.` },
          ],
        };
      case 'fraction_of_quantity': {
        const groups = rep.groupsOf ? total / rep.groupsOf : 3;
        return {
          title: 'Equal groups',
          steps: [
            { kind: 'say', text: `To find one ${groups === 3 ? 'third' : 'part'}, we share all ${total} tiles into ${groups} equal groups.` },
            { kind: 'deal', text: 'Deal them out like cards: one to each group, again and again, until none are left.', items: total, groups },
            { kind: 'say', text: 'Every group got the same number of tiles. Count the tiles of one colour.' },
            { kind: 'ask', text: `How many tiles are in one group? That is one ${groups === 3 ? 'third' : 'part'} of ${total}.` },
          ],
        };
      }
      default:
        return null;
    }
  }
  if (rep.kind === 'shares' && v.skillId === 'ratio_share') {
    const unit = rep.parts.reduce((a, b) => (b === 0 ? a : gcdN(a, b)));
    const counts = rep.parts.map((p) => p / unit);
    const parts = counts.reduce((a, b) => a + b, 0);
    const [la, lb] = rep.labels;
    return {
      title: 'Sharing in a ratio',
      steps: [
        { kind: 'say', text: `${counts[0]}:${counts[1]} means ${la} gets ${counts[0]} part and ${lb} gets ${counts[1]} parts. That is ${parts} parts, all the same size.` },
        { kind: 'deal', text: `Share the ${rep.total} units out one at a time: one into each part, round and round.`, items: rep.total, groups: parts },
        { kind: 'say', text: 'Every part got the same amount. Count the units in one part.' },
        { kind: 'ask', text: `How many units are in one part? Then ${la} gets ${counts[0]} part, and ${lb} gets ${counts[1]} parts.` },
      ],
    };
  }
  return null;
}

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
