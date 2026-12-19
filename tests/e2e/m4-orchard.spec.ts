import { expect, test, type Page } from '@playwright/test';
import { flush, place, readConversation, snap, solvePlan, start, talk } from './helpers.ts';

type Hook = 'finishBridge' | 'finishWheel' | 'finishRegulator' | 'finishMoss' | 'finishChapterOne' | 'finishNotes' | 'finishOrchestra' | 'finishPost' | 'finishRecord';
type Hooks = { __nw: Record<Hook, () => boolean> & { ready: boolean; tryEdit: (cmd: { type: 'place'; cell: [number, number, number]; material: string }) => string } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

/** the two sapling beds' 8 cells (content/woodland.ts ORCHARD_BEDS) */
const BED_CELLS: [number, number, number][] = [];
for (const z of [26, 28]) for (let x = 52; x <= 55; x++) BED_CELLS.push([x, 4, z]);

const more = (page: Page, name: string) => page.getByRole('button', { name: `More water for the ${name}` }).click();
const said = async (page: Page) => (await readConversation(page)).join(' ');

/** stand-off spots, each nearest to one thing */
const AT = {
  mouse: [51.8, 25.0],
  orchard: [54.5, 22.75],
  inventor: [58.6, 24.2],
  sluice: [51.3, 22.0],
  plot: [53.9, 27.5],
  hedgehog: [51.8, 20.3],
} as const;
const go = (page: Page, k: keyof typeof AT) => place(page, AT[k][0], AT[k][1]);

test.describe('M4 chapter 3: the orchard that grew sideways', () => {
  test('the leaning trees and the shared sluice; the sapling beds built; the surges caught; fair, not equal; the fourth mark; paid once each', async ({ page }, info) => {
    test.setTimeout(600_000);
    const errors: string[] = [];
    await start(page, errors);
    for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator', 'finishMoss', 'finishChapterOne', 'finishNotes', 'finishOrchestra', 'finishPost', 'finishRecord'] as const) {
      expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
      await reload(page);
    }
    let s = await snap(page);
    expect(s.activeQuest).toBe('q_orchard_01');
    expect(s.progress.xp).toBe(320);
    await expect(page.locator('#objective-title')).toHaveText('The orchard that grew sideways');
    expect(s.orchard.drawn).toMatchObject({ lean: 1, booster: true, wetRows: 2 });

    // quest 1: the mouse, the leaning trees, the inventor's booster, the sluice, the question, the four gates
    await go(page, 'mouse');
    await talk(page);
    expect(await said(page)).toMatch(/leaning sideways/);
    await go(page, 'orchard');
    await talk(page);
    expect(await said(page)).toMatch(/Twelve fruit trees/);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-o1-leaning.png` });
    await go(page, 'inventor');
    await talk(page);
    expect(await said(page)).toMatch(/Growth Booster/);
    await go(page, 'sluice');
    await talk(page);
    expect(await said(page)).toMatch(/two apple channels/);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText("The orchard's water");
    await solvePlan(page);
    await expect(page.locator('#water')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('#water-gates .gate-row')).toHaveCount(4);
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water-feedback')).toContainText('still shut');
    for (let i = 0; i < 3; i++) for (const n of ['apple row 1', 'apple row 2', 'pear row 1', 'pear row 2']) await more(page, n);
    await expect(page.locator('#water-left')).toContainText('empty');
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water')).toBeHidden();
    expect(await said(page)).toMatch(/3 units to each row/);
    s = await snap(page);
    expect(s.progress.xp).toBe(360);
    expect(s.orchard.drawn).toMatchObject({ booster: false, wetRows: 4 });
    expect(s.orchard.drawn.lean).toBeLessThan(0.2);

    // quest 2: the saplings, the plot, the question, the beds built for real
    await go(page, 'mouse');
    await talk(page);
    expect(await said(page)).toMatch(/Eight little saplings/);
    await go(page, 'plot');
    await talk(page);
    expect(await said(page)).toMatch(/4 blocks long and 1 block wide/);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('The sapling beds');
    await solvePlan(page);
    s = await snap(page);
    expect(s.orchard.drawn.outline).toBe(8);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-o2-outline.png` });
    await place(page, 51.0, 27.0);
    for (const cell of BED_CELLS.slice(0, 7)) expect(await page.evaluate((c) => (window as unknown as Hooks).__nw.tryEdit({ type: 'place', cell: c, material: 'timber' }), cell)).toBe('applied');
    expect((await snap(page)).orchard.drawn.outline).toBe(1);
    await go(page, 'plot');
    await talk(page);
    expect((await snap(page)).progress.xp).toBe(360);
    await place(page, 51.0, 27.0);
    expect(await page.evaluate((c) => (window as unknown as Hooks).__nw.tryEdit({ type: 'place', cell: c, material: 'timber' }), BED_CELLS[7]!)).toBe('applied');
    await go(page, 'plot');
    await talk(page);
    expect(await said(page)).toMatch(/plant the saplings/);
    s = await snap(page);
    expect(s.progress.xp).toBe(400);
    expect(s.orchard.drawn).toMatchObject({ saplings: 8, outline: 0 });

    await reload(page);
    s = await snap(page);
    expect(s.activeQuest).toBe('q_orchard_03');

    // quest 3: the hedgehog, the surges, the question, the surge row on the board
    await go(page, 'hedgehog');
    await talk(page);
    expect(await said(page)).toMatch(/It surges/);
    await go(page, 'sluice');
    await talk(page);
    expect(await said(page)).toMatch(/gushes, stops/);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText("The sluice's pulse");
    await solvePlan(page);
    await expect(page.locator('#board')).toBeVisible({ timeout: 3000 });
    const bell = (n: number) => page.locator(`#board-bells .bell[data-beat="${n}"]`);
    for (const n of [3, 6, 9, 12]) await bell(n).click();
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board')).toBeHidden({ timeout: 10_000 });
    expect(await said(page)).toMatch(/Three places, one rhythm/);
    expect((await snap(page)).progress.xp).toBe(440);

    // quest 4: the argument, fair not equal, the six gates, the mark
    await go(page, 'mouse');
    await talk(page);
    expect(await said(page)).toMatch(/share it equally/);
    await go(page, 'inventor');
    await talk(page);
    expect(await said(page)).toMatch(/not equal, but it is fair/);
    await go(page, 'sluice');
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('Fair, not equal');
    await solvePlan(page);
    await expect(page.locator('#water')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('#water-gates .gate-row')).toHaveCount(6);
    // every gate and the open button fit on the screen without scrolling the page
    const open = await page.locator('#btn-water-open').boundingBox();
    const vp = page.viewportSize()!;
    expect(open!.y + open!.height).toBeLessThanOrEqual(vp.height + 1);
    for (let i = 0; i < 3; i++) for (const n of ['apple row 1', 'apple row 2', 'pear row 1', 'pear row 2']) await more(page, n);
    for (let i = 0; i < 2; i++) for (const n of ['apple bed', 'pear bed']) await more(page, n);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-o3-fair-gates.png` });
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water')).toBeHidden();
    await readConversation(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(480);
    expect(s.orchard.drawn.wetBeds).toBe(2);
    await go(page, 'sluice');
    await talk(page);
    expect(await said(page)).toMatch(/ring with three dots/);
    s = await snap(page);
    expect(s.story.flags).toContain('chapter3_complete');
    expect(s.orchard.drawn.mark).toBe(true);
    // chapter 4 opens straight after: the field mouse's moved path
    await expect(page.locator('#objective-title')).toHaveText('A path that moved');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-o4-done.png` });

    await reload(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(480);
    expect(s.story.flags).toContain('chapter3_complete');
    expect(errors).toEqual([]);
  });
});
