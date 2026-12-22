import { V3 } from './three.js';

// Общее состояние игры. Меняют его модули логики, графика и интерфейс только читают.
export const game = { level: null, mode: 'sandbox' };   // mode: 'menu' | 'sandbox' | 'party'
export const view = { yaw: 0.78, pitch: -0.25, mode: 0 };
export const player = {
  pos: new V3(), vel: new V3(), grounded: false, coyote: 0, jumpBuf: 0,
  facing: 0, facingLock: 0, dashT: 0, dashCD: 0, dashDir: new V3(),
  anim: null, fireCD: 0, squash: 0, lean: 0, groundY: 0,
  hold: 0, reloadAt: 0, noDash: false,   // удержание «Спасти» (с), время следующего броска (performance.now)
  reading: false,
  speedK: 1, look: { kind: 'student', color: '#3f7fe0' },   // speedK — множитель скорости
};
// Остальные участники на экране: id -> { pos, f, lean, kind, color, name, ghost, shield, reading }
export const actors = new Map();
export const bodies = [];   // кубики атаки и обломки
export const input = {
  stick: { x: 0, y: 0 }, lookX: 0, lookY: 0,
  frozen: false,   // открыта карточка или меню: герой стоит
  jump: false, dash: false, interact: false, holding: false,   // holding — «E» или кнопка действия удерживается
  attack: false, attackHeld: false,
};
export const keys = new Set();
export const prefs = { look: 1, lefty: false };   // личные настройки: чувствительность камеры, режим для левши
