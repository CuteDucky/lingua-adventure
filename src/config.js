// Все «ощущения» управления и размеры мира собраны здесь. Единицы: метры, секунды, радианы.
export const CFG = {
  playerH: 1.8, playerR: 0.35,
  walk: 6.0, accel: 45, airAccel: 14,
  gravity: 26, jumpV: 8.2, stepUp: 0.35,
  dashSpeed: 18, dashTime: 0.22, dashCooldown: 0.7,
  cubeSpeed: 20, cubeLife: 3, cubeSize: 0.28, fireRate: 0.22, maxBodies: 70,
  stickRadius: 60, stickDead: 0.12,
  touchLookSens: 0.0055, mouseSens: 0.0024,
  interactDist: 2.0,
  cell: 8, grid: 7, wallH: 4.5, wallT: 0.4, gap: 2.4, doorH: 2.6,
};
export const VAULT_MAX = CFG.playerH * 0.5;   // перепрыгнуть: до половины роста
export const CLIMB_MAX = CFG.playerH * 1.25;  // запрыгнуть: до 1.25 роста

// lock: 1 — камера смотрит сверху и не следует наклону; aimFacing: 1 — герой всегда повёрнут по взгляду
export const CAM_MODES = [
  { name: 'От третьего лица', dist: 5.2, side: 0,    height: 1.55, fov: 62, lock: 0, body: 1, aimFacing: 0 },
  { name: 'Через плечо',      dist: 2.4, side: 0.75, height: 1.6,  fov: 55, lock: 0, body: 1, aimFacing: 1 },
  { name: 'От первого лица',  dist: 0,   side: 0,    height: 1.62, fov: 75, lock: 0, body: 0, aimFacing: 1 },
  { name: 'Сверху',           dist: 16,  side: 0,    height: 1.0,  fov: 50, lock: 1, body: 1, aimFacing: 0 },
];
export const CAM_TOP = 3;

export const DEFAULT_SEED = 4815;
