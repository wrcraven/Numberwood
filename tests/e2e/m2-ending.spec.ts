import { expect, test, type Page } from '@playwright/test';
import { flush, place, readConversation, snap, start, talk } from './helpers.ts';

const QUEST = 'q_return_01';
type Hooks = { __nw: Record<'finishBridge' | 'finishWheel' | 'finishRegulator' | 'finishMoss', () => boolean> & { ready: boolean } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

test.describe('M2 the chapter ending', () => {
  test('the inventor owns up, the hedgehog shows the mark, "Chapter 1 complete" once, then free play; a reload keeps it', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    await start(page, errors);
    for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator', 'finishMoss'] as const) {
      expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
      await reload(page);
    }
    let s = await snap(page);
    expect(s.progress.xp).toBe(160);
    expect(s.activeQuest).toBe(QUEST);
    expect(s.goal?.id).toBe('npc_inventor');
    await expect(page.locator('#objective-title')).toHaveText('Back across the stream');

    await place(page, 18.6, 7.4);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/Good at the wrong thing/);
    expect((await snap(page)).goal?.id).toBe('npc_hedgehog');

    await place(page, 23.9, 24.0);
    await talk(page);
    expect((await readConversation(page)).join(' ')).toMatch(/same mark/);
    expect((await snap(page)).goal?.id).toBe('poi_mark_stone');

    await place(page, 25.4, 22.6);
    await talk(page);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-f-mark.png` });
    const lines = await readConversation(page);
    expect(lines.join(' ')).toMatch(/Chapter 1 is complete!/);
    await expect(page.locator('#reward-head')).toHaveText('Chapter 1 complete!');
    await expect(page.locator('#reward-quest')).toHaveText('A Crossing in the Wrong Direction');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-g-chapter.png` });
    s = await snap(page);
    expect(s.cues).toEqual(expect.arrayContaining(['chime', 'chapter'])); // the hedgehog's chime, then the chapter's bells (D71)
    expect(s.story.quests[QUEST]!.stage).toBe('done');
    // chapter 2 begins: the hedgehog has been listening
    expect(s.goal?.id).toBe('npc_hedgehog');
    expect(s.progress.xp).toBe(160);
    await expect(page.locator('#objective-title')).toHaveText('Chimes after dark');

    await reload(page);
    s = await snap(page);
    expect(s.story.flags).toContain('chapter1_complete');
    expect(s.goal?.id).toBe('npc_hedgehog');
    // free play: Build shows on the meadow, not in the middle of the village
    await place(page, 25.5, 2.5);
    await expect(page.locator('#btn-build')).toBeHidden();
    await place(page, 2.5, -2.5);
    await expect(page.locator('#btn-build')).toBeVisible();

    // the private progress view (D70): from Settings, plain counts per skill, no grade shown, Back returns to Settings
    await page.locator('#btn-settings').click();
    await page.locator('#btn-progress').click();
    await expect(page.locator('#progress')).toBeVisible();
    await expect(page.locator('#progress-summary')).toContainText('puzzles finished');
    expect(await page.locator('#progress-rows tr').count()).toBeGreaterThanOrEqual(2);
    await expect(page.locator('#progress-rows')).toContainText('Used in: The deck plan');
    await expect(page.locator('#progress')).not.toContainText(/grade/i);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-h-progress.png` });
    const box = (await page.locator('#btn-progress-close').boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(40);
    await page.keyboard.press('Escape');
    await expect(page.locator('#progress')).toBeHidden();
    await expect(page.locator('#settings')).toBeVisible();
    await page.locator('#btn-settings-close').click();
    expect(errors).toEqual([]);
  });
});
