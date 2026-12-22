import { CFG } from './config.js';
import { mulberry32, shuffle } from './util.js';

// Генератор уровня: seed -> чистые данные, без графики.
//   boxes    — коллайдеры {min:[x,y,z], max:[x,y,z], active, kind, door?}
//   doors    — двери {orient, line, along, center, box, state, angle, target}
//   passages — проходы: v[i][j] между комнатами (i,j)-(i+1,j), h[i][j] между (i,j)-(i,j+1);
//              0 | 'open' | 'door' | 'barrier'
//   rooms    — центры комнат {i, j, x, z}
// ВАЖНО: порядок вызовов rnd() — часть формата уровня. Новые случайности добавляйте в конец.

const PALETTE = ['#cfd8c4', '#d8cfc0', '#c6d3dc', '#ddd3c8', '#cbd6c9', '#d6cbd8', '#e0d8bf'];

function addBox(L, x, y0, z, sx, sy, sz, kind){
  const b = { min: [x - sx/2, y0, z - sz/2], max: [x + sx/2, y0 + sy, z + sz/2], active: true, kind };
  L.boxes.push(b);
  return b;
}

function addDoor(L, orient, line, along){
  const g = CFG.gap, v = orient === 'v';
  const box = {
    min: v ? [line - 0.1, 0, along - g/2] : [along - g/2, 0, line - 0.1],
    max: v ? [line + 0.1, CFG.doorH, along + g/2] : [along + g/2, CFG.doorH, line + 0.1],
    active: true, kind: 'door',
  };
  const door = { id: L.doors.length, orient, line, along, box, state: 'closed', angle: 0, target: 0,
    center: v ? { x: line, y: 1.2, z: along } : { x: along, y: 1.2, z: line } };
  box.door = door;
  L.boxes.push(box); L.doors.push(door);
}

function buildEdge(L, orient, line, along, state){
  // Концы стен стыкуются со столбиками в узлах сетки: наложение граней даёт мерцание.
  const T = CFG.wallT, WH = CFG.wallH, g = CFG.gap, len = CFG.cell - T;
  const seg = (a, l, y0, h, kind) => orient === 'v'
    ? addBox(L, line, y0, a, T, h, l, kind) : addBox(L, a, y0, line, l, h, T, kind);
  if (!state){ seg(along, len, 0, WH, 'wall'); return; }
  const sl = (len - g) / 2;
  seg(along - g/2 - sl/2, sl, 0, WH, 'wall');
  seg(along + g/2 + sl/2, sl, 0, WH, 'wall');
  if (state === 'door'){ seg(along, g, CFG.doorH, WH - CFG.doorH, 'wall'); addDoor(L, orient, line, along); }
  if (state === 'barrier') seg(along, g, 0, 0.75, 'barrier');
}

function carveMaze(N, rnd){
  const visited = Array.from({ length: N }, () => Array(N).fill(false));
  const v = Array.from({ length: N - 1 }, () => Array(N).fill(0));
  const h = Array.from({ length: N }, () => Array(N - 1).fill(0));
  const stack = [[0, 0]]; visited[0][0] = true;
  while (stack.length){   // рекурсивный backtracker
    const [i, j] = stack[stack.length - 1], nb = [];
    if (i > 0 && !visited[i-1][j]) nb.push([i-1, j, () => v[i-1][j] = 1]);
    if (i < N-1 && !visited[i+1][j]) nb.push([i+1, j, () => v[i][j] = 1]);
    if (j > 0 && !visited[i][j-1]) nb.push([i, j-1, () => h[i][j-1] = 1]);
    if (j < N-1 && !visited[i][j+1]) nb.push([i, j+1, () => h[i][j] = 1]);
    if (!nb.length){ stack.pop(); continue; }
    const n = nb[Math.floor(rnd() * nb.length)]; n[2]();
    visited[n[0]][n[1]] = true; stack.push([n[0], n[1]]);
  }
  // дополнительные проходы, чтобы путь был не один, и тип каждого прохода
  const pick = () => { const r = rnd(); return r < 0.35 ? 'door' : r < 0.55 ? 'barrier' : 'open'; };
  for (const rows of [v, h]) for (const row of rows) for (let k = 0; k < row.length; k++){
    if (!row[k] && rnd() < 0.18) row[k] = 1;
    if (row[k]) row[k] = pick();
  }
  return { v, h };
}

function furnish(L, cx, cz, rnd){   // препятствия по углам, центральный «крест» комнаты свободен
  const slots = shuffle([[-1,-1],[1,-1],[-1,1],[1,1]], rnd);
  const count = Math.floor(rnd() * 3) + (rnd() < 0.35 ? 1 : 0);
  for (let k = 0; k < count; k++){
    const [sx, sz] = slots[k];
    const px = cx + sx * 2.35 + (rnd() - 0.5) * 0.3, pz = cz + sz * 2.35 + (rnd() - 0.5) * 0.3;
    const r = rnd();
    if (r < 0.32) addBox(L, px, 0, pz, 0.9 + rnd() * 0.7, 0.8, 0.9 + rnd() * 0.7, 'crate');     // перепрыгнуть
    else if (r < 0.58) addBox(L, px, 0, pz, 2.1, 1.6 + rnd() * 0.6, 2.1, 'platform');           // запрыгнуть
    else if (r < 0.82){                                                                         // «лесенка»
      addBox(L, cx + sx * 1.55, 0, pz, 1.0, 0.85, 1.2, 'crate');
      addBox(L, cx + sx * 2.85, 0, pz, 1.5, 2.1, 1.5, 'platform');
    } else addBox(L, px, 0, pz, 0.9, 3.4 + rnd(), 0.9, 'pillar');                               // не залезть
  }
}

export function generateLevel(seed){
  const rnd = mulberry32(seed);
  const N = CFG.grid, S = CFG.cell, half = N * S / 2;
  const cc = i => -half + S * (i + 0.5);
  const L = { seed, size: N * S, boxes: [], doors: [], rooms: [], spawn: { x: cc(0), y: 0, z: cc(0) } };

  L.passages = carveMaze(N, rnd);
  L.floorColors = Array.from({ length: N }, () => Array.from({ length: N }, () => PALETTE[Math.floor(rnd() * PALETTE.length)]));
  L.floorColors[0][0] = '#bfe3c4';

  for (let a = 0; a <= N; a++) for (let b = 0; b <= N; b++)
    addBox(L, -half + S * a, 0, -half + S * b, CFG.wallT, CFG.wallH, CFG.wallT, 'wall');
  for (let k = 0; k < N; k++) for (const o of ['v', 'h']){ buildEdge(L, o, -half, cc(k), 0); buildEdge(L, o, half, cc(k), 0); }
  for (let i = 0; i < N - 1; i++) for (let j = 0; j < N; j++) buildEdge(L, 'v', -half + S * (i + 1), cc(j), L.passages.v[i][j]);
  for (let i = 0; i < N; i++) for (let j = 0; j < N - 1; j++) buildEdge(L, 'h', -half + S * (j + 1), cc(i), L.passages.h[i][j]);

  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++){
    L.rooms.push({ i, j, x: cc(i), z: cc(j) });
    if (i || j) furnish(L, cc(i), cc(j), rnd);
  }
  return L;
}
