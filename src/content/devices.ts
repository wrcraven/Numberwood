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
