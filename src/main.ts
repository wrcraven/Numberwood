/**
 * Bootstrap: capability check → open local save → game controller → view →
 * input/HUD → fixed-step loop. Exposes a read-only test hook only in test builds.
 */
import { progressReport } from './domain/learning/report.ts';
import { Cues } from './audio/cues.ts';
import { SKILL_LABEL } from './content/skills.ts';
import { createFixedStep } from './app/loop.ts';
import { FrameBudget } from './app/quality.ts';
import type { Receipt } from './domain/progress/progress.ts';
import { Game, wildName, type BuildTool, type SaveStatus } from './app/game.ts';
import { BASIC_MATERIAL_IDS } from './content/materials.ts';
import { PIECE_BY_ID } from './content/catalog.ts';
import { PALETTE_IDS } from './content/palette.ts';
import { isMeadowColumn, PLOT, REGULATOR_SITE, WOODLAND } from './content/woodland.ts';
import { ARC_COMPLETE_FLAG, ARC_TITLE, BRIDGE_QUEST, CHAPTER_COMPLETE_FLAG, CHAPTER_TITLE, REGULATOR_FLAP, REGULATOR_POI, STORY, WHEEL_POI, WHEEL_QUEST, WHEEL_TANK } from './content/story.ts';
import { CHALLENGE_CONTEXTS } from './content/challenges.ts';
import { ENCOUNTERS, REGULATOR, REGULATOR_TEXT } from './content/encounters.ts';
import { PROJECTS } from './content/projects.ts';
import { groundHeight } from './domain/world/region.ts';
import { cellKey, type Rotation, type Vec3i } from './domain/world/grid.ts';
import { InputController, type Action } from './input/input.ts';
import { openIndexedDbBackend } from './persistence/indexedDbBackend.ts';
import { DEFAULT_SOUND, MemoryBackend, SaveStore, type OpenResult, type SaveBackend } from './persistence/save.ts';
import { REJECT_TEXT, wildAt } from './domain/world/state.ts';
import type { Line } from './domain/narrative/story.ts';
import { BUILD_RIG, CAMERA_LIMITS, WorldView } from './render/view.ts';
import { ChallengePanel, renderGradeOptions, type GradeChoice } from './ui/challengePanel.ts';
import { Creator } from './ui/creator.ts';
import { makeMovable, watchViewport } from './ui/movable.ts';
import { BuildPanel, TOOLS } from './ui/buildPanel.ts';
import { IconPainter } from './render/icons.ts';
import type { ShapeId } from './domain/world/shapes.ts';
import { ExplainerView } from './ui/explainerView.ts';
import { WaterPanel } from './ui/waterPanel.ts';
import { BeatPanel } from './ui/beatPanel.ts';
import { EncounterPanel } from './ui/encounterPanel.ts';
import { ReadAloud } from './audio/voice.ts';
import { UI_LINES } from './audio/lines.ts';
import { Music } from './audio/music.ts';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};

function hasWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    const ok = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return ok;
  } catch {
    return false;
  }
}

function showFallback(text?: string): void {
  $('loading').hidden = true;
  if (text) $('fallback-text').textContent = text;
  $('fallback').hidden = false;
}

let savingOff = false;
/** random local id (randomUUID needs a secure context; getRandomValues does not) */
const localId = (): string => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** IndexedDB when the browser allows it; otherwise (e.g. a sandboxed preview frame) play on without saving. */
async function openBackend(): Promise<SaveBackend> {
  try {
    return await Promise.race([
      openIndexedDbBackend(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('IndexedDB timed out')), 3000)),
    ]);
  } catch {
    savingOff = true;
    return new MemoryBackend();
  }
}

const SAVE_LABEL: Record<SaveStatus, string> = { saved: 'Saved', saving: 'Saving…', unsaved: 'Not saved yet', conflict: 'Open in another tab', error: 'Not saved' };

async function boot(): Promise<void> {
  if (!hasWebGL2()) return showFallback();

  const isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  if (isTouch) document.body.classList.add('touch');
  window.addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });

  let store: SaveStore;
  let opened: OpenResult;
  try {
    store = new SaveStore(await openBackend(), { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, palette: PALETTE_IDS, story: STORY, challenges: CHALLENGE_CONTEXTS, projects: PROJECTS, encounters: ENCOUNTERS });
    opened = await store.open();
  } catch {
    return showFallback('This browser is blocking local saving (for example, a private window with storage turned off). Try a normal window.');
  }
  if (opened.kind === 'blocked') {
    // never overwrite a save we cannot read
    return showFallback(
      opened.reason === 'unsupported_newer_version'
        ? 'This save was made by a newer version of the game. It has been kept safe and untouched.'
        : 'Your save could not be read. It has been kept untouched so nothing is lost.',
    );
  }

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const toast = $('toast');
  let toastTimer = 0;
  const say = (text: string, tone: 'info' | 'warn' = 'info') => {
    toast.textContent = text;
    toast.dataset.tone = tone;
    toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('show'), 2600);
  };

  // quest finished: a banner with the XP (it never takes taps); then the bridge's first crossing once the lines close,
  // or a look at the wheel turning around while the tank's lines are read (looking at the wheel or the tank does that too)
  const rewardEl = $('reward');
  let rewardTimer = 0;
  let firstCrossingPending = false;
  let wheelLookPending = false;
  let regulatorLookPending = false;
  /** the chapter's last conversation was had: its banner shows once the lines close */
  let chapterPending: string | null = null;
  const showReward = (r: Receipt | null, chapter: string = CHAPTER_COMPLETE_FLAG) => {
    cues.play(r ? 'reward' : 'chapter');
    const arc = chapter === ARC_COMPLETE_FLAG;
    $('reward-head').textContent = r ? 'Quest complete!' : arc ? 'Chapter 5 complete!' : 'Chapter 1 complete!';
    $('reward-quest').textContent = r ? (STORY.quests.get(r.source)?.title ?? '') : arc ? `${ARC_TITLE}. The first story is complete!` : CHAPTER_TITLE;
    $('reward-xp').textContent = r ? `+${r.xp} XP` : `${game.progress.xp} XP`;
    rewardEl.hidden = false;
    rewardEl.classList.remove('pop');
    void rewardEl.offsetWidth; // restart the pop
    rewardEl.classList.add('pop');
    window.clearTimeout(rewardTimer);
    rewardTimer = window.setTimeout(() => { rewardEl.hidden = true; }, 7000);
  };

  const saveEl = $('save-status');
  let view: WorldView | null = null;
  const voice = new ReadAloud();
  const cues = new Cues();
  /** thumps already heard (the view counts them) */
  let heardPulses = 0;
  const music = new Music();
  voice.onSpeaking = (on) => music.duck(on);
  const game = new Game({
    region: WOODLAND,
    store,
    clock: { now: () => Date.now() },
    save: opened.kind === 'loaded' ? opened.save : null,
    profileId: `local-${localId()}`,
    settings: { reducedMotion: prefersReduced, ...DEFAULT_SOUND },
    events: {
      worldChanged: (w) => view?.syncWorld(w),
      saveStatus: (s, detail) => {
        saveEl.textContent = SAVE_LABEL[s];
        saveEl.dataset.status = s;
        if (detail) say(detail, 'warn');
      },
      message: say,
      moveEvents: () => undefined,
      carry: (kind, cell) => view?.carryEvent(kind, cell),
      rewarded: (r) => {
        showReward(r);
        if (r.source === BRIDGE_QUEST) firstCrossingPending = true; // when the inventor's lines close, the otter sets off and the camera looks
        if (r.source === WHEEL_QUEST) wheelLookPending = true; // the camera looks at the wheel while the lines are read
      },
      chapterComplete: (flag) => { chapterPending = flag; },
    },
  });
  if (savingOff) window.setTimeout(() => say('Saving is not available on this page, so progress lasts until you close it.', 'warn'), 1500);
  if (opened.kind === 'loaded' && opened.usedBackup) say('Your last save had a problem, so we loaded the one before it.', 'warn');

  const canvas = $<HTMLCanvasElement>('world');
  const quality = isTouch ? { maxDpr: 1.5, shadows: true, shadowSize: 1024 } : { maxDpr: 2, shadows: true, shadowSize: 2048 };
  try {
    view = new WorldView(canvas, WOODLAND, STORY, quality, game.appearance);
  } catch {
    return showFallback();
  }
  const v = view;
  v.rig.yaw = game.avatar.heading + Math.PI; // start behind the avatar
  v.collider = (x, y, z) => game.moveWorld.isSolid([x, y, z]);
  v.syncWorld(game.world);
  /** when the player last turned or tilted the camera themselves (the follow camera leaves it alone for a while after) */
  let manualCameraAt = -Infinity;
  /** the exploring camera's angle and distance, kept while building (building looks from higher up) */
  let exploreRig: { pitch: number; distance: number } | null = null;

  // ---------------------------------------------------------------- HUD wiring
  const hud = $('hud');
  // every box can be dragged out of the way (grip bar or title; arrow keys on the grip)
  const MOVABLE: readonly (readonly [string, string])[] = [
    ['objective', 'goal'], ['speech', 'talking'], ['build-panel', 'building'], ['journal', 'journal'], ['challenge', 'question'],
    ['creator', 'explorer'], ['intro', 'tips'], ['welcome', 'welcome'], ['settings', 'settings'], ['water', 'gates'],
  ];
  for (const [id, name] of MOVABLE) makeMovable($(id), name);
  watchViewport();
  let lastFocus: HTMLElement | null = null;
  const buildBtn = $('btn-build');
  const buildPanel = $('build-panel');
  const confirmBtn = $('btn-confirm');
  const targetEl = $('build-target');
  const interactBtn = $('btn-interact');
  const speech = $('speech');
  const settings = $('settings');
  const reduced = $<HTMLInputElement>('opt-reduced-motion');
  reduced.checked = game.settings.reducedMotion;

  /** The cell a tool works on: the piece just placed or the top piece in the column (paint, copy, remove), or the spot above it (place). */
  const setTool = (t: BuildTool) => {
    const was = game.build.tool;
    game.build.tool = t;
    const c = game.build.cursor;
    const onPiece = (x: BuildTool) => x !== 'place';
    if (c && onPiece(t) !== onPiece(was)) {
      if (onPiece(t)) {
        // the cursor sits just ahead of the piece placed last: work on that piece
        const last = game.justPlaced;
        const nextTo = last && !game.pieceAt(c) && Math.abs(c[0] - last[0]) + Math.abs(c[2] - last[2]) === 1 && Math.abs(c[1] - last[1]) <= 1;
        if (nextTo) game.setCursor([...last]);
        else if (!game.pieceAt(c) && c[1] > 0) game.setCursor([c[0], game.surfaceY(c[0], c[2]) - 1, c[2]]);
      } else if (game.pieceAt(c)) game.setCursor([c[0], game.surfaceY(c[0], c[2]), c[2]]);
    }
    refreshBuildUi();
  };
  const kit = new BuildPanel(buildPanel, {
    build: game.build,
    setTool,
    changed: () => refreshBuildUi(),
    turn: () => doTurn(),
    pieceChosen: () => { game.build.rotation = facingRotation(); },
    wantIcons: (ids) => wantIcons(ids),
    undo: () => { game.undo(); refreshBuildUi(); },
    redo: () => { game.redo(); refreshBuildUi(); },
    canUndo: () => game.canUndo(),
    canRedo: () => game.canRedo(),
    lockedShapes: () => game.lockedShapes(),
  });
  /** The turn that makes a new piece climb away from the camera (and face back toward it). */
  const facingRotation = (): Rotation => {
    const { forward } = v.cameraBasis();
    return Math.abs(forward[0]) > Math.abs(forward[1]) ? (forward[0] > 0 ? 270 : 90) : forward[1] > 0 ? 0 : 180;
  };
  const doTurn = () => {
    if (game.build.tool !== 'place' || !PIECE_BY_ID.get(game.build.shape)?.turns) {
      say(game.build.tool === 'place' ? 'This piece looks the same every way round.' : 'Turning is for placing pieces.');
      return;
    }
    game.turnPiece();
    refreshBuildUi();
  };
  /** piece pictures, drawn a few at a time after the panel is on screen (so opening a shelf never waits for them) */
  const painter = new IconPainter();
  let iconQueue: ShapeId[] = [];
  let painting = false;
  const paintSome = () => {
    if (!iconQueue.length) { painting = false; return; }
    kit.setIcons(new Map(painter.paint(iconQueue.splice(0, 10))));
    setTimeout(paintSome, 16);
  };
  const wantIcons = (ids: readonly ShapeId[]) => {
    // the newest shelf first
    iconQueue = [...ids, ...iconQueue.filter((x) => !ids.includes(x))];
    if (!painting) { painting = true; requestAnimationFrame(() => setTimeout(paintSome, 0)); }
  };
  const drawIcons = () => kit.requestIcons();
  const refreshBuildUi = () => {
    kit.refresh();
    const c = game.build.cursor;
    const p = game.previewCursor();
    confirmBtn.setAttribute('aria-disabled', String(!p.valid));
    targetEl.dataset.valid = String(p.valid);
    if (!c) targetEl.textContent = 'Tap a spot on your meadow or in the open land.';
    else {
      // child-friendly coordinates: counted from the meadow's corner post, starting at 1 (out in the open land, just the layer)
      const onMeadow = isMeadowColumn(c[0], c[2]);
      const layer = c[1] - groundHeight(WOODLAND, c[0], c[2]) + 1;
      const where = onMeadow ? `Spot ${c[0] - PLOT.min[0] + 1}, ${c[2] - PLOT.min[2] + 1}, layer ${c[1] - PLOT.min[1] + 1}` : layer >= 1 ? `Open land, layer ${layer}` : 'Open land';
      const wild = game.build.tool === 'remove' && !game.world.edits.has(cellKey(c)) ? wildAt(WOODLAND, game.world, c) : null;
      const reason = p.reason === 'nothing_to_paint' && game.build.tool === 'pick' ? 'Point at one of your pieces to copy it.' : p.reason ? REJECT_TEXT[p.reason] : 'Choose a spot.';
      targetEl.textContent = wild && p.valid ? `Open land: ${wildName(wild)}. Press Remove this to clear it.` : p.valid ? `${where}: ready.` : `${where}: ${reason}`;
    }
    document.body.style.setProperty('--build-panel-h', `${buildPanel.offsetHeight + 16}px`);
    updateInsets();
  };
  const updateInsets = () => {
    if (!game.build.active) return v.setInsets(0, 0);
    const r = buildPanel.getBoundingClientRect();
    // a column on the right (wide screens, phones held sideways, or dragged there) narrows the view; a bar along the bottom shortens it
    const side = r.left > window.innerWidth * 0.45;
    v.setInsets(side ? Math.max(0, window.innerWidth - r.left) : 0, side ? 0 : Math.max(0, window.innerHeight - r.top));
  };
  const setBuild = (on: boolean) => {
    if (on && !game.canBuildHere()) {
      say('Building happens on your meadow and out in the open land. Walk there and the Build button appears.', 'info');
      return;
    }
    game.setBuildActive(on);
    // building looks from higher up and further back; leaving it brings the follow camera back
    if (on && !exploreRig) {
      exploreRig = { pitch: v.rig.pitch, distance: v.rig.distance };
      v.rig.pitch = BUILD_RIG.pitch;
      v.rig.distance = window.innerWidth < window.innerHeight ? BUILD_RIG.portraitDistance : BUILD_RIG.distance;
    } else if (!on && exploreRig) {
      v.rig.pitch = exploreRig.pitch;
      v.rig.distance = exploreRig.distance;
      exploreRig = null;
    }
    buildPanel.hidden = !on;
    document.body.classList.toggle('building', on);
    buildBtn.setAttribute('aria-pressed', String(on));
    if (!on) {
      updateInsets();
      iconQueue = [];
      painter.release();
    }
    if (on) {
      kit.refreshPieces();
      syncForward();
      speech.hidden = true;
      game.build.rotation = facingRotation();
      refreshBuildUi();
      drawIcons();
      say('Build mode: choose a piece, a material and a colour, tap a spot on your meadow or out in the open land, then press Place.');
    }
  };
  /** "ahead" for the next piece is the camera's forward, snapped to the grid */
  const syncForward = () => {
    const { forward } = v.cameraBasis();
    game.buildForward = Math.abs(forward[0]) > Math.abs(forward[1]) ? [Math.sign(forward[0]), 0] : [0, Math.sign(forward[1]) || 1];
  };
  const doConfirm = () => {
    syncForward();
    const copying = game.build.tool === 'pick';
    const r = game.confirmBuild();
    // after a copy the kit opens on the copied piece's shelf and material's kind
    if (copying && game.build.tool === 'place') kit.showChosen();
    if (r?.kind === 'applied' && game.build.tool === 'remove') {
      const c = game.build.cursor!;
      if (c[1] > groundHeight(WOODLAND, c[0], c[2])) game.setCursor([c[0], c[1] - 1, c[2]]);
    }
    refreshBuildUi();
  };
  // Conversations: one line at a time, Next to continue, Skip to close. Always skippable.
  let queue: Line[] = [];
  let challengeAfterSpeech: string | null = null;
  const speakerName = (id: string | null) => (id ? (STORY.npcs.find((n) => n.id === id)?.roleLabel ?? '') : '');
  /**
   * The camera's short look at something happening: the otter's first
   * crossing, or the waterworks while their lines are read (the wheel's
   * look lasts the conversation and a moment after). Any move, tap or key
   * ends it (reading on through the conversation does not).
   */
  let look: { kind: 'walker'; walker: string; until: number } | { kind: 'wheel' | 'regulator'; until: number } | null = null;
  let encounterAfterSpeech = false;
  /** the dial question for a draw is open (the encounter panel waits behind it) */
  let drawing = false;
  /** when the last turn's pulse happened (the regulator shows it once) */
  let thumpAt: number | null = null;
  const startFirstCrossing = () => {
    firstCrossingPending = false;
    game.releaseWalkers();
    const w = game.walkers()[0];
    if (!w) return;
    say('Look! The otter is the first across your crossing.');
    if (!game.settings.reducedMotion) look = { kind: 'walker', walker: w.id, until: time + 7 };
  };
  /**
   * The waterworks seen from across the stream, framed where the speech card leaves the screen clear: on wide
   * screens the wheel's face, the tank, the channel and the gardens above the card; on tall screens the wheel and
   * the tank above it; on short landscape screens (the card near the top) everything in the strip below it.
   */
  const shortLandscape = window.matchMedia('(orientation: landscape) and (max-height: 560px)');
  const wheelFocus = (): { at: [number, number, number]; rig: { yaw: number; pitch: number; distance: number } } =>
    shortLandscape.matches ? { at: [30.8, 3.7, 19.6], rig: { yaw: 2.75, pitch: 0.5, distance: 12 } }
    : window.innerWidth < window.innerHeight ? { at: [30.2, -0.6, 19.4], rig: { yaw: 3.05, pitch: 0.58, distance: 17 } }
    : { at: [34.0, 0.4, 20.4], rig: { yaw: 2.7, pitch: 0.72, distance: 13 } };
  /**
   * The regulator from the bank, a little to the east, with the stream (where its rings spread) behind it; the
   * encounter panel's side of the screen is left to the panel (see setInsets).
   */
  const regulatorFocus = (): { at: [number, number, number]; rig: { yaw: number; pitch: number; distance: number } } =>
    shortLandscape.matches ? { at: [42.6, 2.4, 18.6], rig: { yaw: 0.62, pitch: 0.36, distance: 6.5 } }
    : window.innerWidth < window.innerHeight ? { at: [42.6, 2.2, 18.4], rig: { yaw: 0.5, pitch: 0.5, distance: 9 } }
    : { at: [42.6, 2.3, 18.5], rig: { yaw: 0.6, pitch: 0.42, distance: 7.5 } };
  const showLine = () => {
    const l = queue.shift();
    if (!l) {
      speech.hidden = true;
      voice.stop();
      const ask = challengeAfterSpeech;
      challengeAfterSpeech = null;
      const fight = encounterAfterSpeech;
      encounterAfterSpeech = false;
      if (firstCrossingPending) startFirstCrossing();
      if (chapterPending) {
        const flag = chapterPending;
        chapterPending = null;
        showReward(null, flag);
      }
      if (fight && encounter.show()) return; // the camera keeps looking at the regulator
      if (look?.kind === 'wheel' || look?.kind === 'regulator') look.until = Math.min(look.until, time + 1.2); // a moment more, then back to the explorer
      if (ask && panel.show(ask)) return;
      canvas.focus({ preventScroll: true });
      return;
    }
    $('speech-speaker').textContent = speakerName(l.speaker);
    $('speech-text').textContent = l.text;
    voice.say(l.text, l.speaker ?? 'narrator');
    if (l.cue) cues.play(l.cue);
    $('btn-speech-next').textContent = queue.length ? 'Next' : 'Close';
    $('btn-speech-skip').hidden = queue.length === 0;
    speech.hidden = false;
    $('btn-speech-next').focus({ preventScroll: true });
  };
  const openConversation = (lines: readonly Line[], challenge: string | null = null, fight = false) => {
    queue = [...lines];
    challengeAfterSpeech = challenge;
    encounterAfterSpeech = fight;
    if (wheelLookPending) {
      wheelLookPending = false;
      if (!game.settings.reducedMotion) look = { kind: 'wheel', until: Infinity };
    }
    if (regulatorLookPending) {
      regulatorLookPending = false;
      if (!game.settings.reducedMotion) look = { kind: 'regulator', until: Infinity };
    }
    showLine();
    refreshObjective();
  };
  const objectiveEl = $('objective-text');
  const objectiveTitleEl = $('objective-title');
  /** the bridge's finish is being watched (the thanks, then the otter's first crossing): the card stays on the bridge until it is over */
  const celebratingCrossing = () => firstCrossingPending || look?.kind === 'walker';
  const refreshObjective = () => {
    const questId = celebratingCrossing() ? BRIDGE_QUEST : game.activeQuestId();
    const quest = STORY.quests.get(questId);
    // a quest with no reward of its own (the chapter's ending) is finished once it reaches its last stage
    const atEnd = !!quest && !quest.completion && game.story.quests[questId]?.stage === quest.stages.at(-1)?.id;
    const title = quest ? (game.questFinished(questId) || atEnd ? quest.doneTitle : quest.title) : '';
    if (title && objectiveTitleEl.textContent !== title) objectiveTitleEl.textContent = title;
    const prog = game.projectActive() ? game.projectProgress() : null;
    const text = prog && !prog.complete ? `${game.objective()} ${prog.placed} of ${prog.total} laid.`
      : prog?.complete ? `All ${prog.total} planks are in! Go and tell the inventor.`
        : celebratingCrossing() ? STORY.quests.get(BRIDGE_QUEST)!.stages.at(-1)!.objective : game.objective();
    if (objectiveEl.textContent !== text) objectiveEl.textContent = text;
  };
  const journal = $('journal');
  const openJournal = () => {
    lastFocus = document.activeElement as HTMLElement | null;
    $('journal-title').textContent = `${game.appearance.name}'s journal`;
    $('journal-objective').textContent = game.objective();
    const list = $('journal-list');
    list.replaceChildren(...game.story.journal.map((id) => {
      const e = STORY.journal.get(id)!;
      const li = document.createElement('li');
      const kind = document.createElement('span');
      kind.className = `kind kind-${e.kind}`;
      kind.textContent = e.kind === 'observation' ? 'I saw' : e.kind === 'report' ? 'I was told' : 'An idea';
      li.append(kind, document.createTextNode(e.text));
      li.dataset.entry = id;
      return li;
    }));
    $('journal-empty').hidden = game.story.journal.length > 0;
    $('journal-done').hidden = game.progress.receipts.length === 0;
    $('journal-xp').textContent = String(game.progress.xp);
    const chapterLine = document.createElement('li');
    chapterLine.textContent = `★ Chapter 1 complete: ${CHAPTER_TITLE}`;
    const arcLine = document.createElement('li');
    arcLine.textContent = `★ The first story is complete: ${ARC_TITLE}`;
    $('journal-quests').replaceChildren(...game.progress.receipts.map((r) => {
      const li = document.createElement('li');
      li.textContent = `✔ ${STORY.quests.get(r.source)?.doneTitle ?? r.source}: +${r.xp} XP`;
      return li;
    }), ...(game.story.flags.includes(CHAPTER_COMPLETE_FLAG) ? [chapterLine] : []), ...(game.story.flags.includes(ARC_COMPLETE_FLAG) ? [arcLine] : []));
    journal.hidden = false;
    $('btn-journal-close').focus();
  };
  const closeJournal = () => {
    journal.hidden = true;
    lastFocus?.focus({ preventScroll: true });
  };
  const openSettings = () => {
    lastFocus = document.activeElement as HTMLElement | null;
    settings.hidden = false;
    reduced.focus();
  };
  const closeSettings = () => {
    settings.hidden = true;
    lastFocus?.focus({ preventScroll: true });
  };
  // the private progress view (D70): opened from Settings, Back returns there
  const progressEl = $('progress');
  const dayText = (at: number) => {
    const days = Math.round((at - Date.now()) / 86_400_000);
    return days <= 0 ? 'now' : days === 1 ? 'tomorrow' : `in ${days} days`;
  };
  const openProgress = () => {
    settings.hidden = true;
    const r = progressReport(game.learning, (id) => SKILL_LABEL.get(id) ?? id);
    $('progress-summary').textContent = r.finished
      ? `${r.finished} puzzle${r.finished === 1 ? '' : 's'} finished, ${r.independent} of them on their own.`
      : '';
    $('progress-rows').replaceChildren(...r.rows.map((row) => {
      const tr = document.createElement('tr');
      tr.dataset.skill = row.skillId;
      const name = document.createElement('td');
      name.textContent = row.label;
      const used = document.createElement('span');
      used.className = 'used';
      used.textContent = `Used in: ${row.contexts.map((c) => CHALLENGE_CONTEXTS.find((x) => x.id === c)?.title ?? c).join(', ') || 'not finished yet'}`;
      name.append(used);
      // each figure carries its column's name, so a narrow screen can show a row as a small card
      const cell = (label: string, t: string) => { const td = document.createElement('td'); td.dataset.label = label; td.textContent = t; return td; };
      tr.append(name, cell('Done', String(row.finished)), cell('On their own', String(row.independent)), cell('With help', String(row.assisted)),
        cell('Answer shown', String(row.revealed)), cell('Another go', row.finished ? dayText(row.reviewAt) : '-'));
      return tr;
    }));
    $('progress-table').hidden = r.rows.length === 0;
    $('progress-empty').hidden = r.rows.length > 0;
    const next = $('progress-next');
    next.hidden = r.practise.length === 0;
    next.textContent = r.practise.length ? `Worth another go together: ${r.practise.map((s) => (SKILL_LABEL.get(s) ?? s).toLowerCase()).join('; ')}.` : '';
    progressEl.hidden = false;
    $('btn-progress-close').focus();
  };
  const closeProgress = () => {
    progressEl.hidden = true;
    settings.hidden = false;
    $('btn-progress').focus();
  };
  // ---------------------------------------------------------------- maths panel and readiness
  const explainer = new ExplainerView({
    speak: (t) => voice.say(t, 'narrator'),
    reducedMotion: () => game.settings.reducedMotion,
    closed: () => {
      voice.stop();
      panel.el.querySelector<HTMLInputElement>('input[data-field]')?.focus({ preventScroll: true });
    },
  });
  const panel = new ChallengePanel({
    game,
    say,
    speak: (t) => voice.say(t, 'narrator'),
    speakAll: (ts) => voice.sayAll(ts.map((text) => ({ text }))),
    explainer,
    onClosed: () => {
      voice.stop();
      refreshObjective();
      // closed without drawing: back to the encounter, the draw still there to pick
      if (drawing) {
        drawing = false;
        return encounter.back(null);
      }
      canvas.focus({ preventScroll: true });
    },
    onDraw: () => {
      drawing = false;
      voice.stop();
      encounter.back(game.applyDraw());
    },
    onApplied: () => {
      refreshObjective();
      // the sharing plan is ready and the explorer is by the tank: set the gates straight away
      const near = game.nearbyTarget()?.id;
      if (near && game.activeGates()?.target === near && water.show()) return;
      if (near && game.activeBoard()?.target === near && board.show()) return;
      canvas.focus({ preventScroll: true });
    },
  });
  const water = new WaterPanel({
    game,
    speak: (t) => voice.say(t, 'narrator'),
    speakAll: (ts) => voice.sayAll(ts.map((text) => ({ text }))),
    reducedMotion: () => game.settings.reducedMotion,
    onClosed: () => {
      voice.stop();
      refreshObjective();
      canvas.focus({ preventScroll: true });
    },
    onShared: (r) => {
      voice.stop();
      openConversation(r.lines);
    },
  });
  const board = new BeatPanel({
    game,
    speak: (t) => voice.say(t, 'narrator'),
    speakAll: (ts) => voice.sayAll(ts.map((text) => ({ text }))),
    ring: () => cues.play('chime'),
    reducedMotion: () => game.settings.reducedMotion,
    onClosed: () => {
      voice.stop();
      refreshObjective();
      canvas.focus({ preventScroll: true });
    },
    onListening: (r) => {
      voice.stop();
      openConversation(r.lines);
    },
  });
  const encounter = new EncounterPanel({
    game,
    def: REGULATOR,
    text: REGULATOR_TEXT,
    speakAll: (ts) => voice.sayAll(ts.map((text) => ({ text }))),
    say: (t) => say(t),
    openDraw: () => {
      const ask = game.playableEncounter()?.story.drawChallenge;
      drawing = true;
      voice.stop();
      // a question already answered (then closed before the dial turned) is used straight away
      if (!ask || !panel.show(ask)) {
        drawing = false;
        encounter.back(game.applyDraw());
      }
    },
    thump: () => { thumpAt = time; },
    onLayout: (card) => {
      if (!card) return v.setInsets(0, 0);
      // keep the regulator in the part of the screen the panel leaves free
      const side = window.innerWidth >= window.innerHeight;
      v.setInsets(side ? Math.max(0, window.innerWidth - card.left) : 0, side ? 0 : Math.max(0, window.innerHeight - card.top));
    },
    onClosed: (won) => {
      refreshObjective();
      if (won) {
        // calm at last: the rings fade while the lines are read (the camera stays on the regulator)
        const c = game.interact(REGULATOR_POI);
        if (c && c.lines.length) return openConversation(c.lines);
      }
      if (look?.kind === 'regulator') look.until = Math.min(look.until, time + 1.2);
      canvas.focus({ preventScroll: true });
    },
  });
  const welcome = $('welcome');
  const intro = $('intro');
  const creator = new Creator({
    get: () => game.appearance,
    preview: (a) => v.setAppearance(a),
    random: () => Math.random(),
    done: (a) => {
      game.setAppearance(a);
      v.setAppearance(a);
      // back behind the explorer
      v.resize(window.innerWidth, window.innerHeight);
      v.resetFollow(game.avatar.heading);
      v.setInsets(0, 0);
      if (firstRun) showIntro();
      else canvas.focus({ preventScroll: true });
    },
  });
  let firstRun = false;
  const showIntro = () => {
    intro.hidden = false;
    $('btn-intro-ok').focus({ preventScroll: true });
    voice.say(UI_LINES.intro, 'narrator');
  };
  $('btn-intro-ok').addEventListener('click', () => {
    intro.hidden = true;
    voice.stop();
    firstRun = false;
    canvas.focus({ preventScroll: true });
  });
  /** keep the explorer visible beside or above the creator card */
  const openCreator = () => {
    creator.show();
    requestAnimationFrame(() => {
      const r = creator.el.getBoundingClientRect();
      const side = r.left > window.innerWidth * 0.35;
      v.setInsets(side ? window.innerWidth - r.left : 0, 0); // on tall screens the view frames the explorer above the card instead
    });
  };
  $('btn-change-explorer').addEventListener('click', () => { closeSettings(); openCreator(); });
  $('btn-show-intro').addEventListener('click', () => { closeSettings(); showIntro(); });
  $('btn-progress').addEventListener('click', openProgress);
  $('btn-progress-close').addEventListener('click', closeProgress);

  // sound: read-aloud and music, both changeable in Settings and saved
  const readAloudBox = $<HTMLInputElement>('opt-read-aloud');
  const musicSlider = $<HTMLInputElement>('opt-music');
  readAloudBox.checked = game.settings.readAloud;
  musicSlider.value = String(Math.round(game.settings.music * 100));
  voice.setEnabled(game.settings.readAloud);
  music.setVolume(game.settings.music);
  readAloudBox.addEventListener('change', () => {
    game.setSound({ readAloud: readAloudBox.checked });
    voice.setEnabled(readAloudBox.checked);
    if (readAloudBox.checked) voice.say(UI_LINES.readAloudOn, 'narrator');
  });
  musicSlider.addEventListener('input', () => {
    const vol = Number(musicSlider.value) / 100;
    music.setVolume(vol);
    if (vol > 0) music.start();
  });
  musicSlider.addEventListener('change', () => game.setSound({ music: Number(musicSlider.value) / 100 }));
  const soundsBox = $<HTMLInputElement>('opt-sounds');
  soundsBox.checked = cues.enabled = game.settings.sounds !== false;
  soundsBox.addEventListener('change', () => {
    cues.enabled = soundsBox.checked;
    game.setSound({ sounds: soundsBox.checked });
    cues.unlock();
    if (soundsBox.checked) cues.play('reward');
  });
  // browsers only allow sound after a tap or key press
  const startSound = () => {
    voice.unlock();
    cues.unlock();
    if (game.settings.music > 0) music.start();
  };
  window.addEventListener('pointerdown', startSound, { once: true });
  window.addEventListener('keydown', startSound, { once: true });
  // grade only picks where the puzzles start; it is never shown anywhere else
  const chooseGrade = (g: GradeChoice) => {
    game.setGrade(g === 'unsure' ? null : g);
    renderGradeOptions($('settings-grade'), 'grade-settings', g, chooseGrade);
  };
  renderGradeOptions($('settings-grade'), 'grade-settings', game.learning.grade ?? 'unsure', chooseGrade);
  if (opened.kind === 'fresh') {
    let picked: GradeChoice = 'unsure';
    renderGradeOptions($('welcome-options'), 'grade-welcome', picked, (g) => { picked = g; });
    welcome.hidden = false;
    firstRun = true;
    $('btn-welcome-go').addEventListener('click', () => {
      welcome.hidden = true;
      chooseGrade(picked);
      startSound();
      openCreator();
    }, { once: true });
  }

  for (const dlg of [settings, journal, welcome, intro, creator.el]) {
    dlg.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = [...dlg.querySelectorAll<HTMLElement>('input, button')];
      const first = f[0]!, last = f[f.length - 1]!;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }

  const nudge = (dir: string) => {
    const { forward } = v.cameraBasis();
    // snap the camera's forward to the nearest grid axis so nudges feel natural
    const fx = Math.abs(forward[0]) > Math.abs(forward[1]) ? Math.sign(forward[0]) : 0;
    const fz = fx === 0 ? Math.sign(forward[1]) : 0;
    const rx = -fz, rz = fx; // right-hand perpendicular on the grid (x east, z north)
    const map: Record<string, [number, number, number]> = {
      forward: [fx, 0, fz], back: [-fx, 0, -fz], right: [rx, 0, rz], left: [-rx, 0, -rz], up: [0, 1, 0], down: [0, -1, 0],
    };
    const d = map[dir];
    if (d) game.moveCursor(...d);
    refreshBuildUi();
  };

  const handleAction = (a: Action) => {
    const modal = !settings.hidden || !progressEl.hidden || !journal.hidden || panel.open || water.open || board.open || encounter.open || !welcome.hidden || !intro.hidden || creator.open;
    if (!modal && !(a === 'interact' && !speech.hidden)) look = null; // reading on through the lines (or a panel's keys) keeps the look
    if (modal && a !== 'escape') return;
    switch (a) {
      case 'toggleBuild': return setBuild(!game.build.active);
      case 'interact': {
        if (!speech.hidden) return showLine(); // E also advances the conversation
        const c = game.interact();
        if (c?.water) water.show();
        else if (c?.board) board.show();
        else if (c && c.lines.length) {
          if (c.target === WHEEL_POI || c.target === WHEEL_TANK) wheelLookPending = true; // see what the lines are about
          if (c.target === REGULATOR_POI || c.target === REGULATOR_FLAP) regulatorLookPending = true;
          openConversation(c.lines, c.challenge, !!c.encounter);
        }
        else if (c?.encounter) encounter.show();
        else if (c?.challenge) panel.show(c.challenge);
        return;
      }
      case 'zoomIn': v.rig.distance = Math.max(CAMERA_LIMITS.minDistance, v.rig.distance - 1); return;
      case 'zoomOut': v.rig.distance = Math.min(CAMERA_LIMITS.maxDistance, v.rig.distance + 1); return;
      case 'escape':
        if (!progressEl.hidden) return closeProgress();
        if (!settings.hidden) return closeSettings();
        if (!journal.hidden) return closeJournal();
        if (!speech.hidden) { queue = []; return showLine(); }
        if (game.build.active) setBuild(false);
        return;
      default:
    }
    if (!game.build.active) return;
    switch (a) {
      case 'cursorForward': return nudge('forward');
      case 'cursorBack': return nudge('back');
      case 'cursorLeft': return nudge('left');
      case 'cursorRight': return nudge('right');
      case 'cursorUp': return nudge('up');
      case 'cursorDown': return nudge('down');
      case 'confirm': return doConfirm();
      case 'toggleTool': return setTool(TOOLS[(TOOLS.indexOf(game.build.tool) + 1) % TOOLS.length]!);
      case 'turn': return doTurn();
      case 'undo': game.undo(); return refreshBuildUi();
      case 'redo': game.redo(); return refreshBuildUi();
      default:
        if (a.startsWith('choose')) kit.choose(Number(a.slice(6)));
    }
  };

  const input = new InputController(canvas, $('joystick'), $('joystick-knob'), {
    onAction: handleAction,
    onOrbit: (dx, dy) => {
      manualCameraAt = performance.now();
      v.rig.yaw -= dx * 0.008;
      v.rig.pitch = Math.min(CAMERA_LIMITS.maxPitch, Math.max(CAMERA_LIMITS.minPitch, v.rig.pitch + dy * 0.006));
    },
    onZoom: (d) => handleAction(d > 0 ? 'zoomOut' : 'zoomIn'),
    canFloat: () => !game.build.active,
    onTap: (x, y) => {
      look = null;
      if (!game.build.active) return;
      const p = v.pick(x, y);
      if (!p) return;
      game.setCursor(game.build.tool === 'place' ? p.placeCell : p.hitCell);
      // copying changes nothing in the world, so a tap on a piece copies it straight away
      if (game.build.tool === 'pick' && p.hitIsBlock) return doConfirm();
      refreshBuildUi();
    },
  });

  buildBtn.addEventListener('click', () => setBuild(!game.build.active));
  $('btn-exit-build').addEventListener('click', () => setBuild(false));
  confirmBtn.addEventListener('click', doConfirm);
  interactBtn.addEventListener('click', () => handleAction('interact'));
  $('btn-speech-next').addEventListener('click', showLine);
  $('btn-speech-skip').addEventListener('click', () => { queue = []; showLine(); });
  $('btn-journal').addEventListener('click', openJournal);
  $('btn-journal-close').addEventListener('click', closeJournal);
  $('btn-settings').addEventListener('click', openSettings);
  $('btn-settings-close').addEventListener('click', closeSettings);
  $('btn-zoom-in').addEventListener('click', () => handleAction('zoomIn'));
  $('btn-zoom-out').addEventListener('click', () => handleAction('zoomOut'));
  $('btn-cam-left').addEventListener('click', () => { v.rig.yaw += Math.PI / 4; manualCameraAt = performance.now(); });
  $('btn-cam-right').addEventListener('click', () => { v.rig.yaw -= Math.PI / 4; manualCameraAt = performance.now(); });
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-nudge]')) b.addEventListener('click', () => nudge(b.dataset.nudge!));
  reduced.addEventListener('change', () => game.setReducedMotion(reduced.checked));

  // ---------------------------------------------------------------- lifecycle
  const resize = () => {
    v.resize(window.innerWidth, window.innerHeight);
    if (game.build.active) refreshBuildUi();
  };
  window.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);
  resize();
  v.resetFollow(game.avatar.heading); // a phone held upright sits a little further back

  let paused = false;
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    $('context-lost').hidden = false;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false;
    $('context-lost').hidden = true;
    v.syncWorld(game.world); // rebuild from authoritative state, not GPU buffers
  });
  document.addEventListener('visibilitychange', () => {
    paused = document.hidden;
    music.suspend(document.hidden);
    cues.suspend(document.hidden);
    if (document.hidden) voice.stop();
    if (document.hidden) void game.persist();
  });
  window.addEventListener('pagehide', () => void game.persist());

  // ---------------------------------------------------------------- loop
  const step = createFixedStep(30, 250);
  const dt = 1 / 30;
  let last = performance.now();
  let time = 0;
  let lastPoi: string | null = null;
  let bumped: string | null = null;
  let musicQuiet = false;
  let shownCarry = -1;
  const carryEl = $('carry-status');
  const carryCountEl = $('carry-count');
  const buildLabelEl = $('build-label');
  // slower devices get a simpler picture rather than a jerky game (test builds keep full quality so screenshots stay comparable)
  const budget = import.meta.env.VITE_TEST_HOOKS === '1' ? null : new FrameBudget();
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const elapsed = now - last;
    last = now;
    if (paused || contextLost) { step.reset(); return; }
    const simpler = budget?.push(elapsed) ?? null;
    if (simpler !== null) v.setQualityLevel(simpler);
    const { ticks } = step.advance(elapsed);
    const blocked = !settings.hidden || !progressEl.hidden || !journal.hidden || panel.open || water.open || board.open || encounter.open || !welcome.hidden || !intro.hidden || creator.open; // reasoning pauses the world
    for (let i = 0; i < ticks; i++) {
      const intent = blocked ? { forward: 0, right: 0 } : input.moveIntent();
      const { forward, right } = v.cameraBasis();
      const mx = forward[0] * intent.forward + right[0] * intent.right;
      const mz = forward[1] * intent.forward + right[1] * intent.right;
      game.tick({ x: mx, z: mz, jump: false }, dt); // no jumping (the explorer steps up one block by itself)
      const turn = input.cameraTurn();
      if (turn) manualCameraAt = now;
      v.rig.yaw -= turn * dt * 2.2;
      // action follow: while walking, the camera swings round behind the explorer by itself, gently
      // (not while walking towards the camera, not while building, and not just after the player turned it)
      const walking = Math.hypot(mx, mz) > 0.2;
      if (walking && !game.build.active && now - manualCameraAt > 1500) {
        const behind = game.avatar.heading + Math.PI;
        const off = Math.atan2(Math.sin(behind - v.rig.yaw), Math.cos(behind - v.rig.yaw));
        if (Math.abs(off) < 2.4) v.rig.yaw += off * Math.min(1, dt * 1.1 * Math.min(1, Math.hypot(mx, mz)));
      }
    }
    const sec = Math.min(0.25, elapsed / 1000);
    time += sec;
    const near = game.nearbyTarget();
    const nearKey = near ? `${near.id}|${near.label}` : null; // the label can change in place (the tank: "Share the water")
    // the Build button shows only where the explorer may build (or while building)
    const buildHidden = !game.build.active && !game.canBuildHere();
    if (buildBtn.hidden !== buildHidden) buildBtn.hidden = buildHidden;
    if (nearKey !== lastPoi) {
      lastPoi = nearKey;
      interactBtn.hidden = !near;
      if (near) $('interact-label').textContent = near.label;
    }
    // walk into the goal and it happens: talk or look (once per approach). Planks are picked up and laid by bumping, in the game itself.
    const goal = game.goal();
    // re-arm once the explorer has walked out of the goal's reach, even if another target is near there
    // (the field mouse stands right beside the regulator, so "nothing near" may never happen on the way out)
    if (bumped !== null) {
      const away = !goal || goal.id !== bumped || Math.hypot(game.avatar.pos[0] - goal.x, game.avatar.pos[2] - goal.z) > goal.reach + 1.2;
      if (away) bumped = null;
    }
    if (near && near.id !== bumped && !blocked && speech.hidden && !game.build.active && goal && near.id === goal.id) {
      bumped = near.id;
      if (game.hasNews(near.id)) handleAction('interact');
    }
    if ((panel.open || water.open || board.open) !== musicQuiet) {
      musicQuiet = panel.open || water.open || board.open;
      music.setQuiet(musicQuiet);
    }
    const buildLabel = game.build.active ? 'Building' : 'Build';
    if (buildLabelEl.textContent !== buildLabel) buildLabelEl.textContent = buildLabel;
    if (game.carried !== shownCarry) {
      shownCarry = game.carried;
      carryEl.hidden = shownCarry === 0;
      carryCountEl.textContent = String(shownCarry);
      carryEl.setAttribute('aria-label', `Carrying ${shownCarry} plank${shownCarry === 1 ? '' : 's'}`);
    }
    refreshObjective();
    let focus: [number, number, number] | null = null;
    let focusRig: { yaw: number; pitch: number; distance: number } | null = null;
    if (look) {
      const moving = Math.hypot(input.moveIntent().forward, input.moveIntent().right) > 0.1;
      if (time > look.until || moving || (blocked && look.kind !== 'regulator') || game.build.active) look = null;
      else if (look.kind === 'walker') {
        // follow it until it has crossed (past the far bank)
        const walker = look.walker;
        const w = game.walkers().find((x) => x.id === walker);
        if (!w || w.z > 20.5) look = null;
        else focus = [w.x, w.y, w.z];
      } else {
        const wf = look.kind === 'regulator' ? regulatorFocus() : wheelFocus();
        focus = wf.at;
        focusRig = wf.rig;
      }
    }
    const route = game.guideRoute();
    const news = new Set<string>();
    for (const n of STORY.npcs) if (game.hasNews(n.id)) news.add(n.id);
    for (const p of STORY.inspectables) if (game.hasNews(p.id)) news.add(p.id);
    const pos = game.avatar.pos;
    const intent = input.moveIntent();
    const preview = game.build.active ? game.previewCursor() : { valid: false };
    v.render({
      avatarPos: pos,
      heading: game.avatar.heading,
      moving: Math.hypot(intent.forward, intent.right) > 0.1,
      onGround: game.avatar.onGround,
      groundBelow: groundBelow(game, pos),
      time,
      reducedMotion: game.settings.reducedMotion,
      build: {
        active: game.build.active, cursor: game.build.cursor, tool: game.build.tool, valid: preview.valid,
        material: game.build.material, shape: game.build.shape, color: game.build.color, rotation: game.build.rotation,
      },
      news,
      showPlan: game.bridgeStage() === 'plan' || game.bridgeStage() === 'build',
      guide: goal && !celebratingCrossing() ? [goal.x, goal.z] : null,
      guideAim: route?.aim ?? null,
      guidePath: route?.path ?? null,
      carried: game.carried,
      stack: game.stackCount(),
      rope: game.railActive(),
      portrait: creator.open,
      talking: !speech.hidden,
      crossingOpen: game.crossingOpen(),
      walkers: [...game.walkers(), ...game.companionViews()],
      focus,
      focusRig,
      npcs: game.npcPlaces(),
      wheel: game.wheelView(),
      station: game.stationView(),
      orchard: game.orchardView(),
      grass: game.grassView(),
      fields: game.fieldsView(),
      // it thumps on its own, except while the explorer is choosing a move or answering (then once per turn)
      regulator: { ...game.regulatorView(), periodic: !encounter.open && !drawing, thumpAt },
    }, sec);
    // each thump the regulator shows is heard too, softer with distance and as it calms (D71)
    const pulses = v.regulatorState().pulses;
    if (pulses > heardPulses) {
      const reg = game.regulatorView();
      const near = Math.max(0, 1 - Math.hypot(pos[0] - REGULATOR_SITE.x, pos[2] - REGULATOR_SITE.z) / 30);
      if (near > 0 && !reg.calm) cues.play('thump', (0.35 + 0.65 * reg.strength) * near);
    }
    heardPulses = pulses;
  };

  refreshObjective();
  $('loading').hidden = true;
  hud.hidden = false;
  requestAnimationFrame((t) => { last = t; frame(t); });
  if (!welcome.hidden) welcome.querySelector<HTMLInputElement>('input:checked')?.focus({ preventScroll: true });

  if (import.meta.env.VITE_TEST_HOOKS === '1') {
    (window as unknown as { __nw: unknown }).__nw = {
      ready: true,
      snapshot: () => ({
        avatar: [...game.avatar.pos],
        onGround: game.avatar.onGround,
        revision: game.world.revision,
        cleared: [...(game.world.cleared ?? [])],
        edits: [...game.world.edits].map(([k, e]) => (e.shape === 'cube' && e.color === null && e.rotation === 0 ? { cell: k, material: e.material } : { cell: k, material: e.material, shape: e.shape, color: e.color, rotation: e.rotation })),
        kit: { tab: kit.openList, undo: game.canUndo(), redo: game.canRedo(), pieces: v.blockStats() },
        saveStatus: game.saveStatus,
        story: game.story,
        learning: game.learning,
        project: game.projectProgress(),
        appearance: game.appearance,
        settings: game.settings,
        guide: v.guideState(),
        goal: game.goal(),
        carried: game.carried,
        stack: game.stackCount(),
        rail: game.railActive(),
        progress: game.progress,
        crossingOpen: game.crossingOpen(),
        walkers: game.walkers(),
        cues: cues.played.map((c) => c.cue),
        companion: game.companionViews()[0] ?? null,
        companionHome: game.companionHome(),
        look: look?.kind ?? null,
        activeQuest: game.activeQuestId(),
        npcs: game.npcPlaces(),
        wheel: { ...game.wheelView(), drawn: v.wheelState(), stage: game.wheelStage(), ready: game.waterReady() },
        gates: [...game.gates],
        regulator: { ...game.regulatorView(), drawn: v.regulatorState() },
        station: { ...game.stationView(), drawn: v.stationState() },
        orchard: { ...game.orchardView(), drawn: v.orchardState() },
        grass: { ...game.grassView(), drawn: v.grassState() },
        fields: { ...game.fieldsView(), drawn: v.fieldsState() },
        encounter: game.encounterView(),
        encounterPanel: encounter.open ? {
          say: $('encounter-say').textContent,
          moves: [...document.querySelectorAll<HTMLElement>('#encounter-moves .move')].filter(() => !$('encounter-moves').hidden).map((b) => ({ move: b.dataset.move, checked: b.getAttribute('aria-checked') === 'true', refused: b.dataset.refused === 'true' })),
          go: !$('btn-encounter-go').hidden, done: !$('btn-encounter-done').hidden,
        } : null,
        drawing,
        boardPanel: board.open ? {
          feedback: $('board-feedback').textContent, helpOffered: !$('btn-board-help').hidden,
          cups: [...document.querySelectorAll('#board-bells .bell')].map((b) => b.getAttribute('aria-pressed') === 'true'),
        } : null,
        waterPanel: water.open ? {
          left: $('water-left').textContent, feedback: $('water-feedback').textContent, dealOffered: !$('btn-water-deal').hidden,
          counts: [...document.querySelectorAll('#water-gates output')].map((o) => Number(o.textContent)),
        } : null,
        interactLabel: interactBtn.hidden ? null : $('interact-label').textContent,
        challengeTitle: panel.open ? $('challenge-title').textContent : null,
        reward: rewardEl.hidden ? null : $('reward').textContent?.replace(/\s+/g, ' ').trim(),
        objectiveTitle: objectiveTitleEl.textContent,
        route: (() => { const r = game.guideRoute(); return r ? { length: r.path.length, aim: r.aim, end: r.path.at(-1) ?? null } : null; })(),
        musicPlaying: music.isPlaying,
        voice: { available: voice.available, loadedSeconds: voice.loadedSeconds, played: voice.played.map((p) => ({ ...p })) },
        build: { ...game.build, cursor: game.build.cursor ? [...game.build.cursor] : null },
        yaw: v.rig.yaw,
      }),
      projectCell: (c: Vec3i) => v.projectCell(c),
      distinctColors: () => v.distinctColors(),
      /** draw calls and triangles in the last frame (for checking the cost of the larger world) */
      census: () => v.census(),
      renderInfo: () => ({ ...v.renderer.info.render, geometries: v.renderer.info.memory.geometries, programs: v.renderer.info.programs?.length ?? 0 }),
      flush: () => game.flush(),
      /** the open question's exact answer, one string per box (tests answer whatever grade's question is asked) */
      answer: () => game.challengeView()?.variant.answer.map((a) => (a.den === 1n ? a.num.toString() : `${a.num}/${a.den}`)) ?? null,
      /** the open question's grade and skill */
      question: () => { const v = game.challengeView()?.variant; return v ? { grade: v.grade, skill: v.skillId, standard: v.standard } : null; },
      /** test only: try a world edit with the game's own rules (shows the finished deck refuses changes) */
      tryEdit: (cmd: { type: 'remove'; cell: Vec3i } | { type: 'place'; cell: Vec3i; material: string }) => {
        const r = game.tryEditForTest(cmd);
        return r.kind === 'rejected' ? r.reason : r.kind;
      },
      /** test setup only: the bridge quest played through with the game's own rules (its own tests play it by hand) */
      finishBridge: () => game.finishBridgeForTest(),
      /** test setup only: the water wheel quest played through with the game's own rules (after finishBridge) */
      finishWheel: () => game.finishWheelForTest(),
      /** test setup only: the regulator calmed with the game's own rules and its calm heard (after finishWheel) */
      finishRegulator: () => game.finishRegulatorForTest(),
      /** test setup only: the moss carrier freed and at home in a nook on the meadow (after finishRegulator) */
      finishMoss: () => game.finishMossForTest(),
      finishChapterOne: () => game.finishChapterOneForTest(),
      finishNotes: () => game.finishNotesForTest(),
      finishOrchestra: () => game.finishOrchestraForTest(),
      finishPost: () => game.finishPostForTest(),
      finishRecord: () => game.finishRecordForTest(),
      finishOrchard: () => game.finishOrchardForTest(),
      finishBeds: () => game.finishBedsForTest(),
      finishSurge: () => game.finishSurgeForTest(),
      finishFair: () => game.finishFairForTest(),
      finishPath: () => game.finishPathForTest(),
      finishRoots: () => game.finishRootsForTest(),
      finishMarkers: () => game.finishMarkersForTest(),
      finishRidge: () => game.finishRidgeForTest(),
      finishBarn: () => game.finishBarnForTest(),
      finishFlumes: () => game.finishFlumesForTest(),
      finishHum: () => game.finishHumForTest(),
      finishStone: () => game.finishStoneForTest(),
      /** test setup only: stand the avatar at a spot (walking itself is covered by its own test) */
      placeAvatar: (x: number, z: number) => game.placeAvatarForTest(x, z),
      /** test setup only: turn the camera so "forward" is a known compass direction (and optionally tilt and pull back) */
      setCameraYaw: (yaw: number, pitch?: number, distance?: number) => {
        v.rig.yaw = yaw;
        if (pitch !== undefined) v.rig.pitch = pitch;
        if (distance !== undefined) v.rig.distance = distance;
      },
    };
  }
}

function groundBelow(game: Game, pos: readonly [number, number, number]): number {
  const x = Math.floor(pos[0]), z = Math.floor(pos[2]);
  for (let y = Math.floor(pos[1] + 0.01) - 1; y >= -1; y--) if (game.moveWorld.isSolid([x, y, z])) return y + 1;
  return 0;
}

boot().catch((e: unknown) => {
  console.error(e);
  showFallback('Something went wrong while starting. Reloading the page usually helps.');
});
