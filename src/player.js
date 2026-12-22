import { CFG, VAULT_MAX, CLIMB_MAX, CAM_MODES } from './config.js';
import { THREE, V3 } from './three.js';
import { game, player, view } from './state.js';
import { playerHit, boxHit, overXZ, freeAt, groundAt, rayRange } from './collision.js';
import { breakDoor } from './doors.js';
import { emit } from './events.js';

const NO_CLIMB = new Set(['wall', 'pillar', 'door', 'shelf', 'cage', 'screen', 'counter']);   // сюда залезть нельзя при любой высоте

export function resetPlayer(){
  const s = game.level.spawn;
  teleport(s);
  Object.assign(player, { dashCD: 0, fireCD: 0, jumpBuf: 0, squash: 0, lean: 0 });
}

// Мгновенный перенос с остановкой всех движений. s: { x, y, z, yaw? }
export function teleport(s){
  player.pos.set(s.x, s.y, s.z); player.vel.set(0, 0, 0);
  Object.assign(player, { anim: null, dashT: 0, groundY: s.y });
  view.yaw = s.yaw ?? 0.78; view.pitch = -0.25; player.facing = view.yaw;
}

function moveAxis(key, idx, d){
  if (!d) return null;
  const p = player.pos, r = CFG.playerR; p[key] += d;
  let blocked = false, door = null;
  for (const b of game.level.boxes){
    if (!playerHit(b, p.x, p.y, p.z)) continue;
    const top = b.max[1] - p.y;
    if (top < 0.02){ p.y = b.max[1]; continue; }   // стоим на блоке: погрешность не должна выталкивать вбок
    if (player.grounded && top <= CFG.stepUp && freeAt(p.x, b.max[1], p.z)){ p.y = b.max[1]; continue; }
    p[key] = d > 0 ? b.min[idx] - r - 1e-4 : b.max[idx] + r + 1e-4;
    blocked = true; if (b.door) door = b.door;
  }
  return blocked ? { door } : null;
}

function supported(){
  const p = player.pos;
  if (p.y <= 1e-3) return true;
  return game.level.boxes.some(b => Math.abs(b.max[1] - p.y) < 0.02 && overXZ(b, p.x, p.z, CFG.playerR));
}

// Не задевает ли путь трюка что-то кроме самого препятствия (угол стены, соседний блок)
function pathClear(pts, skip){
  const r = 0.15;
  for (let i = 1; i < pts.length; i++) for (const k of [0.25, 0.5, 0.75, 1]){
    const q = pts[i-1].clone().lerp(pts[i], k);
    for (const b of game.level.boxes)
      if (b !== skip && boxHit(b, q.x - r, q.y + 0.02, q.z - r, q.x + r, q.y + CFG.playerH, q.z + r)) return false;
  }
  return true;
}

// Паркур: что находится прямо перед игроком и что сделает прыжок.
// Возвращает план { type: 'vault' | 'climb', pts, dur, dir } или null (обычный прыжок).
export function probeParkour(dx, dz){
  const p = player.pos, r = CFG.playerR, e = 0.3;
  const base = Math.min(p.y, player.groundY);   // высоту меряем от последней опоры, а не от точки в прыжке
  const qx = p.x + dx * (r + 0.45), qz = p.z + dz * (r + 0.45);
  let best = null;
  for (const b of game.level.boxes){
    if (!boxHit(b, qx - e, p.y + 0.05, qz - e, qx + e, p.y + CLIMB_MAX + 0.6, qz + e)) continue;
    if (NO_CLIMB.has(b.kind) || b.max[1] - base > CLIMB_MAX + 0.001) return null;
    if (!best || b.max[1] > best.max[1]) best = b;
  }
  if (!best) return null;
  const top = best.max[1], h = top - base;
  if (top - p.y <= CFG.stepUp + 0.01) return null;
  const dir = new V3(dx, 0, dz);
  const rr = rayRange(new V3(p.x, top - 0.02, p.z), dir, best);
  const tn = rr ? Math.max(0, rr[0]) : r + 0.2, tf = rr ? rr[1] : tn + 0.4, depth = tf - tn;
  // перепрыгнуть: до 0.5 роста и не слишком глубокое препятствие
  if (h <= VAULT_MAX + 0.001 && depth <= 1.7){
    const lx = p.x + dx * (tf + r + 0.3), lz = p.z + dz * (tf + r + 0.3);
    const gy = groundAt(lx, lz, top + 0.05);
    const mid = new V3(p.x + dx * (tn + depth / 2), top + 0.45, p.z + dz * (tn + depth / 2));
    const pts = [p.clone(), mid, new V3(lx, gy, lz)];
    if (freeAt(lx, gy, lz) && pathClear(pts, best)) return { type: 'vault', pts, dur: 0.4 + depth * 0.08, dir };
  }
  // запрыгнуть: до 1.25 роста
  let t = tn + r + 0.2; if (t > tf - 0.05) t = (tn + tf) / 2;
  const cx = p.x + dx * t, cz = p.z + dz * t;
  if (!freeAt(cx, top, cz)) return null;
  const s = Math.max(0, tn - r - 0.05);
  const up = new V3(p.x + dx * s, top + 0.3, p.z + dz * s);
  const pts = [p.clone(), up, new V3(cx, top, cz)];
  return pathClear(pts, best) ? { type: 'climb', pts, dur: 0.32 + (top - p.y) * 0.14, dir } : null;
}

function startParkour(plan){
  player.anim = { curve: new THREE.CatmullRomCurve3(plan.pts, false, 'centripetal'), t: 0, dur: plan.dur, plan };
  player.vel.set(0, 0, 0); player.dashT = 0;
  if (!CAM_MODES[view.mode].aimFacing) player.facing = Math.atan2(plan.dir.x, plan.dir.z);
  emit('vibrate', { pattern: 12 });
}

// Нажатие прыжка запоминается на 0.15 с, чтобы сработать сразу после приземления.
export function updateJump(pressed, plan, dt){
  if (pressed) player.jumpBuf = 0.15;
  if (player.jumpBuf > 0 && !player.anim){
    if (plan){ startParkour(plan); player.jumpBuf = 0; }
    else if (player.grounded || player.coyote > 0){
      player.vel.y = CFG.jumpV; player.grounded = false; player.coyote = 0; player.jumpBuf = 0;
    }
  }
  player.jumpBuf -= dt;
}

export function tryDash(mx, mz, mag){
  if (player.dashCD > 0 || player.anim) return;
  if (mag > 0.2) player.dashDir.set(mx, 0, mz).normalize();
  else player.dashDir.set(Math.sin(player.facing), 0, Math.cos(player.facing));
  player.dashT = CFG.dashTime; player.dashCD = CFG.dashCooldown;
  if (player.vel.y < 0) player.vel.y = 0;
  emit('vibrate', { pattern: 15 });
}

function stepParkour(h){
  const a = player.anim; a.t += h;
  const u = Math.min(1, a.t / a.dur), e = u < 0.5 ? 2*u*u : 1 - Math.pow(-2*u + 2, 2) / 2;
  player.pos.copy(a.curve.getPoint(e));
  if (u < 1) return;
  player.pos.copy(a.plan.pts[a.plan.pts.length - 1]);
  player.anim = null; player.grounded = true; player.groundY = player.pos.y; player.squash = 0.5;
  if (a.plan.type === 'vault'){ player.vel.x = a.plan.dir.x * CFG.walk; player.vel.z = a.plan.dir.z * CFG.walk; }
}

// mx, mz — желаемое направление в мире, длина 0..1
export function stepPlayer(h, mx, mz){
  if (player.anim){ stepParkour(h); return; }
  const p = player.pos, v = player.vel, dashing = player.dashT > 0;
  if (dashing){
    player.dashT -= h;
    v.set(player.dashDir.x * CFG.dashSpeed, 0, player.dashDir.z * CFG.dashSpeed);
  } else {
    const V = CFG.walk * player.speedK, fast = Math.hypot(v.x, v.z) > V * 1.05;   // разгон рывка гасим и в воздухе, иначе он уносит вдвое дальше
    const acc = (player.grounded || fast ? CFG.accel : CFG.airAccel) * h,
      dx = mx * V - v.x, dz = mz * V - v.z, dl = Math.hypot(dx, dz), k = dl <= acc ? 1 : acc / dl;
    v.x += dx * k; v.z += dz * k; v.y -= CFG.gravity * h;
  }
  for (const [key, idx] of [['x', 0], ['z', 2]]){
    const hit = moveAxis(key, idx, v[key] * h);
    if (!hit) continue;
    if (!dashing) v[key] = 0;
    else if (hit.door) breakDoor(hit.door, player.dashDir);
  }

  const prevY = p.y, wasGrounded = player.grounded; p.y += v.y * h;
  let landed = false;
  if (p.y <= 0){ p.y = 0; if (v.y < 0) v.y = 0; landed = true; }
  for (const b of game.level.boxes){
    if (!playerHit(b, p.x, p.y, p.z)) continue;
    if (v.y <= 0 && prevY >= b.max[1] - 0.02){ p.y = b.max[1]; v.y = 0; landed = true; }
    else if (v.y > 0 && prevY + CFG.playerH <= b.min[1] + 0.02){ p.y = b.min[1] - CFG.playerH - 1e-4; v.y = 0; }
  }
  if (!landed && v.y <= 0) landed = supported();
  if (landed && !wasGrounded) player.squash = 0.35;
  player.grounded = landed;
  if (landed){ player.coyote = 0.12; player.groundY = p.y; } else player.coyote -= h;
}
