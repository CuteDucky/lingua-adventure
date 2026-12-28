import { CFG, CAM_MODES, CAM_TOP } from './config.js';
import { game, player, view } from './state.js';
import { on, emit } from './events.js';

const $ = id => document.getElementById(id);
let toastT = 0, rotDismissed = false;
const fps = { n: 0, t: 0 }, shown = {};

function set(key, value, apply){ if (shown[key] !== value){ shown[key] = value; apply(value); } }   // страницу трогаем, только если значение изменилось

export function initUI(){
  on('toast', ({ text, time = 1.8 }) => { $('toast').textContent = text; $('toast').classList.add('show'); toastT = time; });
  on('cmd:clear-toast', () => { toastT = 0; $('toast').classList.remove('show'); });
  on('vibrate', ({ pattern }) => { try { navigator.vibrate && navigator.vibrate(pattern); } catch (_) {} });
  on('cmd:help', () => $('help').classList.toggle('off'));
  on('cmd:dismiss-help', () => $('help').classList.add('off'));
  on('cmd:camera', ({ mode = (view.mode + 1) % CAM_MODES.length }) => { view.mode = mode; });
  $('hCam').onclick = () => emit('cmd:camera');
  $('hNew').onclick = () => emit('cmd:new-level');
  $('hHelp').onclick = () => emit('cmd:help');
  $('hFs').onclick = toggleFullscreen;
  $('help').addEventListener('pointerdown', () => emit('cmd:dismiss-help'));
  $('rotSkip').onclick = () => { rotDismissed = true; checkRotate(); };
  // иначе пробел после клика по кнопке нажимал бы её снова
  document.querySelectorAll('.hb').forEach(b => b.addEventListener('click', () => b.blur()));
}

export function checkRotate(){
  $('rot').classList.toggle('show', document.body.classList.contains('touch') && innerHeight > innerWidth && !rotDismissed);
}

async function toggleFullscreen(){
  const d = document, el = d.documentElement;
  if (d.fullscreenElement || d.webkitFullscreenElement){ (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
  try {
    await (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
    try { await screen.orientation.lock('landscape'); } catch (_) {}   // iPhone и компьютеры этого не умеют
  } catch (_) { emit('toast', { text: 'Полноэкранный режим здесь недоступен' }); }
}

export function updateUI(dt, { plan, door, point }){
  fps.n++; fps.t += dt;
  if (fps.t > 0.5){ if (game.mode === 'sandbox') $('stats').textContent = Math.round(fps.n / fps.t) + ' fps · уровень ' + game.level.seed; fps.n = fps.t = 0; }
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('show');

  const jump = !plan ? 'Прыжок' : plan.type === 'vault' ? 'Перепрыгнуть' : 'Запрыгнуть';
  const act = point ? point.label : !door ? '' : door.state === 'closed' ? 'Открыть' : 'Закрыть';
  set('cam', view.mode, m => { $('hCam').innerHTML = `📷 <span>${CAM_MODES[m].name}</span>`; $('cross').classList.toggle('off', m === CAM_TOP); });
  set('jump', jump, v => { $('bJumpL').textContent = v; $('bJump').classList.toggle('hint', !!plan); });
  set('act', act, v => { $('bAct').classList.toggle('show', !!v); if (v) $('bActL').textContent = v; });
  set('dash', Math.max(0, player.dashCD / CFG.dashCooldown).toFixed(2), v => $('bDash').style.setProperty('--cd', v));
  set('hold', point?.hold ? (player.hold / point.hold).toFixed(2) : '0', v => { $('bAct').style.setProperty('--hold', v); $('prompt').style.setProperty('--hold', v); });
  set('prompt', (act && `<div class="act">${point?.hold ? 'Удерживайте ' : ''}<b>E</b> — ${act.toLowerCase()}${point ? '' : ' дверь'}</div>`) + (plan ? `<div><b>Пробел</b> — ${jump.toLowerCase()}</div>` : ''),
    v => { $('prompt').innerHTML = v; });
}
