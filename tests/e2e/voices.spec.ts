import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { place, readConversation, snap, start } from './helpers.ts';

/** line key -> [clip file, seconds], as recorded */
const CLIPS = (JSON.parse(readFileSync(new URL('../../src/assets/voices/manifest.json', import.meta.url), 'utf8')) as { clips: Record<string, [string, number]> }).clips;
const INTRO = 'narrator|Follow the golden arrow';

/**
 * Character voices are recorded ahead of time and shipped in the game, one
 * small file per line, so a spoken line plays from the game's own files: no
 * speech service and no network. Only the lines being said are decoded.
 */
test('spoken lines play from the recorded voices, each character in their own voice', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4173')) errors.push(`external request ${r.url()}`); });
  // the first-run cards, as start() taps through them, but waiting for the intro card to be read aloud
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
  await page.locator('#welcome-options input[value="unsure"]').check();
  await page.locator('#btn-welcome-go').click();
  await page.locator('#btn-creator-done').click();
  await expect(page.locator('#intro')).toBeVisible();
  await expect.poll(async () => (await snap(page)).voice.played.some((p) => p.key.startsWith(INTRO)), { timeout: 5000 }).toBe(true);
  let s = await snap(page);
  expect(s.voice.available).toBe(true);
  const intro = s.voice.played.find((p) => p.key.startsWith(INTRO))!;
  // the whole line was decoded: it is as long as its recording
  expect(intro.duration).toBeGreaterThan(2);
  expect(Math.abs(intro.duration - CLIPS[intro.key]![1])).toBeLessThan(0.05);
  await page.locator('#btn-intro-ok').click();
  await expect(page.locator('#intro')).toBeHidden();
  await page.waitForTimeout(500);

  // walking up to the inventor starts the talk; the inventor speaks in their own voice
  await place(page, 18.6, 7.4);
  await expect(page.locator('#speech')).toBeVisible({ timeout: 2000 });
  await expect.poll(async () => (await snap(page)).voice.played.some((p) => p.key.startsWith('npc_inventor|')), { timeout: 5000 }).toBe(true);
  await readConversation(page);
  s = await snap(page);
  const inventor = s.voice.played.filter((p) => p.key.startsWith('npc_inventor|'));
  for (const p of inventor) expect(Math.abs(p.duration - CLIPS[p.key]![1]), p.key).toBeLessThan(0.05);
  // only the recent lines stay decoded, so a phone never holds every recording at once
  expect(s.voice.loadedSeconds).toBeGreaterThan(0);
  expect(s.voice.loadedSeconds).toBeLessThanOrEqual(60);
  expect(errors).toEqual([]); // includes: no request left the game's own server
});

/**
 * Every written prompt can be heard (D94): the speaker buttons on the goal card
 * and in the journal read the goal out loud, even with automatic reading off.
 */
test('speaker buttons read the goal and the journal even with automatic reading off', async ({ page }) => {
  const errors: string[] = [];
  await start(page, errors);
  await page.locator('#btn-settings').click();
  await page.locator('#opt-read-aloud').uncheck();
  await page.locator('#btn-settings-close').click();
  const goal = (await page.locator('#objective-text').textContent())!;
  const title = (await page.locator('#objective-title').textContent())!;
  expect(CLIPS[`narrator|${goal}`], goal).toBeTruthy();
  expect(CLIPS[`narrator|${title}`], title).toBeTruthy();
  const before = (await snap(page)).voice.played.length;
  await page.locator('#btn-objective-read').click();
  await expect.poll(async () => (await snap(page)).voice.played.slice(before).map((p) => p.key), { timeout: 5000 }).toContain(`narrator|${goal}`);
  expect((await snap(page)).voice.played.slice(before)[0]?.key).toBe(`narrator|${title}`);
  await page.locator('#btn-journal').click();
  await page.locator('#btn-journal-read').click();
  await expect.poll(async () => (await snap(page)).voice.played.at(-1)?.key, { timeout: 5000 }).toBe(`narrator|${goal}`);
  expect(errors).toEqual([]);
});
