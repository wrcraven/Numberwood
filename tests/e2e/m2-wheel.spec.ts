import { expect, test, type Page } from '@playwright/test';
import { flush, isTouch, place, readConversation, snap, start, talk, walk, type Snapshot } from './helpers.ts';

const WHEEL = 'q_wheel_01';
type Hooks = { __nw: { finishBridge(): void; ready: boolean } };

/** The bridge is the M1 tests' job: here it is finished with the game's own rules, then the page reloads from the save. */
async function bridgeDone(page: Page) {
  await page.evaluate(() => (window as unknown as Hooks).__nw.finishBridge());
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
}

/** Look at the wheel, then the troughs, then the tank: the sharing question opens. */
async function reachSharing(page: Page, reducedMotion = false) {
  await place(page, 26.6, 21.2);
  await talk(page);
  await expect(page.locator('#speech-text')).toContainText('turning backward');
  if (!reducedMotion) await expect.poll(async () => (await snap(page)).look).toBe('wheel'); // the camera shows the wheel while it is talked about
  const atWheel = await readConversation(page);
  expect(atWheel.join(' ')).toMatch(/bone dry/);
  expect((await snap(page)).wheel.stage).toBe('troughs');
  await place(page, 36.6, 22.4);
  await talk(page);
  expect((await readConversation(page)).join(' ')).toMatch(/exactly the same size/);
  await place(page, 32.2, 21.8);
  await talk(page);
  expect((await readConversation(page)).join(' ')).toMatch(/12 units/);
  await expect(page.locator('#challenge')).toBeVisible();
  await expect(page.locator('#challenge-title')).toHaveText('Sharing the water');
}

/** Answer the sharing question, whatever the variant: count or add (12 in all), share or fraction (4 each), or a 1:1:1 split. */
async function solveSharing(page: Page) {
  const boxes = page.locator('#challenge-answers input');
  const prompt = (await page.locator('#challenge-prompt').textContent()) ?? '';
  const values = (await boxes.count()) === 3 ? ['4', '4', '4'] : /containers in all|= \?/.test(prompt) ? ['12'] : ['4'];
  for (const [i, v] of values.entries()) await boxes.nth(i).fill(v);
  await page.locator('#btn-check').click();
  await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
  await page.locator('#btn-use-plan').click();
  await expect(page.locator('#challenge')).toBeHidden();
}

const more = (page: Page, crop: string) => page.getByRole('button', { name: `More water for the ${crop}` }).click();

/** Everything the share decides, minus timing: the same at every readiness and with any amount of help. */
const outcome = (s: Snapshot) => ({
  stage: s.story.quests[WHEEL]!.stage,
  flags: [...s.story.flags].sort(),
  xp: s.progress.xp,
  receipts: s.progress.receipts.map((r) => `${r.id}:${r.xp}`),
  wheel: { fixed: s.wheel.fixed, tank: s.wheel.tank, troughs: s.wheel.troughs },
  tokens: s.learning.tokens.map((t) => ({ energy: t.energy, consumed: t.consumed })),
});

test.describe('M2 the backwards wheel', () => {
  test('across the crossing: the field mouse follows, the gates refuse an unfair share, "Show me" deals 4 + 4 + 4, the wheel turns the right way, 40 XP once, reload keeps it', async ({ page }, info) => {
    test.setTimeout(300_000);
    const touch = isTouch(info.project.name);
    const errors: string[] = [];
    await start(page, errors);
    await bridgeDone(page);

    // the wheel downstream turns backward, pushed by the tank's spill; the arrow leads over the crossing to it
    let s = await snap(page);
    expect(s.activeQuest).toBe(WHEEL);
    expect(s.goal?.id).toBe('poi_wheel');
    await expect(page.locator('#objective-title')).toHaveText('The backwards wheel');
    expect(s.wheel).toMatchObject({ fixed: false, tank: 12, troughs: [0, 0, 0], stage: 'look' });
    expect(s.wheel.drawn.wheelSpeed).toBeLessThan(0);
    expect(s.wheel.drawn).toMatchObject({ spill: true, droop: 1, litMarkers: 0 });
    expect(s.npcs.find((n) => n.id === 'npc_field_mouse')!.position).toEqual([14.6, 2, 11.3]);

    // walk over the crossing like a player: on the far bank, the field mouse has come along to the gardens
    await place(page, 17.5, 11.5);
    await walk(page, touch, 'north', 2600);
    await expect.poll(async () => (await snap(page)).avatar[2]).toBeGreaterThan(19.5);
    await expect.poll(async () => (await snap(page)).npcs.find((n) => n.id === 'npc_field_mouse')!.position).toEqual([35.4, 2, 23.6]);
    expect((await snap(page)).story.flags).toContain('crossed');

    await reachSharing(page);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-wheel-question.png` });
    await solveSharing(page);

    // by the tank, the gates open straight away; the plan stays in view
    await expect(page.locator('#water')).toBeVisible();
    await expect(page.locator('#water-plan')).toHaveText('Plan: share the 12 units equally, 4 into each trough.');
    await expect(page.locator('#water-left')).toHaveText('12 units left in the tank.');
    s = await snap(page);
    expect(s.wheel).toMatchObject({ stage: 'share', ready: true, planned: [0, 0, 0] });
    expect(s.interactLabel).toBe('Share the water');

    // all shut: refused, nothing moves
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water-feedback')).toContainText('still shut');
    // 6 + 6 + 0: the tank empties, but one trough would overflow; the second wrong try offers to show the dealing
    for (let i = 0; i < 6; i++) {
      await more(page, 'carrots');
      await more(page, 'cabbages');
    }
    await expect(page.locator('#water-left')).toHaveText('The tank is empty: every unit has a trough.');
    await expect(page.locator('#water-gates .trough[data-over="true"]')).toHaveCount(2);
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water-feedback')).toContainText('overflow');
    await expect(page.locator('#btn-water-deal')).toBeVisible();
    expect((await snap(page)).wheel).toMatchObject({ fixed: false, tank: 12 }); // a refused share changes nothing in the world
    await expect.poll(async () => (await snap(page)).voice.played.some((p) => p.key.startsWith('narrator|One trough would overflow')), { timeout: 8000 }).toBe(true);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-wheel-gates.png` });

    // "Show me": one unit to each trough in turn, until the tank is empty; then the child opens the gates
    await page.locator('#btn-water-deal').click();
    await expect.poll(async () => (await snap(page)).waterPanel?.counts, { timeout: 15_000 }).toEqual([4, 4, 4]);
    await expect(page.locator('#btn-water-open')).toBeFocused();
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water')).toBeHidden();
    await expect(page.locator('#speech-text')).toContainText('The gates open.');
    await expect(page.locator('#reward')).toContainText('The backwards wheel');
    await expect(page.locator('#reward-xp')).toHaveText('+40 XP');
    s = await snap(page);
    expect(s.progress.xp).toBe(80);
    expect(s.progress.receipts.map((r) => r.id)).toEqual(['rcpt_q_bridge_01_v1', 'rcpt_q_wheel_01_v1']);
    expect(s.wheel).toMatchObject({ fixed: true, tank: 0, troughs: [4, 4, 4], stage: 'done' });
    expect(s.look).toBe('wheel');
    // the water runs along the channel into the troughs, the spill stops and the wheel turns the right way, with the stream
    await expect.poll(async () => (await snap(page)).wheel.drawn.troughUnits, { timeout: 15_000 }).toEqual([4, 4, 4]);
    await expect.poll(async () => (await snap(page)).wheel.drawn.wheelSpeed, { timeout: 15_000 }).toBeGreaterThan(0.45);
    await expect.poll(async () => (await snap(page)).wheel.drawn.droop, { timeout: 15_000 }).toBe(0); // the gardens perk up over a few seconds
    s = await snap(page);
    expect(s.wheel.drawn).toMatchObject({ spill: false, litMarkers: 12 });
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-wheel-fixed.png` });
    const lines = await readConversation(page);
    expect(lines.at(-1)).toMatch(/thump/);
    await expect.poll(async () => (await snap(page)).look).toBeNull(); // then the camera comes back to the explorer
    // the thump is still there, so the next quest opens straight away and the arrow leads to it (M2 task 2)
    await expect(page.locator('#objective-title')).toHaveText('The thump by the stream');
    s = await snap(page);
    expect(s.goal?.id).toBe('poi_regulator');
    expect(s.story.journal.slice(-2)).toEqual(['j_wheel_fixed', 'j_pulse_still']);

    // the tank again: no second reward
    await place(page, 32.2, 21.8);
    await page.locator('#btn-interact').click();
    await readConversation(page);
    expect((await snap(page)).progress.xp).toBe(80);

    // reload: fixed and paid once, and the wheel is already turning the right way
    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
    s = await snap(page);
    expect(s.progress.xp).toBe(80);
    expect(s.progress.receipts).toHaveLength(2);
    expect(s.wheel).toMatchObject({ fixed: true, tank: 0, troughs: [4, 4, 4] });
    expect(s.wheel.drawn.wheelSpeed).toBeGreaterThan(0);
    expect(s.wheel.drawn.spill).toBe(false);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('the same share at two readiness settings (counting with the answer shown, ratios solved) gives the same reward and world', async ({ browser }, info) => {
    test.skip(isTouch(info.project.name), 'rule check, one size is enough');
    test.setTimeout(420_000);
    const outcomes = [];
    for (const grade of ['K', '6']) {
      const { viewport, baseURL } = info.project.use;
      const context = await browser.newContext({ ...(viewport ? { viewport } : {}), ...(baseURL ? { baseURL } : {}) }); // a new player
      const page = await context.newPage();
      const errors: string[] = [];
      await start(page, errors, grade);
      await bridgeDone(page);
      await reachSharing(page);
      if (grade === 'K') {
        // two wrong counts, the explainer, then the game shows the answer: the share goes on, no mastery is claimed
        const box = page.locator('#challenge-answers input').first();
        await box.fill('10');
        await page.locator('#btn-check').click();
        await expect(page.locator('#challenge-feedback')).not.toBeEmpty();
        await box.fill('11');
        await page.locator('#btn-check').click();
        await expect(page.locator('#explainer')).toBeVisible();
        await page.locator('#btn-explainer-close').click();
        await page.locator('#btn-reveal').click();
        await page.locator('#btn-use-plan').click();
        await expect(page.locator('#challenge')).toBeHidden();
      } else {
        await expect(page.locator('#challenge-answers input')).toHaveCount(3); // Garden 1, 2 and 3
        await solveSharing(page);
      }
      // set the gates by hand with the keyboard: Tab to a gate's plus, Enter four times, then the next gate
      await expect(page.locator('#water')).toBeVisible();
      for (const crop of ['carrots', 'cabbages', 'sunflowers']) {
        await page.getByRole('button', { name: `More water for the ${crop}` }).focus();
        for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
      }
      await expect(page.locator('#water-left')).toHaveText('The tank is empty: every unit has a trough.');
      await page.locator('#btn-water-open').focus();
      await page.keyboard.press('Enter');
      await expect(page.locator('#reward-xp')).toHaveText('+40 XP');
      const s = await snap(page);
      const res = s.learning.resolutions.at(-1)!;
      expect(res.result).toBe(grade === 'K' ? 'revealed' : 'independent');
      outcomes.push(outcome(s));
      expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
      await context.close();
    }
    expect(outcomes[0]).toEqual(outcomes[1]);
    expect(outcomes[0]).toMatchObject({ stage: 'done', xp: 80, wheel: { fixed: true, tank: 0, troughs: [4, 4, 4] } });
  });

  test('with reduced motion the camera stays with the explorer, the dealing shows at once, and Escape closes the gates for now', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-portrait', 'one size is enough');
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    await start(page, errors);
    await bridgeDone(page);
    expect((await snap(page)).settings.reducedMotion).toBe(true);
    await reachSharing(page, true);
    expect((await snap(page)).look).toBeNull();
    await solveSharing(page);
    await expect(page.locator('#water')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#water')).toBeHidden();
    // back by the tank: the gates open again where they were left
    await expect(page.locator('#interact-label')).toHaveText('Share the water');
    await page.locator('#btn-interact').click();
    await expect(page.locator('#water')).toBeVisible();
    await page.locator('#btn-water-open').click();
    await more(page, 'carrots');
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#btn-water-deal')).toBeVisible();
    await page.locator('#btn-water-deal').click();
    expect((await snap(page)).waterPanel?.counts).toEqual([4, 4, 4]); // no animation: dealt at once
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#reward-xp')).toHaveText('+40 XP');
    expect((await snap(page)).look).toBeNull();
    await expect.poll(async () => (await snap(page)).wheel.drawn.wheelSpeed, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });
});
