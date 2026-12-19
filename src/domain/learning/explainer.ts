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
  const orchard = orchardExplainer(v) ?? mapExplainer(v) ?? fieldsExplainer(v);
  if (orchard) return orchard;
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
    if (t.look === 'tally') {
      const rec = recordExplainer(v, rows, cols);
      if (rec) return rec;
    }
    if (t.look === 'blocks') {
      const post = postExplainer(v, rows, cols);
      if (post) return post;
    }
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
            { kind: 'ask', text: `What is ${rows} × ${cols}? That many square tiles cover ${t.topic}.` },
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
/**
 * The second listening post's questions (chapter 2, quest 3) that the
 * general array explainers do not cover: equal rows, the rope round the plot,
 * the post's volume and its height. The plot is `cols` long; the picture has
 * one row per row of blocks.
 */
function postExplainer(v: VariantInstance, rows: number, cols: number): Explainer | null {
  const t = v.representation.things;
  switch (v.skillId) {
    case 'equal_groups':
      return {
        title: `Adding equal ${t.groups}`,
        steps: [
          { kind: 'rows', text: `Each ${t.group} of the post has ${cols} ${t.many}.`, rows: [0], label: String(cols) },
          { kind: 'rows', text: `All ${rows} ${t.groups} are the same size.`, rows: range(1, rows), label: String(cols) },
          { kind: 'say', text: `Skip-count by ${cols}s, one ${t.group} at a time: ${range(1, rows).map((k) => k * cols).join(', ')}, …` },
          { kind: 'ask', text: `What do you say for the last ${t.group}? That is ${Array(rows).fill(cols).join(' + ')}.` },
        ],
      };
    case 'perimeter_rect': {
      const w = rows;
      return {
        title: 'All the way round',
        steps: [
          { kind: 'say', text: 'The perimeter is the distance all the way around the edge of the plot.' },
          { kind: 'rows', text: `Walk along one long side: ${cols} ${t.many}.`, rows: [0], label: String(cols) },
          { kind: 'say', text: `Then across the end: ${w}. Then back along the other long side: ${cols}, and across the last end: ${w}.` },
          { kind: 'ask', text: `What is ${cols} + ${w} + ${cols} + ${w}? That is how long the rope is.` },
        ],
      };
    }
    case 'volume_rect': {
      const half = Math.floor(rows / 2);
      return {
        title: 'Filling the post with blocks',
        steps: [
          { kind: 'say', text: 'Volume is how many blocks fill the post, with no gaps.' },
          { kind: 'rows', text: `The bottom layer is ${cols} long and ${half} wide: ${cols} × ${half} blocks.`, rows: range(0, half), label: `${cols} × ${half}` },
          { kind: 'rows', text: 'The top layer is the same size.', rows: range(half, rows), label: `${cols} × ${half}` },
          { kind: 'ask', text: `Find ${cols} × ${half} for one layer, then multiply by the number of layers. How many blocks fill the post?` },
        ],
      };
    }
    case 'one_step_equation': {
      const half = Math.floor(rows / 2);
      const layer = cols * half;
      const total = rows * cols;
      return {
        title: 'Finding h',
        steps: [
          { kind: 'rows', text: `One layer covers the whole plot: ${layer} ${t.many}.`, rows: range(0, half), label: String(layer) },
          { kind: 'say', text: `h is the number of layers. Each layer adds ${layer} ${t.many}, so there are ${layer} × h ${t.many} in all.` },
          { kind: 'say', text: `The post must hold ${total} ${t.many}, so ${layer} × h = ${total}.` },
          { kind: 'ask', text: `Which number times ${layer} makes ${total}? That number is h.` },
        ],
      };
    }
    default:
      return null;
  }
}

/**
 * The night's records (chapter 2, quest 4) for the questions the general
 * array explainers do not cover. The picture has one row of tally marks per
 * turn (`cols` marks a turn).
 */
function recordExplainer(v: VariantInstance, rows: number, cols: number): Explainer | null {
  switch (v.templateId) {
    case 'add_two_records': {
      const ones = cols - 10;
      return {
        title: 'Putting the records together',
        steps: [
          { kind: 'rows', text: `The station's record: ${cols} marks.`, rows: [0], label: String(cols) },
          { kind: 'rows', text: `The second post's record: ${cols} marks too.`, rows: [1], label: String(cols) },
          { kind: 'say', text: `Split each into tens and ones: ${cols} is 10 and ${ones}. Add the tens: 10 + 10. Add the ones: ${ones} + ${ones}.` },
          { kind: 'ask', text: `Put the tens and the ones back together. How many marks are in both records?` },
        ],
      };
    }
    case 'picture_graph':
      return {
        title: 'Reading a picture graph',
        steps: [
          { kind: 'say', text: `In this picture graph, one bell picture stands for ${cols} chimes, not just one.` },
          { kind: 'rows', text: `The first bell: ${cols} chimes.`, rows: [0], label: String(cols) },
          { kind: 'rows', text: `Every other bell is worth ${cols} chimes too.`, rows: range(1, rows), label: String(cols) },
          { kind: 'ask', text: `Count by ${cols}s, one bell at a time. What is ${rows} groups of ${cols}?` },
        ],
      };
    case 'night_vs_turn': {
      const night = rows * cols;
      return {
        title: 'How many times as many?',
        steps: [
          { kind: 'say', text: `"How many times as many" asks how many ${cols}s fit in ${night}.` },
          { kind: 'rows', text: `One turn: ${cols} chimes.`, rows: [0], label: String(cols) },
          { kind: 'say', text: `Count by ${cols}s until you reach ${night}: ${range(1, 5).map((n) => n * cols).join(', ')}, …` },
          { kind: 'ask', text: `How many ${cols}s did you count to reach ${night}? That is how many times as many.` },
        ],
      };
    }
    case 'both_records_expression': {
      const half = Math.floor(rows / 2);
      return {
        title: 'Brackets first',
        steps: [
          { kind: 'rows', text: `Inside the brackets is one record: ${half} turns of ${cols}.`, rows: range(0, half), label: String(cols) },
          { kind: 'rows', text: 'The × 2 counts the other record, the same again.', rows: range(half, rows), label: String(cols) },
          { kind: 'ask', text: 'Work out the brackets, then double it. How many chimes are in both records?' },
        ],
      };
    }
    case 'crow_mean':
      return {
        title: 'The mean: a fair share',
        steps: [
          { kind: 'say', text: "The mean is a fair share: level the crow's turns out so every turn has the same." },
          { kind: 'say', text: 'First put all her marks together: add her turns.' },
          { kind: 'say', text: `Then share them out equally between her ${rows} turns.` },
          { kind: 'ask', text: 'How many marks does each turn get? That is her mean.' },
        ],
      };
    default:
      return null;
  }
}

/**
 * Chapter 3's questions (the orchard, the sapling beds, the sluice's surges,
 * the fair share) that the general explainers do not cover, by template.
 * Null for any other question.
 */
function orchardExplainer(v: VariantInstance): Explainer | null {
  const rep = v.representation;
  const say = (text: string): ExplainStep => ({ kind: 'say', text });
  const ask = (text: string): ExplainStep => ({ kind: 'ask', text });
  const line = rep.kind === 'line' ? rep : null;
  const ends = line ? range(1, line.jumps + 1).map((k) => k * line.step) : [];
  switch (v.templateId) {
    case 'pairs_of_saplings':
      return { title: 'Making pairs', steps: [say('A pair is two saplings side by side.'), say('Put the saplings into pairs, two at a time, until none are left.'), say('Every time you make a pair, put up one finger.'), ask('How many fingers are up? That is how many pairs.')] };
    case 'block_of_bed':
      return { title: 'One equal part', steps: [say('The bed is cut into equal blocks, all the same size.'), say('One block is one of those equal parts.'), ask('One part out of how many equal parts? Write it as a fraction.')] };
    case 'rope_round_bed':
      return rep.kind === 'array'
        ? { title: 'All the way round', steps: [say('The perimeter is the distance all the way around the edge of the bed.'), { kind: 'rows', text: `Walk along one long side: ${rep.cols} blocks.`, rows: [0], label: String(rep.cols) }, say(`Then across the end, back along the other long side, and across the last end.`), ask(`What is ${rep.cols} + 1 + ${rep.cols} + 1? That is how long the fence is.`)] }
        : null;
    case 'water_for_bed':
    case 'bed_halves':
      return { title: 'Adding halves', steps: [say('Each sapling gets one half of a unit.'), say('Put the halves together in twos: two halves make one whole unit.'), ask('How many whole units do all the halves make?')] };
    case 'perimeter_formula':
      return { title: 'Using a formula', steps: [say('Put the numbers into the formula in place of l and w.'), say('Brackets first: add l and w.'), ask('Then multiply by 2. What is P?')] };
    case 'count_surges':
      return line ? { title: 'Counting the surges', steps: [say(`Every jump of ${line.step} beats ends in one surge.`), { kind: 'hops', text: `Jump, and touch each jump as you go: ${ends.join(', then ')}.`, hops: range(0, line.jumps), labels: ends.map(String) }, ask('How many jumps did you make? Each jump is one surge.')] } : null;
    case 'next_surge':
      return line ? { title: 'Counting on', steps: [say(`The surge we know is on beat ${2 * line.step}. Put your finger there.`), say(`Count on ${line.step} beats, one number for each beat.`), ask('Which number do you stop on? That is the next surge.')] } : null;
    case 'surges_skip_count':
      return line ? { title: `Jumping by ${line.step}s`, steps: [{ kind: 'hops', text: `Jump, and say where you land: ${ends.slice(0, -1).join(', then ')}.`, hops: range(0, line.jumps - 1), labels: ends.slice(0, -1).map(String) }, ask(`Make one more jump of ${line.step}. Where do you land?`)] } : null;
    case 'board_quarters':
      return { title: 'Equal parts of the board', steps: [say('The board is cut into equal waits, each ending in a surge.'), say('Count the equal waits.'), ask('One wait out of how many equal waits? Write it as a fraction.')] };
    case 'surge_fraction':
      return line ? { title: 'Simpler fractions', steps: [say('Divide the top and the bottom by the same number. The fraction stays the same size.'), say(`${line.jumps} ÷ ${line.jumps} makes the top 1.`), ask(`Now divide the bottom, ${line.jumps * line.step}, by ${line.jumps}. What do you get?`)] } : null;
    case 'pump_and_surge':
      return { title: 'Two patterns side by side', steps: [say('Line them up: the first surge with the first thump, the second surge with the second thump.'), say('Divide each thump beat by its surge beat.'), ask('What do you get each time? That is the rule.')] };
    case 'surges_in_longer':
      return line ? { title: 'Keeping the rate', steps: [say(`Find the beats for one surge: ${line.jumps * line.step} beats ÷ ${line.jumps} surges.`), say('Every surge comes after that many beats, however long you listen.'), ask('How many of those waits fit in the longer time? That is how many surges.')] } : null;
    case 'rows_and_beds':
      return { title: 'Counting on', steps: [say('Start with the bigger number, the water for the rows.'), say('Count on the water for the beds, one number at a time.'), ask('What number do you say last? That is all the water.')] };
    case 'left_for_pear_bed':
      return { title: 'Two steps', steps: [say('First, take away what the rows of trees take.'), say("Then, from what is left, take away the apple bed's share."), ask('How many units are left for the pear bed?')] };
    case 'rows_share_fair':
      return { title: 'Sharing equally', steps: [say('Give each row one unit at a time, round and round.'), say('Stop when the water for the rows is all given out.'), ask('How many units did each row get?')] };
    case 'share_as_fraction':
      return { title: 'Division as a fraction', steps: [say('A division can be written as a fraction: the number shared goes on top, the number of sharers underneath.'), say('Then divide the top and the bottom by the same number to simplify.'), ask('What fraction of a unit does each sapling get?')] };
    case 'rows_to_beds_ratio':
      return { title: 'Simplest form', steps: [say('A ratio keeps its order: the rows first, then the beds.'), say('Divide both numbers by the same number. The ratio stays the same.'), ask('What is the biggest number that goes into both? Divide by it, and write the ratio.')] };
    default:
      return null;
  }
}

function beatsExplainer(v: VariantInstance, step: number, jumps: number, ends: readonly number[]): Explainer | null {
  // the shutter's knocks (chapter 2, quest 2) are explained the same way as the chime-wings' chimes
  const knocks = v.representation.things.topic === 'the knocks';
  const sound = knocks ? 'knock' : 'chime';
  const intro: ExplainStep = { kind: 'say', text: `Each jump on the number line is one wait of ${step} beats, from one ${sound} to the next. We start at 0.` };
  const hop: ExplainStep = { kind: 'hops', text: `Jump, and say the beat where each ${sound} lands: ${ends.join(', then ')}.`, hops: range(0, jumps - 1), labels: ends.map(String) };
  if (knocks) {
    switch (v.templateId) {
      case 'count_on_line':
        return {
          title: 'Counting on',
          steps: [
            intro,
            { kind: 'say', text: `The first knock is on beat ${step}. Put your finger there, and count on one beat at a time.` },
            { kind: 'ask', text: `Count on ${step} beats. Which number do you land on? That is the next knock.` },
          ],
        };
      case 'add_three_equal':
      case 'skip_count_line':
        return { title: `Jumping by ${step}s`, steps: [intro, hop, { kind: 'ask', text: `Make the last jump of ${step}. On which beat do you land? That is the beat of the last knock.` }] };
      case 'measure_divide_line':
        return {
          title: `How many jumps of ${step}?`,
          steps: [
            intro,
            { kind: 'hops', text: 'Count the jumps as you go: jump 1, jump 2, and on.', hops: range(0, jumps - 1), labels: range(1, jumps).map((k) => `jump ${k}`) },
            { kind: 'ask', text: 'Make the last jump to the end of the board. How many jumps did you make? Each jump ends in one knock.' },
          ],
        };
      case 'extend_pattern':
        return {
          title: 'Keep the pattern going',
          steps: [intro, { ...hop, text: 'The rule is the same every time: jump, and say where each knock lands.' }, { kind: 'ask', text: `Keep jumping by ${step} past the end of the board. Where do the next two jumps land?` }],
        };
      case 'two_patterns_at':
      case 'ratio_of_counts':
        return {
          title: 'Two patterns side by side',
          steps: [
            { kind: 'say', text: 'Make two lists: the beats where the chime-wings chime, and the beats where the shutter knocks. Stop at the end of the board.' },
            { ...hop, text: 'Here are the knocks. Jump, and say where each one lands.' },
            { kind: 'say', text: 'Now count the numbers in each list.' },
            { kind: 'ask', text: v.templateId === 'ratio_of_counts' ? 'How many chimes, and how many knocks? Write them in that order.' : 'How many chimes, and how many knocks?' },
          ],
        };
      default:
        return null;
    }
  }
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

/** Chapter 4's questions: the path, the roots, the waymarkers and the ridge (no step says the answer). */
function mapExplainer(v: VariantInstance): Explainer | null {
  const say = (text: string): ExplainStep => ({ kind: 'say', text });
  const ask = (text: string): ExplainStep => ({ kind: 'ask', text });
  switch (v.templateId) {
    case 'count_path_steps':
      return { title: 'Counting steps', steps: [say('The line starts at 0, at the old stump.'), say('Every jump is one step along the path. Touch each jump once and say one number.'), ask('What number did you say last? That is how many steps.')] };
    case 'path_two_parts':
      return { title: 'Counting on', steps: [say('Start with the steps up to the ridge. Hold that number in your head.'), say('Count on the steps from the ridge to the flowers, one number at a time.'), ask('What number do you say last? That is the whole path.')] };
    case 'path_grew_longer':
      return { title: 'Longer means more', steps: [say('The path got longer, so the new length is more than the old one.'), say('Add the extra steps to the old length.'), ask('How many steps long is the path now?')] };
    case 'map_squares':
      return { title: 'Squares on the map', steps: [say('Every square on the map stands for the same number of steps.'), say('Add that number once for each square the path crosses, or multiply.'), ask('How many steps is that in all?')] };
    case 'path_times_as_long':
      return { title: 'Times as long', steps: [say('"Times as long" means the short stretch, again and again.'), say('Multiply the short stretch by how many times.'), ask('How many steps long is the whole path?')] };
    case 'path_on_grid':
      return { title: 'Distance on a grid', steps: [say('Both points have the same second number, so the path runs straight along.'), say('Take the smaller first number away from the bigger one.'), ask('How many steps apart are they?')] };
    case 'path_across_zero':
      return { title: 'Across zero', steps: [say('Count the steps from the stump up to 0. A distance is never below zero.'), say('Then count the steps from 0 on to the flower patch.'), ask('Add the two parts. How many steps apart are they?')] };
    case 'count_creaks':
      return { title: 'Counting the creaks', steps: [say('Every jump on the line ends in one creak.'), say('Touch each jump once and say one number for it.'), ask('How many jumps? Each jump is one creak.')] };
    case 'next_creak':
      return { title: 'Counting on', steps: [say('Put your finger on the first creak.'), say('Count on one number for each beat the roots wait.'), ask('Which number do you stop on? That is the next creak.')] };
    case 'creaks_skip_count':
      return { title: 'Skip-counting', steps: [say('Each creak comes the same number of beats after the last one.'), say('Jump that many on from the last creak you know.'), ask('Where do you land?')] };
    case 'creaks_divide':
      return { title: 'How many jumps fit?', steps: [say('Cut the board into equal waits, one wait for each creak.'), say('Jump along the board, one wait at a time, until you reach the end.'), ask('How many jumps did you make?')] };
    case 'creak_meets_chime':
      return { title: 'Two lists', steps: [say('Write the beats the roots creak on, skip-counting by their wait.'), say('Under it, write the beats the chime-wings chime on.'), ask('What is the first number in both lists?')] };
    case 'creak_pattern':
      return { title: 'Finding the rule', steps: [say('Divide each beat by its creak number.'), say('You get the same number each time. That is the rule.'), ask('Use the rule on creak number three. Which beat is it?')] };
    case 'beats_per_creak':
      return { title: 'Beats for one creak', steps: [say('Share the beats equally between the creaks.'), say('A rate per creak means divide by the number of creaks.'), ask('How many beats for each creak?')] };
    case 'count_marker_spots':
      return { title: 'Counting the spots', steps: [say('A waymarker goes on every number under the line.'), say('Start at 0, the stump: that one counts too.'), ask('How many numbers are there?')] };
    case 'markers_still_to_build':
      return { title: 'Taking away', steps: [say('Start with all the waymarkers the path needs.'), say('Take away the one already standing at the flower patch.'), ask('How many are left to build?')] };
    case 'marker_skip_count':
      return { title: 'Skip-counting', steps: [say('Each waymarker is the same number of steps after the last one.'), say('Jump that many on from the last one in the list.'), ask('Where do you land? That is the last waymarker.')] };
    case 'gaps_and_markers':
      return { title: 'Gaps and posts', steps: [say('First find how many equal gaps fit in the path: divide.'), say('A waymarker stands at the start of every gap, and one more at the very end.'), ask('So how many waymarkers?')] };
    case 'marker_blocks':
      return { title: 'Two steps', steps: [say('First, how many waymarkers are still to build? Leave out the one already standing.'), say('Then, each needs the same number of blocks: multiply.'), ask('How many blocks must you place?')] };
    case 'marker_positions':
      return { title: 'Following the rule', steps: [say('Waymarker one is at the stump, step 0.'), say('Each waymarker after that adds the same jump.'), ask('Count the jumps to waymarker three. Which step is it at?')] };
    case 'marker_formula':
      return { title: 'Using a formula', steps: [say('Put the path length in place of s.'), say('Divide first, then add one.'), ask('What is w?')] };
    case 'count_on_ridge':
      return { title: 'Counting on', steps: [say('Put your finger on the number line where the ridge is today.'), say('Tomorrow it moves one step on, away from the stump.'), ask('Which number is one jump on?')] };
    case 'ridge_plus_one':
      return { title: 'One more', steps: [say('Adding one gives the next counting number.'), say('Start where the ridge is today and say the next number.'), ask('Where will the ridge be tomorrow?')] };
    case 'ridge_moved_so_far':
      return { title: 'How far it moved', steps: [say('Put your finger on the first morning on the number line.'), say('Count the jumps up to this morning.'), ask('How many jumps? That is how far the ridge moved.')] };
    case 'ridge_sequence':
      return { title: 'Finding the pattern', steps: [say('Look at two numbers side by side. How much bigger is the second?'), say('Check that it is the same each time.'), ask('Add that much to the last number. What comes next?')] };
    case 'records_disagree':
      return { title: 'Which rule fits?', steps: [say('Write the rule\'s numbers: start where it says, and add one each time.'), say('They match the hedgehog\'s record. The mouse\'s record grows faster.'), ask('Keep going until you have five numbers. What is the fifth?')] };
    case 'ridge_points':
      return { title: 'Points in a line', steps: [say('From one point to the next, the morning goes up by one.'), say('Look how much the step goes up each time.'), ask('Go one more across and the same up. What is the step?')] };
    case 'ridge_rule':
      return { title: 'Using the rule', steps: [say('Check the rule with one morning from the record: it works.'), say('Now put the new morning in place of m.'), ask('Add. What is s?')] };
    default:
      return null;
  }
}

/** Chapter 5's questions: the props, the flumes, the hum and the counting stone (no step says the answer). */
function fieldsExplainer(v: VariantInstance): Explainer | null {
  const say = (text: string): ExplainStep => ({ kind: 'say', text });
  const ask = (text: string): ExplainStep => ({ kind: 'ask', text });
  switch (v.templateId) {
    case 'count_prop_blocks':
      return { title: 'Counting blocks', steps: [say('Each row of the picture is one prop.'), say('Touch each block once and say one number. Keep counting into the next row.'), ask('What number did you say last? That is how many blocks.')] };
    case 'prop_doubles':
      return { title: 'Doubles', steps: [say('Both props are the same height, so this is a doubles fact.'), say('Hold the first prop\'s blocks in your head, then count on the second prop\'s.'), ask('What number do you stop on?')] };
    case 'blocks_left_after_props':
      return { title: 'Two steps', steps: [say('First, take away the blocks for the first prop.'), say('Then, from what is left, take away the blocks for the second prop.'), ask('How many blocks are still in your arms?')] };
    case 'props_equal_groups':
      return { title: 'Equal groups', steps: [say('Each prop is one group of blocks, and the groups are all the same size.'), say('Add one group for each prop, or multiply.'), ask('How many blocks is that in all?')] };
    case 'ridge_times_as_high':
      return { title: 'Times as high', steps: [say('"Times as high" means the beam\'s height, again and again.'), say('Multiply the beam\'s height by how many times.'), ask('How many blocks high is the ridge?')] };
    case 'props_volume':
      return { title: 'Volume of towers', steps: [say('Volume is how many cubes fill a shape: length times width times height.'), say('Find the volume of one prop, then add the other prop, which is just the same.'), ask('How many cubic blocks in both props?')] };
    case 'prop_height_equation':
      return { title: 'Undoing multiplication', steps: [say('A number next to a letter means multiply.'), say('To find the letter, do the opposite: divide both sides by that number.'), ask('What is h?')] };
    case 'count_long_flume':
      return { title: 'Counting steps', steps: [say('The line starts at zero, at the barn.'), say('Every jump is one step of flume. Touch each jump once and say one number.'), ask('What number did you say last? That is how many units it holds.')] };
    case 'short_and_middle':
      return { title: 'Counting on', steps: [say('Start with the bigger number. Hold it in your head.'), say('Count on the smaller number, one at a time.'), ask('What number do you say last?')] };
    case 'left_for_long_flume':
      return { title: 'Two steps', steps: [say('First, take away what the short flume takes.'), say('Then, from what is left, take away what the middle flume takes.'), ask('How many units are left for the long flume?')] };
    case 'long_flume_groups':
      return { title: 'Equal groups', steps: [say('Lay short flumes end to end until they are as long as the long one.'), say('Each short flume holds the same amount. Add it once for each, or multiply.'), ask('How much does the long flume hold?')] };
    case 'middle_flume_third':
      return { title: 'A third of the water', steps: [say('A third means three equal parts.'), say('Share all the water into three equal parts, round and round.'), ask('How many units are in one part?')] };
    case 'middle_flume_fraction':
      return { title: 'Simplest form', steps: [say('Divide the top and the bottom by the same number. The fraction stays the same size.'), say('Choose the biggest number that goes into both.'), ask('What fraction do you get?')] };
    case 'flumes_ratio_share':
      return { title: 'Sharing in a ratio', steps: [say('Add the numbers in the ratio to find how many equal parts there are.'), say('Share the water into that many parts. That is the size of one part.'), ask('Each flume gets its ratio number of parts. How many units for each?')] };
    case 'count_hums':
      return { title: 'Counting the hums', steps: [say('Every jump on the line ends in one hum.'), say('Touch each jump once and say one number for it.'), ask('How many jumps? Each jump is one hum.')] };
    case 'next_hum':
      return { title: 'Counting on', steps: [say('Put your finger on the first hum.'), say('Count on one number for each beat the hum waits.'), ask('Which number do you stop on? That is the next hum.')] };
    case 'hum_every_other_chime':
      return { title: 'Every second chime', steps: [say('Point at the chimes in order, and skip every other one.'), say('The chimes you land on are the hums.'), ask('Where is the second one you land on?')] };
    case 'hums_on_board':
      return { title: 'How many jumps fit?', steps: [say('Cut the board into equal waits, one wait for each hum.'), say('Jump along the board, one wait at a time, until you reach the end.'), ask('How many jumps did you make?')] };
    case 'hum_meets_roots':
      return { title: 'Two lists', steps: [say('Write the beats the hum comes on, skip-counting by its wait.'), say('Under it, write the beats the roots creak on.'), ask('What is the first number in both lists?')] };
    case 'hum_and_chime_rule':
      return { title: 'Comparing two patterns', steps: [say('Line them up: the first chime with the first hum, the second chime with the second hum.'), say('Divide each hum beat by its chime beat.'), ask('What do you get each time? That is the rule.')] };
    case 'beats_per_hum':
      return { title: 'Beats for one hum', steps: [say('Share the beats equally between the hums.'), say('A rate per hum means divide by the number of hums.'), ask('How many beats for each hum?')] };
    case 'count_ring_cups':
      return { title: 'Counting the cups', steps: [say('Every jump on the line ends at one cup on the ring.'), say('Touch each jump once and say one number for it.'), ask('How many jumps? Each jump is one cup.')] };
    case 'cups_in_all':
      return { title: 'Adding three numbers', steps: [say('Add two of the numbers first. Choose two that are easy together.'), say('Then count on the third number.'), ask('How many cups in all? That is how much water the basin needs.')] };
    case 'cups_on_four_ring':
      return { title: 'Skip-counting', steps: [say('Each cup is the same number of beats after the last one.'), say('Skip-count, and put up one finger for each number you say. Stop at the last beat.'), ask('How many fingers are up? That is how many cups.')] };
    case 'cups_on_six_ring':
      return { title: 'How many jumps fit?', steps: [say('Cut the beats into equal waits, one wait for each cup.'), say('Jump along, one wait at a time, until you reach the last beat.'), ask('How many jumps did you make?')] };
    case 'water_for_stone':
      return { title: 'Divide, then add', steps: [say('For each ring, divide the beats by its wait. That is its cups.'), say('Each cup takes one unit. Add the cups of all three rings.'), ask('How many units must the basin hold?')] };
    case 'cups_on_each_ring':
      return { title: 'Three divisions', steps: [say('For each ring, ask how many of its waits fit into the beats.'), say('A ring with a longer wait has fewer cups.'), ask('How many cups does each ring have?')] };
    case 'ring_cups_ratio':
      return { title: 'Simplest form', steps: [say('A ratio keeps its order: the first ring first.'), say('Divide both numbers by the same number. The ratio stays the same.'), ask('What is the biggest number that goes into both? Divide by it, and write the ratio.')] };
    default:
      return null;
  }
}
