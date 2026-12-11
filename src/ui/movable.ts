/**
 * Every dialog box can be moved out of the way, so it never hides something
 * the child needs to see. Drag the grip bar (or the box's title) with a
 * finger, mouse or pen. Keyboard: focus the grip and use the arrow keys
 * (Shift for bigger steps); Home or a double-tap puts the box back.
 * Offsets use the CSS `translate` property, so they add to each box's own
 * layout (centring transforms keep working). A box always stays reachable:
 * its grip can never leave the screen.
 */

const STEP = 24;
const KEEP = 72; // px of the box that must stay on screen sideways
const movables = new Set<HTMLElement>();

interface Offset {
  x: number;
  y: number;
}

function offsetOf(card: HTMLElement): Offset {
  return { x: Number(card.dataset.dx ?? 0), y: Number(card.dataset.dy ?? 0) };
}

/** Apply an offset, then nudge it back so the grip stays on screen. Hidden boxes keep the offset as is. */
export function moveTo(card: HTMLElement, x: number, y: number): void {
  const set = (ox: number, oy: number) => {
    card.style.translate = ox === 0 && oy === 0 ? '' : `${Math.round(ox)}px ${Math.round(oy)}px`;
    card.dataset.dx = String(Math.round(ox));
    card.dataset.dy = String(Math.round(oy));
  };
  set(x, y);
  if (card.hidden) return;
  const r = card.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return;
  const vw = window.innerWidth, vh = window.innerHeight;
  let dx = 0, dy = 0;
  if (r.top < 0) dy = -r.top;
  else if (r.top > vh - 56) dy = vh - 56 - r.top;
  if (r.right < KEEP) dx = KEEP - r.right;
  else if (r.left > vw - KEEP) dx = vw - KEEP - r.left;
  if (dx !== 0 || dy !== 0) set(x + dx, y + dy);
}

export function resetPosition(card: HTMLElement): void {
  moveTo(card, 0, 0);
}

/** Keep every visible movable box reachable after the window changes size or turns. */
export function reclampAll(): void {
  for (const card of movables) {
    const o = offsetOf(card);
    if (o.x !== 0 || o.y !== 0) moveTo(card, o.x, o.y);
  }
}

function startDrag(card: HTMLElement, handle: HTMLElement, e: PointerEvent): void {
  if (e.button > 0) return;
  // a press on a real control inside a title row (like the read-aloud button) is not a drag
  const t = e.target as HTMLElement | null;
  if (handle !== t && t?.closest('button, input, select, a, label') && !t.closest('.drag-grip')) return;
  const from = offsetOf(card);
  const px = e.clientX, py = e.clientY;
  let moved = false;
  handle.setPointerCapture?.(e.pointerId);
  card.classList.add('dragging');
  const move = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    const dx = ev.clientX - px, dy = ev.clientY - py;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    moved = true;
    moveTo(card, from.x + dx, from.y + dy);
  };
  const end = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return;
    card.classList.remove('dragging');
    handle.removeEventListener('pointermove', move);
    handle.removeEventListener('pointerup', end);
    handle.removeEventListener('pointercancel', end);
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener('pointerup', end);
  handle.addEventListener('pointercancel', end);
  e.preventDefault();
}

/**
 * Give a box a grip bar at its top and make its title draggable too.
 * Returns the grip (a real button, so it can be reached by keyboard).
 */
export function makeMovable(card: HTMLElement, name: string): HTMLButtonElement {
  movables.add(card);
  card.classList.add('movable');
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'drag-grip';
  grip.title = 'Drag to move this box. Double-tap to put it back.';
  grip.setAttribute('aria-label', `Move the ${name} box. Arrow keys move it, Home puts it back.`);
  grip.innerHTML = '<span aria-hidden="true"></span>';
  card.prepend(grip);
  grip.addEventListener('pointerdown', (e) => startDrag(card, grip, e));
  grip.addEventListener('dblclick', () => resetPosition(card));
  grip.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? STEP * 3 : STEP;
    const o = offsetOf(card);
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[e.key];
    if (d) {
      e.preventDefault();
      e.stopPropagation(); // arrows must not also walk the explorer
      moveTo(card, o.x + d[0], o.y + d[1]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      resetPosition(card);
    }
  });
  // the title works as a handle too (bigger target); controls inside it still work
  for (const title of card.querySelectorAll<HTMLElement>(':scope > h1, :scope > h2, :scope > .speaker, :scope > .challenge-head')) {
    title.classList.add('drag-title');
    title.addEventListener('pointerdown', (e) => startDrag(card, title, e));
  }
  return grip;
}

let watching = false;
/** Call once: re-clamp boxes when the screen size or orientation changes. */
export function watchViewport(): void {
  if (watching) return;
  watching = true;
  window.addEventListener('resize', () => reclampAll());
}
