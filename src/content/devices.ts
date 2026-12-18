/**
 * Devices that share out a stored source (src/domain/magic/flow.ts), with the
 * numbers from content/SLICE_CONTRACT.json (checked by content validation).
 */
import type { FlowDeviceDef } from '../domain/magic/flow.ts';
import type { RhythmDef } from '../domain/magic/rhythm.ts';

/** The water wheel's tank: 12 stored units, shared between three equal garden troughs. */
export const WHEEL_DEVICE: FlowDeviceDef = { id: 'wheel_01', source: 12, shares: [4, 4, 4] };

export const DEVICES: readonly FlowDeviceDef[] = [WHEEL_DEVICE];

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

/** The second listening post (chapter 2, quest 3): built by the explorer on the staked plot, finished once every cell holds a block. */
export const SECOND_POST_PROJECT = { id: 'second_post_01', quest: 'q_notes_03', challenge: 'post_plan' } as const;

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
];
