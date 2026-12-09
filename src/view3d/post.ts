// The finishing passes over each frame (three.js r186 add-ons): the scene is drawn into an
// off-screen picture, corners and creases are darkened where light would not reach (ambient
// occlusion), anything brighter than white is given a soft glow (bloom), and the result is
// squeezed into the screen's range. Design: design/game-brief.md (cinematic lighting).

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** The finishing passes: draw a frame through them, and keep them the size of the canvas. */
export interface Post {
  render(): void;
  resize(w: number, h: number, ratio: number): void;
}

/** Builds the passes for a scene and its camera. */
export function makePost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Post {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, 4, 4);
  ao.updateGtaoMaterial({ radius: 1.5, distanceExponent: 1.2, thickness: 1.2, scale: 1.15, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {
    render() { composer.render(); },
    resize(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
  };
}
