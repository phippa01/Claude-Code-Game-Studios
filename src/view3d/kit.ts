// The 3D view's kit: colours, materials and the few solid shapes every model is built from.
// three.js r186. Nothing in here knows about the mine.

import * as THREE from 'three';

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

const lam = (hex: string): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color: hex });
/** A surface that shines by itself, whatever the light: lamps, glowing metal. */
const glow = (hex: string): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: hex, toneMapped: false });

/** Every material the models share. */
export const M = {
  yellow: lam('#e9b114'), yellowDark: lam('#b9850c'), steel: lam('#3c4046'), tyre: lam('#17171a'), hub: lam('#c9a227'), glass: lam('#1d2f3a'), white: lam('#ebe8e1'),
  concrete: lam('#a19f98'), belt: lam('#26262a'), rail: lam('#6a625a'), sleeper: lam('#4a3b30'), ballast: lam('#8d857c'),
  loco: lam('#d5622a'), locoDark: lam('#8f3f1b'), wagon: lam('#6e3a2c'), flat: lam('#4f5357'),
  ore: lam('#5e5478'), coal: lam('#1c1d22'), waste: lam('#94705a'), slab: lam('#b9c0c6'),
  clad: lam('#cfc8b6'), cladDark: lam('#a9a393'), roof: lam('#6f8797'), frame: lam('#a9b0b3'), dark: lam('#24262a'), rust: lam('#8a4a34'), brick: lam('#7a5547'),
  trunk: lam('#d9d2c2'), leaf: lam('#6f8a4a'), rock: lam('#8f6f5c'), cloud: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, fog: false, depthWrite: false }),
  lamp: glow('#fff6d8'), beacon: glow('#ffb020'), hot: glow('#ff8a2a'), red: glow('#ff3b30'), paint: lam('#f2c21b'),
};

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
