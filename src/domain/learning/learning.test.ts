import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { evaluateResponse, toString } from '../math/rational.ts';
import { validateSkillGraph } from './skillGraph.ts';
import { bridgeVariants, wheelVariants } from './sliceVariants.ts';

const skillsJson = JSON.parse(readFileSync(new URL('../../../content/STARTER_SKILLS.json', import.meta.url), 'utf8'));

describe('starter skill graph', () => {
  it('validates the shipped fixture and orders prerequisites first', () => {
    const r = validateSkillGraph(skillsJson);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.skills.size).toBe(27);
    const pos = new Map(r.value.order.map((id, i) => [id, i]));
    for (const s of r.value.skills.values()) for (const p of s.prerequisites) expect(pos.get(p)!).toBeLessThan(pos.get(s.id)!);
  });
  const base = (skills: unknown[]) => ({ schema_version: 1, skills });
  const skill = (id: string, prerequisites: string[] = []) => ({ id, objective: 'x', typical_grade_hint: 1, prerequisites, template_ids: ['t'] });
  it('detects cycles, unknown and self references, duplicates', () => {
    const cyc = validateSkillGraph(base([skill('a', ['b']), skill('b', ['a'])]));
    expect(cyc.ok).toBe(false);
    if (!cyc.ok) expect(cyc.errors.join()).toMatch(/cycle/);
    const unknown = validateSkillGraph(base([skill('a', ['zzz'])]));
    expect(!unknown.ok && unknown.errors.join()).toMatch(/unknown prerequisite/);
    const self = validateSkillGraph(base([skill('a', ['a'])]));
    expect(!self.ok && self.errors.join()).toMatch(/itself/);
    const dup = validateSkillGraph(base([skill('a'), skill('a')]));
    expect(!dup.ok && dup.errors.join()).toMatch(/duplicate/);
    expect(validateSkillGraph({ schema_version: 2, skills: [skill('a')] }).ok).toBe(false);
    expect(validateSkillGraph(null).ok).toBe(false);
  });
});

describe('slice readiness variants', () => {
  const bridge = bridgeVariants({ rows: 2, length: 6, fractionDenominator: 3, sourceEnergy: 12, ratio: [1, 2] });
  it('every bridge variant answer agrees with an independent oracle', () => {
    const oracle: Record<string, string> = { count_objects: '12', add_within_20: '12', multiply_facts: '12', fraction_of_quantity: '4', ratio_share: '4, 8' };
    for (const v of bridge) expect(v.answer.map(toString).join(', ')).toBe(oracle[v.skillId]);
  });
  it('each variant accepts its own answer and rejects an off-by-one', () => {
    for (const v of [...bridge, ...wheelVariants({ sourceEnergy: 12, gardens: 3 })]) {
      const right = v.answer.map(toString);
      expect(evaluateResponse(v.schema, v.answer, right).status).toBe('correct');
      const wrong = right.map((a, i) => (i === 0 ? String(Number(a) + 1) : a));
      expect(evaluateResponse(v.schema, v.answer, wrong).status).toBe('incorrect');
    }
  });
  it('rejects parameters that would produce non-integer answers instead of rounding', () => {
    expect(() => bridgeVariants({ rows: 2, length: 5, fractionDenominator: 3, sourceEnergy: 12, ratio: [1, 2] })).toThrow(/divisible/);
    expect(() => wheelVariants({ sourceEnergy: 10, gardens: 3 })).toThrow(/divisible/);
  });
  it('bridge geometry is invariant: every readiness level builds the same 12 cells', () => {
    // variants only carry questions; nothing in them can change geometry or reward
    const allowed = ['answer', 'fieldLabels', 'hints', 'misconceptions', 'prompt', 'representation', 'schema', 'skillId', 'templateId', 'worked'];
    for (const v of bridge) expect(Object.keys(v).sort()).toEqual(allowed);
    // every deck picture shows the real 2 × 6 deck
    for (const v of bridge.filter((b) => b.representation.kind === 'array')) expect(v.representation).toMatchObject({ rows: 2, cols: 6 });
  });
  it('hints and worked solutions use the same numbers as the answer', () => {
    for (const v of [...bridge, ...wheelVariants({ sourceEnergy: 12, gardens: 3 })]) {
      expect(v.hints.length).toBeGreaterThanOrEqual(2);
      const nums = (v.worked.match(/\d+/g) ?? []).map(Number);
      for (const a of v.answer) expect(nums).toContain(Number(a.num));
      for (const m of v.misconceptions) expect(evaluateResponse(v.schema, v.answer, m.answer.split(', ')).status).toBe('incorrect');
      expect(v.fieldLabels).toHaveLength(v.answer.length);
    }
  });
});
