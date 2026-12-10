/** Guided-project rules derived from the authored region (one canonical blueprint). */
import { projectRules, type ProjectRules } from '../domain/world/project.ts';
import { WOODLAND } from './woodland.ts';

export const BRIDGE_PROJECT: ProjectRules = projectRules(WOODLAND.bridge);
export const PROJECTS: readonly ProjectRules[] = [BRIDGE_PROJECT];
