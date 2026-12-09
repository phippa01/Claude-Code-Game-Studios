// The land of the mine as one mesh (three.js r186): a net of points laid over the whole map,
// lifted to the heights shape.ts works out, so pit walls slope, crests carry berms and haul
// roads climb ramps. The net never changes its layout; when the mine changes, only the points
// and colours round the changed cells are worked out again. Colour comes from a small picture
// with one dot per square of the net, laid over the grain. Design: design/game-brief.md.

import * as THREE from 'three';
import type { Pit } from '../pit/sim';
import { COAL, DEPTH, NC, NX, NY, ORE, PLANT, blockKind, oreBelow } from '../pit/terrain';
import { col, hash, smooth } from './kit';
import { BATTER, BERM, RAMP, SUB, castRay, found, newRoads, readRoads, surfaceAt } from './shape';
import type { Roads } from './shape';
import { BENCH, CELL, wx, wz } from './space';

/** The ground's colours. */
export const LAND = {
  earth: col('#b0603f'), earth2: col('#9a5236'), rock: col('#a8826a'), rockDeep: col('#857870'), ore: col('#5e5478'), oreLo: col('#7d6f7c'), oreHi: col('#6a4fc4'), coal: col('#363940'), coalHi: col('#5a606e'),
  rubble: col('#a89480'), road: col('#7a6657'), pad: col('#8f877c'), plan: col('#f2c21b'), dump: col('#9fd0f0'), survey: col('#ff4fa0'), surveyCoal: col('#22d3c5'),
};
const C = LAND;

const G = SUB.length, GW = NX * G, GH = NY * G, VW = GW + 1, VH = GH + 1;
/** World x of a line of the net, and world z of a row of it. */
const lineX = (g: number): number => wx(Math.floor(g / G)) + SUB[g % G], lineZ = (g: number): number => wz(Math.floor(g / G)) + SUB[g % G];
/** How light the ground is at a point of the map (in cells): slow drifts, so it reads as country, not tiles. */
const shade = (x: number, y: number): number => 0.84 + 0.2 * smooth(x / 7, y / 7, 21) + 0.1 * smooth(x / 2.3, y / 2.3, 22);
/** A colour channel as the byte a picture stores. */
const byte = (v: number): number => Math.round(255 * (v <= 0.0031308 ? Math.max(0, v) * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));

/** A cell's own ground colour: what the ground there is, and how worn by trucks. */
function groundColor(p: Pit, i: number, out: THREE.Color): void {
  const x = i % NX, y = (i / NX) | 0, h = p.h[i], kind = blockKind(p, i);
  if (h > 0 || p.fill[i] > 0) out.copy(C.rubble);
  else if (kind === 'ore') out.copy(C.oreLo).lerp(C.oreHi, p.rich[i * DEPTH - h] / 255).multiplyScalar(0.94 + 0.12 * smooth(x / 1.7, y / 1.7, 7)); // the richer the ore, the deeper its colour
  else if (kind === 'coal') out.copy(C.coal).lerp(C.coalHi, smooth(x / 1.3, y / 1.3, 8));
  else if (h < 0) out.copy(C.rock).lerp(C.rockDeep, Math.min(1, -h / DEPTH));
  else if (x >= PLANT.apron.x && x < PLANT.railX && y >= PLANT.apron.y && y < PLANT.apron.y + PLANT.apron.h) out.copy(C.pad);
  else out.copy(C.earth).lerp(C.earth2, smooth(x / 4.5, y / 4.5, 3));
  if (p.loose[i] === 2) out.lerp(C.rubble, 0.4).multiplyScalar(0.9 + 0.24 * hash(x * 3 + 1, y * 3 + 2, 12)); // rock a blast has broken
  else if (!p.loose[i] && h < 0 && h > -DEPTH) out.multiplyScalar(0.9); // fresh hard rock
  if (p.traffic[i] > 0 && !(h === 0 && p.keep[i])) out.lerp(C.road, Math.min(0.6, p.traffic[i] / 14));
}
/** What is marked on a cell, laid over its ground colour: the survey, the dig plan, the dump. */
function markColor(p: Pit, i: number, survey: boolean, out: THREE.Color): void {
  const h = p.h[i], kind = blockKind(p, i);
  if (survey && kind === 'waste') { // what lies under: iron ore in pink, coal in teal
    const n = oreBelow(p, i), m = oreBelow(p, i, COAL);
    if (n >= 0 && (m < 0 || n <= m)) out.lerp(C.survey, Math.max(0.16, 0.6 - 0.11 * n)); else if (m >= 0) out.lerp(C.surveyCoal, Math.max(0.16, 0.6 - 0.11 * m));
  }
  if (p.plan[i]) out.lerp(C.plan, h === 0 ? 0.32 : kind !== 'waste' ? 0 : 0.1); // the plan shows at the surface; in the pit the rock does
  if (p.dump[i]) out.lerp(C.dump, h > 0 || p.fill[i] > 0 ? 0.1 : 0.4); // a dump is marked where it will grow, not where it has
}

/** The land: its mesh, and what the view asks of it. */
export interface Land {
  mesh: THREE.Mesh;
  /** Where trucks have made roads, as of the last rebuild. */
  roads: Roads;
  /** Brings the mesh up to date with the mine. */
  rebuild(p: Pit, survey: boolean): void;
  /** Adds triangles that lie on one cell of the land, lifted a little, to a list of positions. */
  drape(i: number, lift: number, out: number[]): void;
  /** The cell under a ray from the camera, or -1. */
  pick(p: Pit, origin: THREE.Vector3, dir: THREE.Vector3): number;
}

/** Builds the land. grain is the tiling grit laid over it, one tile every `tile` world units. */
export function makeLand(grain: THREE.Texture, tile: number): Land {
  const pos = new Float32Array(VW * VH * 3), nor = new Float32Array(VW * VH * 3), uv = new Float32Array(VW * VH * 2), tintUv = new Float32Array(VW * VH * 2), idx = new Uint32Array(GW * GH * 6);
  for (let gy = 0; gy < VH; gy++) for (let gx = 0; gx < VW; gx++) {
    const v = gy * VW + gx, X = lineX(gx), Z = lineZ(gy);
    pos[v * 3] = X; pos[v * 3 + 2] = Z; nor[v * 3 + 1] = 1;
    uv[v * 2] = X / tile; uv[v * 2 + 1] = Z / tile; tintUv[v * 2] = gx / GW; tintUv[v * 2 + 1] = gy / GH;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('tintUv', new THREE.BufferAttribute(tintUv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), Math.hypot(NX, NY) * CELL / 2 + 20);

  const tint = new Uint8Array(GW * GH * 4).fill(255), tintMap = new THREE.DataTexture(tint, GW, GH, THREE.RGBAFormat);
  tintMap.colorSpace = THREE.SRGBColorSpace; tintMap.magFilter = THREE.LinearFilter; tintMap.minFilter = THREE.LinearMipmapLinearFilter; tintMap.generateMipmaps = true;
  const mat = new THREE.MeshStandardMaterial({ map: grain, flatShading: true, shadowSide: THREE.DoubleSide, roughness: 0.96 });
  mat.onBeforeCompile = sh => { // multiply the grain by the colour picture
    sh.uniforms.tintMap = { value: tintMap };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 tintUv;\nvarying vec2 vTint;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvTint = tintUv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tintMap;\nvarying vec2 vTint;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= texture2D( tintMap, vTint ).rgb;');
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.castShadow = true;

  const roads = newRoads(), sig = new Int32Array(NC).fill(-1), todo = new Uint8Array(NC), c = new THREE.Color();
  /** Every cell's ground colour, worked out once a rebuild, so a point can blend the cells round it. */
  const base = new Float32Array(NC * 3);
  /** The ground colour at a point of the map (in cells), blended from the cells at its level round it, so roads and ore fade in rather than end in squares. */
  function blend(p: Pit, fx: number, fy: number, own: number, out: THREE.Color): void {
    const ax = Math.floor(fx - 0.5), ay = Math.floor(fy - 0.5), u = fx - 0.5 - ax, v = fy - 0.5 - ay;
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < 4; k++) {
      const nx = ax + (k & 1), ny = ay + (k >> 1), wgt = (k & 1 ? u : 1 - u) * (k >> 1 ? v : 1 - v);
      const n = nx >= 0 && ny >= 0 && nx < NX && ny < NY && p.h[ny * NX + nx] === p.h[own] ? ny * NX + nx : own;
      r += base[n * 3] * wgt; g += base[n * 3 + 1] * wgt; b += base[n * 3 + 2] * wgt;
    }
    out.setRGB(r, g, b);
  }
  let builtSurvey: boolean | null = null, high = 0, low = 0;

  /** Works out one cell's share of the net again: its points, then the colour and the fold of each square. */
  function reshape(p: Pit, x: number, y: number, survey: boolean): void {
    const gx0 = x * G, gy0 = y * G;
    for (let gy = gy0; gy <= gy0 + G; gy++) for (let gx = gx0; gx <= gx0 + G; gx++) pos[(gy * VW + gx) * 3 + 1] = surfaceAt(p.h, roads, lineX(gx), lineZ(gy));
    for (let gy = gy0; gy < gy0 + G; gy++) for (let gx = gx0; gx < gx0 + G; gx++) {
      const X = (lineX(gx) + lineX(gx + 1)) / 2, Z = (lineZ(gy) + lineZ(gy + 1)) / 2, height = surfaceAt(p.h, roads, X, Z), own = found.owner, here = y * NX + x;
      const fx = X / CELL + NX / 2, fy = Z / CELL + NY / 2;
      if (found.part === BATTER) { // the wall shows what it was cut through, bench by bench
        const L = Math.max(p.h[here], Math.min(p.h[own] - 1, Math.floor(height / BENCH))), block = L >= 0 ? -1 : p.ore[own * DEPTH - L - 1];
        if (L >= 0) c.copy(C.rubble).multiplyScalar(0.94); else if (block === ORE) c.copy(C.oreLo).lerp(C.oreHi, p.rich[own * DEPTH - L - 1] / 255).multiplyScalar(0.9); else if (block === COAL) c.copy(C.coal).multiplyScalar(1.2); else c.copy(C.rock).lerp(C.rockDeep, Math.min(1, (-L - 1) / DEPTH)).multiplyScalar(0.9);
        c.multiplyScalar(0.9 + 0.12 * hash(L, 3, 9) + 0.05 * smooth(fx * 1.5, fy * 1.5, 10));
      } else {
        blend(p, fx, fy, own, c);
        if (found.part === RAMP) c.lerp(C.road, 0.6);
        else if (found.part === BERM) c.lerp(C.rubble, 0.6).multiplyScalar(0.95 + 0.1 * hash(gx, gy, 11));
        else markColor(p, own, survey, c);
        c.multiplyScalar(shade(fx, fy) * (0.97 + 0.06 * smooth(fx * 2.2, fy * 2.2, 5)));
      }
      const q = gy * GW + gx;
      tint[q * 4] = byte(c.r); tint[q * 4 + 1] = byte(c.g); tint[q * 4 + 2] = byte(c.b);
      // fold each square along the diagonal whose ends are nearer in height, so creases run true
      const a = gy * VW + gx, b = a + 1, d = a + VW, e = d + 1, k = q * 6;
      if (Math.abs(pos[a * 3 + 1] - pos[e * 3 + 1]) <= Math.abs(pos[b * 3 + 1] - pos[d * 3 + 1])) { idx[k] = a; idx[k + 1] = d; idx[k + 2] = e; idx[k + 3] = a; idx[k + 4] = e; idx[k + 5] = b; }
      else { idx[k] = a; idx[k + 1] = d; idx[k + 2] = b; idx[k + 3] = d; idx[k + 4] = e; idx[k + 5] = b; }
    }
  }
  /** The way each point of a cell faces, from the heights beside it. */
  function face(x: number, y: number): void {
    for (let gy = y * G; gy <= y * G + G; gy++) for (let gx = x * G; gx <= x * G + G; gx++) {
      const v = gy * VW + gx, xa = Math.max(0, gx - 1), xb = Math.min(GW, gx + 1), za = Math.max(0, gy - 1), zb = Math.min(GH, gy + 1);
      const sx = (pos[(gy * VW + xb) * 3 + 1] - pos[(gy * VW + xa) * 3 + 1]) / (lineX(xb) - lineX(xa)), sz = (pos[(zb * VW + gx) * 3 + 1] - pos[(za * VW + gx) * 3 + 1]) / (lineZ(zb) - lineZ(za)), n = 1 / Math.hypot(sx, 1, sz);
      nor[v * 3] = -sx * n; nor[v * 3 + 1] = n; nor[v * 3 + 2] = -sz * n;
    }
  }

  return {
    mesh, roads,
    rebuild(p, survey) {
      readRoads(p, roads);
      const all = builtSurvey !== survey;
      builtSurvey = survey; todo.fill(0); high = 0; low = 0;
      let any = false;
      for (let i = 0; i < NC; i++) {
        const s = (p.h[i] + 16) | (p.fill[i] > 0 ? 64 : 0) | (p.plan[i] ? 128 : 0) | (p.dump[i] ? 256 : 0) | (Math.min(15, p.traffic[i]) << 9) | (roads.up[i] << 13) | (roads.open[i] << 17) | (p.loose[i] << 21);
        high = Math.max(high, p.h[i] * BENCH); low = Math.min(low, p.h[i] * BENCH);
        if (s === sig[i] && !all) continue;
        sig[i] = s; any = true;
        const x = i % NX, y = (i / NX) | 0; // a cell's change reaches the cells beside it
        for (let ny = Math.max(0, y - 1); ny <= Math.min(NY - 1, y + 1); ny++) for (let nx = Math.max(0, x - 1); nx <= Math.min(NX - 1, x + 1); nx++) todo[ny * NX + nx] = 1;
      }
      if (!any) return;
      for (let i = 0; i < NC; i++) { groundColor(p, i, c); base[i * 3] = c.r; base[i * 3 + 1] = c.g; base[i * 3 + 2] = c.b; }
      for (let i = 0; i < NC; i++) if (todo[i]) reshape(p, i % NX, (i / NX) | 0, survey);
      for (let i = 0; i < NC; i++) if (todo[i]) face(i % NX, (i / NX) | 0);
      geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true; geo.index!.needsUpdate = true; tintMap.needsUpdate = true;
    },
    drape(i, lift, out) {
      const gx0 = (i % NX) * G, gy0 = ((i / NX) | 0) * G;
      for (let gy = gy0; gy < gy0 + G; gy++) for (let gx = gx0; gx < gx0 + G; gx++) {
        const k = (gy * GW + gx) * 6;
        for (let n = 0; n < 6; n++) { const v = idx[k + n] * 3; out.push(pos[v], pos[v + 1] + lift, pos[v + 2]); }
      }
    },
    pick(p, origin, dir) { return castRay(p.h, roads, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, high + 0.3, low); },
  };
}
