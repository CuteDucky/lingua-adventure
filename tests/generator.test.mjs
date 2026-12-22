import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { CFG } from '../src/config.js';
import { generateLevel } from '../src/generator.js';
import { playerHit } from '../src/collision.js';

const print = L => createHash('sha1').update(JSON.stringify([L.passages, L.floorColors,
  L.boxes.map(b => [b.kind, ...b.min, ...b.max].map(v => typeof v === 'number' ? +v.toFixed(4) : v))])).digest('hex').slice(0, 12);
const SEEDS = Array.from({ length: 300 }, (_, i) => i * 331 + 1);

test('один seed — один и тот же уровень', () => {
  assert.equal(print(generateLevel(4815)), print(generateLevel(4815)));
  assert.notEqual(print(generateLevel(4815)), print(generateLevel(4816)));
});

test('уровень 4815 не изменился', () => {
  // Если вы НАМЕРЕННО поменяли генератор, обновите значение: все номера уровней теперь дают другие уровни.
  assert.equal(print(generateLevel(4815)), '1fb5844fe06c');
});

test('все комнаты достижимы', () => {
  for (const seed of SEEDS){
    const { v, h } = generateLevel(seed).passages, N = CFG.grid, seen = new Set(['0,0']), queue = [[0, 0]];
    while (queue.length){
      const [i, j] = queue.pop();
      for (const [a, b, open] of [[i+1, j, v[i]?.[j]], [i-1, j, v[i-1]?.[j]], [i, j+1, h[i][j]], [i, j-1, h[i][j-1]]])
        if (open && !seen.has(a + ',' + b)){ seen.add(a + ',' + b); queue.push([a, b]); }
    }
    assert.equal(seen.size, N * N, 'seed ' + seed);
  }
});

test('блоки не накладываются (иначе грани мерцают)', () => {
  const e = 1e-6;
  for (const seed of SEEDS.slice(0, 60)){
    const B = generateLevel(seed).boxes;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++)
      assert.ok([0, 1, 2].some(k => B[i].max[k] <= B[j].min[k] + e || B[j].max[k] <= B[i].min[k] + e),
        `seed ${seed}: ${B[i].kind} и ${B[j].kind}`);
  }
});

test('старт и центры комнат свободны', () => {
  for (const seed of SEEDS){
    const L = generateLevel(seed);
    for (const r of L.rooms) for (const b of L.boxes) assert.ok(!playerHit(b, r.x, 0, r.z), `seed ${seed}, комната ${r.i},${r.j}`);
  }
});
