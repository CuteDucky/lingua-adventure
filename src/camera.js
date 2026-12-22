import { CAM_MODES } from './config.js';
import { V3 } from './three.js';
import { player, view } from './state.js';
import { raycast } from './collision.js';
import { on } from './events.js';

// Переход между режимами: каждый кадр параметры плавно тянутся к значениям выбранного режима.
const cur = { ...CAM_MODES[0] };
const UP = new V3(0, 1, 0);
let dist = cur.dist, shake = 0;
export const eye = new V3(), fwd = new V3(0, 0, 1);
on('door:broken', ({ remote }) => { if (!remote) shake = 0.35; });

// Возвращает, нужно ли рисовать героя.
export function updateCamera(cam, dt){
  const mode = CAM_MODES[view.mode], k = 1 - Math.exp(-dt * 7);
  for (const key of ['dist', 'side', 'height', 'fov', 'lock', 'body']) cur[key] += (mode[key] - cur[key]) * k;
  const pitch = view.pitch + (-1.25 - view.pitch) * cur.lock, cp = Math.cos(pitch);
  fwd.set(Math.sin(view.yaw) * cp, Math.sin(pitch), Math.cos(view.yaw) * cp);
  const right = new V3(-Math.cos(view.yaw), 0, Math.sin(view.yaw));
  const head = player.pos.clone().addScaledVector(UP, cur.height);

  // боковое смещение не должно заводить камеру в стену
  const side = cur.side > 0.01 ? Math.min(cur.side, Math.max(0, raycast(head, right, cur.side + 0.25) - 0.25)) : 0;
  const pivot = head.addScaledVector(right, side);

  let want = cur.dist;
  if (want > 0.3){
    const hit = raycast(pivot, fwd.clone().negate(), want + 0.3);
    const safe = hit < want + 0.3 ? Math.max(0.15, hit - 0.3) : want;
    want = safe + (want - safe) * cur.lock;   // в режиме «сверху» стены не мешают
  }
  dist = want < dist ? want : dist + (want - dist) * (1 - Math.exp(-dt * 5));
  eye.copy(pivot).addScaledVector(fwd, -dist);

  cam.position.copy(eye);
  if (shake > 0){
    cam.position.x += (Math.random() - 0.5) * shake * 0.5; cam.position.y += (Math.random() - 0.5) * shake * 0.5;
    shake = Math.max(0, shake - dt * 1.5);
  }
  cam.lookAt(cam.position.clone().add(fwd));
  if (Math.abs(cam.fov - cur.fov) > 0.01){ cam.fov = cur.fov; cam.updateProjectionMatrix(); }
  return cur.body > 0.5 && dist > 0.7;
}
