/* Validates design fixtures and authored runtime content. Run: npm run validate:content */
import { readFileSync } from 'node:fs';
import { validateAll } from '../src/content/validate.ts';
import { WOODLAND } from '../src/content/woodland.ts';

const read = (p: string): unknown => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const report = validateAll(read('content/STARTER_SKILLS.json'), read('content/SLICE_CONTRACT.json'), WOODLAND, read('src/content/story/chapter1.json'));
for (const f of report.facts) console.log(`ok   ${f}`);
for (const e of report.errors) console.error(`FAIL ${e}`);
if (report.errors.length > 0) {
  console.error(`${report.errors.length} content error(s)`);
  process.exit(1);
}
console.log('Content validation passed.');
