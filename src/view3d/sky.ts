// The sky and the light (three.js r186): a dome whose colours follow the hour, the sun by day
// and the moon by night as one shadow-casting light, the soft light from the sky, the haze,
// and a blurred copy of the sky that shiny surfaces reflect. Design: design/game-brief.md
// (cinematic lighting, day and night).

import * as THREE from 'three';
import { DAWN, DUSK, sunHeight } from '../pit/clock';
import { col } from './kit';

/** The sky at four moments; every hour is a blend of these. */
const SKY = {
  day: { top: col('#3f7fd0'), horizon: col('#d9c6a8'), light: col('#fff0d6'), power: 3.0, sky: col('#dbe8ff'), ground: col('#b07a55'), fill: 1.25 },
  low: { top: col('#4a6fae'), horizon: col('#f2b57e'), light: col('#ffb56e'), power: 2.3, sky: col('#e8d6c8'), ground: col('#a86a48'), fill: 0.9 },
  dusk: { top: col('#232c58'), horizon: col('#d9704a'), light: col('#ff8a4a'), power: 0, sky: col('#8a86a8'), ground: col('#6a4a44'), fill: 0.55 },
  night: { top: col('#050814'), horizon: col('#18213c'), light: col('#a9c0ff'), power: 1.0, sky: col('#6f86c2'), ground: col('#34344a'), fill: 0.78 },
};
const EARTH = col('#9a5236');
/** How far the light stands from what it lights, and half the width its shadows cover. */
const REACH = 190, SHADOW = 125, SHADOW_MAP = 4096;
const smoothstep = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize( position );
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;
const FRAG = `
uniform vec3 top; uniform vec3 horizon; uniform vec3 earth; uniform vec3 sunCol; uniform vec3 sunDir; uniform vec3 moonDir;
uniform float sunPower; uniform float dark;
varying vec3 vDir;
void main() {
  vec3 d = normalize( vDir );
  vec3 c = mix( horizon, top, pow( clamp( d.y / 0.45, 0.0, 1.0 ), 0.65 ) );
  c = mix( c, earth, smoothstep( 0.0, -0.12, d.y ) );
  float s = max( dot( d, sunDir ), 0.0 );
  c += sunCol * sunPower * ( smoothstep( 0.9994, 0.9998, s ) * 30.0 + pow( s, 90.0 ) * 0.5 + pow( s, 8.0 ) * 0.16 ) * step( -0.02, d.y );
  if ( dark > 0.01 ) {
    vec3 g = floor( d * 210.0 );
    float r = fract( sin( dot( g, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
    c += vec3( 0.8, 0.86, 1.0 ) * step( 0.9972, r ) * ( 0.4 + 0.6 * fract( r * 91.7 ) ) * dark * smoothstep( 0.03, 0.3, d.y ) * 1.6;
    float m = max( dot( d, moonDir ), 0.0 );
    c += vec3( 0.75, 0.82, 1.0 ) * dark * ( smoothstep( 0.9996, 0.9998, m ) * 5.0 + pow( m, 300.0 ) * 0.25 );
  }
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** The sky: what the view asks of it each frame. */
export interface Sky {
  /** 0 in full daylight, 1 in the dark: how far the lamps are turned up. */
  dark: number;
  /** Sets the sky, the light and the haze for an hour of the day, round the point the camera looks at. */
  set(hour: number, camera: THREE.Camera, tx: number, tz: number): void;
}

/** Builds the sky and its lights into a scene. */
export function makeSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer): Sky {
  const uniforms = {
    top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, earth: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, moonDir: { value: new THREE.Vector3(0.35, 0.72, 0.6).normalize() }, sunPower: { value: 1 }, dark: { value: 0 },
  };
  const domeMat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1900, 32, 20), domeMat);
  dome.frustumCulled = false; dome.renderOrder = -2; scene.add(dome);
  const fog = new THREE.Fog('#dcc7a8', 260, 950);
  scene.fog = fog; scene.background = fog.color;
  const hemi = new THREE.HemisphereLight('#dbe8ff', '#b07a55', 1.7);
  const light = new THREE.DirectionalLight('#fff0d2', 2.6);
  light.castShadow = true;
  light.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP); light.shadow.intensity = 0.8; light.shadow.bias = -0.0006; light.shadow.normalBias = 0.07;
  Object.assign(light.shadow.camera, { left: -SHADOW, right: SHADOW, top: SHADOW, bottom: -SHADOW, near: 10, far: 520 });
  scene.add(hemi, light, light.target);
  // what shiny things reflect: the dome alone, blurred, made again as the sky changes
  const pmrem = new THREE.PMREMGenerator(renderer), domeOnly = new THREE.Scene(), mirror = new THREE.Mesh(dome.geometry, domeMat);
  domeOnly.add(mirror);
  let env: THREE.WebGLRenderTarget | null = null, envAt = 99;
  const dir = new THREE.Vector3(), c = new THREE.Color();
  const mix3 = (out: THREE.Color, k: 'top' | 'horizon' | 'light' | 'sky' | 'ground', day: number, low: number, dusk: number): THREE.Color =>
    out.copy(SKY.night[k]).lerp(c.copy(SKY.day[k]).lerp(SKY.low[k], low), day).lerp(SKY.dusk[k], dusk);

  const sky: Sky = {
    dark: 0,
    set(hour, camera, tx, tz) {
      const a = sunHeight(hour), day = smoothstep(-0.1, 0.14, a), low = 1 - smoothstep(0.12, 0.55, a), dusk = Math.exp(-((a / 0.13) ** 2)) * 0.85;
      sky.dark = 1 - smoothstep(-0.08, 0.2, a);
      mix3(uniforms.top.value, 'top', day, low, dusk * 0.6); mix3(uniforms.horizon.value, 'horizon', day, low, dusk);
      uniforms.earth.value.copy(EARTH).multiplyScalar(0.12 + 0.75 * day);
      mix3(hemi.color, 'sky', day, low, dusk); mix3(hemi.groundColor, 'ground', day, low, dusk);
      hemi.intensity = SKY.night.fill + (SKY.day.fill + (SKY.low.fill - SKY.day.fill) * low - SKY.night.fill) * day + 0.45 * dusk;
      fog.color.copy(uniforms.horizon.value); fog.near = 260 - 90 * sky.dark; fog.far = 950 - 250 * sky.dark;
      // the sun climbs from the east, stands to the north at noon and sets in the west
      const th = (Math.max(DAWN, Math.min(DUSK, hour)) - DAWN) / (DUSK - DAWN) * Math.PI;
      uniforms.sunDir.value.set(Math.cos(th), Math.max(0, a) * 0.95 + Math.min(0, a) * 0.4, -0.42 * Math.sin(th) - 0.12).normalize();
      const up = smoothstep(-0.05, 0.28, a), moon = smoothstep(0.05, 0.22, -a);
      uniforms.sunCol.value.copy(SKY.day.light).lerp(SKY.low.light, low); uniforms.sunPower.value = smoothstep(-0.06, 0.05, a); uniforms.dark.value = sky.dark;
      if (a > -0.05) { dir.copy(uniforms.sunDir.value); dir.y = Math.max(dir.y, 0.16); dir.normalize(); light.color.copy(SKY.day.light).lerp(SKY.low.light, low); light.intensity = (SKY.day.power + (SKY.low.power - SKY.day.power) * low) * up; }
      else { dir.copy(uniforms.moonDir.value); light.color.copy(SKY.night.light); light.intensity = SKY.night.power * moon; }
      const grid = SHADOW * 2 / SHADOW_MAP * 8; // the light moves in steps, so shadow edges do not crawl
      light.target.position.set(Math.round(tx / grid) * grid, 0, Math.round(tz / grid) * grid); light.position.copy(light.target.position).addScaledVector(dir, REACH);
      dome.position.copy(camera.position);
      if (Math.abs(a - envAt) > 0.03) {
        envAt = a;
        const next = pmrem.fromScene(domeOnly, 0, 1, 4000);
        scene.environment = next.texture; scene.environmentIntensity = 0.55;
        env?.dispose(); env = next;
      }
    },
  };
  return sky;
}
