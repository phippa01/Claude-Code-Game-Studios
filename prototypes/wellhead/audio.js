// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
// Sound, made live with Web Audio (no sound files): outback wind, UI clicks, building thuds,
// a soft cash tick each week, a rising chord for gas, a low thud for a dud, a chime for a deal.
(function () {
  'use strict';
  let ac = null, out = null, wind = null, muted = false;
  const vol = () => (window.CONFIG ? CONFIG.volume.value : 0.5);
  function start() {
    if (!ac) {
      ac = window.GAME_AUDIO || new (window.AudioContext || window.webkitAudioContext)();
      out = ac.createGain(); out.gain.value = muted ? 0 : vol(); out.connect(ac.destination);
      startWind();
    }
    if (ac.state === 'suspended') ac.resume();
  }
  function noiseBuffer(sec) {
    const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0);
    let x = 0; for (let i = 0; i < d.length; i++) { x = x * 0.98 + (((i * 1103515245 + 12345) >>> 0) % 1000 / 500 - 1) * 0.02; d[i] = x * 6; }
    return b;
  }
  function startWind() {
    const src = ac.createBufferSource(); src.buffer = noiseBuffer(4); src.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.6;
    const g = ac.createGain(); g.gain.value = 0.05;
    const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 180; lfo.connect(lg).connect(f.frequency); lfo.start();
    src.connect(f).connect(g).connect(out); src.start(); wind = g;
  }
  function tone(freq, dur, type = 'sine', v = 0.2, when = 0, slide) {
    if (!ac || muted) return;
    const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  function thud(v = 0.35) {
    if (!ac || muted) return;
    const t = ac.currentTime, src = ac.createBufferSource(); src.buffer = noiseBuffer(0.4);
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ac.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(g).connect(out); src.start(t);
    tone(70, 0.3, 'sine', v * 0.8, 0, 40);
  }
  const sfx = {
    click: () => tone(1400, 0.05, 'triangle', 0.06),
    tool: () => tone(880, 0.06, 'triangle', 0.07),
    build: () => { thud(0.3); tone(220, 0.12, 'square', 0.03); },
    error: () => { tone(220, 0.12, 'sawtooth', 0.05); tone(180, 0.16, 'sawtooth', 0.05, 0.08); },
    cash: () => { tone(1568, 0.09, 'sine', 0.05); tone(2093, 0.14, 'sine', 0.04, 0.06); },
    loss: () => tone(330, 0.25, 'sine', 0.06, 0, 220),
    gas: () => { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.6, 'triangle', 0.09, i * 0.09)); },
    dud: () => { thud(0.45); tone(147, 0.5, 'sine', 0.08, 0.1, 98); },
    deal: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'sine', 0.09, i * 0.07)); },
    walk: () => { [440, 349, 262].forEach((f, i) => tone(f, 0.35, 'triangle', 0.08, i * 0.12)); },
    counter: () => { tone(660, 0.09, 'triangle', 0.07); tone(587, 0.12, 'triangle', 0.06, 0.08); },
    news: () => { tone(988, 0.08, 'square', 0.03); tone(1319, 0.1, 'square', 0.03, 0.09); },
    bust: () => { [262, 233, 196, 131].forEach((f, i) => tone(f, 0.7, 'sawtooth', 0.05, i * 0.22)); },
    pass: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.8, 'triangle', 0.08, i * 0.1)); },
  };
  function play(name) { if (sfx[name]) sfx[name](); }
  function toggleMute() { muted = !muted; if (out) out.gain.value = muted ? 0 : vol(); }
  addEventListener('tune', () => { if (out) out.gain.value = muted ? 0 : vol(); });
  window.Audio2 = { start, play, toggleMute, get muted() { return muted; } };
})();
