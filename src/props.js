import { THREE } from './three.js';
import { drawIcon } from './icons.js';

// Текстуры, таблички, фигуры и предметы. Всё рисуется кодом, внешних картинок нет.
export const unitBox = new THREE.BoxGeometry(1, 1, 1);
export const lam = (color, extra) => new THREE.MeshLambertMaterial({ color, shadowSide: THREE.DoubleSide, ...extra });
export const PIXEL = '"Press Start 2P", ui-monospace, monospace';
const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

export function canvasTexture(w, h, paint){
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}
export function part(geo, mat, pos, scale){
  const m = new THREE.Mesh(geo, mat); m.position.set(...pos); if (scale) m.scale.set(...scale);
  m.castShadow = true; return m;
}
function roundRect(x, a, b, w, h, r){
  x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
  x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}

export const shelfTexture = () => canvasTexture(256, 256, (x, w, h) => {
  const colors = ['#8c3b3b', '#3d6b64', '#b98b3c', '#4a4f86', '#7a4d2e', '#a65b7a', '#56733f', '#c9b48a'];
  let n = 7; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#3a2418'; x.fillRect(0, 0, w, h);
  for (let row = 0; row < 4; row++){
    const y = row * h / 4; x.fillStyle = '#24160e'; x.fillRect(6, y + 6, w - 12, h / 4 - 12);
    for (let a = 8; a < w - 16;){
      const bw = 8 + rnd() * 12, bh = 34 + rnd() * 16; x.fillStyle = colors[Math.floor(rnd() * colors.length)];
      if (rnd() > 0.08){ x.fillRect(a, y + h / 4 - 7 - bh, bw - 1.5, bh); x.fillStyle = 'rgba(255,235,190,.35)'; x.fillRect(a + 1, y + h / 4 - bh, bw - 3.5, 3); }
      a += bw;
    }
  }
});

export function floorTexture(L){
  const k = 24, X = v => (v + L.w / 2) * k, Z = v => (v + L.d / 2) * k, F = L.floor;
  return canvasTexture(Math.round(L.w * k), Math.round(L.d * k), (x, w, h) => {
    x.fillStyle = '#7d6a62'; x.fillRect(0, 0, w, h);
    for (const t of F.tiles){
      const a = X(t.x - t.w / 2), b = Z(t.z - t.d / 2), tw = t.w * k, th = t.d * k;
      x.fillStyle = t.color; x.fillRect(a, b, tw, th);
      if (t.kind === 'g'){   // галереи — шахматная плитка
        x.fillStyle = 'rgba(0,0,0,.13)';
        for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2) x.fillRect(a + i * k, b + j * k, k, k);
      } else if (t.kind === 'H' || t.kind === 'k'){   // паркет ёлочкой
        x.save(); x.beginPath(); x.rect(a, b, tw, th); x.clip(); x.strokeStyle = 'rgba(40,14,20,.15)'; x.lineWidth = 1.3; x.beginPath(); const u = k * 0.42;
        for (let i = -1; i < tw / u + 1; i++) for (let j = -1; j < th / u + 2; j++){ const q = a + i * u, y = b + j * u, d = i % 2 ? 1 : -1; x.moveTo(q, y); x.lineTo(q + u, y + d * u); if (!((i + j) % 3)){ x.moveTo(q, y); x.lineTo(q, y + u); } }
        x.stroke(); x.restore();
      } else {   // остальное — доски
        x.strokeStyle = 'rgba(0,0,0,.16)'; x.lineWidth = 1.5; x.beginPath();
        for (let j = 0; j < 14; j++){ const y = b + j * k / 2; x.moveTo(a, y); x.lineTo(a + tw, y); const s = a + ((j * 53) % 7) * k; x.moveTo(s, y); x.lineTo(s, y + k / 2); }
        x.stroke();
      }
    }
    for (const r of F.rugs){
      x.fillStyle = r.color; x.strokeStyle = 'rgba(255,240,205,.75)'; x.lineWidth = 4;
      if (r.r){ x.globalAlpha = 0.5; x.beginPath(); x.arc(X(r.x), Z(r.z), r.r * k, 0, 7); x.fill(); x.globalAlpha = 1; x.stroke(); }
      else { roundRect(x, X(r.x - r.w / 2), Z(r.z - r.d / 2), r.w * k, r.d * k, 10); x.fill(); roundRect(x, X(r.x - r.w / 2) + 9, Z(r.z - r.d / 2) + 9, r.w * k - 18, r.d * k - 18, 6); x.stroke(); }
    }
    for (const p of F.paths) for (let i = 1; i < p.pts.length; i++){   // пунктир к книгам
      const [ax, az] = p.pts[i - 1], [bx, bz] = p.pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 0.9));
      for (let j = 0; j <= n; j++){
        x.beginPath(); x.arc(X(ax + (bx - ax) * j / n), Z(az + (bz - az) * j / n), 5.5, 0, 7);
        x.fillStyle = 'rgba(0,0,0,.35)'; x.fill(); x.beginPath(); x.arc(X(ax + (bx - ax) * j / n), Z(az + (bz - az) * j / n), 4, 0, 7); x.fillStyle = p.color; x.fill();
      }
    }
  });
}

export function makeSign(s){
  const tex = canvasTexture(320, 112, (x, w, h) => {
    roundRect(x, 4, 4, w - 8, h - 8, 18); x.fillStyle = '#231a2c'; x.fill(); x.lineWidth = 7; x.strokeStyle = s.color; x.stroke();
    drawIcon(x, s.icon, 58, h / 2, 62, s.color, 2.4);
    let px = 30; do { x.font = `${px}px ${PIXEL}`; px -= 2; } while (x.measureText(s.text).width > 196);
    x.fillStyle = '#ffd34d'; x.textBaseline = 'middle'; x.fillText(s.text, 104, h / 2 + 2);
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true }), m = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.95), mat);
  m.position.set(s.x, s.y, s.z); m.rotation.y = s.ry;
  return m;
}

export function makeLabel(text, color){
  const tex = canvasTexture(256, 64, (x, w, h) => {
    x.font = `700 34px ${FONT}`; const tw = Math.min(w - 40, x.measureText(text).width);
    roundRect(x, (w - tw) / 2 - 16, 6, tw + 32, h - 12, 24); x.fillStyle = 'rgba(20,14,28,.82)'; x.fill();
    x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 2, w - 40);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })); s.scale.set(1.7, 0.42, 1);
  return s;
}

// Метка, видная сквозь стены: подсказывает направление к книге и к выходу
export function makeBeacon(icon, color){
  const paint = name => canvasTexture(96, 96, x => {
    x.beginPath(); x.arc(48, 48, 40, 0, 7); x.fillStyle = 'rgba(24,17,32,.85)'; x.fill(); x.lineWidth = 6; x.strokeStyle = color; x.stroke();
    drawIcon(x, name, 48, 48, 50, color, 2.6);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: paint(icon), transparent: true, depthTest: false, depthWrite: false, sizeAttenuation: false }));
  s.renderOrder = 5; s.userData.done = () => { s.material.map.dispose(); s.material.map = paint('check'); };
  return s;
}

export function makeBook(color){   // раскрытая книга на пюпитре, центр — над тумбой
  const g = new THREE.Group(), page = lam(0xfff4d6, { emissive: 0x4a4030 }), cover = lam(color);
  for (const s of [-1, 1]){
    const p = part(unitBox, page, [s * 0.23, 1.17, 0], [0.44, 0.06, 0.56]), c = part(unitBox, cover, [s * 0.25, 1.12, 0], [0.5, 0.04, 0.64]);
    p.rotation.z = c.rotation.z = s * 0.14; g.add(p, c);
  }
  return g;
}

// Пиксельный рисунок значка: рисуем мелко и растягиваем без сглаживания
function pixelIcon(name, color, off){
  const small = document.createElement('canvas'); small.width = small.height = 20; drawIcon(small.getContext('2d'), name, 10, 10, 18, '#fff', 2.6);
  const px = small.getContext('2d').getImageData(0, 0, 20, 20).data;
  const t = canvasTexture(160, 160, x => {
    x.fillStyle = '#1a1030'; x.fillRect(0, 0, 160, 160);
    for (let i = 0; i < 400; i++) if (px[i * 4 + 3] > 110){ const a = i % 20 * 8, b = Math.floor(i / 20) * 8; if (off){ x.fillStyle = '#4a3f68'; x.fillRect(a + 2, b + 2, 4, 4); } else { x.fillStyle = color; x.fillRect(a, b, 8, 8); } }
  });
  t.magFilter = THREE.NearestFilter; return t;
}
const starGeo = (() => { const s = new THREE.Shape(); for (let i = 0; i < 8; i++){ const a = i * Math.PI / 4, r = i % 2 ? 0.09 : 0.32; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } return new THREE.ShapeGeometry(s); })();

export function makeExit(d, books){   // парадная дверь: звёзды, фонари и три знака печатей
  const g = new THREE.Group(), wood = lam(0x4a2460), trim = lam(0x6b3a8a), gold = lam(0xf0c35a, { emissive: 0x4a3308 }), star = new THREE.MeshBasicMaterial({ color: 0xffd98a });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.1), new THREE.MeshBasicMaterial({ color: 0xfff0b8 })); glow.position.set(0, 1.55, 0.02);
  g.userData.leaves = [-1, 1].map(s => {
    const p = new THREE.Group(); p.position.set(s * 1.5, 0, 0.1);
    const st = new THREE.Mesh(starGeo, star); st.position.set(-s * 0.75, 2.05, 0.1);
    p.add(part(unitBox, wood, [-s * 0.75, 1.55, 0], [1.48, 3.1, 0.12]), part(unitBox, trim, [-s * 0.75, 2.05, 0.05], [1.1, 1.5, 0.05]), part(unitBox, trim, [-s * 0.75, 0.65, 0.05], [1.1, 0.8, 0.05]), part(unitBox, gold, [-s * 1.32, 1.3, 0.12], [0.08, 0.55, 0.1]), st);
    g.add(p); return { p, s };
  });
  g.add(glow, part(unitBox, gold, [0, 3.18, 0.1], [3.4, 0.14, 0.26]), part(unitBox, gold, [-1.62, 1.6, 0.1], [0.16, 3.2, 0.26]), part(unitBox, gold, [1.62, 1.6, 0.1], [0.16, 3.2, 0.26]));
  g.userData.lamps = books.map((q, i) => {
    const x = i * 1.02 - 1.02, m = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84), new THREE.MeshBasicMaterial({ map: pixelIcon(q.icon, q.color, true) })); m.position.set(x, 3.76, 0.2);
    g.add(part(unitBox, gold, [x, 3.76, 0.12], [0.96, 0.96, 0.12]), m); return { q, lit: false, on: () => { m.material.map.dispose(); m.material.map = pixelIcon(q.icon, q.color, false); } };
  });
  for (const x of [-2.3, 2.3]) g.add(lantern(x, 2.2, 0.2));
  return g;
}
export function lantern(x, y, z){
  const g = new THREE.Group(), gold = lam(0xc9973a), light = new THREE.MeshBasicMaterial({ color: 0xffdf9a });
  g.add(part(unitBox, light, [0, 0, 0], [0.18, 0.3, 0.18]), part(unitBox, gold, [0, 0.2, 0], [0.28, 0.08, 0.28]), part(unitBox, gold, [0, -0.19, 0], [0.24, 0.06, 0.24]));
  g.position.set(x, y, z); return g;
}

function bottle(color, icon, x){
  const g = new THREE.Group(), glass = lam(color, { emissive: color, emissiveIntensity: 0.35 }), cork = lam(0xc08a4e);
  g.add(part(new THREE.IcosahedronGeometry(0.24, 1), glass, [0, 0.24, 0]), part(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 8), glass, [0, 0.5, 0]), part(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 8), cork, [0, 0.62, 0]));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTexture(96, 96, c => drawIcon(c, icon, 48, 48, 84, '#ffffff', 3)) })); m.position.set(0, 0.25, 0.26);
  g.add(m); g.position.set(x, 1.12, 0.2); return g;
}
export function makeShop(){   // лавка зелий у стены зала
  const g = new THREE.Group(), wood = lam(0x4a2460), gold = lam(0xf0c35a, { emissive: 0x3a2a08 });
  g.add(part(unitBox, gold, [0, 1.1, 0], [3.1, 0.1, 1.1]), bottle(0xff3d57, 'heart', -0.55), bottle(0x3d7dff, 'gem', 0.55));
  for (const x of [-1, 0, 1]){ const st = new THREE.Mesh(starGeo, new THREE.MeshBasicMaterial({ color: 0xffd98a })); st.position.set(x, 0.55, 0.52); st.scale.set(0.8, 0.8, 1); g.add(st); }
  for (const x of [-1.45, 1.45]) g.add(part(unitBox, wood, [x, 1.75, -0.4], [0.12, 1.3, 0.12]));
  for (let i = 0; i < 8; i++){ const p = part(unitBox, lam(i % 2 ? 0xe9def5 : 0x7a3fc0), [-1.4 + i * 0.4, 2.45, 0.05], [0.4, 0.06, 1.25]); p.rotation.x = 0.35; g.add(p); }
  g.add(lantern(0, 2.05, 0)); return g;
}
export function makeRiddle(){   // трудная страница: свиток на пюпитре
  const g = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.9), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvasTexture(144, 180, (x, w, h) => {
    x.fillStyle = '#f8eed6'; x.fillRect(0, 0, w, h); x.fillStyle = '#b9a884'; for (let i = 0; i < 4; i++) x.fillRect(20, 112 + i * 15, w - 40 - (i % 2) * 24, 6);
    x.font = `64px ${PIXEL}`; x.fillStyle = '#d23a9a'; x.textAlign = 'center'; x.fillText('?', w / 2 + 3, 92); }) }));
  m.position.set(0, 1.55, 0); m.rotation.x = -0.25; g.add(m); g.userData.spin = m; return g;
}
export function makeSecret(){   // золотая закладка парит над штабелем
  const g = new THREE.Group(), gold = new THREE.MeshLambertMaterial({ color: 0xffd34d, emissive: 0x8a6410 }), m = new THREE.Group();
  m.add(part(unitBox, gold, [0, 0.1, 0], [0.34, 0.7, 0.04]), part(new THREE.ConeGeometry(0.17, 0.2, 4), gold, [0, -0.34, 0], [1, 1, 0.2])); m.position.y = 0.95; g.add(m); g.userData.spin = m; return g;
}
export function makeWindow(){   // полуночное окно
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.9), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTexture(160, 232, (x, w, h) => {
    const arch = r => { x.beginPath(); x.moveTo(r, h - r); x.lineTo(r, w / 2); x.arc(w / 2, w / 2, w / 2 - r, Math.PI, 0); x.lineTo(w - r, h - r); x.closePath(); };
    arch(2); x.fillStyle = '#e8c25a'; x.fill(); arch(11); const k = x.createLinearGradient(0, 0, 0, h); k.addColorStop(0, '#232a78'); k.addColorStop(1, '#5a4fc0'); x.fillStyle = k; x.fill(); x.save(); x.clip();
    x.fillStyle = '#fff6d0'; for (let i = 0; i < 16; i++) x.fillRect((i * 53) % w, (i * 37) % (h * 0.6), 3, 3); x.beginPath(); x.arc(w * 0.68, h * 0.27, 17, 0, 7); x.fill(); x.restore();
    x.strokeStyle = '#8a6a2e'; x.lineWidth = 5; x.beginPath(); x.moveTo(w / 2, 6); x.lineTo(w / 2, h - 8); for (const y of [0.35, 0.62]){ x.moveTo(8, h * y); x.lineTo(w - 8, h * y); } x.stroke(); }) }));
  return m;
}

export function makeClock(){
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const tex = new THREE.CanvasTexture(c), m = new THREE.Mesh(new THREE.CircleGeometry(1.15, 40), new THREE.MeshBasicMaterial({ map: tex }));
  let shown = null;
  m.userData.set = left => {   // left — сколько минут осталось до полуночи
    const key = Math.round(left * 30); if (key === shown) return; shown = key;
    const x = c.getContext('2d'); x.clearRect(0, 0, 256, 256); x.fillStyle = '#e8c25a'; x.fillRect(0, 0, 256, 256);
    x.beginPath(); x.arc(128, 128, 112, 0, 7); x.fillStyle = '#fff6df'; x.fill();
    const hand = (a, len, w, col) => { x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.sin(a) * len, 128 - Math.cos(a) * len); x.lineWidth = w; x.strokeStyle = col; x.lineCap = 'round'; x.stroke(); };
    for (let i = 0; i < 12; i++){ const a = i * Math.PI / 6; x.beginPath(); x.moveTo(128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92); x.lineTo(128 + Math.sin(a) * 106, 128 - Math.cos(a) * 106); x.lineWidth = i % 3 ? 4 : 9; x.strokeStyle = '#33233f'; x.stroke(); }
    hand(-left * Math.PI / 30 / 12, 52, 11, '#33233f'); hand(-left * Math.PI / 30, 84, 7, left < 1 ? '#c62f3b' : '#33233f');
    x.beginPath(); x.arc(128, 128, 9, 0, 7); x.fillStyle = '#33233f'; x.fill(); tex.needsUpdate = true;
  };
  return m;
}

export function makeCage(d){   // клетка-книга: прутья между двумя обложками
  const g = new THREE.Group(), gold = lam(0xe8c25a, { emissive: 0x3a2a08 }), cover = lam(0x4b2a7a), n = 7, h = d.half;
  const bars = new THREE.InstancedMesh(unitBox, gold, n * 4), o = new THREE.Object3D(); let k = 0;
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) for (const turn of [0, 1]){
    const a = -h + (i + 0.5) * 2 * h / n; o.position.set(turn ? s * h : a, 1.5, turn ? a : s * h); o.scale.set(0.09, 3, 0.09); o.updateMatrix(); bars.setMatrixAt(k++, o.matrix);
  }
  bars.castShadow = true; bars.frustumCulled = false;
  g.add(bars, part(unitBox, cover, [0, 3.06, 0], [2 * h + 0.5, 0.16, 2 * h + 0.5]), part(unitBox, cover, [0, 0.02, 0], [2 * h + 0.5, 0.06, 2 * h + 0.5]));
  const tex = canvasTexture(256, 64, (x, w, H) => { x.fillStyle = '#231a2c'; x.fillRect(0, 0, w, H); x.strokeStyle = '#4fe0d0'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, H - 6); x.font = `26px ${PIXEL}`; x.fillStyle = '#4fe0d0'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('TEAM UP', w / 2, H / 2 + 2); });
  for (const s of [-1, 1]){ const m = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.58), new THREE.MeshBasicMaterial({ map: tex })); m.position.set(0, 3.5, s * (h + 0.1)); if (s < 0) m.rotation.y = Math.PI; m.visible = false; g.add(m); (g.userData.calls ??= []).push(m); }
  return g;
}
