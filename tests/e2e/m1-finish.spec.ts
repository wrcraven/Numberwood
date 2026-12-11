import { expect, test } from '@playwright/test';
import { carryAllPlanks, flush, isTouch, place, readConversation, reachPlan, snap, solvePlan, start, talk, walk, type Snapshot } from './helpers.ts';

const BRIDGE = 'q_bridge_01';

/** Everything the repair decides, minus timing: the same at every readiness. */
const outcome = (s: Snapshot) => ({
  stage: s.story.quests[BRIDGE]!.stage,
  flags: [...s.story.flags].sort(),
  xp: s.progress.xp,
  receipts: s.progress.receipts.map((r) => `${r.id}:${r.xp}`),
  deck: s.edits.filter((e) => e.material === 'timber_deck').map((e) => e.cell).sort(),
  token: s.learning.tokens.map((t) => ({ energy: t.energy, consumed: t.consumed })),
  crossingOpen: s.crossingOpen,
});

test.describe('M1 finishing the repair', () => {
  test('tell the inventor: 40 XP once, the otter is first across while the camera looks, the deck stays as built, reload keeps it all', async ({ page }, info) => {
    test.setTimeout(300_000); // a whole repair in software-rendered WebGL
    const touch = isTouch(info.project.name);
    const errors: string[] = [];
    await start(page, errors, '1');
    await reachPlan(page);
    await solvePlan(page);
    await carryAllPlanks(page, touch);

    // the 12th plank leads to the inventor, not back to the stack
    let s = await snap(page);
    expect(s.story.quests[BRIDGE]!.stage).toBe('finish');
    expect(s.goal?.id).toBe('npc_inventor');
    await expect(page.locator('#objective-text')).toHaveText('All 12 planks are in! Go and tell the inventor.');
    expect(s.progress.xp).toBe(0);
    expect(s.walkers).toEqual([]);

    // walk up to the inventor: the conversation starts by itself and the reward is paid as it opens
    await place(page, 18.6, 7.4);
    await talk(page);
    await expect(page.locator('#speech-text')).toContainText('You did it!');
    await expect(page.locator('#reward')).toBeVisible();
    await expect(page.locator('#reward')).toContainText('Quest complete!');
    await expect(page.locator('#reward')).toContainText('The broken crossing');
    await expect(page.locator('#reward-xp')).toHaveText('+40 XP');
    s = await snap(page);
    expect(s.progress).toMatchObject({ xp: 40, receipts: [{ id: 'rcpt_q_bridge_01_v1', source: BRIDGE, xp: 40 }] });
    expect(s.story.quests[BRIDGE]!.stage).toBe('done');
    expect(s.learning.tokens[0]).toMatchObject({ consumed: true, energy: [4, 8] });
    expect(s.walkers[0]).toMatchObject({ id: 'walker_otter', x: 21.5, z: 10.5 }); // waiting, eager, while the inventor talks
    await page.waitForTimeout(300);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-finish-reward.png` });
    const lines = await readConversation(page);
    expect(lines.join(' ')).toMatch(/channel A.*channel B/);
    expect(lines.at(-1)).toMatch(/who is that\?$/);

    // the box closes: the otter dashes across the deck the child built, and the camera looks
    await expect(page.locator('#toast')).toContainText('first across your crossing');
    await expect.poll(async () => (await snap(page)).walkers[0]!.z, { timeout: 15_000 }).toBeGreaterThan(14);
    s = await snap(page);
    expect(s.look).toBe('walker');
    expect(s.walkers[0]!.y).toBe(2); // on the planks
    expect(Math.abs(s.walkers[0]!.x - 18)).toBeLessThan(0.01);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-first-crossing.png` });
    await expect.poll(async () => (await snap(page)).walkers[0]!.z, { timeout: 15_000 }).toBeGreaterThan(20);
    await expect.poll(async () => (await snap(page)).look).toBeNull(); // the camera comes back by itself
    // then the story moves on: the wheel downstream is turning backward, and the arrow leads over the new crossing to it
    await expect(page.locator('#objective-title')).toHaveText('The backwards wheel');
    await expect(page.locator('#objective-text')).toContainText('turning the wrong way');
    s = await snap(page);
    expect(s.goal?.id).toBe('poi_wheel');
    expect(s.activeQuest).toBe('q_wheel_01');

    // the journal records it, with the XP
    await page.locator('#btn-journal').click();
    await expect(page.locator('#journal-xp')).toHaveText('40');
    await expect(page.locator('#journal-quests')).toContainText('The crossing is open: +40 XP');
    await expect(page.locator('#journal-list li').last()).toContainText('An otter was the first across');
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-finish-journal.png` });
    await page.locator('#btn-journal-close').click();

    // the finished deck belongs to the village: nothing can be lifted out or built over it
    const rule = (cmd: unknown) => page.evaluate((c) => (window as unknown as { __nw: { tryEdit(c: unknown): string } }).__nw.tryEdit(c), cmd);
    expect(await rule({ type: 'remove', cell: [17, 1, 15] })).toBe('project_finished');
    expect(await rule({ type: 'place', cell: [18, 2, 15], material: 'timber' })).toBe('project_finished');

    // talking again: thanks, no second reward
    await place(page, 18.6, 7.4);
    await page.locator('#btn-interact').click();
    const thanks = await readConversation(page);
    expect(thanks[0]).toMatch(/otter tested it/);
    expect((await snap(page)).progress.xp).toBe(40);

    // reload: still finished and paid once; the otter still uses the crossing
    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    s = await snap(page);
    expect(s.progress.xp).toBe(40);
    expect(s.progress.receipts).toHaveLength(1);
    expect(s.story.quests[BRIDGE]!.stage).toBe('done');
    expect(s.crossingOpen).toBe(true);
    expect(s.walkers).toHaveLength(1);
    await expect(page.locator('#reward')).toBeHidden();

    // and the explorer can walk over it to the far bank, between the hand ropes
    await place(page, 17.5, 11.5);
    await walk(page, touch, 'north', 2600);
    await expect.poll(async () => (await snap(page)).avatar[2]).toBeGreaterThan(19.5);
    s = await snap(page);
    expect(s.onGround).toBe(true); // no splash on the way: the deck carried them over
    await page.waitForTimeout(300);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-far-bank.png` });
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('the same repair at two readiness settings (counting with a shown plan, ratios solved) gives the same reward and world', async ({ browser }, info) => {
    test.skip(isTouch(info.project.name), 'rule check, one size is enough');
    test.setTimeout(480_000);
    const outcomes = [];
    for (const grade of ['K', '6']) {
      const { viewport, deviceScaleFactor, baseURL, hasTouch, isMobile } = info.project.use;
      const context = await browser.newContext({ // fresh storage: a new player
        ...(viewport ? { viewport } : {}), ...(deviceScaleFactor ? { deviceScaleFactor } : {}), ...(baseURL ? { baseURL } : {}),
        ...(hasTouch !== undefined ? { hasTouch } : {}), ...(isMobile !== undefined ? { isMobile } : {}),
      });
      const page = await context.newPage();
      const errors: string[] = [];
      await start(page, errors, grade);
      await reachPlan(page);
      if (grade === 'K') {
        // two wrong counts, the explainer, then the game shows the answer: the repair goes on, no mastery is claimed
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
        await solvePlan(page);
      }
      await carryAllPlanks(page, false);
      await place(page, 18.6, 7.4);
      await talk(page);
      await readConversation(page);
      const s = await snap(page);
      expect(s.learning.tokens[0]!.result).toBe(grade === 'K' ? 'revealed' : 'independent');
      outcomes.push(outcome(s));
      expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
      await context.close();
    }
    expect(outcomes[0]).toEqual(outcomes[1]);
    expect(outcomes[0]).toMatchObject({ stage: 'done', xp: 40, crossingOpen: true });
  });
});
