/**
 * Authored story data (quests, dialogue triggers, journal) and the pure rules
 * that apply them. Quest stages only move forward; journal and flags are
 * de-duplicated, so repeating a conversation never changes state twice.
 */

export type JournalKind = 'observation' | 'report' | 'theory';

/** short sound cues a line can start (src/audio/cues.ts) */
export const LINE_CUES = ['flap', 'squeak', 'chime'] as const;
export type LineCue = (typeof LINE_CUES)[number];

export interface Line {
  readonly speaker: string | null;
  readonly text: string;
  /** a sound heard as the line appears (the flap's click, the moss carrier's squeak, the hedgehog's chime) */
  readonly cue?: LineCue;
}

/** Where a resident stands once a story flag is set (e.g. the field mouse follows the thrum across the stream). */
export interface NpcStation {
  readonly flag: string;
  readonly position: readonly [number, number, number];
  readonly facing: number;
}

export interface NpcDef {
  readonly id: string;
  readonly roleLabel: string;
  readonly species: string;
  /** where the resident stands before any station applies */
  readonly position: readonly [number, number, number];
  readonly facing: number;
  readonly talkRadius: number;
  readonly fallbackLines: readonly string[];
  /** later places, in story order: the last one whose flag is set wins */
  readonly stations: readonly NpcStation[];
}

export interface InspectableDef {
  readonly id: string;
  readonly position: readonly [number, number, number];
  readonly radius: number;
  readonly actionLabel: string;
}

export interface JournalDef {
  readonly id: string;
  readonly kind: JournalKind;
  readonly text: string;
}

/**
 * What a guided repair must have before it counts as done (SLICE_CONTRACT
 * bridge.completion_requires, plus the wheel's "commit only actual correct
 * allocation": every stored unit reaches a branch, each branch gets its share).
 */
export type CompletionRequirement = 'matched_components' | 'learning_resolution' | 'energy_configuration' | 'walkable_connection' | 'allocation_matched' | 'encounter_won' | 'habitat_placed' | 'pattern_matched' | 'site_built';
export const COMPLETION_REQUIREMENTS: readonly CompletionRequirement[] = ['matched_components', 'learning_resolution', 'energy_configuration', 'walkable_connection', 'allocation_matched', 'encounter_won', 'habitat_placed', 'pattern_matched', 'site_built'];

/**
 * How a quest is finished: one atomic transaction, run when the player talks
 * to the quest giver in `stage`, or (for an encounter) by the winning move.
 */
export interface CompletionDef {
  /** the stage in which talking (or winning the encounter) completes the quest */
  readonly stage: string;
  /** what the work is about: the zone of a guided build (the bridge deck), a device (the wheel's tank) or an encounter */
  readonly project: string;
  /** learning context whose single-use token the completion consumes (null: no question is part of it, like a habitat) */
  readonly challenge: string | null;
  /** story effects applied once, with the reward */
  readonly event: string;
  readonly rewardXp: number;
  readonly requires: readonly CompletionRequirement[];
}

export interface QuestDef {
  readonly id: string;
  /** shown above the objective, and in the journal once finished ("The broken crossing") */
  readonly title: string;
  /** the title once the quest is done ("The crossing is open") */
  readonly doneTitle: string;
  readonly version: number;
  /** target: the NPC or inspectable the guide arrow points to during this stage (null: the story rests, no arrow) */
  readonly stages: readonly { readonly id: string; readonly objective: string; readonly target: string | null }[];
  readonly initialStage: string;
  readonly rewardReceiptId: string;
  readonly completion: CompletionDef | null;
  /** the quest only appears once this flag is set (null: from the start) */
  readonly opensWith: string | null;
}

/**
 * A resident who walks an authored route (out, a pause, back, a pause) once
 * a story flag is set, e.g. the first resident to use the repaired crossing.
 */
export interface WalkerDef {
  readonly id: string;
  readonly roleLabel: string;
  readonly species: string;
  readonly appearsWithFlag: string;
  /** cells per second */
  readonly speed: number;
  /** seconds spent at each end of the route */
  readonly pause: number;
  /** column-centre points [x, z]; the walker stands on whatever is walkable there */
  readonly route: readonly (readonly [number, number])[];
}

export interface Condition {
  readonly quest?: string;
  readonly stageIn?: readonly string[];
  readonly flagsAll?: readonly string[];
  readonly flagsNone?: readonly string[];
}

export interface Effects {
  readonly setStage?: { readonly quest: string; readonly stage: string };
  readonly advanceIf?: { readonly quest: string; readonly from: readonly string[]; readonly to: string };
  readonly addFlags?: readonly string[];
  readonly addJournal?: readonly string[];
  /** open a maths challenge for this world context once the lines are read */
  readonly requestChallenge?: string;
  /** run this quest's completion transaction (the lines are only spoken if it succeeds) */
  readonly completeQuest?: string;
  /** open (or resume) this encounter once the lines are read */
  readonly startEncounter?: string;
}

/**
 * A maths question asked by a quest: while the quest is in `stage`, until its
 * plan is used (then `resolvedEvent` moves the story on). A repeatable one is
 * asked again each time an encounter's move needs it, and moves no story.
 */
export interface ChallengeDef {
  readonly id: string;
  readonly quest: string;
  readonly stage: string;
  /** null for a repeatable question */
  readonly resolvedEvent: string | null;
  readonly repeatable: boolean;
}

/** A turn-based encounter played at a place while its quest is in `stage`; winning it finishes the quest. */
export interface EncounterStoryDef {
  readonly id: string;
  readonly quest: string;
  readonly stage: string;
  /** the place it is played at (the guide arrow and the camera look here) */
  readonly target: string;
  /** the place's button while the encounter can be played ("Calm the regulator") */
  readonly actionLabel: string;
  /** the repeatable question a draw from the store needs */
  readonly drawChallenge: string;
}

/**
 * A creature that chooses to come along once its flag is set (its record is
 * made with it, exactly once), and the habitat it can live in: a piece from
 * the builder's kit, unlocked when it joins, that the explorer places on
 * their own meadow. A placed habitat answers to the habitat's id as a place.
 */
export interface CompanionDef {
  readonly id: string;
  readonly species: string;
  readonly roleLabel: string;
  readonly joinsWithFlag: string;
  readonly habitat: {
    /** the place id a placed habitat answers to (talks and the guide arrow use it) */
    readonly id: string;
    /** the builder's-kit piece it lives in */
    readonly piece: string;
    /** the button by a habitat it does not live in yet, and by its home */
    readonly showLabel: string;
    readonly visitLabel: string;
    /** where the guide arrow points while no habitat is placed yet */
    readonly fallbackTarget: string;
  };
}

export interface TriggerDef {
  readonly id: string;
  readonly target: string;
  readonly when: Condition;
  readonly lines: readonly Line[];
  readonly effects: Effects;
}

export interface StoryDefs {
  readonly chapter: string;
  readonly npcs: readonly NpcDef[];
  readonly inspectables: readonly InspectableDef[];
  readonly journal: ReadonlyMap<string, JournalDef>;
  readonly flags: ReadonlySet<string>;
  readonly quests: ReadonlyMap<string, QuestDef>;
  readonly triggers: readonly TriggerDef[];
  /** effects applied by game systems (e.g. a resolved challenge), not by talking */
  readonly events: ReadonlyMap<string, Effects>;
  readonly challenges: ReadonlyMap<string, ChallengeDef>;
  readonly encounters: ReadonlyMap<string, EncounterStoryDef>;
  readonly walkers: readonly WalkerDef[];
  readonly companions: readonly CompanionDef[];
}

export interface StoryState {
  readonly quests: Readonly<Record<string, { readonly stage: string; readonly version: number }>>;
  readonly flags: readonly string[];
  /** journal entry ids in the order they were learned */
  readonly journal: readonly string[];
}

// ---------------------------------------------------------------- validation

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strArr = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');
const vec3 = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const ID = /^[a-z][a-z0-9_]*$/;
const MAX_LINE = 220;

export type Validated<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const CHAPTER_LISTS = ['npcs', 'inspectables', 'journal_entries', 'flags', 'quests', 'triggers', 'challenges', 'encounters', 'events', 'walkers', 'companions'] as const;

/**
 * One story from several chapter files (each with the same schema). Lists are
 * joined in chapter order, except triggers: a later chapter's come first, so
 * that where an old "after the quest" line and a new quest both match (the
 * hedgehog after chapter 1), the newer story speaks. Ids must still be unique
 * across chapters (validateStory checks).
 */
export function mergeChapters(chapters: readonly unknown[]): unknown {
  const objs = chapters.filter(isObj);
  if (objs.length !== chapters.length || objs.length === 0) return chapters[0];
  const out: Record<string, unknown> = { schema_version: objs[0]!.schema_version, chapter: objs.map((c) => c.chapter).join('+'), status: objs[0]!.status };
  for (const key of CHAPTER_LISTS) {
    const lists = objs.map((c) => (Array.isArray(c[key]) ? (c[key] as unknown[]) : []));
    out[key] = (key === 'triggers' ? [...lists].reverse() : lists).flat();
  }
  // a later chapter can move an earlier chapter's resident: its npc_stations are added to that resident's own stations (in order, so later ones win)
  const npcs = (out.npcs as unknown[]).map((n) => (isObj(n) ? { ...n, stations: Array.isArray(n.stations) ? [...(n.stations as unknown[])] : [] } : n));
  for (const c of objs) {
    for (const st of Array.isArray(c.npc_stations) ? c.npc_stations : []) {
      const npc = isObj(st) ? npcs.find((n) => isObj(n) && n.id === st.npc) : undefined;
      if (isObj(st) && isObj(npc)) (npc.stations as unknown[]).push({ flag: st.flag, position: st.position, facing: st.facing });
      else out.schema_version = -1; // a station for a resident nobody defines
    }
  }
  out.npcs = npcs;
  if (objs.some((c) => c.schema_version !== out.schema_version)) out.schema_version = -1;
  return out;
}

export function validateStory(raw: unknown): Validated<StoryDefs> {
  const errors: string[] = [];
  if (!isObj(raw) || raw.schema_version !== 1) return { ok: false, errors: ['story: schema_version must be 1'] };
  const ids = new Set<string>();
  const claim = (id: unknown, where: string): id is string => {
    if (typeof id !== 'string' || !ID.test(id)) return void errors.push(`${where}: bad id ${String(id)}`), false;
    if (ids.has(id)) errors.push(`${where}: duplicate id ${id}`);
    ids.add(id);
    return true;
  };
  const text = (t: unknown, where: string): string => {
    if (typeof t !== 'string' || t.trim() === '') errors.push(`${where}: text required`);
    else if (t.length > MAX_LINE) errors.push(`${where}: line longer than ${MAX_LINE} characters`);
    return typeof t === 'string' ? t : '';
  };

  const npcs: NpcDef[] = [];
  for (const [i, n] of (Array.isArray(raw.npcs) ? raw.npcs : []).entries()) {
    if (!isObj(n) || !claim(n.id, `npcs[${i}]`)) continue;
    if (!vec3(n.position)) errors.push(`${n.id}: position`);
    if (typeof n.role_label !== 'string' || typeof n.species !== 'string') errors.push(`${n.id}: role_label/species`);
    if (typeof n.talk_radius !== 'number' || n.talk_radius <= 0 || n.talk_radius > 5) errors.push(`${n.id}: talk_radius`);
    const fb = strArr(n.fallback_lines) ? n.fallback_lines : [];
    if (fb.length === 0) errors.push(`${n.id}: needs at least one fallback line`);
    fb.forEach((l, j) => text(l, `${n.id}.fallback_lines[${j}]`));
    const stations: NpcStation[] = [];
    for (const [j, st] of (Array.isArray(n.stations) ? n.stations : []).entries()) {
      if (!isObj(st) || !vec3(st.position) || typeof st.flag !== 'string') {
        errors.push(`${n.id}.stations[${j}]: needs a flag and a position`);
        continue;
      }
      stations.push({ flag: st.flag, position: st.position, facing: typeof st.facing === 'number' ? st.facing : 0 });
    }
    if (n.stations !== undefined && !Array.isArray(n.stations)) errors.push(`${n.id}: stations must be a list`);
    npcs.push({
      id: n.id, roleLabel: String(n.role_label), species: String(n.species), position: vec3(n.position) ? n.position : [0, 0, 0],
      facing: typeof n.facing === 'number' ? n.facing : 0, talkRadius: Number(n.talk_radius), fallbackLines: fb, stations,
    });
  }
  const inspectables: InspectableDef[] = [];
  for (const [i, p] of (Array.isArray(raw.inspectables) ? raw.inspectables : []).entries()) {
    if (!isObj(p) || !claim(p.id, `inspectables[${i}]`)) continue;
    if (!vec3(p.position)) errors.push(`${p.id}: position`);
    inspectables.push({ id: p.id, position: vec3(p.position) ? p.position : [0, 0, 0], radius: Number(p.radius), actionLabel: text(p.action_label, `${p.id}.action_label`) });
  }
  const journal = new Map<string, JournalDef>();
  for (const [i, j] of (Array.isArray(raw.journal_entries) ? raw.journal_entries : []).entries()) {
    if (!isObj(j) || !claim(j.id, `journal[${i}]`)) continue;
    if (j.kind !== 'observation' && j.kind !== 'report' && j.kind !== 'theory') errors.push(`${j.id}: kind must be observation, report or theory`);
    journal.set(j.id, { id: j.id, kind: j.kind as JournalKind, text: text(j.text, `${j.id}.text`) });
  }
  const flags = new Set<string>();
  for (const f of strArr(raw.flags) ? raw.flags : []) if (claim(f, 'flags')) flags.add(f);
  for (const n of npcs) for (const st of n.stations) if (!flags.has(st.flag)) errors.push(`${n.id}: station flag ${st.flag} is not a flag`);
  const quests = new Map<string, QuestDef>();
  for (const [i, q] of (Array.isArray(raw.quests) ? raw.quests : []).entries()) {
    if (!isObj(q) || !claim(q.id, `quests[${i}]`)) continue;
    const stages = Array.isArray(q.stages)
      ? q.stages.filter(isObj).map((s) => ({ id: String(s.id), objective: text(s.objective, `${q.id}.objective`), target: s.target === null ? null : String(s.target) }))
      : [];
    if (stages.length === 0) errors.push(`${q.id}: no stages`);
    if (new Set(stages.map((s) => s.id)).size !== stages.length) errors.push(`${q.id}: duplicate stage`);
    if (!stages.some((s) => s.id === q.initial_stage)) errors.push(`${q.id}: initial_stage not a stage`);
    if (!Number.isSafeInteger(q.version) || (q.version as number) < 1) errors.push(`${q.id}: version`);
    if (typeof q.reward_receipt_id !== 'string' || !ID.test(q.reward_receipt_id)) errors.push(`${q.id}: reward_receipt_id`);
    if (typeof q.why_the_child_cares !== 'string' || q.why_the_child_cares.length < 10) errors.push(`${q.id}: why_the_child_cares required`);
    let completion: CompletionDef | null = null;
    if (q.completion !== undefined) {
      const c = isObj(q.completion) ? q.completion : {};
      const requires = strArr(c.requires) ? c.requires : [];
      for (const r of requires) if (!(COMPLETION_REQUIREMENTS as readonly string[]).includes(r)) errors.push(`${q.id}.completion: unknown requirement ${r}`);
      if (requires.length === 0) errors.push(`${q.id}.completion: requires at least one check`);
      if (!Number.isSafeInteger(c.reward_xp) || (c.reward_xp as number) <= 0) errors.push(`${q.id}.completion: reward_xp must be a positive whole number`);
      if (!stages.some((s) => s.id === c.stage)) errors.push(`${q.id}.completion: stage ${String(c.stage)} is not a stage`);
      const challenge = c.challenge === null || c.challenge === undefined ? null : String(c.challenge);
      if (challenge === null && (requires.includes('learning_resolution') || requires.includes('energy_configuration'))) errors.push(`${q.id}.completion: a plan check needs its challenge`);
      completion = {
        stage: String(c.stage), project: String(c.project), challenge, event: String(c.event),
        rewardXp: Number(c.reward_xp), requires: requires as CompletionRequirement[],
      };
    }
    const title = text(q.title, `${q.id}.title`);
    const doneTitle = q.done_title === undefined ? title : text(q.done_title, `${q.id}.done_title`);
    let opensWith: string | null = null;
    if (q.opens_with !== undefined && q.opens_with !== null) {
      if (typeof q.opens_with !== 'string' || !flags.has(q.opens_with)) errors.push(`${q.id}: opens_with ${String(q.opens_with)} is not a flag`);
      else opensWith = q.opens_with;
    }
    quests.set(q.id, {
      id: q.id, title, doneTitle, version: Number(q.version), stages, initialStage: String(q.initial_stage), rewardReceiptId: String(q.reward_receipt_id), completion, opensWith,
    });
  }

  const receiptIds = [...quests.values()].map((q) => q.rewardReceiptId);
  if (new Set(receiptIds).size !== receiptIds.length) errors.push('quests: every quest needs its own reward_receipt_id');
  const companions: CompanionDef[] = [];
  for (const [i, c] of (Array.isArray(raw.companions) ? raw.companions : []).entries()) {
    if (!isObj(c) || !claim(c.id, `companions[${i}]`)) continue;
    const h = isObj(c.habitat) ? c.habitat : {};
    if (typeof c.joins_with_flag !== 'string' || !flags.has(c.joins_with_flag)) errors.push(`${c.id}: unknown flag ${String(c.joins_with_flag)}`);
    if (typeof c.species !== 'string' || typeof h.piece !== 'string') errors.push(`${c.id}: species/habitat.piece`);
    if (typeof h.id !== 'string' || !claim(h.id, `${c.id}.habitat`)) continue;
    companions.push({
      id: c.id, species: String(c.species), roleLabel: text(c.role_label, `${c.id}.role_label`), joinsWithFlag: String(c.joins_with_flag),
      habitat: {
        id: h.id, piece: String(h.piece), showLabel: text(h.show_label, `${c.id}.habitat.show_label`), visitLabel: text(h.visit_label, `${c.id}.habitat.visit_label`),
        fallbackTarget: String(h.fallback_target),
      },
    });
  }
  const targets = new Set([...npcs.map((n) => n.id), ...inspectables.map((p) => p.id), ...companions.map((c) => c.habitat.id)]);
  for (const c of companions) if (!inspectables.some((p) => p.id === c.habitat.fallbackTarget)) errors.push(`${c.id}: habitat.fallback_target must be a place`);
  const speakers = new Set(npcs.map((n) => n.id));
  for (const q of quests.values()) for (const st of q.stages) if (st.target !== null && !targets.has(st.target)) errors.push(`${q.id}.${st.id}: guide target ${st.target} is not a resident or place`);
  const stageOk = (quest: string | undefined, stage: string, where: string) => {
    const q = quest ? quests.get(quest) : undefined;
    if (!q) errors.push(`${where}: unknown quest ${String(quest)}`);
    else if (!q.stages.some((s) => s.id === stage)) errors.push(`${where}: ${quest} has no stage ${stage}`);
  };
  const flagsOk = (list: unknown, where: string): string[] => {
    if (list === undefined) return [];
    if (!strArr(list)) return void errors.push(`${where}: must be string[]`), [];
    for (const f of list) if (!flags.has(f)) errors.push(`${where}: unknown flag ${f}`);
    return list;
  };
  const challenges = new Map<string, ChallengeDef>();
  for (const [i, c] of (Array.isArray(raw.challenges) ? raw.challenges : []).entries()) {
    if (!isObj(c) || !claim(c.id, `challenges[${i}]`)) continue;
    if (!quests.has(String(c.quest))) errors.push(`${c.id}: unknown quest`);
    else stageOk(String(c.quest), String(c.stage), `${c.id}.stage`);
    if (c.repeatable !== undefined && typeof c.repeatable !== 'boolean') errors.push(`${c.id}: repeatable must be true or false`);
    const repeatable = c.repeatable === true;
    if (repeatable && c.resolved_event !== undefined) errors.push(`${c.id}: a repeatable question moves no story (no resolved_event)`);
    if (!repeatable && typeof c.resolved_event !== 'string') errors.push(`${c.id}: resolved_event required`);
    challenges.set(c.id, { id: c.id, quest: String(c.quest), stage: String(c.stage), resolvedEvent: repeatable ? null : String(c.resolved_event), repeatable });
  }
  const encounters = new Map<string, EncounterStoryDef>();
  for (const [i, e] of (Array.isArray(raw.encounters) ? raw.encounters : []).entries()) {
    if (!isObj(e) || !claim(e.id, `encounters[${i}]`)) continue;
    if (!quests.has(String(e.quest))) errors.push(`${e.id}: unknown quest`);
    else stageOk(String(e.quest), String(e.stage), `${e.id}.stage`);
    if (typeof e.target !== 'string' || !targets.has(e.target)) errors.push(`${e.id}: unknown target ${String(e.target)}`);
    const draw = challenges.get(String(e.draw_challenge));
    if (!draw || !draw.repeatable || draw.quest !== e.quest || draw.stage !== e.stage) errors.push(`${e.id}: draw_challenge must be a repeatable question of ${String(e.quest)}'s ${String(e.stage)} stage`);
    encounters.set(e.id, { id: e.id, quest: String(e.quest), stage: String(e.stage), target: String(e.target), actionLabel: text(e.action_label, `${e.id}.action_label`), drawChallenge: String(e.draw_challenge) });
  }
  for (const c of challenges.values()) {
    if (c.repeatable && ![...encounters.values()].some((e) => e.drawChallenge === c.id)) errors.push(`${c.id}: a repeatable question must belong to an encounter`);
  }
  const parseEffects = (rawEffects: unknown, where: string): Effects => {
    const e = isObj(rawEffects) ? rawEffects : {};
    const effects: { -readonly [K in keyof Effects]: Effects[K] } = {};
    if (isObj(e.set_stage)) {
      stageOk(String(e.set_stage.quest), String(e.set_stage.stage), `${where}.set_stage`);
      effects.setStage = { quest: String(e.set_stage.quest), stage: String(e.set_stage.stage) };
    }
    if (isObj(e.advance_if)) {
      const a = e.advance_if;
      const from = strArr(a.from) ? a.from : [];
      for (const s of from) stageOk(String(a.quest), s, `${where}.advance_if.from`);
      stageOk(String(a.quest), String(a.to), `${where}.advance_if.to`);
      effects.advanceIf = { quest: String(a.quest), from, to: String(a.to) };
    }
    if (e.add_flags !== undefined) effects.addFlags = flagsOk(e.add_flags, `${where}.add_flags`);
    if (e.add_journal !== undefined) {
      const js = strArr(e.add_journal) ? e.add_journal : [];
      for (const j of js) if (!journal.has(j)) errors.push(`${where}: unknown journal entry ${j}`);
      effects.addJournal = js;
    }
    if (e.request_challenge !== undefined) {
      if (typeof e.request_challenge !== 'string' || !challenges.has(e.request_challenge)) errors.push(`${where}: unknown challenge ${String(e.request_challenge)}`);
      else effects.requestChallenge = e.request_challenge;
    }
    if (e.complete_quest !== undefined) {
      if (typeof e.complete_quest !== 'string' || !quests.get(e.complete_quest)?.completion) errors.push(`${where}: complete_quest ${String(e.complete_quest)} is not a quest with a completion`);
      else effects.completeQuest = e.complete_quest;
    }
    if (e.start_encounter !== undefined) {
      if (typeof e.start_encounter !== 'string' || !encounters.has(e.start_encounter)) errors.push(`${where}: unknown encounter ${String(e.start_encounter)}`);
      else effects.startEncounter = e.start_encounter;
    }
    return effects;
  };
  const triggers: TriggerDef[] = [];
  for (const [i, t] of (Array.isArray(raw.triggers) ? raw.triggers : []).entries()) {
    if (!isObj(t) || !claim(t.id, `triggers[${i}]`)) continue;
    if (typeof t.target !== 'string' || !targets.has(t.target)) errors.push(`${t.id}: unknown target ${String(t.target)}`);
    const w = isObj(t.when) ? t.when : {};
    const when: Condition = {
      ...(typeof w.quest === 'string' ? { quest: w.quest } : {}),
      ...(w.stage_in !== undefined ? { stageIn: strArr(w.stage_in) ? w.stage_in : [] } : {}),
      ...(w.flags_all !== undefined ? { flagsAll: flagsOk(w.flags_all, `${t.id}.flags_all`) } : {}),
      ...(w.flags_none !== undefined ? { flagsNone: flagsOk(w.flags_none, `${t.id}.flags_none`) } : {}),
    };
    if (when.stageIn) for (const s of when.stageIn) stageOk(when.quest, s, `${t.id}.when`);
    // every quest has its first stage from the very start, so a quest that only appears later must say so
    const q = when.quest ? quests.get(when.quest) : undefined;
    if (q?.opensWith && when.stageIn?.includes(q.initialStage) && !when.flagsAll?.includes(q.opensWith))
      errors.push(`${t.id}: ${q.id} only appears with ${q.opensWith}, so a talk in its first stage must need that flag (flags_all)`);
    const lines: Line[] = [];
    for (const [j, l] of (Array.isArray(t.lines) ? t.lines : []).entries()) {
      if (!isObj(l)) continue;
      if (l.speaker !== null && (typeof l.speaker !== 'string' || !speakers.has(l.speaker))) errors.push(`${t.id}.lines[${j}]: unknown speaker`);
      if (l.cue !== undefined && !(LINE_CUES as readonly unknown[]).includes(l.cue)) errors.push(`${t.id}.lines[${j}]: unknown cue ${String(l.cue)}`);
      lines.push({ speaker: (l.speaker as string | null) ?? null, text: text(l.text, `${t.id}.lines[${j}]`), ...(typeof l.cue === 'string' ? { cue: l.cue as LineCue } : {}) });
    }
    if (lines.length === 0 || lines.length > 4) errors.push(`${t.id}: 1-4 lines per conversation`);
    const effects = parseEffects(t.effects, t.id);
    triggers.push({ id: t.id, target: String(t.target), when, lines, effects });
  }
  const events = new Map<string, Effects>();
  for (const [i, ev] of (Array.isArray(raw.events) ? raw.events : []).entries()) {
    if (!isObj(ev) || !claim(ev.id, `events[${i}]`)) continue;
    events.set(ev.id, parseEffects(ev.effects, ev.id));
  }
  // a question is asked in its quest's stage (the conversation that asks it is in that stage, or moves the quest into it),
  // and using its plan applies a real event that moves the quest past that stage
  for (const c of challenges.values()) {
    const q = quests.get(c.quest);
    if (!q) continue;
    if (c.resolvedEvent !== null) {
      const ev = events.get(c.resolvedEvent);
      const to = ev?.setStage?.quest === q.id ? ev.setStage.stage : ev?.advanceIf?.quest === q.id ? ev.advanceIf.to : null;
      if (!ev) errors.push(`${c.id}: unknown resolved_event ${c.resolvedEvent}`);
      else if (to === null || stageIndexIn(q, to) <= stageIndexIn(q, c.stage)) errors.push(`${c.id}: resolved_event ${c.resolvedEvent} must move ${q.id} past ${c.stage}`);
    }
    for (const t of triggers) {
      if (t.effects.requestChallenge !== c.id) continue;
      const inStage = t.when.quest === q.id && t.when.stageIn?.length === 1 && t.when.stageIn[0] === c.stage;
      const movesThere = t.effects.setStage?.quest === q.id && t.effects.setStage.stage === c.stage;
      if (!inStage && !movesThere) errors.push(`${t.id}: asks ${c.id} outside ${q.id}'s ${c.stage} stage`);
    }
  }
  // a completion must name a real event that moves its quest past the completion stage, and a challenge of that quest
  for (const q of quests.values()) {
    const c = q.completion;
    if (!c) continue;
    const ev = events.get(c.event);
    const to = ev?.setStage?.quest === q.id ? ev.setStage.stage : ev?.advanceIf?.quest === q.id ? ev.advanceIf.to : null;
    if (!ev) errors.push(`${q.id}.completion: unknown event ${c.event}`);
    else if (to === null || stageIndexIn(q, to) <= stageIndexIn(q, c.stage)) errors.push(`${q.id}.completion: event ${c.event} must move the quest past ${c.stage}`);
    if (c.challenge !== null && challenges.get(c.challenge)?.quest !== q.id) errors.push(`${q.id}.completion: challenge ${c.challenge} does not belong to this quest`);
    const finisher = triggers.some((t) => t.effects.completeQuest === q.id && t.when.quest === q.id && t.when.stageIn?.length === 1 && t.when.stageIn[0] === c.stage);
    // an encounter finishes its quest with the winning move, which must be checked
    const enc = encounters.get(c.project);
    const won = !!enc && enc.quest === q.id && enc.stage === c.stage && c.requires.includes('encounter_won');
    if (c.requires.includes('encounter_won') && !won) errors.push(`${q.id}.completion: encounter_won needs the project to be an encounter of this quest in stage ${c.stage}`);
    if (c.requires.includes('habitat_placed') && !companions.some((m) => m.habitat.id === c.project)) errors.push(`${q.id}.completion: habitat_placed needs the project to be a companion's habitat`);
    if (!finisher && !won) errors.push(`${q.id}.completion: no conversation in stage ${c.stage} completes it`);
  }
  // an encounter is opened in its own stage (by a conversation in it, or one that moves the quest into it)
  for (const e of encounters.values()) {
    const q = quests.get(e.quest);
    if (!q) continue;
    let opened = false;
    for (const t of triggers) {
      if (t.effects.startEncounter !== e.id) continue;
      opened = true;
      const inStage = t.when.quest === q.id && t.when.stageIn?.length === 1 && t.when.stageIn[0] === e.stage;
      const movesThere = (t.effects.setStage?.quest === q.id && t.effects.setStage.stage === e.stage) || (t.effects.advanceIf?.quest === q.id && t.effects.advanceIf.to === e.stage);
      if (!inStage && !movesThere) errors.push(`${t.id}: opens ${e.id} outside ${q.id}'s ${e.stage} stage`);
      if (t.target !== e.target) errors.push(`${t.id}: opens ${e.id} away from its place ${e.target}`);
    }
    if (!opened) errors.push(`${e.id}: no conversation opens it`);
    if (q.completion?.project !== e.id) errors.push(`${e.id}: winning it must finish ${q.id} (completion.project)`);
  }
  const walkers: WalkerDef[] = [];
  for (const [i, w] of (Array.isArray(raw.walkers) ? raw.walkers : []).entries()) {
    if (!isObj(w) || !claim(w.id, `walkers[${i}]`)) continue;
    const route = Array.isArray(w.route) ? w.route : [];
    const points = route.filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length === 2 && pt.every((n) => typeof n === 'number' && Number.isFinite(n)));
    if (points.length < 2 || points.length !== route.length) errors.push(`${w.id}: route needs at least two [x, z] points`);
    if (typeof w.appears_with_flag !== 'string' || !flags.has(w.appears_with_flag)) errors.push(`${w.id}: unknown flag ${String(w.appears_with_flag)}`);
    if (typeof w.speed !== 'number' || !(w.speed > 0.3 && w.speed <= 6)) errors.push(`${w.id}: speed must be 0.3-6 cells a second`);
    if (typeof w.pause !== 'number' || !(w.pause >= 0 && w.pause <= 30)) errors.push(`${w.id}: pause must be 0-30 seconds`);
    if (typeof w.role_label !== 'string' || typeof w.species !== 'string') errors.push(`${w.id}: role_label/species`);
    walkers.push({
      id: w.id, roleLabel: String(w.role_label), species: String(w.species), appearsWithFlag: String(w.appears_with_flag),
      speed: Number(w.speed), pause: Number(w.pause), route: points,
    });
  }
  // every stage after the first must be reachable by some effect
  for (const q of quests.values()) {
    for (const s of q.stages) {
      if (s.id === q.initialStage) continue;
      const reaches = (e: Effects) => (e.setStage?.quest === q.id && e.setStage.stage === s.id) || (e.advanceIf?.quest === q.id && e.advanceIf.to === s.id);
      const reachable = triggers.some((t) => reaches(t.effects)) || [...events.values()].some(reaches);
      if (!reachable) errors.push(`${q.id}: stage ${s.id} is unreachable`);
    }
  }
  return errors.length
    ? { ok: false, errors }
    : { ok: true, value: { chapter: String(raw.chapter), npcs, inspectables, journal, flags, quests, triggers, events, challenges, encounters, walkers, companions } };
}

const stageIndexIn = (q: QuestDef, stage: string): number => q.stages.findIndex((s) => s.id === stage);

// ---------------------------------------------------------------- rules

export function initialStory(defs: StoryDefs): StoryState {
  const quests: Record<string, { stage: string; version: number }> = {};
  for (const q of defs.quests.values()) quests[q.id] = { stage: q.initialStage, version: q.version };
  return { quests, flags: [], journal: [] };
}

const stageIndex = (defs: StoryDefs, quest: string, stage: string): number =>
  defs.quests.get(quest)?.stages.findIndex((s) => s.id === stage) ?? -1;

export function matches(c: Condition, s: StoryState): boolean {
  if (c.stageIn && (!c.quest || !c.stageIn.includes(s.quests[c.quest]?.stage ?? ''))) return false;
  if (c.flagsAll && !c.flagsAll.every((f) => s.flags.includes(f))) return false;
  if (c.flagsNone && c.flagsNone.some((f) => s.flags.includes(f))) return false;
  return true;
}

/** Advance a quest only forward; an earlier or unknown stage is ignored. */
function advance(defs: StoryDefs, s: StoryState, quest: string, to: string): StoryState {
  const cur = s.quests[quest];
  if (!cur || stageIndex(defs, quest, to) <= stageIndex(defs, quest, cur.stage)) return s;
  return { ...s, quests: { ...s.quests, [quest]: { ...cur, stage: to } } };
}

export function applyEffects(defs: StoryDefs, s: StoryState, e: Effects): StoryState {
  let next = s;
  if (e.addFlags) {
    const add = e.addFlags.filter((f) => !next.flags.includes(f));
    if (add.length) next = { ...next, flags: [...next.flags, ...add] };
  }
  if (e.addJournal) {
    const add = e.addJournal.filter((j) => !next.journal.includes(j));
    if (add.length) next = { ...next, journal: [...next.journal, ...add] };
  }
  if (e.setStage) next = advance(defs, next, e.setStage.quest, e.setStage.stage);
  if (e.advanceIf && e.advanceIf.from.includes(next.quests[e.advanceIf.quest]?.stage ?? '')) next = advance(defs, next, e.advanceIf.quest, e.advanceIf.to);
  return next;
}

export interface Conversation {
  readonly state: StoryState;
  readonly lines: readonly Line[];
  readonly triggerId: string | null;
  readonly changed: boolean;
}

export function interact(defs: StoryDefs, s: StoryState, target: string): Conversation {
  const t = defs.triggers.find((tr) => tr.target === target && matches(tr.when, s));
  if (t) {
    const next = applyEffects(defs, s, t.effects);
    return { state: next, lines: t.lines, triggerId: t.id, changed: next !== s };
  }
  const npc = defs.npcs.find((n) => n.id === target);
  return { state: s, lines: npc ? npc.fallbackLines.map((text) => ({ speaker: npc.id, text })) : [], triggerId: null, changed: false };
}

/** Apply a named story event (e.g. a challenge was resolved). Unknown events change nothing. */
export function applyEvent(defs: StoryDefs, s: StoryState, eventId: string): StoryState {
  const e = defs.events.get(eventId);
  return e ? applyEffects(defs, s, e) : s;
}

/** True when talking to this target would change something (drives the "!" marker). */
export function hasNews(defs: StoryDefs, s: StoryState, target: string): boolean {
  const t = defs.triggers.find((tr) => tr.target === target && matches(tr.when, s));
  return !!t && (applyEffects(defs, s, t.effects) !== s || t.effects.requestChallenge !== undefined || t.effects.completeQuest !== undefined || t.effects.startEncounter !== undefined);
}

/** Has the quest gone past this stage? (False for an unknown quest or stage.) */
export function isPastStage(defs: StoryDefs, s: StoryState, quest: string, stage: string): boolean {
  const at = s.quests[quest]?.stage;
  const i = stageIndex(defs, quest, stage);
  return at !== undefined && i >= 0 && stageIndex(defs, quest, at) > i;
}

/** Where a resident stands right now: the last station whose flag is set, else where they started. */
export function npcPlace(npc: NpcDef, s: Pick<StoryState, 'flags'>): { position: readonly [number, number, number]; facing: number } {
  for (let i = npc.stations.length - 1; i >= 0; i--) {
    const st = npc.stations[i]!;
    if (s.flags.includes(st.flag)) return { position: st.position, facing: st.facing };
  }
  return { position: npc.position, facing: npc.facing };
}

/** Has the quest appeared yet (no opening flag, or the flag is set)? */
export function questOpen(defs: StoryDefs, s: Pick<StoryState, 'flags'>, quest: string): boolean {
  const q = defs.quests.get(quest);
  return !!q && (q.opensWith === null || s.flags.includes(q.opensWith));
}

export function currentObjective(defs: StoryDefs, s: StoryState, quest: string): string {
  const q = defs.quests.get(quest);
  return q?.stages.find((st) => st.id === s.quests[quest]?.stage)?.objective ?? '';
}

/** The resident or place the current stage is about (the guide arrow points here). */
export function currentTarget(defs: StoryDefs, s: StoryState, quest: string): string | null {
  const q = defs.quests.get(quest);
  return q?.stages.find((st) => st.id === s.quests[quest]?.stage)?.target ?? null;
}

/** Validate loaded story state against definitions. */
export function validateStoryState(defs: StoryDefs, raw: unknown): StoryState | null {
  if (!isObj(raw) || !isObj(raw.quests) || !strArr(raw.flags) || !strArr(raw.journal)) return null;
  if (!raw.flags.every((f) => defs.flags.has(f)) || !raw.journal.every((j) => defs.journal.has(j))) return null;
  if (new Set(raw.flags).size !== raw.flags.length || new Set(raw.journal).size !== raw.journal.length) return null;
  const quests: Record<string, { stage: string; version: number }> = {};
  for (const q of defs.quests.values()) {
    const v = raw.quests[q.id];
    if (v === undefined) {
      quests[q.id] = { stage: q.initialStage, version: q.version }; // quest added by newer content: starts fresh
      continue;
    }
    if (!isObj(v) || typeof v.stage !== 'string' || stageIndex(defs, q.id, v.stage) < 0 || v.version !== q.version) return null;
    quests[q.id] = { stage: v.stage, version: q.version };
  }
  return { quests, flags: [...raw.flags], journal: [...raw.journal] };
}
