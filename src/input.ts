// Input: keys by position (event.code), OS key repeat ignored; and the mouse.

import { startAudio } from './audio';
import type { Action } from './game/types';
import { H, W, canvas } from './screen';

/** Keys held down, and keys that went down this step (by event.code). */
export const down = new Set<string>(), hit = new Set<string>();
/** True for one step after the key goes down. */
export const pressed = (code: string): boolean => hit.has(code);
addEventListener('keydown', e => {
  startAudio();
  if (!e.repeat) { down.add(e.code); hit.add(e.code); }
  if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => down.delete(e.code));
addEventListener('pointerdown', () => startAudio());
addEventListener('blur', () => down.clear());

// Mouse: handlers only record; the step applies it, so game logic stays on the fixed step.
/** Where the mouse is, in logical pixels, and whether it is over the game. */
export const mouse = { x: W / 2, y: H / 2, over: false };
/** Mouse events waiting for the next step. */
export const actions: Action[] = [];
function toLogical(e: PointerEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('pointerdown', e => {
  const p = toLogical(e); mouse.x = p.x; mouse.y = p.y; mouse.over = true;
  actions.push({ t: 'down', b: e.button, x: p.x, y: p.y });
  canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
});
canvas.addEventListener('pointermove', e => {
  const p = toLogical(e); mouse.x = p.x; mouse.y = p.y; mouse.over = true;
  actions.push({ t: 'move', x: p.x, y: p.y });
});
canvas.addEventListener('pointerup', e => { const p = toLogical(e); actions.push({ t: 'up', b: e.button, x: p.x, y: p.y }); });
canvas.addEventListener('pointerleave', () => { mouse.over = false; });
canvas.addEventListener('wheel', e => { e.preventDefault(); actions.push({ t: 'wheel', d: Math.sign(e.deltaY), x: mouse.x, y: mouse.y }); }, { passive: false });
canvas.addEventListener('contextmenu', e => e.preventDefault());
