import { describe, expect, it } from 'vitest';
import { CHALLENGE_CONTEXTS } from '../../content/challenges.ts';
import { checkExplainer, explainerFor } from './explainer.ts';

const variants = CHALLENGE_CONTEXTS.flatMap((c) => [...c.tiers, ...c.alternates]);

describe('animated explainers', () => {
  it('every question the game can ask has an explainer built from its own numbers', () => {
    for (const v of variants) {
      const e = explainerFor(v);
      expect(e, v.templateId).not.toBeNull();
      expect(checkExplainer(v, e!), v.templateId).toEqual([]);
    }
  });
  it('never states the final answer and always ends by asking the child', () => {
    for (const v of variants) {
      const e = explainerFor(v)!;
      expect(e.steps.at(-1)!.kind).toBe('ask');
      const all = e.steps.map((s) => s.text).join(' ');
      if (v.answer.length === 1) expect(all).not.toMatch(new RegExp(`(^|\\D)${v.answer[0]!.num}(\\D|$)`));
    }
  });
  it('counting leaves exactly the last tile for the child', () => {
    const count = variants.find((v) => v.skillId === 'count_objects')!;
    const steps = explainerFor(count)!.steps.filter((s) => s.kind === 'count');
    const tiles = steps.flatMap((s) => (s.kind === 'count' ? s.tiles : []));
    expect(new Set(tiles).size).toBe(11);
  });
  it('the ratio explainer deals all units into 1 + 2 equal parts', () => {
    const ratio = variants.find((v) => v.skillId === 'ratio_share')!;
    const deal = explainerFor(ratio)!.steps.find((s) => s.kind === 'deal');
    expect(deal).toMatchObject({ items: 12, groups: 3 });
  });
});
