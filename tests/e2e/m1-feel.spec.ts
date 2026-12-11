import { expect, test } from '@playwright/test';
import { flush, isTouch, place, readConversation, reachPlan, snap, start } from './helpers.ts';

test.describe('Playtest round: explorer, guide arrow, bump to act, explainer, sound settings', () => {
  test('make an explorer, read the way-finding tips; the look survives reload', async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('/');
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    await page.locator('#welcome-options input[value="2"]').check();
    await page.locator('#btn-welcome-go').click();
    await expect(page.locator('#creator')).toBeVisible();
    // names come from a fixed list (no typing); a later page is reached with "More names"
    await page.locator('#creator-tabs [data-tab="name"]').click();
    await expect(page.locator('#creator input[type="text"]')).toHaveCount(0);
    await expect(page.locator('#creator input[name="creator-name"]')).toHaveCount(10);
    await page.locator('#btn-creator-more-names').click();
    await page.locator('#creator input[name="creator-name"][value="Maple"]').check();
    const tabFor = { species: 'animal', fur: 'fur', cloth: 'scarf', hat: 'hat', hatColor: 'hat', pack: 'carry', marking: 'marks' } as const;
    for (const [name, value] of [['species', 'fox'], ['fur', 'snow'], ['cloth', 'plum'], ['hat', 'knit_beanie'], ['hatColor', 'sun'], ['pack', 'lantern'], ['marking', 'freckles']] as const) {
      await page.locator(`#creator-tabs [data-tab="${tabFor[name]}"]`).click();
      await page.locator(`#creator input[name="creator-${name}"][value="${value}"]`).check();
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-creator.png` });
    await page.locator('#btn-creator-done').click();
    await expect(page.locator('#intro')).toBeVisible();
    await expect(page.locator('#intro')).toContainText('golden arrow');
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-intro.png` });
    await page.locator('#btn-intro-ok').click();

    let s = await snap(page);
    expect(s.appearance).toEqual({ name: 'Maple', species: 'fox', fur: 'snow', cloth: 'plum', hat: 'knit_beanie', hatColor: 'sun', pack: 'lantern', marking: 'freckles', eyes: 'dark', packColor: 'leather', markColor: 'shade' });
    // the guide arrow shows and points along the walking route to the inventor's workshop
    await page.waitForTimeout(300);
    s = await snap(page);
    expect(s.goal?.id).toBe('npc_inventor');
    expect(s.guide.visible).toBe(true);
    const diff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const aim = s.route?.aim ? [s.route.aim[0] + 0.5, s.route.aim[1] + 0.5] : [s.goal!.x, s.goal!.z];
    expect(diff(s.guide.angle, Math.atan2(aim[0]! - s.avatar[0], aim[1]! - s.avatar[2]))).toBeLessThan(0.05);
    // nothing stands in the way here, so that is (nearly) straight at the inventor
    expect(diff(s.guide.angle, Math.atan2(s.goal!.x - s.avatar[0], s.goal!.z - s.avatar[2]))).toBeLessThan(0.2);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-arrow.png` });

    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    await expect(page.locator('#welcome')).toBeHidden();
    await expect(page.locator('#creator')).toBeHidden();
    expect((await snap(page)).appearance).toMatchObject({ species: 'fox', name: 'Maple' });
    await page.locator('#btn-journal').click();
    await expect(page.locator('#journal-title')).toHaveText("Maple's journal");
    expect(errors).toEqual([]);
  });

  test('walking into the goal starts the conversation with no button press', async ({ page }) => {
    await start(page, []);
    await place(page, 18.6, 7.4);
    await expect(page.locator('#speech')).toBeVisible({ timeout: 2000 });
    const lines = await readConversation(page);
    expect(lines.join(' ')).toContain('fresh pair of eyes');
    // it does not pop up again while standing there
    await page.waitForTimeout(800);
    await expect(page.locator('#speech')).toBeHidden();
  });

  test('two wrong answers play a short explainer of this exact question; it asks, never tells', async ({ page }, info) => {
    test.setTimeout(150_000);
    await start(page, [], 'K');
    await reachPlan(page);
    const boxes = page.locator('#challenge-answers input');
    await boxes.first().fill('10');
    await page.locator('#btn-check').click();
    await expect(page.locator('#explainer')).toBeHidden();
    await expect(page.locator('#btn-explain')).toBeVisible(); // offered after one wrong answer
    await boxes.first().fill('11');
    await page.locator('#btn-check').click();
    await expect(page.locator('#explainer')).toBeVisible();
    await expect(page.locator('#explainer-caption')).toContainText('count', { ignoreCase: true });
    // it counts the real 12 tiles up to 11 and leaves the last one for the child
    await expect(page.locator('#explainer-caption')).toHaveClass(/ask/, { timeout: 30_000 });
    await expect(page.locator('#explainer-stage .tile.lit')).toHaveCount(11);
    await expect(page.locator('#explainer-stage .tile').nth(11)).toHaveText(''); // the answer is never shown
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-explainer.png` });
    await page.locator('#btn-explainer-close').click();
    await expect(page.locator('#explainer')).toBeHidden();
    await boxes.first().fill('12');
    await page.locator('#btn-check').click();
    await page.locator('#btn-use-plan').click();
    const s = await snap(page);
    expect(s.learning.tokens[0]).toMatchObject({ result: 'assisted', energy: [4, 8] });
  });

  test('read-aloud and music settings are saved', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'settings logic, one size is enough');
    await start(page, []);
    await page.locator('#btn-settings').click();
    await expect(page.locator('#opt-read-aloud')).toBeChecked();
    await page.locator('#opt-read-aloud').uncheck();
    await page.locator('#opt-music').fill('20');
    await page.locator('#btn-settings-close').click();
    await flush(page);
    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    const s = await snap(page);
    expect(s.settings).toMatchObject({ readAloud: false, music: 0.2 });
  });
});
