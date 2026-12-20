import { describe, expect, it } from 'vitest';
import { PARENT_GUIDE } from './parentGuide.ts';
import { CHALLENGE_CONTEXTS } from './challenges.ts';

describe('the parent guide', () => {
  it('has a name, a meaning, an idea and an open question for every skill a puzzle can practise, with no grade named', () => {
    const used = new Set(CHALLENGE_CONTEXTS.flatMap((c) => [...c.tiers, ...c.alternates].map((v) => v.skillId)));
    for (const id of used) {
      const g = PARENT_GUIDE[id];
      expect(g, id).toBeDefined();
      expect(g.name.length, id).toBeGreaterThan(3);
      expect(g.means.length, id).toBeGreaterThan(20);
      expect(g.tryThis.length, id).toBeGreaterThan(40);
      expect(g.ask.endsWith('?'), id).toBe(true);
      expect(`${g.name} ${g.means} ${g.tryThis} ${g.ask}`, id).not.toMatch(/grade|worksheet|test|quiz/i);
    }
    expect(new Set(Object.values(PARENT_GUIDE).map((g) => g.name)).size).toBe(Object.keys(PARENT_GUIDE).length);
  });
});
