/**
 * Avatar kinematics against the solid-cell grid: axis-separated swept AABB
 * with sub-steps (no tunnelling), gravity, jump, one-cell step-up, and a
 * gentle rescue if the avatar ends up in deep water.
 */
import type { Box, Vec3i } from './grid.ts';

export const AVATAR = { halfWidth: 0.3, height: 0.9 } as const;
export const MOVE = {
  speed: 4.2,
  gravity: 22,
  jumpVelocity: 7.2,
  maxFall: 18,
  maxSubstep: 0.2,
  stepHeight: 1,
} as const;

export interface AvatarState {
  /** feet centre */
  readonly pos: readonly [number, number, number];
  readonly velY: number;
  readonly onGround: boolean;
  /** radians, 0 = facing +z */
  readonly heading: number;
  /** last safe standing place (dry ground) */
  readonly safe: readonly [number, number, number];
}

export interface MoveInput {
  /** desired horizontal direction in world space, length ≤ 1 */
  readonly x: number;
  readonly z: number;
  readonly jump: boolean;
}

export interface MoveWorld {
  isSolid(c: Vec3i): boolean;
  /** true when the column at (x, z) is stream water */
  isWaterColumn(x: number, z: number): boolean;
  readonly waterSurfaceY: number;
}

export type MoveEvent = 'landed' | 'jumped' | 'rescued';

export const avatarBox = (pos: readonly [number, number, number]): Box => ({
  min: [pos[0] - AVATAR.halfWidth, pos[1], pos[2] - AVATAR.halfWidth],
  max: [pos[0] + AVATAR.halfWidth, pos[1] + AVATAR.height, pos[2] + AVATAR.halfWidth],
});

const EPS = 1e-4;

function boxHitsSolid(world: MoveWorld, b: Box): boolean {
  const x0 = Math.floor(b.min[0] + EPS), x1 = Math.floor(b.max[0] - EPS);
  const y0 = Math.floor(b.min[1] + EPS), y1 = Math.floor(b.max[1] - EPS);
  const z0 = Math.floor(b.min[2] + EPS), z1 = Math.floor(b.max[2] - EPS);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
    if (world.isSolid([x, y, z])) return true;
  }
  return false;
}

export const fits = (world: MoveWorld, pos: readonly [number, number, number]): boolean => !boxHitsSolid(world, avatarBox(pos));

export function initialAvatar(spawn: readonly [number, number, number], heading = 0): AvatarState {
  return { pos: [...spawn], velY: 0, onGround: true, heading, safe: [...spawn] };
}

export function stepAvatar(world: MoveWorld, s: AvatarState, input: MoveInput, dt: number): { state: AvatarState; events: MoveEvent[] } {
  const events: MoveEvent[] = [];
  let [x, y, z] = s.pos;
  let velY = s.velY;
  let onGround = s.onGround;
  let heading = s.heading;

  const len = Math.hypot(input.x, input.z);
  const dirX = len > 1 ? input.x / len : input.x;
  const dirZ = len > 1 ? input.z / len : input.z;
  if (len > 0.05) heading = Math.atan2(dirX, dirZ);

  if (input.jump && onGround) {
    velY = MOVE.jumpVelocity;
    onGround = false;
    events.push('jumped');
  }

  const steps = Math.max(1, Math.ceil((dt * Math.max(MOVE.speed, MOVE.maxFall)) / MOVE.maxSubstep));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    // horizontal, axis by axis, with automatic one-cell step-up while grounded
    for (const axis of [0, 2] as const) {
      const d = (axis === 0 ? dirX : dirZ) * MOVE.speed * h;
      if (d === 0) continue;
      const tryPos: [number, number, number] = axis === 0 ? [x + d, y, z] : [x, y, z + d];
      if (fits(world, tryPos)) {
        if (axis === 0) x += d; else z += d;
        continue;
      }
      const stepped: [number, number, number] = [tryPos[0], Math.floor(y + EPS) + MOVE.stepHeight, tryPos[2]];
      if (onGround && stepped[1] - y <= MOVE.stepHeight + EPS && fits(world, stepped)) {
        [x, y, z] = stepped;
      }
    }
    // vertical
    velY = Math.max(-MOVE.maxFall, velY - MOVE.gravity * h);
    const dy = velY * h;
    if (fits(world, [x, y + dy, z])) {
      y += dy;
      onGround = false;
    } else {
      if (velY < 0) {
        y = Math.floor(y + dy) + 1; // rest on top of the cell below
        if (!fits(world, [x, y, z])) y = Math.ceil(y - EPS);
        if (!onGround) events.push('landed');
        onGround = true;
      }
      velY = 0;
    }
    // ground probe so walking off an edge starts a fall
    if (onGround && fits(world, [x, y - 0.05, z])) onGround = false;
  }

  let safe = s.safe;
  const inWater = world.isWaterColumn(Math.floor(x), Math.floor(z));
  if (inWater && y < world.waterSurfaceY - 0.25) {
    [x, y, z] = safe;
    velY = 0;
    onGround = true;
    events.push('rescued');
  } else if (onGround && !inWater) {
    safe = [x, y, z];
  }
  return { state: { pos: [x, y, z], velY, onGround, heading, safe }, events };
}
