/**
 * A number line from 0 with equal jumps (skip-counting, repeated addition),
 * drawn as SVG from the same representation data as the answer. Where a jump
 * lands is written only when asked for (shown), so the picture never gives
 * the answer away before the child has it.
 */
import type { Representation } from '../domain/learning/sliceVariants.ts';

type LineRep = Extract<Representation, { kind: 'line' }>;
const NS = 'http://www.w3.org/2000/svg';
const UNIT = 26;
const PAD = 16;

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/**
 * Draw the line. `shown` is how many jump ends are written (0 = none; the
 * first end is written as a starting help when 1). `lit` lights every jump.
 */
export function buildNumberLine(rep: LineRep, opts: { shown: number; lit: boolean }): SVGSVGElement {
  const end = rep.step * rep.jumps;
  const w = end * UNIT + PAD * 2;
  const h = 92;
  const base = 62;
  const svg = el('svg', { viewBox: `0 0 ${w} ${h}`, class: 'numline', role: 'img' });
  svg.append(el('line', { x1: PAD - 6, y1: base, x2: w - PAD + 6, y2: base, class: 'axis' }));
  for (let i = 0; i <= end; i++) {
    const big = i % rep.step === 0;
    svg.append(el('line', { x1: PAD + i * UNIT, y1: base - (big ? 9 : 5), x2: PAD + i * UNIT, y2: base + (big ? 9 : 5), class: big ? 'tick big' : 'tick' }));
  }
  const zero = el('text', { x: PAD, y: base + 26, class: 'nl-label' });
  zero.textContent = '0';
  svg.append(zero);
  for (let k = 0; k < rep.jumps; k++) {
    const x0 = PAD + k * rep.step * UNIT;
    const x1 = PAD + (k + 1) * rep.step * UNIT;
    const arc = el('path', { d: `M ${x0} ${base - 4} Q ${(x0 + x1) / 2} ${base - 46} ${x1} ${base - 4}`, class: opts.lit ? 'hop lit' : 'hop' });
    arc.dataset.i = String(k);
    svg.append(arc);
    const label = el('text', { x: x1, y: base + 26, class: 'nl-label hop-label' });
    label.dataset.i = String(k);
    label.textContent = k < opts.shown ? String((k + 1) * rep.step) : '?';
    svg.append(label);
  }
  svg.setAttribute('aria-label', `A number line from 0 with ${rep.jumps} jumps of ${rep.step}, one jump for each ${rep.things.group}.`);
  return svg;
}

/** Light one jump and write where it lands (explainer animation). */
export function lightHop(svg: Element, i: number, label: string): void {
  svg.querySelector(`.hop[data-i='${i}']`)?.classList.add('lit', 'pop');
  const t = svg.querySelector(`.hop-label[data-i='${i}']`);
  if (t) t.textContent = label;
}
