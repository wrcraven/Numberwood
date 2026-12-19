/**
 * The maths question panel (DOM, not canvas): prompt, a picture drawn from the
 * same representation data as the answer, one box per answer field, hints,
 * a worked solution, and "Use this plan". It never decides correctness: the
 * Game (and the pure challenge domain) does.
 */
import type { ChallengeView, Game } from '../app/game.ts';
import type { Grade } from '../domain/learning/challenge.ts';
import type { Representation } from '../domain/learning/sliceVariants.ts';
import { explainerFor } from '../domain/learning/explainer.ts';
import { buildNumberLine } from './numberLine.ts';
import type { ExplainerView } from './explainerView.ts';

export type GradeChoice = Grade | 'unsure';

export const GRADE_OPTIONS: readonly { id: GradeChoice; label: string }[] = [
  { id: 'K', label: 'Kindergarten' },
  { id: '1', label: 'Grade 1' },
  { id: '2', label: 'Grade 2' },
  { id: '3', label: 'Grade 3' },
  { id: '4', label: 'Grade 4' },
  { id: '5', label: 'Grade 5' },
  { id: '6', label: 'Grade 6' },
  { id: 'unsure', label: 'Not sure, or skip' },
];

/** Fill a radiogroup container with real radio inputs, one per grade. */
export function renderGradeOptions(host: HTMLElement, name: string, current: GradeChoice, onChange: (g: GradeChoice) => void): void {
  host.replaceChildren(
    ...GRADE_OPTIONS.map((o) => {
      const label = document.createElement('label');
      label.className = 'choice';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = name;
      input.value = o.id;
      input.checked = o.id === current;
      input.addEventListener('change', () => input.checked && onChange(o.id));
      const text = document.createElement('strong');
      text.textContent = o.label;
      label.append(input, text);
      return label;
    }),
  );
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * Draw the representation. Answers are not printed: an array shows its tiles
 * (grouping appears once the child asks for help or the plan is done), and a
 * share diagram shows the parts as empty boxes until the plan is done.
 */
export function renderPicture(host: HTMLElement, rep: Representation, opts: { showGroups: boolean; solved: boolean }): void {
  host.replaceChildren();
  host.dataset.kind = rep.kind;
  host.dataset.look = rep.things.look;
  const t = rep.things;
  if (rep.kind === 'array') {
    const grid = document.createElement('div');
    grid.className = 'tiles';
    grid.style.setProperty('--cols', String(rep.cols));
    for (let r = 0; r < rep.rows; r++)
      for (let c = 0; c < rep.cols; c++) {
        const t = document.createElement('span');
        t.className = 'tile';
        const index = r * rep.cols + c;
        if (opts.showGroups && rep.groupsOf) t.dataset.group = String(Math.floor(index / rep.groupsOf) % 3);
        grid.append(t);
      }
    host.append(grid);
    host.setAttribute('aria-label', `${t.all[0]!.toUpperCase()}${t.all.slice(1)} drawn in ${rep.rows} ${rep.rows === 1 ? t.group : t.groups}${opts.showGroups && rep.groupsOf ? `, coloured in equal groups` : ''}.`);
    return;
  }
  if (rep.kind === 'line') {
    const svg = buildNumberLine(rep, { shown: opts.solved ? rep.jumps : 1, lit: opts.showGroups || opts.solved });
    host.append(svg);
    host.setAttribute('aria-label', svg.getAttribute('aria-label') ?? '');
    return;
  }
  const unit = rep.parts.reduce((a, b) => gcd(a, b));
  const pool = document.createElement('div');
  pool.className = 'pool';
  for (let i = 0; i < rep.total; i++) {
    const d = document.createElement('span');
    d.className = 'dot';
    pool.append(d);
  }
  const tape = document.createElement('div');
  tape.className = 'tape';
  const words: string[] = [];
  rep.parts.forEach((amount, i) => {
    const count = amount / unit;
    const row = document.createElement('div');
    row.className = 'tape-row';
    const name = document.createElement('span');
    name.className = 'tape-label';
    name.textContent = rep.labels[i] ?? '';
    row.append(name);
    for (let k = 0; k < count; k++) {
      const box = document.createElement('span');
      box.className = 'part';
      box.textContent = opts.solved ? String(unit) : '?';
      row.append(box);
    }
    tape.append(row);
    const label = rep.labels[i] ?? '';
    words.push(`${/^\d+$/.test(label) ? `${t.group} ${label}` : label} gets ${count} part${count === 1 ? '' : 's'}`);
  });
  host.append(pool, tape);
  host.setAttribute('aria-label', `${rep.total} ${t.all} to share. ${words.join(', ')}. Every part is the same size.`);
}

export interface ChallengePanelDeps {
  game: Game;
  /** read text aloud (no-op when read-aloud is off) */
  speak(text: string): void;
  /** read several lines in turn */
  /** `asked`: the child tapped a speaker button (read even when automatic reading is off) */
  speakAll(texts: readonly string[], asked?: boolean): void;
  explainer: ExplainerView;
  onClosed(): void;
  /** called after the plan is used and the story has moved on */
  onApplied(): void;
  /** a draw's dial question is answered (or shown): take the draw (the panel has closed) */
  onDraw(): void;
  say(text: string, tone?: 'info' | 'warn'): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export class ChallengePanel {
  readonly el = $('challenge');
  private contextId = '';
  private lastFeedback = '';

  private readonly deps: ChallengePanelDeps;

  constructor(deps: ChallengePanelDeps) {
    this.deps = deps;
    $('challenge-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.check();
    });
    $('btn-hint').addEventListener('click', () => this.hint());
    $('btn-reveal').addEventListener('click', () => this.reveal());
    $('btn-use-plan').addEventListener('click', () => this.usePlan());
    $('btn-switch').addEventListener('click', () => this.switchQuestion());
    $('btn-challenge-close').addEventListener('click', () => this.close());
    $('btn-explain').addEventListener('click', () => this.explain());
    $('btn-read').addEventListener('click', () => {
      const v = this.view();
      if (v) this.deps.speakAll([v.variant.prompt, ...v.hints.slice(-1)], true);
    });
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (this.deps.explainer.open) this.deps.explainer.close();
        else this.close();
        return;
      }
      if (e.key !== 'Tab') return;
      const f = [...this.el.querySelectorAll<HTMLElement>('input, button')].filter((b) => !b.closest('[hidden]'));
      const first = f[0], last = f[f.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** Open (or resume) the question for a context. Returns false when there is nothing to ask. */
  show(contextId: string): boolean {
    const view = this.deps.game.openChallenge(contextId);
    if (!view) return false;
    this.contextId = contextId;
    this.lastFeedback = '';
    $('btn-use-plan').textContent = this.isDraw() ? 'Turn the dial' : 'Use this plan';
    this.renderAll(view, true);
    this.el.hidden = false;
    this.focusFirst(view);
    this.deps.speak(view.variant.prompt);
    return true;
  }

  close(): void {
    if (this.el.hidden) return;
    if (this.deps.explainer.open) this.deps.explainer.close();
    this.el.hidden = true;
    this.deps.onClosed();
  }

  private view(): ChallengeView | null {
    return this.deps.game.challengeView();
  }

  private renderAll(v: ChallengeView, rebuildInputs: boolean): void {
    $('challenge-title').textContent = v.title;
    $('challenge-prompt').textContent = v.variant.prompt;
    renderPicture($('challenge-picture'), v.variant.representation, { showGroups: v.hints.length > 0 || v.ready, solved: v.ready });
    if (rebuildInputs) {
      $('challenge-answers').replaceChildren(
        ...v.variant.fieldLabels.map((label, i) => {
          const wrap = document.createElement('label');
          wrap.className = 'answer';
          const span = document.createElement('span');
          span.textContent = label;
          const input = document.createElement('input');
          input.type = 'text';
          // a fraction needs the slash key, so only whole-number boxes get the number pad
          const whole = v.variant.answer[i]?.den === 1n;
          input.inputMode = whole ? 'numeric' : 'text';
          if (!whole) input.placeholder = 'like 2/5';
          input.maxLength = 24;
          input.dataset.field = String(i);
          input.setAttribute('aria-describedby', 'challenge-feedback');
          wrap.append(span, input);
          return wrap;
        }),
      );
    }
    for (const input of $('challenge-answers').querySelectorAll('input')) input.readOnly = v.ready;
    const hints = $('challenge-hints');
    hints.replaceChildren(...v.hints.map((h) => Object.assign(document.createElement('li'), { textContent: h })));
    const worked = $('challenge-worked');
    worked.hidden = !v.worked;
    worked.textContent = v.worked ?? '';
    $('challenge-feedback').textContent = this.lastFeedback;
    $('btn-check').hidden = v.ready;
    $('btn-use-plan').hidden = !v.ready;
    $('btn-hint').hidden = v.ready || v.hints.length >= v.variant.hints.length;
    $('btn-reveal').hidden = v.ready || !v.canReveal;
    $('btn-switch').hidden = v.ready;
    $('btn-explain').hidden = v.ready || v.pending.attempts < 1 || !explainerFor(v.variant);
  }

  /** Play the animated explainer for the current question (it never states the answer). */
  explain(): void {
    const v = this.view();
    const e = v ? explainerFor(v.variant) : null;
    if (!v || !e) return;
    this.deps.game.explained(this.contextId);
    void this.deps.explainer.play(e, v.variant.representation);
  }

  private focusFirst(v: ChallengeView): void {
    const target = v.ready ? $('btn-use-plan') : this.el.querySelector<HTMLInputElement>('input[data-field]');
    target?.focus({ preventScroll: true });
  }

  private check(): void {
    const inputs = [...this.el.querySelectorAll<HTMLInputElement>('input[data-field]')].map((i) => i.value);
    const fb = this.deps.game.submitChallenge(this.contextId, inputs);
    const v = this.view();
    if (!fb || !v) return;
    this.lastFeedback = fb.text;
    $('challenge-feedback').dataset.tone = fb.tone;
    this.renderAll(v, false);
    this.deps.speak(fb.text);
    if (v.ready) $('btn-use-plan').focus({ preventScroll: true });
    // two or more wrong answers: show how it works, right away, in this exact question
    else if (fb.tone === 'try_again' && v.pending.attempts >= 2 && !v.pending.explained) this.explain();
  }

  private hint(): void {
    const h = this.deps.game.challengeHint(this.contextId);
    const v = this.view();
    if (v) this.renderAll(v, false);
    if (h) this.deps.speak(h);
  }

  private reveal(): void {
    this.deps.game.revealChallenge(this.contextId);
    const v = this.view();
    if (!v) return;
    this.lastFeedback = this.isDraw() ? 'Here is how it works. Read it through, then turn the dial.' : 'Here is how it works. Read it through, then use the plan.';
    $('challenge-feedback').dataset.tone = 'info';
    this.renderAll(v, false);
    if (v.worked) this.deps.speak(v.worked);
    $('btn-use-plan').focus({ preventScroll: true });
  }

  private switchQuestion(): void {
    const v = this.deps.game.switchChallenge(this.contextId);
    if (!v) return;
    this.lastFeedback = '';
    $('challenge-feedback').dataset.tone = 'info';
    this.renderAll(v, true);
    this.focusFirst(v);
    this.deps.speak(v.variant.prompt);
  }

  private isDraw(): boolean {
    return this.deps.game.challengeIsDraw(this.contextId);
  }

  private usePlan(): void {
    if (this.isDraw()) {
      // the encounter takes the draw (its question is resolved and used in the same step)
      if (this.deps.explainer.open) this.deps.explainer.close();
      this.el.hidden = true;
      this.deps.onDraw();
      return;
    }
    const token = this.deps.game.applyChallenge(this.contextId);
    if (!token) return;
    this.el.hidden = true;
    this.deps.say('Plan ready! It is in your journal.');
    this.deps.onApplied();
  }
}
