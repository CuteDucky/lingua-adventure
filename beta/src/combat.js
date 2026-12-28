import { CFG, CAM_TOP } from './config.js';
import { V3 } from './three.js';
import { player, view } from './state.js';
import { raycast, insideAny } from './collision.js';
import { spawnBody } from './bodies.js';
import { emit } from './events.js';

// Откуда и куда лететь броску: из рук героя в точку под прицелом. eye — камера, fwd — взгляд.
export function aim(eye, fwd){
  const p = player.pos, from = new V3(p.x, p.y + 1.25, p.z);
  let dir;
  if (view.mode === CAM_TOP) dir = new V3(Math.sin(player.facing), 0.15, Math.cos(player.facing)).normalize();
  else {
    dir = eye.clone().addScaledVector(fwd, raycast(eye, fwd, 80)).sub(from);
    const near = dir.length() < 0.6; dir.normalize();
    if (near || dir.dot(fwd) < 0.2) dir.copy(fwd);
    player.facing = Math.atan2(dir.x, dir.z); player.facingLock = 0.4;
  }
  const flat = new V3(dir.x, 0, dir.z).normalize(), sp = from.clone().addScaledVector(flat, 0.5);
  if (insideAny(sp.x, sp.y, sp.z)) sp.copy(from);
  return { from: sp, dir };
}

export function fire(eye, fwd){
  const { from: sp, dir } = aim(eye, fwd), V = CFG.cubeSpeed, s = CFG.cubeSize / 2;
  const body = spawnBody([sp.x, sp.y, sp.z], [dir.x * V, dir.y * V + 1.5, dir.z * V], [s, s, s], 'cube', CFG.cubeLife);
  emit('shot', { body }); emit('vibrate', { pattern: 8 });
}
