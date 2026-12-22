import { CFG } from './config.js';
import { THREE } from './three.js';
import { player, bodies } from './state.js';
import { on } from './events.js';

// Вся графика. Читает состояние игры и рисует его, саму игру не меняет.
// shadowSide: тень от обеих сторон блока, иначе у основания стен остаётся светлая линия
const lam = (color, extra) => new THREE.MeshLambertMaterial({ color, shadowSide: THREE.DoubleSide, ...extra });
export const MAT = {   // ключи совпадают с kind у коллайдеров и тел
  wall: lam(0xe9e3d5), crate: lam(0xd99a5b), barrier: lam(0xe0b04a), platform: lam(0x6fa3c7), pillar: lam(0x9a8c7a),
  door: lam(0xa0522d), knob: lam(0xf2d16b), cube: lam(0xff4f6a, { emissive: 0x551020 }), debris: lam(0x8b4a22),
  body: lam(0x3f7fe0), head: lam(0xffd7b0), visor: lam(0x1d2a44), ground: lam(0x9fb38a),
};
const unitBox = new THREE.BoxGeometry(1, 1, 1);
const SHADOW_SPAN = 44, SHADOW_MAP = 1024;

let renderer, sun, hero, levelGroup = null, trash = [], doorViews = [];
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 200);
const bodyViews = new Map();

export function initScene(canvas, lowPower){
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1.5 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = new THREE.Color(0xbcd6ec);
  scene.fog = new THREE.Fog(0xbcd6ec, 28, 75);
  // Сумма света около 1: если больше, освещённый пол выгорает в белый и теряет цвет.
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b2a8, 0.68));
  sun = new THREE.DirectionalLight(0xfff4e0, 0.42);
  sun.castShadow = true; sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  const s = SHADOW_SPAN / 2;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 90 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
  hero = makeHero();
  scene.add(sun, sun.target, hero);
  on('level:loaded', ({ level }) => buildLevel(level));
  return renderer;
}
export function resizeScene(w, h){
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

function part(geo, mat, pos, scale){
  const m = new THREE.Mesh(geo, mat); m.position.set(...pos); if (scale) m.scale.set(...scale);
  m.castShadow = true; return m;
}
function makeHero(){
  const g = new THREE.Group();
  g.add(
    part(new THREE.CylinderGeometry(0.3, 0.34, 1.25, 14), MAT.body, [0, 0.6, 0]),
    part(new THREE.SphereGeometry(0.27, 16, 12), MAT.head, [0, 1.5, 0]),
    part(unitBox, MAT.visor, [0, 1.54, 0.22], [0.36, 0.1, 0.12]),
    part(unitBox, MAT.visor, [0, 0.95, -0.32], [0.36, 0.45, 0.16]));
  g.rotation.order = 'YXZ';   // сначала поворот, потом наклон
  return g;
}

function floorTexture(N, colors){
  const px = 64, c = document.createElement('canvas'); c.width = c.height = N * px;
  const x = c.getContext('2d'); x.lineWidth = 1;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++){ x.fillStyle = colors[i][j]; x.fillRect(i * px, j * px, px, px); }
  x.strokeStyle = 'rgba(0,0,0,0.06)'; x.beginPath();
  for (let k = 0; k < N * 4; k++) if (k % 4){ const t = k * px / 4; x.moveTo(t, 0); x.lineTo(t, N * px); x.moveTo(0, t); x.lineTo(N * px, t); }
  x.stroke();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

function makeDoorView(d){
  const g = CFG.gap, w = g - 0.06, h = CFG.doorH - 0.05, v = d.orient === 'v', edge = d.along - g/2 + 0.03;
  const pivot = new THREE.Group(), k = 0.12;
  pivot.position.set(v ? d.line : edge, 0, v ? edge : d.line);
  const at = (along, y, off) => v ? [off, y, along] : [along, y, off];
  const panel = part(unitBox, MAT.door, at(w/2, h/2, 0), v ? [0.12, h, w] : [w, h, 0.12]); panel.receiveShadow = true;
  pivot.add(panel, part(unitBox, MAT.knob, at(w - 0.25, 1.1, 0.1), [k, k, k]), part(unitBox, MAT.knob, at(w - 0.25, 1.1, -0.1), [k, k, k]));
  return pivot;
}

function buildLevel(L){
  if (levelGroup) scene.remove(levelGroup);
  trash.forEach(o => o.dispose()); trash = [];
  levelGroup = new THREE.Group();

  const tex = floorTexture(CFG.grid, L.floorColors), fg = new THREE.PlaneGeometry(L.size, L.size), fm = lam(0xffffff, { map: tex });
  const floor = new THREE.Mesh(fg, fm); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const gg = new THREE.PlaneGeometry(400, 400), ground = new THREE.Mesh(gg, MAT.ground);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.08;
  levelGroup.add(floor, ground); trash.push(tex, fg, fm, gg);

  // Все неподвижные блоки одного вида рисуются одной командой: важно для телефонов.
  const byKind = new Map();
  for (const b of L.boxes) if (!b.door){ if (!byKind.has(b.kind)) byKind.set(b.kind, []); byKind.get(b.kind).push(b); }
  const o = new THREE.Object3D();
  for (const [kind, list] of byKind){
    const im = new THREE.InstancedMesh(unitBox, MAT[kind], list.length);
    list.forEach((b, i) => {
      const y0 = b.min[1] > 0 ? b.min[1] : -0.3;   // основание утоплено в пол, иначе под стеной просвечивает щель
      o.position.set((b.min[0] + b.max[0]) / 2, (y0 + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      o.scale.set(b.max[0] - b.min[0], b.max[1] - y0, b.max[2] - b.min[2]);
      o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    });
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;   // иначе three.js отсечёт всю группу по размеру одного куба
    levelGroup.add(im); trash.push(im);
  }
  doorViews = L.doors.map(makeDoorView);
  levelGroup.add(...doorViews);
  L.doors.forEach((d, i) => { doorViews[i].door = d; });
  scene.add(levelGroup);
}

function syncBodies(){
  for (const [b, m] of bodyViews) if (!bodies.includes(b)){ scene.remove(m); bodyViews.delete(b); }
  for (const b of bodies){
    let m = bodyViews.get(b);
    if (!m){ m = part(unitBox, MAT[b.kind], [0, 0, 0]); scene.add(m); bodyViews.set(b, m); }
    const f = 2 * Math.min(1, Math.max(0.01, b.life / 0.3));   // уменьшается перед исчезновением
    m.position.set(...b.pos); m.rotation.set(b.rot.x, b.rot.y, b.rot.z);
    m.scale.set(b.half[0] * f, b.half[1] * f, b.half[2] * f);
  }
}

export function draw(heroVisible){
  hero.visible = heroVisible;
  hero.position.copy(player.pos);
  hero.rotation.set(player.lean, player.facing, 0);   // углы задаём целиком: накопление «топило» героя в полу
  const q = player.squash * 0.3; hero.scale.set(1 + q, 1 - q, 1 + q);
  for (const v of doorViews){ v.rotation.y = v.door.angle; v.visible = v.door.state !== 'broken'; }
  syncBodies();
  // тень следует за героем шагами в целый тексель, чтобы края не дрожали
  const t = SHADOW_SPAN / SHADOW_MAP, sx = Math.round(player.pos.x / t) * t, sz = Math.round(player.pos.z / t) * t;
  sun.position.set(sx + 12, 26, sz + 8); sun.target.position.set(sx, 0, sz);
  renderer.render(scene, camera);
}
