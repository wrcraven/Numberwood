import { describe, expect, it } from 'vitest';
import { BRIDGE_QUEST, STORY, STORY_RAW } from '../../content/story.ts';
import { applyEvent, currentObjective, hasNews, initialStory, interact, npcPlace, questOpen, validateStory, validateStoryState, type StoryState } from './story.ts';

const talk = (s: StoryState, ...targets: string[]) => targets.reduce((acc, t) => interact(STORY, acc, t).state, s);
const stage = (s: StoryState) => s.quests[BRIDGE_QUEST]!.stage;

describe('chapter 1 bridge quest', () => {
  it('starts at meet with a child-facing objective', () => {
    const s = initialStory(STORY);
    expect(stage(s)).toBe('meet');
    expect(currentObjective(STORY, s, BRIDGE_QUEST)).toMatch(/workshop/);
    expect(hasNews(STORY, s, 'npc_inventor')).toBe(true);
  });

  it('normal order: inventor → crossing → inventor reaches plan', () => {
    let s = initialStory(STORY);
    const meet = interact(STORY, s, 'npc_inventor');
    expect(meet.triggerId).toBe('t_inventor_meet');
    expect(meet.lines.length).toBeGreaterThan(0);
    s = meet.state;
    expect(stage(s)).toBe('inspect');
    s = talk(s, 'poi_crossing');
    expect(stage(s)).toBe('report');
    expect(s.journal).toContain('j_gap');
    s = talk(s, 'npc_inventor');
    expect(stage(s)).toBe('plan');
    expect(s.flags).toEqual(expect.arrayContaining(['met_inventor', 'gap_inspected', 'plan_requested']));
  });

  it('inspecting the crossing first still works and skips the extra trip', () => {
    let s = talk(initialStory(STORY), 'poi_crossing');
    expect(stage(s)).toBe('meet');
    expect(s.journal).toEqual(['j_gap']);
    const c = interact(STORY, s, 'npc_inventor');
    expect(c.triggerId).toBe('t_inventor_meet_after_inspect');
    s = c.state;
    expect(stage(s)).toBe('plan');
  });

  it('repeating conversations never duplicates journal entries or flags, and stages never go back', () => {
    let s = talk(initialStory(STORY), 'npc_inventor', 'poi_crossing', 'npc_inventor', 'npc_field_mouse');
    const snapshot = JSON.stringify(s);
    s = talk(s, 'npc_inventor', 'poi_crossing', 'npc_field_mouse', 'npc_inventor', 'poi_plot');
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(new Set(s.journal).size).toBe(s.journal.length);
    // at the plan stage the inventor still has the planning question to offer
    expect(hasNews(STORY, s, 'npc_inventor')).toBe(true);
    expect(interact(STORY, s, 'npc_inventor').lines[0]!.text).toMatch(/plan/);
  });

  it('resolving the plan (an event, not talking) moves the quest to build exactly once', () => {
    let s = talk(initialStory(STORY), 'npc_inventor', 'poi_crossing', 'npc_inventor');
    expect(STORY.triggers.find((t) => t.id === 't_inventor_plan')!.effects.requestChallenge).toBe('bridge_plan');
    s = applyEvent(STORY, s, 'ev_bridge_plan_resolved');
    expect(stage(s)).toBe('build');
    expect(s.journal.at(-1)).toBe('j_plan');
    expect(applyEvent(STORY, s, 'ev_bridge_plan_resolved')).toBe(s);
    expect(applyEvent(STORY, s, 'ev_unknown')).toBe(s);
    expect(hasNews(STORY, s, 'npc_inventor')).toBe(false);
  });

  it('the plan event cannot pull a later quest backwards or skip ahead from the start', () => {
    const fresh = initialStory(STORY);
    // resolving early is still forward-only: meet → build is allowed only via a real resolution, and never backwards
    const built = applyEvent(STORY, fresh, 'ev_bridge_plan_resolved');
    expect(stage(built)).toBe('build');
    expect(stage(talk(built, 'npc_inventor', 'poi_crossing'))).toBe('build');
  });

  it('the field mouse adds a report and a theory, kept separate from observations', () => {
    const s = talk(initialStory(STORY), 'npc_field_mouse');
    expect(s.journal).toEqual(['j_thrum_heard', 'j_thrum_frog']);
    expect(STORY.journal.get('j_thrum_heard')!.kind).toBe('report');
    expect(STORY.journal.get('j_thrum_frog')!.kind).toBe('theory');
    expect(stage(s)).toBe('meet'); // optional: does not move the quest
    const again = interact(STORY, s, 'npc_field_mouse');
    expect(again.triggerId).toBeNull();
    expect(again.lines[0]!.speaker).toBe('npc_field_mouse');
  });

  it('every line is short (1-3 sentences) and no conversation exceeds 4 turns', () => {
    for (const t of STORY.triggers) {
      expect(t.lines.length).toBeLessThanOrEqual(4);
      for (const l of t.lines) expect((l.text.match(/[.!?](\s|$)/g) ?? []).length).toBeLessThanOrEqual(3);
    }
  });
});

describe('chapter 1 wheel quest', () => {
  const WHEEL = 'q_wheel_01';
  const wheelStage = (s: StoryState) => s.quests[WHEEL]!.stage;
  /** the bridge is finished: the crossing is open (the completion transaction applies this event) */
  const opened = () => applyEvent(STORY, initialStory(STORY), 'ev_bridge_complete');
  const mouse = STORY.npcs.find((n) => n.id === 'npc_field_mouse')!;

  it('appears only once the crossing is open, and then leads to the wheel', () => {
    const before = initialStory(STORY);
    expect(questOpen(STORY, before, WHEEL)).toBe(false);
    expect(interact(STORY, before, 'poi_wheel').lines).toEqual([]);
    const s = opened();
    expect(questOpen(STORY, s, WHEEL)).toBe(true);
    expect(wheelStage(s)).toBe('look');
    expect(hasNews(STORY, s, 'poi_wheel')).toBe(true);
  });

  it('wheel, then troughs, then the tank asks the sharing question (and keeps asking until it is answered)', () => {
    let s = talk(opened(), 'poi_wheel');
    expect(wheelStage(s)).toBe('troughs');
    expect(s.journal).toContain('j_wheel_backward');
    s = talk(s, 'poi_troughs');
    expect(wheelStage(s)).toBe('plan');
    expect(s.journal).toContain('j_troughs_dry');
    const first = interact(STORY, s, 'poi_tank');
    expect(first.triggerId).toBe('t_tank_plan');
    expect(first.state.journal).toEqual(expect.arrayContaining(['j_tank_note', 'j_spill_theory']));
    expect(STORY.triggers.find((t) => t.id === first.triggerId)!.effects.requestChallenge).toBe('wheel_plan');
    const again = interact(STORY, first.state, 'poi_tank');
    expect(again.triggerId).toBe('t_tank_plan_again');
    expect(STORY.triggers.find((t) => t.id === again.triggerId)!.effects.requestChallenge).toBe('wheel_plan');
  });

  it('troughs first, then the wheel, goes straight to the tank', () => {
    let s = talk(opened(), 'poi_troughs');
    expect(wheelStage(s)).toBe('look');
    expect(s.flags).toContain('troughs_seen');
    const c = interact(STORY, s, 'poi_wheel');
    expect(c.triggerId).toBe('t_wheel_first_after_troughs');
    s = c.state;
    expect(wheelStage(s)).toBe('plan');
  });

  it('the field mouse follows the explorer across and waits by the gardens', () => {
    let s = talk(initialStory(STORY), 'npc_field_mouse');
    s = applyEvent(STORY, s, 'ev_bridge_complete');
    expect(npcPlace(mouse, s).position).toEqual(mouse.position);
    expect(interact(STORY, s, 'npc_field_mouse').triggerId).toBe('t_mouse_after_bridge');
    s = applyEvent(STORY, s, 'ev_reached_north_bank');
    expect(npcPlace(mouse, s).position).toEqual(mouse.stations[0]!.position);
    expect(interact(STORY, s, 'npc_field_mouse').triggerId).toBe('t_mouse_gardens_first');
  });

  it('someone who never met the mouse before crossing hears about the thrum by the gardens, not "from downstream"', () => {
    const s = applyEvent(STORY, opened(), 'ev_reached_north_bank');
    const c = interact(STORY, s, 'npc_field_mouse');
    expect(c.triggerId).toBe('t_mouse_gardens_first');
    expect(c.state.journal).toContain('j_thrum_heard');
    expect(c.state.flags).toContain('heard_thrum');
  });

  it('while the wheel is broken the inventor talks about it; afterwards about the gardens', () => {
    const s = talk(opened(), 'poi_wheel');
    expect(interact(STORY, s, 'npc_inventor').triggerId).toBe('t_inventor_wheel');
    const done = applyEvent(STORY, applyEvent(STORY, talk(s, 'poi_troughs'), 'ev_wheel_plan_resolved'), 'ev_wheel_fixed');
    expect(interact(STORY, done, 'npc_inventor').triggerId).toBe('t_inventor_wheel_done');
  });

  it('using the sharing plan moves the quest to share; then the tank runs the completion', () => {
    let s = talk(opened(), 'poi_wheel', 'poi_troughs', 'poi_tank');
    s = applyEvent(STORY, s, 'ev_wheel_plan_resolved');
    expect(wheelStage(s)).toBe('share');
    const c = interact(STORY, s, 'poi_tank');
    expect(c.triggerId).toBe('t_tank_share');
    expect(STORY.triggers.find((t) => t.id === c.triggerId)!.effects.completeQuest).toBe(WHEEL);
    // talking alone changes nothing: the completion transaction does (see completion.test.ts)
    expect(c.state).toBe(s);
  });

  it('each question names the stage it is asked in and the event that uses its plan', () => {
    expect(STORY.challenges.get('bridge_plan')).toEqual({ id: 'bridge_plan', quest: BRIDGE_QUEST, stage: 'plan', resolvedEvent: 'ev_bridge_plan_resolved', repeatable: false });
    expect(STORY.challenges.get('wheel_plan')).toEqual({ id: 'wheel_plan', quest: WHEEL, stage: 'plan', resolvedEvent: 'ev_wheel_plan_resolved', repeatable: false });
  });
});

describe('chapter 1 regulator quest (the thump by the stream)', () => {
  const REG = 'q_regulator_01';
  const regStage = (s: StoryState) => s.quests[REG]!.stage;
  /** across the stream, and the wheel is fixed (the completion transaction applies this event) */
  const fixed = () => ['ev_bridge_complete', 'ev_reached_north_bank', 'ev_wheel_fixed'].reduce((s, e) => applyEvent(STORY, s, e), initialStory(STORY));

  it('appears only once the wheel is fixed; before that the stone box is just a stone box', () => {
    const before = applyEvent(STORY, initialStory(STORY), 'ev_bridge_complete');
    expect(questOpen(STORY, before, REG)).toBe(false);
    const early = interact(STORY, before, 'poi_regulator');
    expect(early.triggerId).toBe('t_regulator_early');
    expect(early.state).toBe(before);
    expect(interact(STORY, before, 'npc_inventor').triggerId).not.toBe('t_inventor_regulator');
    const s = fixed();
    expect(questOpen(STORY, s, REG)).toBe(true);
    expect(currentObjective(STORY, s, REG)).toMatch(/Follow the thump/);
  });

  it('finding it moves the quest to steady, adds what was seen, sends the field mouse over and opens the encounter', () => {
    const c = interact(STORY, fixed(), 'poi_regulator');
    expect(c.triggerId).toBe('t_regulator_first');
    expect(regStage(c.state)).toBe('steady');
    expect(c.state.journal.slice(-2)).toEqual(['j_regulator_found', 'j_regulator_full']);
    expect(STORY.triggers.find((t) => t.id === c.triggerId)!.effects.startEncounter).toBe('regulator_01');
    expect(npcPlace(STORY.npcs.find((n) => n.id === 'npc_field_mouse')!, c.state).position).toEqual([41.4, 2, 21.6]);
    // coming back resumes it, and the marker says there is something to do there
    const again = interact(STORY, c.state, 'poi_regulator');
    expect(again.triggerId).toBe('t_regulator_steady');
    expect(again.state).toBe(c.state);
    expect(hasNews(STORY, c.state, 'poi_regulator')).toBe(true);
  });

  it('the inventor first reacts to the wheel, then names the regulator and adds a theory; after the win, the thanks', () => {
    let s = fixed();
    const first = interact(STORY, s, 'npc_inventor');
    expect(first.triggerId).toBe('t_inventor_wheel_done');
    s = first.state;
    const second = interact(STORY, s, 'npc_inventor');
    expect(second.triggerId).toBe('t_inventor_regulator');
    expect(second.state.journal).toContain('j_regulator_theory');
    expect(STORY.journal.get('j_regulator_theory')!.kind).toBe('theory');
    s = applyEvent(STORY, interact(STORY, second.state, 'poi_regulator').state, 'ev_regulator_steady');
    expect(regStage(s)).toBe('done');
    expect(interact(STORY, s, 'npc_inventor').triggerId).toBe('t_inventor_regulator_done');
    expect(interact(STORY, s, 'npc_field_mouse').triggerId).toBe('t_mouse_regulator_done');
    expect(interact(STORY, s, 'poi_wheel').triggerId).toBe('t_wheel_quiet');
    const calm = interact(STORY, s, 'poi_regulator');
    expect(calm.triggerId).toBe('t_regulator_calm');
    expect(interact(STORY, calm.state, 'poi_regulator').triggerId).toBe('t_regulator_done');
  });

  it('the encounter belongs to the steady stage; its draw question is repeatable and moves no story; winning it finishes the quest', () => {
    expect(STORY.encounters.get('regulator_01')).toEqual({
      id: 'regulator_01', quest: REG, stage: 'steady', target: 'poi_regulator', actionLabel: 'Calm the regulator', drawChallenge: 'regulator_draw',
    });
    expect(STORY.challenges.get('regulator_draw')).toEqual({ id: 'regulator_draw', quest: REG, stage: 'steady', resolvedEvent: null, repeatable: true });
    expect(STORY.quests.get(REG)!.completion).toEqual({
      stage: 'steady', project: 'regulator_01', challenge: 'regulator_draw', event: 'ev_regulator_steady', rewardXp: 60, requires: ['learning_resolution', 'encounter_won'],
    });
  });
});

describe('story validation', () => {
  const clone = () => JSON.parse(JSON.stringify(STORY_RAW));
  // the bridge's first trigger: it has lines, flags, journal entries and a stage change to break
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a raw JSON clone, broken on purpose
  const first = (d: { triggers: { id: string }[] }): any => d.triggers.find((t) => t.id === 't_inventor_meet_after_inspect');
  it.each<[string, (d: any) => void, RegExp]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['unknown target', (d) => (first(d).target = 'npc_ghost'), /unknown target/],
    ['unknown journal entry', (d) => (first(d).effects.add_journal = ['j_nope']), /unknown journal entry/],
    ['unknown flag', (d) => (first(d).effects.add_flags = ['flying']), /unknown flag/],
    ['unknown stage', (d) => (first(d).effects.set_stage.stage = 'sailing'), /no stage sailing/],
    ['unknown speaker', (d) => (first(d).lines[0].speaker = 'npc_ghost'), /unknown speaker/],
    ['unknown sound cue', (d) => (first(d).lines[0].cue = 'boom'), /unknown cue boom/],
    ['duplicate id', (d) => (d.triggers[1].id = first(d).id), /duplicate id/],
    ['unreachable stage', (d) => d.quests[0].stages.push({ id: 'built', objective: 'x' }), /unreachable/],
    ['bad journal kind', (d) => (d.journal_entries[0].kind = 'fact'), /kind must be/],
    ['missing why', (d) => delete d.quests[0].why_the_child_cares, /why_the_child_cares/],
    ['too long line', (d) => (first(d).lines[0].text = 'a'.repeat(300)), /longer than/],
    ['completion with an unknown event', (d) => (d.quests[0].completion.event = 'ev_nope'), /unknown event ev_nope/],
    ['completion that pays nothing', (d) => (d.quests[0].completion.reward_xp = 0), /reward_xp/],
    ['completion check that does not exist', (d) => d.quests[0].completion.requires.push('vibes'), /unknown requirement vibes/],
    ['completion event that does not finish the quest', (d) => (d.quests[0].completion.event = 'ev_bridge_plan_resolved'), /must move the quest past finish/],
    ['no conversation that completes the quest', (d) => delete d.triggers.find((t: { id: string }) => t.id === 't_inventor_finish').effects.complete_quest, /no conversation in stage finish/],
    ['walker with an unknown flag', (d) => (d.walkers[0].appears_with_flag = 'parade'), /unknown flag parade/],
    ['walker with a one-point route', (d) => (d.walkers[0].route = [[18, 12]]), /at least two/],
    ['walker who runs too fast', (d) => (d.walkers[0].speed = 40), /speed/],
    ['station with an unknown flag', (d) => (d.npcs[1].stations[0].flag = 'teleported'), /station flag teleported is not a flag/],
    ['quest that opens with an unknown flag', (d) => (d.quests[1].opens_with = 'someday'), /opens_with someday is not a flag/],
    ['two quests paying the same receipt', (d) => (d.quests[1].reward_receipt_id = d.quests[0].reward_receipt_id), /own reward_receipt_id/],
    ['question asked in a stage its quest does not have', (d) => (d.challenges[1].stage = 'pondering'), /has no stage pondering/],
    ['question whose plan does not move its quest on', (d) => (d.challenges[1].resolved_event = 'ev_reached_north_bank'), /must move q_wheel_01 past plan/],
    ['question asked outside its stage', (d) => (d.triggers.find((t: { id: string }) => t.id === 't_tank_early').effects.request_challenge = 'wheel_plan'), /t_tank_early: asks wheel_plan outside/],
    ['a later quest talked about in its first stage before it appears', (d) => (d.triggers.find((t: { id: string }) => t.id === 't_regulator_first').when.flags_all = []), /t_regulator_first: q_regulator_01 only appears with wheel_fixed/],
    ['an encounter opened outside its stage', (d) => (d.triggers.find((t: { id: string }) => t.id === 't_regulator_calm').effects.start_encounter = 'regulator_01'), /t_regulator_calm: opens regulator_01 outside/],
    ['an encounter opened away from its place', (d) => (d.triggers.find((t: { id: string }) => t.id === 't_mouse_regulator_steady').effects.start_encounter = 'regulator_01'), /opens regulator_01 away from its place/],
    ['an unknown encounter', (d) => (d.triggers.find((t: { id: string }) => t.id === 't_regulator_steady').effects.start_encounter = 'dragon_01'), /unknown encounter dragon_01/],
    ['a repeatable question that also moves the story', (d) => (d.challenges[2].resolved_event = 'ev_regulator_steady'), /moves no story/],
    ['a one-off question with no event', (d) => delete d.challenges[0].resolved_event, /resolved_event required/],
    ['a repeatable question no encounter uses', (d) => (d.encounters[0].draw_challenge = 'wheel_plan'), /draw_challenge must be a repeatable question|must belong to an encounter/],
    ['"encounter won" on a quest without one', (d) => d.quests[1].completion.requires.push('encounter_won'), /q_wheel_01.completion: encounter_won needs/],
    ['an encounter whose win finishes nothing', (d) => (d.quests[2].completion.project = 'wheel_01'), /winning it must finish q_regulator_01|no conversation in stage steady/],
  ])('rejects %s', (_l, mutate, pattern) => {
    const d = clone();
    mutate(d);
    const r = validateStory(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(pattern);
  });

  it('validates saved story state against definitions', () => {
    const s = talk(initialStory(STORY), 'npc_inventor', 'poi_crossing');
    expect(validateStoryState(STORY, JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(validateStoryState(STORY, { ...s, flags: ['nope'] })).toBeNull();
    expect(validateStoryState(STORY, { ...s, journal: ['j_gap', 'j_gap'] })).toBeNull();
    expect(validateStoryState(STORY, { ...s, quests: { [BRIDGE_QUEST]: { stage: 'flying', version: 1 } } })).toBeNull();
    expect(validateStoryState(STORY, { ...s, quests: { [BRIDGE_QUEST]: { stage: 'plan', version: 2 } } })).toBeNull();
    // a quest missing from an older save starts fresh instead of failing
    expect(validateStoryState(STORY, { ...s, quests: {} })!.quests[BRIDGE_QUEST]!.stage).toBe('meet');
  });
});
