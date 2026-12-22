import { DEFAULT_SEED } from './config.js';
import * as state from './state.js';
import { on, emit } from './events.js';
import { loadLevel, update } from './simulation.js';
import { initScene, resizeScene, draw, camera } from './scene.js';
import { updateCamera, eye, fwd } from './camera.js';
import { initInput } from './input.js';
import { initUI, updateUI, checkRotate } from './ui.js';

const canvas = document.getElementById('c');
const coarse = matchMedia('(pointer: coarse)').matches;
if (coarse) document.body.classList.add('touch');

const renderer = initScene(canvas, coarse);
initUI(); initInput(canvas);

const seedFromHash = () => { const m = /^#seed-(\d+)$/.exec(location.hash); return m ? +m[1] : null; };
on('level:loaded', ({ level }) => { try { history.replaceState(null, '', '#seed-' + level.seed); } catch (_) {} });
on('cmd:new-level', () => {
  const seed = Math.floor(Math.random() * 90000) + 10000;
  loadLevel(seed); emit('toast', { text: 'Уровень ' + seed });
});
addEventListener('hashchange', () => { const s = seedFromHash(); if (s !== null && s !== state.game.level.seed) loadLevel(s); });

const resize = () => { resizeScene(innerWidth, innerHeight); checkRotate(); };
addEventListener('resize', resize);

function step(dt){
  const hints = update(dt, eye, fwd);
  const heroVisible = updateCamera(camera, dt);
  updateUI(dt, hints);
  return heroVisible;
}

loadLevel(seedFromHash() ?? DEFAULT_SEED);
resize();
if (!coarse) emit('cmd:help');

if (new URLSearchParams(location.search).has('test')){
  // Режим для автотестов (?test): кадры идут только по команде, время управляемое.
  window.__game = { ...state, emit, loadLevel, renderer, step(n = 1, dt = 1 / 60){ let v; for (let i = 0; i < n; i++) v = step(dt); draw(v); } };
} else {
  let last = performance.now();
  const frame = now => {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    draw(step(dt));
  };
  requestAnimationFrame(frame);
}
