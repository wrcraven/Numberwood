import { expect, test } from '@playwright/test';
import { flush, isTouch, place, reachBuild, snap, start, walk } from './helpers.ts';

const DECK_TIMBER = 'timber_deck';
const STACK = { x: 20.5, z: 11.5 };
const angleDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test.describe('M1 deck repair: carry the planks by hand', () => {
  test('bump the stack, walk out into the gap one row at a time; the arrow leads every step; reload keeps the deck', async ({ page }, info) => {
    test.setTimeout(240_000); // a long journey in software-rendered WebGL
    const touch = isTouch(info.project.name);
    const errors: string[] = [];
    await start(page, errors, '3');
    await reachBuild(page);
    await expect(page.locator('#objective-text')).toContainText('Carry the 12 planks');

    // the stack is waiting by the crossing; the arrow and its trail lead there
    await page.waitForTimeout(300);
    let s = await snap(page);
    expect(s).toMatchObject({ stack: 12, carried: 0, rail: true });
    expect(s.goal).toMatchObject({ id: 'plank_stack' });
    expect(s.route!.length).toBeGreaterThan(2);
    expect(Math.hypot(s.route!.end![0] + 0.5 - STACK.x, s.route!.end![1] + 0.5 - STACK.z)).toBeLessThanOrEqual(s.goal!.reach + 1e-6);
    expect(s.guide.visible).toBe(true);
    expect(s.guide.rope).toBe(true); // the far end of the half-built crossing is roped off
    await expect(page.locator('#carry-status')).toBeHidden();
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-carry-stack.png` });

    // walk into the stack: the explorer's arms fill with one row of planks (6). No button.
    await place(page, STACK.x, 9.5);
    await walk(page, touch, 'north', 900);
    await expect.poll(async () => (await snap(page)).carried).toBe(6);
    await expect(page.locator('#carry-status')).toBeVisible();
    await expect(page.locator('#carry-count')).toHaveText('6');
    await expect(page.locator('#toast')).toContainText('You picked up 6 planks');
    s = await snap(page);
    expect(s.stack).toBe(6);
    expect(s.goal).toMatchObject({ id: 'deck_spot' });
    expect(s.edits.filter((e) => e.material === DECK_TIMBER)).toHaveLength(0); // picking up lays nothing
    await page.waitForTimeout(250);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-carry-arms.png` });

    // from the bank, walk straight out: each step into the gap lays the plank ahead, a whole row of 6
    await place(page, 17.5, 11.5);
    await walk(page, touch, 'north', 4200);
    await expect.poll(async () => (await snap(page)).project.placed).toBe(6);
    s = await snap(page);
    expect(s.carried).toBe(0);
    const row = s.edits.filter((e) => e.material === DECK_TIMBER).map((e) => e.cell).sort();
    expect(row).toEqual(['17,1,13', '17,1,14', '17,1,15', '17,1,16', '17,1,17', '17,1,18']);
    // the rope at the far end stops the explorer on the deck: no crossing a half-built bridge, no splash
    expect(s.avatar[2]).toBeGreaterThan(17.5);
    expect(s.avatar[2]).toBeLessThan(19);
    expect(s.onGround).toBe(true);
    expect(s.avatar[1]).toBeCloseTo(2, 3);
    await expect(page.locator('#toast')).toContainText('Out of planks');
    await expect(page.locator('#carry-status')).toBeHidden();
    await expect(page.locator('#objective-text')).toContainText('6 of 12');
    expect(s.goal).toMatchObject({ id: 'plank_stack' }); // empty arms: the arrow leads back to the stack
    await page.waitForTimeout(250);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-carry-row.png` });

    // second trip: the rest of the stack, then the other row
    await place(page, STACK.x, 9.5);
    await walk(page, touch, 'north', 900);
    await expect.poll(async () => (await snap(page)).carried).toBe(6);
    s = await snap(page);
    expect(s.stack).toBe(0);
    expect(s.goal).toMatchObject({ id: 'deck_spot', x: 18.5, z: 13.5 }); // the other row starts at the bank
    await place(page, 18.5, 11.5);
    await walk(page, touch, 'north', 4200);
    await expect.poll(async () => (await snap(page)).project.placed).toBe(12);
    await expect(page.locator('#toast')).toContainText('All 12 planks are in');
    s = await snap(page);
    expect(s.project).toMatchObject({ placed: 12, total: 12, complete: true });
    expect(s.edits.filter((e) => e.material === DECK_TIMBER)).toHaveLength(12);
    expect(s).toMatchObject({ carried: 0, stack: 0, rail: false });
    expect(s.guide.rope).toBe(false);
    expect(s.goal?.id).toBe('npc_inventor');
    await page.waitForTimeout(300);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-deck-done.png` });

    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    s = await snap(page);
    expect(s.project.placed).toBe(12);
    expect(s.story.quests['q_bridge_01']!.stage).toBe('finish'); // all planks in: the inventor is waiting (finishing is in m1-finish)

    // stand in the middle of the deck: solid ground, no splash
    await place(page, 18, 16.5);
    await page.waitForTimeout(500);
    s = await snap(page);
    expect(s.onGround).toBe(true);
    expect(s.avatar[1]).toBeCloseTo(2, 3);
    expect(s.avatar[2]).toBeCloseTo(16.5, 1);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('empty-handed at the edge: stopped, told where the planks are, nothing laid; carried planks go back on the stack after a reload', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'rule check, one size is enough');
    test.setTimeout(150_000);
    await start(page, [], 'K');
    await reachBuild(page); // kindergarten counts the tiles: the answer is also 12
    await place(page, 17.5, 11.5);
    await walk(page, false, 'north', 1200);
    let s = await snap(page);
    expect(s.avatar[2]).toBeLessThan(13); // the rail along the gap stops them on the bank
    expect(s.onGround).toBe(true);
    expect(s.project.placed).toBe(0);
    await expect(page.locator('#toast')).toContainText('You need a plank');

    // pick up a load, then reload before laying any: nothing is lost or doubled
    await place(page, STACK.x, 9.5);
    await walk(page, false, 'north', 900);
    await expect.poll(async () => (await snap(page)).carried).toBe(6);
    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    s = await snap(page);
    expect(s).toMatchObject({ carried: 0, stack: 12 });

    // Build near the crossing is the free plot only: the deck is built by carrying, not by a button
    await place(page, 17.5, 11.5);
    await page.keyboard.press('KeyB');
    await expect(page.locator('#piece-grid')).toBeVisible();
    expect((await snap(page)).build.active).toBe(true);
    await page.keyboard.press('Escape');
  });

  test('the arrow follows a walkable route around the workshop tree, not a straight line through it', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'same route at every size');
    test.setTimeout(150_000);
    await start(page, [], 'K');
    await reachBuild(page);
    await place(page, 22.5, 4.5); // the hollow-tree workshop stands between here and the stack
    await page.waitForTimeout(400);
    const s = await snap(page);
    expect(s.goal?.id).toBe('plank_stack');
    const direct = Math.atan2(STACK.x - s.avatar[0], STACK.z - s.avatar[2]);
    const aim = s.route!.aim!;
    const toAim = Math.atan2(aim[0] + 0.5 - s.avatar[0], aim[1] + 0.5 - s.avatar[2]);
    expect(angleDiff(s.guide.angle, toAim)).toBeLessThan(0.05); // the arrow points along the route
    expect(angleDiff(s.guide.angle, direct)).toBeGreaterThan(0.15); // which bends around the trunk
    expect(s.guide.trail).toBeGreaterThan(2); // glowing steps show the way
    // walking the way the arrow points really gets there
    for (let i = 0; i < 12; i++) {
      const now = await snap(page);
      if (now.carried > 0) break;
      const a = now.guide.angle;
      // turn the camera so forward is the arrow's direction, then take a short walk
      await page.evaluate((y) => (window as unknown as { __nw: { setCameraYaw(y: number): void } }).__nw.setCameraYaw(y), a + Math.PI);
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(350);
      await page.keyboard.up('KeyW');
    }
    expect((await snap(page)).carried).toBe(6);
  });

  test('before the plan is done there is no stack, no rail and nothing to carry', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'rule check, one size is enough');
    await start(page, []);
    const s = await snap(page);
    expect(s).toMatchObject({ stack: 0, carried: 0, rail: false });
    await place(page, STACK.x, 9.5);
    await walk(page, false, 'north', 900);
    expect((await snap(page)).carried).toBe(0);
  });
});
