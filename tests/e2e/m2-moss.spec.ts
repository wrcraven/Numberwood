import { expect, test, type Page } from '@playwright/test';
import { flush, isTouch, place, readConversation, snap, start, talk } from './helpers.ts';

const QUEST = 'q_moss_01';
type Hooks = { __nw: { finishBridge(): boolean; finishWheel(): boolean; finishRegulator(): boolean; ready: boolean } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

/** The first three quests are their own tests' job: here they are finished with the game's own rules, then the page reloads from the save. */
async function regulatorDone(page: Page) {
  for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator'] as const) {
    expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
    await reload(page);
  }
}

const shot = async (page: Page, name: string, project: string) => {
  await page.waitForTimeout(700);
  await page.screenshot({ path: `/home/user/shots/${project}-${name}.png` });
};

test.describe('M2 the moss carrier', () => {
  test('open the flap, the moss carrier follows, build its nook from the kit, show it: 20 XP once, it stays home, a reload keeps it', async ({ page }, info) => {
    test.setTimeout(300_000);
    const touch = isTouch(info.project.name);
    const press = (sel: string) => (touch ? page.locator(sel).tap() : page.locator(sel).click());
    const errors: string[] = [];
    await start(page, errors);
    await regulatorDone(page);

    // the calm is heard: the new quest points at the little flap; the nook is not in the kit yet
    let s = await snap(page);
    expect(s.activeQuest).toBe(QUEST);
    expect(s.goal?.id).toBe('poi_regulator_flap');
    await expect(page.locator('#objective-title')).toHaveText('A small friend in the moss');
    expect(s.companion).toBeNull();
    expect(s.regulator.drawn.flapOpen).toBe(false);
    await place(page, 2.5, -2.5); // Build shows where the explorer may build: the meadow
    await press('#btn-build');
    await press('[data-shelf="home"]');
    await expect(page.locator('[data-shape="lantern"]')).toBeVisible();
    await expect(page.locator('[data-shape="moss_nook"]')).toHaveCount(0);
    await press('#btn-build');

    // the flap: the moss carrier tumbles out and joins
    await place(page, 43.6, 19.8);
    await talk(page);
    const lines = await readConversation(page);
    expect(lines.join(' ')).toMatch(/A moss carrier!/);
    await page.waitForTimeout(1500);
    s = await snap(page);
    expect(s.story.flags).toContain('moss_freed');
    expect(s.story.quests[QUEST]!.stage).toBe('home');
    expect(s.regulator.drawn.flapOpen).toBe(true);
    expect(s.cues).toEqual(expect.arrayContaining(['flap', 'squeak'])); // the flap clicks and the moss carrier squeaks (D71)
    expect(s.companion).toMatchObject({ species: 'moss_carrier' });
    expect(Math.hypot(s.companion!.x - s.avatar[0], s.companion!.z - s.avatar[2])).toBeLessThan(2.5);
    await shot(page, '1-freed', info.project.name);

    // the arrow leads home to the meadow; build the nook there
    expect(s.goal?.id).toBe('poi_plot');
    await place(page, 2.5, -2.5);
    await page.waitForTimeout(800);
    s = await snap(page);
    expect(Math.hypot(s.companion!.x - 2.5, s.companion!.z + 2.5)).toBeLessThan(2.5); // it caught up after the jump
    await press('#btn-build');
    await press('[data-shelf="home"]');
    await expect(page.locator('[data-shape="moss_nook"]')).toBeVisible();
    await press('[data-shape="moss_nook"]');
    await expect(page.locator('#build-summary')).toHaveText(/moss nook/i);
    await press('#btn-confirm');
    await expect.poll(async () => (await snap(page)).edits.find((e) => e.shape === 'moss_nook')?.cell ?? null).not.toBeNull();
    await shot(page, '2-nook-placed', info.project.name);
    await press('#btn-build');
    s = await snap(page);
    const cell = s.edits.find((e) => e.shape === 'moss_nook')!.cell.split(',').map(Number) as [number, number, number];
    expect(s.goal).toMatchObject({ id: 'moss_habitat_01', x: cell[0] + 0.5, z: cell[2] + 0.5 });

    // show it the nook: it moves in, 20 XP once
    const rot = (s.edits.find((e) => e.shape === 'moss_nook')!.rotation ?? 0) * Math.PI / 180;
    await place(page, cell[0] + 0.5 - Math.sin(rot) * 1.4, cell[2] + 0.5 + Math.cos(rot) * 1.4);
    await talk(page);
    await expect(page.locator('#reward-xp')).toHaveText('+20 XP');
    const home = await readConversation(page);
    expect(home.join(' ')).toMatch(/It has a home!/);
    s = await snap(page);
    expect(s.progress.xp).toBe(160);
    expect(s.cues).toContain('reward');
    expect(s.story.quests[QUEST]!.stage).toBe('done');
    expect(s.companionHome?.cell).toEqual(cell);
    await expect(page.locator('#objective-title')).toHaveText('Back across the stream'); // the chapter's last steps (D69)
    await shot(page, '3-home', info.project.name);

    // it stays at home while the explorer walks off; a visit pays nothing; a reload keeps it all
    await place(page, cell[0] + 6.5, cell[2] + 6.5);
    await page.waitForTimeout(800);
    s = await snap(page);
    expect(Math.hypot(s.companion!.x - (cell[0] + 0.5), s.companion!.z - (cell[2] + 0.5))).toBeLessThan(1);
    await reload(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(160);
    expect(s.companionHome?.cell).toEqual(cell);
    expect(s.progress.receipts.filter((r) => r.id === 'rcpt_q_moss_01_v1')).toHaveLength(1);
    expect(errors).toEqual([]);
  });
});
