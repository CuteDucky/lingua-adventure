import { CFG } from './config.js';

// Кирпичики, из которых собираются уровни. L — данные уровня: { boxes, doors, ... }
export function addBox(L, x, y0, z, sx, sy, sz, kind){
  const b = { min: [x - sx/2, y0, z - sz/2], max: [x + sx/2, y0 + sy, z + sz/2], active: true, kind };
  L.boxes.push(b);
  return b;
}

// orient 'v' — стена вдоль Z (line — её x), 'h' — вдоль X (line — её z); along — середина проёма
export function addDoor(L, orient, line, along){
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

// Граница между клетками: 0 — глухая стена, 'open' | 'door' | 'barrier' — проём
export function buildEdge(L, orient, line, along, state, cell = CFG.cell){
  // Концы стен стыкуются со столбиками в узлах сетки: наложение граней даёт мерцание.
  const T = CFG.wallT, WH = CFG.wallH, g = CFG.gap, len = cell - T;
  const seg = (a, l, y0, h, kind) => orient === 'v'
    ? addBox(L, line, y0, a, T, h, l, kind) : addBox(L, a, y0, line, l, h, T, kind);
  if (!state){ seg(along, len, 0, WH, 'wall'); return; }
  const sl = (len - g) / 2;
  seg(along - g/2 - sl/2, sl, 0, WH, 'wall');
  seg(along + g/2 + sl/2, sl, 0, WH, 'wall');
  if (state === 'door'){ seg(along, g, CFG.doorH, WH - CFG.doorH, 'wall'); addDoor(L, orient, line, along); }
  if (state === 'barrier') seg(along, g, 0, 0.75, 'barrier');
}
