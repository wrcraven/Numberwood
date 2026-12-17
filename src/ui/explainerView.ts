/**
 * Plays an Explainer as a short animation inside the question panel: the
 * real picture (deck tiles or energy units) is lit, counted and dealt step
 * by step, with captions that are also read aloud. Reduced motion shows the
 * same steps without movement. The last step asks the child to finish.
 */
import type { Explainer, ExplainStep } from '../domain/learning/explainer.ts';
import type { Representation } from '../domain/learning/sliceVariants.ts';
import { buildNumberLine, lightHop } from './numberLine.ts';

export interface ExplainerDeps {
  speak(text: string): void;
  reducedMotion(): boolean;
  /** the child closed it (or pressed "I'll try") */
  closed(): void;
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const GROUP_COLORS = ['#c98d4f', '#7fb0d9', '#a6d28a', '#e8a7c8', '#f2c94c'];

export class ExplainerView {
  readonly el = document.getElementById('explainer')!;
  private readonly stage = document.getElementById('explainer-stage')!;
  private readonly caption = document.getElementById('explainer-caption')!;
  private run = 0;
  private current: { e: Explainer; rep: Representation } | null = null;
  private readonly deps: ExplainerDeps;

  constructor(deps: ExplainerDeps) {
    this.deps = deps;
    document.getElementById('btn-explainer-replay')!.addEventListener('click', () => this.current && void this.play(this.current.e, this.current.rep));
    document.getElementById('btn-explainer-close')!.addEventListener('click', () => this.close());
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  close(): void {
    this.run++;
    this.el.hidden = true;
    this.deps.closed();
  }

  async play(e: Explainer, rep: Representation): Promise<void> {
    const id = ++this.run;
    this.current = { e, rep };
    this.caption.classList.remove('ask');
    this.el.hidden = false;
    document.getElementById('explainer-title')!.textContent = e.title;
    this.drawBase(rep);
    document.getElementById('btn-explainer-close')!.focus({ preventScroll: true });
    for (const step of e.steps) {
      if (id !== this.run) return;
      this.caption.textContent = step.text;
      this.caption.dataset.kind = step.kind;
      this.deps.speak(step.text);
      const words = step.text.split(/\s+/).length;
      const readTime = Math.max(1800, words * 330);
      const anim = this.animate(step, rep, id);
      await Promise.all([anim, sleep(readTime)]);
      if (id !== this.run) return;
      await sleep(350);
    }
  }

  private drawBase(rep: Representation): void {
    this.stage.replaceChildren();
    this.stage.dataset.kind = rep.kind;
    this.stage.dataset.look = rep.things.look;
    if (rep.kind === 'array') {
      const grid = document.createElement('div');
      grid.className = 'tiles big';
      grid.style.setProperty('--cols', String(rep.cols));
      for (let r = 0; r < rep.rows; r++) {
        for (let c = 0; c < rep.cols; c++) {
          const t = document.createElement('span');
          t.className = 'tile';
          t.dataset.row = String(r);
          grid.append(t);
        }
      }
      this.stage.append(grid);
    } else if (rep.kind === 'line') {
      this.stage.append(buildNumberLine(rep, { shown: 0, lit: false }));
    } else {
      const pool = document.createElement('div');
      pool.className = 'pool';
      for (let i = 0; i < rep.total; i++) pool.append(Object.assign(document.createElement('span'), { className: 'dot' }));
      const tape = document.createElement('div');
      tape.className = 'tape';
      const unit = rep.parts.reduce((a, b) => (b === 0 ? a : gcd(a, b)));
      rep.parts.forEach((p, i) => {
        const row = document.createElement('div');
        row.className = 'tape-row';
        row.append(Object.assign(document.createElement('span'), { className: 'tape-label', textContent: rep.labels[i] ?? '' }));
        for (let k = 0; k < p / unit; k++) row.append(Object.assign(document.createElement('span'), { className: 'part bin' }));
        tape.append(row);
      });
      this.stage.append(pool, tape);
    }
  }

  private async animate(step: ExplainStep, rep: Representation, id: number): Promise<void> {
    const fast = this.deps.reducedMotion();
    const tiles = [...this.stage.querySelectorAll<HTMLElement>('.tile')];
    if (step.kind === 'count') {
      for (const [i, t] of step.tiles.entries()) {
        if (id !== this.run) return;
        const tile = tiles[t];
        if (!tile) continue;
        tile.textContent = step.labels[i] ?? '';
        tile.classList.add('lit');
        if (!fast) {
          tile.classList.add('pop');
          await sleep(380);
          tile.classList.remove('pop');
        }
      }
    } else if (step.kind === 'rows') {
      for (const r of step.rows) {
        const row = tiles.filter((t) => t.dataset.row === String(r));
        row.forEach((t) => t.classList.add('lit'));
        const last = row[row.length - 1];
        if (last) last.dataset.badge = step.label;
        if (!fast) await sleep(500);
      }
    } else if (step.kind === 'deal') {
      if (rep.kind === 'array') {
        for (let i = 0; i < step.items; i++) {
          if (id !== this.run) return;
          const tile = tiles[i];
          if (!tile) continue;
          tile.style.background = GROUP_COLORS[i % step.groups] ?? '';
          tile.classList.add('dealt');
          if (!fast) await sleep(260);
        }
      } else {
        const dots = [...this.stage.querySelectorAll<HTMLElement>('.pool .dot')];
        const bins = [...this.stage.querySelectorAll<HTMLElement>('.bin')];
        for (let i = 0; i < step.items; i++) {
          if (id !== this.run) return;
          const dot = dots[i];
          const bin = bins[i % step.groups];
          if (!dot || !bin) continue;
          dot.classList.add('gone');
          bin.append(Object.assign(document.createElement('span'), { className: 'mini-dot' }));
          if (!fast) await sleep(260);
        }
      }
    } else if (step.kind === 'hops') {
      const svg = this.stage.querySelector('svg');
      for (const [i, h] of step.hops.entries()) {
        if (id !== this.run || !svg) return;
        lightHop(svg, h, step.labels[i] ?? '');
        if (!fast) await sleep(520);
      }
    } else if (step.kind === 'ask') {
      this.caption.classList.add('ask');
      if (!fast) await sleep(200);
    }
  }
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}
