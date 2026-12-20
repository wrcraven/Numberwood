/**
 * The parent view (D95): a full page for grown-ups, opened from Settings.
 * Built fresh from the learning records each time it opens (nothing is
 * stored), shows no grade, and says plainly that it is an early, local,
 * unlocked estimate. "Save a copy" writes a file on this device; nothing is
 * sent anywhere.
 */
import type { LearningState, ResultType } from '../domain/learning/challenge.ts';
import { parentReport, type ParentReport, type SkillEvidence, type SkillStatus } from '../domain/learning/evidence.ts';

export interface ParentViewData {
  readonly learning: Pick<LearningState, 'attempts' | 'resolutions'>;
  readonly now: number;
  readonly skillLabel: (skillId: string) => string;
  readonly placeName: (contextId: string) => string;
  /** what the game said to the child after this slip, if it is a known one */
  readonly slipText: (skillId: string, tag: string, contextId: string) => string | null;
  readonly quests: { readonly done: number; readonly total: number; readonly chapters: number };
}

export const STATUS_TEXT: Readonly<Record<SkillStatus, { readonly label: string; readonly means: string }>> = {
  unassessed: { label: 'Not tried alone yet', means: 'Every try so far had a hint, an explainer or the answer shown first, so there is nothing to go on yet.' },
  emerging: { label: 'Just starting', means: 'Fewer than 4 first tries without help: too few to say much.' },
  developing: { label: 'Building', means: 'Fewer than 3 in 4 of the latest first tries were right.' },
  practising: { label: 'Practising', means: 'Most first tries are right, but not yet enough of them, over enough days and places, to call it secure.' },
  mastery_candidate: { label: 'Looks secure', means: '11 of the latest 12 first tries right, over 3 visits, 2 days and 3 places. A check a day or more later will tell.' },
  review_confirmed: { label: 'Held up after a break', means: 'It looked secure, and the latest try a day or more later was right too.' },
  revisit: { label: 'Worth revisiting', means: 'It looked secure, but the latest try a day or more later was not right. Nothing is taken away.' },
};

const RESULT_TEXT: Readonly<Record<ResultType, string>> = {
  independent: 'On their own',
  assisted: 'With help',
  revealed: 'Answer shown',
  abandoned: 'Put aside for later',
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
/** The family's local calendar day, so "days played" match their days. */
export const localDay = (at: number): string => {
  const d = new Date(at);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dateText = (at: number) => new Date(at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const timeText = (at: number) => new Date(at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** "today", "tomorrow", "in 3 days", or a date */
export function whenText(at: number, now: number): string {
  const days = Math.ceil((at - now) / 86_400_000);
  if (days <= 0) return 'now';
  if (days === 1) return 'tomorrow';
  if (days < 7) return `in ${days} days`;
  return `from ${dateText(at)}`;
}

function tile(value: string, label: string): HTMLElement {
  const t = el('div', 'pv-tile');
  t.append(el('b', undefined, value), el('span', undefined, label));
  return t;
}

function skillCard(s: SkillEvidence, d: ParentViewData): HTMLElement {
  const card = el('article', 'pv-skill');
  card.dataset.skill = s.skillId;
  card.dataset.status = s.status;
  const head = el('div', 'pv-skill-head');
  head.append(el('h4', undefined, d.skillLabel(s.skillId)), el('span', `pv-status pv-${s.status}`, STATUS_TEXT[s.status].label));
  card.append(head);
  const facts = el('dl', 'pv-facts');
  const fact = (k: string, v: string) => facts.append(el('dt', undefined, k), el('dd', undefined, v));
  fact('First try, no help', s.firstTryOf ? `${s.firstTryRight} of ${s.firstTryOf} right${s.sample > s.firstTryOf ? ' (latest 12)' : ''}` : 'none yet');
  const parts = [[s.independent, 'on their own'], [s.assisted, 'with help'], [s.revealed, 'answer shown']] as const;
  fact('Finished', s.finished ? `${s.finished} (${parts.filter(([k]) => k > 0).map(([k, t]) => `${k} ${t}`).join(', ')})` : 'none yet');
  if (s.setAside) fact('Put aside', String(s.setAside));
  fact('Last practised', s.lastAt ? dateText(s.lastAt) : '-');
  if (s.finished) fact('Good time for another go', whenText(s.reviewAt, d.now));
  fact('Came up at', s.contexts.map(d.placeName).join(', ') || 'not finished yet');
  card.append(facts);
  if (s.sample > 0 && s.sample < 4) card.append(el('p', 'pv-note', `An early guess from ${plural(s.sample, 'first try', 'first tries')}.`));
  if (s.slips.length) {
    const box = el('details', 'pv-slips');
    box.append(el('summary', undefined, `Slips seen (${s.slips.reduce((n, x) => n + x.count, 0)})`));
    const ul = el('ul');
    for (const x of s.slips) {
      const said = d.slipText(s.skillId, x.tag, x.contextId);
      const li = el('li');
      li.append(el('span', undefined, `${x.count}× at ${d.placeName(x.contextId)}. `), el('q', undefined, said ?? x.tag.replaceAll('_', ' ')));
      ul.append(li);
    }
    box.append(ul, el('p', 'pv-note', 'Quoted: what the game said to them after that answer.'));
    card.append(box);
  }
  return card;
}

/** Fill the view's body from the records. Returns the report it shows (for tests and "Save a copy"). */
export function renderParentView(root: HTMLElement, d: ParentViewData): ParentReport {
  const r = parentReport(d.learning, d.now, localDay);
  const body: HTMLElement[] = [];

  if (r.finished === 0 && r.skills.length === 0) {
    body.push(el('p', 'pv-empty', 'No number puzzles yet. They come up as the story goes on: the first is the deck plan at the stream crossing.'));
  } else {
    const tiles = el('div', 'pv-tiles');
    tiles.append(
      tile(String(r.finished), r.finished === 1 ? 'puzzle finished' : 'puzzles finished'),
      tile(String(r.independent), 'on their own'),
      tile(String(r.assisted + r.revealed), 'with help or answer shown'),
      tile(String(r.days), r.days === 1 ? 'day played' : 'days played'),
    );
    body.push(tiles);
    const since = r.firstAt === null || r.lastAt === null ? '' : dateText(r.firstAt) === dateText(r.lastAt) ? ` on ${dateText(r.lastAt)}` : ` from ${dateText(r.firstAt)} to ${dateText(r.lastAt)}`;
    body.push(el('p', 'pv-sub', `${plural(r.visits, 'visit')} with number puzzles${since}. Story: ${plural(d.quests.done, 'quest')} of ${d.quests.total} done${d.quests.chapters ? `, ${plural(d.quests.chapters, 'chapter')} complete` : ''}.`));

    // where they struggle, and what is due: the part a grown-up can act on
    const together = el('section', 'pv-together');
    together.append(el('h3', undefined, 'Worth doing together'));
    const ul = el('ul');
    for (const id of r.support) {
      const s = r.skills.find((x) => x.skillId === id)!;
      const slip = s.slips[0];
      const li = el('li');
      li.append(el('b', undefined, d.skillLabel(id)), el('span', undefined, `: needed help ${s.assisted + s.revealed} of ${s.finished} times.${slip ? ` After the most common slip the game said: “${d.slipText(id, slip.tag, slip.contextId) ?? slip.tag.replaceAll('_', ' ')}”` : ''}`));
      ul.append(li);
    }
    for (const id of r.due) {
      const li = el('li');
      li.append(el('b', undefined, d.skillLabel(id)), el('span', undefined, ': a good time for another go, to see if it has stuck.'));
      ul.append(li);
    }
    if (!ul.children.length) ul.append(el('li', undefined, 'Nothing stands out right now. Asking them to explain how they solved a puzzle is always worthwhile.'));
    together.append(ul);
    body.push(together);

    body.push(el('h3', undefined, 'Skills'));
    const list = el('div', 'pv-skills');
    list.append(...r.skills.map((s) => skillCard(s, d)));
    body.push(list);

    body.push(el('h3', undefined, 'Latest puzzles'));
    const recent = el('ol', 'pv-recent');
    for (const a of r.recent) {
      const li = el('li');
      li.dataset.result = a.result;
      li.append(el('span', 'pv-when', timeText(a.at)), el('span', 'pv-what', `${d.placeName(a.contextId)}: ${d.skillLabel(a.skillId)}`),
        el('span', `pv-result pv-r-${a.result}`, `${RESULT_TEXT[a.result]}${a.answers > 1 ? `, ${a.answers} answers` : ''}`));
      recent.append(li);
    }
    body.push(recent);
  }

  const key = el('details', 'pv-key');
  key.append(el('summary', undefined, 'How to read this'));
  const kl = el('dl');
  for (const s of Object.keys(STATUS_TEXT) as SkillStatus[]) kl.append(el('dt', undefined, STATUS_TEXT[s].label), el('dd', undefined, STATUS_TEXT[s].means));
  key.append(kl,
    el('p', undefined, '"First try, no help" counts only the first answer to each puzzle when no hint or explainer came before it. An answer that was shown never counts as knowing it.'),
    el('p', undefined, '"Good time for another go" is a suggestion: 1, 3, 7, 14 or 30 days after the last try, further out with each right first try in a row, and back to a day after one that needed help. Nothing is lost by waiting.'),
    el('p', undefined, 'The game is not a test, and these are early estimates from a few puzzles. Getting help never costs your child anything in the story: every starting point gets the same adventure and rewards.'));
  body.push(key);

  root.replaceChildren(...body);
  return r;
}

/** The file "Save a copy" writes: the report and the raw records it was built from. */
export function exportJson(d: ParentViewData, r: ParentReport): string {
  return JSON.stringify({
    about: 'Numberwood progress copy, made on this device. Early estimates from game puzzles, not a test result.',
    madeAt: new Date(d.now).toISOString(),
    summary: { visits: r.visits, days: r.days, finished: r.finished, independent: r.independent, assisted: r.assisted, revealed: r.revealed },
    skills: r.skills.map((s) => ({ skill: d.skillLabel(s.skillId), id: s.skillId, status: STATUS_TEXT[s.status].label, firstTryRight: s.firstTryRight, firstTryOf: s.firstTryOf, finished: s.finished, independent: s.independent, assisted: s.assisted, revealed: s.revealed, lastPractised: s.lastAt ? new Date(s.lastAt).toISOString() : null, places: s.contexts.map(d.placeName) })),
    records: { attempts: d.learning.attempts, resolutions: d.learning.resolutions },
  }, null, 2);
}
