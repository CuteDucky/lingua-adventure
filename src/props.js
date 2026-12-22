import { THREE } from './three.js';
import { drawIcon } from './icons.js';

// Текстуры, таблички, фигуры и предметы. Всё рисуется кодом, внешних картинок нет.
export const unitBox = new THREE.BoxGeometry(1, 1, 1);
const cyl = new THREE.CylinderGeometry(0.3, 0.34, 1.25, 14), ball = new THREE.SphereGeometry(0.27, 16, 12);
const robe = new THREE.CylinderGeometry(0.2, 0.52, 1.5, 16), bubble = new THREE.SphereGeometry(1, 20, 14);
export const lam = (color, extra) => new THREE.MeshLambertMaterial({ color, shadowSide: THREE.DoubleSide, ...extra });
export const PIXEL = '"Press Start 2P", ui-monospace, monospace';
const inkMat = new THREE.MeshBasicMaterial({ color: 0x140c22, side: THREE.BackSide });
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

// Фигуры участников. kind: student | keeper | patrol. Материалы свои у каждой: отошедший игрок полупрозрачен.
export function makeFigure({ kind, color }){
  const g = new THREE.Group(), dark = lam(0x1d2a44);
  if (kind === 'keeper'){
    const cloth = lam(0x3b2456), glow = new THREE.MeshBasicMaterial({ color: 0xffc24a });
    g.add(part(robe, cloth, [0, 0.75, 0]), part(ball, cloth, [0, 1.62, -0.02], [1.25, 1.3, 1.25]), part(ball, dark, [0, 1.6, 0.13], [0.95, 0.95, 0.9]),
      part(unitBox, glow, [-0.1, 1.64, 0.36], [0.07, 0.05, 0.04]), part(unitBox, glow, [0.1, 1.64, 0.36], [0.07, 0.05, 0.04]),
      part(unitBox, cloth, [0.5, 1.05, 0.2], [0.14, 0.14, 0.5]), part(unitBox, glow, [0.5, 0.82, 0.42], [0.18, 0.26, 0.18]));
  } else if (kind === 'patrol'){
    const mist = lam(0xcfe6ff, { emissive: 0x304a66, transparent: true, opacity: 0.86 });
    g.add(part(robe, mist, [0, 0.85, 0], [0.9, 0.9, 0.9]), part(ball, mist, [0, 1.6, 0], [1.2, 1.2, 1.2]),
      part(ball, dark, [-0.11, 1.64, 0.25], [0.24, 0.36, 0.2]), part(ball, dark, [0.11, 1.64, 0.25], [0.24, 0.36, 0.2]));
  } else {
    g.add(part(cyl, lam(color), [0, 0.6, 0]), part(ball, lam(0xffd7b0), [0, 1.5, 0]),
      part(unitBox, dark, [0, 1.54, 0.22], [0.36, 0.1, 0.12]), part(unitBox, dark, [0, 0.95, -0.32], [0.36, 0.45, 0.16]));
  }
  const shield = new THREE.Mesh(bubble, new THREE.MeshBasicMaterial({ color: 0xffd977, transparent: true, opacity: 0.22, depthWrite: false }));
  // тёмный контур в духе аркадных спрайтов
  for (const m of [...g.children]) if (m.geometry !== unitBox){ const o = new THREE.Mesh(m.geometry, inkMat); o.position.copy(m.position); o.scale.copy(m.scale).multiplyScalar(1.07); o.userData.ink = true; g.add(o); }
  shield.position.y = 0.95; shield.visible = false; g.add(shield); g.userData.shield = shield;
  g.rotation.order = 'YXZ';   // сначала поворот, потом наклон
  return g;
}
export function fadeFigure(g, ghost){
  if (g.userData.ghost === ghost) return; g.userData.ghost = ghost;
  for (const m of g.children) if (m.userData.ink) m.visible = !ghost; else if (m.isMesh && m !== g.userData.shield){ m.material.transparent = ghost; m.material.opacity = ghost ? 0.3 : 1; m.material.needsUpdate = true; }
}

export function makeExit(){   // парадная дверь с тремя лампами
  const g = new THREE.Group(), wood = lam(0x7a4526), gold = lam(0xe8c25a), light = new THREE.MeshBasicMaterial({ color: 0xfff0b8 });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(3, 3.1), light); glow.position.set(0, 1.55, 0.02);
  const leaves = [-1, 1].map(s => {
    const p = new THREE.Group(); p.position.set(s * 1.5, 0, 0.1);
    p.add(part(unitBox, wood, [-s * 0.75, 1.55, 0], [1.48, 3.1, 0.12]), part(unitBox, gold, [-s * 1.3, 1.5, 0.1], [0.1, 0.3, 0.1]),
      part(unitBox, lam(0x5f341c), [-s * 0.75, 2.2, 0.05], [1, 1.1, 0.06]), part(unitBox, lam(0x5f341c), [-s * 0.75, 0.8, 0.05], [1, 1.1, 0.06]));
    g.add(p); return { p, s };
  });
  g.add(glow, part(unitBox, gold, [0, 3.2, 0.1], [3.4, 0.16, 0.24]), part(unitBox, gold, [-1.62, 1.6, 0.1], [0.16, 3.2, 0.24]), part(unitBox, gold, [1.62, 1.6, 0.1], [0.16, 3.2, 0.24]));
  g.userData.leaves = leaves;
  return g;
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
