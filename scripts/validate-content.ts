/* Validates design fixtures and authored runtime content. Run: npm run validate:content */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { validateAll } from '../src/content/validate.ts';
import { WOODLAND } from '../src/content/woodland.ts';
import { lineKey, spokenLines } from '../src/audio/lines.ts';
import { STORY_RAW } from '../src/content/story.ts';

const read = (p: string): unknown => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const report = validateAll(read('content/STARTER_SKILLS.json'), read('content/SLICE_CONTRACT.json'), WOODLAND, STORY_RAW);
// recorded voices: every line the game can say must have a recording once the voice pack exists
const lines = spokenLines();
const manifestUrl = new URL('../src/assets/voices/manifest.json', import.meta.url);
if (existsSync(manifestUrl)) {
  // each line is its own file, clips/<name>.m4a, listed in the index as [name, seconds]
  const clips = (JSON.parse(readFileSync(manifestUrl, 'utf8')) as { clips: Record<string, readonly [string, number]> }).clips;
  const files = new Set(readdirSync(new URL('../src/assets/voices/clips/', import.meta.url)));
  const missing = lines.filter((l) => !files.has(`${clips[lineKey(l.speaker, l.text)]?.[0]}.m4a`));
  for (const l of missing) report.errors.push(`voice: no recording for ${l.speaker}: "${l.text}" (run scripts/voices/record.py)`);
  // the game ships every file in clips/, so a file no line uses would only add weight
  const used = new Set(Object.values(clips).map((c) => `${c[0]}.m4a`));
  for (const f of files) if (!used.has(f)) report.errors.push(`voice: clips/${f} is not in the index (run scripts/voices/record.py to tidy up)`);
  if (missing.length === 0) report.facts.push(`${lines.length} spoken lines, every one recorded in its own file`);
} else {
  report.facts.push(`${lines.length} spoken lines; voice pack not recorded yet, so read-aloud is silent`);
}
for (const f of report.facts) console.log(`ok   ${f}`);
for (const e of report.errors) console.error(`FAIL ${e}`);
if (report.errors.length > 0) {
  console.error(`${report.errors.length} content error(s)`);
  process.exit(1);
}
console.log('Content validation passed.');
