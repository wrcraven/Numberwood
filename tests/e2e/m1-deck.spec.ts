import { expect, test } from '@playwright/test';
import { flush, isTouch, place, project, reachBuild, snap, start } from './helpers.ts';

const DECK_TIMBER = 'timber_deck';

test.describe('M1 deck repair (exact outline)', () => {
  test('place all 12 planks on the outline, by tap and by button; progress survives reload; the deck is walkable', async ({ page }, info) => {
    test.setTimeout(180_000); // a long journey in software-rendered WebGL
    const errors: string[] = [];
    await start(page, errors, 'multiplying');
    await reachBuild(page);
    await expect(page.locator('#objective-text')).toContainText('12 planks');

    // far from the crossing, Build is still the free plot
    await place(page, 7.5, 6.5);
    await expect(page.locator('#build-label')).toHaveText('Build');

    await place(page, 17.5, 10.6);
    await expect(page.locator('#build-label')).toHaveText('Build deck');
    await page.locator('#btn-build').click();
    await expect(page.locator('#project-info')).toBeVisible();
    await expect(page.locator('#materials')).toBeHidden();
    await expect(page.locator('#project-progress-text')).toHaveText('Deck repair: 0 of 12 planks placed');
    expect((await snap(page)).build).toMatchObject({ mode: 'project', material: DECK_TIMBER });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-deck-start.png` });

    // tap a dashed spot in the second row of the outline
    const s0 = await snap(page);
    const first = s0.build.cursor!;
    const target: [number, number, number] = [first[0] + 1, first[1], first[2] + 1];
    await page.waitForTimeout(600); // let the build camera settle on the outline
    // the dashed spot is drawn as a thin plank at the top of its cell (centre at +0.92)
    const pt = await project(page, [target[0], target[1] + 0.42, target[2]]);
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, pt)).toBe('world');
    if (isTouch(info.project.name)) await page.touchscreen.tap(pt.x, pt.y);
    else await page.mouse.click(pt.x, pt.y);
    await expect.poll(async () => (await snap(page)).build.cursor).toEqual(target);
    await expect(page.locator('#build-target')).toHaveAttribute('data-valid', 'true');
    await page.locator('#btn-confirm').click();
    await expect(page.locator('#project-progress-text')).toHaveText('Deck repair: 1 of 12 planks placed');

    // the rest with the button: the target moves to the next empty spot by itself
    for (let i = 2; i <= 12; i++) {
      await page.locator('#btn-confirm').click();
      await expect(page.locator('#project-progress-text')).toHaveText(`Deck repair: ${i} of 12 planks placed`);
    }
    await expect(page.locator('#toast')).toContainText('All 12 planks are in');
    let s = await snap(page);
    expect(s.project).toMatchObject({ placed: 12, total: 12, complete: true });
    expect(s.edits.filter((e) => e.material === DECK_TIMBER)).toHaveLength(12);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-deck-done.png` });

    // lift one out and put it back
    await page.locator('#tool-remove').click();
    await expect(page.locator('#btn-confirm')).toHaveText('Lift plank out');
    await page.locator('#btn-confirm').click();
    await expect(page.locator('#project-progress-text')).toHaveText('Deck repair: 11 of 12 planks placed');
    await page.locator('#tool-place').click();
    await page.locator('#btn-confirm').click();
    await expect(page.locator('#project-progress-text')).toHaveText('Deck repair: 12 of 12 planks placed');
    await page.locator('#btn-exit-build').click();

    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    s = await snap(page);
    expect(s.project.placed).toBe(12);
    expect(s.story.quests['q_bridge_01']!.stage).toBe('build'); // completion is the next task

    // stand in the middle of the deck: solid ground, no splash
    await place(page, first[0] + 1, first[2] + 3.5);
    await page.waitForTimeout(500);
    s = await snap(page);
    expect(s.onGround).toBe(true);
    expect(s.avatar[1]).toBeCloseTo(2, 3);
    expect(s.avatar[2]).toBeCloseTo(first[2] + 3.5, 1);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('off the outline is refused with a reason; nothing changes', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'keyboard path; touch uses the same rules');
    await start(page, [], 'counting');
    await reachBuild(page); // counting readiness: the answer is also 12
    await place(page, 17.5, 10.6);
    await page.keyboard.press('KeyB');
    await expect(page.locator('#project-info')).toBeVisible();
    await page.keyboard.press('KeyO'); // up a layer, above the outline
    await expect(page.locator('#build-target')).toHaveAttribute('data-valid', 'false');
    await expect(page.locator('#build-target')).toContainText('dashed outline');
    await page.keyboard.press('Enter');
    await expect(page.locator('#toast')).toContainText('dashed outline');
    expect((await snap(page)).project.placed).toBe(0);
    await page.keyboard.press('KeyU');
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await snap(page)).project.placed).toBe(1);
  });

  test('before the plan is done, the crossing cannot be built on', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'rule check, one size is enough');
    await start(page, []);
    await place(page, 17.5, 10.6);
    await expect(page.locator('#build-label')).toHaveText('Build');
    await page.keyboard.press('KeyB');
    await expect(page.locator('#materials')).toBeVisible();
    expect((await snap(page)).build.mode).toBe('plot');
  });
});
