import { THREE } from './three.js';
import { drawIcon } from './icons.js';
import { canvasTexture } from './props.js';

// Участники партии по эскизам из docs/art. Каждая фигура — несколько склеенных сеток с цветом в вершинах:
// туловище, ноги, руки. Так на телефоне это 6–7 команд отрисовки вместо сорока.
const skinMat = new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide });
const inkMat = new THREE.MeshBasicMaterial({ color: 0x140c22, side: THREE.BackSide });
let ink = true;
export const setInk = v => { ink = v; };   // тёмный контур отключаем на телефонах

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (a, b, h, n = 7) => new THREE.CylinderGeometry(a, b, h, n), lump = r => new THREE.IcosahedronGeometry(r, 0);
const dome = (r, open = 0.55) => new THREE.SphereGeometry(r, 9, 6, 0, Math.PI * 2, 0, Math.PI * open), ring = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 5, 12, arc);

// part: [геометрия, цвет, положение, поворот?, масштаб?]
function weld(parts, grow = 0){
  const pos = [], col = [], c = new THREE.Color(), o = new THREE.Object3D(), v = new THREE.Vector3(), size = new THREE.Vector3();
  for (const [geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]] of parts){
    const g = geo.index ? geo.toNonIndexed() : geo, a = g.attributes.position; g.computeBoundingBox(); g.boundingBox.getSize(size); c.set(color);
    o.position.set(...p); o.rotation.set(...r); o.scale.set(...s.map((k, i) => k * (1 + grow * 2 / Math.max(0.05, size.getComponent(i) * k)))); o.updateMatrix();
    for (let i = 0; i < a.count; i++){ v.fromBufferAttribute(a, i).applyMatrix4(o.matrix); pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals(); return out;   // вершины не общие, поэтому грани плоские
}
function solid(parts, at = [0, 0, 0]){
  const g = new THREE.Group(), m = new THREE.Mesh(weld(parts), skinMat); m.castShadow = true; g.add(m); g.position.set(...at);
  if (ink){ const line = new THREE.Mesh(weld(parts, 0.014), inkMat); line.userData.ink = true; g.add(line); }
  return g;
}

// Одежда по местам: порядок совпадает с HEROES в party/rules.js
const LOOKS = [
  { skin: 0xf0b98d, hair: 0x5a3420, style: 'messy', top: 0xf2803a, sleeve: 0xf2803a, cuff: 0xc75a1e, pants: 0x34323c, shoe: 0xf2803a, extra: 'hood' },
  { skin: 0xe8b08a, hair: 0x2a2028, style: 'bob', top: 0x2f56a8, sleeve: 0x2f56a8, cuff: 0xf4f1ea, pants: 0xe8b08a, shoe: 0x5aa9f0, extra: 'skirt' },
  { skin: 0xeebc92, hair: 0x4a2f22, style: 'messy', top: 0x3d7d45, sleeve: 0xd9c8a6, cuff: 0xbba886, pants: 0x4d4f35, shoe: 0x6cc261, extra: 'vest' },
  { skin: 0xd99b73, hair: 0x241a22, style: 'tail', top: 0xe2619a, sleeve: 0xf4e6d2, cuff: 0xf4a3c4, pants: 0x5f7fb0, shoe: 0xf26d9c, extra: 'bomber' },
  { skin: 0x8a5a3c, hair: 0x201812, style: 'short', top: 0x8d929e, sleeve: 0x8d929e, cuff: 0x6d727e, pants: 0x33323a, shoe: 0xc9ccd6, extra: 'collar' },
  { skin: 0xf2c39c, hair: 0x8a4a2a, style: 'bob', top: 0xf5d13d, sleeve: 0x2a2630, cuff: 0x2a2630, pants: 0xd8c7a4, shoe: 0xf5d13d, extra: 'tee' },
];
export const EMBLEMS = {
  fox: 'M4 4 8.5 9h7L20 4v9l-8 8-8-8ZM9 13.5v.1M15 13.5v.1', owl: 'M8.2 9a3.2 3.2 0 1 0 .1 0M15.8 9a3.2 3.2 0 1 0 .1 0M12 14l-1.3 3h2.6ZM4 4l4 3M20 4l-4 3',
  hedgehog: 'M3 18l1.5-7L7 14l2-7 3 6 2-7 2.5 6L20 9v5l2 4Z', cat: 'M5 4v10a7 7 0 0 0 14 0V4l-4 4H9ZM1.5 13l5 1M22.5 13l-5 1M2 18l5-1.5M22 18l-5-1.5',
  moon: 'M19.5 15A8.5 8.5 0 1 1 10 4a7 7 0 0 0 9.5 11Z', comb: 'M12 2.5l4 2.3v4.6l-4 2.3-4-2.3V4.8ZM7.5 12l4 2.3v4.6l-4 2.3-4-2.3v-4.6ZM16.5 12l4 2.3v4.6l-4 2.3-4-2.3v-4.6Z',
};
const EMBLEM_BY_SLOT = Object.values(EMBLEMS);

function hair(style, c){
  const cap = [dome(0.18), c, [0, 1.625, -0.012], [-0.25, 0, 0], [1, 1.02, 1.05]];
  if (style === 'short') return [[dome(0.176, 0.5), c, [0, 1.63, -0.01], [-0.2, 0, 0]]];
  if (style === 'bob') return [cap, [tube(0.19, 0.205, 0.24, 9), c, [0, 1.55, -0.045], [0, 0, 0], [1, 1, 0.82]]];
  if (style === 'tail') return [cap, [lump(0.06), 0xf26d9c, [0, 1.72, -0.18]], [lump(0.1), c, [0, 1.66, -0.26]], [lump(0.085), c, [0, 1.52, -0.31]], [lump(0.06), c, [0, 1.39, -0.31]]];
  return [cap, ...[[-0.09, 1.79, 0.04], [0.05, 1.81, 0.02], [0.13, 1.74, -0.04], [-0.12, 1.73, -0.1], [0.02, 1.76, -0.13], [0, 1.77, 0.1]].map(([x, y, z], i) => [lump(0.075), c, [x, y, z], [i, i * 2, 0]])];
}
function accessory(n, c){
  if (n === 1) return [[dome(0.2, 0.5), c, [0, 1.65, -0.01]], [box(0.24, 0.025, 0.16), c, [0, 1.665, 0.23], [0.12, 0, 0]], [lump(0.025), 0xffffff, [0, 1.85, -0.01]]];
  if (n === 2) return [[ring(0.2, 0.018, Math.PI), 0x2a2630, [0, 1.63, 0]], [tube(0.07, 0.07, 0.05, 8), c, [-0.2, 1.6, 0], [0, 0, Math.PI / 2]], [tube(0.07, 0.07, 0.05, 8), c, [0.2, 1.6, 0], [0, 0, Math.PI / 2]]];
  return [];
}

function makeStudent(slot, acc, color){
  const L = LOOKS[slot % LOOKS.length], g = new THREE.Group(), wide = L.extra === 'vest' || L.extra === 'bomber' ? 1.12 : 1;
  const body = [
    [tube(0.2 * wide, 0.175 * wide, 0.5), L.top, [0, 1.17, 0], [0, 0, 0], [1, 1, 0.72]], [tube(0.185 * wide, 0.185 * wide, 0.07), L.extra === 'tee' ? L.sleeve : L.cuff, [0, 0.91, 0], [0, 0, 0], [1, 1, 0.74]],
    [tube(0.17, 0.16, 0.12), L.extra === 'skirt' ? 0x4a4660 : L.pants, [0, 0.85, 0], [0, 0, 0], [1, 1, 0.78]],
    [tube(0.055, 0.06, 0.1, 6), L.skin, [0, 1.45, 0]], [new THREE.SphereGeometry(0.165, 9, 7), L.skin, [0, 1.6, 0.005], [0, 0, 0], [0.94, 1.12, 0.98]],
    [box(0.03, 0.045, 0.02), 0x2a1c26, [-0.06, 1.6, 0.156]], [box(0.03, 0.045, 0.02), 0x2a1c26, [0.06, 1.6, 0.156]], [box(0.07, 0.014, 0.02), 0x9c4a4a, [0, 1.525, 0.15]],
    [box(0.33, 0.42, 0.16), 0x2b2c47, [0, 1.17, -0.225]], [box(0.25, 0.16, 0.07), 0x383a5c, [0, 1.05, -0.33]], [box(0.12, 0.03, 0.05), color, [0, 1.39, -0.225]],
    [box(0.045, 0.42, 0.03), 0x2b2c47, [-0.115, 1.2, 0.142 * wide]], [box(0.045, 0.42, 0.03), 0x2b2c47, [0.115, 1.2, 0.142 * wide]],
    ...hair(acc === 1 && L.style === 'messy' ? 'short' : L.style, L.hair), ...accessory(acc, color),
  ];
  if (L.extra === 'hood') body.push([lump(0.15), L.top, [0, 1.43, -0.1], [0.3, 0.4, 0], [1.25, 0.7, 0.9]], [box(0.09, 0.46, 0.02), 0xf4f1ea, [0, 1.18, 0.146]]);
  if (L.extra === 'skirt') body.push([tube(0.18, 0.31, 0.3, 9), 0x4a4660, [0, 0.76, 0]], [tube(0.262, 0.274, 0.03, 9), 0x8a86a8, [0, 0.7, 0]], [box(0.2, 0.05, 0.16), 0xf4f1ea, [0, 1.42, 0.02]], [box(0.09, 0.075, 0.015), 0x20202c, [-0.065, 1.605, 0.165]], [box(0.09, 0.075, 0.015), 0x20202c, [0.065, 1.605, 0.165]]);
  if (L.extra === 'vest') body.push(...[0, 1, 2].map(i => [tube(0.238, 0.238, 0.035), 0x2f6236, [0, 1.02 + i * 0.13, 0], [0, 0, 0], [1, 1, 0.74]]));
  if (L.extra === 'bomber') body.push([tube(0.1, 0.13, 0.06), L.cuff, [0, 1.425, 0]], [box(0.05, 0.46, 0.02), 0xf4e6d2, [0, 1.18, 0.162]]);
  if (L.extra === 'collar') body.push([box(0.26, 0.06, 0.2), L.cuff, [0, 1.41, 0], [0.1, 0, 0]], [box(0.1, 0.44, 0.02), 0x24242c, [0, 1.17, 0.146]]);
  const trunk = solid(body);
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTexture(96, 96, x => drawIcon(x, { d: EMBLEM_BY_SLOT[slot % 6] }, 48, 48, 84, color, 2.4)) }));
  patch.position.set(0, 1.25, -0.308); patch.rotation.y = Math.PI; trunk.add(patch); g.add(trunk);
  const loose = L.extra === 'bomber' || L.extra === 'tee' ? 1.25 : 1, socks = L.extra === 'skirt';
  const leg = s => solid([[tube(0.088, 0.07 * loose, 0.72, 6), L.pants, [0, -0.38, 0], [0, 0, 0], [1, 1, 1]], ...(socks ? [[tube(0.074, 0.07, 0.3, 6), 0xf4f1ea, [0, -0.6, 0]], [tube(0.077, 0.077, 0.03, 6), L.shoe, [0, -0.5, 0]]] : [[tube(0.078 * loose, 0.078 * loose, 0.05, 6), 0x24232b, [0, -0.7, 0]]]),
    [box(0.13, 0.1, 0.27), L.shoe, [0, -0.765, 0.05]], [box(0.14, 0.04, 0.29), 0xfaf7f0, [0, -0.82, 0.05]]], [s * 0.095, 0.84, 0]);
  const arm = s => solid([[tube(0.068, 0.056, 0.46, 6), L.sleeve, [0, -0.21, 0]], ...(L.extra === 'tee' ? [[tube(0.085, 0.08, 0.17, 6), L.top, [0, -0.06, 0]]] : []), [tube(0.063, 0.063, 0.05, 6), L.cuff, [0, -0.44, 0]], [lump(0.055), L.skin, [0, -0.51, 0.005]]], [s * 0.235 * wide, 1.37, 0]);
  const legs = [leg(-1), leg(1)], arms = [arm(-1), arm(1)]; g.add(...legs, ...arms);
  Object.assign(g.userData, { trunk, legs, arms });
  return g;
}

function makeKeeper(){   // Шелест: книга вместо головы, длинный сюртук, хвост призрака
  const g = new THREE.Group(), coat = 0x5b2b8f, dark = 0x3a1a63, gold = 0xe8c25a, page = 0xfbf0d4;
  const trunk = solid([
    [tube(0.25, 0.4, 0.95, 8), coat, [0, 1.02, 0], [0, 0, 0], [1, 1, 0.78]], [tube(0.405, 0.42, 0.06, 8), gold, [0, 0.55, 0], [0, 0, 0], [1, 1, 0.78]],
    [box(0.24, 0.62, 0.05), 0x241a35, [0, 1.17, 0.2], [-0.1, 0, 0]], ...[1.34, 1.2, 1.06].map(y => [lump(0.022), gold, [0, y, 0.24]]),
    [box(0.27, 0.1, 0.28), dark, [-0.27, 1.47, 0], [0, 0, 0.32]], [box(0.27, 0.1, 0.28), dark, [0.27, 1.47, 0], [0, 0, -0.32]], [box(0.05, 0.12, 0.3), gold, [-0.4, 1.43, 0], [0, 0, 0.32]], [box(0.05, 0.12, 0.3), gold, [0.4, 1.43, 0], [0, 0, -0.32]],
    [box(0.13, 0.09, 0.05), 0xe2619a, [-0.07, 1.47, 0.2], [0, 0, 0.5]], [box(0.13, 0.09, 0.05), 0xe2619a, [0.07, 1.47, 0.2], [0, 0, -0.5]],
  ]);
  const half = s => [[box(0.4, 0.5, 0.035), 0x9c2f3f, [s * 0.2, 0.02, -0.02], [0, -s * 0.38, 0]], [box(0.37, 0.46, 0.06), page, [s * 0.19, 0.02, 0.03], [0, -s * 0.38, 0]],
    ...[0.13, 0.05, -0.13, -0.19].map(y => [box(0.22, 0.012, 0.01), 0xb9a884, [s * 0.2, y - 0.02, 0.075 + 0.03], [0, -s * 0.38, 0]]),
    [box(0.25, 0.06, 0.035), 0xe23b4e, [s * 0.15, 0.2, 0.1], [0, -s * 0.38, s * 0.42]], [ring(0.075, 0.013), gold, [s * 0.13, 0.05, 0.13], [0, -s * 0.2, 0]], [lump(0.026), 0x1b1226, [s * 0.12, 0.04, 0.12]]];
  const head = solid([...half(-1), ...half(1), [box(0.08, 0.012, 0.012), gold, [0, 0.06, 0.13]]], [0, 1.83, 0.02]);
  const spine = new THREE.Mesh(box(0.07, 0.52, 0.05), new THREE.MeshBasicMaterial({ color: 0xffe08a })); spine.position.set(0, 0.02, -0.07); head.add(spine);
  const mist = new THREE.MeshLambertMaterial({ color: 0xb9b4ff, emissive: 0x3c3790, transparent: true, opacity: 0.75 }), tail = new THREE.Group();
  [[0.3, 0.2, 0.26, 0.42, 0], [0.2, 0.11, 0.22, 0.22, -0.07], [0.11, 0.02, 0.24, 0.09, -0.22]].forEach(([a, b, h, y, z], i) => { const m = new THREE.Mesh(tube(a, b, h, 8), mist); m.position.set(0, y, z); m.rotation.x = i * 0.5; m.castShadow = true; tail.add(m); });
  const papers = [0, 1, 2, 3].map(i => { const m = new THREE.Mesh(box(0.13, 0.17, 0.006), new THREE.MeshLambertMaterial({ color: page, emissive: 0x4a4030 })); m.userData.i = i; g.add(m); return m; });
  const arm = s => solid([[tube(0.08, 0.13, 0.46, 6), coat, [0, -0.22, 0]], [tube(0.135, 0.135, 0.05, 6), gold, [0, -0.45, 0]], [lump(0.085), 0xf6f3ff, [0, -0.56, 0]], [box(0.03, 0.12, 0.03), 0xf6f3ff, [-0.03, -0.65, 0]], [box(0.03, 0.12, 0.03), 0xf6f3ff, [0.03, -0.65, 0]]], [s * 0.36, 1.42, 0]);
  const arms = [arm(-1), arm(1)]; g.add(trunk, head, tail, ...arms);
  Object.assign(g.userData, { trunk, head, tail, arms, papers, float: true });
  return g;
}

function makePatrol(){   // призрак-закладка
  const g = new THREE.Group(), mist = new THREE.MeshLambertMaterial({ color: 0xcfe6ff, emissive: 0x304a66, transparent: true, opacity: 0.86 }), dark = new THREE.MeshLambertMaterial({ color: 0x1d2a44 });
  const add = (geo, mat, p, s = [1, 1, 1]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.scale.set(...s); m.castShadow = true; g.add(m); return m; };
  add(tube(0.2, 0.46, 1.3, 9), mist, [0, 0.8, 0]); add(new THREE.SphereGeometry(0.3, 10, 8), mist, [0, 1.52, 0]); add(lump(0.075), dark, [-0.11, 1.56, 0.26], [0.8, 1.3, 0.5]); add(lump(0.075), dark, [0.11, 1.56, 0.26], [0.8, 1.3, 0.5]);
  add(box(0.2, 0.62, 0.03), new THREE.MeshLambertMaterial({ color: 0xe23b4e }), [0, 1.0, 0.34]); g.userData.float = true;
  return g;
}

const bubble = new THREE.SphereGeometry(1, 20, 14);
// look: { kind: 'student' | 'keeper' | 'patrol', slot, acc, color }
export function makeFigure(look){
  const g = look.kind === 'keeper' ? makeKeeper() : look.kind === 'patrol' ? makePatrol() : makeStudent(look.slot ?? 0, look.acc ?? 0, look.color);
  const shield = new THREE.Mesh(bubble, new THREE.MeshBasicMaterial({ color: 0xffd977, transparent: true, opacity: 0.2, depthWrite: false }));
  shield.position.y = 0.95; shield.visible = false; g.add(shield); g.userData.shield = shield; g.userData.phase = Math.random() * 6;
  g.rotation.order = 'YXZ';   // сначала поворот, потом наклон
  return g;
}
export const lookKey = l => [l.kind, l.slot, l.acc, l.color].join();

// Движения: бег, прыжок, паркур, парение. speed — м/с, air — не на полу, pose: 'read' | 'climb' | null
export function animate(g, dt, { speed = 0, air = false, pose = null }){
  const u = g.userData, t = performance.now() / 1000; u.k = (u.k ?? 0) + (Math.min(1.15, speed / 6) - (u.k ?? 0)) * Math.min(1, dt * 12);
  u.phase += dt * (3 + u.k * 9.5);
  if (u.legs){
    const s = Math.sin(u.phase) * u.k; let a = [s * 0.95, -s * 0.95], b = [-s * 0.8, s * 0.8], out = 0.09;
    if (air) a = [0.75, -0.45], b = [-1.5, -1.1], out = 0.35;
    if (pose === 'climb') a = [-0.9, 0.3], b = [-2.5, -2.3];
    if (pose === 'read') b = [-1.15, -1.15], out = -0.12;
    const e = Math.min(1, dt * 18);
    u.legs.forEach((l, i) => { l.rotation.x += (a[i] - l.rotation.x) * e; });
    u.arms.forEach((m, i) => { m.rotation.x += (b[i] - m.rotation.x) * e; m.rotation.z += ((i ? 1 : -1) * out - m.rotation.z) * e; });
    u.trunk.position.y = Math.abs(Math.cos(u.phase)) * 0.045 * u.k + Math.sin(t * 2) * 0.006; u.trunk.rotation.x = u.k * 0.1; u.trunk.rotation.y = s * 0.12;
  } else if (u.head){
    u.head.position.y = 1.83 + Math.sin(t * 2.2) * 0.03; u.head.rotation.x = Math.sin(t * 1.3) * 0.06 + u.k * 0.12; u.tail.rotation.y = Math.sin(t * 3) * 0.25; u.tail.rotation.x = -u.k * 0.5;
    u.arms.forEach((m, i) => { const s = i ? 1 : -1; m.rotation.x = -0.5 - u.k * 0.9 + Math.sin(t * 2.5 + i * 2) * 0.12; m.rotation.z = s * (0.28 + Math.sin(t * 2 + i) * 0.06); });
    for (const m of u.papers){ const w = t * 0.9 + m.userData.i * 1.57; m.position.set(Math.cos(w) * 0.75, 0.9 + Math.sin(w * 1.7) * 0.5, Math.sin(w) * 0.75); m.rotation.set(w, w * 1.3, 0); }
  }
}
// Отошедший игрок полупрозрачен, вышедшего не видно
export function fade(g, ghost){
  if (g.userData.ghost === ghost) return; g.userData.ghost = ghost;
  g.traverse(m => {
    if (!m.isMesh || m === g.userData.shield) return;
    if (m.userData.ink) m.visible = !ghost;
    else { m.userData.mat ??= m.material; if (ghost){ m.material = m.userData.mat.clone(); m.material.transparent = true; m.material.opacity = 0.3; } else m.material = m.userData.mat; }
  });
}
