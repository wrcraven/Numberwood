import { expect, test, type Page } from '@playwright/test';
import { flush, place, readConversation, snap, solvePlan, start, talk } from './helpers.ts';

const QUEST = 'q_notes_01';
type Hook = 'finishBridge' | 'finishWheel' | 'finishRegulator' | 'finishMoss' | 'finishChapterOne';
type Hooks = { __nw: Record<Hook, () => boolean> & { ready: boolean } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

test.describe('M3 chapter 2: chimes after dark', () => {
  test('hedgehog, hollow, crow, the beat question, the board (wrong, then right) and the station listening; paid once', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    await start(page, errors);
    for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator', 'finishMoss', 'finishChapterOne'] as const) {
      expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
      await reload(page);
    }
    let s = await snap(page);
    expect(s.activeQuest).toBe(QUEST);
    await expect(page.locator('#objective-title')).toHaveText('Chimes after dark');

    await place(page, 23.9, 24.0);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/north meadow/);
    expect((await snap(page)).goal?.id).toBe('poi_chime_hollow');

    await place(page, 19.6, 28.4);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/bell-shaped wings/);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-n1-hollow.png` });

    await place(page, 17.6, 28.8);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/secret orchestra/);
    expect((await snap(page)).goal?.id).toBe('poi_listening_station');

    await place(page, 22.6, 28.4);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge')).toBeVisible();
    await expect(page.locator('#challenge-title')).toHaveText('The beat board');
    await solvePlan(page);

    // the board opens by the station; a wrong board is played back with what happened at one beat
    await expect(page.locator('#board')).toBeVisible({ timeout: 3000 });
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-n2-board.png` });
    const bell = (n: number) => page.locator(`#board-bells .bell[data-beat="${n}"]`);
    const box = (await bell(1).boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    for (const n of [2, 4]) await bell(n).click();
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board-feedback')).toContainText('Beat 2 rang', { timeout: 10_000 });
    expect((await snap(page)).progress.xp).toBe(160);
    for (const n of [2, 4, 3, 6, 9, 12]) await bell(n).click();
    expect((await snap(page)).boardPanel!.cups.filter(Boolean)).toHaveLength(4);
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board')).toBeHidden({ timeout: 10_000 });
    expect((await readConversation(page)).join(' ')).toMatch(/beat 3, beat 6, beat 9, beat 12/);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-n3-listening.png` });
    s = await snap(page);
    expect(s.story.quests[QUEST]!.stage).toBe('done');
    expect(s.progress.xp).toBe(200);
    expect(s.station.listening).toBe(true);
    expect(s.station.drawn.cups).toBe(4);
    expect(s.cues).toContain('chime');

    await reload(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(200);
    expect(s.station.drawn.listening).toBe(true);
    expect(errors).toEqual([]);
  });
});
