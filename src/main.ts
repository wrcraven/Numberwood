/**
 * Bootstrap: capability check → open local save → game controller → view →
 * input/HUD → fixed-step loop. Exposes a read-only test hook only in test builds.
 */
import { createFixedStep } from './app/loop.ts';
import { Game, type SaveStatus } from './app/game.ts';
import { BASIC_MATERIAL_IDS, MATERIALS } from './content/materials.ts';
import { WOODLAND } from './content/woodland.ts';
import { STORY } from './content/story.ts';
import { CHALLENGE_CONTEXTS } from './content/challenges.ts';
import { BRIDGE_PROJECT, PROJECTS } from './content/projects.ts';
import { projectCellInColumn } from './domain/world/project.ts';
import { groundHeight } from './domain/world/region.ts';
import type { Vec3i } from './domain/world/grid.ts';
import { InputController, type Action } from './input/input.ts';
import { openIndexedDbBackend } from './persistence/indexedDbBackend.ts';
import { DEFAULT_SOUND, MemoryBackend, SaveStore, type OpenResult, type SaveBackend } from './persistence/save.ts';
import { REJECT_TEXT } from './domain/world/state.ts';
import type { Line } from './domain/narrative/story.ts';
import { CAMERA_LIMITS, WorldView } from './render/view.ts';
import { ChallengePanel, renderGradeOptions, type GradeChoice } from './ui/challengePanel.ts';
import { Creator } from './ui/creator.ts';
import { makeMovable, watchViewport } from './ui/movable.ts';
import { ExplainerView } from './ui/explainerView.ts';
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
    store = new SaveStore(await openBackend(), { region: WOODLAND, placeableMaterials: BASIC_MATERIAL_IDS, story: STORY, challenges: CHALLENGE_CONTEXTS, projects: PROJECTS });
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

  const saveEl = $('save-status');
  let view: WorldView | null = null;
  const voice = new ReadAloud();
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
  v.syncWorld(game.world);

  // ---------------------------------------------------------------- HUD wiring
  const hud = $('hud');
  // every box can be dragged out of the way (grip bar or title; arrow keys on the grip)
  const MOVABLE: readonly (readonly [string, string])[] = [
    ['objective', 'goal'], ['speech', 'talking'], ['build-panel', 'building'], ['journal', 'journal'], ['challenge', 'question'],
    ['creator', 'explorer'], ['intro', 'tips'], ['welcome', 'welcome'], ['settings', 'settings'],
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
  const materialsEl = $('materials');
  const toolPlace = $('tool-place');
  const toolRemove = $('tool-remove');
  const reduced = $<HTMLInputElement>('opt-reduced-motion');
  reduced.checked = game.settings.reducedMotion;

  for (const [i, m] of MATERIALS.filter((d) => d.basic).entries()) {
    const b = document.createElement('button');
    b.className = 'chip';
    b.setAttribute('role', 'radio');
    b.dataset.material = m.id;
    b.innerHTML = `<span class="swatch" style="background:#${m.color.toString(16).padStart(6, '0')}"></span>${m.label}<span class="sr-only"> (key ${i + 1})</span>`;
    b.addEventListener('click', () => selectMaterial(m.id));
    materialsEl.append(b);
  }
  const selectMaterial = (id: string) => {
    game.build.material = id;
    if (game.build.tool !== 'place') setTool('place');
    refreshBuildUi();
  };
  const setTool = (t: 'place' | 'remove') => {
    game.build.tool = t;
    if (game.build.mode === 'project') {
      // stay on the same outline spot
    } else if (t === 'remove') {
      // point at the top block in this column, if any
      const c = game.build.cursor;
      if (c && c[1] > 0) game.setCursor([c[0], game.surfaceY(c[0], c[2]) - 1, c[2]]);
    } else {
      const c = game.build.cursor;
      if (c) game.setCursor([c[0], game.surfaceY(c[0], c[2]), c[2]]);
    }
    refreshBuildUi();
  };
  const refreshBuildUi = () => {
    for (const b of materialsEl.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-checked', String(b.dataset.material === game.build.material));
    toolPlace.setAttribute('aria-checked', String(game.build.tool === 'place'));
    toolRemove.setAttribute('aria-checked', String(game.build.tool === 'remove'));
    const project = game.build.mode === 'project';
    confirmBtn.textContent = game.build.tool === 'place' ? (project ? 'Place plank' : 'Place here') : (project ? 'Lift plank out' : 'Remove this');
    const c = game.build.cursor;
    const p = game.previewCursor();
    confirmBtn.setAttribute('aria-disabled', String(!p.valid));
    targetEl.dataset.valid = String(p.valid);
    materialsEl.hidden = project;
    $('project-info').hidden = !project;
    $('btn-next-spot').hidden = !project;
    if (project) {
      const prog = game.projectProgress();
      $('project-progress-text').textContent = `Deck repair: ${prog.placed} of ${prog.total} planks placed`;
      $<HTMLProgressElement>('project-progress').value = prog.placed;
      $<HTMLProgressElement>('project-progress').max = prog.total;
      $('btn-next-spot').setAttribute('aria-disabled', String(prog.complete));
      const slot = game.projectCellAt(c);
      const where = slot ? `Outline spot ${slot.index + 1}` : 'Off the outline';
      if (prog.complete && game.build.tool === 'place') {
        targetEl.dataset.valid = 'true';
        targetEl.textContent = 'Every spot has a plank. Go and tell the inventor!';
      } else targetEl.textContent = !c ? 'Tap a spot on the outline.' : p.valid ? `${where}: ready.` : `${where}: ${p.reason ? REJECT_TEXT[p.reason] : 'Choose a spot.'}`;
    } else if (!c) targetEl.textContent = 'Tap a spot on your plot.';
    else {
      const where = `Spot ${c[0] - 2}, ${c[2] - 1}, layer ${c[1] - 1}`; // child-friendly coordinates relative to the plot corner
      targetEl.textContent = p.valid ? `${where}: ready.` : `${where}: ${p.reason ? REJECT_TEXT[p.reason] : 'Choose a spot.'}`;
    }
    document.body.style.setProperty('--build-panel-h', `${buildPanel.offsetHeight + 16}px`);
    updateInsets();
  };
  const updateInsets = () => {
    if (!game.build.active) return v.setInsets(0, 0);
    const r = buildPanel.getBoundingClientRect();
    const column = r.height > window.innerHeight * 0.6 && r.left > window.innerWidth * 0.4;
    v.setInsets(column ? window.innerWidth - r.left : 0, column ? 0 : window.innerHeight - r.top);
  };
  const setBuild = (on: boolean) => {
    game.setBuildActive(on);
    buildPanel.hidden = !on;
    document.body.classList.toggle('building', on);
    buildBtn.setAttribute('aria-pressed', String(on));
    if (!on) updateInsets();
    if (on) {
      speech.hidden = true;
      refreshBuildUi();
      say(game.build.mode === 'project'
        ? 'Deck repair: put a plank on each dashed spot over the gap.'
        : 'Build mode: choose a material, pick a spot on your plot, then press Place.');
    }
  };
  const doConfirm = () => {
    const r = game.confirmBuild();
    if (r?.kind === 'applied' && game.build.tool === 'remove' && game.build.mode === 'plot') {
      const c = game.build.cursor!;
      if (c[1] > groundHeight(WOODLAND, c[0], c[2])) game.setCursor([c[0], c[1] - 1, c[2]]);
    }
    refreshBuildUi();
  };
  // Conversations: one line at a time, Next to continue, Skip to close. Always skippable.
  let queue: Line[] = [];
  let challengeAfterSpeech: string | null = null;
  const speakerName = (id: string | null) => (id ? (STORY.npcs.find((n) => n.id === id)?.roleLabel ?? '') : '');
  const showLine = () => {
    const l = queue.shift();
    if (!l) {
      speech.hidden = true;
      voice.stop();
      const ask = challengeAfterSpeech;
      challengeAfterSpeech = null;
      if (ask && panel.show(ask)) return;
      canvas.focus({ preventScroll: true });
      return;
    }
    $('speech-speaker').textContent = speakerName(l.speaker);
    $('speech-text').textContent = l.text;
    voice.say(l.text, l.speaker ?? 'narrator');
    $('btn-speech-next').textContent = queue.length ? 'Next' : 'Close';
    $('btn-speech-skip').hidden = queue.length === 0;
    speech.hidden = false;
    $('btn-speech-next').focus({ preventScroll: true });
  };
  const openConversation = (lines: readonly Line[], challenge: string | null = null) => {
    queue = [...lines];
    challengeAfterSpeech = challenge;
    showLine();
    refreshObjective();
  };
  const objectiveEl = $('objective-text');
  const refreshObjective = () => {
    const text = game.objective();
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
      canvas.focus({ preventScroll: true });
    },
    onApplied: () => {
      refreshObjective();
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
      v.rig.yaw = game.avatar.heading + Math.PI;
      v.rig.pitch = 0.55;
      v.rig.distance = window.innerWidth < window.innerHeight ? 11 : 8.5;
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
  // browsers only allow sound after a tap or key press
  const startSound = () => {
    voice.unlock();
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
    const modal = !settings.hidden || !journal.hidden || panel.open || !welcome.hidden || !intro.hidden || creator.open;
    if (modal && a !== 'escape') return;
    switch (a) {
      case 'toggleBuild': return setBuild(!game.build.active);
      case 'interact': {
        if (!speech.hidden) return showLine(); // E also advances the conversation
        const c = game.interact();
        if (c && c.lines.length) openConversation(c.lines, c.challenge);
        else if (c?.challenge) panel.show(c.challenge);
        return;
      }
      case 'zoomIn': v.rig.distance = Math.max(CAMERA_LIMITS.minDistance, v.rig.distance - 1); return;
      case 'zoomOut': v.rig.distance = Math.min(CAMERA_LIMITS.maxDistance, v.rig.distance + 1); return;
      case 'escape':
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
      case 'toggleTool': return setTool(game.build.tool === 'place' ? 'remove' : 'place');
      case 'material1': case 'material2': case 'material3': case 'material4': {
        const basic = MATERIALS.filter((m) => m.basic);
        const m = basic[Number(a.slice(-1)) - 1];
        if (m) selectMaterial(m.id);
        return;
      }
      default:
    }
  };

  const input = new InputController(canvas, $('joystick'), $('joystick-knob'), {
    onAction: handleAction,
    onOrbit: (dx, dy) => {
      v.rig.yaw -= dx * 0.008;
      v.rig.pitch = Math.min(CAMERA_LIMITS.maxPitch, Math.max(CAMERA_LIMITS.minPitch, v.rig.pitch + dy * 0.006));
    },
    onZoom: (d) => handleAction(d > 0 ? 'zoomOut' : 'zoomIn'),
    onTap: (x, y) => {
      if (!game.build.active) return;
      const p = v.pick(x, y);
      if (!p) return;
      // on the gap, a tap anywhere in an outline column means that outline spot
      const slot = game.build.mode === 'project' ? (game.projectCellAt(p.planCell ?? null) ?? projectCellInColumn(BRIDGE_PROJECT, p.hitCell[0], p.hitCell[2]) ?? projectCellInColumn(BRIDGE_PROJECT, p.placeCell[0], p.placeCell[2])) : null;
      game.setCursor(slot ? slot.cell : game.build.tool === 'place' ? p.placeCell : p.hitCell);
      refreshBuildUi();
    },
  });

  buildBtn.addEventListener('click', () => setBuild(!game.build.active));
  $('btn-exit-build').addEventListener('click', () => setBuild(false));
  $('btn-next-spot').addEventListener('click', () => { game.jumpToNextProjectCell(); refreshBuildUi(); });
  confirmBtn.addEventListener('click', doConfirm);
  toolPlace.addEventListener('click', () => setTool('place'));
  toolRemove.addEventListener('click', () => setTool('remove'));
  $('btn-jump').addEventListener('click', () => input.queueJump());
  interactBtn.addEventListener('click', () => handleAction('interact'));
  $('btn-speech-next').addEventListener('click', showLine);
  $('btn-speech-skip').addEventListener('click', () => { queue = []; showLine(); });
  $('btn-journal').addEventListener('click', openJournal);
  $('btn-journal-close').addEventListener('click', closeJournal);
  $('btn-settings').addEventListener('click', openSettings);
  $('btn-settings-close').addEventListener('click', closeSettings);
  $('btn-zoom-in').addEventListener('click', () => handleAction('zoomIn'));
  $('btn-zoom-out').addEventListener('click', () => handleAction('zoomOut'));
  $('btn-cam-left').addEventListener('click', () => { v.rig.yaw += Math.PI / 4; });
  $('btn-cam-right').addEventListener('click', () => { v.rig.yaw -= Math.PI / 4; });
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-nudge]')) b.addEventListener('click', () => nudge(b.dataset.nudge!));
  reduced.addEventListener('change', () => game.setReducedMotion(reduced.checked));

  // ---------------------------------------------------------------- lifecycle
  const resize = () => {
    v.resize(window.innerWidth, window.innerHeight);
    if (game.build.active) refreshBuildUi();
  };
  if (window.innerWidth < window.innerHeight) v.rig.distance = 11; // narrow portrait view needs more pull-back
  window.addEventListener('resize', resize);
  window.visualViewport?.addEventListener('resize', resize);
  resize();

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
  const buildLabelEl = $('build-label');
  const frame = (now: number) => {
    requestAnimationFrame(frame);
    const elapsed = now - last;
    last = now;
    if (paused || contextLost) { step.reset(); return; }
    const { ticks } = step.advance(elapsed);
    const blocked = !settings.hidden || !journal.hidden || panel.open || !welcome.hidden || !intro.hidden || creator.open; // reasoning pauses the world
    for (let i = 0; i < ticks; i++) {
      const intent = blocked ? { forward: 0, right: 0 } : input.moveIntent();
      const { forward, right } = v.cameraBasis();
      const mx = forward[0] * intent.forward + right[0] * intent.right;
      const mz = forward[1] * intent.forward + right[1] * intent.right;
      game.tick({ x: mx, z: mz, jump: !blocked && input.consumeJump() }, dt);
      v.rig.yaw -= input.cameraTurn() * dt * 2.2;
    }
    const sec = Math.min(0.25, elapsed / 1000);
    time += sec;
    const near = game.nearbyTarget();
    if ((near?.id ?? null) !== lastPoi) {
      lastPoi = near?.id ?? null;
      interactBtn.hidden = !near;
      if (near) $('interact-label').textContent = near.label;
    }
    // walk into the goal and it happens: talk, look or open the deck repair (once per approach)
    const goal = game.goal();
    if (!near) bumped = null; // re-arm once the explorer walks away
    if (near && near.id !== bumped && !blocked && speech.hidden && !game.build.active && goal && near.id === goal.id) {
      bumped = near.id;
      if (game.suggestedBuildMode() === 'project' && !game.projectProgress().complete) setBuild(true);
      else if (game.hasNews(near.id)) handleAction('interact');
    }
    if (panel.open !== musicQuiet) {
      musicQuiet = panel.open;
      music.setQuiet(musicQuiet);
    }
    const buildLabel = game.build.active ? 'Building' : game.suggestedBuildMode() === 'project' ? 'Build deck' : 'Build';
    if (buildLabelEl.textContent !== buildLabel) buildLabelEl.textContent = buildLabel;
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
      build: { active: game.build.active, cursor: game.build.cursor, tool: game.build.tool, valid: preview.valid, material: game.build.material },
      news,
      showPlan: game.bridgeStage() === 'plan' || game.bridgeStage() === 'build',
      guide: goal && !game.projectProgress().complete ? [goal.x, goal.z] : null,
      portrait: creator.open,
    }, sec);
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
        edits: [...game.world.edits].map(([k, e]) => ({ cell: k, material: e.material })),
        saveStatus: game.saveStatus,
        story: game.story,
        learning: game.learning,
        project: game.projectProgress(),
        appearance: game.appearance,
        settings: game.settings,
        guide: v.guideState(),
        goal: game.goal(),
        musicPlaying: music.isPlaying,
        voice: { available: voice.available, loadedSeconds: voice.loadedSeconds, played: voice.played.map((p) => ({ ...p })) },
        build: { ...game.build, cursor: game.build.cursor ? [...game.build.cursor] : null },
        yaw: v.rig.yaw,
      }),
      projectCell: (c: Vec3i) => v.projectCell(c),
      distinctColors: () => v.distinctColors(),
      flush: () => game.flush(),
      /** test setup only: stand the avatar at a spot (walking itself is covered by its own test) */
      placeAvatar: (x: number, z: number) => game.placeAvatarForTest(x, z),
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
