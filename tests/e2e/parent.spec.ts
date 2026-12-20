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
    await expect(page.locator('#progress-body .pv-help')).toBeVisible();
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
    await expect(body.locator('.pv-headline')).toContainText('In the last 7 days: 1 puzzle over 1 visit.');
    await expect(body.locator('.pv-headline')).toContainText('Still growing: Counting objects.');
    // effort worth praising, with words to use
    await expect(body.locator('.pv-moments')).toContainText('Kept going after a wrong answer and solved it: 1 time.');
    await expect(body.locator('.pv-moments')).toContainText('Had a first go at Counting objects.');
    // one thing to try together: why, the slip, an everyday idea and a question
    const idea = body.locator('.pv-idea[data-skill="count_objects"]');
    await expect(idea).toContainText('It needed help 1 of 1 times so far.');
    await expect(idea).toContainText('That is one row');
    await expect(idea.locator('.pv-where')).toHaveText('In the game: The deck plan. Ask them to show you.');
    await expect(idea.locator('.pv-try')).toContainText('spoons');
    await expect(idea.locator('.pv-ask')).toContainText('?');
    // the skill card opens on a tap
    const card = body.locator('.pv-skill[data-skill="count_objects"]');
    await expect(card.locator('.pv-status')).toHaveText('Just starting');
    await expect(card.locator('summary').first()).toContainText('First try, no help: 0 of 1 right');
    await expect(card.locator('.pv-facts')).toBeHidden();
    await card.locator('summary').first().click();
    await expect(card.locator('.pv-facts')).toBeVisible();
    await expect(card).toContainText('1 (1 with help)');
    await expect(card).toContainText('The deck plan');
    await expect(card.locator('.pv-steps')).toContainText('To look secure: 11 more right first tries, over 2 more visits, on another day, in 2 more places');
    await card.locator('.pv-slips summary').click();
    await expect(card.locator('.pv-slips li')).toHaveCount(1);
    await expect(card.locator('.pv-slips li')).toContainText('1× at The deck plan');
    await body.locator('.pv-recent-box summary').click();
    await expect(body.locator('.pv-recent li')).toHaveCount(1);
    await expect(body.locator('.pv-recent li').first()).toContainText('With help, 2 answers');
    await body.locator('.pv-help summary').click();
    await expect(body.locator('.pv-help')).toContainText('You don\'t need to teach it.');
    // no grade anywhere, and nothing goes out
    await expect(page.locator('#progress')).not.toContainText(/grade/i);
    await page.waitForTimeout(300);
    await page.locator('#progress').evaluate((e) => { e.scrollTop = 0; });
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-parent-view.png`, fullPage: false });
    await body.locator('.pv-key summary').click();
    await expect(body.locator('.pv-key')).toContainText('Held up after a break');

    // every button is big enough to tap and the page fits the screen width
    for (const id of ['#btn-progress-close', '#btn-progress-print', '#btn-progress-save', '#btn-progress-done']) {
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
    expect(copy.skills[0]).toMatchObject({ id: 'count_objects', skill: 'Counting objects', status: 'Just starting' });
    expect(copy.records.attempts).toHaveLength(2);

    // printed, only the page shows, without its buttons
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#progress')).toBeVisible();
    await expect(page.locator('#btn-progress-print')).toBeHidden();
    await expect(page.locator('#hud')).toBeHidden();
    await page.emulateMedia({ media: 'screen' });
    await expect(page.locator('#btn-progress-print')).toBeVisible();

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
