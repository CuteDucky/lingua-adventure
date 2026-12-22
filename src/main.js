import * as state from './state.js';
import { on, emit } from './events.js';
import { loadLevel, useLevel, update } from './simulation.js';
import { initScene, resizeScene, draw, camera, scene } from './scene.js';
import { updateCamera, eye, fwd } from './camera.js';
import { initInput } from './input.js';
import { initUI, updateUI, checkRotate } from './ui.js';
import { initSound } from './sound.js';
import { buildMansion } from './mansion.js';
import { stepActors, party } from './party/session.js';
import * as session from './party/session.js';
import { initPartyUI, updatePartyUI, route } from './party/ui.js';

const canvas = document.getElementById('c');
const coarse = matchMedia('(pointer: coarse)').matches;
if (coarse) document.body.classList.add('touch');

const renderer = initScene(canvas, coarse);
initUI(); initInput(canvas);

on('level:loaded', ({ level }) => { if (state.game.mode === 'sandbox') try { history.replaceState(null, '', '#seed-' + level.seed); } catch (_) {} });
on('cmd:new-level', () => {
  const seed = Math.floor(Math.random() * 90000) + 10000;
  loadLevel(seed); emit('toast', { text: 'Уровень ' + seed });
});
let briefed = false;
initPartyUI(seed => {   // свободный лабиринт
  if (state.game.mode === 'sandbox' && state.game.level?.seed === seed) return;
  state.game.mode = 'sandbox'; state.player.look = { kind: 'student', color: '#3f7fe0' }; loadLevel(seed);
  if (!coarse && !briefed){ briefed = true; emit('cmd:help'); }
});
on('menu', () => {   // за меню медленно вращается особняк
  state.game.mode = 'menu'; useLevel(buildMansion());
  Object.assign(state.view, { yaw: 2.4, pitch: -0.3, mode: 0 }); state.player.pos.set(0, 0, 11); state.player.look = { ...state.player.look, hidden: true };
});

const resize = () => { resizeScene(innerWidth, innerHeight); checkRotate(); };
addEventListener('resize', resize);

function step(dt){
  if (state.game.mode === 'menu') state.view.yaw += dt * 0.06;
  stepActors();
  const hints = update(dt, eye, fwd);
  const heroVisible = updateCamera(camera, dt);
  updateUI(dt, hints); updatePartyUI();
  return heroVisible;
}

// Страница из памяти браузера могла устареть: сверяемся с сайтом и один раз перезагружаемся.
async function refreshIfOld(){
  const mine = document.querySelector('meta[name=version]')?.content; if (!mine || !/^https/.test(location.protocol)) return;
  try {
    const { v } = await (await fetch('version.json', { cache: 'no-store' })).json(), q = new URLSearchParams(location.search);
    if (v && v !== mine && q.get('v') !== v && party.view?.ph !== 'play'){ q.set('v', v); location.replace(location.pathname + '?' + q + location.hash); }
  } catch (_) {}   // нет сети или файла — играем с тем, что есть
}
refreshIfOld();

initSound();
resize();
// Вывески рисуются пиксельным шрифтом, поэтому сначала ждём его (но недолго)
Promise.race([Promise.all(['А', 'A'].map(t => document.fonts.load('20px "Press Start 2P"', t))).catch(() => {}), new Promise(r => setTimeout(r, 1500))]).then(() => { emit('menu', {}); route(); run(); });

function run(){
  if (new URLSearchParams(location.search).has('test')){
    // Режим для автотестов (?test): кадры идут только по команде, время управляемое.
    window.__game = { ...state, party, session, emit, loadLevel, useLevel, renderer, scene, camera, step(n = 1, dt = 1 / 60){ let v; for (let i = 0; i < n; i++) v = step(dt); draw(v); } };
  } else {
    let last = performance.now();
    const frame = now => {
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      draw(step(dt));
    };
    requestAnimationFrame(frame);
  }
}
