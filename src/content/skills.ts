/** Plain-language names for the starter skills (content/STARTER_SKILLS.json), for the private progress view. */
import raw from '../../content/STARTER_SKILLS.json' with { type: 'json' };

export const SKILL_LABEL: ReadonlyMap<string, string> = new Map(raw.skills.map((s) => [s.id, s.objective]));
