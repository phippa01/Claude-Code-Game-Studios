// The 3D view's kit: colours, materials and the few solid shapes every model is built from.
// three.js r186. Nothing in here knows about the mine.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** A colour from a hex string. */
export const col = (hex: string): THREE.Color => new THREE.Color(hex);

/** A repeatable number in 0..1 from two whole numbers and a channel. */
export const hash = (x: number, y: number, k = 0): number => {
  let h = Math.imul(x * 374761393 + y * 668265263 + k * 2246822519, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** Smooth noise in 0..1: the hash on a lattice, blended between its points. wrap makes it tile. */
export const smooth = (x: number, y: number, k: number, wrap = 0): number => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const at = (ix: number, iy: number): number => hash(wrap ? ((ix % wrap) + wrap) % wrap : ix, wrap ? ((iy % wrap) + wrap) % wrap : iy, k);
  const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};

/** A lit surface: how rough it is (1 is chalk, 0 a mirror) and how much like bare metal. */
const lam = (hex: string, rough = 0.85, metal = 0): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });
/** A surface that shines by itself, whatever the light: lamps, glowing metal. Brighter than white, so it blooms. */
const glow = (hex: string, power = 1): THREE.MeshBasicMaterial => { const m = new THREE.MeshBasicMaterial({ color: hex }); m.color.multiplyScalar(power); return m; };

/** Every material the models share. */
export const M = {
  yellow: lam('#e9b114', 0.5, 0.15), yellowDark: lam('#b9850c', 0.55, 0.15), steel: lam('#3c4046', 0.55, 0.6), tyre: lam('#17171a', 0.95), hub: lam('#c9a227', 0.5, 0.4), glass: lam('#1d2f3a', 0.08, 0.7), white: lam('#ebe8e1', 0.6, 0.05),
  concrete: lam('#a19f98', 0.95), belt: lam('#26262a', 0.9), rail: lam('#6a625a', 0.4, 0.8), sleeper: lam('#4a3b30', 0.95), ballast: lam('#8d857c', 1),
  loco: lam('#d5622a', 0.45, 0.2), locoDark: lam('#8f3f1b', 0.5, 0.2), wagon: lam('#6e3a2c', 0.7, 0.3), flat: lam('#4f5357', 0.6, 0.5),
  ore: lam('#5e5478', 0.95), coal: lam('#1c1d22', 0.7), waste: lam('#94705a', 1), slab: lam('#b9c0c6', 0.32, 0.9),
  clad: lam('#cfc8b6', 0.6, 0.25), cladDark: lam('#a9a393', 0.6, 0.25), roof: lam('#6f8797', 0.45, 0.4), frame: lam('#a9b0b3', 0.45, 0.65), dark: lam('#24262a', 0.6, 0.4), rust: lam('#8a4a34', 0.9, 0.2), brick: lam('#7a5547', 0.95),
  trunk: lam('#d9d2c2', 0.9), leaf: lam('#6f8a4a', 0.9), rock: lam('#8f6f5c', 1), cloud: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, fog: false, depthWrite: false }),
  lamp: glow('#fff6d8'), beacon: glow('#ffb020', 2.2), hot: glow('#ff8a2a', 2), red: glow('#ff3b30', 2), paint: lam('#f2c21b', 0.6),
  hivis: lam('#ff6a14', 0.8), lime: lam('#c8e83a', 0.8), skin: lam('#c99a78', 0.9), navy: lam('#27334a', 0.9), tank: lam('#d8dde0', 0.75, 0.1), chrome: lam('#d5dadd', 0.22, 0.9), flag: lam('#ff5a1f', 0.8),
};

const LAMP = col('#fff2cf'), CLOUD_DAY = col('#ffffff'), CLOUD_NIGHT = col('#1b2233');
/** How dark it is, for anything that lights up at night: 0 by day, 1 at night. */
export const light = { dark: 0 };
/** Turns the lamps up as it gets dark (dark is 0 by day, 1 at night) and dims what the sun lit. */
export function setDark(dark: number): void {
  light.dark = dark;
  M.lamp.color.copy(LAMP).multiplyScalar(0.9 + 5 * dark);
  M.cloud.color.copy(CLOUD_DAY).lerp(CLOUD_NIGHT, dark);
}

/** A box with shadows, placed by its middle. */
export function box(w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

/** An upright cylinder (or a cone, with a different top) with shadows, placed by its middle. */
export function cyl(rTop: number, rBottom: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, sides = 14): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, sides), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  return m;
}

/** A wheel or drum lying on its side, its axle along z (or along x). */
export function drum(r: number, w: number, mat: THREE.Material, x = 0, y = 0, z = 0, sides = 16, alongX = false): THREE.Mesh {
  const m = cyl(r, r, w, mat, x, y, z, sides);
  if (alongX) m.rotation.z = Math.PI / 2; else m.rotation.x = Math.PI / 2;
  return m;
}

/** A ball, squashed if asked, with shadows. */
export function blob(r: number, mat: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 7), mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true;
  return m;
}

/** A ridged roof, its ridge running along z; turn it a quarter for a ridge along x. */
export function gable(w: number, d: number, rise: number, mat: THREE.Material, x: number, y: number, z: number, alongX = false): THREE.Mesh {
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, rise); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }); geo.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  if (alongX) m.rotation.y = Math.PI / 2;
  return m;
}

/** A square funnel: a bin's bottom, or a hopper. */
export function funnel(top: number, bottom: number, h: number, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const m = cyl(top * Math.SQRT1_2, bottom * Math.SQRT1_2, h, mat, x, y, z, 4);
  m.rotation.y = Math.PI / 4;
  return m;
}

/** A group holding the parts given. */
export function group(...parts: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  if (parts.length) g.add(...parts);
  return g;
}

/**
 * Welds parts that never move against each other into one mesh for each material, so a
 * machine built from hundreds of small shapes is drawn as a handful. The parts must be made
 * of the kit's boxes, cylinders and balls.
 */
export function weld(...parts: THREE.Object3D[]): THREE.Group {
  const holder = group(...parts), by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  holder.updateMatrixWorld(true);
  holder.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const list = by.get(m.material as THREE.Material) ?? [];
    list.push(m.geometry.clone().applyMatrix4(m.matrixWorld)); by.set(m.material as THREE.Material, list);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of by) { const mesh = new THREE.Mesh(mergeGeometries(geos), mat); mesh.castShadow = true; mesh.receiveShadow = true; out.add(mesh); }
  return out;
}

/** Builds a part the first time it is asked for, and after that hands out copies that share its shapes. */
export function once(make: () => THREE.Group): () => THREE.Group {
  let made: THREE.Group | null = null;
  return () => (made ??= make()).clone();
}

/**
 * Makes a see-through material fade toward its outline, so a ball of it reads as a soft puff
 * of dust or smoke and not as a solid shape. For materials lit the simple (Lambert) way.
 */
export function soft<T extends THREE.Material>(mat: T, power = 1.5): T {
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n\tdiffuseColor.a *= pow( abs( dot( normal, normalize( vViewPosition ) ) ), ${power.toFixed(2)} );`);
  };
  return mat;
}

const RAM = new THREE.CylinderGeometry(1, 1, 1, 8); RAM.rotateZ(-Math.PI / 2); RAM.translate(0.5, 0, 0);
/** A hydraulic ram between two points that move: a fat barrel fixed at one end and a bright rod that reaches the other. */
export interface Ram { set(ax: number, ay: number, bx: number, by: number): void }
/** Adds a ram to a part, lying in the part's x-y plane at depth z. set() moves its two ends. */
export function ram(parent: THREE.Object3D, z: number, barrel: number, r: number): Ram {
  const b = new THREE.Mesh(RAM, M.dark), rod = new THREE.Mesh(RAM, M.chrome);
  b.castShadow = true; rod.castShadow = true; parent.add(b, rod);
  return {
    set(ax, ay, bx, by) {
      const a = Math.atan2(by - ay, bx - ax), len = Math.hypot(bx - ax, by - ay);
      b.position.set(ax, ay, z); b.rotation.z = a; b.scale.set(Math.min(barrel, len), r, r);
      rod.position.set(ax, ay, z); rod.rotation.z = a; rod.scale.set(len, r * 0.55, r * 0.55);
    },
  };
}
