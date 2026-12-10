import { expect, test } from '@playwright/test';
import { place, readConversation, snap, start } from './helpers.ts';

/**
 * Character voices are recorded ahead of time and shipped in the game, so a
 * spoken line plays from the local pack: no speech service and no network.
 */
test('spoken lines play from the recorded voice pack, each character in their own voice', async ({ page }) => {
  const errors: string[] = [];
  await start(page, errors); // taps through the intro, which is read aloud
  await expect.poll(async () => (await snap(page)).voice.loadedSeconds, { timeout: 15_000 }).toBeGreaterThan(60);
  let s = await snap(page);
  expect(s.voice.available).toBe(true);
  const intro = s.voice.played.find((p) => p.key.startsWith('narrator|Follow the golden arrow'));
  expect(intro, 'the intro card was read aloud from the pack').toBeTruthy();
  expect(intro!.duration).toBeGreaterThan(2);

  // walking up to the inventor starts the talk; the inventor speaks in their own voice
  await place(page, 18.6, 7.4);
  await expect(page.locator('#speech')).toBeVisible({ timeout: 2000 });
  await expect.poll(async () => (await snap(page)).voice.played.some((p) => p.key.startsWith('npc_inventor|')), { timeout: 5000 }).toBe(true);
  await readConversation(page);
  s = await snap(page);
  const inventor = s.voice.played.filter((p) => p.key.startsWith('npc_inventor|'));
  // every clip sits inside the decoded pack
  for (const p of inventor) expect(p.start + p.duration).toBeLessThanOrEqual(s.voice.loadedSeconds + 0.01);
  expect(errors).toEqual([]); // includes: no request left the game's own server
});
