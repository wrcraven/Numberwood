import { expect, test, type Page } from '@playwright/test';
import { flush, isTouch, project, snap, start } from './helpers.ts';

/** Tap or click a spot in the world (it must not be under a panel or button). */
async function tapCell(page: Page, touch: boolean, cell: [number, number, number]) {
  await page.waitForTimeout(200);
  const pt = await project(page, cell);
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.id, pt)).toBe('world');
  if (touch) await page.touchscreen.tap(pt.x, pt.y);
  else await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(200);
}

const pieceAt = async (page: Page, cell: string) => (await snap(page)).edits.find((e) => e.cell === cell);

test.describe("M1 builder's kit", () => {
  test('choose a piece, material and colour; turn, place, paint a mixed colour, undo, redo, copy; reload keeps it all', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'phones: see the next test');
    test.setTimeout(180_000);
    const errors: string[] = [];
    await start(page, errors);
    await page.locator('#btn-build').click();
    await expect(page.locator('#piece-grid')).toBeVisible();
    // every piece has a drawn picture once the panel is up
    await expect.poll(() => page.locator('#piece-grid img').count()).toBeGreaterThan(0);

    await page.locator('[data-shape="stairs"]').click();
    await page.locator('#tab-materials').click();
    await page.locator('[data-family="earth"]').click();
    await page.locator('[data-material="brick"]').click();
    await page.locator('#tab-colours').click();
    await page.locator('[data-colour="sky"]').click();
    await expect(page.locator('#build-summary')).toHaveText(/sky blue brick stairs/i);
    const before = (await snap(page)).build.rotation;
    await page.keyboard.press('KeyR');
    const rotation = (before + 90) % 360;
    expect((await snap(page)).build).toMatchObject({ shape: 'stairs', material: 'brick', color: 'sky', rotation });

    const cell: [number, number, number] = [8, 2, 5];
    const key = cell.join(',');
    await tapCell(page, false, cell);
    expect((await snap(page)).build.cursor).toEqual(cell);
    await page.locator('#btn-confirm').click();
    await expect.poll(() => pieceAt(page, key)).toEqual({ cell: key, material: 'brick', shape: 'stairs', color: 'sky', rotation });
    expect((await snap(page)).kit.pieces.pieces).toBe(1);

    // paint it a colour mixed by hand (the paint tool moves onto the piece)
    await page.locator('#tool-paint').click();
    expect((await snap(page)).build.cursor).toEqual(cell);
    await page.locator('#mix-colour').fill('#3366cc');
    await expect(page.locator('.mix')).toHaveAttribute('data-checked', 'true');
    await page.locator('#btn-confirm').click();
    await expect.poll(async () => (await pieceAt(page, key))?.color).toBe('#3366cc');
    await expect(page.locator('#toast')).toContainText('your own mix');

    // undo and redo, by button and by keys
    await expect(page.locator('#btn-undo')).toHaveAttribute('aria-disabled', 'false');
    await page.locator('#btn-undo').click();
    await expect.poll(async () => (await pieceAt(page, key))?.color).toBe('sky');
    await page.keyboard.press('Control+KeyY');
    await expect.poll(async () => (await pieceAt(page, key))?.color).toBe('#3366cc');
    await page.keyboard.press('Control+KeyZ');
    await page.keyboard.press('Control+KeyZ');
    await expect.poll(async () => (await pieceAt(page, key)) ?? null).toBeNull();
    await page.keyboard.press('Control+Shift+KeyZ');
    await page.keyboard.press('Control+Shift+KeyZ');
    await expect.poll(async () => (await pieceAt(page, key))?.color).toBe('#3366cc');

    // copy: choose something else, then tap the piece to build more like it
    await page.locator('#tab-pieces').click();
    await page.locator('[data-shelf="garden"]').click();
    await page.locator('[data-shape="flower"]').click();
    await page.locator('#tool-pick').click();
    await tapCell(page, false, cell);
    await expect.poll(async () => (await snap(page)).build).toMatchObject({ tool: 'place', shape: 'stairs', material: 'brick', color: '#3366cc', rotation });
    await expect(page.locator('#toast')).toContainText('Copied');
    // the kit shows what was copied
    await expect(page.locator('[data-shape="stairs"]')).toHaveAttribute('aria-checked', 'true');
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-kit.png` });

    await flush(page);
    await expect(page.locator('#save-status')).toHaveText('Saved');
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    const s = await snap(page);
    expect(s.saveStatus).toBe('saved');
    expect(s.edits).toEqual([{ cell: key, material: 'brick', shape: 'stairs', color: '#3366cc', rotation }]);
    expect(s.kit.pieces.pieces).toBe(1);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('the kit fits the screen and works by touch: tools, lists and the Place button are all reachable', async ({ page }, info) => {
    test.skip(!isTouch(info.project.name), 'desktop: see the test above');
    test.setTimeout(150_000);
    const errors: string[] = [];
    await start(page, errors);
    await page.locator('#btn-build').tap();
    const panel = page.locator('#build-panel');
    await expect(panel).toBeVisible();
    const box = (await panel.boundingBox())!;
    const vp = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
    // no tool is cut off, and the main button is on screen
    for (const t of ['place', 'paint', 'pick', 'remove']) {
      const b = (await page.locator(`#tool-${t}`).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(box.x);
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    const confirm = (await page.locator('#btn-confirm').boundingBox())!;
    expect(confirm.y + confirm.height).toBeLessThanOrEqual(vp.height + 1);
    expect(confirm.height).toBeGreaterThanOrEqual(44);

    await page.locator('[data-shelf="garden"]').tap();
    await page.locator('[data-shape="flower"]').tap();
    await page.locator('#tab-colours').tap();
    // colours sit in a list that slides; the last one can be reached
    await page.locator('[data-colour="caramel"]').scrollIntoViewIfNeeded();
    await page.locator('[data-colour="violet"]').scrollIntoViewIfNeeded();
    await page.locator('[data-colour="violet"]').tap();
    await expect(page.locator('[data-colour="violet"]')).toHaveAttribute('aria-checked', 'true');

    const cell: [number, number, number] = [8, 2, 5];
    await tapCell(page, true, cell);
    await expect(page.locator('#build-target')).toHaveAttribute('data-valid', 'true');
    await page.locator('#btn-confirm').tap();
    await expect.poll(() => pieceAt(page, cell.join(','))).toMatchObject({ material: 'timber', shape: 'flower', color: 'violet' });
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-kit.png` });
    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    expect((await snap(page)).edits).toEqual([{ cell: cell.join(','), material: 'timber', shape: 'flower', color: 'violet', rotation: expect.any(Number) }]);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });
});
