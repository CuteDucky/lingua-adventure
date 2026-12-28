import { CFG } from './config.js';
import { game } from './state.js';

// Коллайдеры — прямоугольники без поворота (AABB): {min:[x,y,z], max:[x,y,z], active}
export function boxHit(b, x0, y0, z0, x1, y1, z1){
  return b.active && x1 > b.min[0] && x0 < b.max[0] && y1 > b.min[1] && y0 < b.max[1] && z1 > b.min[2] && z0 < b.max[2];
}
export function playerHit(b, x, y, z){
  const r = CFG.playerR; return boxHit(b, x - r, y, z - r, x + r, y + CFG.playerH, z + r);
}
export function overXZ(b, x, z, r){
  return b.active && x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2];
}
export function freeAt(x, y, z){
  if (y < -0.001) return false;
  for (const b of game.level.boxes) if (playerHit(b, x, y, z)) return false;
  return true;
}
export function groundAt(x, z, maxY){
  let g = 0;
  for (const b of game.level.boxes) if (b.max[1] <= maxY && overXZ(b, x, z, CFG.playerR)) g = Math.max(g, b.max[1]);
  return g;
}
export function rayRange(o, d, b){
  let t0 = -Infinity, t1 = Infinity; const oa = [o.x, o.y, o.z], da = [d.x, d.y, d.z];
  for (let i = 0; i < 3; i++){
    if (Math.abs(da[i]) < 1e-9){ if (oa[i] < b.min[i] || oa[i] > b.max[i]) return null; continue; }
    let a = (b.min[i] - oa[i]) / da[i], c = (b.max[i] - oa[i]) / da[i];
    if (a > c){ const s = a; a = c; c = s; }
    if (a > t0) t0 = a; if (c < t1) t1 = c;
  }
  return (t0 > t1 || t1 < 0) ? null : [t0, t1];
}
export const raycast = (o, d, maxD) => raycastIn(game.level, o, d, maxD);
export function raycastIn(level, o, d, maxD){
  let best = maxD;
  if (d.y < -1e-6){ const t = -o.y / d.y; if (t >= 0 && t < best) best = t; }
  for (const b of level.boxes){
    if (!b.active || b.see) continue;
    const r = rayRange(o, d, b); if (!r) continue;
    best = Math.min(best, Math.max(0, r[0]));
  }
  return best;
}
export function insideAny(x, y, z){
  for (const b of game.level.boxes) if (boxHit(b, x, y, z, x, y, z)) return true;
  return false;
}
