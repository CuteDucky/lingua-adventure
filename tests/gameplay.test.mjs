import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { CFG } from '../src/config.js';
import { V3 } from '../src/three.js';
import { game, player, view, bodies, input, keys } from '../src/state.js';
import { loadLevel, update } from '../src/simulation.js';
import { probeParkour } from '../src/player.js';
import { playerHit } from '../src/collision.js';
import { mulberry32 } from '../src/util.js';

const DT = 1 / 60;
const SEEDS = +(process.env.MONKEY || 25);   // MONKEY=200 npm test — долгая проверка
const look = () => new V3(Math.sin(view.yaw), 0, Math.cos(view.yaw));
const eye = () => player.pos.clone().add(new V3(0, 1.6, 0));
const run = seconds => { for (let i = 0; i < Math.round(seconds / DT); i++) update(DT, eye(), look()); };

// Пустая площадка с одним блоком на пути вдоль +X
function arena(...boxes){
  loadLevel(1); keys.clear();
  game.level.boxes = boxes.map(([min, max]) => ({ min, max, active: true, kind: 'crate' })); game.level.doors = []; game.level.points = [];
  player.pos.set(0, 0, 0); view.mode = 0; view.yaw = player.facing = Math.PI / 2;
}
const block = (h, depth = 1) => [[1, 0, -1], [1 + depth, h, 1]];

test('ходьба: скорость как в настройках', () => {
  arena(); keys.add('KeyW'); run(1); const x = player.pos.x; run(1);
  assert.ok(Math.abs(player.pos.x - x - CFG.walk) < 0.05); assert.ok(Math.abs(player.pos.z) < 1e-6);
});

test('паркур: границы 0.5 и 1.25 роста', () => {
  const at = (h, depth) => { arena(block(h, depth)); player.pos.x = 0.5; return probeParkour(1, 0)?.type ?? null; };
  assert.equal(at(0.3), null);                       // просто шаг
  assert.equal(at(CFG.playerH * 0.5), 'vault');
  assert.equal(at(CFG.playerH * 0.5 + 0.05), 'climb');
  assert.equal(at(CFG.playerH * 0.5, 3), 'climb');   // низкое, но глубокое
  assert.equal(at(CFG.playerH * 1.25), 'climb');
  assert.equal(at(CFG.playerH * 1.25 + 0.05), null);
});

test('прыжок в воздухе не помогает залезть выше 1.25 роста', () => {
  arena(block(3)); player.pos.x = 0.5; input.jump = true; run(0.25);
  assert.ok(player.pos.y > 0.8); assert.equal(probeParkour(1, 0), null);
});

test('перепрыгивание и запрыгивание доводят героя до места', () => {
  arena(block(0.8)); player.pos.x = 0.5; input.jump = true; run(0.8);
  assert.ok(player.pos.x > 2.3 && player.pos.y === 0, JSON.stringify(player.pos));
  arena(block(2.2, 2)); player.pos.x = 0.5; input.jump = true; run(1);
  assert.ok(Math.abs(player.pos.y - 2.2) < 1e-3 && player.grounded, JSON.stringify(player.pos));
});

test('много рывков подряд: герой не проваливается и выпрямляется', () => {
  loadLevel(4815);
  for (let i = 0; i < 40; i++){ input.dash = true; view.yaw += 1; run(0.75); assert.ok(player.pos.y >= 0); }
  run(1); assert.ok(player.lean < 0.001);
});

test('рывок в воздухе не дальше наземного', () => {
  const dash = jump => { arena(); keys.add('KeyW'); run(0.5); if (jump){ input.jump = true; run(0.1); } const x = player.pos.x; input.dash = true; run(0.6); keys.clear(); return player.pos.x - x; };
  const ground = dash(false), air = dash(true); assert.ok(air <= ground * 1.05, `${air.toFixed(2)} > ${ground.toFixed(2)}`); assert.ok(air > ground * 0.8);
});

for (const orient of ['v', 'h']) test(`дверь (${orient}): открыть, закрыть, выбить рывком`, () => {
  loadLevel(4815); keys.clear();
  const d = game.level.doors.find(x => x.orient === orient);
  const place = () => {
    player.pos.set(d.center.x - (orient === 'v' ? 1.2 : 0), 0, d.center.z - (orient === 'h' ? 1.2 : 0));
    player.vel.set(0, 0, 0); view.yaw = player.facing = orient === 'v' ? Math.PI / 2 : 0;
  };
  place(); input.interact = true; run(0.1); assert.equal(d.state, 'open'); assert.equal(d.box.active, false);
  input.interact = true; run(0.1); assert.equal(d.state, 'closed'); assert.equal(d.box.active, true);
  place(); input.dash = true; run(0.4); assert.equal(d.state, 'broken'); assert.equal(bodies.length, 8);
});

test('кубик атаки живёт 3 секунды', () => {
  arena(); input.attack = true; run(0.1); assert.equal(bodies.length, 1);
  run(CFG.cubeLife - 0.2); assert.equal(bodies.length, 1); run(0.2); assert.equal(bodies.length, 0);
});

test('обезьянка: случайные кнопки не ломают игру', () => {
  for (let seed = 1; seed <= SEEDS; seed++){
    loadLevel(seed); keys.clear(); const rnd = mulberry32(seed * 7), half = game.level.w / 2;
    for (let f = 0; f < 3600; f++){
      if (rnd() < 0.05) for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) rnd() < 0.45 ? keys.add(k) : keys.delete(k);
      if (rnd() < 0.05) view.yaw += (rnd() - 0.5) * 3;
      for (const [k, p] of [['jump', 0.05], ['dash', 0.03], ['interact', 0.03], ['attack', 0.03]]) if (rnd() < p) input[k] = true;
      if (rnd() < 0.002) view.mode = Math.floor(rnd() * 4);
      update(rnd() < 0.02 ? 0.05 : DT, eye(), look());
      const p = player.pos, where = `seed ${seed}, кадр ${f}: ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)}`;
      assert.ok(Number.isFinite(p.x + p.y + p.z + player.facing + player.lean), 'NaN ' + where);
      assert.ok(p.y >= 0 && Math.abs(p.x) < half && Math.abs(p.z) < half, 'вне уровня ' + where);
      if (!player.anim){
        const e = 0.01, stuck = game.level.boxes.find(b => b.active && playerHit({ active: true,
          min: b.min.map(v => v + e), max: b.max.map(v => v - e) }, p.x, p.y, p.z));
        assert.ok(!stuck, `внутри ${stuck?.kind} ${where}`);
      }
    }
  }
});
