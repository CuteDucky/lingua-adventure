import { CFG } from './config.js';
import { V3 } from './three.js';
import { game, bodies } from './state.js';
import { boxHit } from './collision.js';
import { emit } from './events.js';

// Мелкие физические тела. kind: 'cube' (атака) | 'debris' (обломки двери) | 'tome', 'ice' (брошенная книга) | 'page'
const rand = s => (Math.random() - 0.5) * s;

export function spawnBody(pos, vel, half, kind, life, g = CFG.gravity){
  const b = { kind, g, pos: pos.slice(), vel: vel.slice(), half, life, rot: new V3(), ang: new V3(rand(14), rand(14), rand(14)) };
  bodies.push(b);
  if (bodies.length > CFG.maxBodies) bodies.splice(0, bodies.length - CFG.maxBodies);
  return b;
}
export function clearBodies(){ bodies.length = 0; }

export function stepBodies(h){
  for (let i = bodies.length - 1; i >= 0; i--){
    const B = bodies[i]; B.life -= h;
    if (B.life <= 0){ bodies.splice(i, 1); continue; }
    const p = B.pos, v = B.vel, hf = B.half;
    v[1] -= B.g * h;
    let onGround = false;
    for (let a = 0; a < 3; a++){
      p[a] += v[a] * h;
      if (a === 1 && p[1] - hf[1] < 0){
        if (v[1] < -1) emit('body:hit', { body: B, box: null });
        p[1] = hf[1]; v[1] = Math.abs(v[1]) < 1 ? 0 : -v[1] * 0.4; onGround = true; B.ang.multiplyScalar(0.8);
      }
      for (const b of game.level.boxes){
        if (b.see || !boxHit(b, p[0]-hf[0], p[1]-hf[1], p[2]-hf[2], p[0]+hf[0], p[1]+hf[1], p[2]+hf[2])) continue;
        if (Math.abs(v[a]) > 1) emit('body:hit', { body: B, box: b });
        if (v[a] > 0) p[a] = b.min[a] - hf[a] - 1e-4;
        else { p[a] = b.max[a] + hf[a] + 1e-4; if (a === 1) onGround = true; }
        v[a] = (a === 1 && Math.abs(v[a]) < 1) ? 0 : -v[a] * 0.4;
        B.ang.multiplyScalar(0.7);
      }
    }
    if (onGround){ const f = Math.max(0, 1 - 7 * h); v[0] *= f; v[2] *= f; B.ang.multiplyScalar(Math.max(0, 1 - 5 * h)); }
    B.rot.addScaledVector(B.ang, h);
  }
}
