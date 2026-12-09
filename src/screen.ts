// The screen: the canvas, how it fits the window, and the drawing kit every figure is made of.

/** The logical size: the game draws in these units at any window size. */
export const W = 1280, H = 720;
const PIXEL = false;
/** The game's type. */
export const FONT = '"Trebuchet MS", "Segoe UI", Verdana, sans-serif';

/** Anything a canvas can fill or stroke with. */
export type Paint = string | CanvasGradient | CanvasPattern;

/** The game's canvas. */
export const canvas = document.getElementById('game') as HTMLCanvasElement;
/** Its 2D drawing context. */
export const ctx = canvas.getContext('2d')!;
let viewScale = 1;
export function fit(): void {
  const k = Math.min(innerWidth / W, innerHeight / H);
  const s = PIXEL ? Math.max(1, Math.floor(k)) : k;
  const r = PIXEL ? 1 : s * (devicePixelRatio || 1);
  canvas.width = Math.round(W * r); canvas.height = Math.round(H * r);
  canvas.style.width = Math.round(W * s) + 'px'; canvas.style.height = Math.round(H * s) + 'px';
  canvas.style.marginTop = Math.max(0, Math.floor((innerHeight - H * s) / 2)) + 'px';
  canvas.style.imageRendering = PIXEL ? 'pixelated' : 'auto';
  viewScale = r;
  ctx.setTransform(r, 0, 0, r, 0, 0); ctx.imageSmoothingEnabled = !PIXEL;
}
addEventListener('resize', fit); fit();
export function clear(c: string): void { ctx.fillStyle = c; ctx.fillRect(0, 0, W, H); }
export function text(s: string, x: number, y: number, size: number, c: string, align: CanvasTextAlign = 'center', bold = false): void {
  ctx.fillStyle = c; ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; ctx.textAlign = align;
  ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
}
export function textW(s: string, size: number, bold = false): number { ctx.font = `${bold ? 'bold ' : ''}${size}px ${FONT}`; return ctx.measureText(s).width; }

// ---- Drawing helpers ------------------------------------------------------------------
export function poly(pts: number[][], fill?: Paint | null, stroke?: Paint | null, lw = 1): void {
  ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
export function rrect(x: number, y: number, w: number, h: number, r: number, fill?: Paint | null, stroke?: Paint | null, lw = 1): void {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
export function rivets(x: number, y: number, w: number, h: number, c = '#9aa7b1'): void {
  ctx.fillStyle = c;
  for (const [a, b] of [[x + 3, y + 3], [x + w - 5, y + 3], [x + 3, y + h - 5], [x + w - 5, y + h - 5]]) ctx.fillRect(a, b, 2, 2);
}
export function hazard(x: number, y: number, w: number, h: number): void {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#e0b21c'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#1b1712';
  for (let i = -h; i < w + h; i += 8) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + 4, y + h); ctx.lineTo(x + i + 4 + h, y); ctx.lineTo(x + i + h, y); ctx.closePath(); ctx.fill(); }
  ctx.restore();
}
export function gear(cx: number, cy: number, r: number, teeth: number, ang: number, fill: Paint, stroke: Paint): void {
  const pts = [];
  for (let i = 0; i < teeth * 2; i++) {
    const a = ang + i * Math.PI / teeth, rr = i % 2 ? r * 0.72 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  poly(pts, fill, stroke, 1.2);
}
export function octagon(cx: number, cy: number, r: number, fill?: Paint | null, stroke?: Paint | null, lw = 1): void {
  const pts = []; for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  poly(pts, fill, stroke, lw);
}

