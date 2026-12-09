// Sound through Web Audio: started on the first input, mute on M.

import { tune } from './config';
import { rng } from './game/random';
import { audioContext } from './hook';

let audio: { ac: AudioContext; out: GainNode } | null = null, muted = false;
export function startAudio(): void {
  if (!audio) {
    const ac = audioContext();
    const out = ac.createGain(); out.gain.value = muted ? 0 : tune.volume;
    out.connect(ac.destination); audio = { ac, out };
  }
  if (audio.ac.state === 'suspended') audio.ac.resume();
}
export function setMuted(m: boolean): void { muted = m; if (audio) audio.out.gain.value = m ? 0 : tune.volume; }
addEventListener('tune', () => setMuted(muted));
export function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.3, slide = 0): void {
  if (!audio || muted) return;
  const t = audio.ac.currentTime, o = audio.ac.createOscillator(), g = audio.ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.out); o.start(t); o.stop(t + dur);
}
/** A burst of rumble: noise through a filter that closes as it fades. */
function rumble(dur: number, vol: number, from: number, to: number): void {
  if (!audio || muted) return;
  const ac = audio.ac, t = ac.currentTime, buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate), data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = rng() * 2 - 1;
  const src = ac.createBufferSource(), lp = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf; lp.type = 'lowpass';
  lp.frequency.setValueAtTime(from, t); lp.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(lp).connect(g).connect(audio.out); src.start(t); src.stop(t + dur);
}
/** The game's sounds. */
export const sfx = {
  dig() { tone(520 + rng() * 120, 0.07, 'square', 0.12, -200); tone(180, 0.09, 'triangle', 0.15); },
  place() { tone(140, 0.12, 'square', 0.18, -60); tone(90, 0.15, 'triangle', 0.2); },
  belt() { tone(300, 0.03, 'square', 0.05); },
  refund() { tone(400, 0.08, 'triangle', 0.15, 300); },
  cash() { tone(880, 0.06, 'square', 0.08); setTimeout(() => tone(1320, 0.1, 'square', 0.07), 60); },
  tip() { tone(70, 0.5, 'sawtooth', 0.12, -30); },
  order() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'square', 0.14), i * 110)); },
  nope() { tone(120, 0.12, 'square', 0.12, -40); },
  drill() { tone(230 + rng() * 40, 0.06, 'sawtooth', 0.035, -60); },
  /** A blast: the crack, the thump under it, and the rumble rolling away. */
  blast() { rumble(0.25, 0.7, 4000, 500); tone(70, 1.1, 'sine', 0.7, -45); rumble(2.4, 0.6, 900, 60); },
};

/** True when the sound is muted. */
export function isMuted(): boolean {
  return muted;
}

/** True when a sound played now would be heard: audio has started and is not muted. */
export function audible(): boolean {
  return !muted && !!audio;
}
