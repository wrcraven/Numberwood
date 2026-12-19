/**
 * Runtime challenge contexts. Parameters come from the authored world (the
 * bridge blueprint's rows × length, the wheel's tank and troughs) and the
 * slice contract's sources, so every grade's question describes the same
 * real deck, energy or water. Tier = starting grade (0 = kindergarten).
 */
import type { ChallengeContext } from '../domain/learning/challenge.ts';
import { beatVariants, bedVariants, flumeVariants, humVariants, propsVariants, stoneVariants, bridgeVariants, fairVariants, knockVariants, markerVariants, pathVariants, ridgeVariants, rootVariants, orchardVariants, postVariants, recordVariants, surgeVariants, byGrade, dialVariants, wheelVariants } from '../domain/learning/sliceVariants.ts';
import { chimeBeats } from '../domain/magic/rhythm.ts';
import { CELLAR_FLUMES, COUNTING_RINGS, COUNTING_STONE, HUM_RHYTHM, CHIME_RHYTHM, CROW_TAPS, ORCHARD_FAIR, ORCHARD_ROWS, RECORD_RHYTHM, ROOT_RHYTHM, SHUTTER_RHYTHM, SLUICE_RHYTHM, WHEEL_DEVICE } from './devices.ts';
import { REGULATOR, REGULATOR_DIAL } from './encounters.ts';
import { GRASS_EDGE, OLD_FIELDS, ORCHARD_BEDS, SECOND_POST, WOODLAND } from './woodland.ts';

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

/**
 * The listening station's beat board (chapter 2): every grade's question is
 * about the same 12 bells and the chime-wings' 3-beat wait. Whatever the
 * question, the cups must then be hung on the chiming beats (3, 6, 9, 12)
 * before the station can listen; the plan records those beats.
 */
const listen = byGrade(beatVariants({ beats: CHIME_RHYTHM.beats, every: CHIME_RHYTHM.every, other: CROW_TAPS.every, rows: 2 }));

export const LISTEN_PLAN: ChallengeContext = {
  id: 'listen_plan',
  version: 1,
  title: 'The beat board',
  ...listen,
  energyConfiguration: chimeBeats(CHIME_RHYTHM),
};

/** The shutter's row (chapter 2, quest 2): knocks every 4 beats on the same board; the cups go on 4, 8 and 12. */
const knock = byGrade(knockVariants({ beats: SHUTTER_RHYTHM.beats, every: SHUTTER_RHYTHM.every, chimeEvery: CHIME_RHYTHM.every }));

export const KNOCK_PLAN: ChallengeContext = {
  id: 'knock_plan',
  version: 1,
  title: "The shutter's row",
  ...knock,
  energyConfiguration: chimeBeats(SHUTTER_RHYTHM),
};

/** The second listening post (chapter 2, quest 3): a 3 × 2 plot, 2 layers of blocks (12, one for each bell). */
const post = byGrade(postVariants({ length: SECOND_POST.length, width: SECOND_POST.width, layers: SECOND_POST.layers }));

export const POST_PLAN: ChallengeContext = {
  id: 'post_plan',
  version: 1,
  title: 'The second post',
  ...post,
  energyConfiguration: [SECOND_POST.length, SECOND_POST.width, SECOND_POST.layers],
};

/** The midnight record (chapter 2, quest 4): 3 turns of 4 chimes on each post's record, a 9-turn night, and the crow's wobbly record. */
const record = byGrade(recordVariants({ turns: 3, perTurn: RECORD_RHYTHM.beats / RECORD_RHYTHM.every, nightTurns: 9, crow: [6, 3, 6] }));

export const RECORD_PLAN: ChallengeContext = {
  id: 'record_plan',
  version: 1,
  title: 'The midnight record',
  ...record,
  energyConfiguration: chimeBeats(RECORD_RHYTHM),
};

/** Chapter 3, quest 1: the sluice's 12 units shared equally between the orchard's 4 rows. */
export const ORCHARD_PLAN: ChallengeContext = {
  id: 'orchard_plan', version: 1, title: "The orchard's water",
  ...byGrade(orchardVariants({ source: ORCHARD_ROWS.source, rows: ORCHARD_ROWS.shares.length })),
  energyConfiguration: ORCHARD_ROWS.shares,
};

/** Chapter 3, quest 2: two sapling beds, 4 blocks long. */
export const BEDS_PLAN: ChallengeContext = {
  id: 'beds_plan', version: 1, title: 'The sapling beds',
  ...byGrade(bedVariants({ beds: ORCHARD_BEDS.length, length: ORCHARD_BEDS[0].length })),
  energyConfiguration: ORCHARD_BEDS.map((b) => b.length),
};

/** Chapter 3, quest 3: the sluice surges every 3 beats on the 12-beat board. */
export const SURGE_PLAN: ChallengeContext = {
  id: 'surge_plan', version: 1, title: "The sluice's pulse",
  ...byGrade(surgeVariants({ beats: SLUICE_RHYTHM.beats, every: SLUICE_RHYTHM.every, pumpEvery: 6, longer: 30 })),
  energyConfiguration: chimeBeats(SLUICE_RHYTHM),
};

/** Chapter 3, quest 4: fair, not equal: 16 units as 3, 3, 3, 3, 2, 2. */
export const FAIR_PLAN: ChallengeContext = {
  id: 'fair_plan', version: 1, title: 'Fair, not equal',
  ...byGrade(fairVariants({ rows: 4, treesPerRow: 3, beds: ORCHARD_BEDS.length, saplingsPerBed: ORCHARD_BEDS[0].length })),
  energyConfiguration: ORCHARD_FAIR.shares,
};

/** Chapter 4, quest 1: the field mouse's path is 12 steps long; the end waymarker goes at the flower patch. */
export const PATH_PLAN: ChallengeContext = {
  id: 'path_plan', version: 1, title: 'A path that moved',
  ...byGrade(pathVariants({ steps: GRASS_EDGE.steps, ridgeStep: GRASS_EDGE.ridgeStep, perSquare: 3 })),
  energyConfiguration: [GRASS_EDGE.steps],
};

/** Chapter 4, quest 2: the roots creak every 4 beats on the 12-beat board. */
export const ROOTS_PLAN: ChallengeContext = {
  id: 'roots_plan', version: 1, title: "The roots' rhythm",
  ...byGrade(rootVariants({ beats: ROOT_RHYTHM.beats, every: ROOT_RHYTHM.every, chimeEvery: CHIME_RHYTHM.every })),
  energyConfiguration: chimeBeats(ROOT_RHYTHM),
};

/** Chapter 4, quest 3: waymarkers every 4 steps, both ends included. */
export const MARKERS_PLAN: ChallengeContext = {
  id: 'markers_plan', version: 1, title: 'Safe waymarkers',
  ...byGrade(markerVariants({ steps: GRASS_EDGE.steps, every: GRASS_EDGE.markerEvery, height: GRASS_EDGE.markerHeight })),
  energyConfiguration: [0, 4, 8, 12],
};

/** Chapter 4, quest 4: the ridge moved 1 step each morning (3, 4, 5, 6); it surfaces at step 7 next. */
export const RIDGE_PLAN: ChallengeContext = {
  id: 'ridge_plan', version: 1, title: 'Records that disagree',
  ...byGrade(ridgeVariants({ mornings: [GRASS_EDGE.ridgeStep - 3, GRASS_EDGE.ridgeStep - 2, GRASS_EDGE.ridgeStep - 1, GRASS_EDGE.ridgeStep] })),
  energyConfiguration: [GRASS_EDGE.ridgeStep + 1],
};

/** Chapter 5, quest 1: two props, 3 blocks high, either side of the old barn's cellar hatch. */
export const PROPS_PLAN: ChallengeContext = {
  id: 'props_plan', version: 1, title: 'The barn that hums',
  ...byGrade(propsVariants({ props: OLD_FIELDS.propXs.length, height: OLD_FIELDS.propHeight, carried: 10, ridgeTimes: 2 })),
  energyConfiguration: OLD_FIELDS.propXs.map(() => OLD_FIELDS.propHeight),
};

/** Chapter 5, quest 2: the cellar's 12 units of water into flumes 2, 4 and 6 steps long. */
export const FLUME_PLAN: ChallengeContext = {
  id: 'flume_plan', version: 1, title: 'Water in the cellar',
  ...byGrade(flumeVariants({ source: CELLAR_FLUMES.source, lengths: OLD_FIELDS.flumes.map((f) => f.length) as [number, number, number] })),
  energyConfiguration: CELLAR_FLUMES.shares,
};

/** Chapter 5, quest 3: the hum under the barn, every 6 beats on the 12-beat board. */
export const HUM_PLAN: ChallengeContext = {
  id: 'hum_plan', version: 1, title: 'The hum beneath',
  ...byGrade(humVariants({ beats: HUM_RHYTHM.beats, every: HUM_RHYTHM.every, chimeEvery: CHIME_RHYTHM.every, rootEvery: ROOT_RHYTHM.every })),
  energyConfiguration: chimeBeats(HUM_RHYTHM),
};

/** Chapter 5, quest 4: the counting stone's rings of 3, 4 and 6 beats: 4, 3 and 2 cups. */
export const STONE_PLAN: ChallengeContext = {
  id: 'stone_plan', version: 1, title: 'What the old ones measured',
  ...byGrade(stoneVariants({ beats: 12, rings: COUNTING_RINGS })),
  energyConfiguration: COUNTING_STONE.shares,
};

export const CHALLENGE_CONTEXTS: readonly ChallengeContext[] = [BRIDGE_PLAN, WHEEL_PLAN, REGULATOR_DRAW, LISTEN_PLAN, KNOCK_PLAN, POST_PLAN, RECORD_PLAN, ORCHARD_PLAN, BEDS_PLAN, SURGE_PLAN, FAIR_PLAN, PATH_PLAN, ROOTS_PLAN, MARKERS_PLAN, RIDGE_PLAN, PROPS_PLAN, FLUME_PLAN, HUM_PLAN, STONE_PLAN];
