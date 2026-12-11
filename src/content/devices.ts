/**
 * Devices that share out a stored source (src/domain/magic/flow.ts), with the
 * numbers from content/SLICE_CONTRACT.json (checked by content validation).
 */
import type { FlowDeviceDef } from '../domain/magic/flow.ts';

/** The water wheel's tank: 12 stored units, shared between three equal garden troughs. */
export const WHEEL_DEVICE: FlowDeviceDef = { id: 'wheel_01', source: 12, shares: [4, 4, 4] };

export const DEVICES: readonly FlowDeviceDef[] = [WHEEL_DEVICE];
