/**
 * Turn-based encounters, with the numbers from content/SLICE_CONTRACT.json
 * (checked by content validation), and every sentence the encounter panel
 * shows and reads aloud. The sentences are fixed (no number is filled in
 * while playing), so each one can be recorded once.
 */
import type { ActionType, EncounterDef, Refusal } from '../domain/magic/encounter.ts';

/**
 * The old regulator by the stream (slice beat 6). Its store is packed full,
 * so it thumps; each thump makes the explorer a little dizzy (steadiness
 * goes down). The explorer brings the thump down to zero with energy from a
 * lantern, and can draw more energy out of the regulator's own store: the
 * energy is moved, never made.
 */
export const REGULATOR: EncounterDef = {
  id: 'regulator_01',
  rules: {
    maxVitality: 60, maxEnergy: 6, pulseDamage: 6, stabilizeCost: 2, stabilizeReduction: 2,
    protectCost: 1, restoreCost: 2, restoreAmount: 12, calibrateMaxTransfer: 3,
  },
  start: { vitality: 60, energy: 3, reservoir: 12, disturbance: 6, protectedNext: false, outcome: 'active', turn: 0 },
};

export const ENCOUNTERS: readonly EncounterDef[] = [REGULATOR];

/** The regulator's dial: one mark for each unit its full store holds, and one turn of the dial lets out one section. */
export const REGULATOR_DIAL = {
  marks: REGULATOR.start.reservoir,
  sections: REGULATOR.start.reservoir / REGULATOR.rules.calibrateMaxTransfer,
} as const;

/** What a drawn turn did, for its sentence: a whole section, only what the lantern had room for, or the store's last energy. */
export type DrawKind = 'section' | 'room' | 'last';

export interface EncounterText {
  readonly title: string;
  readonly intro: string;
  readonly choose: string;
  readonly resumed: string;
  /** each move's button name and what it does (read when the move is picked) */
  readonly name: Readonly<Record<ActionType, string>>;
  readonly about: Readonly<Record<ActionType, string>>;
  /** what a committed move did */
  readonly did: Readonly<Record<Exclude<ActionType, 'calibrate'>, string>>;
  readonly drew: Readonly<Record<DrawKind, string>>;
  readonly pulseHit: string;
  readonly pulseShielded: string;
  readonly won: string;
  readonly stuck: string;
  readonly lost: string;
  readonly retried: string;
  readonly left: string;
  /** why a move cannot be picked now (nothing is spent) */
  readonly refused: Readonly<Record<Exclude<Refusal, 'not_active'>, string>>;
  readonly tryDrawing: string;
}

/** Every sentence of an encounter, from its own rules. */
export function encounterText(def: EncounterDef): EncounterText {
  const r = def.rules;
  return {
    title: 'The old regulator',
    intro: 'Bring the thump down to zero, and the regulator will be calm again.',
    choose: 'Choose a move, then press Go.',
    resumed: 'The regulator is still thumping, just as you left it.',
    name: { stabilize: 'Calm it', protect: 'Shield', restore: 'Warm glow', calibrate: 'Draw energy' },
    about: {
      stabilize: `Calm it: uses ${r.stabilizeCost} energy from your lantern. The thump gets ${r.stabilizeReduction} weaker.`,
      protect: `Shield: uses ${r.protectCost} energy. The next thump cannot reach you.`,
      restore: `Warm glow: uses ${r.restoreCost} energy. Your steadiness goes back up by ${r.restoreAmount}.`,
      calibrate: `Draw energy: work out the regulator's dial, and up to ${r.calibrateMaxTransfer} energy flows from its store into your lantern.`,
    },
    did: {
      stabilize: 'You hold up your lantern, and the regulator calms a little. Its thump is weaker.',
      protect: 'A shimmering shield wraps around you.',
      restore: "Your lantern's warm glow steadies you.",
    },
    drew: {
      section: `The dial turns one section, and ${r.calibrateMaxTransfer} energy flows into your lantern.`,
      room: 'The dial turns one section, but your lantern only had room for part of it. The rest stays in the store.',
      last: 'The dial turns, and the last of the energy in the store flows into your lantern.',
    },
    pulseHit: 'Thump! The pulse makes you a little dizzy.',
    pulseShielded: 'Thump! Your shield takes the pulse.',
    won: 'The thumping stops. The regulator hums softly, calm at last.',
    stuck: "There is not enough energy left to calm it this time. Let's try again from the start.",
    lost: "Whoa, too dizzy to go on! Let's take a breath and try again from the start.",
    retried: 'Back to the start: the regulator is thumping just as before.',
    left: 'You step back. The regulator keeps thumping until you come back.',
    refused: {
      not_enough_energy: 'Your lantern does not have enough energy for that.',
      lantern_full: 'Your lantern is already full.',
      store_empty: "The regulator's store is empty.",
    },
    tryDrawing: "You can draw more energy from the regulator's store.",
  };
}

export const REGULATOR_TEXT: EncounterText = encounterText(REGULATOR);

/** Which sentence a draw gets: a whole section, less because the lantern was nearly full, or less because the store ran out. */
export function drawKind(def: EncounterDef, transferred: number, reservoirBefore: number): DrawKind {
  if (transferred >= def.rules.calibrateMaxTransfer) return 'section';
  return transferred >= reservoirBefore ? 'last' : 'room';
}

/** Every sentence above, once each (for the voice recorder and its checks). */
export function encounterLines(t: EncounterText): string[] {
  const out = [
    t.intro, t.choose, t.resumed, ...Object.values(t.about), ...Object.values(t.did), ...Object.values(t.drew),
    t.pulseHit, t.pulseShielded, t.won, t.stuck, t.lost, t.retried, t.left, ...Object.values(t.refused), t.tryDrawing,
  ];
  return [...new Set(out)];
}
