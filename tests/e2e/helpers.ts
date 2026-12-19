import { expect, type Page } from '@playwright/test';

export type Snapshot = {
  avatar: [number, number, number];
  onGround: boolean;
  revision: number;
  /** plain timber-style blocks show cell and material only; other pieces also show shape, paint and turn */
  edits: { cell: string; material: string; shape?: string; color?: string | null; rotation?: number }[];
  saveStatus: string;
  build: { active: boolean; mode: string; tool: string; material: string; shape: string; color: string | null; rotation: number; cursor: [number, number, number] | null };
  kit: { tab: string; undo: boolean; redo: boolean; pieces: { pieces: number; batches: number } };
  project: { placed: number; total: number; complete: boolean; matched: string[] };
  appearance: { name: string; species: string; fur: string; cloth: string; hat: string; hatColor: string; pack: string; marking: string; eyes: string; packColor: string; markColor: string };
  settings: { reducedMotion: boolean; readAloud: boolean; music: number };
  guide: { visible: boolean; angle: number; trail: number; rope: boolean };
  goal: { id: string; x: number; z: number; reach: number } | null;
  carried: number;
  stack: number;
  rail: boolean;
  route: { length: number; aim: [number, number] | null; end: [number, number] | null } | null;
  musicPlaying: boolean;
  voice: { available: boolean; loadedSeconds: number; played: { key: string; start: number; duration: number }[] };
  yaw: number;
  story: { quests: Record<string, { stage: string }>; flags: string[]; journal: string[] };
  progress: { xp: number; receipts: { id: string; source: string; xp: number }[] };
  crossingOpen: boolean;
  walkers: { id: string; species: string; x: number; y: number; z: number; heading: number; moving: boolean; waiting: boolean }[];
  /** the camera's short look at something: the otter's first crossing, or the waterworks */
  look: 'walker' | 'wheel' | 'regulator' | null;
  /** the companion that follows the explorer (D68), and the habitat it lives in */
  /** sound cues asked for, oldest first (D71) */
  cues: string[];
  companion: { id: string; species: string; x: number; y: number; z: number; heading: number; moving: boolean } | null;
  companionHome: { cell: [number, number, number]; rotation: number } | null;
  reward: string | null;
  objectiveTitle: string;
  activeQuest: string;
  npcs: { id: string; position: [number, number, number]; facing: number }[];
  wheel: {
    fixed: boolean; tank: number; troughs: number[]; shares: number[]; planned: number[] | null; stage: string; ready: boolean;
    /** what the renderer is drawing: the wheel's speed (negative = backward), units shown, the spill, plants' droop */
    drawn: { wheelSpeed: number; tankUnits: number; troughUnits: number[]; litMarkers: number; spill: boolean; pulses: number; droop: number };
  };
  gates: number[];
  /** the old regulator: what the game says (store, thump strength 0-1, calm) and what is drawn */
  regulator: { calm: boolean; store: number; strength: number; drawn: { litMarks: number; pulses: number; calm: boolean; pointer: number; flapOpen: boolean } };
  encounter: null | {
    id: string; attempt: number; drawNow: number; stuck: boolean; drawAsked: boolean;
    state: { vitality: number; energy: number; reservoir: number; disturbance: number; outcome: string; turn: number };
    options: Record<string, string | null>;
  };
  encounterPanel: null | { say: string; moves: { move: string; checked: boolean; refused: boolean }[]; go: boolean; done: boolean };
  drawing: boolean;
  waterPanel: { left: string; feedback: string; dealOffered: boolean; counts: number[] } | null;
  /** the listening station: what the game says and what is drawn (chapter 2) */
  station: { listening: boolean; cups: boolean[]; chimes: number[]; knocks: boolean[]; knockBeats: number[]; knocksSet: boolean; shutter: string; post: { stakes: boolean; outline: boolean[]; bells: boolean }; drawn: { cups: number; listening: boolean; beat: number; glowing: number; knocks: number; knocking: number; shutter: string; shutterOpen: number; stakes: boolean; outline: number; postBells: boolean; postGlowing: number } };
  /** the old orchard: what the game says and what is drawn (chapter 3) */
  orchard: { lean: number; rows: number[]; beds: number[]; booster: boolean; saplings: boolean; surgeEvery: number | null; mark: boolean; outline: boolean[]; drawn: { lean: number; wetRows: number; wetBeds: number; booster: boolean; saplings: number; surging: boolean; mark: boolean; outline: number } };
  /** the grassland edge (chapter 4) */
  /** the old fields (chapter 5) */
  fields: { hatch: string; outline: boolean[]; flumes: number[]; green: boolean; humEvery: number | null; stone: string; drawn: { hatch: string; beamSag: number; outline: number; water: number; green: boolean; humming: boolean; stone: string; ringsLit: number } };
  grass: { ridgeStep: number; creakEvery: number | null; outline: boolean[]; pennant: boolean; boundary: boolean; drawn: { ridgeX: number; creaking: boolean; outline: number; pennant: boolean; boundary: boolean } };
  boardPanel: { feedback: string; helpOffered: boolean; cups: boolean[] } | null;
  interactLabel: string | null;
  challengeTitle: string | null;
  learning: {
    readiness: string;
    grade: string | null;
    pending: null | { skillId: string; attempts: number; hintsShown: number; revealed: boolean; solved: boolean };
    tokens: { id: string; result: string; energy: number[]; consumed: boolean }[];
    resolutions: { result: string; skillId: string }[];
  };
};

export const snap = (page: Page) => page.evaluate(() => (window as unknown as { __nw: { snapshot(): Snapshot } }).__nw.snapshot());
export const flush = (page: Page) => page.evaluate(() => (window as unknown as { __nw: { flush(): Promise<void> } }).__nw.flush());
export const project = (page: Page, c: [number, number, number]) =>
  page.evaluate((cell) => (window as unknown as { __nw: { projectCell(c: number[]): { x: number; y: number } } }).__nw.projectCell(cell), c);

/** Load the game. A fresh game asks for the grade first; pick one (default: not sure). */
export async function start(page: Page, errors: string[], grade = 'unsure') {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost:4173')) errors.push(`external request ${r.url()}`); });
  await page.goto('/');
  await page.waitForFunction(() => (window as unknown as { __nw?: { ready: boolean } }).__nw?.ready === true);
  if (await page.locator('#welcome').isVisible()) {
    await page.locator(`#welcome-options input[value="${grade}"]`).check();
    await page.locator('#btn-welcome-go').click();
    await expect(page.locator('#welcome')).toBeHidden();
    // then "Make your explorer", then the way-finding tips
    await expect(page.locator('#creator')).toBeVisible();
    await page.locator('#btn-creator-done').click();
    await expect(page.locator('#intro')).toBeVisible();
    await page.locator('#btn-intro-ok').click();
    await expect(page.locator('#intro')).toBeHidden();
  }
  await page.waitForTimeout(500);
}

export const isTouch = (name: string) => name.startsWith('phone');

/** camera yaw for each compass direction, so "forward" walks that way (forward = (-sin yaw, -cos yaw)) */
const YAW = { north: Math.PI, south: 0, east: -Math.PI / 2, west: Math.PI / 2 } as const;
export type Compass = keyof typeof YAW;

/**
 * Walk forward for a while in a compass direction, the way a player does:
 * W on a keyboard, or the on-screen joystick pushed up with a real touch.
 */
export async function walk(page: Page, touch: boolean, dir: Compass, ms: number) {
  await page.evaluate((y) => (window as unknown as { __nw: { setCameraYaw(y: number): void } }).__nw.setCameraYaw(y), YAW[dir]);
  if (touch) {
    const j = (await page.locator('#joystick').boundingBox())!;
    const cx = j.x + j.width / 2, cy = j.y + j.height / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - j.height / 2 }] });
    await page.waitForTimeout(ms);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(ms);
    await page.keyboard.up('KeyW');
  }
}


export const place = (page: Page, x: number, z: number) =>
  page.evaluate(([px, pz]) => (window as unknown as { __nw: { placeAvatar(x: number, z: number): void } }).__nw.placeAvatar(px!, pz!), [x, z]);

/** Advance a whole conversation with the on-screen Next button, returning every line shown. */
export async function readConversation(page: Page): Promise<string[]> {
  const lines: string[] = [];
  await expect(page.locator('#speech')).toBeVisible();
  for (let i = 0; i < 6 && (await page.locator('#speech').isVisible()); i++) {
    lines.push((await page.locator('#speech-text').textContent()) ?? '');
    await page.locator('#btn-speech-next').click();
  }
  await expect(page.locator('#speech')).toBeHidden();
  return lines;
}

/** Meet the inventor, inspect the gap and report back: the quest reaches the plan stage and the question opens. */
export async function reachPlan(page: Page) {
  await place(page, 18.6, 7.4);
  await expect(page.locator('#interact-label')).toHaveText('Talk to the inventor');
  await talk(page);
  await readConversation(page);
  await place(page, 17.5, 10.6);
  await expect(page.locator('#interact-label')).toHaveText('Look at the crossing');
  await talk(page);
  await readConversation(page);
  await place(page, 18.6, 7.4);
  await expect(page.locator('#interact-label')).toHaveText('Talk to the inventor');
  await talk(page);
  await readConversation(page);
  await expect(page.locator('#challenge')).toBeVisible();
}

/** Solve the plan (2 × 6) so the deck repair opens. */
export async function reachBuild(page: Page) {
  await reachPlan(page);
  const box = page.locator('#challenge-answers input').first();
  await box.fill('12');
  await page.locator('#btn-check').click();
  await page.locator('#btn-use-plan').click();
  await expect(page.locator('#challenge')).toBeHidden();
}

/**
 * Talk to or look at whatever is in reach. Walking into the current goal starts it by itself,
 * so only press the button if nothing opened.
 */
export async function talk(page: Page) {
  await page.waitForTimeout(600);
  if (!(await page.locator('#speech').isVisible()) && !(await page.locator('#challenge').isVisible())) await page.locator('#btn-interact').click();
}

/** The open question's exact answer (from the game's own question data), one string per box. */
export const questionAnswer = (page: Page) => page.evaluate(() => (window as unknown as { __nw: { answer(): string[] | null } }).__nw.answer());
export const questionInfo = (page: Page) => page.evaluate(() => (window as unknown as { __nw: { question(): { grade: number; skill: string; standard: string } | null } }).__nw.question());

/** Type the open question's answer into its boxes and check it, whatever grade's question it is. */
export async function answerQuestion(page: Page) {
  const values = (await questionAnswer(page))!;
  const boxes = page.locator('#challenge-answers input');
  await expect(boxes).toHaveCount(values.length);
  for (const [i, v] of values.entries()) await boxes.nth(i).fill(v);
  await page.locator('#btn-check').click();
  await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
}

/** Answer the open plan question correctly, whatever grade's question it is. */
export async function solvePlan(page: Page) {
  const values = (await questionAnswer(page))!;
  const boxes = page.locator('#challenge-answers input');
  for (const [i, v] of values.entries()) await boxes.nth(i).fill(v);
  await page.locator('#btn-check').click();
  await expect(page.locator('#challenge-feedback')).toContainText('Yes!');
  await page.locator('#btn-use-plan').click();
  await expect(page.locator('#challenge')).toBeHidden();
}

/** Carry all 12 planks from the stack and walk them out over the gap, one row per trip, the way a player does. */
export async function carryAllPlanks(page: Page, touch: boolean) {
  for (const [x, placed] of [[17.5, 6], [18.5, 12]] as const) {
    await place(page, 20.5, 9.5);
    await walk(page, touch, 'north', 900);
    await expect.poll(async () => (await snap(page)).carried).toBe(6);
    await place(page, x, 11.5);
    await walk(page, touch, 'north', 4200);
    await expect.poll(async () => (await snap(page)).project.placed).toBe(placed);
  }
}
