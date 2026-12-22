import { CFG, CAM_MODES } from './config.js';
import { game, view, player, input, keys } from './state.js';
import { clamp, angLerp } from './util.js';
import { generateLevel } from './generator.js';
import { resetPlayer, probeParkour, updateJump, tryDash, stepPlayer } from './player.js';
import { nearestDoor, toggleDoor, stepDoors } from './doors.js';
import { stepBodies, clearBodies } from './bodies.js';
import { fire, aim } from './combat.js';
import { emit } from './events.js';

export const loadLevel = seed => useLevel(generateLevel(seed));
export function useLevel(level){
  clearBodies();
  game.level = level;
  resetPlayer();
  emit('level:loaded', { level: game.level });
}

const held = (...codes) => codes.some(c => keys.has(c)) ? 1 : 0;

// Предмет, с которым можно взаимодействовать: { x, z, r, label, off? }
function nearestPoint(){
  let best = null, bd = Infinity;
  for (const q of game.level.points){
    const d = Math.hypot(player.pos.x - q.x, player.pos.z - q.z);
    if (!q.off && d < q.r && d < bd && Math.abs(player.pos.y - (q.y ?? player.pos.y)) < 0.7){ bd = d; best = q; }
  }
  return best;
}

// Один кадр игровой логики. Не трогает ни страницу, ни графику.
// Возвращает подсказки для интерфейса: план паркура, ближайшую дверь и ближайший предмет.
export function update(dt, eye, fwd){
  view.yaw -= input.lookX; view.pitch = clamp(view.pitch - input.lookY, -1.25, 0.95);
  input.lookX = input.lookY = 0;

  if (input.frozen){ input.jump = input.dash = input.interact = input.attack = false; }
  // направление движения относительно камеры
  let ix = input.stick.x + held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
  let iy = input.stick.y + held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown');
  if (input.frozen) ix = iy = 0;
  const il = Math.hypot(ix, iy); if (il > 1){ ix /= il; iy /= il; }
  const mag = Math.min(1, il), sy = Math.sin(view.yaw), cy = Math.cos(view.yaw);
  const mx = -cy * ix + sy * iy, mz = sy * ix + cy * iy;

  player.facingLock -= dt;
  if (CAM_MODES[view.mode].aimFacing) player.facing = angLerp(player.facing, view.yaw, 1 - Math.exp(-dt * 20));
  else if (mag > 0.1 && player.facingLock <= 0 && !player.anim)
    player.facing = angLerp(player.facing, Math.atan2(mx, mz), 1 - Math.exp(-dt * 12));

  let plan = null, door = null, point = null;
  if (!player.anim){
    plan = mag > 0.2 ? probeParkour(mx / mag, mz / mag) : probeParkour(Math.sin(player.facing), Math.cos(player.facing));
    point = nearestPoint();
    door = point ? null : nearestDoor();
  }

  updateJump(input.jump, plan, dt);
  if (input.dash && !player.noDash) tryDash(mx, mz, mag);
  if (point?.hold){   // удерживать, а не нажимать: спасение товарища
    player.hold = input.holding ? player.hold + dt : 0;
    if (player.hold >= point.hold){ player.hold = 0; input.holding = false; emit('use', { point }); }
  } else player.hold = 0;
  if (input.interact && point){ if (!point.hold) emit('use', { point }); }
  else if (input.interact && door) toggleDoor(door);
  player.fireCD -= dt; player.dashCD -= dt;
  if ((input.attack || input.attackHeld) && player.fireCD <= 0){
    if (game.mode === 'sandbox') fire(eye, fwd); else if (input.attack) emit('throw', aim(eye, fwd));
    player.fireCD = CFG.fireRate;
  }
  input.jump = input.dash = input.interact = input.attack = false;

  // физика мелкими шагами, чтобы не пролетать сквозь стены
  const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
  for (let i = 0; i < n; i++){ stepPlayer(h, mx, mz); stepBodies(h); }
  stepDoors(dt);

  player.squash = Math.max(0, player.squash - dt * 3);
  const lean = player.dashT > 0 ? 0.35 : player.anim ? 0.25 : 0;
  player.lean += (lean - player.lean) * (1 - Math.exp(-dt * 18));
  return { plan, door, point };
}
