/* Validates design fixtures and authored runtime content. Run: npm run validate:content */
import { existsSync, readFileSync } from 'node:fs';
import { validateAll } from '../src/content/validate.ts';
import { WOODLAND } from '../src/content/woodland.ts';
import { lineKey, spokenLines } from '../src/audio/lines.ts';

const read = (p: string): unknown => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const report = validateAll(read('content/STARTER_SKILLS.json'), read('content/SLICE_CONTRACT.json'), WOODLAND, read('src/content/story/chapter1.json'));
// recorded voices: every line the game can say must have a recording once the voice pack exists
const lines = spokenLines();
const manifestUrl = new URL('../src/assets/voices/manifest.json', import.meta.url);
if (existsSync(manifestUrl)) {
  const clips = (JSON.parse(readFileSync(manifestUrl, 'utf8')) as { clips: Record<string, unknown> }).clips;
  const missing = lines.filter((l) => !clips[lineKey(l.speaker, l.text)]);
  for (const l of missing) report.errors.push(`voice: no recording for ${l.speaker}: "${l.text}" (run scripts/voices/record.sh)`);
  if (missing.length === 0) report.facts.push(`${lines.length} spoken lines, every one recorded`);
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
