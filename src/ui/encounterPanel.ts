/**
 * The encounter panel (D58): the old regulator's thump against the
 * explorer's steadiness and lantern, one turn at a time. The gauges show the
 * real state (steadiness, the lantern's energy, the regulator's store as the
 * marks of its dial, and the thump). The child picks a move, which shows (and
 * reads) what it does, then presses Go; a draw asks the dial question first.
 * A move the lantern cannot pay for says why and spends nothing. Nothing is
 * timed. "Start again" goes back to the start with the same numbers; "Leave
 * for now" keeps it just as it is.
 *
 * The panel never decides anything: every move goes through the game, which
 * checks it, takes the turn and saves it (the winning move pays the reward
 * in the same step).
 */
import type { EncounterMoveResult, EncounterView, Game } from '../app/game.ts';
import { drawKind, type EncounterText } from '../content/encounters.ts';
import { ACTION_TYPES, type ActionType, type EncounterDef } from '../domain/magic/encounter.ts';

export interface EncounterPanelDeps {
  game: Game;
  def: EncounterDef;
  text: EncounterText;
  /** read text aloud (no-op when read-aloud is off) */
  /** `asked`: the child tapped a speaker button (read even when automatic reading is off) */
  speakAll(texts: readonly string[], asked?: boolean): void;
  /** a short message in the corner */
  say(text: string): void;
  /** a draw was chosen: ask the dial question (the panel is hidden meanwhile; call back() when it closes) */
  openDraw(): void;
  /** a turn's pulse happened (shown on the regulator once) */
  thump(): void;
  /** the panel opened or changed shape (null: closed) */
  onLayout(card: DOMRect | null): void;
  /** the panel closed: left for now, or won */
  onClosed(won: boolean): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
};

export class EncounterPanel {
  readonly el = $('encounter');
  private selected: ActionType | null = null;
  /** what the last turn did (shown and read until the next one) */
  private said: string[] = [];
  private prompt = '';
  private won = false;
  private readonly moves = new Map<ActionType, HTMLButtonElement>();
  private readonly deps: EncounterPanelDeps;

  constructor(deps: EncounterPanelDeps) {
    this.deps = deps;
    const t = deps.text;
    $('encounter-title').textContent = t.title;
    const moves = $('encounter-moves');
    for (const a of ACTION_TYPES) {
      const b = el('button', 'move');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', 'false');
      b.dataset.move = a;
      b.append(el('span', 'move-name', t.name[a]), el('span', 'move-cost'));
      b.addEventListener('click', () => this.pick(a));
      this.moves.set(a, b);
      moves.append(b);
    }
    $('btn-encounter-go').addEventListener('click', () => this.go());
    $('btn-encounter-retry').addEventListener('click', () => this.retry());
    $('btn-encounter-leave').addEventListener('click', () => this.leave());
    $('btn-encounter-done').addEventListener('click', () => this.close());
    $('btn-encounter-read').addEventListener('click', () => this.deps.speakAll(this.shown(), true));
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (this.won) this.close();
        else this.leave();
        return;
      }
      // arrow keys move between the moves, like any group of radio buttons
      const i = ACTION_TYPES.findIndex((a) => this.moves.get(a) === document.activeElement);
      if (i >= 0 && ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const n = ACTION_TYPES.length;
        const next = ACTION_TYPES[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : n - 1)) % n]!;
        this.moves.get(next)?.focus();
        this.pick(next);
        return;
      }
      if (e.key !== 'Tab') return;
      const f = [...this.el.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('[hidden]') && !b.hidden);
      const first = f[0], last = f[f.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    window.addEventListener('resize', () => { if (this.open) this.deps.onLayout(this.el.getBoundingClientRect()); });
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** Open (or resume) the encounter. Returns false when there is none to play. */
  show(): boolean {
    const fresh = !this.deps.game.encounterView();
    const v = this.deps.game.openEncounter();
    if (!v) return false;
    this.won = false;
    this.selected = null;
    const t = this.deps.text;
    const started = fresh || (v.state.turn === 0 && v.attempt === 1);
    this.said = [started ? t.intro : t.resumed];
    this.prompt = t.choose;
    this.reveal(v);
    this.deps.speakAll([...this.said, this.prompt]);
    return true;
  }

  /** Back from the dial question: the draw it made (null: closed without one, the draw is still there to pick). */
  back(r: EncounterMoveResult | null): void {
    const v = this.deps.game.encounterView();
    if (r) return this.turnDone(r, v);
    if (!v) return;
    this.said = [];
    this.prompt = this.deps.text.choose;
    this.reveal(v);
    this.deps.speakAll([this.prompt]);
  }

  private reveal(v: EncounterView): void {
    this.render(v);
    this.el.hidden = false;
    this.deps.onLayout(this.el.getBoundingClientRect());
    const first = this.won ? $('btn-encounter-done') : v.stuck || v.state.outcome === 'lost' ? $('btn-encounter-retry') : this.moves.get(ACTION_TYPES[0]!);
    first?.focus({ preventScroll: true });
  }

  private close(): void {
    if (this.el.hidden) return;
    this.el.hidden = true;
    this.deps.onLayout(null);
    this.deps.onClosed(this.won);
  }

  /** Pick a move: what it does (or why it cannot be done now) is shown and read; nothing happens until Go. */
  private pick(a: ActionType): void {
    const v = this.deps.game.encounterView();
    if (!v || this.won) return;
    this.selected = a;
    const refusal = v.options[a];
    this.prompt = refusal && refusal !== 'not_active' ? this.refusalText(refusal, v) : this.deps.text.about[a];
    this.render(v);
    this.deps.speakAll([this.prompt]);
  }

  /** What the panel says now: the picked move (what it does, or why not), otherwise what the last turn did. */
  private shown(): string[] {
    return this.selected ? [this.prompt] : [...this.said, this.prompt].filter(Boolean);
  }

  private refusalText(r: Exclude<EncounterView['options'][ActionType], null>, v: EncounterView): string {
    const t = this.deps.text;
    if (r === 'not_active') return t.choose;
    const why = t.refused[r];
    return r === 'not_enough_energy' && v.options.calibrate === null ? `${why} ${t.tryDrawing}` : why;
  }

  private go(): void {
    const v = this.deps.game.encounterView();
    if (!v || this.won) return;
    const a = this.selected;
    if (!a) {
      this.prompt = this.deps.text.choose;
      this.render(v);
      this.deps.speakAll([this.prompt]);
      return;
    }
    const refusal = v.options[a];
    if (refusal) {
      // nothing is spent and no turn passes
      this.prompt = this.refusalText(refusal, v);
      this.render(v);
      this.deps.speakAll([this.prompt]);
      return;
    }
    if (a === 'calibrate') {
      this.el.hidden = true;
      this.deps.openDraw();
      return;
    }
    const r = this.deps.game.encounterMove(a);
    if (r) this.turnDone(r, this.deps.game.encounterView());
  }

  /** One turn taken (or refused after all): say what happened, show the new state. */
  private turnDone(r: EncounterMoveResult, v: EncounterView | null): void {
    const t = this.deps.text;
    this.selected = null;
    if (r.kind === 'refused') {
      if (!v) return;
      this.said = [];
      this.prompt = r.reason === 'challenge_unresolved' || r.reason === 'no_transfer_possible' ? t.choose : this.refusalText(r.reason, v);
      this.reveal(v);
      this.deps.speakAll([this.prompt]);
      return;
    }
    const rep = r.report;
    const did = rep.action === 'calibrate' ? t.drew[drawKind(this.deps.def, rep.transferred, rep.before.reservoir)] : t.did[rep.action];
    const after = rep.after.outcome === 'won' ? t.won : rep.pulse === 'shielded' ? t.pulseShielded : rep.pulse === 'hit' ? t.pulseHit : '';
    const end = rep.after.outcome === 'lost' ? t.lost : rep.stuck ? t.stuck : '';
    this.said = [did, after, end].filter(Boolean);
    if (rep.pulse !== 'none') this.deps.thump();
    if (rep.after.outcome === 'won') {
      // the win and its reward are already saved, in the same step as the move
      this.won = true;
      this.prompt = '';
      this.renderWon(rep.after);
      this.el.hidden = false;
      this.deps.onLayout(this.el.getBoundingClientRect());
      $('btn-encounter-done').focus({ preventScroll: true });
    } else if (v) {
      this.prompt = '';
      this.reveal(v);
    }
    this.deps.speakAll(this.said);
  }

  private retry(): void {
    const v = this.deps.game.retryEncounter();
    if (!v) return;
    this.selected = null;
    this.said = [this.deps.text.retried];
    this.prompt = this.deps.text.choose;
    this.reveal(v);
    this.deps.speakAll([...this.said, this.prompt]);
  }

  private leave(): void {
    if (this.won) return this.close();
    this.deps.say(this.deps.text.left);
    this.deps.speakAll([this.deps.text.left]);
    this.close();
  }

  // ---------------------------------------------------------------- drawing

  private render(v: EncounterView): void {
    this.gauges(v.state, v);
    const over = v.state.outcome === 'lost' || v.stuck;
    for (const a of ACTION_TYPES) {
      const b = this.moves.get(a)!;
      b.setAttribute('aria-checked', String(this.selected === a));
      b.tabIndex = this.selected === a || (!this.selected && a === ACTION_TYPES[0]) ? 0 : -1;
      b.dataset.refused = String(v.options[a] !== null);
      const cost = b.querySelector('.move-cost')!;
      const r = v.rules;
      cost.textContent = a === 'calibrate' ? `+${v.drawNow} energy` : `${a === 'stabilize' ? r.stabilizeCost : a === 'protect' ? r.protectCost : r.restoreCost} energy`;
    }
    $('encounter-moves').hidden = over;
    $('btn-encounter-go').hidden = over;
    $('btn-encounter-retry').hidden = false;
    $('btn-encounter-retry').classList.toggle('primary', over);
    $('btn-encounter-leave').hidden = false;
    $('btn-encounter-done').hidden = true;
    $('encounter-say').textContent = this.shown().join(' ');
    $('encounter-say').dataset.tone = this.selected && v.options[this.selected] ? 'warn' : 'info';
  }

  private renderWon(s: EncounterView['state']): void {
    const view = { rules: this.deps.def.rules, start: this.deps.def.start };
    this.gauges(s, view);
    $('encounter-moves').hidden = true;
    $('btn-encounter-go').hidden = true;
    $('btn-encounter-retry').hidden = true;
    $('btn-encounter-leave').hidden = true;
    $('btn-encounter-done').hidden = false;
    $('encounter-say').textContent = this.said.join(' ');
    $('encounter-say').dataset.tone = 'info';
  }

  private gauges(s: EncounterView['state'], v: Pick<EncounterView, 'rules' | 'start'>): void {
    const r = v.rules;
    const bar = $('gauge-vitality');
    bar.style.setProperty('--fill', String(s.vitality / r.maxVitality));
    bar.setAttribute('aria-label', `Steadiness: ${s.vitality} of ${r.maxVitality}`);
    $('gauge-vitality-n').textContent = String(s.vitality);
    pips($('gauge-energy'), r.maxEnergy, s.energy, r.maxEnergy, `Your lantern: ${s.energy} of ${r.maxEnergy} energy`);
    $('gauge-energy-n').textContent = String(s.energy);
    // the store empties from its first section, like the dial (the pointer passes the drawn marks first)
    pips($('gauge-store'), v.start.reservoir, s.reservoir, r.calibrateMaxTransfer, `The regulator's store: ${s.reservoir} energy`, true);
    $('gauge-store-n').textContent = String(s.reservoir);
    pips($('gauge-thump'), v.start.disturbance, s.disturbance, v.start.disturbance, `Thump: ${s.disturbance}. Bring it down to 0.`);
    $('gauge-thump-n').textContent = String(s.disturbance);
  }
}

/** A row of pips, `on` of them lit, in groups (the store's groups are the dial's sections). */
function pips(host: HTMLElement, total: number, on: number, group: number, label: string, emptyFirst = false): void {
  host.setAttribute('aria-label', label);
  const groups: HTMLElement[] = [];
  for (let g = 0; g < Math.ceil(total / group); g++) {
    const box = el('span', total > group ? 'pip-group' : 'pip-group plain');
    for (let i = g * group; i < Math.min(total, (g + 1) * group); i++) box.append(el('span', (emptyFirst ? i >= total - on : i < on) ? 'pip on' : 'pip'));
    groups.push(box);
  }
  host.replaceChildren(...groups);
}
