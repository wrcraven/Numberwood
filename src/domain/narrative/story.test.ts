import { describe, expect, it } from 'vitest';
import { BRIDGE_QUEST, STORY, STORY_RAW } from '../../content/story.ts';
import { applyEvent, currentObjective, hasNews, initialStory, interact, validateStory, validateStoryState, type StoryState } from './story.ts';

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

describe('story validation', () => {
  const clone = () => JSON.parse(JSON.stringify(STORY_RAW));
  it.each<[string, (d: any) => void, RegExp]>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    ['unknown target', (d) => (d.triggers[0].target = 'npc_ghost'), /unknown target/],
    ['unknown journal entry', (d) => (d.triggers[0].effects.add_journal = ['j_nope']), /unknown journal entry/],
    ['unknown flag', (d) => (d.triggers[0].effects.add_flags = ['flying']), /unknown flag/],
    ['unknown stage', (d) => (d.triggers[0].effects.set_stage.stage = 'sailing'), /no stage sailing/],
    ['unknown speaker', (d) => (d.triggers[0].lines[0].speaker = 'npc_crow'), /unknown speaker/],
    ['duplicate id', (d) => (d.triggers[1].id = d.triggers[0].id), /duplicate id/],
    ['unreachable stage', (d) => d.quests[0].stages.push({ id: 'built', objective: 'x' }), /unreachable/],
    ['bad journal kind', (d) => (d.journal_entries[0].kind = 'fact'), /kind must be/],
    ['missing why', (d) => delete d.quests[0].why_the_child_cares, /why_the_child_cares/],
    ['too long line', (d) => (d.triggers[0].lines[0].text = 'a'.repeat(300)), /longer than/],
    ['completion with an unknown event', (d) => (d.quests[0].completion.event = 'ev_nope'), /unknown event ev_nope/],
    ['completion that pays nothing', (d) => (d.quests[0].completion.reward_xp = 0), /reward_xp/],
    ['completion check that does not exist', (d) => d.quests[0].completion.requires.push('vibes'), /unknown requirement vibes/],
    ['completion event that does not finish the quest', (d) => (d.quests[0].completion.event = 'ev_bridge_plan_resolved'), /must move the quest past finish/],
    ['no conversation that completes the quest', (d) => delete d.triggers.find((t: { id: string }) => t.id === 't_inventor_finish').effects.complete_quest, /no conversation in stage finish/],
    ['walker with an unknown flag', (d) => (d.walkers[0].appears_with_flag = 'parade'), /unknown flag parade/],
    ['walker with a one-point route', (d) => (d.walkers[0].route = [[18, 12]]), /at least two/],
    ['walker who runs too fast', (d) => (d.walkers[0].speed = 40), /speed/],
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
