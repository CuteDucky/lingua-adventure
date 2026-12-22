import { CFG } from './config.js';

// Поиск пути для ботов: сетка проходимости и поле расстояний до цели. Двери считаются проходимыми.
const STEP = 0.5;

export function buildNav(level, blocked = () => false){
  const cols = Math.round(level.w / STEP), rows = Math.round(level.d / STEP), open = new Uint8Array(cols * rows);
  const nav = { cols, rows, x0: -level.w / 2 + STEP / 2, z0: -level.d / 2 + STEP / 2, open };
  const r = CFG.playerR + 0.08, solid = level.boxes.filter(b => !b.door && b.min[1] < CFG.playerH && b.max[1] > CFG.stepUp);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++){
    const x = nav.x0 + i * STEP, z = nav.z0 + j * STEP;
    open[j * cols + i] = !blocked(x, z) && !solid.some(b => x + r > b.min[0] && x - r < b.max[0] && z + r > b.min[2] && z - r < b.max[2]) ? 1 : 0;
  }
  return nav;
}

// Ближайшая проходимая клетка к точке
export function cellAt(nav, x, z){
  const ci = Math.round((x - nav.x0) / STEP), cj = Math.round((z - nav.z0) / STEP);
  for (let rad = 0; rad < 12; rad++){
    let best = -1, bd = Infinity;
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++){
      if (Math.max(Math.abs(di), Math.abs(dj)) !== rad) continue;
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= nav.cols || j >= nav.rows || !nav.open[j * nav.cols + i]) continue;
      const d = di * di + dj * dj; if (d < bd){ bd = d; best = j * nav.cols + i; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
const NB = [[1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 3], [1, -1, 3], [-1, 1, 3], [-1, -1, 3]];

// Расстояние каждой клетки до цели (прямой шаг 2, диагональ 3); -1 — недостижимо
export function fieldTo(nav, x, z){
  const dist = new Int32Array(nav.cols * nav.rows).fill(-1), start = cellAt(nav, x, z);
  if (start < 0) return dist;
  const buckets = [[start]]; dist[start] = 0;
  for (let d = 0; d < buckets.length; d++) for (const c of buckets[d] ?? []){
    if (dist[c] !== d) continue;
    const i = c % nav.cols, j = (c - i) / nav.cols;
    for (const [di, dj, w] of NB){
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= nav.cols || b >= nav.rows) continue;
      const n = b * nav.cols + a;
      if (!nav.open[n] || (di && dj && !(nav.open[j * nav.cols + a] && nav.open[b * nav.cols + i]))) continue;   // углы не срезаем
      if (dist[n] !== -1 && dist[n] <= d + w) continue;
      dist[n] = d + w; (buckets[d + w] ??= []).push(n);
    }
  }
  return dist;
}

// Точка в паре шагов дальше по пути к цели, или null, если уже пришли или пути нет
export function follow(nav, dist, x, z, ahead = 3){
  let c = cellAt(nav, x, z); if (c < 0 || dist[c] <= 0) return null;
  for (let k = 0; k < ahead; k++){
    const i = c % nav.cols, j = (c - i) / nav.cols; let best = c;
    for (const [di, dj] of NB){
      const a = i + di, b = j + dj, n = b * nav.cols + a;
      if (a < 0 || b < 0 || a >= nav.cols || b >= nav.rows || dist[n] < 0) continue;
      if (di && dj && !(nav.open[j * nav.cols + a] && nav.open[b * nav.cols + i])) continue;
      if (dist[n] < dist[best]) best = n;
    }
    if (best === c) break; c = best;
  }
  const i = c % nav.cols, j = (c - i) / nav.cols;
  return { x: nav.x0 + i * STEP, z: nav.z0 + j * STEP };
}
