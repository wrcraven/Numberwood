import { expect, test, type Page } from '@playwright/test';

type Snapshot = {
  avatar: [number, number, number];
  onGround: boolean;
  revision: number;
  edits: { cell: string; material: string }[];
  saveStatus: string;
  build: { active: boolean; tool: string; material: string; cursor: [number, number, number] | null };
  yaw: number;
};

const snap = (page: Page) => page.evaluate(() => (window as unknown as { __nw: { snapshot(): Snapshot } }).__nw.snapshot());
const flush = (page: Page) => page.evaluate(() => (window as unknown as { __nw: { flush(): Promise<void> } }).__nw.flush());
const project = (page: Page, c: [number, number, number]) =>
  page.evaluate((cell) => (window as unknown as { __nw: { projectCell(c: number[]): { x: number; y: number } } }).__nw.projectCell(cell), c);

async function start(page: Page, errors: string[]) {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4173')) errors.push(`external request ${r.url()}`); });
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
  await page.waitForTimeout(500);
}

const isTouch = (name: string) => name.startsWith('phone');

test.describe('M0 woodland', () => {
  test('scene renders, HUD fits the screen, no errors or outside requests', async ({ page }, info) => {
    const errors: string[] = [];
    await start(page, errors);
    await expect(page.locator('#hud')).toBeVisible();
    await expect(page.locator('#fallback')).toBeHidden();
    await expect(page.locator('#build-panel')).toBeHidden();
    // the canvas actually drew something that isn't a flat colour
    const varied = await page.evaluate(() => (window as unknown as { __nw: { distinctColors(): number } }).__nw.distinctColors());
    expect(varied).toBeGreaterThan(20);
    const vp = page.viewportSize()!;
    for (const sel of ['#objective', '#save-status', '#btn-build', '#btn-jump', ...(isTouch(info.project.name) ? ['#joystick'] : [])]) {
      const b = (await page.locator(sel).boundingBox())!;
      expect(b, sel).not.toBeNull();
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 0.5);
      expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 0.5);
      if (sel.startsWith('#btn')) expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44);
    }
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-start.png` });
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('avatar walks forward with keyboard or touch joystick', async ({ page }, info) => {
    const errors: string[] = [];
    await start(page, errors);
    const before = await snap(page);
    if (isTouch(info.project.name)) {
      const j = (await page.locator('#joystick').boundingBox())!;
      const cx = j.x + j.width / 2, cy = j.y + j.height / 2;
      // drive the joystick with a real touch pointer (CDP touch events)
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - j.height / 2 }] });
      await page.waitForTimeout(700);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(700);
      await page.keyboard.up('KeyW');
    }
    await page.waitForTimeout(200);
    const after = await snap(page);
    const moved = Math.hypot(after.avatar[0] - before.avatar[0], after.avatar[2] - before.avatar[2]);
    expect(moved).toBeGreaterThan(1);
    expect(after.avatar[2]).toBeGreaterThan(before.avatar[2]); // forward = toward the stream
    expect(after.onGround).toBe(true);
  });

  test('build, save, reload: the block persists; invalid edit is explained and changes nothing', async ({ page }, info) => {
    const errors: string[] = [];
    await start(page, errors);
    await page.locator('#btn-build').click();
    await expect(page.locator('#build-panel')).toBeVisible();
    const s0 = await snap(page);
    expect(s0.build.cursor).not.toBeNull();

    // Pick a plot cell by tapping/clicking it on screen, then confirm.
    const target: [number, number, number] = [9, 2, 6];
    await page.waitForTimeout(150);
    const pt = await project(page, target);
    // the spot must be visible, not hidden under the build panel or buttons
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, pt)).toBe('world');
    if (isTouch(info.project.name)) await page.touchscreen.tap(pt.x, pt.y);
    else await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(150);
    const picked = (await snap(page)).build.cursor!;
    expect(picked[1]).toBe(2); // on the plot surface
    await expect(page.locator('#build-target')).toHaveAttribute('data-valid', 'true');
    await page.locator('#btn-confirm').click();
    await expect.poll(async () => (await snap(page)).revision).toBe(1);
    await flush(page);
    await expect(page.locator('#save-status')).toHaveText('Saved');
    const placed = (await snap(page)).edits;
    expect(placed).toHaveLength(1);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-built.png` });

    // Invalid: try to build in the stream (protected village land) using the nudge buttons/keys.
    const keyboard = !isTouch(info.project.name);
    for (let i = 0; i < 9; i++) {
      if (keyboard) await page.keyboard.press('KeyI');
      else {
        if (i === 0 && !(await page.locator('.nudge').evaluate((d) => (d as HTMLDetailsElement).open))) await page.locator('.nudge summary').click();
        await page.locator('[data-nudge="forward"]').click();
      }
    }
    await expect(page.locator('#build-target')).toHaveAttribute('data-valid', 'false');
    // the button stays pressable when the spot is invalid so it can explain why
    await page.locator('#btn-confirm').click({ force: true });
    await expect(page.locator('#toast')).toContainText(/plot|village|crossing/);
    expect((await snap(page)).revision).toBe(1);

    // Reload: the same block is still there, as geometry the avatar can collide with.
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    const reloaded = await snap(page);
    expect(reloaded.edits).toEqual(placed);
    expect(reloaded.revision).toBe(1);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('remove a block and keep it removed after reload; keyboard-only build on desktop', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'keyboard path covered on desktop');
    const errors: string[] = [];
    await start(page, errors);
    await page.keyboard.press('KeyB');
    await page.keyboard.press('Digit2'); // stone
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await snap(page)).edits.length).toBe(1);
    expect((await snap(page)).edits[0]!.material).toBe('stone');
    await page.keyboard.press('KeyT'); // remove tool targets the top block in the column
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await snap(page)).edits.length).toBe(0);
    await flush(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('#build-panel')).toBeHidden();
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    expect((await snap(page)).edits).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('inspect the broken crossing', async ({ page }, info) => {
    const errors: string[] = [];
    await start(page, errors);
    // walk toward the crossing until the Look button appears
    if (isTouch(info.project.name)) {
      const j = (await page.locator('#joystick').boundingBox())!;
      const cdp = await page.context().newCDPSession(page);
      const cx = j.x + j.width / 2, cy = j.y + j.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - j.height / 2 }] });
      await expect(page.locator('#btn-interact')).toBeVisible({ timeout: 5000 });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.keyboard.down('KeyW');
      await expect(page.locator('#btn-interact')).toBeVisible({ timeout: 5000 });
      await page.keyboard.up('KeyW');
    }
    await expect(page.locator('#interact-label')).toHaveText('Look at the crossing');
    await page.locator('#btn-interact').click();
    await expect(page.locator('#speech-text')).toContainText('Two rows of six');
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-crossing.png` });
    await page.locator('#btn-speech-close').click();
    await expect(page.locator('#speech')).toBeHidden();
  });
});
