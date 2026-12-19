import { expect, test, type Page } from '@playwright/test';
import { flush, place, readConversation, snap, solvePlan, start, talk } from './helpers.ts';

type Hook = 'finishBridge' | 'finishWheel' | 'finishRegulator' | 'finishMoss' | 'finishChapterOne' | 'finishNotes' | 'finishOrchestra' | 'finishPost' | 'finishRecord' | 'finishOrchard' | 'finishBeds' | 'finishSurge' | 'finishFair' | 'finishPath' | 'finishRoots' | 'finishMarkers' | 'finishRidge';
type Hooks = { __nw: Record<Hook, () => boolean> & { ready: boolean; tryEdit: (cmd: { type: 'place'; cell: [number, number, number]; material: string }) => string } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

/** content/woodland.ts OLD_FIELDS: the two props either side of the cellar hatch, 3 blocks high */
const PROPS: [number, number, number][] = [];
for (const x of [80, 82]) for (const y of [3, 4, 5]) PROPS.push([x, y, 20]);

const said = async (page: Page) => (await readConversation(page)).join(' ');
const build = async (page: Page, cells: [number, number, number][]) => {
  for (const cell of cells) expect(await page.evaluate((c) => (window as unknown as Hooks).__nw.tryEdit({ type: 'place', cell: c, material: 'timber' }), cell)).toBe('applied');
};
const more = (page: Page, name: string) => page.getByRole('button', { name: `More water for the ${name}` }).click();
const less = (page: Page, name: string) => page.getByRole('button', { name: `Less water for the ${name}` }).click();

/** stand-off spots, each nearest to one thing */
const AT = {
  hedgehogEdge: [66.5, 23.2],
  turtle: [77.4, 23.0],
  hatch: [81.5, 21.8],
  props: [81.5, 22.4],
  fields: [84.5, 24.6],
  inventor: [86.2, 24.2],
  hedgehog: [76.3, 20.4],
  stone: [84.5, 21.6],
} as const;
const go = (page: Page, k: keyof typeof AT) => place(page, AT[k][0], AT[k][1]);
/** for a screenshot: the camera south of the explorer, looking north into the barn */
const lookIn = async (page: Page, distance = 9) => {
  await page.evaluate((d) => (window as unknown as { __nw: { setCameraYaw(y: number, p?: number, d?: number): void } }).__nw.setCameraYaw(0.35, 0.6, d), distance);
  await page.waitForTimeout(700);
};

test.describe('M6 chapter 5: under the old fields', () => {
  test('the barn and its props; the cellar let out down the flumes; the hum; the counting stone and the end of the first story; paid once each', async ({ page }, info) => {
    test.setTimeout(900_000);
    const errors: string[] = [];
    await start(page, errors);
    for (const hook of ['finishBridge', 'finishWheel', 'finishRegulator', 'finishMoss', 'finishChapterOne', 'finishNotes', 'finishOrchestra', 'finishPost', 'finishRecord', 'finishOrchard', 'finishBeds', 'finishSurge', 'finishFair', 'finishPath', 'finishRoots', 'finishMarkers', 'finishRidge'] as const) {
      expect(await page.evaluate((h) => (window as unknown as Hooks).__nw[h](), hook)).toBe(true);
      await reload(page);
    }
    let s = await snap(page);
    expect(s.activeQuest).toBe('q_fields_01');
    expect(s.progress.xp).toBe(640);
    await expect(page.locator('#objective-title')).toHaveText('The barn that hums');

    // quest 1: the map of the marks, the turtle, the sagging beam, the props
    await go(page, 'hedgehogEdge');
    await talk(page);
    expect(await said(page)).toMatch(/further east/);
    await go(page, 'turtle');
    await talk(page);
    expect(await said(page)).toMatch(/barn hums/);
    await go(page, 'hatch');
    await talk(page);
    expect(await said(page)).toMatch(/sags/);
    expect((await snap(page)).fields.drawn).toMatchObject({ hatch: 'shut', beamSag: 1 });
    await lookIn(page);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-f1-barn.png` });
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('The barn that hums');
    await solvePlan(page);
    expect((await snap(page)).fields.drawn.outline).toBe(6);
    await page.waitForTimeout(600);
    await lookIn(page);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-f2-props-outline.png` });
    await go(page, 'props');
    await build(page, PROPS.slice(0, 5));
    await go(page, 'hatch');
    await talk(page);
    expect((await snap(page)).progress.xp).toBe(640);
    await go(page, 'props');
    await build(page, PROPS.slice(5));
    await go(page, 'hatch');
    await talk(page);
    expect(await said(page)).toMatch(/dark water/);
    s = await snap(page);
    expect(s.progress.xp).toBe(680);
    expect(s.fields.drawn).toMatchObject({ hatch: 'flooded', beamSag: 0, outline: 0 });

    // quest 2: the inventor, the dry fields, the question, the cellar's gates (equal shares spill)
    await go(page, 'inventor');
    await talk(page);
    expect(await said(page)).toMatch(/inefficient/);
    await go(page, 'fields');
    await talk(page);
    expect(await said(page)).toMatch(/2 steps long/);
    await go(page, 'hatch');
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('Water in the cellar');
    await solvePlan(page);
    await expect(page.locator('#water')).toBeVisible({ timeout: 3000 });
    await expect(page.locator('#water-gates .gate-row')).toHaveCount(3);
    for (let i = 0; i < 4; i++) for (const n of ['short flume', 'middle flume', 'long flume']) await more(page, n);
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water-feedback')).toContainText('spill');
    for (let i = 0; i < 2; i++) {
      await less(page, 'short flume');
      await more(page, 'long flume');
    }
    await expect(page.locator('#water-left')).toContainText('empty');
    const open = await page.locator('#btn-water-open').boundingBox();
    expect(open!.y + open!.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-f3-flume-gates.png` });
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water')).toBeHidden();
    expect(await said(page)).toMatch(/Green shoots/);
    s = await snap(page);
    expect(s.progress.xp).toBe(720);
    expect(s.fields.drawn).toMatchObject({ hatch: 'drained', water: 12, green: true });
    await page.waitForTimeout(600);
    await lookIn(page, 12);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-f4-green.png` });

    await reload(page);
    expect((await snap(page)).activeQuest).toBe('q_fields_03');

    // quest 3: the hum, every 6 beats
    await go(page, 'hedgehog');
    await talk(page);
    expect(await said(page)).toMatch(/louder/);
    await go(page, 'hatch');
    await talk(page);
    expect(await said(page)).toMatch(/wheel of old stone/);
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('The hum beneath');
    await solvePlan(page);
    await expect(page.locator('#board')).toBeVisible({ timeout: 3000 });
    const bell = (n: number) => page.locator(`#board-bells .bell[data-beat="${n}"]`);
    for (const n of [6, 12]) await bell(n).click();
    await page.locator('#btn-board-listen').click();
    await expect(page.locator('#board')).toBeHidden({ timeout: 10_000 });
    expect(await said(page)).toMatch(/all three meet on beat 12/);
    expect((await snap(page)).progress.xp).toBe(760);

    // quest 4: the lift, the counting stone, the turtle, the rings' gates, the end of the first story
    await go(page, 'inventor');
    await talk(page);
    expect(await said(page)).toMatch(/measured the steps/);
    expect((await snap(page)).fields.drawn.stone).toBe('plinth');
    await go(page, 'stone');
    await talk(page);
    expect(await said(page)).toMatch(/ring with three dots/);
    await lookIn(page);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-f5-stone.png` });
    await go(page, 'turtle');
    await talk(page);
    expect(await said(page)).toMatch(/counting stone/);
    await go(page, 'stone');
    await talk(page);
    await readConversation(page);
    await expect(page.locator('#challenge-title')).toHaveText('What the old ones measured');
    await solvePlan(page);
    await expect(page.locator('#water')).toBeVisible({ timeout: 3000 });
    for (const [n, k] of [['ring of 3 beats', 4], ['ring of 4 beats', 3], ['ring of 6 beats', 2]] as const) for (let i = 0; i < k; i++) await more(page, n);
    await expect(page.locator('#water-left')).toContainText('empty');
    await page.locator('#btn-water-open').click();
    await expect(page.locator('#water')).toBeHidden();
    expect(await said(page)).toMatch(/rings begin to turn/);
    s = await snap(page);
    expect(s.progress.xp).toBe(800);
    expect(s.fields.drawn.stone).toBe('running');
    await go(page, 'turtle');
    await talk(page);
    expect(await said(page)).toMatch(/I do not know/);
    await expect(page.locator('#reward')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#reward-head')).toHaveText('Chapter 5 complete!');
    s = await snap(page);
    expect(s.story.flags).toContain('chapter5_complete');
    await expect(page.locator('#objective-title')).toHaveText('Chapter 5 complete');
    await go(page, 'stone');
    await page.waitForTimeout(1200);
    await lookIn(page, 12);
    await page.screenshot({ path: `/home/user/shots/${info.project.name}-f6-done.png` });

    await reload(page);
    s = await snap(page);
    expect(s.progress.xp).toBe(800);
    expect(s.story.flags).toContain('chapter5_complete');
    expect(s.fields.drawn).toMatchObject({ stone: 'running', green: true });
    expect(errors).toEqual([]);
  });
});
