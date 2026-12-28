import { CFG } from './config.js';
import { addBox, buildEdge } from './blocks.js';
import { mulberry32, shuffle } from './util.js';

// «Особняк живых слов» — постоянная карта праздничной партии (docs/DESIGN.md).
// План сверху, север — вверху. Одинаковые буквы рядом — одно помещение.
//   H зал · S кабинет · W мастерская · A чердак · k библиотека · g галереи
const CELL = 7;
const PLAN = [
  'ggAAAgg',
  'gkkkkkg',
  'SSkkkWW',
  'SSHHHWW',
  'ggHHHgg',
];
// Проёмы: 'ряд,столбец,E' — в сторону востока, 'ряд,столбец,S' — в сторону юга
const PASS = {
  '2,2,S': 'open', '2,4,S': 'open', '4,1,E': 'open', '4,4,E': 'open',     // зал
  '3,0,S': 'door', '2,1,E': 'door', '1,0,S': 'open',                      // кабинет
  '3,6,S': 'door', '2,4,E': 'door', '1,6,S': 'open',                      // мастерская
  '0,3,S': 'door', '0,1,E': 'door', '0,4,E': 'door',                      // чердак
  '1,0,E': 'open', '1,5,E': 'open', '0,1,S': 'barrier', '0,5,S': 'barrier',
};
const ROWS = PLAN.length, COLS = PLAN[0].length, W = COLS * CELL, D = ROWS * CELL;
const cx = c => -W / 2 + CELL * (c + 0.5), cz = r => -D / 2 + CELL * (r + 0.5);

// Три книги. id совпадает с тегом вопросов в учебных пакетах.
export const STATIONS = [
  { id: 'lock',  title: 'Кабинет',    icon: 'key',        color: '#f0b429', x: -17.5, z: 3.5 },
  { id: 'cable', title: 'Мастерская', icon: 'scissors',   color: '#35b8a6', x: 17.5,  z: 3.5 },
  { id: 'panel', title: 'Чердак',     icon: 'flashlight', color: '#b07cf0', x: 0,     z: -14.2 },
];
const BOOK_SAFE_R = 3;
const FLOOR = { H: '#8a6aa8', S: '#a8865a', W: '#4f8f8c', A: '#9a78c4', k: '#7a5c9c', g: '#8c86a8' };

const FURNITURE = [   // [вид, x, z, ширина X, глубина Z, высота] — одинаковая в каждой партии
  // зал
  ['table', -5.4, 9.4, 1.2, 2.4, 0.8], ['pillar', -7.4, 16, 0.8, 0.8, 3.8], ['pillar', 7.4, 16, 0.8, 0.8, 3.8],
  // библиотека: шкафы образуют проходы, в которых можно уйти от погони
  ['shelf', -13.6, -8.9, 0.7, 2.6, 3], ['shelf', -9, -5.2, 0.7, 2.6, 3], ['shelf', -4.6, -8.9, 0.7, 2.6, 3],
  ['shelf', 4.6, -8.9, 0.7, 2.6, 3], ['shelf', 9, -5.2, 0.7, 2.6, 3], ['shelf', 13.6, -8.9, 0.7, 2.6, 3],
  ['shelf', -4.9, -0.2, 4, 0.7, 3], ['shelf', 4.9, -0.2, 4, 0.7, 3], ['table', 0, -3.6, 2.4, 1.2, 0.8],
  // галереи
  ['table', -17.5, -14, 2.4, 1.2, 0.8], ['table', 17.5, -14, 2.4, 1.2, 0.8],
  ['crate', -14.6, 15.8, 1.2, 1.2, 0.8], ['crate', 14.6, 15.8, 1.2, 1.2, 0.8],
  // у стен комнат
  ['shelf', -23.9, 1.2, 0.7, 4.4, 3], ['shelf', 23.9, 1.2, 0.7, 4.4, 3],
];
// Мебель, которую ведущий выбирает перед стартом: по расстановке А или Б на комнату (docs/DESIGN.md, «План неизменен»)
export const LAYOUTS = [
  { room: 'Кабинет', A: [['crate', -23.2, -1.9, 1.4, 1.2, 0.8], ['table', -22.9, 5.6, 1.4, 2, 0.8], ['barrier', -13.3, 6.4, 4.6, 0.4, 0.8], ['shelf', -14.4, 9.9, 4.4, 0.7, 3]],
    B: [['bench', -12.6, 5.4, 1, 2.6, 0.5], ['table', -14.8, 8.6, 2.6, 1.2, 0.8], ['screen', -17.6, 8.2, 0.25, 3, 2.5], ['shelf', -14.6, -2.9, 4.4, 0.7, 3]] },
  { room: 'Мастерская', A: [['crate', 23.3, 5.6, 1.5, 1.4, 0.8], ['stack', 23.3, 7.25, 1.5, 1.7, 2.9], ['table', 13.4, 6.8, 1.4, 2.8, 0.8], ['crate', 13, -2.4, 1.2, 1.2, 0.8]],
    B: [['crate', 11.7, 4.4, 1.5, 1.4, 0.8], ['stack', 11.7, 6.05, 1.5, 1.7, 2.9], ['shelf', 15, 8.4, 0.7, 3.4, 3], ['table', 22.8, 6.2, 1.4, 2.4, 0.8]] },
  { room: 'Чердак', A: [['crate', -6.2, -16.3, 1.5, 1, 0.8], ['table', -6.2, -11.7, 1.2, 1.8, 0.8], ['barrier', 6, -16, 0.4, 2.4, 0.8], ['crate', 6.2, -12, 1.5, 1, 0.8]],
    B: [['crate', 5.2, -16.5, 1.5, 1, 0.8], ['crate', 7.6, -16.5, 1.5, 1, 0.8], ['screen', 6, -15, 3.6, 0.25, 2.5], ['table', -5.4, -12, 2.2, 1.2, 0.8]] },
];
export const layoutsOk = v => /^[AB]{3}(-\d{1,6})?$/.test(v);   // «ABA» или «ABA-48151»: с сидом появляются хлам на чердаке и подвал

// Чердак по сиду: хлам разной высоты по обе стороны от прохода. Полоса у z = -14 свободна, поэтому пройти можно всегда.
const JUNK = [['bench', 0.5], ['crate', 0.8], ['table', 0.8], ['platform', 1.2], ['crate', 1.5], ['stack2', 1.9], ['platform', 2.3], ['lectern', 1.1]];
function attic(L, rnd){
  for (const side of [-1, 1]) for (const z of [-16.6, -15.4, -12.6, -11.4]) for (const c of [4.3, 5.9, 7.5, 9.1]){
    if (rnd() < 0.24 || (Math.abs(z + 14) < 1.5 && c > 9)) continue;   // у боковых дверей просторно
    const [kind, h] = JUNK[Math.floor(rnd() * JUNK.length)], w = 0.95 + rnd() * 0.5, d = 0.8 + rnd() * 0.3;
    addBox(L, side * c, 0, z, w, h + Math.round(rnd() * 3) * 0.1, d, kind);
  }
}
// Подвал по сиду: лабиринт 10×3 клетки за северной стеной, входы из обеих галерей.
const CELLAR = { x0: -20, z0: -29.5, cols: 10, rows: 3, cell: 4 };
function cellar(L, rnd){
  const { x0, z0, cols, rows, cell } = CELLAR, X = i => x0 + cell * (i + 0.5), Z = j => z0 + cell * (j + 0.5);
  const seen = new Set(['3,0']), links = new Set(), far = { d: 0 }, stack = [[3, 0, 0]], key = (a, b, c, d) => a + b * cols < c + d * cols ? `${a},${b}|${c},${d}` : `${c},${d}|${a},${b}`;
  while (stack.length){
    const [i, j, n] = stack[stack.length - 1], next = shuffle([[i+1, j], [i-1, j], [i, j+1], [i, j-1]], rnd).find(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && !seen.has(a + ',' + b));
    if (!next){ stack.pop(); continue; }
    if (n + 1 > far.d && next[1] < rows - 1) Object.assign(far, { d: n + 1, x: X(next[0]), z: Z(next[1]) });
    links.add(key(i, j, ...next)); seen.add(next.join()); stack.push([...next, n + 1]);
  }
  const open = (a, b, c, d) => links.has(key(a, b, c, d)) || rnd() < 0.14;
  for (let i = 0; i <= cols; i++) for (let j = 0; j < rows; j++) if (i === 0 || i === cols || !open(i - 1, j, i, j)) buildEdge(L, 'v', x0 + cell * i, Z(j), 0, cell);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (j === 0 || !open(i, j - 1, i, j)) buildEdge(L, 'h', z0 + cell * j, X(i), 0, cell);
  for (let i = 0; i <= cols; i++) for (let j = 0; j < rows; j++) addBox(L, x0 + cell * i, 0, z0 + cell * j, CFG.wallT, CFG.wallH, CFG.wallT, 'wall');
  return far;   // самая дальняя клетка: там лежит трудная страница
}

export function buildMansion(layout = 'AAA'){
  const seed = +(layout.split('-')[1] ?? 0), rnd = mulberry32(seed), pass = seed ? { ...PASS, '-1,1,S': 'open', '-1,5,S': 'open' } : PASS;
  const L = { id: 'mansion', layout, theme: 'mansion', w: W, d: D, boxes: [], doors: [], rooms: [], points: [], signs: [], decor: [] };
  const at = (r, c) => PLAN[r]?.[c] ?? null;
  const edgeE = (r, c) => { const a = at(r, c), b = at(r, c + 1); return a === null && b === null ? 'none' : a === b ? 'none' : pass[`${r},${c},E`] ?? 0; };
  const edgeS = (r, c) => { const a = at(r, c), b = at(r + 1, c); return a === null && b === null ? 'none' : a === b ? 'none' : pass[`${r},${c},S`] ?? 0; };

  for (let r = -1; r < ROWS; r++) for (let c = -1; c < COLS; c++){
    const x = -W / 2 + CELL * (c + 1), z = -D / 2 + CELL * (r + 1);   // узел к юго-востоку от клетки
    if ([edgeE(r, c), edgeE(r + 1, c), edgeS(r, c), edgeS(r, c + 1)].some(e => e !== 'none'))
      addBox(L, x, 0, z, CFG.wallT, CFG.wallH, CFG.wallT, 'wall');
    if (r >= 0 && edgeE(r, c) !== 'none') buildEdge(L, 'v', x, cz(r), edgeE(r, c), CELL);
    if (c >= 0 && edgeS(r, c) !== 'none') buildEdge(L, 'h', z, cx(c), edgeS(r, c), CELL);
  }
  for (const [kind, x, z, sx, sz, h] of [...FURNITURE, ...LAYOUTS.flatMap((r, i) => seed && i === 2 ? [] : r[layout[i]])]) addBox(L, x, 0, z, sx, h, sz, kind);

  let far = null;
  if (seed){ attic(L, rnd); far = cellar(L, rnd); L.d = D + 2 * CELLAR.rows * CELLAR.cell; }

  for (const s of STATIONS){
    addBox(L, s.x, 0, s.z, 0.7, 1.05, 0.5, 'lectern');
    L.points.push({ type: 'book', ...s, r: 2.2, label: 'Книга' });
  }
  // Клетка-книга в зале: сюда попадают пойманные. see — сквозь прутья видно и можно бросать.
  const K = L.cage = { x: 0, z: 6.2, half: 1.6 }, t = 0.12, len = K.half * 2;
  for (const s of [-1, 1]){
    addBox(L, K.x + s * K.half, 0, K.z, t, 3, len + t, 'cage').see = true;
    addBox(L, K.x, 0, K.z + s * K.half, len - t, 3, t, 'cage').see = true;
  }
  L.cageSpots = [[-0.8, -0.6], [0.8, -0.6], [-0.8, 0.7], [0.8, 0.7], [0, 0], [0, -0.9]].map(([x, z]) => ({ x: K.x + x, z: K.z + z }));
  L.points.push({ type: 'cage', id: 'cage', x: K.x, z: K.z, r: 3.4, label: 'Спасти', hold: 2, color: '#4fe0d0', off: true });
  // Секреты и лавка зелий. y — высота, на которую нужно забраться
  const top = L.boxes.find(b => b.kind === 'stack');
  L.points.push({ type: 'secret', id: 'secret', x: (top.min[0] + top.max[0]) / 2, z: (top.min[2] + top.max[2]) / 2, y: 2.9, r: 1.3, label: 'Золотая закладка', color: '#ffd34d', off: true });
  const page = far ?? { x: -22.8, z: 8.6 };
  addBox(L, page.x, 0, page.z, 0.9, 1, 0.7, 'lectern'); L.points.push({ type: 'riddle', id: 'riddle', x: page.x, z: page.z, r: 1.9, label: 'Трудная страница', color: '#ff6ad5', off: true });
  addBox(L, 9.2, 0, 8.6, 1, 1.1, 3, 'counter'); L.points.push({ type: 'shop', id: 'shop', x: 8.4, z: 8.6, r: 2.6, label: 'Лавка зелий', color: '#ff5d73', off: true });
  L.points.push({ type: 'exit', id: 'exit', x: 0, z: D / 2 - 0.4, r: 3, label: 'Открыть', title: 'Выход', color: '#ffd977' });

  // Перехват здесь не действует: зал с выходом и круги вокруг книг
  L.safe = { rects: [{ x0: cx(2) - CELL / 2, z0: cz(3) - CELL / 2, x1: cx(4) + CELL / 2, z1: D / 2 }],
    circles: STATIONS.map(s => ({ x: s.x, z: s.z, r: BOOK_SAFE_R })) };
  L.spawn = { x: 0, y: 0, z: 11, yaw: Math.PI };
  L.spawns = [-4, -1.4, 1.4, 4, -2.7, 2.7].map((x, i) => ({ x, y: 0, z: i < 4 ? 11.5 : 14, yaw: Math.PI }));
  L.keeperSpawn = { x: 0, y: 0, z: -5, yaw: 0 };
  L.patrolRoute = [[-14, -5], [-21, -14], [-14, -13], [-21, -7], [0, -7], [0, 1.6], [-8.5, 0], [8.5, 0], [21, -7], [14, -13], [21, -14], [14, -5], [-21, 14], [21, 14]]
    .map(([x, z]) => ({ x, z }));

  // Пол: цвет помещения, дорожки-указатели от зала к книгам
  const [lock, cable, panel] = STATIONS;
  L.floor = {
    tiles: PLAN.flatMap((row, r) => [...row].map((k, c) => ({ x: cx(c), z: cz(r), w: CELL, d: CELL, color: FLOOR[k], kind: k }))).concat(seed ? Array.from({ length: CELLAR.cols * CELLAR.rows }, (_, n) => ({ x: CELLAR.x0 + CELLAR.cell * (n % CELLAR.cols + 0.5), z: CELLAR.z0 + CELLAR.cell * (Math.floor(n / CELLAR.cols) + 0.5), w: CELLAR.cell, d: CELLAR.cell, color: '#5a5f8c', kind: 'b' })) : []),
    rugs: [{ x: 0, z: 13.2, w: 5.4, d: 8, color: '#a856c8' }, ...STATIONS.map(s => ({ x: s.x, z: s.z, r: BOOK_SAFE_R, color: s.color }))],
    paths: [
      { color: lock.color, pts: [[-4.5, 14], [-21, 14], [-21, 7], [-19.5, 5.5]] },
      { color: cable.color, pts: [[4.5, 14], [21, 14], [21, 7], [19.5, 5.5]] },
      { color: panel.color, pts: [[-7, 9.8], [-7, 1.8], [-1.6, 1.8], [-1.6, -7], [0, -8], [0, -11.4]] },
      { color: panel.color, pts: [[7, 9.8], [7, 1.8], [1.6, 1.8], [1.6, -7], [0, -8]] },
    ],
  };
  // Указатели: ry — куда смотрит лицевая сторона (0 — на юг, +Z)
  const sign = (s, x, z, ry, y = 3.3) => L.signs.push({ x, y, z, ry, icon: s.icon, color: s.color, text: s.title });
  const half = CFG.wallT / 2 + 0.03;
  sign(lock, -10.5 + half, 14, Math.PI / 2); sign(cable, 10.5 - half, 14, -Math.PI / 2);
  sign(panel, -7, 3.5 + half, 0); sign(panel, 7, 3.5 + half, 0);
  sign(lock, -21, 10.5 + half, 0); sign(cable, 21, 10.5 + half, 0);
  sign(lock, -10.5 + half, 0, Math.PI / 2); sign(cable, 10.5 - half, 0, -Math.PI / 2);
  sign(lock, -21, -3.5 - half, Math.PI); sign(cable, 21, -3.5 - half, Math.PI);
  sign(panel, 0, -10.5 + half, 0); sign(panel, -10.5 - half, -14, -Math.PI / 2); sign(panel, 10.5 + half, -14, Math.PI / 2);
  // Окна на внешних стенах и фонари у проёмов
  const w = W / 2 - half, n = D / 2 - half, add = (type, x, y, z, ry) => L.decor.push({ type, x, y, z, ry });
  for (const x of [-21, -14, 14, 21]){ if (!seed || Math.abs(x) > 20) add('window', x, 2.3, -n, 0); add('window', x, 2.3, n, Math.PI); }
  if (seed) for (const x of [-14, 14]) L.signs.push({ x, y: 3.3, z: -n, ry: 0, icon: 'door', color: '#8fb0ff', text: 'Подвал' });
  for (const z of [-14, -7, 14]){ add('window', -w, 2.3, z, Math.PI / 2); add('window', w, 2.3, z, -Math.PI / 2); }
  for (const x of [-5.2, 5.2]) add('window', x, 2.3, n, Math.PI);
  for (const x of [-9.4, -4.6, 4.6, 9.4]) add('lantern', x, 2.3, 3.5 + half + 0.1, 0);
  for (const x of [-2, 2]) add('lantern', x, 2.3, -10.5 + half + 0.1, 0);
  L.decor.push({ type: 'cage', ...K, y: 0, ry: 0 }, { type: 'shop', x: 9.2, y: 0, z: 8.6, ry: -Math.PI / 2 }, { type: 'riddle', x: page.x, y: 0, z: page.z, ry: seed ? 0 : Math.PI / 2 }, { type: 'secret', x: (top.min[0] + top.max[0]) / 2, y: 2.9, z: (top.min[2] + top.max[2]) / 2, ry: 0 }, { type: 'clock', x: 0, y: 2.9, z: 3.5 + half, ry: 0 }, { type: 'exit', x: 0, y: 0, z: D / 2 - half, ry: Math.PI });
  return L;
}

export function isSafe(level, x, z){
  const s = level.safe; if (!s) return false;
  return s.rects.some(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1)
    || s.circles.some(q => (x - q.x) ** 2 + (z - q.z) ** 2 < q.r * q.r);
}
