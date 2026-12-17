/**
 * Runtime challenge contexts. Parameters come from the authored world (the
 * bridge blueprint's rows × length, the wheel's tank and troughs) and the
 * slice contract's sources, so every grade's question describes the same
 * real deck, energy or water. Tier = starting grade (0 = kindergarten).
 */
import type { ChallengeContext } from '../domain/learning/challenge.ts';
import { bridgeVariants, byGrade, dialVariants, wheelVariants } from '../domain/learning/sliceVariants.ts';
import { WHEEL_DEVICE } from './devices.ts';
import { REGULATOR, REGULATOR_DIAL } from './encounters.ts';
import { WOODLAND } from './woodland.ts';

export const BRIDGE_SOURCE_ENERGY = 12;
export const BRIDGE_RATIO: readonly [number, number] = [1, 2];
export const BRIDGE_ENERGY_CONFIGURATION: readonly number[] = [4, 8];

const [rows, , length] = WOODLAND.bridge.dimensions;
const bridge = byGrade(bridgeVariants({ rows, length, sourceEnergy: BRIDGE_SOURCE_ENERGY, ratio: BRIDGE_RATIO }));

export const BRIDGE_PLAN: ChallengeContext = {
  id: 'bridge_plan',
  version: 1,
  title: 'The deck plan',
  ...bridge,
  energyConfiguration: BRIDGE_ENERGY_CONFIGURATION,
};

/**
 * Sharing the tank's water. The younger grades find the total from 3 groups
 * of 4 (then the child follows the equal share at the gates); from grade 2 on
 * the question finds each trough's share. Whatever the question,
 * the gates must still be set to the real share (4, 4, 4) before they open.
 */
const wheel = byGrade(wheelVariants({ sourceEnergy: WHEEL_DEVICE.source, gardens: WHEEL_DEVICE.shares.length }));

export const WHEEL_PLAN: ChallengeContext = {
  id: 'wheel_plan',
  version: 1,
  title: 'Sharing the water',
  ...wheel,
  energyConfiguration: WHEEL_DEVICE.shares,
};

/**
 * Drawing energy from the old regulator's store, asked again for every draw
 * during the encounter. Most grades find one section (what one turn lets
 * out) or all the marks; grade 1 finds what stays lit. Whatever the question, a draw moves up
 * to one section from the store into the lantern, never more than fits.
 */
const dial = byGrade(dialVariants(REGULATOR_DIAL));

export const REGULATOR_DRAW: ChallengeContext = {
  id: 'regulator_draw',
  version: 1,
  title: "The regulator's dial",
  ...dial,
  energyConfiguration: [REGULATOR.rules.calibrateMaxTransfer],
  repeatable: true,
};

export const CHALLENGE_CONTEXTS: readonly ChallengeContext[] = [BRIDGE_PLAN, WHEEL_PLAN, REGULATOR_DRAW];
