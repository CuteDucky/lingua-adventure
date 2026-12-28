import { on } from './events.js';

// Звуки синтезируются на лету, без файлов. Английские слова произносит сам браузер.
let ctx = null, muted = false;
try { muted = localStorage.getItem('la-mute') === '1'; } catch (_) {}
export const isMuted = () => muted;
export function setMuted(v){ muted = v; try { localStorage.setItem('la-mute', v ? '1' : '0'); } catch (_) {} if (v) globalThis.speechSynthesis?.cancel(); }

const unlock = () => { try { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (_) {} };
function tone(freq, at, len, { type = 'sine', gain = 0.12, to = freq } = {}){
  if (muted || !ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.02);
}
const seq = (notes, step, len, opt) => notes.forEach((f, i) => tone(f, i * step, len, opt));
function hiss(len){   // «Тс-с!»
  if (muted || !ctx || ctx.state !== 'running') return;
  const n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n) * (i < n * 0.12 ? 0.3 : 1);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; f.type = 'highpass'; f.frequency.value = 3800; g.gain.value = 0.22;
  s.connect(f).connect(g).connect(ctx.destination); s.start();
}
export const SOUNDS = {
  ok: () => seq([660, 990], 0.09, 0.22), wrong: () => tone(220, 0, 0.28, { type: 'triangle', to: 150 }),
  solved: () => seq([523, 659, 784, 1047], 0.1, 0.35), allsolved: () => seq([392, 523, 659, 784, 1047, 1319], 0.11, 0.5),
  caught: () => tone(520, 0, 0.5, { type: 'sawtooth', gain: 0.07, to: 90 }), start: () => seq([196, 196, 294], 0.35, 0.8, { gain: 0.16 }),
  win: () => seq([523, 659, 784, 1047, 784, 1047, 1319], 0.13, 0.5), lose: () => seq([330, 294, 262, 196], 0.3, 0.7, { type: 'triangle' }),
  tick: () => tone(1200, 0, 0.05, { gain: 0.05 }), join: () => seq([440, 587], 0.08, 0.15, { gain: 0.07 }),
  throw: () => tone(700, 0, 0.18, { gain: 0.05, to: 260 }), shush: () => hiss(0.55), freeze: () => seq([1568, 1319, 1760], 0.06, 0.4, { gain: 0.08 }), fire: () => tone(180, 0, 0.6, { type: 'sawtooth', gain: 0.06, to: 520 }), burn: () => { hiss(0.7); tone(400, 0, 0.6, { type: 'sawtooth', gain: 0.07, to: 80 }); }, shield: () => tone(330, 0, 0.5, { gain: 0.1, to: 880 }),
  door: () => tone(150, 0, 0.16, { type: 'square', gain: 0.03, to: 90 }), smash: () => { for (let i = 0; i < 5; i++) tone(90 + i * 47, i * 0.02, 0.2, { type: 'sawtooth', gain: 0.05, to: 50 }); },
};
export const play = name => SOUNDS[name]?.();
export function speak(text, lang = 'en-US'){
  const s = globalThis.speechSynthesis; if (muted || !s) return;
  try { s.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = 0.9; s.speak(u); } catch (_) {}
}
export function initSound(){
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, unlock, { capture: true });
  on('door:toggled', () => play('door')); on('door:broken', () => play('smash'));
}
