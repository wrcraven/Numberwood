/**
 * Runtime challenge contexts. Parameters come from the authored bridge
 * blueprint (rows × length) and the slice contract's stabilizer source, so
 * every readiness variant describes the same real deck and energy.
 */
import type { ChallengeContext } from '../domain/learning/challenge.ts';
import { bridgeVariants } from '../domain/learning/sliceVariants.ts';
import { WOODLAND } from './woodland.ts';

export const BRIDGE_SOURCE_ENERGY = 12;
export const BRIDGE_RATIO: readonly [number, number] = [1, 2];
export const BRIDGE_ENERGY_CONFIGURATION: readonly number[] = [4, 8];

const [rows, , length] = WOODLAND.bridge.dimensions;
const all = bridgeVariants({ rows, length, fractionDenominator: 3, sourceEnergy: BRIDGE_SOURCE_ENERGY, ratio: BRIDGE_RATIO });
const pick = (id: string) => {
  const v = all.find((x) => x.skillId === id);
  if (!v) throw new Error(`missing variant ${id}`);
  return v;
};

export const BRIDGE_PLAN: ChallengeContext = {
  id: 'bridge_plan',
  version: 1,
  tiers: [pick('count_objects'), pick('add_within_20'), pick('multiply_facts'), pick('ratio_share')],
  alternates: [pick('fraction_of_quantity')],
  energyConfiguration: BRIDGE_ENERGY_CONFIGURATION,
};

export const CHALLENGE_CONTEXTS: readonly ChallengeContext[] = [BRIDGE_PLAN];
