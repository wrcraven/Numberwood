import { expect, test, type Page } from '@playwright/test';
import { flush, place, readConversation, snap, solvePlan, start, talk } from './helpers.ts';

type Hook = 'finishBridge' | 'finishWheel' | 'finishRegulator' | 'finishMoss' | 'finishChapterOne' | 'finishNotes' | 'finishOrchestra';
type Hooks = { __nw: Record<Hook, () => boolean> & { ready: boolean; tryEdit: (cmd: { type: 'place'; cell: [number, number, number]; material: string }) => string } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

/** the post's 12 cells, bottom layer first (content/woodland.ts SECOND_POST) */
const POST_CELLS: [number, number, number][] = [];
for (let y = 2; y <= 3; y++) for (let z = 21; z <= 22; z++) for (let x = 47; x <= 49; x++) POST_CELLS.push([x, y, z]);

test.describe('M3 chapter 2: the second post and the midnight record', () => {
  test('stakes, the post question, building the post, its bells; the records, the record row, the third mark; paid once each', async ({ page }, info) => {
    test.setTimeout(360_000);
    const errors: string[] = [];
    await start(page, errors);
    for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator', 'finishMoss', 'finishChapterOne', 'finishNotes', 'finishOrchestra'] as const) {
      expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
      await reload(page);
    }
    let s = await snap(page);
    expect(s.activeQuest).toBe('q_notes_03');
    expect(s.progress.xp).toBe(240);
    await expect(page.locator('#objective-title')).toHaveText('A second listening post');

    // quest 3: the hedgehog's idea, the staked plot, the question, the build
    await place(page, 23.9, 24.0);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/second listening post/);
    await place(page, 48.5, 24.4);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/3 blocks long and 2 blocks wide/);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge')).toBeVisible();
    await expect(page.locator('#challenge-title')).toHaveText('The second post');
    await solvePlan(page);
    s = await snap(page);
    expect(s.station.post.outline.filter(Boolean)).toHaveLength(12);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-p1-plot.png` });
    // Build here starts at the post's outline, even facing back towards the village (it once went to the meadow)
    await page.evaluate(() => (window as unknown as { __nw: { setCameraYaw(y: number): void } }).__nw.setCameraYaw(Math.PI / 2));
    await expect(page.locator('#btn-build')).toBeVisible();
    await page.locator('#btn-build').click();
    await expect(page.locator('#build-panel')).toBeVisible();
    s = await snap(page);
    expect(POST_CELLS.slice(0, 6).map((c) => c.join(','))).toContain(s.build.cursor!.join(','));
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-p1-build.png` });
    await page.locator('#btn-exit-build').click();
    await expect(page.locator('#build-panel')).toBeHidden();
    for (const cell of POST_CELLS.slice(0, 11)) expect(await page.evaluate((c) => (window as unknown as Hooks).__nw.tryEdit({ type: 'place', cell: c, material: 'timber' }), cell)).toBe('applied');
    s = await snap(page);
    expect(s.station.drawn.outline).toBe(1);
    await talk(page);
    expect((await snap(page)).progress.xp).toBe(240);
    expect(await page.evaluate((c) => (window as unknown as Hooks).__nw.tryEdit({ type: 'place', cell: c, material: 'timber' }), POST_CELLS[11]!)).toBe('applied');
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/They are following it/);
    s = await snap(page);
    expect(s.progress.xp).toBe(280);
    expect(s.station.drawn.postBells).toBe(true);
    expect(s.station.drawn.outline).toBe(0);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-p2-post.png` });

    await reload(page);
    s = await snap(page);
    expect(s.activeQuest).toBe('q_notes_04');
    expect(s.station.drawn.postBells).toBe(true);

    // quest 4: the records, the second post's row, the third mark
    await place(page, 23.9, 24.0);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/side by side/);
    await place(page, 22.6, 28.4);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('The midnight record');
    await solvePlan(page);
    await expect(page.locator('#board')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('#board-title')).toHaveText("The second post's row");
    const bell = (n: number) => page.locator(`#board-bells .bell[data-beat="${n}"]`);
    for (const n of [3, 6, 9, 12]) await bell(n).click();
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board')).toBeHidden({ timeout: 10_000 });
    expect((await readConversation(page)).join(' ')).toMatch(/They match, beat for beat/);
    expect((await snap(page)).progress.xp).toBe(320);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/ring with three dots/);
    s = await snap(page);
    expect(s.story.flags).toContain('chapter2_complete');
    // chapter 3 opens straight after: the field mouse's orchard
    await expect(page.locator('#objective-title')).toHaveText('The orchard that grew sideways');
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-p3-done.png` });

    await reload(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(320);
    expect(s.story.flags).toContain('chapter2_complete');
    expect(errors).toEqual([]);
  });
});
