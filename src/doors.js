import { CFG } from './config.js';
import { game, player } from './state.js';
import { overXZ } from './collision.js';
import { spawnBody } from './bodies.js';
import { emit } from './events.js';

// Состояния двери: closed <-> open, closed -> broken (рывком)
export function nearestDoor(){
  let best = null, bd = CFG.interactDist;
  if (player.pos.y >= 1.2) return null;
  for (const d of game.level.doors){
    if (d.state === 'broken') continue;
    const dist = Math.hypot(player.pos.x - d.center.x, player.pos.z - d.center.z);
    if (dist < bd){ bd = dist; best = d; }
  }
  return best;
}

export function toggleDoor(d){
  const p = player.pos;
  if (d.state === 'closed'){
    const side = d.orient === 'v' ? (p.x < d.line ? 1 : -1) : (p.z < d.line ? -1 : 1);   // открывается от игрока
    d.target = 1.75 * side; d.state = 'open'; d.box.active = false;
  } else if (d.state === 'open'){
    d.box.active = true;
    if (overXZ(d.box, p.x, p.z, CFG.playerR + 0.05)){ d.box.active = false; emit('toast', { text: 'Отойдите от проёма' }); return; }
    d.target = 0; d.state = 'closed';
  } else return;
  emit('door:toggled', { door: d }); emit('vibrate', { pattern: 10 });
}

export function breakDoor(d, dir){
  if (d.state !== 'closed') return;
  d.state = 'broken'; d.box.active = false;
  const n = 8, g = CFG.gap, v = d.orient === 'v', R = Math.random;
  for (let k = 0; k < n; k++){
    const a = d.along - g/2 + (k + 0.5) / n * g, y = 0.4 + R() * 1.8;
    const w = (0.25 + R() * 0.25) / 2, h = (0.35 + R() * 0.4) / 2, t = 0.06, sp = 6 + R() * 5;
    spawnBody(v ? [d.line, y, a] : [a, y, d.line],
      [dir.x * sp + (R() - 0.5) * 3, 1 + R() * 4, dir.z * sp + (R() - 0.5) * 3],
      v ? [t, h, w] : [w, h, t], 'debris', 6);
  }
  emit('door:broken', { door: d, dir }); emit('vibrate', { pattern: [30, 20, 40] });
  emit('toast', { text: 'Дверь выбита!', time: 1.2 });
}

export function stepDoors(dt){
  for (const d of game.level.doors) d.angle += (d.target - d.angle) * (1 - Math.exp(-dt * 10));
}
