/** Runtime validation of the starter skill graph (content/STARTER_SKILLS.json). */
export interface SkillDef {
  readonly id: string;
  readonly objective: string;
  readonly typicalGradeHint: number;
  readonly prerequisites: readonly string[];
  readonly templateIds: readonly string[];
  readonly implemented: boolean;
}

export interface SkillGraph {
  readonly skills: ReadonlyMap<string, SkillDef>;
  /** prerequisites always come before dependents */
  readonly order: readonly string[];
}

export type Validated<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const ID = /^[a-z][a-z0-9_]*$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

export function validateSkillGraph(raw: unknown): Validated<SkillGraph> {
  const errors: string[] = [];
  if (!isObj(raw)) return { ok: false, errors: ['root must be an object'] };
  if (raw.schema_version !== 1) errors.push('schema_version must be 1');
  if (!Array.isArray(raw.skills) || raw.skills.length === 0) return { ok: false, errors: [...errors, 'skills must be a non-empty array'] };

  const skills = new Map<string, SkillDef>();
  raw.skills.forEach((s: unknown, i: number) => {
    if (!isObj(s)) return void errors.push(`skills[${i}] must be an object`);
    const id = s.id;
    if (typeof id !== 'string' || !ID.test(id)) return void errors.push(`skills[${i}].id invalid`);
    if (skills.has(id)) errors.push(`duplicate skill id ${id}`);
    if (typeof s.objective !== 'string' || s.objective.trim() === '') errors.push(`${id}: objective required`);
    const grade = s.typical_grade_hint;
    if (typeof grade !== 'number' || !Number.isInteger(grade) || grade < 0 || grade > 6) errors.push(`${id}: typical_grade_hint must be integer 0..6`);
    if (!isStrArray(s.prerequisites)) errors.push(`${id}: prerequisites must be string[]`);
    if (!isStrArray(s.template_ids) || s.template_ids.length === 0) errors.push(`${id}: template_ids must be non-empty string[]`);
    skills.set(id, {
      id,
      objective: String(s.objective ?? ''),
      typicalGradeHint: typeof grade === 'number' ? grade : -1,
      prerequisites: isStrArray(s.prerequisites) ? [...s.prerequisites] : [],
      templateIds: isStrArray(s.template_ids) ? [...s.template_ids] : [],
      implemented: s.implemented === true,
    });
  });

  for (const s of skills.values()) {
    for (const p of s.prerequisites) {
      if (p === s.id) errors.push(`${s.id}: cannot require itself`);
      else if (!skills.has(p)) errors.push(`${s.id}: unknown prerequisite ${p}`);
    }
    if (new Set(s.prerequisites).size !== s.prerequisites.length) errors.push(`${s.id}: duplicate prerequisite`);
  }

  // Kahn topological sort, alphabetical tie-break for determinism.
  const indegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();
  for (const s of skills.values()) {
    indegree.set(s.id, s.prerequisites.filter((p) => skills.has(p) && p !== s.id).length);
    for (const p of s.prerequisites) if (skills.has(p) && p !== s.id) dependents.set(p, [...(dependents.get(p) ?? []), s.id]);
  }
  const ready = [...indegree].filter(([, d]) => d === 0).map(([id]) => id).sort();
  const order: string[] = [];
  while (ready.length > 0) {
    const id = ready.shift()!;
    order.push(id);
    for (const dep of dependents.get(id) ?? []) {
      const d = indegree.get(dep)! - 1;
      indegree.set(dep, d);
      if (d === 0) {
        ready.push(dep);
        ready.sort();
      }
    }
  }
  if (order.length !== skills.size) {
    const stuck = [...skills.keys()].filter((k) => !order.includes(k));
    errors.push(`prerequisite cycle among: ${stuck.join(', ')}`);
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: { skills, order } };
}
