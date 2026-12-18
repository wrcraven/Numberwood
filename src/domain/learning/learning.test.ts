import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { add, evaluateResponse, rational, toString } from '../math/rational.ts';
import { validateSkillGraph } from './skillGraph.ts';
import { bridgeVariants, byGrade, dialVariants, wheelVariants } from './sliceVariants.ts';

const skillsJson = JSON.parse(readFileSync(new URL('../../../content/STARTER_SKILLS.json', import.meta.url), 'utf8'));

describe('starter skill graph', () => {
  it('validates the shipped fixture and orders prerequisites first', () => {
    const r = validateSkillGraph(skillsJson);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.skills.size).toBe(33);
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

describe('grade-by-grade questions', () => {
  const bridge = bridgeVariants({ rows: 2, length: 6, sourceEnergy: 12, ratio: [1, 2] });
  const wheel = wheelVariants({ sourceEnergy: 12, gardens: 3 });
  const dial = dialVariants({ marks: 12, sections: 4 });
  const all = [...bridge, ...wheel, ...dial];
  it('every bridge question agrees with an independent oracle', () => {
    const oracle: Record<string, string> = {
      count_objects: '12', add_within_20: '12', equal_groups: '12', area_rect: '12', fraction_of_quantity: '4, 8',
      multiplicative_compare: '4, 8', ratio_share: '4, 8', one_step_equation: '4',
    };
    for (const v of bridge) expect(v.answer.map(toString).join(', '), v.skillId).toBe(oracle[v.skillId]);
  });
  it('every wheel and dial question agrees with an independent oracle', () => {
    const wheelOracle = ['12', '12', '4', '4', '4', '1/3, 4', '4', '4, 4, 4'];
    expect(wheel.map((v) => v.answer.map(toString).join(', '))).toEqual(wheelOracle);
    const dialOracle = ['12', '9', '12', '3', '3', '3', '3'];
    expect(dial.map((v) => v.answer.map(toString).join(', '))).toEqual(dialOracle);
  });
  it('each job has its own question for every grade from kindergarten to grade 6, each with its own standard', () => {
    for (const job of [bridge, wheel, dial]) {
      const { tiers } = byGrade(job);
      expect(tiers.map((v) => v.grade)).toEqual([0, 1, 2, 3, 4, 5, 6]);
      expect(new Set(tiers.map((v) => v.prompt)).size).toBe(7);
      expect(new Set(tiers.map((v) => v.worked)).size).toBe(7);
      expect(new Set(tiers.map((v) => v.standard)).size).toBe(7);
      // the standard's grade matches the question's grade
      for (const v of tiers) expect(v.standard.startsWith(v.grade === 0 ? 'K.' : `${v.grade}.`), v.standard).toBe(true);
    }
  });
  it('each question accepts its own answer (and an equal fraction) and rejects a near miss', () => {
    for (const v of all) {
      const right = v.answer.map(toString);
      expect(evaluateResponse(v.schema, v.answer, right).status).toBe('correct');
      const scaled = v.answer.map((a) => (a.den === 1n ? toString(a) : `${a.num * 4n}/${a.den * 4n}`));
      expect(evaluateResponse(v.schema, v.answer, scaled).status).toBe('correct');
      const wrong = v.answer.map((a, i) => (i === 0 ? toString(add(a, rational(1))) : toString(a)));
      expect(evaluateResponse(v.schema, v.answer, wrong).status).toBe('incorrect');
    }
  });
  it('rejects parameters that would produce non-integer answers instead of rounding', () => {
    expect(() => bridgeVariants({ rows: 2, length: 5, sourceEnergy: 10, ratio: [1, 2] })).toThrow(/divisible/);
    expect(() => wheelVariants({ sourceEnergy: 10, gardens: 3 })).toThrow(/divisible/);
    expect(() => dialVariants({ marks: 12, sections: 5 })).toThrow(/divisible/);
  });
  it('bridge geometry is invariant: every grade builds the same 12 cells', () => {
    // variants only carry questions; nothing in them can change geometry or reward
    const allowed = ['answer', 'fieldLabels', 'grade', 'hints', 'misconceptions', 'prompt', 'representation', 'schema', 'skillId', 'standard', 'templateId', 'worked'];
    for (const v of bridge) expect(Object.keys(v).sort()).toEqual(allowed);
    // every deck picture shows the real 2 × 6 deck
    for (const v of bridge.filter((b) => b.representation.kind === 'array')) expect(v.representation).toMatchObject({ rows: 2, cols: 6 });
    expect(bridge.find((b) => b.representation.kind === 'line')!.representation).toMatchObject({ step: 2, jumps: 6 });
  });
  it('hints, worked solutions, pictures and feedback use the same numbers as the answer', () => {
    for (const v of all) {
      expect(v.hints.length).toBeGreaterThanOrEqual(2);
      for (const a of v.answer) expect(v.worked, v.templateId).toContain(toString(a));
      for (const m of v.misconceptions) expect(evaluateResponse(v.schema, v.answer, m.answer.split(', ')).status, m.tag).toBe('incorrect');
      expect(new Set(v.misconceptions.map((m) => m.answer)).size).toBe(v.misconceptions.length);
      expect(v.fieldLabels).toHaveLength(v.answer.length);
      const r = v.representation;
      if (r.kind === 'shares') expect(r.parts.reduce((x, y) => x + y, 0)).toBe(r.total);
      if (r.kind === 'line') expect(v.answer.map(toString)).toContain(String(r.step * r.jumps));
    }
  });
});
