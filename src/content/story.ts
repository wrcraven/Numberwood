/** Validated story data, chapters 1 and 2. Invalid content fails loudly at boot and in npm run validate:content. */
import chapter1 from './story/chapter1.json' with { type: 'json' };
import chapter2 from './story/chapter2.json' with { type: 'json' };
import chapter3 from './story/chapter3.json' with { type: 'json' };
import chapter4 from './story/chapter4.json' with { type: 'json' };
import chapter5 from './story/chapter5.json' with { type: 'json' };
import { mergeChapters, validateStory, type StoryDefs } from '../domain/narrative/story.ts';

/** Both chapters as one story (a later chapter's triggers are checked first, so its lines win where both match). */
export const STORY_RAW: unknown = mergeChapters([chapter1, chapter2, chapter3, chapter4, chapter5]);
const raw = STORY_RAW;

function load(): StoryDefs {
  const r = validateStory(raw);
  if (!r.ok) throw new Error(`Invalid story content:\n${r.errors.join('\n')}`);
  return r.value;
}

export const STORY: StoryDefs = load();
export const BRIDGE_QUEST = 'q_bridge_01';
export const WHEEL_QUEST = 'q_wheel_01';
/** the water wheel itself (looking at it turns the camera to the waterworks) */
export const WHEEL_POI = 'poi_wheel';
/** the water tank by the wheel: its gates share the water out */
export const WHEEL_TANK = 'poi_tank';
export const REGULATOR_QUEST = 'q_regulator_01';
/** the old regulator in the edge of the stream (its encounter is played here) */
export const REGULATOR_POI = 'poi_regulator';
export const MOSS_QUEST = 'q_moss_01';
/** set by the last conversation of the chapter (the hedgehog's mark): the chapter is complete, free play goes on */
export const CHAPTER_COMPLETE_FLAG = 'chapter1_complete';
/** the chapter's working title (VERTICAL_SLICE.md), shown when it is complete */
export const CHAPTER_TITLE = 'A Crossing in the Wrong Direction';
/** set by the last conversation of chapter 5 (the old turtle at the counting stone): the first story (arc 1) is complete */
export const ARC_COMPLETE_FLAG = 'chapter5_complete';
/** chapter 5's working title (design/NARRATIVE.md) */
export const ARC_TITLE = 'Under the Old Fields';
/** the chapter endings that show a banner once, in story order */
export const BANNER_FLAGS = [CHAPTER_COMPLETE_FLAG, ARC_COMPLETE_FLAG] as const;
/** the little flap on the regulator's side, where the moss carrier is stuck */
export const REGULATOR_FLAP = 'poi_regulator_flap';
export const NOTES_QUEST = 'q_notes_01';
/** the little hollow on the north meadow where the chime-wings chime */
export const CHIME_HOLLOW = 'poi_chime_hollow';
/** the hedgehog's listening station beside it: its beat board is set in its own panel */
export const LISTENING_STATION = 'poi_listening_station';
