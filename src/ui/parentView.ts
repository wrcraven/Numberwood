/**
 * The parent view (D95): a full page for grown-ups, opened from Settings.
 * Built fresh from the learning records each time it opens (nothing is
 * stored), shows no grade, and says plainly that it is an early, local,
 * unlocked estimate. "Save a copy" writes a file on this device; nothing is
 * sent anywhere.
 */
import type { LearningState, ResultType } from '../domain/learning/challenge.ts';
import { parentReport, type ParentReport, type SkillEvidence, type SkillStatus, type ToSecure } from '../domain/learning/evidence.ts';
import { PRAISE, type SkillGuide } from '../content/parentGuide.ts';

export interface ParentViewData {
  readonly learning: Pick<LearningState, 'attempts' | 'resolutions'>;
  readonly now: number;
  readonly skillLabel: (skillId: string) => string;
  readonly placeName: (contextId: string) => string;
  /** what the game said to the child after this slip, if it is a known one */
  readonly slipText: (skillId: string, tag: string, contextId: string) => string | null;
  readonly quests: { readonly done: number; readonly total: number; readonly chapters: number };
  /** the everyday idea and question for a skill, if there is one */
  readonly guide: (skillId: string) => SkillGuide | null;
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

/** "4 more first tries, on another day, in 1 more place" */
export function toSecureText(t: ToSecure): string {
  const parts: string[] = [];
  if (t.rightTries) parts.push(plural(t.rightTries, 'more right first try', 'more right first tries'));
  if (t.visits) parts.push(`over ${plural(t.visits, 'more visit')}`);
  if (t.days) parts.push(t.days === 1 ? 'on another day' : `on ${t.days} more days`);
  if (t.places) parts.push(`in ${plural(t.places, 'more place')} in the woods (they come with the story)`);
  return parts.length ? parts.join(', ') : 'no slip made twice among the latest 12';
}

function chip(s: SkillStatus): HTMLElement {
  return el('span', `pv-status pv-${s}`, STATUS_TEXT[s].label);
}

function skillCard(s: SkillEvidence, d: ParentViewData): HTMLElement {
  const card = el('details', 'pv-skill');
  card.dataset.skill = s.skillId;
  card.dataset.status = s.status;
  const head = el('summary', 'pv-skill-head');
  const title = el('span', 'pv-skill-title');
  title.append(el('h4', undefined, d.skillLabel(s.skillId)),
    el('span', 'pv-skill-line', s.firstTryOf ? `First try, no help: ${s.firstTryRight} of ${s.firstTryOf} right` : `Finished ${s.finished}, none alone yet`));
  head.append(title, chip(s.status));
  card.append(head);
  const g = d.guide(s.skillId);
  if (g) card.append(el('p', 'pv-means', g.means));
  const facts = el('dl', 'pv-facts');
  const fact = (k: string, v: string) => facts.append(el('dt', undefined, k), el('dd', undefined, v));
  if (s.sample > s.firstTryOf) fact('First try, no help', `${s.firstTryRight} of the latest ${s.firstTryOf} right (${s.sample} in all)`);
  const parts = [[s.independent, 'on their own'], [s.assisted, 'with help'], [s.revealed, 'answer shown']] as const;
  fact('Finished', s.finished ? `${s.finished} (${parts.filter(([k]) => k > 0).map(([k, t]) => `${k} ${t}`).join(', ')})` : 'none yet');
  if (s.setAside) fact('Put aside', String(s.setAside));
  fact('Last practised', s.lastAt ? dateText(s.lastAt) : '-');
  if (s.finished) fact('Good time for another go', whenText(s.reviewAt, d.now));
  fact('Came up at', s.contexts.map(d.placeName).join(', ') || 'not finished yet');
  card.append(facts);
  if (s.toSecure) card.append(el('p', 'pv-steps', `To look secure: ${toSecureText(s.toSecure)}.`));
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

/** Up to 3 skills to try together: needing support first, then due another go, then the newest. */
export function pickTogether(r: ParentReport): string[] {
  const out: string[] = [];
  for (const id of [...r.support, ...r.due, ...r.skills.map((s) => s.skillId)]) if (!out.includes(id) && out.length < 3) out.push(id);
  return out;
}

function togetherItem(id: string, r: ParentReport, d: ParentViewData): HTMLElement {
  const s = r.skills.find((x) => x.skillId === id)!;
  const g = d.guide(id);
  const item = el('article', 'pv-idea');
  item.dataset.skill = id;
  const head = el('div', 'pv-skill-head');
  head.append(el('h4', undefined, d.skillLabel(id)), chip(s.status));
  item.append(head);
  const why = r.support.includes(id) ? `It needed help ${s.assisted + s.revealed} of ${s.finished} times so far.`
    : r.due.includes(id) ? 'A good time for another go, to see if it has stuck.'
      : r.strengths.includes(id) ? 'Going well. Ask them to teach it to you: explaining it makes it stick.'
        : 'Something they have been practising lately.';
  item.append(el('p', 'pv-why', why));
  if (s.contexts.length) item.append(el('p', 'pv-where', `In the game: ${s.contexts.map(d.placeName).join(', ')}. Ask them to show you.`));
  const slip = s.slips[0];
  if (slip) {
    const p = el('p', 'pv-slip');
    p.append(el('span', undefined, 'A slip they made: '), el('q', undefined, d.slipText(id, slip.tag, slip.contextId) ?? slip.tag.replaceAll('_', ' ')));
    item.append(p);
  }
  if (g) {
    const tryP = el('p', 'pv-try');
    tryP.append(el('b', undefined, 'Try: '), el('span', undefined, g.tryThis));
    const askP = el('p', 'pv-ask');
    askP.append(el('b', undefined, 'Ask: '), el('span', undefined, `"${g.ask}"`));
    item.append(tryP, askP);
  }
  return item;
}

function headline(r: ParentReport, d: ParentViewData): string {
  const w = r.week;
  const first = w.finished
    ? `In the last 7 days: ${plural(w.finished, 'puzzle')} over ${plural(w.visits, 'visit')}.`
    : 'No puzzles in the last 7 days. That is fine: nothing is lost by a break.';
  const going = r.strengths.slice(0, 2).map((id) => d.skillLabel(id));
  const growing = r.support.slice(0, 2).map((id) => d.skillLabel(id));
  return [first, going.length ? `Going well: ${going.join(', ')}.` : '', growing.length ? `Still growing: ${growing.join(', ')}.` : ''].filter(Boolean).join(' ');
}

function moments(r: ParentReport, d: ParentViewData): HTMLElement | null {
  const w = r.week;
  const ul = el('ul');
  const add = (text: string, say: string) => {
    const li = el('li');
    li.append(el('span', undefined, `${text} `), el('span', 'pv-say', `Try saying: ${say}`));
    ul.append(li);
  };
  if (w.persisted) add(`Kept going after a wrong answer and solved it: ${plural(w.persisted, 'time')}.`, PRAISE.persisted);
  if (w.hintThenSolved) add(`Used a hint and then solved it: ${plural(w.hintThenSolved, 'time')}.`, PRAISE.hintThenSolved);
  if (w.newSkills.length) add(`Had a first go at ${w.newSkills.map((id) => d.skillLabel(id)).join('; ')}.`, PRAISE.newSkill);
  if (!ul.children.length) return null;
  const box = el('section', 'pv-moments');
  box.append(el('h3', undefined, 'Worth noticing this week'), ul,
    el('p', 'pv-note', 'Praising what they did (trying, choosing a way, sticking with it) helps more than "you\'re so smart".'));
  return box;
}

function helpTips(): HTMLElement {
  const box = el('details', 'pv-help');
  box.append(el('summary', undefined, 'If maths isn\'t your favourite: how to help'));
  const ul = el('ul');
  for (const t of [
    'You don\'t need to teach it. Asking "How did you do that?" and listening helps more than explaining.',
    'Keep it short and light: five minutes with things at home is plenty. Stop while it is still fun.',
    'Mistakes are part of it. The game never takes anything away for a wrong answer or a hint.',
    'Praise the how: "You tried another way" rather than "You\'re a natural".',
    'Try not to say "I\'m not a maths person". Children pick up how grown-ups feel about maths.',
  ]) ul.append(el('li', undefined, t));
  box.append(ul, el('p', 'pv-note', 'Based on studies of parents helping with maths at home (Maloney et al. 2015; Berkowitz et al. 2015; Gunderson et al. 2013).'));
  return box;
}

/** Fill the view's body from the records. Returns the report it shows (for tests and "Save a copy"). */
export function renderParentView(root: HTMLElement, d: ParentViewData): ParentReport {
  const r = parentReport(d.learning, d.now, localDay);
  const body: HTMLElement[] = [];

  if (r.finished === 0 && r.skills.length === 0) {
    body.push(el('p', 'pv-empty', 'No number puzzles yet. They come up as the story goes on: the first is the deck plan at the stream crossing.'));
    body.push(helpTips());
  } else {
    const glance = el('section', 'pv-glance');
    glance.append(el('p', 'pv-headline', headline(r, d)));
    const tiles = el('div', 'pv-tiles');
    tiles.append(
      tile(String(r.finished), r.finished === 1 ? 'puzzle finished' : 'puzzles finished'),
      tile(String(r.independent), 'on their own'),
      tile(String(r.assisted + r.revealed), 'with help or answer shown'),
      tile(String(r.days), r.days === 1 ? 'day played' : 'days played'),
    );
    glance.append(tiles);
    const since = r.firstAt === null || r.lastAt === null ? '' : dateText(r.firstAt) === dateText(r.lastAt) ? ` on ${dateText(r.lastAt)}` : ` from ${dateText(r.firstAt)} to ${dateText(r.lastAt)}`;
    glance.append(el('p', 'pv-sub', `All time: ${plural(r.visits, 'visit')} with number puzzles${since}. Story: ${plural(d.quests.done, 'quest')} of ${d.quests.total} done${d.quests.chapters ? `, ${plural(d.quests.chapters, 'chapter')} complete` : ''}.`));
    body.push(glance);

    const m = moments(r, d);
    if (m) body.push(m);

    const together = el('section', 'pv-together');
    together.append(el('h3', undefined, 'Try together this week'),
      el('p', 'pv-note', 'Pick one. Five minutes is plenty: ask, listen, and let them show you.'));
    const ideas = el('div', 'pv-ideas');
    ideas.append(...pickTogether(r).map((id) => togetherItem(id, r, d)));
    together.append(ideas);
    body.push(together, helpTips());

    body.push(el('h3', undefined, 'Every skill so far'), el('p', 'pv-note', 'Tap a skill for the details.'));
    const list = el('div', 'pv-skills');
    list.append(...r.skills.map((s) => skillCard(s, d)));
    body.push(list);

    const recentBox = el('details', 'pv-recent-box');
    recentBox.append(el('summary', undefined, `Latest puzzles (${r.recent.length})`));
    const recent = el('ol', 'pv-recent');
    for (const a of r.recent) {
      const li = el('li');
      li.dataset.result = a.result;
      li.append(el('span', 'pv-when', timeText(a.at)), el('span', 'pv-what', `${d.placeName(a.contextId)}: ${d.skillLabel(a.skillId)}`),
        el('span', `pv-result pv-r-${a.result}`, `${RESULT_TEXT[a.result]}${a.answers > 1 ? `, ${a.answers} answers` : ''}`));
      recent.append(li);
    }
    recentBox.append(recent);
    body.push(recentBox);
  }

  const key = el('details', 'pv-key');
  key.append(el('summary', undefined, 'How to read this'));
  const kl = el('dl');
  for (const s of Object.keys(STATUS_TEXT) as SkillStatus[]) kl.append(el('dt', undefined, STATUS_TEXT[s].label), el('dd', undefined, STATUS_TEXT[s].means));
  key.append(kl,
    el('p', undefined, '"First try, no help" counts only the first answer to each puzzle when no hint or explainer came before it. An answer that was shown never counts as knowing it.'),
    el('p', undefined, '"Good time for another go" is a suggestion: 1, 3, 7, 14 or 30 days after the last try, further out with each right first try in a row, and back to a day after one that needed help. Nothing is lost by waiting.'),
    el('p', undefined, 'The game is not a test, and these are early estimates from a few puzzles. Getting help never costs your child anything in the story: every starting point gets the same adventure and rewards.'));
  body.push(key, el('p', 'pv-note pv-child', 'Your child can open this page too. It shows only what happened in their own puzzles, so it can be something you look at together.'));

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
