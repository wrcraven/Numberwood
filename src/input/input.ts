/**
 * Input mapping: keyboard, on-screen joystick and canvas drag/tap. Produces
 * intents; never touches game state directly. Clears everything on blur.
 */
export type Action =
  | 'forward' | 'back' | 'left' | 'right' | 'jump' | 'interact' | 'toggleBuild'
  | 'camLeft' | 'camRight' | 'zoomIn' | 'zoomOut'
  | 'cursorForward' | 'cursorBack' | 'cursorLeft' | 'cursorRight' | 'cursorUp' | 'cursorDown'
  | 'confirm' | 'toggleTool' | 'escape' | 'turn' | 'undo' | 'redo'
  | 'choose1' | 'choose2' | 'choose3' | 'choose4' | 'choose5' | 'choose6' | 'choose7' | 'choose8' | 'choose9';

export const KEY_MAP: Readonly<Record<string, Action>> = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'jump', KeyE: 'interact', KeyB: 'toggleBuild',
  KeyZ: 'camLeft', KeyC: 'camRight', Minus: 'zoomOut', Equal: 'zoomIn',
  KeyI: 'cursorForward', KeyK: 'cursorBack', KeyJ: 'cursorLeft', KeyL: 'cursorRight', KeyO: 'cursorUp', KeyU: 'cursorDown',
  Enter: 'confirm', KeyT: 'toggleTool', Escape: 'escape', KeyR: 'turn',
  Digit1: 'choose1', Digit2: 'choose2', Digit3: 'choose3', Digit4: 'choose4', Digit5: 'choose5',
  Digit6: 'choose6', Digit7: 'choose7', Digit8: 'choose8', Digit9: 'choose9',
};

const HELD: ReadonlySet<Action> = new Set(['forward', 'back', 'left', 'right', 'camLeft', 'camRight']);

export interface InputCallbacks {
  onAction(a: Action): void;
  onOrbit(dx: number, dy: number): void;
  onZoom(delta: number): void;
  onTap(clientX: number, clientY: number): void;
  /** may a touch on the open world bring the joystick to the finger? (walking, not building) */
  canFloat(): boolean;
}

export class InputController {
  private readonly held = new Set<Action>();
  private jumpQueued = false;
  private joy = { x: 0, y: 0, pointer: -1 };
  private drag = { pointer: -1, startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false };
  private readonly cleanup: (() => void)[] = [];
  private readonly joystick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly cb: InputCallbacks;

  constructor(canvas: HTMLCanvasElement, joystick: HTMLElement, knob: HTMLElement, cb: InputCallbacks) {
    this.joystick = joystick;
    this.knob = knob;
    this.cb = cb;
    const on = <K extends keyof WindowEventMap>(t: Window, type: K, fn: (e: WindowEventMap[K]) => void) => {
      t.addEventListener(type, fn as EventListener);
      this.cleanup.push(() => t.removeEventListener(type, fn as EventListener));
    };
    const onEl = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
      el.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => el.removeEventListener(type, fn as EventListener));
    };

    on(window, 'keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      // Ctrl/Cmd+Z undoes, Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z redoes; every other shortcut belongs to the browser
      if (e.ctrlKey || e.metaKey || e.altKey) {
        if (!e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
          e.preventDefault();
          if (!e.repeat) this.cb.onAction(e.code === 'KeyY' || e.shiftKey ? 'redo' : 'undo');
        }
        return;
      }
      const action = KEY_MAP[e.code];
      if (!action) return;
      // a focused button handles its own Enter/Space activation, except the builder's kit:
      // there Space chooses the focused piece, material or colour and Enter builds (like submitting a form)
      if (t && t.tagName === 'BUTTON' && (action === 'confirm' || action === 'jump')) {
        const kitChoice = action === 'confirm' && t.getAttribute('role') === 'radio' && !!t.closest('[data-enter-confirms]');
        if (!kitChoice) return;
      }
      e.preventDefault();
      if (HELD.has(action)) this.held.add(action);
      if (e.repeat && !HELD.has(action) && !action.startsWith('cursor')) return;
      if (action === 'jump') this.jumpQueued = true;
      this.cb.onAction(action);
    });
    on(window, 'keyup', (e) => {
      const action = KEY_MAP[e.code];
      if (action) this.held.delete(action);
    });
    on(window, 'blur', () => this.clear());
    const vis = () => { if (document.hidden) this.clear(); };
    document.addEventListener('visibilitychange', vis);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', vis));

    // joystick
    onEl(joystick, 'pointerdown', (e) => {
      e.preventDefault();
      this.joy.pointer = e.pointerId;
      joystick.setPointerCapture(e.pointerId);
      this.updateJoy(e);
    });
    onEl(joystick, 'pointermove', (e) => { if (e.pointerId === this.joy.pointer) this.updateJoy(e); });
    const endJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joy.pointer) return;
      this.resetJoy();
    };
    onEl(joystick, 'pointerup', endJoy);
    onEl(joystick, 'pointercancel', endJoy);
    onEl(joystick, 'lostpointercapture', endJoy);

    // canvas: a touch while walking brings the joystick under the finger (it follows wherever the
    // player touches); otherwise a drag orbits (a second finger, or the mouse) and a short tap picks
    onEl(canvas, 'pointerdown', (e) => {
      if (e.pointerType !== 'mouse' && this.joy.pointer === -1 && this.cb.canFloat()) {
        e.preventDefault();
        this.floatJoy(e.clientX, e.clientY);
        this.joy.pointer = e.pointerId;
        canvas.setPointerCapture(e.pointerId);
        this.updateJoy(e);
        return;
      }
      if (this.drag.pointer !== -1) return;
      this.drag = { pointer: e.pointerId, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    onEl(canvas, 'pointermove', (e) => {
      if (e.pointerId === this.joy.pointer) return this.updateJoy(e);
      const d = this.drag;
      if (e.pointerId !== d.pointer) return;
      if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 8) d.moved = true;
      if (d.moved) this.cb.onOrbit(e.clientX - d.lastX, e.clientY - d.lastY);
      d.lastX = e.clientX;
      d.lastY = e.clientY;
    });
    const endDrag = (e: PointerEvent, cancelled: boolean) => {
      if (e.pointerId === this.joy.pointer) return this.resetJoy();
      const d = this.drag;
      if (e.pointerId !== d.pointer) return;
      if (!d.moved && !cancelled) this.cb.onTap(e.clientX, e.clientY);
      this.drag.pointer = -1;
    };
    onEl(canvas, 'pointerup', (e) => endDrag(e, false));
    onEl(canvas, 'pointercancel', (e) => endDrag(e, true));
    onEl(canvas, 'lostpointercapture', (e) => {
      if (e.pointerId === this.joy.pointer) this.resetJoy();
      if (e.pointerId === this.drag.pointer) this.drag.pointer = -1;
    });
    onEl(canvas, 'wheel', (e) => {
      e.preventDefault();
      this.cb.onZoom(Math.sign(e.deltaY));
    }, { passive: false });
    onEl(canvas, 'contextmenu', (e) => e.preventDefault());
  }

  /** Move the joystick so its centre sits under the finger. */
  private floatJoy(clientX: number, clientY: number): void {
    const host = (this.joystick.offsetParent as HTMLElement | null) ?? document.body;
    const h = host.getBoundingClientRect();
    const r = this.joystick.getBoundingClientRect();
    const half = r.width / 2 || 66;
    const st = this.joystick.style;
    st.left = `${clientX - h.left - half}px`;
    st.top = `${clientY - h.top - half}px`;
    st.right = 'auto';
    st.bottom = 'auto';
    this.joystick.classList.add('floating');
  }

  /** Let go: the knob centres and the joystick goes back to its resting place. */
  private resetJoy(): void {
    this.joy = { x: 0, y: 0, pointer: -1 };
    this.knob.style.transform = 'translate(-50%, -50%)';
    const st = this.joystick.style;
    st.left = st.top = st.right = st.bottom = '';
    this.joystick.classList.remove('floating');
  }

  private updateJoy(e: PointerEvent): void {
    const r = this.joystick.getBoundingClientRect();
    const radius = r.width / 2;
    let dx = (e.clientX - (r.left + radius)) / radius;
    let dy = (e.clientY - (r.top + radius)) / radius;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    const dead = 0.15;
    const mag = Math.min(1, Math.hypot(dx, dy));
    const scale = mag < dead ? 0 : (mag - dead) / (1 - dead) / (mag || 1);
    this.joy.x = dx * scale;
    this.joy.y = -dy * scale;
    this.knob.style.transform = `translate(calc(-50% + ${dx * radius * 0.6}px), calc(-50% + ${dy * radius * 0.6}px))`;
  }

  /** forward/right intent in [-1, 1] */
  moveIntent(): { forward: number; right: number } {
    const f = (this.held.has('forward') ? 1 : 0) - (this.held.has('back') ? 1 : 0) + this.joy.y;
    const r = (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0) + this.joy.x;
    return { forward: Math.max(-1, Math.min(1, f)), right: Math.max(-1, Math.min(1, r)) };
  }

  cameraTurn(): number {
    return (this.held.has('camRight') ? 1 : 0) - (this.held.has('camLeft') ? 1 : 0);
  }

  queueJump(): void {
    this.jumpQueued = true;
  }

  consumeJump(): boolean {
    const j = this.jumpQueued;
    this.jumpQueued = false;
    return j;
  }

  clear(): void {
    this.held.clear();
    this.jumpQueued = false;
    this.resetJoy();
    this.drag.pointer = -1;
  }

  dispose(): void {
    this.cleanup.forEach((f) => f());
  }
}
