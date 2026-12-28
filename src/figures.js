import { THREE } from './three.js';
import { canvasTexture } from './props.js';

// Участники партии по эскизам из docs/art: простые блоки, крупная голова, глаза из двух пикселей.
// Каждая фигура — несколько склеенных сеток с цветом в вершинах: на телефоне это 6–7 команд отрисовки.
const skinMat = new THREE.MeshLambertMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide });
const inkMat = new THREE.MeshBasicMaterial({ color: 0x140c22, side: THREE.BackSide });
let ink = true;
export const setInk = v => { ink = v; };   // тёмный контур отключаем на телефонах
const cube = new THREE.BoxGeometry(1, 1, 1), bk = (w, h, d, c, x, y, z, rz = 0, ry = 0) => [cube, c, [x, y, z], [0, ry, rz], [w, h, d]];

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

// Образы по местам: порядок совпадает с HEROES в party/rules.js
const NAVY = 0x2a2a4a, WHITE = 0xf7f3ea;
const LOOKS = [
  { skin: 0xf7bd94, hair: 0x7a3b33, style: 'messy', top: 0xff7a1a, sleeve: 0xff7a1a, low: NAVY, extra: 'hood' },
  { skin: 0xf7bd94, hair: 0x35335a, style: 'bob', top: 0x4a86dc, sleeve: 0x4a86dc, low: NAVY, extra: 'glasses' },
  { skin: 0xf7bd94, hair: 0xc58a4a, style: 'spikes', top: 0x4f8f3c, sleeve: WHITE, low: NAVY, extra: 'vest' },
  { skin: 0xf7bd94, hair: 0xb3405f, style: 'tail', top: 0xff5fa0, sleeve: 0xff5fa0, low: NAVY, extra: 'jacket' },
  { skin: 0xa5633f, hair: 0x2c2f4a, style: 'curly', top: 0x8a8598, sleeve: 0x8a8598, low: 0x3a3a5c, extra: 'jacket' },
  { skin: 0xf7bd94, hair: 0xb5532e, style: 'bob', top: 0xffc93c, sleeve: 0xffc93c, low: NAVY, extra: 'collar' },
];
// Нашивки на рюкзаках: пиксельные рисунки 8×8
const PATCH = [
  ['X......X', 'XX....XX', 'XXXXXXXX', 'X.XXXX.X', 'XXXXXXXX', '.WWXXWW.', '..WXXW..', '...XX...'],
  ['X......X', 'XXXXXXXX', 'XWWXXWWX', 'XW.XX.WX', 'XWWXXWWX', 'XXXWWXXX', '.XXXXXX.', '..X..X..'],
  ['...X.X..', '.X.XXX.X', '.XXXXXXX', 'XXXXXXXX', 'XXXXXWWW', 'XXXXWW.W', '.XXXWWWW', '..X..X..'],
  ['X......X', 'XX....XX', 'XXXXXXXX', 'X.XXXX.X', 'XXXWWXXX', 'WXXXXXXW', '.XXXXXX.', '..XXXX..'],
  ['..XXXX..', '.XXX....', 'XXX.....', 'XX....W.', 'XX......', 'XXX.....', '.XXX..X.', '..XXXX..'],
  ['...XX...', '..XXXX..', '..XXXX..', '...XX...', '.XX..XX.', 'XXXXXXXX', 'XXXXXXXX', '.XX..XX.'],
];
export function pixelTexture(rows, colors){
  const t = canvasTexture(rows[0].length, rows.length, x => rows.forEach((r, j) => [...r].forEach((c, i) => { if (colors[c]){ x.fillStyle = colors[c]; x.fillRect(i, j, 1, 1); } })));
  t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t;
}

const TOP = 1.7;   // макушка головы без причёски
function hair(style, c){
  const cap = [bk(0.68, 0.16, 0.62, c, 0, TOP - 0.01, 0), bk(0.68, 0.36, 0.14, c, 0, TOP - 0.2, -0.27), bk(0.07, 0.24, 0.5, c, -0.32, TOP - 0.14, -0.05), bk(0.07, 0.24, 0.5, c, 0.32, TOP - 0.14, -0.05), bk(0.22, 0.12, 0.05, c, -0.2, TOP - 0.12, 0.29), bk(0.16, 0.08, 0.05, c, 0.06, TOP - 0.1, 0.29), bk(0.12, 0.14, 0.05, c, 0.26, TOP - 0.13, 0.29)];
  if (style === 'bob') return [...cap, bk(0.12, 0.54, 0.46, c, -0.36, TOP - 0.3, -0.03), bk(0.12, 0.54, 0.46, c, 0.36, TOP - 0.3, -0.03), bk(0.74, 0.56, 0.14, c, 0, TOP - 0.31, -0.29)];
  if (style === 'tail') return [...cap, bk(0.13, 0.1, 0.16, 0xff8fc0, 0.3, TOP + 0.1, -0.16), bk(0.2, 0.16, 0.2, c, 0.42, TOP + 0.08, -0.18), bk(0.17, 0.34, 0.18, c, 0.48, TOP - 0.16, -0.2), bk(0.1, 0.14, 0.12, c, 0.46, TOP - 0.38, -0.2)];
  if (style === 'curly') return [...cap, ...[[-0.24, 0.1, 0.1], [0, 0.12, 0.14], [0.24, 0.1, 0.06], [-0.14, 0.12, -0.16], [0.16, 0.12, -0.16], [-0.36, -0.06, 0], [0.36, -0.06, 0.02]].map(([x, y, z]) => bk(0.18, 0.12, 0.18, c, x, TOP + y, z))];
  if (style === 'flat') return cap; // Под кепкой не торчат шипы.
  const spike = style === 'spikes' ? 0.2 : 0.1;
  return [...cap, bk(0.13, spike, 0.16, c, -0.24, TOP + 0.05 + spike / 2, 0.04), bk(0.14, spike * 1.4, 0.16, c, -0.03, TOP + 0.05 + spike * 0.7, 0), bk(0.13, spike, 0.16, c, 0.19, TOP + 0.05 + spike / 2, -0.04), bk(0.12, spike, 0.14, c, 0, TOP + 0.05 + spike / 2, -0.2), bk(0.1, 0.13, 0.16, c, -0.38, TOP - 0.02, -0.04), bk(0.1, 0.13, 0.16, c, 0.38, TOP - 0.02, -0.04)];
}
function accessory(n, c){
  if (n === 1) return [bk(0.72, 0.2, 0.66, c, 0, TOP + 0.06, -0.01), bk(0.5, 0.05, 0.24, c, 0, TOP - 0.01, 0.42), bk(0.1, 0.06, 0.1, WHITE, 0, TOP + 0.19, 0)];
  if (n === 2) return [bk(0.8, 0.07, 0.1, 0x20203a, 0, TOP + 0.13, 0), bk(0.07, 0.34, 0.1, 0x20203a, -0.4, TOP - 0.03, 0), bk(0.07, 0.34, 0.1, 0x20203a, 0.4, TOP - 0.03, 0), bk(0.12, 0.24, 0.24, c, -0.41, TOP - 0.28, 0), bk(0.12, 0.24, 0.24, c, 0.41, TOP - 0.28, 0)];
  return [];
}

function makeStudent(slot, acc, color){
  const L = LOOKS[slot % LOOKS.length], g = new THREE.Group(), shade = new THREE.Color(L.top).multiplyScalar(0.72).getHex(), dark = 0x1c1838;
  const style = acc === 1 && L.style !== 'bob' && L.style !== 'tail' ? 'flat' : L.style;
  const trunk = solid([
    bk(0.52, 0.46, 0.32, L.top, 0, 0.8, 0), bk(0.53, 0.08, 0.33, shade, 0, 0.6, 0), bk(0.44, 0.1, 0.28, L.low, 0, 0.53, 0),
    bk(0.38, 0.4, 0.18, 0x23264a, 0, 0.82, -0.25), bk(0.3, 0.07, 0.04, 0x343868, 0, 0.98, -0.35), bk(0.06, 0.42, 0.03, 0x23264a, -0.16, 0.82, 0.17), bk(0.06, 0.42, 0.03, 0x23264a, 0.16, 0.82, 0.17),
    // Пряжки и объёмный край капюшона входят в общую сетку туловища.
    ...[-1, 1].map(s => bk(0.055, 0.045, 0.04, 0xffc763, s * 0.15, 0.98, -0.37)),
    ...(L.extra === 'hood' ? [bk(0.48, 0.105, 0.15, L.top, 0, 1.075, -0.25)] : []),
    ...(L.extra === 'hood' ? [bk(0.6, 0.12, 0.44, shade, 0, 1.06, -0.02), bk(0.03, 0.16, 0.02, WHITE, -0.06, 0.92, 0.17), bk(0.03, 0.16, 0.02, WHITE, 0.06, 0.92, 0.17)] : []),
    ...(L.extra === 'jacket' ? [bk(0.14, 0.44, 0.02, WHITE, 0, 0.8, 0.165)] : []), ...(L.extra !== 'hood' && L.extra !== 'jacket' ? [bk(0.3, 0.06, 0.34, WHITE, 0, 1.04, 0.01)] : []),
  ]);
  const face = [bk(0.62, 0.6, 0.54, L.skin, 0, 1.39, 0), bk(0.07, 0.14, 0.02, dark, -0.14, 1.37, 0.275), bk(0.07, 0.14, 0.02, dark, 0.14, 1.37, 0.275)];
  if (L.extra === 'glasses') for (const s of [-1, 1]) face.push(bk(0.24, 0.035, 0.03, dark, s * 0.15, 1.47, 0.29), bk(0.24, 0.035, 0.03, dark, s * 0.15, 1.27, 0.29), bk(0.035, 0.22, 0.03, dark, s * 0.265, 1.37, 0.29), bk(0.035, 0.22, 0.03, dark, s * 0.04, 1.37, 0.29));
  const head = solid([...face, ...hair(style, L.hair), ...accessory(acc, color)]); trunk.add(head);
  const patch = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.27), new THREE.MeshBasicMaterial({ transparent: true, map: pixelTexture(PATCH[slot % 6], { X: color, W: '#fff6e0' }) }));
  patch.position.set(0, 0.79, -0.345); patch.rotation.y = Math.PI; trunk.add(patch); g.add(trunk);
  const leg = s => solid([bk(0.19, 0.24, 0.22, L.low, 0, -0.1, 0), bk(0.16, 0.16, 0.18, L.extra === 'jacket' && slot === 4 ? L.low : WHITE, 0, -0.29, 0), bk(0.2, 0.11, 0.3, WHITE, 0, -0.42, 0.03), bk(0.21, 0.04, 0.31, color, 0, -0.46, 0.03)], [s * 0.12, 0.5, 0]);
  const arm = s => solid([bk(0.17, 0.34, 0.2, L.sleeve, 0, -0.14, 0), bk(0.15, 0.1, 0.17, L.skin, 0, -0.36, 0)], [s * 0.35, 0.98, 0]);
  const legs = [leg(-1), leg(1)], arms = [arm(-1), arm(1)]; g.add(...legs, ...arms);
  Object.assign(g.userData, { trunk, legs, arms, studentHead: head });
  return g;
}

function makeKeeper(){   // Шелест: раскрытая книга вместо головы, фиолетовый сюртук, ступенчатый хвост призрака
  const g = new THREE.Group(), coat = 0x8a35b8, dark = 0x5c2182, gold = 0xffb52e, page = 0xffe3c8, black = 0x1c1838, red = 0xe2283c;
  const trunk = solid([bk(0.62, 0.62, 0.36, coat, 0, 1.12, 0), bk(0.72, 0.16, 0.42, dark, 0, 1.38, 0), bk(0.66, 0.08, 0.4, gold, 0, 0.84, 0), bk(0.14, 0.14, 0.05, gold, 0, 1.3, 0.21), bk(0.05, 0.4, 0.03, dark, 0, 1.05, 0.18)]);
  const lens = s => [bk(0.24, 0.045, 0.04, black, s * 0.19, 0.08, 0.17), bk(0.24, 0.045, 0.04, black, s * 0.19, -0.12, 0.17), bk(0.045, 0.24, 0.04, black, s * 0.3, -0.02, 0.17), bk(0.045, 0.24, 0.04, black, s * 0.08, -0.02, 0.17), bk(0.06, 0.08, 0.03, black, s * 0.17, -0.02, 0.165),
    bk(0.14, 0.055, 0.04, red, s * 0.12, 0.17, 0.17), bk(0.14, 0.055, 0.04, red, s * 0.24, 0.22, 0.17)];
  const head = solid([bk(0.96, 0.7, 0.1, red, 0, 0, -0.1), bk(0.42, 0.62, 0.22, page, -0.22, 0.01, 0.03), bk(0.42, 0.62, 0.22, page, 0.22, 0.01, 0.03), bk(0.04, 0.6, 0.16, 0xd9b08a, 0, 0.01, 0.03), bk(0.12, 0.045, 0.04, black, 0, 0, 0.17), ...lens(-1), ...lens(1)], [0, 1.83, 0.02]);
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.05), new THREE.MeshBasicMaterial({ color: 0xffe08a })); spine.position.set(0, 0, -0.16); head.add(spine);
  const mist = new THREE.MeshLambertMaterial({ color: 0xb48cf2, emissive: 0x3c2a70 }), tail = new THREE.Group();
  [[0.46, 0.2, 0.3, 0.72, 0], [0.34, 0.16, 0.26, 0.54, -0.04], [0.2, 0.14, 0.2, 0.4, -0.12]].forEach(([w, h, d, y, z]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mist); m.position.set(0, y, z); m.castShadow = true; tail.add(m); });
  const papers = [0, 1, 2, 3].map(i => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.01), new THREE.MeshLambertMaterial({ color: 0xfff4d6, emissive: 0x4a4030 })); m.userData.i = i; g.add(m); return m; });
  const arm = s => solid([bk(0.2, 0.34, 0.22, coat, 0, -0.14, 0), bk(0.23, 0.07, 0.25, gold, 0, -0.31, 0), bk(0.18, 0.18, 0.18, WHITE, 0, -0.43, 0)], [s * 0.44, 1.36, 0]);
  const arms = [arm(-1), arm(1)]; g.add(trunk, head, tail, ...arms);
  Object.assign(g.userData, { trunk, head, tail, arms, papers });
  return g;
}

function makePatrol(){   // призрак-закладка
  const g = new THREE.Group(), white = 0xd6e6ff, dark = 0x1c1838;
  g.add(solid([bk(0.62, 0.9, 0.5, white, 0, 1.15, 0), bk(0.5, 0.12, 0.4, white, 0, 1.64, 0), ...[-0.22, 0, 0.22].map((x, i) => bk(0.17, i % 2 ? 0.3 : 0.2, 0.46, 0xb4ccf5, x, i % 2 ? 0.58 : 0.62, 0)),
    bk(0.1, 0.18, 0.03, dark, -0.14, 1.36, 0.255), bk(0.1, 0.18, 0.03, dark, 0.14, 1.36, 0.255), bk(0.14, 0.1, 0.03, dark, 0, 1.14, 0.255), bk(0.16, 0.5, 0.04, 0xe2283c, 0.2, 0.82, 0.27)]));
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
    // Наклон вокруг шеи, а не вокруг ступней. Плавно возвращаем голову после чтения.
    const head = u.studentHead;
    head.rotation.x += ((pose === 'read' ? 0.24 : -u.k * 0.05) - head.rotation.x) * e;
    head.position.set(0, 1.1 * (1 - Math.cos(head.rotation.x)), -1.1 * Math.sin(head.rotation.x));
    u.legs.forEach((l, i) => { l.rotation.x += (a[i] - l.rotation.x) * e; });
    u.arms.forEach((m, i) => { m.rotation.x += (b[i] - m.rotation.x) * e; m.rotation.z += ((i ? 1 : -1) * out - m.rotation.z) * e; });
    u.trunk.position.y = Math.abs(Math.cos(u.phase)) * 0.05 * u.k + Math.sin(t * 2) * 0.006; u.trunk.rotation.x = u.k * 0.08; u.trunk.rotation.y = s * 0.08;
  } else if (u.head){
    u.head.position.y = 1.83 + Math.sin(t * 2.2) * 0.03; u.head.rotation.x = Math.sin(t * 1.3) * 0.05 + u.k * 0.1; u.tail.position.x = Math.sin(t * 3) * 0.03; u.tail.position.z = -u.k * 0.12;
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
