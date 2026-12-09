// Every figure, drawn in code: the things sold, the ground, the machines, the trucks and the signs.

import { tune } from './config';
import { hash } from './game/random';
import { DX, DY, MH, MW, RAIL_X, RES_IRON, TILE, idx, inMap } from './game/rules';
import { byId, isRoad, state } from './game/state';
import type { Loose } from './game/types';
import { H, W, ctx, gear, hazard, octagon, poly, rivets, rrect, text } from './screen';

const ORE = [[-5, -3], [-1, -6], [4, -4], [6, 0], [3, 5], [-2, 5], [-6, 1]];
const COAL = [[-5, -2], [-2, -5], [3, -5], [6, -1], [4, 4], [-1, 5], [-5, 3]];
export function drawItem(k: string, x: number, y: number, s = 1): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  if (k === 'ore') {
    poly(ORE, '#a2441f', '#3a160a', 1.2); poly([[-1, -6], [4, -4], [1, -1], [-3, -3]], '#df7b3f');
  } else if (k === 'coal') {
    poly(COAL, '#15161a', '#000', 1.2); poly([[-2, -5], [3, -5], [1, -1]], '#5d6d82'); poly([[3, 1], [4, 4], [1, 3]], '#38424f');
  } else if (k === 'crushed') {
    for (const [a, b, c] of [[-3, -2, '#b4552c'], [3, -1, '#cf7a45'], [0, 3, '#9a3f1c'], [-4, 3, '#cf7a45'], [4, 4, '#b4552c']] as [number, number, string][]) poly([[a - 2.5, b - 1], [a, b - 2.5], [a + 2.5, b], [a + 0.5, b + 2.5], [a - 2, b + 1.5]], c, '#3a160a', 0.8);
  } else if (k === 'steel') {
    poly([[-7, -4], [7, -4], [7, 4], [-7, 4]], '#c9d1d9', '#4d5660', 1.2);
    ctx.fillStyle = '#eef3f7'; ctx.fillRect(-6, -3, 12, 1.5);
    ctx.fillStyle = '#8d97a2'; ctx.fillRect(-6, 2, 12, 1);
    ctx.fillStyle = '#5c6670'; ctx.fillRect(-5.5, -0.8, 1.5, 1.5); ctx.fillRect(4, -0.8, 1.5, 1.5);
  }
  ctx.restore();
}

// ---- The background: dirt, rock, ore and coal, drawn once -------------------------------
export function renderBg(): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = MW * TILE; c.height = MH * TILE;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3b2b20'; g.fillRect(0, 0, c.width, c.height);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const v = hash(x, y);
    g.fillStyle = `rgba(${v > 0.5 ? '90,66,46' : '28,20,14'},${0.25 + hash(x, y, 1) * 0.3})`;
    g.fillRect(x * TILE, y * TILE, TILE, TILE);
    for (let i = 0; i < 6; i++) {
      const px = x * TILE + hash(x, y, i + 2) * TILE, py = y * TILE + hash(x, y, i + 9) * TILE;
      g.fillStyle = hash(x, y, i + 20) > 0.5 ? 'rgba(120,92,64,0.5)' : 'rgba(20,14,10,0.5)';
      g.fillRect(px, py, 2, 2);
    }
    if (hash(x, y, 40) > 0.93 && !state.res[idx(x, y)]) { // a boulder
      const bx = x * TILE + 8 + hash(x, y, 41) * 14, by = y * TILE + 8 + hash(x, y, 42) * 14, s = 4 + hash(x, y, 43) * 4;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.moveTo(bx - s + 2, by + 2); g.lineTo(bx + 2, by - s + 3); g.lineTo(bx + s + 2, by + 2); g.lineTo(bx + 2, by + s + 2); g.fill();
      g.fillStyle = '#6a5a4c'; g.beginPath(); g.moveTo(bx - s, by); g.lineTo(bx - 1, by - s); g.lineTo(bx + s, by - 1); g.lineTo(bx + 1, by + s); g.fill();
      g.fillStyle = '#857565'; g.beginPath(); g.moveTo(bx - s, by); g.lineTo(bx - 1, by - s); g.lineTo(bx, by); g.fill();
    }
  }
  // ore and coal
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const r = state.res[idx(x, y)]; if (!r) continue;
    const X = x * TILE, Y = y * TILE;
    g.fillStyle = r === RES_IRON ? '#4d2416' : '#17140f'; g.fillRect(X, Y, TILE, TILE);
    for (let i = 0; i < 5; i++) {
      const cx = X + 5 + hash(x, y, 60 + i) * 22, cy = Y + 5 + hash(x, y, 70 + i) * 22, s = 3 + hash(x, y, 80 + i) * 4;
      const pts = []; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3 + hash(x, y, 90 + i) * 2, rr = s * (0.7 + hash(x, y, 100 + i * 6 + k) * 0.5); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); }
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); pts.forEach(p => g.lineTo(p[0], p[1])); g.closePath();
      g.fillStyle = r === RES_IRON ? (i % 2 ? '#9c3f20' : '#b4532a') : (i % 2 ? '#0b0b0d' : '#202228'); g.fill();
      g.strokeStyle = r === RES_IRON ? '#2e1209' : '#000'; g.lineWidth = 1; g.stroke();
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.lineTo(cx, cy); g.closePath();
      g.fillStyle = r === RES_IRON ? '#e08a4c' : '#6b7d94'; g.fill();
    }
    // rough edge where the seam meets dirt
    for (let d = 0; d < 4; d++) {
      const nx = x + DX[d], ny = y + DY[d];
      if (inMap(nx, ny) && state.res[idx(nx, ny)] === r) continue;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      if (d === 0) g.fillRect(X + TILE - 3, Y, 3, TILE); if (d === 2) g.fillRect(X, Y, 3, TILE);
      if (d === 1) g.fillRect(X, Y + TILE - 3, TILE, 3); if (d === 3) g.fillRect(X, Y, TILE, 3);
    }
  }
  // the rail line along the east edge
  const rx = RAIL_X * TILE;
  g.fillStyle = '#2a2420'; g.fillRect(rx, 0, (MW - RAIL_X) * TILE, c.height);
  for (let y = 0; y < c.height; y += 12) { g.fillStyle = '#4a3a2c'; g.fillRect(rx + 8, y, 48, 6); }
  g.fillStyle = '#8f99a3'; g.fillRect(rx + 18, 0, 4, c.height); g.fillRect(rx + 42, 0, 4, c.height);
  // faint grid
  g.strokeStyle = 'rgba(255,230,200,0.035)'; g.lineWidth = 1;
  for (let x = 0; x <= RAIL_X; x++) { g.beginPath(); g.moveTo(x * TILE + 0.5, 0); g.lineTo(x * TILE + 0.5, c.height); g.stroke(); }
  for (let y = 0; y <= MH; y++) { g.beginPath(); g.moveTo(0, y * TILE + 0.5); g.lineTo(RAIL_X * TILE, y * TILE + 0.5); g.stroke(); }
  return c;
}
let vignette: HTMLCanvasElement | null = null;
export function getVignette(): HTMLCanvasElement {
  if (vignette) return vignette;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.75);
  gr.addColorStop(0, 'rgba(10,12,30,0)'); gr.addColorStop(1, 'rgba(10,8,24,0.55)');
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  return (vignette = c);
}

// ---- Figures -----------------------------------------------------------------------------
export function rotAbout(cx: number, cy: number, dir: number): void { ctx.translate(cx, cy); ctx.rotate(dir * Math.PI / 2); ctx.translate(-cx, -cy); }
export function drawBelt(X: number, Y: number, dir: number, t: number, splitter: boolean): void {
  ctx.save(); rotAbout(X + 16, Y + 16, dir);
  ctx.fillStyle = '#26262a'; ctx.fillRect(X, Y + 3, 32, 26);
  ctx.fillStyle = '#3a3a40'; ctx.fillRect(X, Y + 6, 32, 20);
  ctx.fillStyle = '#d6a91e'; ctx.fillRect(X, Y + 3, 32, 3); ctx.fillRect(X, Y + 26, 32, 3);
  const off = ((t * tune.belt_speed) % 1) * 32;
  ctx.save(); ctx.beginPath(); ctx.rect(X, Y + 6, 32, 20); ctx.clip();
  ctx.strokeStyle = '#55555d'; ctx.lineWidth = 2;
  for (let i = -32; i < 32; i += 10.67) { const cx = X + i + off; ctx.beginPath(); ctx.moveTo(cx, Y + 9); ctx.lineTo(cx + 5, Y + 16); ctx.lineTo(cx, Y + 23); ctx.stroke(); }
  ctx.restore();
  if (splitter) {
    poly([[X + 8, Y + 16], [X + 26, Y + 6], [X + 26, Y + 26]], '#596470', '#1b1f24', 1.2);
    ctx.fillStyle = '#e0b21c'; ctx.fillRect(X + 22, Y + 14, 4, 4);
    poly([[X + 28, Y + 12], [X + 32, Y + 16], [X + 28, Y + 20]], '#e0b21c');
    poly([[X + 13, Y + 3], [X + 16, Y - 1], [X + 19, Y + 3]], '#e0b21c'); poly([[X + 13, Y + 29], [X + 16, Y + 33], [X + 19, Y + 29]], '#e0b21c');
  }
  ctx.restore();
}
export function drawRoad(X: number, Y: number, x: number, y: number): void {
  ctx.fillStyle = '#76614b'; ctx.fillRect(X, Y, 32, 32);
  ctx.fillStyle = '#86715a'; ctx.fillRect(X + 2, Y + 2, 28, 28);
  ctx.fillStyle = 'rgba(40,30,20,0.45)';
  const conn = [0, 1, 2, 3].map(d => isRoad(x + DX[d], y + DY[d]));
  const horiz = conn[0] || conn[2] || !(conn[1] || conn[3]);
  const vert = conn[1] || conn[3];
  if (horiz) { ctx.fillRect(conn[2] ? X : X + 6, Y + 8, conn[0] ? (conn[2] ? 32 : 26) : (conn[2] ? 26 : 20), 3); ctx.fillRect(conn[2] ? X : X + 6, Y + 21, conn[0] ? (conn[2] ? 32 : 26) : (conn[2] ? 26 : 20), 3); }
  if (vert) { ctx.fillRect(X + 8, conn[3] ? Y : Y + 6, 3, conn[1] ? (conn[3] ? 32 : 26) : 20); ctx.fillRect(X + 21, conn[3] ? Y : Y + 6, 3, conn[1] ? (conn[3] ? 32 : 26) : 20); }
  ctx.fillStyle = 'rgba(30,22,14,0.5)';
  for (let d = 0; d < 4; d++) if (!conn[d]) {
    if (d === 0) ctx.fillRect(X + 29, Y, 3, 32); if (d === 2) ctx.fillRect(X, Y, 3, 32);
    if (d === 1) ctx.fillRect(X, Y + 29, 32, 3); if (d === 3) ctx.fillRect(X, Y, 32, 3);
  }
}
export function chute(X: number, Y: number, w: number, h: number, dir: number): void { // the output side's chute
  const cx = X + w / 2, cy = Y + h / 2;
  ctx.save(); rotAbout(cx, cy, dir);
  const ex = cx + w / 2;
  poly([[ex - 6, cy - 7], [ex + 2, cy - 5], [ex + 2, cy + 5], [ex - 6, cy + 7]], '#5d6873', '#1d2228', 1.2);
  poly([[ex - 2, cy - 3], [ex + 2, cy], [ex - 2, cy + 3]], '#e0b21c');
  ctx.restore();
}
export function drawDrill(o: Loose, X: number, Y: number, t: number): void {
  const w = 64, h = 64;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(X + 4, Y + 5, w - 4, h - 4);
  rrect(X + 2, Y + 2, w - 4, h - 4, 4, '#4b5761', '#171c21', 1.5);
  rrect(X + 6, Y + 6, w - 12, h - 12, 3, '#5c6974');
  rivets(X + 2, Y + 2, w - 4, h - 4);
  ctx.save(); rotAbout(X + 32, Y + 32, o.dir); hazard(X + 6, Y + 52, 52, 5); ctx.restore();
  // the cab
  ctx.save(); rotAbout(X + 32, Y + 32, o.dir);
  rrect(X + 8, Y + 8, 14, 12, 2, '#e0b21c', '#6d5407', 1); ctx.fillStyle = '#22313f'; ctx.fillRect(X + 16, Y + 10, 4, 8);
  ctx.restore();
  // the drill head: a toothed bit that turns while digging
  const a = o.working ? t * 4 : 0;
  gear(X + 34, Y + 34, 15, 9, a, '#8b97a1', '#1d2329');
  gear(X + 34, Y + 34, 8, 6, -a * 1.5, '#596570', '#1d2329');
  ctx.fillStyle = o.kind === 'coal' ? '#1b1c21' : '#a2441f'; ctx.fillRect(X + 32, Y + 32, 4, 4);
  chute(X, Y, w, h, o.dir);
  for (let i = 0; i < (o.buf || 0); i++) {
    const [ox, oy] = [[50, 26], [54, 34], [50, 40], [56, 22]][i % 4];
    ctx.save(); rotAbout(X + 32, Y + 32, o.dir); drawItem(o.kind || 'ore', X + ox, Y + oy, 0.55); ctx.restore();
  }
}
export function drawBay(o: Loose, X: number, Y: number, t: number): void {
  const w = 64, h = 64;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(X + 4, Y + 5, w - 4, h - 4);
  rrect(X + 1, Y + 1, w - 2, h - 2, 3, '#6a645d', '#25221f', 1.5);
  // sloped hopper walls
  poly([[X + 6, Y + 6], [X + 58, Y + 6], [X + 46, Y + 18], [X + 18, Y + 18]], '#7f8b95', '#2a3138');
  poly([[X + 6, Y + 58], [X + 58, Y + 58], [X + 46, Y + 46], [X + 18, Y + 46]], '#4d5861', '#2a3138');
  poly([[X + 6, Y + 6], [X + 18, Y + 18], [X + 18, Y + 46], [X + 6, Y + 58]], '#67737d', '#2a3138');
  poly([[X + 58, Y + 6], [X + 46, Y + 18], [X + 46, Y + 46], [X + 58, Y + 58]], '#5a6670', '#2a3138');
  ctx.fillStyle = '#20180f'; ctx.fillRect(X + 18, Y + 18, 28, 28);
  const n = Math.ceil((o.stock || 0) / tune.bay_capacity * 12);
  for (let i = 0; i < n; i++) drawItem('ore', X + 23 + (i % 4) * 6, Y + 41 - Math.floor(i / 4) * 8, 0.6);
  hazard(X + 2, Y + 60, 60, 3);
}
export function drawCrusher(o: Loose, X: number, Y: number, t: number): void {
  const w = 96, h = 96;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(X + 5, Y + 6, w - 5, h - 5);
  rrect(X + 2, Y + 2, w - 4, h - 4, 4, '#625a52', '#201c19', 1.5);
  // the big hopper trucks tip into
  poly([[X + 8, Y + 8], [X + 88, Y + 8], [X + 64, Y + 32], [X + 32, Y + 32]], '#8a959e', '#262d33');
  poly([[X + 8, Y + 88], [X + 88, Y + 88], [X + 64, Y + 64], [X + 32, Y + 64]], '#4c565f', '#262d33');
  poly([[X + 8, Y + 8], [X + 32, Y + 32], [X + 32, Y + 64], [X + 8, Y + 88]], '#6f7a84', '#262d33');
  poly([[X + 88, Y + 8], [X + 64, Y + 32], [X + 64, Y + 64], [X + 88, Y + 88]], '#5d6872', '#262d33');
  ctx.fillStyle = '#17120d'; ctx.fillRect(X + 32, Y + 32, 32, 32);
  // jaws: two toothed plates that chew while working
  const j = o.working ? Math.abs(Math.sin(t * 9)) * 4 : 2;
  ctx.save(); rotAbout(X + 48, Y + 48, o.dir);
  const tooth = (sx: number, dirn: number): void => { const pts = [[sx, Y + 33]]; for (let i = 0; i < 6; i++) { pts.push([sx + dirn * 9, Y + 36 + i * 5]); pts.push([sx, Y + 38 + i * 5]); } pts.push([sx, Y + 63]); poly(pts, '#9aa5ae', '#1d2329', 1); };
  tooth(X + 33 + j, 1); tooth(X + 63 - j, -1);
  ctx.restore();
  const n = Math.min(8, Math.ceil((o.hopper || 0) / tune.crusher_hopper * 8));
  for (let i = 0; i < n; i++) drawItem('ore', X + 40 + (i % 3) * 8, Y + 44 + Math.floor(i / 3) * 6, 0.55);
  // the flywheel motor in one corner
  const fx = X + 80, fy = Y + 80;
  octagon(fx, fy, 9, '#3c454d', '#15191d', 1.2);
  ctx.strokeStyle = '#a3aeb7'; ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) { const a = (o.working ? t * 6 : 0) + i * 2.094; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + Math.cos(a) * 7, fy + Math.sin(a) * 7); ctx.stroke(); }
  chute(X, Y, w, h, o.dir);
  hazard(X + 4, Y + 4, 20, 3);
}
export function drawMill(o: Loose, X: number, Y: number, t: number): void {
  const w = 96, h = 96;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(X + 5, Y + 6, w - 5, h - 5);
  rrect(X + 2, Y + 2, w - 4, h - 4, 5, '#5b3226', '#1e0f0a', 1.6);
  // brick courses
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  for (let r = 0; r < 11; r++) for (let c = 0; c < 6; c++) ctx.fillRect(X + 6 + c * 15 + (r % 2) * 7, Y + 6 + r * 8, 1.5, 7);
  for (let r = 1; r < 11; r++) ctx.fillRect(X + 4, Y + 4 + r * 8, 88, 1);
  // steel frame
  ctx.strokeStyle = '#7c8892'; ctx.lineWidth = 3; ctx.strokeRect(X + 10, Y + 10, 76, 76);
  rivets(X + 10, Y + 10, 76, 76, '#c2ccd4');
  // furnace mouth
  const glow = o.working ? 0.75 + Math.sin(t * 7) * 0.2 : 0.12;
  rrect(X + 30, Y + 34, 36, 28, 4, '#1a0d08', '#0d0604', 1.5);
  ctx.fillStyle = `rgba(255,${o.working ? 150 : 90},40,${glow})`; ctx.fillRect(X + 34, Y + 38, 28, 20);
  ctx.fillStyle = `rgba(255,230,140,${glow * 0.8})`; ctx.fillRect(X + 40, Y + 44, 16, 8);
  // input marks: what it eats
  drawItem('crushed', X + 20, Y + 22, 0.9); drawItem('coal', X + 20, Y + 74, 0.9);
  // the stack
  octagon(X + 76, Y + 18, 12, '#2c2f33', '#0c0d0f', 1.5);
  octagon(X + 76, Y + 18, 7, '#0a0a0b');
  if (o.working) { ctx.fillStyle = `rgba(255,140,40,${0.35 + Math.sin(t * 5) * 0.15})`; octagon(X + 76, Y + 18, 5, ctx.fillStyle); }
  chute(X, Y, w, h, o.dir);
  for (let i = 0; i < (o.out || 0); i++) drawItem('steel', X + 74, Y + 70 - i * 6, 0.7);
}
export function drawDock(o: Loose, X: number, Y: number, t: number): void {
  const w = 96, h = 192;
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(X + 5, Y + 6, w, h - 4);
  rrect(X + 2, Y + 2, w - 2, h - 4, 3, '#6d6862', '#25221f', 1.5);
  ctx.fillStyle = '#7d7871'; ctx.fillRect(X + 6, Y + 6, w - 10, h - 12);
  hazard(X + 4, Y + 4, 6, h - 8);
  // a gondola wagon on the rail, filled with what is sold
  const gx = X + 100, gy = Y + 18;
  rrect(gx, gy, 52, 156, 3, '#5a2c1e', '#1e0e08', 2);
  ctx.fillStyle = '#2a170f'; ctx.fillRect(gx + 5, gy + 5, 42, 146);
  ctx.fillStyle = '#3b2418'; for (let i = 1; i < 4; i++) ctx.fillRect(gx + 2, gy + i * 39, 48, 3);
  const n = Math.min(30, Math.floor((o.sold || 0) / 4));
  const ks = ['ore', 'coal', 'crushed', 'steel'];
  for (let i = 0; i < n; i++) drawItem(ks[(i * 7) % 4], gx + 12 + (i % 3) * 14, gy + 140 - Math.floor(i / 3) * 13, 0.75);
  // the loading gantry
  ctx.fillStyle = '#4a5560'; ctx.fillRect(X + 14, Y + 70, 140, 8); ctx.fillRect(X + 14, Y + 112, 140, 8);
  ctx.fillStyle = '#e0b21c'; ctx.fillRect(X + 60 + Math.sin(t * 0.8) * 30, Y + 66, 16, 58);
  ctx.fillStyle = '#1b1712'; ctx.fillRect(X + 64 + Math.sin(t * 0.8) * 30, Y + 90, 8, 10);
  // the sign
  rrect(X + 14, Y + 20, 72, 30, 3, '#1d2a1f', '#0b100c', 1.5);
  text('RAIL', X + 50, Y + 29, 12, '#e8d27a', 'center', true);
  text('DOCK', X + 50, Y + 42, 12, '#e8d27a', 'center', true);
  // lamps
  for (const ly of [Y + 150, Y + 176]) { octagon(X + 24, ly, 4, '#2b2b2b', '#000'); ctx.fillStyle = '#ffcf6a'; ctx.fillRect(X + 22, ly - 2, 4, 4); }
}
export function drawTruck(tr: Loose, x: number, y: number, ang: number): void {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(0,0,0,0.38)'; ctx.fillRect(-16, -8, 35, 20);
  ctx.fillStyle = '#121212';
  for (const [a, b] of [[-14, -11], [-14, 7], [-5, -11], [-5, 7], [9, -11], [9, 7]]) ctx.fillRect(a, b, 7, 4);
  ctx.fillStyle = '#2b2b2b'; ctx.fillRect(-16, -7, 32, 14);
  // the cab at the front
  rrect(6, -9, 11, 18, 2, '#e8b923', '#6e5409', 1.2);
  ctx.fillStyle = '#23323f'; ctx.fillRect(13, -7, 3, 14);
  ctx.fillStyle = '#fff1b8'; ctx.fillRect(16, -8, 2, 3); ctx.fillRect(16, 5, 2, 3);
  // the dump tray, raised when tipping
  const lift = tr.tip || 0;
  ctx.save(); ctx.translate(-lift * 4, 0); ctx.scale(1 + lift * 0.12, 1 + lift * 0.12);
  if (lift > 0.05) { ctx.fillStyle = `rgba(0,0,0,${0.3 * lift})`; ctx.fillRect(-16, -6, 22, 16); }
  rrect(-19, -10, 24, 20, 2, '#d9a51c', '#5e4507', 1.4);
  ctx.fillStyle = '#3a2e22'; ctx.fillRect(-16, -7, 18, 14);
  ctx.fillStyle = '#b8880f'; ctx.fillRect(-19, -2, 24, 1.5);
  const cap = tune.truck_capacity, n = Math.ceil((tr.load || 0) / cap * 8);
  const slots = [[-12, -3], [-6, -3], [0, -3], [-12, 3], [-6, 3], [0, 3], [-9, 0], [-3, 0]];
  for (let i = 0; i < n; i++) drawItem('ore', slots[i][0], slots[i][1], 0.55);
  ctx.restore();
  ctx.restore();
}
export function sign(x: number, y: number, inner: string, c = '#f2c21b'): void { // a warning triangle with what is wrong inside
  poly([[x, y - 13], [x + 13, y + 9], [x - 13, y + 9]], c, '#1b1712', 2);
  if (inner === '!') { ctx.fillStyle = '#1b1712'; ctx.fillRect(x - 1.5, y - 6, 3, 8); ctx.fillRect(x - 1.5, y + 4, 3, 3); }
  else if (inner === 'stop') { ctx.fillStyle = '#1b1712'; ctx.fillRect(x - 5, y - 1, 10, 3); }
  else drawItem(inner, x, y + 2, 0.75);
}

export function drawB(o: Loose, t: number): void {
  const X = o.x * TILE, Y = o.y * TILE;
  switch (o.type) {
    case 'belt': drawBelt(X, Y, o.dir, t, false); break;
    case 'splitter': drawBelt(X, Y, o.dir, t, true); break;
    case 'road': drawRoad(X, Y, o.x, o.y); break;
    case 'drill': drawDrill(o, X, Y, t); break;
    case 'bay': drawBay(o, X, Y, t); break;
    case 'crusher': drawCrusher(o, X, Y, t); break;
    case 'mill': drawMill(o, X, Y, t); break;
    case 'dock': drawDock(o, X, Y, t); break;
  }
}
export function beltItemPos(o: Loose, it: Loose): number[] {
  return [(o.x + 0.5) * TILE + DX[o.dir] * (it.p - 0.5) * TILE, (o.y + 0.5) * TILE + DY[o.dir] * (it.p - 0.5) * TILE];
}
export function truckDrawPos(tr: Loose): number[] { // keep to the right of the road; queued trucks wait behind the first
  let x = tr.x, y = tr.y;
  const moving = tr.st === 'toBay' || tr.st === 'toCrusher';
  if (moving) { x += -Math.sin(tr.ang) * 5; y += Math.cos(tr.ang) * 5; }
  const tb = tr.tgt != null ? byId(tr.tgt) : null;
  if (tb && tb.queue && (tr.st === 'atBay' || tr.st === 'atCrusher')) {
    const qi = tb.queue.indexOf(tr.id);
    if (qi > 0) { x -= Math.cos(tr.ang) * qi * 14; y -= Math.sin(tr.ang) * qi * 14; x += -Math.sin(tr.ang) * 4 * qi; y += Math.cos(tr.ang) * 4 * qi; }
  }
  return [x, y];
}
