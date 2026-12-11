// PROTOTYPE - NOT FOR PRODUCTION
// Question: Is choosing between a safe contract and a risky market price, while stretching your pipeline network, tense and fun for 30 minutes?
// Date: 2026-12-11
// Sound, made live with Web Audio (no sound files): soft airy pads, UI clicks, building thuds,
// a soft cash tick each week, a rising chord for gas, a low thud for a dud, a chime for a deal.
(function () {
  'use strict';
  let ac = null, out = null, wind = null, muted = false;
  const vol = () => (window.CONFIG ? CONFIG.volume.value : 0.5);
  function start() {
    if (!ac) {
      ac = window.GAME_AUDIO || new (window.AudioContext || window.webkitAudioContext)();
      out = ac.createGain(); out.gain.value = muted ? 0 : vol(); out.connect(ac.destination);
      startMusic();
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
  // ---- A light country tune: boom-chick bass, strummed chords and a picked lick, looping ----
  const BPM = 100, BEAT = 60 / BPM, CH = {
    G: { root: 43, fifth: 38, tones: [55, 59, 62, 67] },
    C: { root: 48, fifth: 43, tones: [55, 60, 64, 67] },
    D: { root: 50, fifth: 45, tones: [54, 57, 62, 66] },
    Em: { root: 40, fifth: 47, tones: [55, 59, 64, 67] },
  };
  const SONG = ['G', 'G', 'C', 'G', 'G', 'D', 'D', 'G', 'C', 'C', 'G', 'Em', 'C', 'D', 'G', 'G'];
  const LICKS = [[3, null, 2, null, 1, 2, null, null], [null, 1, 2, 3, null, 2, 1, null], [2, null, null, 1, 0, null, 1, null], [3, 2, null, 1, null, null, 0, null]];
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  let musicBus = null, nextT = 0, stepN = 0;
  function pluck(note, t, dur, v, bright) {
    const f = midi(note), o = ac.createOscillator(), o2 = ac.createOscillator(), lp = ac.createBiquadFilter(), g = ac.createGain();
    o.type = 'sawtooth'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 1.003;
    lp.type = 'lowpass'; lp.Q.value = 0.7; lp.frequency.setValueAtTime(f * bright, t); lp.frequency.exponentialRampToValueAtTime(f * 1.2, t + dur * 0.6);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); o2.connect(lp); lp.connect(g).connect(musicBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  function pad(tones, t, dur, v) { // a slow, soft swell of the chord
    tones.forEach((n, i) => {
      const f = midi(n), g = ac.createGain(), lp = ac.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 1400; lp.Q.value = 0.3;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.4); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      for (const d of [-5, 5]) { const o = ac.createOscillator(); o.type = i ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); }
      lp.connect(g).connect(musicBus);
    });
  }
  function strum(tones, t, v, down) {
    (down ? tones : [...tones].reverse()).forEach((n, i) => pluck(n, t + i * 0.014, 1.1, v, 6));
  }
  function scheduleMusic() {
    if (!ac || ac.state !== 'running') return;
    if (nextT < ac.currentTime) nextT = ac.currentTime + 0.05;
    while (nextT < ac.currentTime + 0.25) {
      const bar = Math.floor(stepN / 8), s = stepN % 8, c = CH[SONG[bar % SONG.length]];
      const t = nextT;
      if (!muted) {
        if (s === 0) { pad(c.tones, t, 7.5, 0.022); pluck(c.root, t, 6, 0.045, 1.5); }
        if ((s === 3 || s === 6) && ((((bar * 8 + s) * 2654435761) >>> 0) % 100) < 35) pluck(c.tones[(bar + s) % 4] + 24, t, 3.5, 0.012, 2);
        
        
        
        
        
      }
      nextT += BEAT; stepN++;
    }
  }
  function startMusic() {
    musicBus = ac.createGain(); musicBus.gain.value = 0.55; musicBus.connect(out);
    
    
    
    
    
    
    
    
    nextT = ac.currentTime + 0.1; setInterval(scheduleMusic, 60);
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
    build: () => { thud(0.3); tone(220, 0.12, 'triangle', 0.04); },
    error: () => { tone(220, 0.12, 'triangle', 0.07); tone(180, 0.16, 'triangle', 0.07, 0.08); },
    cash: () => { tone(1568, 0.09, 'sine', 0.05); tone(2093, 0.14, 'sine', 0.04, 0.06); },
    loss: () => tone(330, 0.25, 'sine', 0.06, 0, 220),
    gas: () => { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.6, 'triangle', 0.09, i * 0.09)); },
    dud: () => { thud(0.45); tone(147, 0.5, 'sine', 0.08, 0.1, 98); },
    deal: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'sine', 0.09, i * 0.07)); },
    walk: () => { [440, 349, 262].forEach((f, i) => tone(f, 0.35, 'triangle', 0.08, i * 0.12)); },
    counter: () => { tone(660, 0.09, 'triangle', 0.07); tone(587, 0.12, 'triangle', 0.06, 0.08); },
    news: () => { tone(988, 0.08, 'triangle', 0.05); tone(1319, 0.1, 'triangle', 0.05, 0.09); },
    bust: () => { [262, 233, 196, 131].forEach((f, i) => tone(f, 0.7, 'triangle', 0.07, i * 0.22)); },
    pass: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.8, 'triangle', 0.08, i * 0.1)); },
  };
  function play(name) { if (sfx[name]) sfx[name](); }
  function toggleMute() { muted = !muted; if (out) out.gain.value = muted ? 0 : vol(); }
  addEventListener('tune', () => { if (out) out.gain.value = muted ? 0 : vol(); });
  window.Audio2 = { start, play, toggleMute, get muted() { return muted; } };
})();
