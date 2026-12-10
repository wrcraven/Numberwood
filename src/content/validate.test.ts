import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateAll } from './validate.ts';
import { WOODLAND } from './woodland.ts';

const load = (p: string) => JSON.parse(readFileSync(new URL(`../../content/${p}`, import.meta.url), 'utf8'));
const skills = load('STARTER_SKILLS.json');
const slice = () => load('SLICE_CONTRACT.json');

describe('content validation', () => {
  it('passes for the shipped fixtures and woodland region', () => {
    const r = validateAll(skills, slice(), WOODLAND);
    expect(r.errors).toEqual([]);
  });
  it.each<[string, (s: Record<string, any>) => void, RegExp]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['wrong bridge answer', (s) => (s.bridge.variants[2].answer = 13), /multiply_facts: answer 13/],
    ['prompt drift', (s) => (s.bridge.variants[1].prompt = 'There are 6 tiles in 3 rows. How many in all?'), /prompt differs/],
    ['non-conserving energy', (s) => (s.bridge.energy_configuration = [4, 9]), /conserve/],
    ['unequal wheel shares', (s) => (s.wheel.branches = [3, 4, 5]), /equal shares/],
    ['golden path mismatch', (s) => (s.encounter.golden_result.vitality = 48), /golden path/],
    ['xp total mismatch', (s) => (s.habitat.reward_xp = 25), /xp/],
    ['duplicate component', (s) => (s.bridge.components[1].offset = [0, 0, 0]), /duplicate offsets/],
  ])('catches %s', (_label, mutate, pattern) => {
    const s = slice();
    mutate(s);
    expect(validateAll(skills, s, WOODLAND).errors.join('\n')).toMatch(pattern);
  });
});
