import { expect, test, type Page } from '@playwright/test';
import { reachPlan, start } from './helpers.ts';

const answer = async (page: Page, v: string) => {
  await page.locator('#challenge-answers input').first().fill(v);
  await page.locator('#btn-check').click();
};
const openParentView = async (page: Page) => {
  await page.locator('#btn-settings').click();
  await page.locator('#btn-progress').click();
  await expect(page.locator('#progress')).toBeVisible();
};

test.describe('the parent view (D95)', () => {
  test('empty at first; after a puzzle with a slip and a hint it shows the skill, the slip, what to do together and the latest puzzle; a copy saves to a file', async ({ page }, info) => {
    const errors: string[] = [];
    await start(page, errors, 'K');

    await openParentView(page);
    await expect(page.locator('#progress-body')).toContainText('No number puzzles yet');
    await expect(page.locator('#progress')).toContainText('not locked');
    await page.locator('#btn-progress-done').click();
    await expect(page.locator('#progress')).toBeHidden();
    await expect(page.locator('#settings')).toBeHidden();

    // the deck plan: a common slip, a hint, then right (finished with help)
    await reachPlan(page);
    await answer(page, '6');
    await expect(page.locator('#challenge-feedback')).toContainText('one row');
    await page.locator('#btn-hint').click();
    await answer(page, '12');
    await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
    await page.locator('#btn-use-plan').click();
    await expect(page.locator('#challenge')).toBeHidden();

    await openParentView(page);
    const body = page.locator('#progress-body');
    await expect(body.locator('.pv-tile').first()).toContainText('1puzzle finished');
    await expect(body.locator('.pv-together')).toContainText('Count distinct objects up to 20: needed help 1 of 1 times.');
    await expect(body.locator('.pv-together')).toContainText('That is one row');
    const card = body.locator('.pv-skill[data-skill="count_objects"]');
    await expect(card.locator('.pv-status')).toHaveText('Just starting');
    await expect(card).toContainText('0 of 1 right');
    await expect(card).toContainText('1 (1 with help)');
    await expect(card).toContainText('The deck plan');
    await card.locator('.pv-slips summary').click();
    await expect(card.locator('.pv-slips li')).toHaveCount(1);
    await expect(card.locator('.pv-slips li')).toContainText('1× at The deck plan');
    await expect(body.locator('.pv-recent li')).toHaveCount(1);
    await expect(body.locator('.pv-recent li').first()).toContainText('With help, 2 answers');
    // no grade anywhere, and nothing goes out
    await expect(page.locator('#progress')).not.toContainText(/grade/i);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-parent-view.png`, fullPage: false });
    await body.locator('.pv-key summary').click();
    await expect(body.locator('.pv-key')).toContainText('Held up after a break');

    // every button is big enough to tap and the page fits the screen width
    for (const id of ['#btn-progress-close', '#btn-progress-save', '#btn-progress-done']) {
      expect((await page.locator(id).boundingBox())!.height).toBeGreaterThanOrEqual(40);
    }
    const vw = page.viewportSize()!.width;
    const box = (await page.locator('#progress').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
    expect(await page.locator('#progress').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);

    // "Save a copy": a file on this device with the summary and the raw records
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#btn-progress-save').click()]);
    expect(download.suggestedFilename()).toMatch(/^numberwood-progress-\d{4}-\d{2}-\d{2}\.json$/);
    const copy = JSON.parse(await (await import('node:fs/promises')).readFile((await download.path())!, 'utf8'));
    expect(copy.summary).toMatchObject({ finished: 1, independent: 0, assisted: 1 });
    expect(copy.skills[0]).toMatchObject({ id: 'count_objects', status: 'Just starting' });
    expect(copy.records.attempts).toHaveLength(2);

    // Back returns to Settings; Escape works too
    await page.locator('#btn-progress-close').click();
    await expect(page.locator('#settings')).toBeVisible();
    await page.locator('#btn-progress').click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#progress')).toBeHidden();
    await expect(page.locator('#settings')).toBeVisible();
    await page.locator('#btn-settings-close').click();
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });
});
