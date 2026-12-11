// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
//
// The 3D view: outback terrain, lease grid, survey heat maps, rigs, wells and flares, pipes,
// compressors and the three buyers. It only reads the sim's state; it never changes it.
// Every model is built from three.js shapes in code (no downloaded models yet: Blender ones come later).
// Scale is a model railway: the map is in km, buildings are drawn far bigger than life so they read.
(function () {
  'use strict';
  const T3 = THREE;
  const PAL = { // the art bible's palette (ART_BIBLE.md)
    ochre: 0xb4774a, red: 0x9a4c2c, sand: 0xd9a46c, salt: 0xe7dcc6, spinifex: 0x9c9456, mulga: 0x5f6b3b,
    gumLeaf: 0x6f7d4a, gumBark: 0xdcd6c8, rock: 0x7a3a24, steel: 0x9aa4ab, darkSteel: 0x5c656c,
    pipe: 0xf2c230, valve: 0xc0392b, white: 0xeeeae2, concrete: 0xb9b4aa, roofRed: 0x9c3b2a, roofGreen: 0x4f6b4a,
  };

  // ---- Deterministic noise for the landscape (the same basin every run) ----
  function hash(i, j) { let h = (i * 374761393 + j * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, z) {
    const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
  function fbm(x, z) { return vnoise(x, z) * 0.55 + vnoise(x * 2.1, z * 2.1) * 0.28 + vnoise(x * 4.3, z * 4.3) * 0.17; }
  const creekZ = x => -18 + 9 * Math.sin(x / 16) + 4 * Math.sin(x / 7 + 1);
  /** Ground height in world units at (x, z). */
  function heightAt(x, z) {
    let h = 0.9 * Math.sin(x * 0.045 + 1.3) * Math.cos(z * 0.05) + 0.45 * Math.sin((x + z) * 0.08);
    h += 1.4 * (fbm(x / 14, z / 14) - 0.5) + 0.35 * (fbm(x / 3.5, z / 3.5) - 0.5);
    // a low range of red hills to the north-east, and a mesa line in the far south-west
    h += 4.2 * Math.max(0, fbm(x / 9 + 3, z / 9) - 0.55) * smooth(30, 70, 120 - Math.hypot(x - 75, z - 90));
    h += 3.2 * smooth(0.6, 0.75, fbm(x / 10 - 5, z / 10 + 2)) * smooth(40, 80, 110 - Math.hypot(x + 80, z + 75));
    const dz = z - creekZ(x);
    h -= 1.1 * Math.exp(-(dz * dz) / (2 * 1.2 * 1.2));
    return h;
  }
  function smooth(a, b, v) { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }

  let renderer, scene, camera, controls, composer, bloom, sun, hemi, moon, sky, stars, terrain, cheap = false;
  const groups = {};
  const raycaster = new T3.Raycaster(), ndc = new T3.Vector2();
  let canvasEl;

  // ---- Shared materials ----
  const mats = {};
  function mat(name, color, opts) { if (!mats[name]) mats[name] = new T3.MeshStandardMaterial(Object.assign({ color, roughness: 0.75, metalness: 0.1 }, opts || {})); return mats[name]; }
  function box(w, h, d, m, x = 0, y = 0, z = 0) { const o = new T3.Mesh(new T3.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; }
  function cyl(rt, rb, h, m, x = 0, y = 0, z = 0, seg = 12) { const o = new T3.Mesh(new T3.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o; }
  function sph(r, m, x = 0, y = 0, z = 0) { const o = new T3.Mesh(new T3.SphereGeometry(r, 16, 12), m); o.position.set(x, y, z); o.castShadow = true; return o; }
  function beam(a, b, t, m) { // a thin box between two points
    const va = new T3.Vector3(...a), vb = new T3.Vector3(...b), len = va.distanceTo(vb);
    const o = new T3.Mesh(new T3.BoxGeometry(t, len, t), m);
    o.position.copy(va).add(vb).multiplyScalar(0.5);
    o.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), vb.clone().sub(va).normalize());
    o.castShadow = true; return o;
  }

  // ---- Textures drawn in code ----
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T3.CanvasTexture(c); t.colorSpace = T3.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(repeat, repeat); }
    t.anisotropy = 4; return t;
  }
  let flameTex, glowTex, dashTex;
  function makeTextures() {
    flameTex = canvasTex(64, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h * 0.72, 2, w / 2, h * 0.6, h * 0.55);
      gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.18, 'rgba(255,214,110,0.95)');
      gr.addColorStop(0.45, 'rgba(255,128,30,0.6)'); gr.addColorStop(1, 'rgba(200,40,0,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(w / 2, h * 0.6, w * 0.45, h * 0.5, 0, 0, Math.PI * 2); g.fill();
    });
    glowTex = canvasTex(128, 128, (g, w) => {
      const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,170,70,0.9)'); gr.addColorStop(0.35, 'rgba(255,120,40,0.35)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, w);
    });
    dashTex = canvasTex(64, 8, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.0)');
      gr.addColorStop(0.85, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    dashTex.wrapS = T3.RepeatWrapping; dashTex.colorSpace = T3.NoColorSpace;
  }

  // ---- Setup ----
  function init(canvas, opts) {
    canvasEl = canvas; cheap = !!opts.cheap;
    renderer = new T3.WebGLRenderer({ canvas, antialias: !cheap, powerPreference: 'high-performance' });
    renderer.setPixelRatio(cheap ? 0.5 : Math.min(2, devicePixelRatio || 1));
    renderer.toneMapping = T3.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = !cheap; renderer.shadowMap.type = T3.PCFShadowMap;
    scene = new T3.Scene();
    scene.fog = new T3.Fog(0xd8b58f, 140, 380);
    camera = new T3.PerspectiveCamera(40, 1, 0.3, 5000);
    camera.position.set(-30, 62, 72);
    controls = new T3.MapControls(camera, canvas);
    controls.target.set(-28, 0, 14);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 6; controls.maxDistance = 170; controls.maxPolarAngle = 1.25; controls.minPolarAngle = 0.35;
    controls.screenSpacePanning = false; controls.zoomToCursor = true;
    controls.update();
    makeTextures();

    hemi = new T3.HemisphereLight(0xcfe3ff, 0x8a5a3a, 0.9); scene.add(hemi);
    sun = new T3.DirectionalLight(0xfff0d6, 2.6); sun.castShadow = !cheap;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    const sc = sun.shadow.camera; sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 400; sc.updateProjectionMatrix();
    scene.add(sun, sun.target);
    moon = new T3.DirectionalLight(0x8fa8ff, 0.0); scene.add(moon, moon.target);

    sky = new T3.Sky(); sky.scale.setScalar(4000); scene.add(sky);
    const su = sky.material.uniforms; su.turbidity.value = 6; su.rayleigh.value = 1.4; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.82;
    makeStars();
    buildTerrain();
    buildVegetation();
    buildGrid();
    for (const k of ['blocks', 'heat', 'wells', 'pipes', 'nodes', 'buyers', 'fx', 'ui']) { groups[k] = new T3.Group(); scene.add(groups[k]); }
    buildBuyers();

    if (!cheap) {
      composer = new T3.EffectComposer(renderer);
      composer.addPass(new T3.RenderPass(scene, camera));
      bloom = new T3.UnrealBloomPass(new T3.Vector2(512, 512), 0.5, 0.6, 0.86);
      composer.addPass(bloom);
      composer.addPass(new T3.OutputPass());
    }
    resize();
    addEventListener('resize', resize);
  }
  function resize() {
    const w = canvasEl.clientWidth || innerWidth, h = canvasEl.clientHeight || innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (composer) composer.setSize(w, h);
  }

  function makeStars() {
    const n = 1500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = hash(i, 11), v = hash(i, 23) * 0.9 + 0.08;
      const th = u * Math.PI * 2, ph = Math.acos(v);
      pos.set([Math.sin(ph) * Math.cos(th) * 1500, Math.cos(ph) * 1500, Math.sin(ph) * Math.sin(th) * 1500], i * 3);
    }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(pos, 3));
    stars = new T3.Points(g, new T3.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(stars);
  }

  function buildTerrain() {
    const size = 340, seg = cheap ? 170 : 340;
    const geo = new T3.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position, col = new Float32Array(p.count * 3), c = new T3.Color(), tmp = new T3.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = heightAt(x, z);
      p.setY(i, h);
      const n = fbm(x / 13, z / 13), n2 = vnoise(x / 1.7, z / 1.7);
      c.setHex(PAL.ochre).lerp(tmp.setHex(PAL.red), smooth(0.45, 0.8, n) * 0.55);
      c.lerp(tmp.setHex(PAL.sand), smooth(0.5, 0.2, n) * 0.55);
      const dz = z - creekZ(x), creek = Math.exp(-(dz * dz) / (2 * 2.2 * 2.2));
      c.lerp(tmp.setHex(PAL.salt), creek * 0.75);
      c.lerp(tmp.setHex(PAL.rock), smooth(1.5, 3.5, h) * 0.7);
      c.lerp(tmp.setHex(PAL.spinifex), smooth(0.62, 0.8, n2) * 0.35);
      c.multiplyScalar(0.94 + 0.12 * n2);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new T3.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const grain = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        const v = 150 + Math.floor(hash(i, 5) * 105); g.fillStyle = `rgb(${v},${v},${v})`;
        g.fillRect(hash(i, 1) * w, hash(i, 2) * h, 1 + hash(i, 3) * 2, 1 + hash(i, 4) * 2);
      }
    }, 90);
    terrain = new T3.Mesh(geo, new T3.MeshStandardMaterial({ vertexColors: true, map: grain, roughness: 0.97, metalness: 0 }));
    terrain.receiveShadow = true; terrain.name = 'terrain';
    scene.add(terrain);
  }

  function scatter(count, geo, material, place) {
    const m = new T3.InstancedMesh(geo, material, count); m.castShadow = !cheap; m.receiveShadow = true;
    const o = new T3.Object3D(); let k = 0;
    for (let i = 0; k < count && i < count * 6; i++) {
      const r = place(i); if (!r) continue;
      o.position.set(r.x, heightAt(r.x, r.z) + (r.y || 0), r.z); o.rotation.set(0, r.rot || 0, 0); o.scale.set(r.s, r.sy || r.s, r.s); o.updateMatrix();
      m.setMatrixAt(k++, o.matrix);
      if (r.color) m.setColorAt(k - 1, r.color);
    }
    m.count = k; scene.add(m); return m;
  }
  function buildVegetation() {
    const span = 120, rnd = (i, s) => hash(i, s) * 2 - 1;
    const tint = new T3.Color();
    // spinifex hummocks
    scatter(cheap ? 1800 : 7000, new T3.IcosahedronGeometry(0.32, 1), mat('spin', PAL.spinifex, { roughness: 1, flatShading: true }), i => {
      const x = rnd(i, 31) * span, z = rnd(i, 37) * span;
      if (vnoise(x / 5, z / 5) < 0.42) return null;
      return { x, z, s: 0.9 + hash(i, 41) * 1.1, sy: 0.35 + hash(i, 43) * 0.2, y: 0.02, color: tint.setHSL(0.15 + hash(i, 9) * 0.04, 0.28, 0.38 + hash(i, 8) * 0.12).clone() };
    });
    // mulga shrubs: little dark cones
    const shrubs = [];
    for (let i = 0; i < (cheap ? 700 : 2400); i++) {
      const x = rnd(i, 51) * span, z = rnd(i, 53) * span;
      if (vnoise(x / 8 + 4, z / 8) < 0.55) continue;
      shrubs.push({ x, z, s: 0.8 + hash(i, 57) * 0.7, rot: hash(i, 59) * 6 });
    }
    scatter(shrubs.length, new T3.CylinderGeometry(0.03, 0.05, 0.6, 5), mat('mulgaBark', 0x4a3b2c), i => shrubs[i] && { ...shrubs[i], y: 0.3 });
    scatter(shrubs.length, new T3.IcosahedronGeometry(0.45, 0), mat('mulga', PAL.mulga, { roughness: 1, flatShading: true }), i => shrubs[i] && { ...shrubs[i], y: 0.7 * shrubs[i].s, sy: shrubs[i].s * 0.6 });
    // river red gums along the dry creek
    const trunks = [], crowns = [];
    for (let i = 0; i < 260; i++) {
      const x = rnd(i, 61) * span, z = creekZ(x) + rnd(i, 63) * 2.6;
      trunks.push({ x, z, s: 0.8 + hash(i, 67) * 0.6, i });
    }
    scatter(trunks.length, new T3.CylinderGeometry(0.06, 0.12, 1.3, 6), mat('bark', PAL.gumBark), i => trunks[i] && { ...trunks[i], y: 0.6 });
    scatter(trunks.length * 2, new T3.IcosahedronGeometry(0.55, 0), mat('gum', PAL.gumLeaf, { roughness: 0.95, flatShading: true }), i => {
      const t = trunks[i >> 1]; if (!t) return null;
      return { x: t.x + rnd(i, 71) * 0.35, z: t.z + rnd(i, 73) * 0.35, s: t.s * (0.8 + hash(i, 79) * 0.4), sy: t.s * 0.7, y: 1.3 * t.s + hash(i, 83) * 0.3, rot: hash(i, 89) * 6 };
    });
    // rocks
    scatter(cheap ? 200 : 700, new T3.DodecahedronGeometry(0.3, 0), mat('rock', PAL.rock, { roughness: 1, flatShading: true }), i => {
      const x = rnd(i, 91) * span, z = rnd(i, 93) * span;
      if (heightAt(x, z) < 0.6 && hash(i, 97) > 0.25) return null;
      return { x, z, s: 0.5 + hash(i, 99) * 1.4, sy: 0.5 + hash(i, 101), rot: hash(i, 103) * 6 };
    });
  }

  // ---- Lease grid ----
  const BLOCK = 20, HALF = 60;
  function lineOnGround(points, lift) {
    const out = [];
    for (let i = 0; i < points.length - 1; i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.8));
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
        out.push(x0, heightAt(x0, z0) + lift, z0, x1, heightAt(x1, z1) + lift, z1);
      }
    }
    return out;
  }
  function buildGrid() {
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const v = -HALF + k * BLOCK;
      pts.push(...lineOnGround([[v, -HALF], [v, HALF]], 0.08), ...lineOnGround([[-HALF, v], [HALF, v]], 0.08));
    }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pts, 3));
    scene.add(new T3.LineSegments(g, new T3.LineBasicMaterial({ color: 0x3b1d10, transparent: true, opacity: 0.45 })));
  }
  function blockFill(id, color, opacity, lift) {
    const b = Sim.blockBounds(id), seg = 20;
    const geo = new T3.PlaneGeometry(BLOCK, BLOCK, seg, seg); geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + b.x0 + BLOCK / 2, z = p.getZ(i) + b.z0 + BLOCK / 2; p.setXYZ(i, x, heightAt(x, z) + lift, z); }
    geo.computeVertexNormals();
    return new T3.Mesh(geo, new T3.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  }
  /** A survey heat map: blue (poor) through yellow to red (likely gas). */
  function heatMesh(id) {
    const b = Sim.blockBounds(id), res = 64;
    const tex = canvasTex(res, res, (g) => {
      const img = g.createImageData(res, res);
      for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
        const x = b.x0 + (i + 0.5) / res * BLOCK, z = b.z0 + (j + 0.5) / res * BLOCK;
        const c = Sim.surveyChance(x, z), col = heatColor(c);
        const o = (j * res + i) * 4; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 60 + c * 170;
      }
      g.putImageData(img, 0, 0);
      // contour every 20%
    });
    tex.magFilter = T3.LinearFilter;
    const m = blockFill(id, 0xffffff, 0.8, 0.14);
    m.material = new T3.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.7, depthWrite: false });
    // PlaneGeometry's v runs the other way to our z: flip
    tex.flipY = false;
    return m;
  }
  function heatColor(c) {
    const stops = [[0, [40, 70, 140]], [0.25, [60, 150, 170]], [0.45, [235, 215, 90]], [0.65, [245, 140, 40]], [0.85, [220, 40, 30]]];
    for (let k = 1; k < stops.length; k++) if (c <= stops[k][0]) {
      const [a, ca] = stops[k - 1], [bb, cb] = stops[k], t = (c - a) / (bb - a);
      return ca.map((v, i) => Math.round(v + (cb[i] - v) * t));
    }
    return stops[stops.length - 1][1];
  }

  // ---- Models ----
  function pad(w, d) { return box(w, 0.06, d, mat('pad', PAL.concrete, { roughness: 0.95 }), 0, 0.03, 0); }
  function fence(w, d, h = 0.22) {
    const g = new T3.Group(), m = mat('fence', 0x8d8f8c, { metalness: 0.4, roughness: 0.6 });
    for (const [x, z, ww, dd] of [[0, -d / 2, w, 0.02], [0, d / 2, w, 0.02], [-w / 2, 0, 0.02, d], [w / 2, 0, 0.02, d]]) g.add(box(ww, h, dd, m, x, h / 2, z));
    return g;
  }
  const RIVAL = 0x2f8fb3; // the rival's company colour (ART_BIBLE.md)
  function drillingRig(rival) {
    const g = new T3.Group(), steel = mat('steel', PAL.steel, { metalness: 0.55, roughness: 0.45 }), red = rival ? mat('rivalPaint', RIVAL) : mat('rigRed', 0xb5452a);
    g.add(pad(2.6, 2.6));
    g.add(box(1.5, 0.35, 1.5, mat('sub', PAL.darkSteel, { metalness: 0.5 }), 0, 0.24, 0));
    const H = 3.6, b = 0.55, t = 0.14;
    const legs = [[-b, -b], [b, -b], [b, b], [-b, b]];
    for (const [x, z] of legs) g.add(beam([x, 0.4, z], [x * 0.25, 0.4 + H, z * 0.25], 0.07, steel));
    for (let k = 0; k < 7; k++) { // cross bracing
      const y0 = 0.4 + k * H / 7, y1 = 0.4 + (k + 1) * H / 7, s0 = 1 - 0.75 * k / 7, s1 = 1 - 0.75 * (k + 1) / 7;
      for (let e = 0; e < 4; e++) {
        const [ax, az] = legs[e], [bx, bz] = legs[(e + 1) % 4];
        g.add(beam([ax * s0, y0, az * s0], [bx * s1, y1, bz * s1], 0.03, steel));
        g.add(beam([ax * s1, y1, az * s1], [bx * s1, y1, bz * s1], 0.03, steel));
      }
    }
    g.add(box(0.42, 0.2, 0.42, red, 0, 0.4 + H + 0.08, 0));
    const block = box(0.16, 0.28, 0.16, mat('yellow', PAL.pipe), 0, 2.2, 0); block.name = 'travel'; g.add(block);
    g.add(box(0.9, 0.55, 0.6, rival ? mat('rivalPaint', RIVAL) : mat('shed', PAL.white), 1.15, 0.33, 0.6));
    g.add(box(0.7, 0.45, 0.5, mat('gen', 0x3f6f8f), -1.1, 0.29, 0.7));
    g.add(cyl(0.03, 0.03, 0.4, mat('dark', 0x333333), -1.25, 0.7, 0.75));
    for (let k = 0; k < 4; k++) g.add(cyl(0.05, 0.05, 1.4, mat('pipeRack', 0x6d6d6d, { metalness: 0.6 }), 0.6 + k * 0.12, 0.12, -1.0, 8).rotateZ(Math.PI / 2));
    return g;
  }
  function wellhead(withFlare, rival) {
    const g = new T3.Group(), red = mat('valve', PAL.valve, { roughness: 0.5 }), yel = mat('yellow', PAL.pipe, { roughness: 0.5, metalness: 0.2 });
    g.add(pad(1.8, 1.8));
    g.add(cyl(0.12, 0.14, 0.3, mat('steel', PAL.steel), 0, 0.2, 0));
    g.add(cyl(0.1, 0.1, 0.65, red, 0, 0.62, 0));
    g.add(box(0.36, 0.12, 0.12, red, 0, 0.55, 0));
    for (const y of [0.45, 0.78]) { const w = cyl(0.13, 0.13, 0.03, mat('wheel', 0x2c2c2c), 0.2, y, 0); w.rotation.z = Math.PI / 2; g.add(w); }
    g.add(cyl(0.05, 0.05, 0.8, yel, 0.45, 0.55, 0).rotateZ(Math.PI / 2));
    const sep = cyl(0.2, 0.2, 0.9, mat('tank', PAL.white, { roughness: 0.4 }), 0.6, 0.35, -0.5); sep.rotation.z = Math.PI / 2; g.add(sep);
    g.add(box(0.5, 0.35, 0.35, rival ? mat('rivalPaint', RIVAL) : mat('hut', 0xd8cfb8), -0.55, 0.2, 0.5));
    if (withFlare) {
      const stack = cyl(0.04, 0.06, 2.0, mat('steel', PAL.steel), -0.7, 1.0, -0.6); g.add(stack);
      const flame = new T3.Sprite(new T3.SpriteMaterial({ map: flameTex, color: 0xffffff, blending: T3.AdditiveBlending, depthWrite: false, transparent: true }));
      flame.position.set(-0.7, 2.35, -0.6); flame.scale.set(0.45, 0.8, 1); flame.name = 'flame'; g.add(flame);
      const glow = new T3.Mesh(new T3.PlaneGeometry(5, 5), new T3.MeshBasicMaterial({ map: glowTex, transparent: true, blending: T3.AdditiveBlending, depthWrite: false, opacity: 0 }));
      glow.rotation.x = -Math.PI / 2; glow.position.set(-0.7, 0.1, -0.6); glow.name = 'glow'; g.add(glow);
    }
    return g;
  }
  function plugged() {
    const g = new T3.Group();
    g.add(pad(1.4, 1.4));
    g.add(cyl(0.14, 0.14, 0.25, mat('rust', 0x7b4a33, { roughness: 0.9 }), 0, 0.15, 0));
    g.add(box(0.03, 0.5, 0.03, mat('post', 0x5a4a3a), 0.45, 0.25, 0.45));
    g.add(box(0.32, 0.2, 0.02, mat('sign', 0xe8e0cc), 0.45, 0.5, 0.45));
    return g;
  }
  function compressor() {
    const g = new T3.Group();
    g.add(pad(2.4, 2.0)); g.add(fence(2.4, 2.0));
    g.add(box(1.2, 0.7, 0.8, mat('shedBlue', 0x6b8196, { roughness: 0.6, metalness: 0.3 }), -0.3, 0.38, 0));
    const roof = box(1.3, 0.08, 0.9, mat('roofGrey', 0x8f969c, { metalness: 0.5 }), -0.3, 0.78, 0); g.add(roof);
    g.add(box(0.7, 0.35, 0.6, mat('cooler', 0x9ea7ad, { metalness: 0.4 }), 0.7, 0.24, 0.2));
    for (const z of [0.05, 0.35]) g.add(cyl(0.12, 0.12, 0.04, mat('dark', 0x333333), 0.7, 0.43, z));
    g.add(cyl(0.05, 0.06, 1.3, mat('steel', PAL.steel), -0.7, 1.0, -0.25));
    g.add(cyl(0.06, 0.06, 1.8, mat('yellow', PAL.pipe), 0, 0.12, -0.7).rotateZ(Math.PI / 2));
    return g;
  }
  function junction() {
    const g = new T3.Group();
    g.add(box(0.5, 0.05, 0.5, mat('pad', PAL.concrete), 0, 0.03, 0));
    g.add(cyl(0.12, 0.12, 0.3, mat('yellow', PAL.pipe), 0, 0.2, 0));
    const w = cyl(0.12, 0.12, 0.03, mat('valve', PAL.valve), 0, 0.4, 0); g.add(w);
    return g;
  }
  function house(m, roofM, w = 0.6, d = 0.5) {
    const g = new T3.Group();
    g.add(box(w, 0.32, d, m, 0, 0.16, 0));
    const roof = new T3.Mesh(new T3.ConeGeometry(Math.hypot(w, d) * 0.55, 0.25, 4), roofM); roof.rotation.y = Math.PI / 4; roof.position.y = 0.44; roof.castShadow = true; g.add(roof);
    const win = new T3.Mesh(new T3.PlaneGeometry(0.14, 0.1), mat('window', 0x2a2f36, { emissive: 0xffb45a, emissiveIntensity: 0 }));
    win.position.set(0, 0.17, d / 2 + 0.005); win.name = 'window'; g.add(win);
    return g;
  }
  function town() {
    const g = new T3.Group();
    const walls = [mat('w1', 0xe9e2d0), mat('w2', 0xd9c7a5), mat('w3', 0xc9d1c8)], roofs = [mat('r1', PAL.roofRed), mat('r2', PAL.roofGreen), mat('r3', 0x8c8f93, { metalness: 0.4 })];
    let k = 0;
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 2; j++) {
      if (hash(i + 9, j + 4) < 0.25) continue;
      const h = house(walls[k % 3], roofs[(k * 7) % 3], 0.5 + hash(i, j) * 0.4, 0.45 + hash(j, i) * 0.2);
      h.position.set(i * 1.05 + (j % 2) * 0.3, 0, j * 1.1 - 1.6); h.rotation.y = (hash(i, j + 3) - 0.5) * 0.3; g.add(h); k++;
    }
    // main street
    const road = box(6.5, 0.02, 0.5, mat('road', 0x4a4540, { roughness: 1 }), 0, 0.01, -0.95); road.receiveShadow = true; g.add(road);
    // water tower
    const tw = new T3.Group();
    for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [0.25, 0.25], [-0.25, 0.25]]) tw.add(box(0.05, 1.6, 0.05, mat('steel', PAL.steel), x, 0.8, z));
    tw.add(cyl(0.45, 0.45, 0.6, mat('tankWhite', PAL.white), 0, 1.85, 0)); tw.add(cyl(0.05, 0.47, 0.2, mat('roofGrey', 0x8f969c), 0, 2.25, 0));
    tw.position.set(3.4, 0, 0.8); g.add(tw);
    // pub with a verandah
    const pub = house(mat('pub', 0xb7643e), mat('roofGrey', 0x8f969c), 1.2, 0.7); pub.position.set(-2.9, 0, -0.1); g.add(pub);
    // gas gate station where the pipe arrives
    const gate = new T3.Group(); gate.add(pad(1.4, 1.2)); gate.add(fence(1.4, 1.2, 0.18));
    gate.add(cyl(0.06, 0.06, 1.0, mat('yellow', PAL.pipe), 0, 0.15, 0).rotateZ(Math.PI / 2));
    gate.add(box(0.3, 0.3, 0.3, mat('valve', PAL.valve), 0.2, 0.2, 0.3));
    gate.position.set(0, 0, 0); g.add(gate);
    return g;
  }
  function fertPlant() {
    const g = new T3.Group();
    g.add(pad(6, 4.5)); g.add(fence(6, 4.5, 0.25));
    const white = mat('tankWhite', PAL.white, { roughness: 0.35 }), steel = mat('steel', PAL.steel, { metalness: 0.5 });
    g.add(cyl(0.45, 0.5, 4.2, mat('prill', 0xd6d2c6), -2, 2.1, -1.2, 16)); // prilling tower
    g.add(box(0.5, 0.4, 0.5, steel, -2, 4.4, -1.2));
    for (const x of [0.4, 1.6]) { // ammonia spheres on legs
      g.add(sph(0.6, white, x, 1.1, -1.2));
      for (let a = 0; a < 4; a++) g.add(box(0.06, 0.6, 0.06, steel, x + Math.cos(a * 1.57) * 0.42, 0.3, -1.2 + Math.sin(a * 1.57) * 0.42));
    }
    for (let i = 0; i < 3; i++) g.add(cyl(0.35, 0.35, 1.6, mat('silo', 0xb8bcbf, { metalness: 0.4 }), -0.6 + i * 0.8, 0.8, 1.2));
    g.add(box(2.2, 0.9, 1.2, mat('shedBlue', 0x6b8196, { metalness: 0.3 }), 1.6, 0.45, 1.1));
    const stack = cyl(0.12, 0.16, 3.2, steel, 2.5, 1.6, -0.2); g.add(stack);
    for (let k = 0; k < 6; k++) g.add(cyl(0.05, 0.05, 4.5, mat('yellow', PAL.pipe), 0, 0.5 + k * 0.08, 0.1).rotateZ(Math.PI / 2));
    g.userData.steam = [[2.5, 3.3, -0.2], [-2, 4.7, -1.2]];
    return g;
  }
  function powerStation() {
    const g = new T3.Group();
    g.add(pad(7, 5)); g.add(fence(7, 5, 0.25));
    g.add(box(4.2, 1.4, 1.8, mat('hall', 0xc9c3b5, { roughness: 0.6 }), -0.6, 0.7, 0));
    g.add(box(4.3, 0.1, 1.9, mat('roofGrey', 0x8f969c, { metalness: 0.5 }), -0.6, 1.45, 0));
    const bandW = mat('stackW', 0xf1efe9), bandR = mat('stackR', 0xb43a2e);
    for (const x of [-2.2, -1.0]) for (let k = 0; k < 6; k++) g.add(cyl(0.22 - k * 0.012, 0.24 - k * 0.012, 0.75, k % 2 ? bandR : bandW, x, 1.85 + k * 0.75, -1.4));
    // switchyard
    const steel = mat('steel', PAL.steel, { metalness: 0.5 });
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) g.add(box(0.06, 0.9, 0.06, steel, 1.9 + i * 0.4, 0.45, 0.6 + j * 0.9));
    for (let j = 0; j < 2; j++) g.add(box(1.4, 0.05, 0.05, steel, 2.5, 0.9, 0.6 + j * 0.9));
    g.add(box(0.8, 0.6, 0.6, mat('trafo', 0x55616b, { metalness: 0.4 }), 2.6, 0.3, -1.2));
    g.userData.steam = [[-2.2, 6.4, -1.4], [-1.0, 6.4, -1.4]];
    return g;
  }
  function pylonLine(from, to) { // transmission towers running off the map from the power station
    const g = new T3.Group(), steel = mat('steel', PAL.steel, { metalness: 0.5 });
    const n = 9;
    for (let k = 1; k <= n; k++) {
      const x = from[0] + (to[0] - from[0]) * k / n, z = from[1] + (to[1] - from[1]) * k / n;
      const p = new T3.Group();
      p.add(beam([-0.3, 0, 0], [0, 2.4, 0], 0.05, steel)); p.add(beam([0.3, 0, 0], [0, 2.4, 0], 0.05, steel));
      p.add(box(1.2, 0.05, 0.05, steel, 0, 2.0, 0));
      p.position.set(x, heightAt(x, z), z); p.rotation.y = Math.atan2(to[0] - from[0], to[1] - from[1]) + Math.PI / 2; g.add(p);
    }
    return g;
  }

  const buyerObjs = {};
  function placeOnGround(obj, x, z, rotY) { obj.position.set(x, heightAt(x, z), z); if (rotY) obj.rotation.y = rotY; return obj; }
  function buildBuyers() {
    for (const b of CONFIG.buyers) {
      const m = b.id === 'town' ? town() : b.id === 'fert' ? fertPlant() : powerStation();
      placeOnGround(m, b.x, b.z, b.id === 'power' ? 0.4 : b.id === 'fert' ? -0.3 : 0.2);
      m.scale.setScalar(1.7);
      groups.buyers.add(m); buyerObjs[b.id] = m;
      flattenUnder(m);
    }
    groups.buyers.add(pylonLine([46, -44], [90, -80]));
    smokes = [];
    for (const b of CONFIG.buyers) for (const s of (buyerObjs[b.id].userData.steam || [])) smokes.push(makeSteam(buyerObjs[b.id], s));
  }
  function flattenUnder() { /* pads sit on the terrain; slight floating is hidden by the pad thickness */ }
  let smokes = [];
  function makeSteam(parent, at) {
    const puffs = [];
    for (let i = 0; i < 6; i++) {
      const sp = new T3.Sprite(new T3.SpriteMaterial({ map: glowTex, color: 0xf5f1ea, transparent: true, opacity: 0.0, depthWrite: false }));
      sp.position.set(...at); parent.add(sp); puffs.push({ sp, phase: i / 6, base: at });
    }
    return puffs;
  }

  // ---- Syncing the sim's state into the scene ----
  const wellObjs = new Map(), nodeObjs = new Map(), pipeObjs = new Map(), blockObjs = new Map();
  let lastSig = '';
  function sync(s) {
    // blocks: owned outline fill + heat maps
    for (const b of s.blocks) {
      const key = b.id, have = blockObjs.get(key) || {};
      if (b.owned && !have.owned) {
        have.owned = blockFill(b.id, 0xf2c230, 0.07, 0.1); have.owned.material = new T3.MeshLambertMaterial({ color: 0xf2c230, transparent: true, opacity: 0.05, depthWrite: false }); groups.blocks.add(have.owned);
        const pts = []; const bb = Sim.blockBounds(b.id);
        pts.push(...lineOnGround([[bb.x0 + 0.2, bb.z0 + 0.2], [bb.x1 - 0.2, bb.z0 + 0.2], [bb.x1 - 0.2, bb.z1 - 0.2], [bb.x0 + 0.2, bb.z1 - 0.2], [bb.x0 + 0.2, bb.z0 + 0.2]], 0.14));
        const lg = new T3.BufferGeometry(); lg.setAttribute('position', new T3.Float32BufferAttribute(pts, 3));
        have.border = new T3.LineSegments(lg, new T3.LineBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.9 }));
        groups.blocks.add(have.border);
        for (const [x, z] of [[bb.x0 + 0.4, bb.z0 + 0.4], [bb.x1 - 0.4, bb.z0 + 0.4], [bb.x1 - 0.4, bb.z1 - 0.4], [bb.x0 + 0.4, bb.z1 - 0.4]]) {
          const post = box(0.12, 0.8, 0.12, mat('peg', 0xf2c230), 0, 0.4, 0); groups.blocks.add(placeOnGround(post, x, z));
        }
      }
      if (b.surveyed && !have.heat) { have.heat = heatMesh(b.id); groups.heat.add(have.heat); }
      blockObjs.set(key, have);
    }
    // wells
    for (const w of s.wells) {
      let o = wellObjs.get(w.id);
      const want = w.status === 'drilling' ? 'rig' : w.status === 'dud' ? 'dud' : 'well';
      if (!o || o.kind !== want) {
        if (o) groups.wells.remove(o.obj);
        const obj = want === 'rig' ? drillingRig() : want === 'dud' ? plugged() : wellhead(true);
        placeOnGround(obj, w.x, w.z, hash(w.id, 3) * 6);
        obj.scale.setScalar(1.35);
        if (want !== 'rig' && o && o.kind === 'rig') puff(w.x, w.z, want === 'dud' ? 0x8a6a50 : 0xffc060);
        o = { kind: want, obj }; wellObjs.set(w.id, o); groups.wells.add(obj);
      }
      o.status = w.status;
    }
    // nodes (junctions, compressors)
    for (const n of s.nodes) {
      if (n.kind !== 'junction' && n.kind !== 'compressor') continue;
      let o = nodeObjs.get(n.id);
      if (!o || o.kind !== n.kind) {
        if (o) groups.nodes.remove(o.obj);
        const obj = n.kind === 'compressor' ? compressor() : junction();
        placeOnGround(obj, n.x, n.z, hash(n.id, 5) * 6); obj.scale.setScalar(1.35);
        o = { kind: n.kind, obj }; nodeObjs.set(n.id, o); groups.nodes.add(obj);
      }
    }
    for (const [id, o] of nodeObjs) if (!s.nodes.some(n => n.id === id)) { groups.nodes.remove(o.obj); nodeObjs.delete(id); }
    syncRival(s);
    // pipes
    const live = new Set();
    for (const p of s.pipes) {
      live.add(p.id);
      if (pipeObjs.has(p.id)) continue;
      const a = Sim.nodeById(s, p.a), b = Sim.nodeById(s, p.b);
      pipeObjs.set(p.id, makePipe(a, b, p.size));
    }
    for (const [id, o] of pipeObjs) if (!o.rival && !live.has(id)) { groups.pipes.remove(o.group); o.group.traverse(x => x.geometry && x.geometry.dispose()); pipeObjs.delete(id); }
  }
  // ---- The rival's land, wells and pipes (drawn in its own colour; its pipes are for show) ----
  const rivalBlocks = new Set(), rivalWells = new Map(), rivalPipes = new Set();
  function syncRival(s) {
    for (const b of s.blocks) if (b.rival && !rivalBlocks.has(b.id)) {
      rivalBlocks.add(b.id);
      const bb = Sim.blockBounds(b.id);
      const pts = lineOnGround([[bb.x0 + 0.2, bb.z0 + 0.2], [bb.x1 - 0.2, bb.z0 + 0.2], [bb.x1 - 0.2, bb.z1 - 0.2], [bb.x0 + 0.2, bb.z1 - 0.2], [bb.x0 + 0.2, bb.z0 + 0.2]], 0.14);
      const lg = new T3.BufferGeometry(); lg.setAttribute('position', new T3.Float32BufferAttribute(pts, 3));
      groups.blocks.add(new T3.LineSegments(lg, new T3.LineBasicMaterial({ color: 0x5cc3e6, transparent: true, opacity: 0.9 })));
      const fill = blockFill(b.id, RIVAL, 0.06, 0.1); fill.material = new T3.MeshLambertMaterial({ color: RIVAL, transparent: true, opacity: 0.07, depthWrite: false }); groups.blocks.add(fill);
      for (const [x, z] of [[bb.x0 + 0.4, bb.z0 + 0.4], [bb.x1 - 0.4, bb.z0 + 0.4], [bb.x1 - 0.4, bb.z1 - 0.4], [bb.x0 + 0.4, bb.z1 - 0.4]])
        groups.blocks.add(placeOnGround(box(0.12, 0.8, 0.12, mat('rivalPaint', RIVAL), 0, 0.4, 0), x, z));
      if (b.id !== [...rivalBlocks][0]) puffAt((bb.x0 + bb.x1) / 2, (bb.z0 + bb.z1) / 2);
    }
    const R = s.rival;
    R.wells.forEach((w, i) => {
      let o = rivalWells.get(w.id);
      const want = w.status === 'drilling' ? 'rig' : w.status === 'dud' ? 'dud' : 'well';
      if (!o || o.kind !== want) {
        if (o) groups.wells.remove(o.obj);
        const obj = want === 'rig' ? drillingRig(true) : want === 'dud' ? plugged() : wellhead(true, true);
        placeOnGround(obj, w.x, w.z, hash(w.id, 3) * 6); obj.scale.setScalar(1.35);
        o = { kind: want, obj, rival: true }; rivalWells.set(w.id, o); groups.wells.add(obj);
        wellObjs.set('r' + w.id, o);
      }
      if (want === 'well' && !rivalPipes.has(w.id)) { // join to the nearest earlier rival well, or its buyer's gate
        rivalPipes.add(w.id);
        const prev = R.wells.slice(0, i).filter(q => q.status === 'producing');
        const gate = CONFIG.buyers.find(c => c.id === w.to);
        let to = gate, d = Math.hypot(gate.x - w.x, gate.z - w.z);
        for (const q of prev) { const dq = Math.hypot(q.x - w.x, q.z - w.z); if (dq < d) { d = dq; to = q; } }
        const pipe = makePipe({ x: w.x, z: w.z }, { x: to.x, z: to.z }, 'small');
        pipe.pipeMat.color.setHex(0x6f8fa6); pipe.rival = true; pipeObjs.set('r' + w.id, pipe);
      }
    });
  }
  function puffAt(x, z) { puff(x, z, 0x8fd3ee); }
  function makePipe(a, b, size) {
    const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.ceil(len / 0.6));
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      pts.push(new T3.Vector3(x, heightAt(x, z) + (size === 'large' ? 0.32 : 0.24), z));
    }
    const curve = new T3.CatmullRomCurve3(pts, false, 'catmullrom', 0.1);
    const r = size === 'large' ? 0.26 : 0.16;
    const group = new T3.Group();
    const pipeMat = new T3.MeshStandardMaterial({ color: PAL.pipe, roughness: 0.45, metalness: 0.25 });
    const tube = new T3.Mesh(new T3.TubeGeometry(curve, n * 2, r, 10, false), pipeMat); tube.castShadow = true; tube.receiveShadow = true;
    const dash = dashTex.clone(); dash.needsUpdate = true; dash.repeat.set(Math.max(1, len / 1.6), 1);
    const flow = new T3.Mesh(new T3.TubeGeometry(curve, n * 2, r * 1.18, 10, false),
      new T3.MeshBasicMaterial({ map: dash, color: 0xbff3ff, transparent: true, opacity: 0, depthWrite: false, blending: T3.AdditiveBlending }));
    group.add(tube, flow);
    // supports every ~1.5 km
    for (let k = 1; k < n; k += 3) {
      const p = pts[k];
      const sup = box(0.08, 0.2, 0.3, mat('support', 0x6e6a64), p.x, p.y - r - 0.06, p.z);
      sup.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); group.add(sup);
    }
    groups.pipes.add(group);
    return { group, tube, flow, dash, pipeMat, len };
  }
  function puff(x, z, color) {
    for (let i = 0; i < 14; i++) {
      const sp = new T3.Sprite(new T3.SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0.9, depthWrite: false }));
      sp.position.set(x, heightAt(x, z) + 0.6, z); sp.userData = { vx: (hash(i, 7) - 0.5) * 2, vy: 1 + hash(i, 8) * 2, vz: (hash(i, 9) - 0.5) * 2, life: 1.4 };
      sp.scale.setScalar(0.8); groups.fx.add(sp);
    }
  }

  // ---- Per-frame animation ----
  let t = 0, night = 0;
  function frame(s, dt, dayPhase, speed) {
    t += dt;
    // Sun across the sky: phase 0 = dawn, 0.25 noon, 0.5 dusk, 0.5-1 night (shortened)
    const dayAngle = dayPhase < 0.62 ? (dayPhase / 0.62) * Math.PI : Math.PI + ((dayPhase - 0.62) / 0.38) * Math.PI;
    const elev = Math.sin(dayAngle), az = Math.cos(dayAngle);
    const sunDir = new T3.Vector3(az * 0.8, Math.max(-0.25, elev), 0.45).normalize();
    sky.material.uniforms.sunPosition.value.copy(sunDir.clone().multiplyScalar(100));
    night = smooth(0.15, -0.12, elev);
    const dusk = 1 - Math.min(1, Math.abs(elev) / 0.35);
    sun.intensity = 2.8 * smooth(-0.05, 0.25, elev);
    sun.color.setHSL(0.08, 0.6 + 0.3 * dusk, 0.6 + 0.2 * (1 - dusk));
    const tgt = controls.target;
    sun.position.copy(tgt).add(sunDir.clone().multiplyScalar(150)); sun.target.position.copy(tgt);
    moon.intensity = 1.1 * night; moon.position.copy(tgt).add(new T3.Vector3(-60, 120, -40)); moon.target.position.copy(tgt);
    hemi.intensity = 0.5 + 0.5 * (1 - night);
    hemi.color.setHSL(0.6, 0.5 - 0.1 * night, 0.45 + 0.35 * (1 - night));
    const fogDay = new T3.Color(0xd8b58f), fogDusk = new T3.Color(0xc27a52), fogNight = new T3.Color(0x141a2a);
    scene.fog.color.copy(fogDay).lerp(fogDusk, dusk * 0.7).lerp(fogNight, night);
    renderer.toneMappingExposure = 0.85 + 0.15 * (1 - night);
    stars.material.opacity = night;
    groups.heat.traverse(o => { if (o.material) o.material.opacity = 0.7 - 0.4 * night; });
    if (bloom) { bloom.enabled = night > 0.04; bloom.strength = 1.1 * night; bloom.threshold = 0.86; }

    // flares, windows, steam
    for (const [id, o] of wellObjs) {
      if (o.kind !== 'well') continue;
      const flame = o.obj.getObjectByName('flame'), glow = o.obj.getObjectByName('glow');
      const w = typeof id === 'string' ? s.rival.wells.find(q => 'r' + q.id === id) : s.wells.find(q => q.id === id); const on = w && w.status === 'producing';
      if (flame) {
        const flick = 0.85 + 0.15 * Math.sin(t * 13 + id) + 0.08 * Math.sin(t * 31 + id * 2);
        flame.visible = on; flame.scale.set(0.42 * flick, 0.85 * flick * (1 + night * 0.25), 1);
        flame.material.color.setRGB(1 + night * 1.5, 1 + night * 1.2, 1 + night * 0.6);
      }
      if (glow) glow.material.opacity = on ? night * 0.85 : 0;
    }
    groups.buyers.traverse(o => { if (o.name === 'window') o.material.emissiveIntensity = night * 2.2; });
    for (const puffs of smokes) for (const p of puffs) {
      const ph = (p.phase + t * 0.12) % 1;
      p.sp.position.set(p.base[0] + ph * 0.8, p.base[1] + ph * 2.2, p.base[2] + ph * 0.3);
      p.sp.scale.setScalar(0.4 + ph * 1.6); p.sp.material.opacity = (1 - ph) * 0.35 * (1 - night * 0.6);
    }
    // rigs: the travelling block rises and falls
    for (const [, o] of wellObjs) if (o.kind === 'rig') { const tb = o.obj.getObjectByName('travel'); if (tb) tb.position.y = 1.4 + 1.3 * (0.5 + 0.5 * Math.sin(t * 1.6)); }
    // pipes: flow dashes move with the gas, tinted when pressure is low
    const flows = s.flows || { pipes: {} };
    for (const [id, o] of pipeObjs) {
      if (o.rival) { o.flow.material.opacity = 0.25 * (1 - 0.55 * night); o.dash.offset.x -= dt * 0.8 * Math.max(0.3, speed || 0.3); continue; }
      const f = flows.pipes[id];
      const util = f && f.cap > 0 ? f.flow / f.cap : 0;
      o.flow.material.opacity = f && f.flow > 0.05 ? (0.25 + 0.4 * util) * (1 - 0.55 * night) : 0;
      o.dash.offset.x -= (f ? f.dir : 1) * dt * (0.6 + 1.6 * util) * Math.max(0.3, speed || 0.3);
      const share = f ? f.share : 1;
      o.pipeMat.color.setHex(PAL.pipe).lerp(new T3.Color(0xd2561f), 1 - share);
      const p = s.pipes.find(q => q.id === id);
      const full = p && util > 0.98;
      o.flow.material.color.setHex(full ? 0xff9a7a : 0xbff3ff);
      o.pipeMat.emissive.setHex(full ? 0xd8261a : 0x000000); o.pipeMat.emissiveIntensity = full ? 0.35 + 0.3 * Math.sin(t * 4) : 0;
    }
    // puffs
    for (const sp of [...groups.fx.children]) {
      const u = sp.userData; if (!u.life) continue;
      u.life -= dt; sp.position.x += u.vx * dt; sp.position.y += u.vy * dt; sp.position.z += u.vz * dt;
      sp.scale.setScalar(0.8 + (1.4 - u.life) * 2.5); sp.material.opacity = Math.max(0, u.life / 1.4) * 0.8;
      if (u.life <= 0) groups.fx.remove(sp);
    }
    // the selection ring pulses
    if (ring.visible) { const k = 1 + 0.08 * Math.sin(t * 5); ring.scale.set(k, k, k); }
    controls.update();
  }
  function render() { if (composer) composer.render(); else renderer.render(scene, camera); }

  // ---- Picking and previews ----
  const ring = new T3.Mesh(new T3.RingGeometry(1.1, 1.35, 40), new T3.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.9, depthWrite: false, side: T3.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.visible = false;
  let ghost = null, ghostKind = null, previewLine = null, hoverBlock = null, hoverBlockId = -1;
  function groundAt(clientX, clientY) {
    const r = canvasEl.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(terrain, false)[0];
    return hit ? { x: hit.point.x, z: hit.point.z } : null;
  }
  /** What is under the mouse: a node, a pipe, or bare ground, with the lease block. */
  function pick(s, clientX, clientY) {
    const g = groundAt(clientX, clientY); if (!g) return null;
    const reach = Math.max(1.2, camera.position.distanceTo(controls.target) / 45);
    let node = null, nd = Infinity;
    for (const n of s.nodes) {
      const r = n.kind === 'delivery' ? reach * 2.5 : reach;
      const d = Math.hypot(n.x - g.x, n.z - g.z); if (d < r && d < nd) { nd = d; node = n; }
    }
    let pipe = null, pd = Infinity, px = 0, pz = 0;
    if (!node) for (const p of s.pipes) {
      const a = Sim.nodeById(s, p.a), b = Sim.nodeById(s, p.b);
      const vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz;
      const tt = Math.max(0, Math.min(1, ((g.x - a.x) * vx + (g.z - a.z) * vz) / L2));
      const cx = a.x + vx * tt, cz = a.z + vz * tt, d = Math.hypot(g.x - cx, g.z - cz);
      if (d < reach * 0.6 && d < pd && tt > 0.02 && tt < 0.98) { pd = d; pipe = p; px = cx; pz = cz; }
    }
    return { x: g.x, z: g.z, node, pipe, px, pz, block: Sim.blockOf(g.x, g.z) };
  }
  function clearPreview() {
    if (ghost) { scene.remove(ghost); ghost = null; ghostKind = null; }
    if (previewLine) { scene.remove(previewLine); previewLine.geometry.dispose(); previewLine = null; }
    if (hoverBlock) { scene.remove(hoverBlock); hoverBlock = null; hoverBlockId = -1; }
  }
  function tintGhost(obj, ok) {
    obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.55; o.material.emissive = new T3.Color(ok ? 0x1f8a3a : 0x9a1f1f); o.material.emissiveIntensity = 0.7; o.castShadow = false; } });
  }
  /** Show what the current tool would do at the cursor. */
  function preview(opts) {
    const { kind, x, z, ok, from, size, block } = opts;
    if (kind === 'block') {
      if (hoverBlockId !== block) { if (hoverBlock) scene.remove(hoverBlock); hoverBlock = block === null ? null : blockFill(block, ok ? 0x6ee08a : 0xff7a5a, 0.18, 0.18); if (hoverBlock) scene.add(hoverBlock); hoverBlockId = block; }
      else if (hoverBlock) hoverBlock.material.color.setHex(ok ? 0x6ee08a : 0xff7a5a);
    } else if (hoverBlock) { scene.remove(hoverBlock); hoverBlock = null; hoverBlockId = -1; }
    const wantGhost = kind === 'drill' ? 'drill' + ok : kind === 'compressor' ? 'comp' + ok : null;
    if (wantGhost !== ghostKind) {
      if (ghost) scene.remove(ghost);
      ghost = null; ghostKind = wantGhost;
      if (wantGhost) { ghost = kind === 'drill' ? drillingRig() : compressor(); ghost.scale.setScalar(1.35); tintGhost(ghost, ok); scene.add(ghost); }
    }
    if (ghost) placeOnGround(ghost, x, z);
    if (previewLine) { scene.remove(previewLine); previewLine.geometry.dispose(); previewLine = null; }
    if (kind === 'pipe' && from) {
      const pts = lineOnGround([[from.x, from.z], [x, z]], size === 'large' ? 0.24 : 0.18);
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pts, 3));
      previewLine = new T3.LineSegments(g, new T3.LineBasicMaterial({ color: ok ? 0xfff2a0 : 0xff6a4a, transparent: true, opacity: 0.95 }));
      scene.add(previewLine);
    }
  }
  function select(x, z, r) {
    if (x === null) { ring.visible = false; return; }
    if (!ring.parent) scene.add(ring);
    ring.visible = true; ring.position.set(x, heightAt(x, z) + 0.2, z); ring.geometry.dispose();
    ring.geometry = new T3.RingGeometry(r || 1.1, (r || 1.1) + 0.25, 40);
  }
  /** Screen position of a world point, for HTML labels. */
  function project(x, y, z) {
    const v = new T3.Vector3(x, y, z).project(camera);
    const r = canvasEl.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height, visible: v.z < 1 && v.z > -1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 };
  }
  function focus(x, z, dist) {
    const off = camera.position.clone().sub(controls.target);
    if (dist) off.setLength(dist);
    controls.target.set(x, heightAt(x, z), z); camera.position.copy(controls.target).add(off);
  }
  function panBy(dx, dz) {
    const fwd = new T3.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const right = new T3.Vector3().crossVectors(fwd, new T3.Vector3(0, 1, 0));
    const k = camera.position.distanceTo(controls.target) / 60;
    const move = right.multiplyScalar(dx * k).add(fwd.multiplyScalar(dz * k));
    controls.target.add(move); camera.position.add(move);
  }
  function orbit(on) { controls.autoRotate = on; controls.autoRotateSpeed = 0.35; }
  function setHeatVisible(v) { groups.heat.visible = !!v; }
  function isNight() { return night > 0.5; }

  /** The figures scene: every model side by side for the outline check. */
  function figures() {
    const list = [['Drilling rig', drillingRig()], ['Gas well + flare', wellhead(true)], ['Dud (plugged)', plugged()], ['Rival rig (Gidgee)', drillingRig(true)], ['Rival well', wellhead(true, true)],
      ['Compressor', compressor()], ['Pipe junction', junction()], ['Town', town()], ['Fertiliser plant', fertPlant()], ['Power station', powerStation()]];
    const out = [];
    list.forEach(([name, obj], i) => {
      const x = i < 5 ? -14 + i * 9 : -14 + (i - 5) * 13, z = i < 5 ? 32 : 46;
      placeOnGround(obj, x, z, 0.5); obj.scale.setScalar(i >= 7 ? 1.7 : 1.35); scene.add(obj); out.push({ name, x, z });
    });
    focus(5, 40, 36);
    return out;
  }

  window.World = { init, sync, frame, render, pick, preview, clearPreview, select, project, focus, panBy, orbit, setHeatVisible, heightAt, isNight, figures,
    get camera() { return camera; }, get controls() { return controls; }, get groups() { return groups; } };
})();
