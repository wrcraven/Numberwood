import { expect, test, type Page } from '@playwright/test';
import { flush, isTouch, place, questionAnswer, readConversation, snap, start, talk, type Snapshot } from './helpers.ts';

const QUEST = 'q_regulator_01';
type Hooks = { __nw: { finishBridge(): boolean; finishWheel(): boolean; ready: boolean } };

const reload = async (page: Page) => {
  await flush(page);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Partial<Hooks>).__nw?.ready === true);
};

/** The bridge and the wheel are their own tests' job: here they are finished with the game's own rules, then the page reloads from the save. */
async function wheelDone(page: Page) {
  expect(await page.evaluate(() => (window as unknown as Hooks).__nw.finishBridge())).toBe(true);
  await reload(page);
  expect(await page.evaluate(() => (window as unknown as Hooks).__nw.finishWheel())).toBe(true);
  await reload(page);
}

/** Walk up to the old stone box: its lines are read, then the encounter panel opens. */
async function reachEncounter(page: Page) {
  await place(page, 41.6, 20.3);
  await talk(page);
  const lines = await readConversation(page);
  await expect(page.locator('#encounter')).toBeVisible();
  return lines;
}

const state = async (page: Page) => (await snap(page)).encounter?.state;

/** Pick a move and press Go. */
async function go(page: Page, name: string) {
  await page.locator('#encounter-moves .move', { hasText: name }).click();
  await page.locator('#btn-encounter-go').click();
}

/** Answer the open dial question, whatever the variant: count or add (12 marks) or share or fraction (3 in one section). */
async function solveDial(page: Page) {
  await expect(page.locator('#challenge-title')).toHaveText("The regulator's dial");
  await page.locator('#challenge-answers input').first().fill((await questionAnswer(page))![0]!);
  await page.locator('#btn-check').click();
  await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
  await expect(page.locator('#btn-use-plan')).toHaveText('Turn the dial');
  await page.locator('#btn-use-plan').click();
  await expect(page.locator('#challenge')).toBeHidden();
  await expect(page.locator('#encounter')).toBeVisible();
}

/** How many thumps the regulator shows over a little more than one of its periods (4.2 s). */
async function thumpsOverAPeriod(page: Page) {
  const before = (await snap(page)).regulator.drawn.pulses;
  await page.waitForTimeout(4600);
  return (await snap(page)).regulator.drawn.pulses - before;
}

/** Everything the win decides, minus timing: the same at every readiness and with any amount of help. */
const outcome = (s: Snapshot) => ({
  stage: s.story.quests[QUEST]!.stage,
  flags: [...s.story.flags].sort(),
  xp: s.progress.xp,
  receipts: s.progress.receipts.map((r) => `${r.id}:${r.xp}`),
  regulator: { calm: s.regulator.calm, store: s.regulator.store },
  encounter: s.encounter,
});

test.describe('M2 the old regulator', () => {
  test('the thump leads to the old regulator: calm it, draw with the dial, calm it twice more, 60 XP once, the rings stop, and a reload keeps it calm', async ({ page }, info) => {
    test.setTimeout(300_000);
    const errors: string[] = [];
    await start(page, errors);
    await wheelDone(page);

    // after the wheel the thump is still there: the arrow leads along the bank to the regulator, which thumps on its own
    let s = await snap(page);
    expect(s.activeQuest).toBe(QUEST);
    expect(s.goal?.id).toBe('poi_regulator');
    await expect(page.locator('#objective-title')).toHaveText('The thump by the stream');
    expect(s.regulator).toMatchObject({ calm: false, store: 12, strength: 1, drawn: { litMarks: 12, calm: false } });
    expect(await thumpsOverAPeriod(page)).toBeGreaterThanOrEqual(1);

    // the regulator's lines, with the camera on it, then the encounter
    await place(page, 41.6, 20.3);
    await talk(page);
    await expect(page.locator('#speech-text')).toContainText('old stone box');
    await expect.poll(async () => (await snap(page)).look).toBe('regulator');
    expect((await readConversation(page)).join(' ')).toMatch(/far too full/);
    await expect(page.locator('#encounter')).toBeVisible();
    s = await snap(page);
    expect(s.encounterPanel?.say).toMatch(/^Bring the thump down to zero/);
    expect(s.encounter?.state).toMatchObject({ vitality: 60, energy: 3, reservoir: 12, disturbance: 6, turn: 0 });
    expect(s.look).toBe('regulator'); // it stays on the regulator while the explorer chooses
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-regulator-panel.png` });

    // picking a move only says what it does; Go takes the turn, and the thump answers
    await page.locator('#encounter-moves .move', { hasText: 'Calm it' }).click();
    await expect(page.locator('#encounter-say')).toHaveText('Calm it: uses 2 energy from your lantern. The thump gets 2 weaker.');
    expect((await state(page))?.turn).toBe(0);
    await page.locator('#btn-encounter-go').click();
    await expect(page.locator('#encounter-say')).toContainText('Its thump is weaker. Thump! The pulse makes you a little dizzy.');
    expect(await state(page)).toMatchObject({ vitality: 54, energy: 1, reservoir: 12, disturbance: 4, turn: 1 });
    await expect(page.locator('#gauge-thump-n')).toHaveText('4');

    // not enough energy: refused with the reason and a way on, nothing spent
    await go(page, 'Calm it');
    await expect(page.locator('#encounter-say')).toHaveText("Your lantern does not have enough energy for that. You can draw more energy from the regulator's store.");
    expect(await state(page)).toMatchObject({ energy: 1, disturbance: 4, turn: 1 });

    // a draw asks the dial question first; nothing thumps on its own while the explorer answers
    await go(page, 'Draw energy');
    await expect(page.locator('#challenge')).toBeVisible();
    expect((await snap(page)).drawing).toBe(true);
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-regulator-dial.png` });
    expect(await thumpsOverAPeriod(page)).toBe(0);
    await solveDial(page);
    await expect(page.locator('#encounter-say')).toContainText('The dial turns one section, and 3 energy flows into your lantern.');
    s = await snap(page);
    expect(s.encounter?.state).toMatchObject({ vitality: 48, energy: 4, reservoir: 9, disturbance: 4, turn: 2 });
    expect(s.regulator).toMatchObject({ store: 9, drawn: { litMarks: 9 } });
    await expect.poll(async () => (await snap(page)).regulator.drawn.pointer).toBe(3); // the pointer turned one section

    // two more calms: the thump reaches zero, the reward comes in the same step
    await go(page, 'Calm it');
    await expect(page.locator('#gauge-thump-n')).toHaveText('2');
    await go(page, 'Calm it');
    await expect(page.locator('#encounter-say')).toContainText('The thumping stops. The regulator hums softly, calm at last.');
    await expect(page.locator('#reward-xp')).toHaveText('+60 XP');
    s = await snap(page);
    expect(s.encounterPanel).toMatchObject({ go: false, done: true, moves: [] });
    expect(s.progress.xp).toBe(140);
    expect(s.story.quests[QUEST]!.stage).toBe('done');
    expect(s.encounter).toBeNull();
    await page.screenshot({ path: `artifacts/screens/${info.project.name}-regulator-won.png` });

    // closing it: the rings fade while the calm is read, then the regulator stays quiet
    await page.locator('#btn-encounter-done').click();
    expect((await readConversation(page)).join(' ')).toMatch(/fade away/);
    s = await snap(page);
    expect(s.regulator).toMatchObject({ calm: true, drawn: { calm: true, litMarks: 0 } });
    // with the calm heard, the next quest appears: something is scratching behind the regulator's little flap (D68)
    await expect(page.locator('#objective-title')).toHaveText('A small friend in the moss');
    expect(s.goal?.id).toBe('poi_regulator_flap');
    expect(await thumpsOverAPeriod(page)).toBe(0);
    await expect.poll(async () => (await snap(page)).look, { timeout: 10_000 }).toBeNull(); // back to the explorer

    // a reload keeps it calm and paid once; looking again pays nothing
    await reload(page);
    s = await snap(page);
    expect(s.regulator).toMatchObject({ calm: true, drawn: { calm: true } });
    expect(s.progress.xp).toBe(140);
    expect(s.encounter).toBeNull();
    await place(page, 41.6, 20.3);
    await expect(page.locator('#interact-label')).toHaveText('Look at the old stone box');
    await page.locator('#btn-interact').click();
    expect((await readConversation(page)).join(' ')).toMatch(/Not a single thump/);
    await expect(page.locator('#encounter')).toBeHidden();
    expect((await snap(page)).progress.xp).toBe(140);
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('leave it half done and walk off past the field mouse: bumping into the regulator again starts the encounter again', async ({ page }, info) => {
    test.skip(isTouch(info.project.name), 'rule check, one size is enough');
    test.setTimeout(240_000);
    const errors: string[] = [];
    await start(page, errors);
    await wheelDone(page);
    await reachEncounter(page);
    await go(page, 'Calm it');
    await page.locator('#btn-encounter-leave').click();
    await expect(page.locator('#encounter')).toBeHidden();
    // off along the bank: by the troughs another target is always near, so "nothing near" never happens on the way
    await place(page, 38.5, 22.6);
    await expect(page.locator('#btn-interact')).toBeVisible();
    await page.waitForTimeout(400);
    // walk back into it: no button press, the lines and then the encounter come back by themselves
    await place(page, 41.6, 20.3);
    expect((await readConversation(page)).join(' ')).toMatch(/still far too full/);
    await expect(page.locator('#encounter')).toBeVisible();
    expect(await state(page)).toMatchObject({ disturbance: 4, turn: 1 });
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });

  test('leave it half done: a reload brings it back as it was; "Start again" goes back to the start; two readiness settings end the same', async ({ browser }, info) => {
    test.skip(isTouch(info.project.name), 'rule check, one size is enough');
    test.setTimeout(480_000);
    const outcomes = [];
    for (const grade of ['K', '6']) {
      const { viewport, baseURL } = info.project.use;
      const context = await browser.newContext({ ...(viewport ? { viewport } : {}), ...(baseURL ? { baseURL } : {}) }); // a new player
      const page = await context.newPage();
      const errors: string[] = [];
      await start(page, errors, grade);
      await wheelDone(page);
      await reachEncounter(page);
      await go(page, 'Calm it');
      await expect(page.locator('#gauge-thump-n')).toHaveText('4');
      if (grade === 'K') {
        // leave for now (Escape), reload, come back: just as it was left
        await page.keyboard.press('Escape');
        await expect(page.locator('#encounter')).toBeHidden();
        await reload(page);
        await place(page, 41.6, 20.3);
        await talk(page);
        expect((await readConversation(page)).join(' ')).toMatch(/still far too full/);
        await expect(page.locator('#encounter-say')).toHaveText('The regulator is still thumping, just as you left it. Choose a move, then press Go.');
        expect(await state(page)).toMatchObject({ vitality: 54, energy: 1, disturbance: 4, turn: 1 });
        // start again: the same numbers as the first time, every answer kept
        await page.locator('#btn-encounter-retry').click();
        await expect(page.locator('#encounter-say')).toContainText('Back to the start');
        expect((await snap(page)).encounter).toMatchObject({ attempt: 2, state: { vitality: 60, energy: 3, reservoir: 12, disturbance: 6, turn: 0 } });
        await go(page, 'Calm it');
        // the dial question with two wrong answers, then the game shows how: the draw still happens, no mastery is claimed
        await go(page, 'Draw energy');
        const box = page.locator('#challenge-answers input').first();
        for (const wrong of ['20', '21']) {
          await box.fill(wrong);
          await page.locator('#btn-check').click();
          await expect(page.locator('#challenge-feedback')).not.toBeEmpty();
        }
        await expect(page.locator('#explainer')).toBeVisible();
        await page.locator('#btn-explainer-close').click();
        await page.locator('#btn-reveal').click();
        await expect(page.locator('#btn-use-plan')).toHaveText('Turn the dial');
        await page.locator('#btn-use-plan').click();
        await expect(page.locator('#encounter')).toBeVisible();
      } else {
        // the keyboard alone: arrow keys move between the moves, Enter presses Go
        await page.locator('#encounter-moves .move').first().focus();
        for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
        expect((await snap(page)).encounterPanel?.moves.find((m) => m.checked)?.move).toBe('calibrate');
        await page.locator('#btn-encounter-go').focus();
        await page.keyboard.press('Enter');
        await solveDial(page);
      }
      await expect(page.locator('#encounter-say')).toContainText('The dial turns one section');
      await go(page, 'Calm it');
      await expect(page.locator('#gauge-thump-n')).toHaveText('2');
      await go(page, 'Calm it');
      await expect(page.locator('#reward-xp')).toHaveText('+60 XP');
      const s = await snap(page);
      expect(s.learning.resolutions.at(-1)).toMatchObject({ skillId: expect.any(String), result: grade === 'K' ? 'revealed' : 'independent' });
      outcomes.push(outcome(s));
      expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
      await context.close();
    }
    expect(outcomes[0]).toEqual(outcomes[1]);
    expect(outcomes[0]).toMatchObject({ stage: 'done', xp: 140, regulator: { calm: true }, encounter: null });
  });

  test('with reduced motion the camera stays with the explorer; closing the dial question goes back to the moves, and the question waits', async ({ page }, info) => {
    test.skip(info.project.name !== 'phone-portrait', 'one size is enough');
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const errors: string[] = [];
    await start(page, errors);
    await wheelDone(page);
    expect((await snap(page)).settings.reducedMotion).toBe(true);
    await reachEncounter(page);
    expect((await snap(page)).look).toBeNull();
    await go(page, 'Draw energy');
    const prompt = await page.locator('#challenge-prompt').textContent();
    await page.locator('#btn-challenge-close').click();
    await expect(page.locator('#challenge')).toBeHidden();
    await expect(page.locator('#encounter')).toBeVisible();
    await expect(page.locator('#encounter-say')).toHaveText('Choose a move, then press Go.');
    expect(await state(page)).toMatchObject({ energy: 3, reservoir: 12, turn: 0 }); // no draw yet
    // the same question comes back on the next draw
    await go(page, 'Draw energy');
    await expect(page.locator('#challenge-prompt')).toHaveText(prompt ?? '');
    await solveDial(page);
    expect(await state(page)).toMatchObject({ energy: 6, reservoir: 9, turn: 1 });
    // a full lantern cannot draw: refused, nothing spent
    await go(page, 'Draw energy');
    await expect(page.locator('#encounter-say')).toHaveText('Your lantern is already full.');
    expect(await state(page)).toMatchObject({ energy: 6, reservoir: 9, turn: 1 });
    await page.locator('#btn-encounter-leave').click();
    await expect(page.locator('#encounter')).toBeHidden();
    expect((await snap(page)).look).toBeNull();
    expect(errors.filter((e) => !e.includes('GPU stall'))).toEqual([]);
  });
});
