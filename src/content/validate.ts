/**
 * Content validation run at build time (npm run validate:content) and in
 * unit tests. Checks the design fixtures in /content against independent
 * recomputation, and the authored runtime region against its contracts.
 */
import { CHALLENGE_CONTEXTS } from './challenges.ts';
import { checkExplainer, explainerFor } from '../domain/learning/explainer.ts';
import { validateSkillGraph, type SkillGraph } from '../domain/learning/skillGraph.ts';
import { bridgeVariants, wheelVariants, type VariantInstance } from '../domain/learning/sliceVariants.ts';
import { equals, rational, toString } from '../domain/math/rational.ts';
import { applyEncounterAction, startSession, takeTurn, type EncounterAction, type EncounterRules, type EncounterSession, type EncounterState } from '../domain/magic/encounter.ts';
import { encounterLines, ENCOUNTERS, REGULATOR, REGULATOR_DIAL, REGULATOR_TEXT } from './encounters.ts';
import { blueprintCells, deckMeetsBanks, validateBlueprint } from '../domain/world/blueprint.ts';
import { canStep, type GuideGrid } from '../domain/world/guide.ts';
import { routeLength } from '../domain/world/walker.ts';
import { cellKey, type Vec3i } from '../domain/world/grid.ts';
import { fits } from '../domain/world/movement.ts';
import { columnKey, groundHeight, isAuthoredSolid, zoneAt, type Region } from '../domain/world/region.ts';
import { emptyWorld, isMixedColor, isSolid } from '../domain/world/state.ts';
import { MATERIAL_IDS, MATERIALS } from './materials.ts';
import { BRIDGE_ENERGY_CONFIGURATION, BRIDGE_PLAN, BRIDGE_SOURCE_ENERGY, REGULATOR_DRAW, WHEEL_PLAN } from './challenges.ts';
import { BOARDS, BUILD_SITES, DEVICES, WHEEL_DEVICE } from './devices.ts';
import { deviceProblems } from '../domain/magic/flow.ts';
import { validateStory } from '../domain/narrative/story.ts';
import { inBoundsXZ } from '../domain/world/region.ts';
import { catalogProblems, PIECE_BY_ID, PIECES, SHELVES } from './catalog.ts';
import type { ShapeId } from '../domain/world/shapes.ts';
import { PALETTE } from './palette.ts';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN);

export interface ContentReport {
  readonly errors: string[];
  readonly facts: string[];
}

function compareVariants(label: string, fixture: unknown, generated: VariantInstance[], graph: SkillGraph | null, errors: string[]): void {
  if (!Array.isArray(fixture)) return void errors.push(`${label}.variants must be an array`);
  if (fixture.length !== generated.length) errors.push(`${label}: expected ${generated.length} variants, fixture has ${fixture.length}`);
  for (const g of generated) {
    const f = fixture.find((v: unknown) => isObj(v) && v.skill_id === g.skillId && v.grade === g.grade) as Record<string, unknown> | undefined;
    if (!f) {
      errors.push(`${label}: fixture missing variant ${g.skillId} (grade ${g.grade})`);
      continue;
    }
    if (f.prompt !== g.prompt) errors.push(`${label}/${g.skillId}: prompt differs from generator: "${String(f.prompt)}" vs "${g.prompt}"`);
    const fixtureAnswer = Array.isArray(f.answer) ? f.answer : [f.answer];
    // whole numbers as numbers, fractions as "1/3" strings
    const asRational = (a: unknown) => (Number.isSafeInteger(a) ? rational(a as number) : typeof a === 'string' && /^\d+\/[1-9]\d*$/.test(a) ? rational(Number(a.split('/')[0]), Number(a.split('/')[1])) : null);
    const ok = fixtureAnswer.length === g.answer.length && fixtureAnswer.every((a, i) => { const r = asRational(a); return r !== null && equals(r, g.answer[i]!); });
    if (!ok) errors.push(`${label}/${g.skillId}: answer ${JSON.stringify(f.answer)} but oracle says ${g.answer.map(toString).join(', ')}`);
    if (graph && !graph.skills.has(g.skillId)) errors.push(`${label}/${g.skillId}: skill not in starter graph`);
  }
}

export function validateSliceContract(raw: unknown, graph: SkillGraph | null, region: Region): ContentReport {
  const errors: string[] = [];
  const facts: string[] = [];
  if (!isObj(raw) || raw.schema_version !== 1) return { errors: ['slice contract: schema_version must be 1'], facts };
  const bridge = raw.bridge, wheel = raw.wheel, enc = raw.encounter, habitat = raw.habitat;
  if (!isObj(bridge) || !isObj(wheel) || !isObj(enc) || !isObj(habitat)) return { errors: ['slice contract: missing section'], facts };

  // Bridge geometry
  const dims = bridge.dimensions;
  const comps = bridge.components;
  if (!Array.isArray(dims) || dims.length !== 3 || !Array.isArray(comps)) {
    errors.push('bridge: dimensions/components malformed');
  } else {
    const [dx, dy, dz] = dims.map(num) as [number, number, number];
    if (comps.length !== dx * dy * dz) errors.push(`bridge: ${comps.length} components for ${dx}×${dy}×${dz}`);
    const offsets = new Set<string>();
    const ids = new Set<string>();
    for (const c of comps as unknown[]) {
      if (!isObj(c) || typeof c.id !== 'string' || !Array.isArray(c.offset)) {
        errors.push('bridge: malformed component');
        continue;
      }
      if (ids.has(c.id)) errors.push(`bridge: duplicate id ${c.id}`);
      ids.add(c.id);
      offsets.add(cellKey(c.offset as unknown as Vec3i));
      if (!MATERIAL_IDS.has(String(c.material_id))) errors.push(`bridge/${c.id}: unknown material`);
    }
    if (offsets.size !== comps.length) errors.push('bridge: duplicate offsets');
    // Runtime blueprint must be the same geometry as the contract.
    const runtime = new Map(region.bridge.components.map((c) => [c.id, cellKey(c.offset)]));
    for (const c of comps as Record<string, unknown>[]) {
      if (runtime.get(String(c.id)) !== cellKey(c.offset as unknown as Vec3i)) errors.push(`bridge/${String(c.id)}: runtime blueprint differs from contract`);
    }
    if (runtime.size !== comps.length) errors.push('bridge: runtime component count differs');
    facts.push(`bridge ${dx}×${dz} deck = ${comps.length} unique components`);

    const source = num(bridge.source_energy);
    const config = bridge.energy_configuration;
    if (!Array.isArray(config) || config.reduce((a: number, b) => a + num(b), 0) !== source) errors.push('bridge: energy configuration does not conserve source energy');
    const generated = bridgeVariants({ rows: dx, length: dz, sourceEnergy: source, ratio: [1, 2] });
    compareVariants('bridge', bridge.variants, generated, graph, errors);
    const ratio = generated.find((g) => g.skillId === 'ratio_share')!;
    if (!Array.isArray(config) || !config.every((v, i) => equals(rational(num(v)), ratio.answer[i]!))) errors.push('bridge: ratio variant does not equal energy configuration');
    // runtime challenge context must match the contract
    if (BRIDGE_SOURCE_ENERGY !== source || !Array.isArray(config) || BRIDGE_ENERGY_CONFIGURATION.join() !== config.join()) errors.push('bridge: runtime challenge energy differs from contract');
    for (const v of [...BRIDGE_PLAN.tiers, ...BRIDGE_PLAN.alternates]) {
      const g = generated.find((x) => x.skillId === v.skillId);
      if (!g || g.prompt !== v.prompt) errors.push(`bridge: runtime variant ${v.skillId} differs from contract`);
      const last = v.worked.match(/\d+/g)?.map(Number) ?? [];
      if (!v.answer.every((a) => last.includes(Number(a.num)))) errors.push(`bridge/${v.skillId}: worked solution does not state the answer`);
      if (v.hints.length < 2) errors.push(`bridge/${v.skillId}: needs at least 2 hints`);
    }
  }

  // Water wheel
  const branches = wheel.branches;
  const wsrc = num(wheel.source_energy);
  if (!Array.isArray(branches) || branches.reduce((a: number, b) => a + num(b), 0) !== wsrc) errors.push('wheel: branches do not conserve source');
  else if (!branches.every((b) => b === branches[0])) errors.push('wheel: branches are not equal shares');
  else compareVariants('wheel', wheel.variants, wheelVariants({ sourceEnergy: wsrc, gardens: branches.length }), graph, errors);

  // Encounter golden path
  const rules: EncounterRules = {
    maxVitality: num(enc.max_vitality), maxEnergy: num(enc.max_energy), pulseDamage: num(enc.pulse_damage),
    stabilizeCost: num(enc.stabilize_cost), stabilizeReduction: num(enc.stabilize_reduction), protectCost: num(enc.protect_cost),
    restoreCost: num(enc.restore_cost), restoreAmount: num(enc.restore_amount), calibrateMaxTransfer: num(enc.calibrate_max_transfer),
  };
  let s: EncounterState = { vitality: num(enc.vitality), energy: num(enc.energy), reservoir: num(enc.reservoir), disturbance: num(enc.disturbance), protectedNext: false, outcome: 'active', turn: 0 };
  const golden = Array.isArray(enc.golden_actions) ? enc.golden_actions : [];
  for (const a of golden) {
    const action: EncounterAction = a === 'calibrate' ? { type: 'calibrate', challengeResolved: true } : { type: a as 'stabilize' | 'protect' | 'restore' };
    const r = applyEncounterAction(rules, s, action);
    if (!r.ok) {
      errors.push(`encounter: golden action ${String(a)} rejected (${r.reason})`);
      break;
    }
    s = r.state;
  }
  const gr = enc.golden_result;
  if (!isObj(gr) || s.outcome !== 'won' || s.vitality !== gr.vitality || s.energy !== gr.energy || s.reservoir !== gr.reservoir || s.disturbance !== gr.disturbance) {
    errors.push(`encounter: golden path ends ${JSON.stringify(s)}, fixture expects ${JSON.stringify(gr)}`);
  } else facts.push(`encounter golden path wins with vitality ${s.vitality}, energy ${s.energy}, reservoir ${s.reservoir}`);

  // The regulator the game plays is the contract's encounter, number for number, and so is its golden path.
  const start: EncounterState = { vitality: num(enc.vitality), energy: num(enc.energy), reservoir: num(enc.reservoir), disturbance: num(enc.disturbance), protectedNext: false, outcome: 'active', turn: 0 };
  if (REGULATOR.id !== enc.id || JSON.stringify(REGULATOR.rules) !== JSON.stringify(rules) || JSON.stringify(REGULATOR.start) !== JSON.stringify(start)) {
    errors.push(`encounter: the game's ${REGULATOR.id} differs from the contract's ${String(enc.id)}`);
  } else {
    let session: EncounterSession = startSession(REGULATOR);
    for (const a of golden) {
      const t = takeTurn(REGULATOR, session, a === 'calibrate' ? { type: 'calibrate', challengeResolved: true } : { type: a as 'stabilize' | 'protect' | 'restore' });
      if (!t.ok) {
        errors.push(`encounter: the game refuses golden move ${String(a)} (${t.reason})`);
        break;
      }
      session = t.session;
    }
    if (session.state.outcome !== 'won') errors.push('encounter: the game does not win the golden path');
  }
  // The dial: one mark per unit of the full store, one turn of it lets out exactly the most a draw may move.
  const section = REGULATOR_DIAL.marks / REGULATOR_DIAL.sections;
  if (REGULATOR_DIAL.marks !== start.reservoir || !Number.isSafeInteger(section) || section !== rules.calibrateMaxTransfer) {
    errors.push(`encounter: the dial's ${REGULATOR_DIAL.marks} marks in ${REGULATOR_DIAL.sections} sections do not match a store of ${start.reservoir} drawn ${rules.calibrateMaxTransfer} at a time`);
  } else if (!REGULATOR_DRAW.repeatable || JSON.stringify(REGULATOR_DRAW.energyConfiguration) !== JSON.stringify([rules.calibrateMaxTransfer])) {
    errors.push(`encounter: the dial question must be asked for every draw and let out ${rules.calibrateMaxTransfer}`);
  } else facts.push(`encounter dial: ${REGULATOR_DIAL.marks} marks in ${REGULATOR_DIAL.sections} sections of ${section}; every draw asks its question again`);
  for (const line of encounterLines(REGULATOR_TEXT)) {
    if (line.length > 220 || (line.match(/[.!?](\s|$)/g) ?? []).length > 3) errors.push(`encounter: line too long: "${line}"`);
  }

  const xp = [bridge.reward_xp, wheel.reward_xp, enc.reward_xp, habitat.reward_xp].map(num);
  const total = xp.reduce((a, b) => a + b, 0);
  if (total !== num(raw.expected_total_xp)) errors.push(`xp: rewards sum to ${total}, expected ${String(raw.expected_total_xp)}`);
  else facts.push(`quest XP ${xp.join(' + ')} = ${total}`);
  return { errors, facts };
}

export function validateRegion(region: Region): ContentReport {
  const errors: string[] = [];
  const facts: string[] = [];
  const [sx, , sz] = region.size;
  if (region.heights.length !== sx * sz) errors.push('region: heights length mismatch');
  if (!region.heights.every((h) => Number.isInteger(h) && h >= 0 && h < region.size[1])) errors.push('region: height out of range');
  const ids = new Set<string>();
  for (const z of region.zones) {
    if (ids.has(z.id)) errors.push(`region: duplicate zone ${z.id}`);
    ids.add(z.id);
    if (z.min.some((v, i) => v > z.max[i]!)) errors.push(`zone ${z.id}: min > max`);
  }
  errors.push(...validateBlueprint(region, region.bridge, MATERIAL_IDS));
  if (!deckMeetsBanks(region, region.bridge)) errors.push('bridge: deck surface is not flush with both banks');

  const spawn = region.spawn;
  const world = { isSolid: (c: Vec3i) => isSolid(region, emptyWorld(), c), isWaterColumn: () => false, waterSurfaceY: 0 };
  if (!fits(world, spawn)) errors.push('spawn: avatar does not fit');
  if (fits(world, [spawn[0], spawn[1] - 0.05, spawn[2]])) errors.push('spawn: avatar would float, not standing on ground');
  if (zoneAt(region, [Math.floor(spawn[0]), Math.floor(spawn[1]), Math.floor(spawn[2])]).permission === 'out_of_bounds') errors.push('spawn: out of bounds');

  // Personal plot: every cell must resolve to the plot (no protected overlap) and its floor must be ground.
  const plot = region.zones.find((z) => z.kind === 'personal_plot');
  if (!plot) errors.push('region: no personal plot');
  else {
    let cells = 0;
    for (let x = plot.min[0]; x <= plot.max[0]; x++) for (let z = plot.min[2]; z <= plot.max[2]; z++) {
      if (groundHeight(region, x, z) !== plot.min[1]) errors.push(`plot: column ${x},${z} floor is not at y=${plot.min[1]}`);
      for (let y = plot.min[1]; y <= plot.max[1]; y++) {
        if (zoneAt(region, [x, y, z]).permission !== 'personal_plot') errors.push(`plot: ${x},${y},${z} overridden`);
        if (isAuthoredSolid(region, [x, y, z])) errors.push(`plot: ${x},${y},${z} blocked by scenery`);
        cells++;
      }
    }
    facts.push(`personal plot ${plot.max[0] - plot.min[0] + 1}×${plot.max[2] - plot.min[2] + 1} columns, ${cells} buildable cells`);
  }
  facts.push(`region ${region.id} ${sx}×${sz}, bridge gap ${region.bridge.components.length} cells validated`);
  return { errors, facts };
}

export function validateStoryContent(raw: unknown, region: Region): ContentReport {
  const r = validateStory(raw);
  if (!r.ok) return { errors: r.errors.map((e) => `story: ${e}`), facts: [] };
  const errors: string[] = [];
  const places = [
    ...r.value.npcs.flatMap((n) => [{ id: n.id, at: n.position }, ...n.stations.map((st) => ({ id: `${n.id} (from ${st.flag})`, at: st.position }))]),
    ...r.value.inspectables.map((i) => ({ id: i.id, at: i.position })),
  ];
  for (const p of places) {
    const x = Math.floor(p.at[0]), z = Math.floor(p.at[2]);
    if (!inBoundsXZ(region, x, z)) errors.push(`story: ${p.id} is outside the region`);
    else if (groundHeight(region, x, z) !== p.at[1]) errors.push(`story: ${p.id} is not standing on the ground (y ${p.at[1]} vs ${groundHeight(region, x, z)})`);
    else if (isAuthoredSolid(region, [x, p.at[1], z])) errors.push(`story: ${p.id} is inside scenery`);
  }
  const q = [...r.value.quests.values()];
  const facts = [`story ${r.value.chapter}: ${q.length} quest(s), ${r.value.triggers.length} conversations, ${r.value.journal.size} journal entries; every stage reachable`];
  // a quest that finishes a guided project must name the region's real project zone, a real device or a real encounter
  for (const quest of q) {
    const c = quest.completion;
    const known = region.zones.some((z) => z.id === c?.project && z.kind === 'community_project') || DEVICES.some((d) => d.id === c?.project) || ENCOUNTERS.some((e) => e.id === c?.project)
      || r.value.companions.some((m) => m.habitat.id === c?.project) || BOARDS.some((b) => b.rhythm.id === c?.project) || BUILD_SITES.some((b) => b.id === c?.project);
    if (c && !known) errors.push(`story: ${quest.id} completes unknown project ${c.project}`);
    // a build site is finished only by building it inside its outline, after the plan
    const site = BUILD_SITES.find((b) => b.id === c?.project);
    if (c && site) {
      if (quest.id !== site.quest || c.challenge !== site.challenge) errors.push(`completion: ${quest.id} finishes ${c.project}, which belongs to ${site.quest}`);
      if (!c.requires.includes('site_built') || !c.requires.includes('learning_resolution')) errors.push(`completion: ${quest.id} must check site_built and learning_resolution`);
      const before = errors.length;
      for (const cell of site.cells()) {
        const [x, y, z] = cell;
        if (zoneAt(region, [x, y, z]).permission !== 'open_land') errors.push(`${site.id}: ${cellKey([x, y, z])} is not open land the explorer can build on`);
        if (isAuthoredSolid(region, [x, y, z])) errors.push(`${site.id}: ${cellKey([x, y, z])} is inside scenery`);
        if (y > groundHeight(region, x, z) && !site.cells().some(([a, b, d]) => a === x && d === z && b === y - 1)) errors.push(`${site.id}: ${cellKey([x, y, z])} floats above the ground`);
        if (y < groundHeight(region, x, z)) errors.push(`${site.id}: ${cellKey([x, y, z])} is underground`);
      }
      if (errors.length === before) facts.push(`completion: ${quest.id} pays ${c.rewardXp} XP once, only when all ${site.cells().length} outlined cells of ${site.id} hold a block`);
    }
    // the listening station is finished only by its board: cups on exactly the chiming beats, after the plan
    const board = BOARDS.find((b) => b.rhythm.id === c?.project);
    if (c && board) {
      if (board.quest !== quest.id || board.challenge !== c.challenge) errors.push(`completion: ${quest.id} finishes ${board.rhythm.id}, which belongs to ${board.quest} and ${board.challenge}`);
      if (!c.requires.includes('pattern_matched') || !c.requires.includes('learning_resolution')) errors.push(`completion: ${quest.id} must check pattern_matched and learning_resolution`);
      else facts.push(`completion: ${quest.id} pays ${c.rewardXp} XP once, only when the cups hang on the beats that sound (every ${board.rhythm.every} of ${board.rhythm.beats})`);
    }
  }
  // a companion's habitat is a real piece of the builder's kit, one the explorer can stand by and place on their own land
  for (const m of r.value.companions) {
    const piece = PIECE_BY_ID.get(m.habitat.piece as ShapeId);
    if (!piece) errors.push(`story: ${m.id} lives in ${m.habitat.piece}, which is not in the builder's kit`);
    else facts.push(`companion ${m.id}: joins with ${m.joinsWithFlag}, lives in a ${piece.label.toLowerCase()} (${piece.shelf} shelf, unlocked when it joins)`);
  }
  // every story encounter is one the game can play
  for (const e of r.value.encounters.values()) if (!ENCOUNTERS.some((d) => d.id === e.id)) errors.push(`story: encounter ${e.id} has no rules`);
  for (const d of DEVICES) errors.push(...deviceProblems(d).map((e) => `device: ${e}`));
  // residents' routes: walkable on the finished world (deck laid), never through a resident, and over the crossing
  const deck = region.bridge;
  const finished = emptyWorld();
  const edits = new Map(finished.edits);
  const deckColumns = new Set<string>();
  for (const cell of blueprintCells(deck)) {
    edits.set(cellKey(cell), { material: 'timber_deck', rotation: 0, shape: 'cube', color: null });
    deckColumns.add(`${cell[0]},${cell[2]}`);
  }
  const world = { ...finished, edits };
  // a walker never passes through a resident, wherever the story has them standing
  const npcCells = new Set(r.value.npcs.flatMap((n) => [n.position, ...n.stations.map((st) => st.position)]).map((at) => cellKey([Math.floor(at[0]), Math.floor(at[1]), Math.floor(at[2])])));
  const solid = (c: Vec3i) => isSolid(region, world, c) || npcCells.has(cellKey(c));
  const grid: GuideGrid = {
    minX: region.origin[0], minZ: region.origin[1], maxX: region.origin[0] + region.size[0] - 1, maxZ: region.origin[1] + region.size[2] - 1,
    standY: (x, z) => {
      if (!inBoundsXZ(region, x, z)) return null;
      let y = region.size[1] + 1;
      while (y > -1 && !solid([x, y - 1, z])) y--;
      const water = region.waterColumns.has(columnKey(x, z));
      return solid([x, y, z]) || (water && y <= region.waterSurfaceY) ? null : y;
    },
  };
  for (const w of r.value.walkers) {
    let prev: readonly [number, number] | null = null;
    let crossesDeck = false;
    let broken = '';
    for (let i = 1; i < w.route.length && !broken; i++) {
      const a = w.route[i - 1]!, b = w.route[i]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2));
      for (let k = 0; k <= steps && !broken; k++) {
        const col = [Math.floor(a[0] + ((b[0] - a[0]) * k) / steps), Math.floor(a[1] + ((b[1] - a[1]) * k) / steps)] as const;
        if (deckColumns.has(`${col[0]},${col[1]}`)) crossesDeck = true;
        if (grid.standY(col[0], col[1]) === null) broken = `cannot stand at ${col[0]},${col[1]}`;
        else if (prev && (prev[0] !== col[0] || prev[1] !== col[1]) && !canStep(grid, prev[0], prev[1], col[0], col[1])) broken = `cannot step from ${prev.join(',')} to ${col.join(',')}`;
        prev = col;
      }
    }
    if (broken) errors.push(`story: ${w.id} route: ${broken}`);
    else if (!crossesDeck) errors.push(`story: ${w.id} route never uses the crossing`);
    else facts.push(`resident ${w.id}: ${routeLength(w.route).toFixed(1)}-cell route over the finished crossing, walkable end to end`);
  }
  return { errors, facts };
}

export function validateAll(skillsRaw: unknown, sliceRaw: unknown, region: Region, storyRaw?: unknown): ContentReport {
  const g = validateSkillGraph(skillsRaw);
  const errors = g.ok ? [] : g.errors.map((e) => `skills: ${e}`);
  const facts = g.ok ? [`${g.value.skills.size} starter skills, acyclic`] : [];
  const slice = validateSliceContract(sliceRaw, g.ok ? g.value : null, region);
  const reg = validateRegion(region);
  const story = storyRaw === undefined ? { errors: [], facts: [] } : validateStoryContent(storyRaw, region);
  const terms = storyRaw === undefined ? { errors: [], facts: [] } : validateCompletionTerms(storyRaw, sliceRaw);
  const ex = validateExplainers();
  const kit = validateBuilderKit();
  return {
    errors: [...errors, ...slice.errors, ...reg.errors, ...story.errors, ...terms.errors, ...ex.errors, ...kit.errors],
    facts: [...facts, ...slice.facts, ...reg.facts, ...story.facts, ...terms.facts, ...ex.facts, ...kit.facts],
  };
}

/**
 * The story's completions pay exactly the contract's rewards: the bridge after
 * exactly the contract's checks; the wheel only for an actual correct share of
 * the contract's source into its branches (the plan answer alone is not enough).
 */
export function validateCompletionTerms(storyRaw: unknown, sliceRaw: unknown): ContentReport {
  const r = validateStory(storyRaw);
  const bridge = isObj(sliceRaw) && isObj(sliceRaw.bridge) ? sliceRaw.bridge : null;
  const wheel = isObj(sliceRaw) && isObj(sliceRaw.wheel) ? sliceRaw.wheel : null;
  if (!r.ok || !bridge || !wheel) return { errors: [], facts: [] };
  const errors: string[] = [];
  const facts: string[] = [];
  const quests = [...r.value.quests.values()];
  const quest = quests.find((q) => q.completion?.challenge === BRIDGE_PLAN.id);
  const c = quest?.completion;
  if (!quest || !c) return { errors: ['completion: no quest finishes the bridge repair'], facts: [] };
  if (c.rewardXp !== num(bridge.reward_xp)) errors.push(`completion: ${quest.id} pays ${c.rewardXp} XP, the contract says ${String(bridge.reward_xp)}`);
  const want = Array.isArray(bridge.completion_requires) ? [...bridge.completion_requires].map(String).sort() : [];
  if (JSON.stringify([...c.requires].sort()) !== JSON.stringify(want)) errors.push(`completion: ${quest.id} checks ${c.requires.join(', ')}, the contract requires ${want.join(', ')}`);
  else facts.push(`completion: ${quest.id} pays ${c.rewardXp} XP once after ${c.requires.length} checks (${c.requires.join(', ')})`);

  const wq = quests.find((q) => q.completion?.challenge === WHEEL_PLAN.id);
  const wc = wq?.completion;
  if (!wq || !wc) return { errors: [...errors, 'completion: no quest finishes the water wheel'], facts };
  const branches = Array.isArray(wheel.branches) ? wheel.branches.map(num) : [];
  if (wc.rewardXp !== num(wheel.reward_xp)) errors.push(`completion: ${wq.id} pays ${wc.rewardXp} XP, the contract says ${String(wheel.reward_xp)}`);
  if (wc.project !== WHEEL_DEVICE.id) errors.push(`completion: ${wq.id} is about ${wc.project}, not the wheel's tank ${WHEEL_DEVICE.id}`);
  if (WHEEL_DEVICE.source !== num(wheel.source_energy) || JSON.stringify(WHEEL_DEVICE.shares) !== JSON.stringify(branches))
    errors.push(`completion: the tank shares ${WHEEL_DEVICE.source} as ${WHEEL_DEVICE.shares.join(', ')}, the contract says ${String(wheel.source_energy)} as ${branches.join(', ')}`);
  if (JSON.stringify(WHEEL_PLAN.energyConfiguration) !== JSON.stringify(branches)) errors.push(`completion: the wheel plan records ${WHEEL_PLAN.energyConfiguration.join(', ')}, the contract shares ${branches.join(', ')}`);
  for (const need of ['learning_resolution', 'energy_configuration', 'allocation_matched'] as const) {
    if (!wc.requires.includes(need)) errors.push(`completion: ${wq.id} must check ${need} (commit only an actual correct allocation)`);
  }
  if (!errors.length) facts.push(`completion: ${wq.id} pays ${wc.rewardXp} XP once, only when the gates share ${WHEEL_DEVICE.source} units as ${WHEEL_DEVICE.shares.join(' + ')}`);

  // the regulator: paid once, only by the winning move of the contract's encounter, after at least one draw's question
  const enc = isObj(sliceRaw) && isObj(sliceRaw.encounter) ? sliceRaw.encounter : null;
  const rq = quests.find((q) => q.completion?.project === REGULATOR.id);
  const rc = rq?.completion;
  const story = r.value.encounters.get(REGULATOR.id);
  if (!enc || !rq || !rc || !story) return { errors: [...errors, 'completion: no quest is finished by winning the regulator encounter'], facts: [] };
  if (rc.rewardXp !== num(enc.reward_xp)) errors.push(`completion: ${rq.id} pays ${rc.rewardXp} XP, the contract says ${String(enc.reward_xp)}`);
  for (const need of ['encounter_won', 'learning_resolution'] as const) if (!rc.requires.includes(need)) errors.push(`completion: ${rq.id} must check ${need}`);
  if (rc.challenge !== REGULATOR_DRAW.id || story.drawChallenge !== REGULATOR_DRAW.id) errors.push(`completion: ${rq.id}'s draws must ask ${REGULATOR_DRAW.id}`);
  if (!errors.length) facts.push(`completion: ${rq.id} pays ${rc.rewardXp} XP once, in the step that wins ${REGULATOR.id}`);
  return { errors, facts: errors.length ? [] : facts };
}

/** Every piece is in the kit once, every material and paint colour is unique and named, colours are real colours. */
export function validateBuilderKit(): ContentReport {
  const errors = [...catalogProblems()];
  const dup = (ids: readonly string[], what: string) => {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) errors.push(`${what}: ${id} listed twice`);
      seen.add(id);
    }
  };
  dup(MATERIALS.map((m) => m.id), 'materials');
  dup(PALETTE.map((c) => c.id), 'palette');
  dup(PALETTE.map((c) => c.label.toLowerCase()), 'palette names');
  for (const m of MATERIALS) {
    if (!m.label.trim()) errors.push(`materials: ${m.id} has no name`);
    for (const c of [m.color, m.accent]) if (!Number.isInteger(c) || c < 0 || c > 0xffffff) errors.push(`materials: ${m.id} colour ${c}`);
  }
  for (const c of PALETTE) {
    if (!/^[a-z_]+$/.test(c.id)) errors.push(`palette: id ${c.id}`);
    if (!Number.isInteger(c.hex) || c.hex < 0 || c.hex > 0xffffff) errors.push(`palette: ${c.id} colour ${c.hex}`);
    // a mixed colour ('#rrggbb') must never be mistaken for a paint-box id
    if (isMixedColor(c.id)) errors.push(`palette: ${c.id} looks like a mixed colour`);
  }
  const basic = MATERIALS.filter((m) => m.basic).length;
  // D64: the walls & doors, garden and home shelves each hold more than ten times what they first held (5, 7 and 14)
  const shelfCount = (id: string) => PIECES.filter((p) => p.shelf === id).length;
  for (const [id, first] of [['walls', 5], ['garden', 7], ['home', 14]] as const) if (shelfCount(id) <= first * 10) errors.push(`kit: the ${id} shelf has ${shelfCount(id)} pieces, not more than ten times ${first}`);
  for (const s of SHELVES) if (!shelfCount(s.id)) errors.push(`kit: the ${s.id} shelf is empty`);
  const shelves = SHELVES.map((s) => `${s.label.toLowerCase()} ${shelfCount(s.id)}`).join(', ');
  return { errors, facts: errors.length ? [] : [`builder's kit: ${PIECES.length} pieces on ${SHELVES.length} shelves (${shelves}), ${basic} materials, ${PALETTE.length} paint colours plus any mixed colour`] };
}

/** Every question a challenge context can ask has an explainer from its own numbers that ends with a question. */
export function validateExplainers(): { errors: string[]; facts: string[] } {
  const variants = CHALLENGE_CONTEXTS.flatMap((c) => [...c.tiers, ...c.alternates]);
  const errors: string[] = [];
  for (const v of variants) {
    const e = explainerFor(v);
    if (!e) errors.push(`explainer: none for ${v.templateId}`);
    else errors.push(...checkExplainer(v, e).map((x) => `explainer: ${x}`));
  }
  return { errors, facts: errors.length ? [] : [`${variants.length} question explainers, none gives away its answer`] };
}
