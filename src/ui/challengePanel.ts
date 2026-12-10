/**
 * The maths question panel (DOM, not canvas): prompt, a picture drawn from the
 * same representation data as the answer, one box per answer field, hints,
 * a worked solution, and "Use this plan". It never decides correctness: the
 * Game (and the pure challenge domain) does.
 */
import type { ChallengeView, Game } from '../app/game.ts';
import type { Readiness } from '../domain/learning/challenge.ts';
import type { Representation } from '../domain/learning/sliceVariants.ts';

export const READINESS_OPTIONS: readonly { id: Readiness; label: string; example: string }[] = [
  { id: 'counting', label: 'Counting things', example: 'like counting 12 planks' },
  { id: 'adding', label: 'Adding', example: 'like 6 + 6' },
  { id: 'multiplying', label: 'Groups and times', example: 'like 2 rows of 6' },
  { id: 'fractions_ratios', label: 'Fractions and sharing', example: 'like splitting 12 in a 1:2 ratio' },
  { id: 'unsure', label: 'Not sure yet', example: 'start gently and adjust as we go' },
];

/** Fill a radiogroup container with real radio inputs. */
export function renderReadinessOptions(host: HTMLElement, name: string, current: Readiness, onChange: (r: Readiness) => void): void {
  host.replaceChildren(
    ...READINESS_OPTIONS.map((o) => {
      const label = document.createElement('label');
      label.className = 'choice';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = name;
      input.value = o.id;
      input.checked = o.id === current;
      input.addEventListener('change', () => input.checked && onChange(o.id));
      const text = document.createElement('span');
      text.innerHTML = `<strong></strong><span class="small"></span>`;
      text.querySelector('strong')!.textContent = o.label;
      text.querySelector('.small')!.textContent = o.example;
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
    host.setAttribute('aria-label', `Deck tiles drawn in ${rep.rows} rows${opts.showGroups && rep.groupsOf ? `, coloured in equal groups` : ''}.`);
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
    words.push(`${rep.labels[i]} gets ${count} part${count === 1 ? '' : 's'}`);
  });
  host.append(pool, tape);
  host.setAttribute('aria-label', `${rep.total} energy units to share. ${words.join(', ')}. Every part is the same size.`);
}

export interface ChallengePanelDeps {
  game: Game;
  onClosed(): void;
  /** called after the plan is used and the story has moved on */
  onApplied(): void;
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
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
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
    this.renderAll(view, true);
    this.el.hidden = false;
    this.focusFirst(view);
    return true;
  }

  close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.deps.onClosed();
  }

  private view(): ChallengeView | null {
    return this.deps.game.challengeView();
  }

  private renderAll(v: ChallengeView, rebuildInputs: boolean): void {
    $('challenge-prompt').textContent = v.variant.prompt;
    renderPicture($('challenge-picture'), v.variant.representation, { showGroups: v.hints.length > 0 || v.ready, solved: v.ready });
    if (rebuildInputs) {
      const allWhole = v.variant.answer.every((a) => a.den === 1n);
      $('challenge-answers').replaceChildren(
        ...v.variant.fieldLabels.map((label, i) => {
          const wrap = document.createElement('label');
          wrap.className = 'answer';
          const span = document.createElement('span');
          span.textContent = label;
          const input = document.createElement('input');
          input.type = 'text';
          input.inputMode = allWhole ? 'numeric' : 'text';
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
    if (v.ready) $('btn-use-plan').focus({ preventScroll: true });
  }

  private hint(): void {
    this.deps.game.challengeHint(this.contextId);
    const v = this.view();
    if (v) this.renderAll(v, false);
  }

  private reveal(): void {
    this.deps.game.revealChallenge(this.contextId);
    const v = this.view();
    if (!v) return;
    this.lastFeedback = 'Here is how it works. Read it through, then use the plan.';
    $('challenge-feedback').dataset.tone = 'info';
    this.renderAll(v, false);
    $('btn-use-plan').focus({ preventScroll: true });
  }

  private switchQuestion(): void {
    const v = this.deps.game.switchChallenge(this.contextId);
    if (!v) return;
    this.lastFeedback = '';
    $('challenge-feedback').dataset.tone = 'info';
    this.renderAll(v, true);
    this.focusFirst(v);
  }

  private usePlan(): void {
    const token = this.deps.game.applyChallenge(this.contextId);
    if (!token) return;
    this.el.hidden = true;
    this.deps.say('Plan ready! It is in your journal.');
    this.deps.onApplied();
  }
}
