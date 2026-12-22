import { V3 } from './three.js';

// Общее состояние игры. Меняют его модули логики, графика и интерфейс только читают.
export const game = { level: null };
export const view = { yaw: 0.78, pitch: -0.25, mode: 0 };
export const player = {
  pos: new V3(), vel: new V3(), grounded: false, coyote: 0, jumpBuf: 0,
  facing: 0, facingLock: 0, dashT: 0, dashCD: 0, dashDir: new V3(),
  anim: null, fireCD: 0, squash: 0, lean: 0, groundY: 0,
};
export const bodies = [];   // кубики атаки и обломки
export const input = {
  stick: { x: 0, y: 0 }, lookX: 0, lookY: 0,
  jump: false, dash: false, interact: false, attack: false, attackHeld: false,
};
export const keys = new Set();
