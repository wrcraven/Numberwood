/**
 * Devices that share out a stored source (src/domain/magic/flow.ts), with the
 * numbers from content/SLICE_CONTRACT.json (checked by content validation).
 */
import { WATER_TEXT, type FlowDeviceDef, type GateText } from '../domain/magic/flow.ts';
import type { RhythmDef } from '../domain/magic/rhythm.ts';
import { barnPropCells, endMarkerCells, orchardBedCells, pathMarkerCells, ridgeFlagCells, secondPostCells } from './woodland.ts';

/** The water wheel's tank: 12 stored units, shared between three equal garden troughs. */
export const WHEEL_DEVICE: FlowDeviceDef = { id: 'wheel_01', source: 12, shares: [4, 4, 4] };

/** The orchard's sluice (chapter 3, quest 1): 12 units of spring water a morning, shared equally between the 4 rows of trees. */
export const ORCHARD_ROWS: FlowDeviceDef = { id: 'orchard_rows_01', source: 12, shares: [3, 3, 3, 3] };
/**
 * The orchard's sluice with the sapling beds (chapter 3, quest 4): 16 units,
 * 1 for each tree (3 to a row) and half a unit for each sapling (4 to a bed,
 * so 2 to a bed). Fair, not equal.
 */
export const ORCHARD_FAIR: FlowDeviceDef = { id: 'orchard_fair_01', source: 16, shares: [3, 3, 3, 3, 2, 2] };

/**
 * The flooded cellar under the old barn (chapter 5, quest 2): 12 units of
 * water, let out through three old flumes 2, 4 and 6 steps long. Each step of
 * flume holds 1 unit, so each gets its own length (a bigger share spills).
 */
export const CELLAR_FLUMES: FlowDeviceDef = { id: 'cellar_flumes_01', source: 12, shares: [2, 4, 6] };
/**
 * The old counting stone (chapter 5, quest 4): its basin holds 9 units, one
 * for every cup on its three rings. A ring that marks every 3 beats of 12 has
 * 4 cups, every 4 beats 3 cups, every 6 beats 2 cups.
 */
export const COUNTING_STONE: FlowDeviceDef = { id: 'counting_stone_01', source: 9, shares: [4, 3, 2] };
/** the beats the counting stone's three rings mark, in gate order */
export const COUNTING_RINGS = [3, 4, 6] as const;

export const DEVICES: readonly FlowDeviceDef[] = [WHEEL_DEVICE, ORCHARD_ROWS, ORCHARD_FAIR, CELLAR_FLUMES, COUNTING_STONE];

/** A set of gates that shares a source out (opening them with the right share finishes its quest). */
export interface GateSetDef {
  readonly quest: string;
  /** the quest stage the gates are set in */
  readonly stage: string;
  /** where the gates panel opens */
  readonly target: string;
  readonly challenge: string;
  readonly device: FlowDeviceDef;
  readonly title: string;
  /** what holds the water ('tank', 'sluice') and what each gate fills ('trough', 'row') */
  readonly source: string;
  readonly branch: string;
  readonly branches: readonly { readonly name: string; readonly icon: string }[];
  /** the plan line at the top of the panel */
  readonly plan: string;
  readonly text: GateText;
}

const ORCHARD_ROW_NAMES = [
  { name: 'apple row 1', icon: '🍎' },
  { name: 'apple row 2', icon: '🍎' },
  { name: 'pear row 1', icon: '🍐' },
  { name: 'pear row 2', icon: '🍐' },
];

export const GATE_SETS: readonly GateSetDef[] = [
  {
    quest: 'q_wheel_01', stage: 'share', target: 'poi_tank', challenge: 'wheel_plan', device: WHEEL_DEVICE, title: "The tank's gates",
    source: 'tank', branch: 'trough',
    branches: [{ name: 'carrots', icon: '🥕' }, { name: 'cabbages', icon: '🥬' }, { name: 'sunflowers', icon: '🌻' }],
    plan: 'Plan: share the 12 units equally, 4 into each trough.', text: WATER_TEXT,
  },
  {
    quest: 'q_orchard_01', stage: 'share', target: 'poi_sluice', challenge: 'orchard_plan', device: ORCHARD_ROWS, title: "The sluice's gates",
    source: 'sluice', branch: 'row', branches: ORCHARD_ROW_NAMES,
    plan: 'Plan: share the 12 units equally, 3 into each row of trees.',
    text: {
      intro: 'Choose how much water each gate lets through to its row of trees. Then open the gates.',
      all_shut: 'All four gates are still shut. Give each row of trees some water first.',
      left_in_source: 'Some water would stay in the sluice and run off to the pears again. Send every unit to a row.',
      overflow: 'One row would get too much, and its trees would lean towards it. Every row has 3 trees, so give each the same.',
      source_empty: 'Every unit already has a row. Take one back with minus if you want to move it.',
      deal_hint: 'Try sharing them out like cards: one to each row, round and round, until the sluice is empty.',
      dealing: 'Watch: one unit to each row, round and round.',
      not_yet: 'That does not share the water out yet. Try again.',
    },
  },
  {
    quest: 'q_orchard_04', stage: 'share', target: 'poi_sluice', challenge: 'fair_plan', device: ORCHARD_FAIR, title: "The sluice's gates",
    source: 'sluice', branch: 'row or bed', branches: [...ORCHARD_ROW_NAMES, { name: 'apple bed', icon: '🌱' }, { name: 'pear bed', icon: '🌱' }],
    plan: 'Plan: 1 unit for each tree, half a unit for each sapling. 3 for each row, 2 for each bed.',
    text: {
      intro: 'Every row has 3 trees and every bed has 4 saplings. Set each gate, then open them.',
      all_shut: 'All six gates are still shut. Give every row and every bed some water first.',
      left_in_source: 'Some water would stay in the sluice and run off. Send every unit to a row or a bed.',
      overflow: 'One gate would let through more than its plants need. A tree needs 1 unit, a sapling half a unit.',
      source_empty: 'Every unit already has a place. Take one back with minus if you want to move it.',
      deal_hint: 'Try sharing them out like cards, round and round, and skip a gate once it has all it needs.',
      dealing: 'Watch: one unit to each gate, round and round, skipping any that has enough.',
      not_yet: 'That is not quite fair yet. Count the plants behind each gate and try again.',
    },
  },
  {
    quest: 'q_fields_02', stage: 'share', target: 'poi_cellar_hatch', challenge: 'flume_plan', device: CELLAR_FLUMES, title: "The cellar's gates",
    source: 'cellar', branch: 'flume',
    branches: [{ name: 'short flume', icon: '🌾' }, { name: 'middle flume', icon: '🌾' }, { name: 'long flume', icon: '🌾' }],
    plan: 'Plan: 1 unit for every step of flume. 2 for the short one, 4 for the middle one, 6 for the long one.',
    text: {
      intro: 'Each step of flume holds 1 unit of water. Set each gate, then open them.',
      all_shut: 'All three gates are still shut. Give every flume some water first.',
      left_in_source: 'Some water would stay in the cellar, and the steps would stay under water. Send every unit to a flume.',
      overflow: 'One flume would get more than it holds, and it would spill before it reaches the fields. Each step holds 1 unit.',
      source_empty: 'Every unit already has a flume. Take one back with minus if you want to move it.',
      deal_hint: 'Try sharing them out like cards, round and round, and skip a flume once it is full.',
      dealing: 'Watch: one unit to each flume, round and round, skipping any that is full.',
      not_yet: 'That does not fill the flumes yet. Count the steps of each flume and try again.',
    },
  },
  {
    quest: 'q_fields_04', stage: 'share', target: 'poi_counting_stone', challenge: 'stone_plan', device: COUNTING_STONE, title: "The counting stone's rings",
    source: 'basin', branch: 'ring',
    branches: [{ name: 'ring of 3 beats', icon: '🔔' }, { name: 'ring of 4 beats', icon: '🔔' }, { name: 'ring of 6 beats', icon: '🔔' }],
    plan: 'Plan: 1 unit for every cup. 4 cups on the ring of 3 beats, 3 on the ring of 4, and 2 on the ring of 6.',
    text: {
      intro: 'Every cup on a ring takes 1 unit of water. Set each gate, then open them.',
      all_shut: 'All three gates are still shut. Give every ring some water first.',
      left_in_source: 'Some water would stay in the basin, and the stone would not run true. Send every unit to a ring.',
      overflow: 'One ring would get more water than it has cups, and it would spill. Count the cups on that ring.',
      source_empty: 'Every unit already has a ring. Take one back with minus if you want to move it.',
      deal_hint: 'Try sharing them out like cards, round and round, and skip a ring once every cup is full.',
      dealing: 'Watch: one unit to each ring, round and round, skipping any ring that is full.',
      not_yet: 'That does not fill the cups yet. Count the cups on each ring and try again.',
    },
  },
];

/**
 * The listening station's beat board (chapter 2, quest 1): 12 bells, one per
 * beat; the chime-wings chime every 3 beats. The crow's tapping (every 4
 * beats) is the second pattern some questions compare it with.
 */
export const CHIME_RHYTHM: RhythmDef = { id: 'listening_station_01', beats: 12, every: 3 };
export const CROW_TAPS: RhythmDef = { id: 'crow_taps', beats: 12, every: 4 };

/** The loose shutter on the mill hut (chapter 2, quest 2): it knocks in the breeze every 4 beats (the crow's "drummer"). */
export const SHUTTER_RHYTHM: RhythmDef = {
  id: 'shutter_board_01', beats: 12, every: 4,
  voice: { who: 'shutter', plural: false, does: 'knocks', did: 'knocked', noun: 'knock' },
};

/** The second post's record (chapter 2, quest 4), copied onto the station's board: it rang every 3 beats, like the chime-wings. */
export const RECORD_RHYTHM: RhythmDef = {
  id: 'record_board_01', beats: 12, every: 3,
  voice: { who: 'second post', plural: false, does: 'rings', did: 'rang', noun: 'ring' },
};

/** Something the explorer builds with the build tools inside an outline (every cell must hold a block): its quest, question, where it is looked at, and its cells. */
export interface BuildSiteDef {
  readonly id: string;
  readonly quest: string;
  readonly challenge: string;
  readonly target: string;
  readonly cells: () => readonly (readonly [number, number, number])[];
}

/** The orchard's old sluice (chapter 3, quest 3): its water arrives in surges, every 3 beats, the same rhythm as the chime-wings. */
export const SLUICE_RHYTHM: RhythmDef = {
  id: 'sluice_board_01', beats: 12, every: 3,
  voice: { who: 'sluice', plural: false, does: 'surges', did: 'surged', noun: 'surge' },
};

/** The roots under the grassland edge (chapter 4, quest 2): they creak and shift every 4 beats, a different rhythm from the chime-wings. */
export const ROOT_RHYTHM: RhythmDef = {
  id: 'roots_board_01', beats: 12, every: 4,
  voice: { who: 'roots', plural: true, does: 'creak', did: 'creaked', noun: 'creak' },
};

/** Something under the old barn (chapter 5, quest 3): it hums every 6 beats, every second chime of the chime-wings. */
export const HUM_RHYTHM: RhythmDef = {
  id: 'hum_board_01', beats: 12, every: 6,
  voice: { who: 'hum', plural: false, does: 'hums', did: 'hummed', noun: 'hum' },
};

/** The second listening post (chapter 2, quest 3): built by the explorer on the staked plot, finished once every cell holds a block. */
export const SECOND_POST_PROJECT: BuildSiteDef = { id: 'second_post_01', quest: 'q_notes_03', challenge: 'post_plan', target: 'poi_post_plot', cells: secondPostCells };
/** The two sapling beds by the orchard (chapter 3, quest 2). */
export const ORCHARD_BEDS_PROJECT: BuildSiteDef = { id: 'orchard_beds_01', quest: 'q_orchard_02', challenge: 'beds_plan', target: 'poi_bed_plot', cells: orchardBedCells };
/** The waymarker at the end of the field mouse's path, by the flower patch (chapter 4, quest 1). */
export const END_MARKER_PROJECT: BuildSiteDef = { id: 'end_marker_01', quest: 'q_map_01', challenge: 'path_plan', target: 'poi_flower_patch', cells: endMarkerCells };
/** The waymarkers every 4 steps along the path (chapter 4, quest 3). */
export const PATH_MARKERS_PROJECT: BuildSiteDef = { id: 'path_markers_01', quest: 'q_map_03', challenge: 'markers_plan', target: 'poi_old_stump', cells: pathMarkerCells };
/** The flag where the root ridge will surface tomorrow (chapter 4, quest 4). */
export const RIDGE_FLAG_PROJECT: BuildSiteDef = { id: 'ridge_flag_01', quest: 'q_map_04', challenge: 'ridge_plan', target: 'poi_root_ridge', cells: ridgeFlagCells };
/** The two props under the old barn's sagging beam (chapter 5, quest 1). */
export const BARN_PROPS_PROJECT: BuildSiteDef = { id: 'barn_props_01', quest: 'q_fields_01', challenge: 'props_plan', target: 'poi_cellar_hatch', cells: barnPropCells };
export const BUILD_SITES: readonly BuildSiteDef[] = [SECOND_POST_PROJECT, ORCHARD_BEDS_PROJECT, END_MARKER_PROJECT, PATH_MARKERS_PROJECT, RIDGE_FLAG_PROJECT, BARN_PROPS_PROJECT];

/** A beat board set at a station: its quest (finished by listening with it), its question and its rhythm. */
export interface BoardDef {
  readonly quest: string;
  /** where its panel opens */
  readonly target: string;
  readonly challenge: string;
  readonly rhythm: RhythmDef;
}

/** The listening station's boards, in story order: the chime-wings' row, the shutter's, then the second post's record. */
export const BOARDS: readonly BoardDef[] = [
  { quest: 'q_notes_01', target: 'poi_listening_station', challenge: 'listen_plan', rhythm: CHIME_RHYTHM },
  { quest: 'q_notes_02', target: 'poi_listening_station', challenge: 'knock_plan', rhythm: SHUTTER_RHYTHM },
  { quest: 'q_notes_04', target: 'poi_listening_station', challenge: 'record_plan', rhythm: RECORD_RHYTHM },
  { quest: 'q_orchard_03', target: 'poi_sluice', challenge: 'surge_plan', rhythm: SLUICE_RHYTHM },
  { quest: 'q_map_02', target: 'poi_root_ridge', challenge: 'roots_plan', rhythm: ROOT_RHYTHM },
  { quest: 'q_fields_03', target: 'poi_cellar_hatch', challenge: 'hum_plan', rhythm: HUM_RHYTHM },
];
