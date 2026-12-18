import { expect, test, type Page } from '@playwright/test';
import { flush, place, readConversation, snap, solvePlan, start, talk } from './helpers.ts';

const QUEST = 'q_notes_02';
type Hook = 'finishBridge' | 'finishWheel' | 'finishRegulator' | 'finishMoss' | 'finishChapterOne' | 'finishNotes';
type Hooks = { __nw: Record<Hook, () => boolean> & { ready: boolean } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

test.describe("M3 chapter 2: the crow's orchestra", () => {
  test('crow, shutter, the knock question, the shutter row (wrong, then right), the latch; paid once', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    await start(page, errors);
    for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator', 'finishMoss', 'finishChapterOne', 'finishNotes'] as const) {
      expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
      await reload(page);
    }
    let s = await snap(page);
    expect(s.activeQuest).toBe(QUEST);
    expect(s.progress.xp).toBe(200);
    await expect(page.locator('#objective-title')).toHaveText("The crow's orchestra");
    expect(s.station.shutter).toBe('still');

    await place(page, 17.6, 28.8);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/find my drummer/);
    s = await snap(page);
    expect(s.goal?.id).toBe('poi_mill_shutter');
    expect(s.station.shutter).toBe('knocking');

    await place(page, 29.5, 24.6);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/every 4 beats/);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-o1-shutter.png` });
    expect((await snap(page)).goal?.id).toBe('poi_listening_station');

    await place(page, 22.6, 28.4);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge')).toBeVisible();
    await expect(page.locator('#challenge-title')).toHaveText("The shutter's row");
    await solvePlan(page);

    await expect(page.locator('#board')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('#board-title')).toHaveText("The shutter's row");
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-o2-board.png` });
    const bell = (n: number) => page.locator(`#board-bells .bell[data-beat="${n}"]`);
    for (const n of [3, 6]) await bell(n).click();
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board-feedback')).toContainText('Beat 3 rang', { timeout: 10_000 });
    expect((await snap(page)).progress.xp).toBe(200);
    for (const n of [3, 6, 4, 8, 12]) await bell(n).click();
    expect((await snap(page)).boardPanel!.cups.filter(Boolean)).toHaveLength(3);
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board')).toBeHidden({ timeout: 10_000 });
    expect((await readConversation(page)).join(' ')).toMatch(/both at once/);
    s = await snap(page);
    expect(s.progress.xp).toBe(240);
    expect(s.station.knocksSet).toBe(true);
    expect(s.station.drawn.knocks).toBe(3);
    expect(s.goal?.id).toBe('poi_mill_shutter');

    await place(page, 29.5, 24.6);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/latch the shutter/);
    s = await snap(page);
    expect(s.story.quests[QUEST]!.stage).toBe('done');
    expect(s.station.shutter).toBe('latched');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-o3-latched.png` });

    await reload(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(240);
    expect(s.station.drawn.shutter).toBe('latched');
    expect(s.station.drawn.knocks).toBe(3);
    expect(errors).toEqual([]);
  });
});
