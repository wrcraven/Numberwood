/**
 * The tank's gates (DOM, not canvas): the child sets how many units each gate
 * lets through, sees the tank go down as units are given to troughs (nothing
 * is made up or lost), then opens the gates. Each trough shows a slot for
 * every unit it holds, so one that would get too much visibly overflows. It
 * never decides whether the share works: the Game (and the flow model) does.
 */
import type { Game, OpenGatesResult } from '../app/game.ts';
import { GATE_SETS, type GateSetDef } from '../content/devices.ts';

/** the gardens behind the troughs, west to east (the same order as the gates) */
export const GARDENS: readonly { readonly name: string; readonly icon: string }[] = GATE_SETS[0]!.branches;

export interface WaterPanelDeps {
  game: Game;
  /** read text aloud (no-op when read-aloud is off) */
  speak(text: string): void;
  /** `asked`: the child tapped a speaker button (read even when automatic reading is off) */
  speakAll(texts: readonly string[], asked?: boolean): void;
  reducedMotion(): boolean;
  onClosed(): void;
  /** the gates opened with a share that works: the tank's lines, and the reward */
  onShared(r: Extract<OpenGatesResult, { kind: 'shared' }>): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const units = (n: number) => `${n} unit${n === 1 ? '' : 's'}`;

export class WaterPanel {
  readonly el = $('water');
  private readonly deps: WaterPanelDeps;
  /** a "show me" deal in progress (the buttons wait while it plays) */
  private dealing = false;
  private run = 0;

  constructor(deps: WaterPanelDeps) {
    this.deps = deps;
    $('btn-water-open').addEventListener('click', () => this.openGates());
    $('btn-water-deal').addEventListener('click', () => void this.deal());
    $('btn-water-close').addEventListener('click', () => this.close());
    $('btn-water-read').addEventListener('click', () => this.deps.speakAll([this.set.text.intro, this.set.plan, ...($('water-feedback').textContent ? [$('water-feedback').textContent!] : [])], true));
    this.el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      }
      if (e.key !== 'Tab') return;
      const f = [...this.el.querySelectorAll<HTMLElement>('button')].filter((b) => !b.closest('[hidden]') && !b.hidden);
      const first = f[0], last = f[f.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  /** The set of gates being shown (the tank's, the orchard sluice's). */
  private get set(): GateSetDef {
    return this.deps.game.activeGates() ?? GATE_SETS[0]!;
  }

  /** One row for each gate of the set (rebuilt when a different set opens). */
  private buildRows(g: GateSetDef): void {
    const rows = $('water-gates');
    if (rows.dataset.set === g.device.id) return;
    rows.dataset.set = g.device.id;
    // more than four gates: short landscape phones put the gates in a column of their own (styles.css)
    $('water').dataset.many = String(g.branches.length > 4);
    rows.setAttribute('aria-label', `One gate for each ${g.branch}`);
    rows.replaceChildren(
      ...g.branches.map((b, i) => {
        const row = document.createElement('div');
        row.className = 'gate-row';
        row.dataset.gate = String(i);
        const name = document.createElement('span');
        name.className = 'gate-name';
        const icon = Object.assign(document.createElement('span'), { textContent: b.icon });
        icon.setAttribute('aria-hidden', 'true');
        name.append(icon, ` ${b.name[0]!.toUpperCase()}${b.name.slice(1)}`);
        const less = this.button('−', `Less water for the ${b.name}`, () => this.turn(i, -1));
        less.dataset.step = '-1';
        const trough = document.createElement('span');
        trough.className = 'trough';
        trough.setAttribute('role', 'img');
        const count = document.createElement('output');
        count.className = 'gate-count';
        const more = this.button('+', `More water for the ${b.name}`, () => this.turn(i, 1));
        more.dataset.step = '1';
        row.append(name, less, trough, count, more);
        return row;
      }),
    );
  }

  private button(text: string, label: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn gate-step';
    b.textContent = text;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => {
      if (!this.dealing) onClick();
    });
    return b;
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  /** Open the gates panel (only while the plan is ready and the wheel is not fixed). */
  show(): boolean {
    const { game } = this.deps;
    const g = game.activeGates();
    if (!g) return false;
    this.buildRows(g);
    $('water-title').textContent = g.title;
    $('water-plan').textContent = g.plan;
    this.setFeedback('', 'info');
    $('btn-water-deal').hidden = true;
    this.render();
    this.el.hidden = false;
    this.el.querySelector<HTMLButtonElement>('.gate-row button[data-step="1"]')?.focus({ preventScroll: true });
    this.deps.speak(g.text.intro);
    return true;
  }

  close(): void {
    if (this.el.hidden) return;
    this.run += 1;
    this.dealing = false;
    this.el.hidden = true;
    this.deps.onClosed();
  }

  private setFeedback(text: string, tone: 'info' | 'try_again' | 'correct'): void {
    const fb = $('water-feedback');
    fb.textContent = text;
    fb.dataset.tone = tone;
  }

  /** Draw the tank and the gates from the game's numbers (or a step of a deal being shown). */
  private render(gates: readonly number[] = this.deps.game.gates): void {
    const g = this.set;
    const total = g.device.source;
    const given = gates.reduce((a, b) => a + b, 0);
    const left = total - given;
    const tank = $('water-tank');
    if (tank.childElementCount !== total) tank.replaceChildren(...Array.from({ length: total }, () => Object.assign(document.createElement('span'), { className: 'drop' })));
    [...tank.children].forEach((d, i) => d.classList.toggle('given', i >= left));
    tank.setAttribute('aria-label', `${units(left)} of ${total} still in the ${g.source}.`);
    $('water-left').textContent = left === 0 ? `The ${g.source} is empty: every unit has a ${g.branch}.` : `${units(left)} left in the ${g.source}.`;
    for (const row of this.el.querySelectorAll<HTMLElement>('.gate-row')) {
      const i = Number(row.dataset.gate);
      const n = gates[i] ?? 0;
      const share = g.device.shares[i] ?? 0;
      const trough = row.querySelector<HTMLElement>('.trough')!;
      const slots = Math.max(share, n);
      if (trough.childElementCount !== slots) trough.replaceChildren(...Array.from({ length: slots }, () => document.createElement('span')));
      [...trough.children].forEach((s, k) => {
        s.className = k >= share ? 'slot over' : k < n ? 'slot full' : 'slot';
      });
      trough.dataset.over = String(n > share);
      trough.setAttribute('aria-label', `${units(n)} for the ${g.branches[i]?.name ?? g.branch}${n > share ? `: more than the ${g.branch} needs` : ''}.`);
      row.querySelector('output')!.textContent = String(n);
      const [less, more] = row.querySelectorAll<HTMLButtonElement>('button');
      less!.setAttribute('aria-disabled', String(n === 0 || this.dealing));
      more!.setAttribute('aria-disabled', String(left === 0 || this.dealing));
    }
    $('btn-water-open').setAttribute('aria-disabled', String(this.dealing));
  }

  private turn(i: number, delta: 1 | -1): void {
    const r = this.deps.game.turnGate(i, delta);
    if (!r) return;
    if (r.refused === 'source_empty') {
      this.setFeedback(this.set.text.source_empty, 'info');
      this.deps.speak(this.set.text.source_empty);
    } else if (!r.refused && $('water-feedback').dataset.tone === 'info') this.setFeedback('', 'info');
    this.render();
  }

  private openGates(): void {
    if (this.dealing) return;
    const r = this.deps.game.openGates();
    if (!r) return;
    if (r.kind === 'refused') {
      this.setFeedback(r.text, 'try_again');
      $('btn-water-deal').hidden = !r.offerDeal;
      const hint = this.set.text.deal_hint;
      this.deps.speakAll(r.offerDeal ? [r.text, hint] : [r.text]);
      if (r.offerDeal) $('water-feedback').textContent = `${r.text} ${hint}`;
      return;
    }
    this.run += 1;
    this.el.hidden = true;
    this.deps.onShared(r);
  }

  /** Show the units being dealt out like cards, one to each trough in turn; then the child opens the gates. */
  private async deal(): Promise<void> {
    if (this.dealing) return;
    const steps = this.deps.game.dealGates();
    if (!steps.length) return;
    const id = ++this.run;
    this.dealing = true;
    this.setFeedback(this.set.text.dealing, 'info');
    this.deps.speak(this.set.text.dealing);
    if (!this.deps.reducedMotion()) {
      this.render(steps[0]!.map(() => 0));
      for (const s of steps) {
        await sleep(330);
        if (id !== this.run) return;
        this.render(s);
      }
    }
    this.dealing = false;
    $('btn-water-deal').hidden = true;
    this.render();
    $('btn-water-open').focus({ preventScroll: true });
  }
}
