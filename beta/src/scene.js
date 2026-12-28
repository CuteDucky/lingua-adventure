import { CFG } from './config.js';
import { THREE } from './three.js';
import { game, player, bodies, actors } from './state.js';
import { on } from './events.js';
import * as props from './props.js';
import { makeFigure, lookKey, animate, fade, setInk } from './figures.js';

// Вся графика. Читает состояние игры и рисует его, саму игру не меняет.
// Сумма света — около 1: если больше, освещённый пол выгорает в белый и теряет цвет.
const { lam, unitBox, part } = props;
export const MAT = {   // ключи совпадают с kind у коллайдеров и тел
  wall: lam(0xe9e3d5), crate: lam(0xd99a5b), barrier: lam(0xe0b04a), platform: lam(0x6fa3c7), pillar: lam(0x9a8c7a),
  door: lam(0xa84a34), knob: lam(0xf2d16b), cube: lam(0xff4f6a, { emissive: 0x551020 }), tome: lam(0xc23b4e, { emissive: 0x33080f }), ice: lam(0x8fe3ff, { emissive: 0x1f6f9a }), page: lam(0xfff4d6, { emissive: 0x4a4030 }), ember: lam(0xff8a1f, { emissive: 0xc23a00 }), ink: lam(0x3a1a8c, { emissive: 0x2a0f6e }), debris: lam(0x8b4a22), ground: lam(0x9fb38a),
  shelf: lam(0xffffff), table: lam(0xa85a3a), lectern: lam(0x6b3f27), bench: lam(0x6a3fb0), screen: lam(0x9a5fb8), stack: lam(0xb9824a), stack2: lam(0xb9824a), counter: lam(0x8a4632),
};
const THEMES = {
  day: { sky: 0xbcd6ec, fog: [28, 75], hemi: [0xffffff, 0xb9b2a8, 0.68], sun: [0xfff4e0, 0.42], mat: { wall: 0xe9e3d5, ground: 0x9fb38a, crate: 0xd99a5b, pillar: 0x9a8c7a } },
  mansion: { sky: 0x1c1440, fog: [26, 62], hemi: [0xf4e4ff, 0x9a86d0, 0.78], sun: [0xffd9f2, 0.38], mat: { wall: 0x5f4a9c, ground: 0x22253f, crate: 0xb07a45, pillar: 0xc4b59a } },
};
const SHADOW_SPAN = 44, SHADOW_MAP = 1024;

let renderer, sun, hemi, hero, heroLook = null, levelGroup = null, trash = [], doorViews = [], pointViews = [], decorViews = [];
export const scene = new THREE.Scene();
export const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 200);
const bodyViews = new Map(), actorViews = new Map();

export function initScene(canvas, lowPower){
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1.5 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = new THREE.Color(); scene.fog = new THREE.Fog(0, 1, 2);
  hemi = new THREE.HemisphereLight(); sun = new THREE.DirectionalLight();
  sun.castShadow = true; sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  const s = SHADOW_SPAN / 2;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 90 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
  setInk(!lowPower);
  MAT.shelf.map = props.shelfTexture();
  scene.add(hemi, sun, sun.target);
  on('level:loaded', ({ level }) => buildLevel(level));
  return renderer;
}
export function resizeScene(w, h){
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
function applyTheme(t){
  scene.background.set(t.sky); scene.fog.color.set(t.sky); [scene.fog.near, scene.fog.far] = t.fog;
  hemi.color.set(t.hemi[0]); hemi.groundColor.set(t.hemi[1]); hemi.intensity = t.hemi[2];
  sun.color.set(t.sun[0]); sun.intensity = t.sun[1];
  for (const [k, c] of Object.entries(t.mat)) MAT[k].color.set(c);
}

function gridTexture(colors){
  const N = colors.length, px = 64;
  return props.canvasTexture(N * px, N * px, x => {
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++){ x.fillStyle = colors[i][j]; x.fillRect(i * px, j * px, px, px); }
    x.strokeStyle = 'rgba(0,0,0,0.06)'; x.beginPath();
    for (let k = 0; k < N * 4; k++) if (k % 4){ const t = k * px / 4; x.moveTo(t, 0); x.lineTo(t, N * px); x.moveTo(0, t); x.lineTo(N * px, t); }
    x.stroke();
  });
}

function makeDoorView(d){
  const g = CFG.gap, w = g - 0.06, h = CFG.doorH - 0.05, v = d.orient === 'v', edge = d.along - g/2 + 0.03;
  const pivot = new THREE.Group(), k = 0.12;
  pivot.position.set(v ? d.line : edge, 0, v ? edge : d.line);
  const at = (along, y, off) => v ? [off, y, along] : [along, y, off];
  const panel = part(unitBox, MAT.door, at(w/2, h/2, 0), v ? [0.12, h, w] : [w, h, 0.12]); panel.receiveShadow = true;
  pivot.add(panel, part(unitBox, MAT.knob, at(w - 0.25, 1.1, 0.1), [k, k, k]), part(unitBox, MAT.knob, at(w - 0.25, 1.1, -0.1), [k, k, k]));
  pivot.userData.door = d; pivot.userData.panel = panel;
  return pivot;
}

function buildLevel(L){
  if (levelGroup) scene.remove(levelGroup);
  trash.forEach(o => o.dispose()); trash = [];
  levelGroup = new THREE.Group(); applyTheme(THEMES[L.theme ?? 'day']);

  const tex = L.floor ? props.floorTexture(L) : gridTexture(L.floorColors);
  const fg = new THREE.PlaneGeometry(L.w, L.d), fm = lam(0xffffff, { map: tex });
  const floor = new THREE.Mesh(fg, fm); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  const gg = new THREE.PlaneGeometry(400, 400), ground = new THREE.Mesh(gg, MAT.ground);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.08;
  levelGroup.add(floor, ground); trash.push(tex, fg, fm, gg);

  // Все неподвижные блоки одного вида рисуются одной командой: важно для телефонов.
  const byKind = new Map();
  for (const b of L.boxes) if (!b.door && b.kind !== 'cage'){ if (!byKind.has(b.kind)) byKind.set(b.kind, []); byKind.get(b.kind).push(b); }
  const o = new THREE.Object3D();
  for (const [kind, list] of byKind){
    const im = new THREE.InstancedMesh(unitBox, MAT[kind], list.length);
    list.forEach((b, i) => {
      const y0 = b.min[1] > 0 || kind === 'shelf' ? b.min[1] : -0.3;   // основание утоплено в пол, иначе под стеной просвечивает щель
      o.position.set((b.min[0] + b.max[0]) / 2, (y0 + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
      o.scale.set(b.max[0] - b.min[0], b.max[1] - y0, b.max[2] - b.min[2]);
      o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    });
    im.castShadow = im.receiveShadow = true;
    im.frustumCulled = false;   // иначе three.js отсечёт всю группу по размеру одного куба
    levelGroup.add(im); trash.push(im);
  }
  doorViews = L.doors.map(makeDoorView);
  pointViews = L.points.map(q => {
    const g = new THREE.Group(); g.position.set(q.x, 0, q.z); g.userData.point = q;
    if (q.type === 'book') g.add(props.makeBook(q.color));
    if (['book', 'exit', 'cage', 'shop'].includes(q.type)){ const b = props.makeBeacon(q.icon ?? { exit: 'door', cage: 'help', shop: 'heart' }[q.type], q.color); b.position.y = q.type === 'book' ? 2.3 : q.type === 'shop' ? 3.1 : 4.6; g.add(b); g.userData.beacon = b; }
    return g;
  });
  decorViews = (L.decor ?? []).map(d => {
    const m = { clock: props.makeClock, exit: props.makeExit, cage: props.makeCage, shop: props.makeShop, riddle: props.makeRiddle, secret: props.makeSecret, window: props.makeWindow, lantern: () => props.lantern(0, 0, 0) }[d.type](d, L.points.filter(q => q.type === 'book')); m.position.set(d.x, d.y, d.z); m.rotation.y = d.ry; m.userData.type = d.type;
    return m;
  });
  levelGroup.add(...doorViews, ...pointViews, ...decorViews, ...(L.signs ?? []).map(props.makeSign));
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

function pace(m, pos, dt){   // скорость по перемещению: одинаково для своих и чужих
  const u = m.userData, d = u.px === undefined ? 0 : Math.hypot(pos.x - u.px, pos.z - u.pz); u.px = pos.x; u.pz = pos.z;
  return d > 2 || !dt ? 0 : d / dt;
}
function syncActors(dt){
  for (const [id, v] of actorViews) if (!actors.has(id) || lookKey(actors.get(id)) !== v.key){ scene.remove(v.fig); actorViews.delete(id); }
  for (const [id, a] of actors){
    let v = actorViews.get(id);
    if (!v){
      v = { key: lookKey(a), fig: makeFigure(a), label: a.name ? props.makeLabel(a.name, a.kind === 'keeper' ? '#ffc24a' : a.color) : null };
      if (v.label){ v.label.position.y = a.kind === 'keeper' ? 2.6 : 2.2; v.fig.add(v.label); }
      scene.add(v.fig); actorViews.set(id, v);
    }
    v.fig.visible = !a.hidden;
    v.fig.position.set(a.pos.x, a.pos.y + (a.kind === 'patrol' ? 0.12 + Math.sin(performance.now() / 400) * 0.08 : 0), a.pos.z);
    v.fig.rotation.set(a.lean ?? 0, a.f, 0);
    animate(v.fig, dt, { speed: pace(v.fig, a.pos, dt), air: a.pos.y > 0.05 && a.pos.y !== v.y, pose: a.reading ? 'read' : null }); v.y = a.pos.y;
    v.fig.userData.shield.visible = !!(a.shield || a.immune || a.frozen || a.fire); v.fig.userData.shield.material.color.set(a.fire ? 0xff6a1f : a.frozen ? 0x8fe3ff : a.immune ? 0xff6ad5 : 0xffd977); fade(v.fig, !!a.ghost);
  }
}

function syncPoints(){
  const L = game.level, t = performance.now() / 1000;
  for (const g of pointViews){
    const q = g.userData.point, b = g.userData.beacon; if (!b) continue;
    b.visible = !!q.beacon; if (q.solved && !b.userData.isDone){ b.userData.isDone = true; b.userData.done(); }
    const far = Math.hypot(camera.position.x - q.x, camera.position.z - q.z), s = 0.075 * (q.solved ? 0.7 : 1 + 0.06 * Math.sin(t * 3));
    b.scale.set(s, s, 1); b.material.opacity = q.solved ? 0.45 : far > 8 ? 0.8 : 1;
  }
  for (const m of decorViews){
    if (m.userData.type === 'clock') m.userData.set(L.clock ?? 6);
    else if (['riddle', 'secret'].includes(m.userData.type)){ const q = L.points.find(p => p.type === m.userData.type); m.visible = !q.off || !!q.show; m.userData.spin.rotation.y = m.userData.type === 'secret' ? t * 1.6 : Math.sin(t) * 0.15; m.userData.spin.position.y = (m.userData.type === 'secret' ? 0.95 : 1.55) + Math.sin(t * 2) * 0.06; }
    else if (m.userData.type === 'cage'){ const busy = !!L.points.find(q => q.type === 'cage')?.beacon; for (const c of m.userData.calls) c.visible = busy && Math.sin(t * 6) > -0.4; }
    else if (m.userData.type === 'exit'){
      const open = L.points.find(q => q.type === 'exit')?.open ? 1 : 0;
      m.userData.k = (m.userData.k ?? 0) + (open - (m.userData.k ?? 0)) * 0.05;
      for (const { p, s } of m.userData.leaves) p.rotation.y = -s * 1.35 * m.userData.k;
      for (const w of m.userData.lamps) if (w.q.solved && !w.lit){ w.lit = true; w.on(); }
    }
  }
}

let drawn = 0;
export function draw(heroVisible){
  const now = performance.now(), dt = Math.min(0.1, (now - drawn) / 1000); drawn = now;
  const look = lookKey(player.look);
  if (look !== heroLook){ if (hero) scene.remove(hero); hero = makeFigure(player.look); scene.add(hero); heroLook = look; }
  hero.visible = heroVisible && !player.look.hidden;
  hero.position.copy(player.pos);
  hero.rotation.set(player.lean, player.facing, 0);   // углы задаём целиком: накопление «топило» героя в полу
  const q = player.squash * 0.3; hero.scale.set(1 + q, 1 - q, 1 + q);
  animate(hero, dt, { speed: pace(hero, player.pos, dt), air: !player.grounded && !player.anim, pose: player.anim ? 'climb' : player.reading ? 'read' : null });
  hero.userData.shield.visible = !!(player.shield || player.fire); hero.userData.shield.material.color.set(player.fire ? 0xff6a1f : 0xffd977);
  for (const v of doorViews){ const d = v.userData.door; v.rotation.y = d.angle; v.visible = d.state !== 'broken'; v.userData.panel.material = d.locked ? MAT.ink : MAT.door; }
  syncBodies(); syncActors(dt); syncPoints();
  // тень следует за героем шагами в целый тексель, чтобы края не дрожали
  const t = SHADOW_SPAN / SHADOW_MAP, sx = Math.round(player.pos.x / t) * t, sz = Math.round(player.pos.z / t) * t;
  sun.position.set(sx + 12, 26, sz + 8); sun.target.position.set(sx, 0, sz);
  renderer.render(scene, camera);
}
