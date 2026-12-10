/** Validated chapter 1 story data. Invalid content fails loudly at boot and in npm run validate:content. */
import raw from './story/chapter1.json' with { type: 'json' };
import { validateStory, type StoryDefs } from '../domain/narrative/story.ts';

export const STORY_RAW: unknown = raw;

function load(): StoryDefs {
  const r = validateStory(raw);
  if (!r.ok) throw new Error(`Invalid story content:\n${r.errors.join('\n')}`);
  return r.value;
}

export const STORY: StoryDefs = load();
export const BRIDGE_QUEST = 'q_bridge_01';
