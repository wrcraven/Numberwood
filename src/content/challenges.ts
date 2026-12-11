/**
 * Runtime challenge contexts. Parameters come from the authored world (the
 * bridge blueprint's rows × length, the wheel's tank and troughs) and the
 * slice contract's sources, so every readiness variant describes the same
 * real deck, energy or water.
 */
import type { ChallengeContext } from '../domain/learning/challenge.ts';
import { bridgeVariants, wheelVariants, type VariantInstance } from '../domain/learning/sliceVariants.ts';
import { WHEEL_DEVICE } from './devices.ts';
import { WOODLAND } from './woodland.ts';

export const BRIDGE_SOURCE_ENERGY = 12;
export const BRIDGE_RATIO: readonly [number, number] = [1, 2];
export const BRIDGE_ENERGY_CONFIGURATION: readonly number[] = [4, 8];

const pickFrom = (all: readonly VariantInstance[]) => (id: string) => {
  const v = all.find((x) => x.skillId === id);
  if (!v) throw new Error(`missing variant ${id}`);
  return v;
};

const [rows, , length] = WOODLAND.bridge.dimensions;
const bridge = pickFrom(bridgeVariants({ rows, length, fractionDenominator: 3, sourceEnergy: BRIDGE_SOURCE_ENERGY, ratio: BRIDGE_RATIO }));

export const BRIDGE_PLAN: ChallengeContext = {
  id: 'bridge_plan',
  version: 1,
  title: 'The deck plan',
  tiers: [bridge('count_objects'), bridge('add_within_20'), bridge('multiply_facts'), bridge('ratio_share')],
  alternates: [bridge('fraction_of_quantity')],
  energyConfiguration: BRIDGE_ENERGY_CONFIGURATION,
};

/**
 * Sharing the tank's water. Counting and adding find the total from 3 groups
 * of 4 (then the child follows the equal share at the gates); dividing, a
 * fraction or a 1:1:1 ratio find each trough's share. Whatever the question,
 * the gates must still be set to the real share (4, 4, 4) before they open.
 */
const wheel = pickFrom(wheelVariants({ sourceEnergy: WHEEL_DEVICE.source, gardens: WHEEL_DEVICE.shares.length }));

export const WHEEL_PLAN: ChallengeContext = {
  id: 'wheel_plan',
  version: 1,
  title: 'Sharing the water',
  tiers: [wheel('count_objects'), wheel('add_within_20'), wheel('divide_equal'), wheel('ratio_share')],
  alternates: [wheel('fraction_of_quantity')],
  energyConfiguration: WHEEL_DEVICE.shares,
};

export const CHALLENGE_CONTEXTS: readonly ChallengeContext[] = [BRIDGE_PLAN, WHEEL_PLAN];
