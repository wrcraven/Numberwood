import { expect, test, type Locator, type Page } from '@playwright/test';
import { place, snap, start } from './helpers.ts';

const box = async (l: Locator) => (await l.boundingBox())!;

/** Drag with the mouse (pointer events reach the grip the same way a finger does). */
async function drag(page: Page, from: Locator, dx: number, dy: number) {
  const b = await box(from);
  const x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test.describe('Boxes can be moved; more explorer colours', () => {
  test('drag the conversation box out of the way; it stays on screen; keys and double-tap work', async ({ page }) => {
    const errors: string[] = [];
    await start(page, errors);
    await place(page, 18.6, 7.4); // walking up to the inventor starts the conversation
    const speech = page.locator('#speech');
    await expect(speech).toBeVisible({ timeout: 3000 });
    const before = await box(speech);
    const vp = page.viewportSize()!;
    // drag up and left by its grip
    await drag(page, speech.locator('.drag-grip'), -60, -Math.min(160, before.y - 10));
    const after = await box(speech);
    expect(after.y).toBeLessThan(before.y - 20);
    expect(after.y).toBeGreaterThanOrEqual(0);
    // trying to throw it off the top keeps the grip on screen
    await drag(page, speech.locator('.drag-grip'), 0, -vp.height);
    expect((await box(speech)).y).toBeGreaterThanOrEqual(-1);
    // keyboard: focus the grip and press the arrow keys
    const g = speech.locator('.drag-grip');
    await g.focus();
    const k0 = await box(speech);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    expect((await box(speech)).y).toBeCloseTo(k0.y + 48, 0);
    // the explorer did not walk away while the arrows moved the box
    expect(Math.hypot((await snap(page)).avatar[0] - 18.6, (await snap(page)).avatar[2] - 7.4)).toBeLessThan(0.3);
    // double-tap puts it back
    await g.dblclick();
    const reset = await box(speech);
    expect(Math.abs(reset.x - before.x)).toBeLessThan(2);
    expect(Math.abs(reset.y - before.y)).toBeLessThan(2);
    // the conversation still works after moving
    await page.locator('#btn-speech-next').click();
    expect(errors).toEqual([]);
  });

  test('the question box and the goal card can be moved too', async ({ page }) => {
    const errors: string[] = [];
    await start(page, errors);
    const goal = page.locator('#objective');
    const g0 = await box(goal);
    await drag(page, goal.locator('.drag-grip'), 40, 120);
    const g1 = await box(goal);
    expect(g1.y).toBeGreaterThan(g0.y + 60);
    await page.locator('#btn-settings').click();
    const settings = page.locator('#settings');
    const s0 = await box(settings);
    // the title is a handle as well
    await drag(page, settings.locator('h2'), 30, 40);
    const s1 = await box(settings);
    expect(s1.y).toBeGreaterThan(s0.y + 20);
    await page.locator('#btn-settings-close').click();
    expect(errors).toEqual([]);
  });

  test('many more colours: eye, bag and marking colours on later pages are saved', async ({ page }) => {
    const errors: string[] = [];
    await start(page, errors);
    await page.locator('#btn-settings').click();
    await page.locator('#btn-change-explorer').click();
    await expect(page.locator('#creator')).toBeVisible();
    await page.locator('#creator-tabs [data-tab="fur"]').click();
    await expect(page.locator('#creator input[name="creator-fur"]')).toHaveCount(11);
    await page.locator('#btn-creator-more-fur').click();
    await page.locator('#btn-creator-more-fur').click();
    await page.locator('#creator input[name="creator-fur"][value="cinnamon"]').check();
    await page.locator('#creator-tabs [data-tab="eyes"]').click();
    await page.locator('#btn-creator-more-eyes').click();
    await page.locator('#creator input[name="creator-eyes"][value="rose"]').check();
    await page.locator('#creator-tabs [data-tab="carry"]').click();
    await page.locator('#creator input[name="creator-pack"][value="backpack"]').check();
    await page.locator('#btn-creator-more-packColor').click();
    await page.locator('#creator input[name="creator-packColor"][value="mint"]').check();
    await page.locator('#creator-tabs [data-tab="marks"]').click();
    await expect(page.locator('#creator input[name="creator-markColor"]')).toHaveCount(0); // plain: no colour to pick
    await page.locator('#creator input[name="creator-marking"][value="mask"]').check();
    await page.locator('#creator input[name="creator-markColor"][value="ginger"]').check();
    await page.locator('#btn-creator-done').click();
    const s = await snap(page);
    expect(s.appearance).toMatchObject({ fur: 'cinnamon', eyes: 'rose', pack: 'backpack', packColor: 'mint', marking: 'mask', markColor: 'ginger' });
    expect(errors).toEqual([]);
  });
});
