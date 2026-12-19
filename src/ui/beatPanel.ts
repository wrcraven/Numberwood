/**
 * The listening station's beat board (DOM, not canvas): twelve bells in two
 * rows, one for each beat. The child taps bells to hang or take down
 * catch-cups, then listens: the board plays back beat by beat, the
 * chime-wings sparkle on their beats and the cupped bells ring. It never
 * decides whether the board is right: the Game (and rhythm.ts) does.
 */
import type { Game, ListenResult } from '../app/game.ts';
import { boardText, BOARD_TEXT } from '../domain/magic/rhythm.ts';

export interface BeatPanelDeps {
  game: Game;
  speak(text: string): void;
  /** `asked`: the child tapped a speaker button (read even when automatic reading is off) */
  speakAll(texts: readonly string[], asked?: boolean): void;
  /** a bell rings (a sound cue; silent when sound effects are off) */
  ring(): void;
  reducedMotion(): boolean;
  onClosed(): void;
  /** the cups ring with the chime-wings: the station's lines, and the reward */
  onListening(r: Extract<ListenResult, { kind: 'listening' }>): void;
}

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** time for one beat while the board plays back */
const BEAT_MS = 380;

export class BeatPanel {
  readonly el = $('board');
  private readonly deps: BeatPanelDeps;
  /** a playback or "listen along" in progress (the bells wait while it plays) */
  private busy = false;
  private run = 0;
  /** the lines for the board being set */
  private text: ReturnType<typeof boardText> = BOARD_TEXT;

  constructor(deps: BeatPanelDeps) {
    this.deps = deps;
    $('btn-board-listen').addEventListener('click', () => void this.listen());
    $('btn-board-help').addEventListener('click', () => void this.help());
    $('btn-board-close').addEventListener('click', () => this.close());
    $('btn-board-read').addEventListener('click', () => this.deps.speakAll([this.text.intro, ...($('board-feedback').textContent ? [$('board-feedback').textContent!] : [])], true));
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

  get open(): boolean {
    return !this.el.hidden;
  }

  /** Open the board (only while the plan is done and the station is not listening yet). */
  show(): boolean {
    const { game } = this.deps;
    if (!game.boardReady()) return false;
    const r = game.boardRhythm()!;
    const v = r.voice;
    $('board-plan').textContent = v
      ? `Hang a cup on every bell where the ${v.who} ${v.does}. ${v.plural ? 'They' : 'It'} ${v.does} every ${r.every} beats.`
      : `Hang a cup on every bell where the chime-wings chime. They chime every ${r.every} beats.`;
    $('board-title').textContent = v ? `The ${v.who}'s row` : 'The beat board';
    this.text = boardText(r);
    this.build(r.beats);
    this.setFeedback('', 'info');
    $('btn-board-help').hidden = true;
    this.render();
    this.el.hidden = false;
    this.el.querySelector<HTMLButtonElement>('.bell')?.focus({ preventScroll: true });
    this.deps.speak(this.text.intro);
    return true;
  }

  close(): void {
    if (this.el.hidden) return;
    this.run += 1;
    this.busy = false;
    this.el.hidden = true;
    this.deps.onClosed();
  }

  private build(beats: number): void {
    const box = $('board-bells');
    if (box.childElementCount === beats) return;
    box.replaceChildren(
      ...Array.from({ length: beats }, (_, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'bell';
        b.dataset.beat = String(i + 1);
        const icon = Object.assign(document.createElement('span'), { className: 'bell-icon', textContent: '🔔' });
        icon.setAttribute('aria-hidden', 'true');
        const no = Object.assign(document.createElement('span'), { className: 'beat-no', textContent: String(i + 1) });
        const cup = Object.assign(document.createElement('span'), { className: 'cup', textContent: 'cup' });
        b.append(icon, no, cup);
        b.addEventListener('click', () => {
          if (this.busy) return;
          this.deps.game.toggleCup(i + 1);
          if ($('board-feedback').dataset.tone === 'try_again') this.setFeedback('', 'info');
          this.render();
        });
        return b;
      }),
    );
  }

  private setFeedback(text: string, tone: 'info' | 'try_again'): void {
    const fb = $('board-feedback');
    fb.textContent = text;
    fb.dataset.tone = tone;
  }

  /** Draw the cups from the game's board (or a step of "listen along" being shown). */
  private render(cups: readonly boolean[] = this.deps.game.cups): void {
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('.bell')) {
      const beat = Number(b.dataset.beat);
      const on = cups[beat - 1] === true;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', `Beat ${beat}${on ? ', with a cup' : ''}`);
      b.setAttribute('aria-disabled', String(this.busy));
    }
    $('btn-board-listen').setAttribute('aria-disabled', String(this.busy));
  }

  /** Play the board back once, beat by beat: the chime-wings sparkle on their beats, the cupped bells ring. */
  private async playBack(id: number, chimes: readonly number[]): Promise<boolean> {
    if (this.deps.reducedMotion()) return true;
    const bells = [...this.el.querySelectorAll<HTMLElement>('.bell')];
    for (const b of bells) {
      b.classList.add('now');
      const beat = Number(b.dataset.beat);
      if (chimes.includes(beat)) b.classList.add('chime');
      if (b.getAttribute('aria-pressed') === 'true') {
        b.classList.add('ring');
        this.deps.ring();
      }
      await sleep(BEAT_MS);
      b.classList.remove('now', 'chime', 'ring');
      if (id !== this.run) return false;
    }
    return true;
  }

  private async listen(): Promise<void> {
    if (this.busy) return;
    const { game } = this.deps;
    const r0 = game.boardRhythm();
    if (!r0) return;
    const chimes = Array.from({ length: Math.floor(r0.beats / r0.every) }, (_, i) => (i + 1) * r0.every);
    const id = ++this.run;
    this.busy = true;
    this.render();
    this.setFeedback('Listening…', 'info');
    const played = await this.playBack(id, chimes);
    if (!played || id !== this.run) return;
    this.busy = false;
    const r = game.listen();
    if (!r) return;
    if (r.kind === 'refused') {
      const text = r.offerHelp ? `${r.text} ${this.text.help_hint}` : r.text;
      this.setFeedback(text, 'try_again');
      $('btn-board-help').hidden = !r.offerHelp;
      this.deps.speakAll(r.offerHelp ? [r.text, this.text.help_hint] : [r.text]);
      this.render();
      return;
    }
    this.run += 1;
    this.el.hidden = true;
    this.deps.onListening(r);
  }

  /** Count along slowly: the cups go on one at a time where the chime-wings chime; then the child listens. */
  private async help(): Promise<void> {
    if (this.busy) return;
    const steps = this.deps.game.helpCups();
    if (!steps.length) return;
    const id = ++this.run;
    this.busy = true;
    this.setFeedback(this.text.helping, 'info');
    this.deps.speak(this.text.helping);
    if (!this.deps.reducedMotion()) {
      this.render(steps[0]!.map(() => false));
      for (const s of steps) {
        await sleep(900);
        if (id !== this.run) return;
        this.render(s);
        this.deps.ring();
      }
    }
    this.busy = false;
    $('btn-board-help').hidden = true;
    this.render();
    $('btn-board-listen').focus({ preventScroll: true });
  }
}
