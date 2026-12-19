import { expect, test, type Page } from '@playwright/test';
import { flush, place, readConversation, snap, solvePlan, start, talk } from './helpers.ts';

type Hook = 'finishBridge' | 'finishWheel' | 'finishRegulator' | 'finishMoss' | 'finishChapterOne' | 'finishNotes' | 'finishOrchestra' | 'finishPost' | 'finishRecord' | 'finishOrchard' | 'finishBeds' | 'finishSurge' | 'finishFair';
type Hooks = { __nw: Record<Hook, () => boolean> & { ready: boolean; tryEdit: (cmd: { type: 'place'; cell: [number, number, number]; material: string }) => string } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

/** content/woodland.ts GRASS_EDGE: the end waymarker, the path's other waymarkers, the flag */
const END: [number, number, number][] = [[74, 4, 21], [74, 5, 21]];
const MARKERS: [number, number, number][] = [];
for (const x of [62, 66, 70]) for (const y of [4, 5]) MARKERS.push([x, y, 21]);
const FLAG: [number, number, number][] = [[69, 4, 22]];

const said = async (page: Page) => (await readConversation(page)).join(' ');
const build = async (page: Page, cells: [number, number, number][]) => {
  for (const cell of cells) expect(await page.evaluate((c) => (window as unknown as Hooks).__nw.tryEdit({ type: 'place', cell: c, material: 'timber' }), cell)).toBe('applied');
};

/** stand-off spots, each nearest to one thing */
const AT = {
  mouse: [60.4, 22.2],
  stump: [62.5, 19.9],
  ridge: [68.5, 19.9],
  hedgehog: [66.5, 23.2],
  flowers: [74.5, 19.9],
  crow: [72.5, 23.4],
  inventor: [65.5, 20.2],
} as const;
const go = (page: Page, k: keyof typeof AT) => place(page, AT[k][0], AT[k][1]);

test.describe('M5 chapter 4: a map that won\'t stay still', () => {
  test('the moved path and its end waymarker; the roots\' rhythm; the waymarkers; three records, the flag, the fifth mark; paid once each', async ({ page }, info) => {
    test.setTimeout(720_000);
    const errors: string[] = [];
    await start(page, errors);
    for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator', 'finishMoss', 'finishChapterOne', 'finishNotes', 'finishOrchestra', 'finishPost', 'finishRecord', 'finishOrchard', 'finishBeds', 'finishSurge', 'finishFair'] as const) {
      expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
      await reload(page);
    }
    let s = await snap(page);
    expect(s.activeQuest).toBe('q_map_01');
    expect(s.progress.xp).toBe(480);
    await expect(page.locator('#objective-title')).toHaveText('A path that moved');

    // quest 1
    await go(page, 'mouse');
    await talk(page);
    expect(await said(page)).toMatch(/all bent/);
    await go(page, 'stump');
    await talk(page);
    expect(await said(page)).toMatch(/old stump/);
    await go(page, 'ridge');
    await talk(page);
    expect(await said(page)).toMatch(/a root/);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-g1-ridge.png` });
    await go(page, 'hedgehog');
    await talk(page);
    expect(await said(page)).toMatch(/wandering grasslands/);
    await go(page, 'flowers');
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('A path that moved');
    await solvePlan(page);
    expect((await snap(page)).grass.drawn.outline).toBe(2);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-g2-end-outline.png` });
    await place(page, 72.5, 21.5);
    await build(page, END);
    await go(page, 'flowers');
    await talk(page);
    expect(await said(page)).toMatch(/12 steps from the stump/);
    expect((await snap(page)).progress.xp).toBe(520);

    // quest 2
    await go(page, 'hedgehog');
    await talk(page);
    expect(await said(page)).toMatch(/beat board/);
    await go(page, 'ridge');
    await talk(page);
    expect(await said(page)).toMatch(/creaks/);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText("The roots' rhythm");
    await solvePlan(page);
    await expect(page.locator('#board')).toBeVisible({ timeout: 3000 });
    const bell = (n: number) => page.locator(`#board-bells .bell[data-beat="${n}"]`);
    for (const n of [4, 8, 12]) await bell(n).click();
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board')).toBeHidden({ timeout: 10_000 });
    expect(await said(page)).toMatch(/both rhythms land together/);
    expect((await snap(page)).progress.xp).toBe(560);

    await reload(page);
    expect((await snap(page)).activeQuest).toBe('q_map_03');

    // quest 3
    await go(page, 'inventor');
    await talk(page);
    expect(await said(page)).toMatch(/One every 4 steps/);
    await go(page, 'stump');
    await talk(page);
    expect(await said(page)).toMatch(/12 steps east/);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('Safe waymarkers');
    await solvePlan(page);
    expect((await snap(page)).grass.drawn.outline).toBe(6);
    await place(page, 64.5, 22.5);
    await build(page, MARKERS.slice(0, 5));
    await go(page, 'stump');
    await talk(page);
    expect((await snap(page)).progress.xp).toBe(560);
    await place(page, 64.5, 22.5);
    await build(page, MARKERS.slice(5));
    await go(page, 'stump');
    await talk(page);
    expect(await said(page)).toMatch(/stay put/);
    expect((await snap(page)).progress.xp).toBe(600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-g3-markers.png` });

    // quest 4
    await go(page, 'mouse');
    await talk(page);
    expect(await said(page)).toMatch(/3, 5, 7, 9/);
    await go(page, 'crow');
    await talk(page);
    expect(await said(page)).toMatch(/sat on it/);
    await go(page, 'hedgehog');
    await talk(page);
    expect(await said(page)).toMatch(/3, 4, 5, 6/);
    await go(page, 'ridge');
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('Records that disagree');
    await solvePlan(page);
    await place(page, 67.5, 22.5);
    await build(page, FLAG);
    await go(page, 'ridge');
    await talk(page);
    expect(await said(page)).toMatch(/step 7/);
    s = await snap(page);
    expect(s.progress.xp).toBe(640);
    expect(s.grass.drawn.pennant).toBe(true);
    await talk(page);
    expect(await said(page)).toMatch(/ring with three dots/);
    s = await snap(page);
    expect(s.story.flags).toContain('chapter4_complete');
    expect(s.grass.drawn).toMatchObject({ boundary: true, ridgeX: 69.5 });
    // chapter 5 opens straight after: the hedgehog's map of the marks
    await expect(page.locator('#objective-title')).toHaveText('The barn that hums');
    await page.waitForTimeout(800);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-g4-done.png` });

    await reload(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(640);
    expect(s.story.flags).toContain('chapter4_complete');
    expect(errors).toEqual([]);
  });
});
