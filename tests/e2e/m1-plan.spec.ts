import { expect, test, type Page } from '@playwright/test';
import { answerQuestion, flush, isTouch, place, questionInfo, readConversation, reachPlan, snap, start, talk } from './helpers.ts';

const answer = async (page: Page, values: string[]) => {
  const boxes = page.locator('#challenge-answers input');
  await expect(boxes).toHaveCount(values.length);
  for (const [i, v] of values.entries()) await boxes.nth(i).fill(v);
  await page.locator('#btn-check').click();
};

/** The panel must sit fully on screen with its main buttons reachable. */
async function expectPanelFits(page: Page) {
  const vp = page.viewportSize()!;
  const box = (await page.locator('#challenge').boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height + 1);
}

test.describe('M1 bridge plan question', () => {
  test('kindergarten: count the deck with support, then the quest moves to building', async ({ page }, info) => {
    const errors: string[] = [];
    await start(page, errors, 'K');
    await reachPlan(page);
    await expect(page.locator('#challenge-prompt')).toHaveText('Count the deck tiles. How many tiles does the deck need?');
    await expect(page.locator('#challenge-picture .tile')).toHaveCount(12);
    await expectPanelFits(page);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-plan-counting.png` });

    // a common slip gets specific feedback; it is not a penalty
    await answer(page, ['6']);
    await expect(page.locator('#challenge-feedback')).toContainText('one row');
    await page.locator('#btn-hint').click();
    await expect(page.locator('#challenge-hints li')).toHaveCount(1);
    await answer(page, ['12']);
    await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
    await expect(page.locator('#btn-use-plan')).toBeVisible();
    await page.locator('#btn-use-plan').click();
    await expect(page.locator('#challenge')).toBeHidden();
    await expect(page.locator('#objective-text')).toContainText('12 planks');

    const s = await snap(page);
    expect(s.story.quests['q_bridge_01']!.stage).toBe('build');
    expect(s.story.journal).toContain('j_plan');
    expect(s.learning.tokens).toHaveLength(1);
    expect(s.learning.tokens[0]).toMatchObject({ result: 'assisted', energy: [4, 8], consumed: false });
    expect(s.learning).toMatchObject({ readiness: 'counting', grade: 'K' });

    // talking again does not ask again
    await place(page, 18.6, 7.4);
    await page.locator('#btn-interact').click();
    expect((await readConversation(page)).join(' ')).toContain('putting them in');
    await expect(page.locator('#challenge')).toBeHidden();
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('grade 6: split the energy first time; same world outcome', async ({ page }, info) => {
    const errors: string[] = [];
    await start(page, errors, '6');
    await reachPlan(page);
    await expect(page.locator('#challenge-prompt')).toContainText('1:2 ratio');
    await expect(page.locator('#challenge-answers input')).toHaveCount(2);
    await expect(page.locator('#challenge-picture .part')).toHaveText(['?', '?', '?']);
    await expectPanelFits(page);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-plan-ratio.png` });

    await answer(page, ['4', '8']);
    await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
    await expect(page.locator('#challenge-picture .part')).toHaveText(['4', '4', '4']);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-plan-ratio-solved.png` });
    await page.locator('#btn-use-plan').click();

    const s = await snap(page);
    expect(s.story.quests['q_bridge_01']!.stage).toBe('build');
    expect(s.learning.tokens).toHaveLength(1);
    expect(s.learning.tokens[0]).toMatchObject({ result: 'independent', energy: [4, 8], consumed: false });
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('a half-done question survives closing and reloading; showing the solution still completes the plan', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'same logic as desktop; phone layout is covered above');
    await start(page, [], '1');
    await reachPlan(page);
    await expect(page.locator('#challenge-prompt')).toContainText('6 + 6 = ?');
    await page.locator('#btn-hint').click();
    await answer(page, ['7']);
    await expect(page.locator('#challenge-feedback')).toContainText('Not quite');
    await page.locator('#btn-challenge-close').click();
    await flush(page);

    await page.reload();
    await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
    await expect(page.locator('#welcome')).toBeHidden();
    // changing the grade mid-question keeps the same question
    await page.locator('#btn-settings').click();
    await page.locator('#settings-grade input[value="6"]').check();
    await page.locator('#btn-settings-close').click();

    await place(page, 18.6, 7.4);
    await talk(page); // walking up to the inventor starts the conversation by itself
    await readConversation(page);
    await expect(page.locator('#challenge-prompt')).toContainText('6 + 6 = ?');
    await expect(page.locator('#challenge-hints li')).toHaveCount(1);
    await expect(page.locator('#btn-reveal')).toBeHidden();

    await answer(page, ['10']);
    // the second wrong answer plays the explainer first; the child can then choose to see the answer
    await expect(page.locator('#explainer')).toBeVisible();
    await page.locator('#btn-explainer-close').click();
    await expect(page.locator('#explainer')).toBeHidden();
    await expect(page.locator('#btn-reveal')).toBeVisible();
    await page.locator('#btn-reveal').click();
    await expect(page.locator('#challenge-worked')).toContainText('6 + 6 = 12');
    await page.locator('#btn-use-plan').click();

    const s = await snap(page);
    expect(s.learning).toMatchObject({ readiness: 'fractions_ratios', grade: '6' });
    expect(s.story.quests['q_bridge_01']!.stage).toBe('build');
    expect(s.learning.tokens[0]).toMatchObject({ result: 'revealed', energy: [4, 8] });
    // a revealed answer is never independent evidence
    expect(s.learning.resolutions.map((r) => r.result)).toEqual(['revealed']);
  });

  test('keyboard: Escape closes the question and Enter checks an answer', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'keyboard path');
    await start(page, [], '3');
    await reachPlan(page);
    await expect(page.locator('#challenge-answers input').first()).toBeFocused();
    await page.keyboard.type('12');
    await page.keyboard.press('Enter');
    await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
    await expect(page.locator('#btn-use-plan')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#challenge')).toBeHidden();
    const s = await snap(page);
    expect(s.learning.pending?.solved).toBe(true);
    expect(s.story.quests['q_bridge_01']!.stage).toBe('plan');
  });

  test('every starting grade gets its own deck question, picture and answer boxes, and each fits on screen', async ({ browser }, info) => {
    test.setTimeout(600_000); // seven fresh players, each about 45 s in SwiftShader
    const expected: [string, RegExp, string, number][] = [
      ['K', /Count the deck tiles/, 'K.CC.B.5', 1],
      ['1', /6 \+ 6 = \?/, '1.OA.C.6', 1],
      ['2', /Skip-count by 2s on the number line/, '2.OA.C.4', 1],
      ['3', /area in square tiles/, '3.MD.C.7', 1],
      ['4', /takes 1\/3 of the 12 units/, '4.NF.B.4', 2],
      ['5', /twice as much/, '5.NF.B.5', 2],
      ['6', /1:2 ratio/, '6.RP.A.3', 2],
    ];
    for (const [grade, prompt, standard, boxes] of expected) {
      const { viewport, baseURL, hasTouch, isMobile } = info.project.use;
      const context = await browser.newContext({ ...(viewport ? { viewport } : {}), ...(baseURL ? { baseURL } : {}), hasTouch: !!hasTouch, isMobile: !!isMobile }); // a new player
      const page = await context.newPage();
      const errors: string[] = [];
      await start(page, errors, grade);
      await reachPlan(page);
      await expect(page.locator('#challenge-prompt')).toHaveText(prompt);
      expect(await questionInfo(page)).toMatchObject({ grade: grade === 'K' ? 0 : Number(grade), standard });
      await expect(page.locator('#challenge-answers input')).toHaveCount(boxes);
      if (grade === '2') await expect(page.locator('#challenge-picture svg.numline .hop')).toHaveCount(6);
      await expectPanelFits(page);
      await page.screenshot({ path: `artifacts/screens/${info.project.name}-grade-${grade}-plan.png` });
      await answerQuestion(page);
      const s = await snap(page);
      expect(s.learning.grade).toBe(grade);
      expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
      await context.close();
    }
  });
});
