import { CFG, CAM_MODES } from './config.js';
import { game, input, keys, prefs } from './state.js';
import { on, emit } from './events.js';

// Клавиатура, мышь и касания -> state.input и команды. Правил игры здесь нет.
const PRESS = { Space: 'jump', ShiftLeft: 'dash', ShiftRight: 'dash', KeyE: 'interact' };

export function initInput(canvas){
  initKeyboard(); initPointers(canvas, initMouse(canvas));
  const stop = e => e.preventDefault();
  addEventListener('contextmenu', stop);
  document.addEventListener('gesturestart', stop);
  document.addEventListener('touchmove', e => { if (!e.target.closest?.('.scroll')) e.preventDefault(); }, { passive: false });
}

function initKeyboard(){
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Tab' && game.mode === 'party'){ e.preventDefault(); if (!e.repeat) emit('cmd:panel'); return; }
    if (input.frozen){ if (!e.repeat || e.code === 'Backspace') emit('key', { code: e.code }); if (/^(Space|Backspace|Tab|Quote|Slash)$/.test(e.code)) e.preventDefault(); return; }
    if (/^(Space|Arrow)/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyH'){ emit('cmd:help'); return; }
    emit('cmd:dismiss-help');
    if (e.code === 'KeyE') input.holding = true;
    if (PRESS[e.code]) input[PRESS[e.code]] = true;
    else if (e.code === 'KeyQ') emit('magic');
    else if (e.code === 'KeyC') emit('cmd:camera');
    else if (e.code === 'KeyN' && game.mode === 'sandbox') emit('cmd:new-level');
    else if (/^Digit\d$/.test(e.code) && CAM_MODES[+e.code[5] - 1]) emit('cmd:camera', { mode: +e.code[5] - 1 });
  });
  addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyE') input.holding = false; });
  addEventListener('blur', () => { keys.clear(); input.attackHeld = input.holding = false; });
}

function initMouse(canvas){
  const lock = () => { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} };
  on('cmd:lock', () => { if (!document.body.classList.contains('touch') && !mouse.locked) lock(); });
  const mouse = { locked: false, look: false, tries: 0 };
  document.addEventListener('pointerlockchange', () => { mouse.locked = document.pointerLockElement === canvas; });
  document.addEventListener('pointerlockerror', () => {
    if (mouse.tries === 1) emit('toast', { text: 'Захват мыши недоступен — крутите камеру с зажатой правой кнопкой', time: 3 });
  });
  document.addEventListener('mousemove', e => {
    if (!mouse.locked && !mouse.look) return;
    input.lookX += e.movementX * CFG.mouseSens * prefs.look; input.lookY += e.movementY * CFG.mouseSens * prefs.look;
  });
  mouse.down = e => {
    emit('cmd:dismiss-help'); canvas.focus();
    if (e.button === 2){ mouse.look = true; return; }
    if (e.button !== 0) return;
    if (!mouse.locked){   // первый клик только захватывает курсор
      lock();
      if (++mouse.tries === 1) return;
    }
    input.attack = input.attackHeld = true;
  };
  mouse.up = e => { if (e.button === 2) mouse.look = false; if (e.button === 0) input.attackHeld = false; };
  return mouse;
}

function initPointers(canvas, mouse){
  const active = new Map();   // pointerId -> { kind: 'stick' | 'look' | 'btn', ... }
  const stick = document.getElementById('stick'), knob = document.getElementById('knob');
  const capture = (el, e) => { try { el.setPointerCapture(e.pointerId); } catch (_) {} };

  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse'){ mouse.down(e); return; }
    e.preventDefault(); emit('cmd:dismiss-help');
    document.body.classList.add('touch', 'used'); capture(canvas, e);
    const hasStick = [...active.values()].some(p => p.kind === 'stick');
    if ((e.clientX < innerWidth / 2) !== prefs.lefty && !hasStick){
      active.set(e.pointerId, { kind: 'stick', x: e.clientX, y: e.clientY });
      stick.style.display = 'block'; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px';
      knob.style.transform = '';
    } else active.set(e.pointerId, { kind: 'look', x: e.clientX, y: e.clientY });
  });

  document.querySelectorAll('.btn').forEach(el => el.addEventListener('pointerdown', e => {
    e.preventDefault(); document.body.classList.add('used'); capture(el, e);
    const action = el.dataset.b;
    active.set(e.pointerId, { kind: 'btn', action, el, x: e.clientX, y: e.clientY });
    el.classList.add('active');
    if (action === 'magic'){ emit('magic'); return; }
    input[action] = true; if (action === 'interact') input.holding = true;
    if (action === 'attack') input.attackHeld = true;
  }));

  addEventListener('pointermove', e => {
    const p = active.get(e.pointerId); if (!p) return;
    let dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (p.kind === 'stick'){
      const len = Math.hypot(dx, dy), R = CFG.stickRadius, k = len > R ? R / len : 1; dx *= k; dy *= k;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const n = Math.min(1, len / R), m = n < CFG.stickDead ? 0 : (n - CFG.stickDead) / (1 - CFG.stickDead), a = Math.atan2(dy, dx);
      input.stick.x = Math.cos(a) * m; input.stick.y = -Math.sin(a) * m;
    } else {   // палец на кнопке тоже вращает камеру
      input.lookX += dx * CFG.touchLookSens * prefs.look; input.lookY += dy * CFG.touchLookSens * prefs.look;
      p.x = e.clientX; p.y = e.clientY;
    }
  });

  const end = e => {
    if (e.pointerType === 'mouse') mouse.up(e);
    const p = active.get(e.pointerId); if (!p) return;
    active.delete(e.pointerId);
    if (p.kind === 'stick'){ input.stick.x = input.stick.y = 0; stick.style.display = 'none'; }
    if (p.kind === 'btn'){ p.el.classList.remove('active'); if (p.action === 'attack') input.attackHeld = false; if (p.action === 'interact') input.holding = false; }
  };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
}
