import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMansion, isSafe, STATIONS } from '../src/mansion.js';
import { buildNav, fieldTo, cellAt } from '../src/nav.js';
import { playerHit } from '../src/collision.js';
import { createMatch, RULES } from '../src/party/rules.js';
import { createBots } from '../src/party/bots.js';
import { mulberry32 } from '../src/util.js';

const read = p => JSON.parse(readFileSync(new URL('../content/' + p, import.meta.url)));
export const SETS = read('party.json').sets.map(s => ({ ...s, packs: s.packs.map(p => read(p + '.json')) }));

function table(options = {}){
  const log = [], M = createMatch({ level: buildMansion(), sets: SETS, rnd: mulberry32(5), onEvent: (t, d) => log.push(t) });
  Object.assign(M.options, options); M.log = log;
  M.go = (id, x, z, y = 0) => M.move(id, M.players.get(id).warp, { x, y, z }, 0, 0);
  M.at = (id, station) => { const s = STATIONS.find(q => q.id === station) ?? { x: 0, z: 17 }; M.go(id, s.x + 1, s.z); };
  let n = 0;
  M.say = (id, station, right = true) => { const s = M.stations.find(q => q.id === station), t = s.steps[s.done];
    return M.answer(id, ++n, station, s.done, right ? t.answer : (t.answer + 1) % 3); };
  return M;
}

test('особняк: блоки не накладываются, всё достижимо, старт свободен', () => {
  const L = buildMansion(), B = L.boxes, e = 1e-6;
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++)
    assert.ok([0, 1, 2].some(k => B[i].max[k] <= B[j].min[k] + e || B[j].max[k] <= B[i].min[k] + e), `${B[i].kind} ${B[i].min} и ${B[j].kind} ${B[j].min}`);
  const nav = buildNav(L), dist = fieldTo(nav, L.spawn.x, L.spawn.z);
  for (const p of [...L.points, ...L.spawns, L.keeperSpawn, ...L.patrolRoute]){
    const c = cellAt(nav, p.x, p.z); assert.ok(c >= 0 && dist[c] >= 0, 'недостижимо: ' + JSON.stringify(p));
  }
  for (const s of [...L.spawns, L.keeperSpawn]) for (const b of B) assert.ok(!playerHit(b, s.x, 0, s.z), 'старт занят: ' + b.kind);
  let open = 0, reach = 0; for (let i = 0; i < nav.open.length; i++) if (nav.open[i]){ open++; if (dist[i] >= 0) reach++; }
  assert.ok(reach / open > 0.99, `закрытые карманы: ${open - reach} клеток`);
  assert.ok(isSafe(L, 0, 12) && isSafe(L, -17.5, 3.5) && !isSafe(L, 0, -7) && !isSafe(L, L.keeperSpawn.x, L.keeperSpawn.z));
});

test('полная победа: три книги и выход', () => {
  const M = table(); M.join('a'); M.join('b');
  assert.ok(M.start()); assert.equal(M.left, 360);
  for (const s of STATIONS){ M.at('a', s.id); assert.equal(M.say('a', s.id).solved, false); assert.equal(M.say('a', s.id).solved, true); }
  assert.equal(M.solved(), 3); M.at('b', 'exit'); assert.ok(M.exit('b')); assert.equal(M.result.winner, 'students');
});

test('ответы: ошибка с подсказкой, повтор попытки, одновременный ответ, расстояние', () => {
  const M = table(); M.join('a'); M.join('b'); M.start();
  assert.equal(M.say('a', 'lock').res, 'no');                       // далеко от книги
  M.at('a', 'lock'); M.at('b', 'lock');
  const w = M.say('a', 'lock', false); assert.equal(w.res, 'wrong'); assert.ok(w.hint); assert.equal(M.stations[0].done, 0);
  const t = M.stations[0].steps[0].answer;
  assert.equal(M.answer('a', 'n1', 'lock', 0, t).res, 'ok');
  assert.equal(M.answer('a', 'n1', 'lock', 0, t).res, 'ok'); assert.equal(M.stations[0].done, 1);   // то же сообщение ещё раз
  assert.equal(M.answer('b', 'n2', 'lock', 0, t).res, 'late'); assert.equal(M.stations[0].done, 1); // товарищ опоздал на миг
  assert.ok(!JSON.stringify(M.view()).includes('"answer"'));
});

test('выход закрыт до трёх книг, при нуле побеждают часы', () => {
  const M = table({ minutes: 1 }); M.join('a'); M.start(); M.at('a', 'exit'); assert.equal(M.exit('a'), false);
  for (const s of STATIONS){ M.at('a', s.id); M.say('a', s.id); M.say('a', s.id); }
  M.at('a', 'exit'); for (let i = 0; i < 61; i++){ M.tick(1); M.players.get('a') && (M.players.get('a').seen = M.clock); }
  assert.equal(M.result.winner, 'keeper'); assert.equal(M.exit('a'), false);
});

test('перехват: возврат в зал, защита, безопасные зоны, стены', () => {
  const M = table(); M.join('a'); M.start(); const p = M.players.get('a'), k = { kind: 'keeper', pos: { x: 0, y: 0, z: -7 } }; M.catchers.push(k);
  M.go('a', 0.8, -7); const old = p.warp; M.tick(0.05);
  assert.equal(p.warp, old + 1); assert.ok(isSafe(M.level, p.pos.x, p.pos.z)); assert.ok(M.isProtected(p)); assert.equal(p.stats.caught, 1);
  M.move('a', old, { x: 0.8, y: 0, z: -7 }, 0, 0); assert.ok(p.pos.z > 5, 'старое положение после переноса должно отбрасываться');
  M.go('a', 0.8, -7); M.tick(1); assert.equal(p.stats.caught, 1, 'защита 5 секунд'); M.go('a', 0.8, -7); M.tick(3); M.go('a', 0.8, -7); M.tick(1.5); assert.equal(p.stats.caught, 2);
  p.safeUntil = 0; k.pos = { x: -17.5, y: 0, z: 1.5 }; M.at('a', 'lock'); M.tick(0.05); assert.equal(p.stats.caught, 2, 'у книги безопасно');
  k.pos = { x: -9.9, y: 0, z: -14 }; M.go('a', -11.1, -14.0 + 2.6); k.pos.z = -14 + 2.6; M.tick(0.05); assert.equal(p.stats.caught, 2, 'сквозь стену нельзя');
});

test('места: лимит, возврат после блокировки экрана, замена группы', () => {
  const M = table({ max: 3 }); for (const id of ['a', 'b', 'c']) assert.ok(M.join(id)); assert.equal(M.join('d'), null);
  M.start(); const slot = M.players.get('b').slot;
  M.tick(RULES.awayAfter + 1); assert.ok(M.players.get('b').away); assert.equal(M.catchable(M.players.get('b')), false);
  assert.equal(M.join('b').slot, slot); assert.equal(M.players.get('b').away, false);
  M.stop(); assert.equal(M.result.winner, 'stopped'); M.toLobby(true); assert.equal(M.players.size, 1); // остались только те, кто на связи
  M.toLobby(false); assert.equal(M.players.size, 0); assert.ok(M.join('d')); assert.ok(M.start()); assert.equal(M.solved(), 0); assert.equal(M.round, 2);
});

test('две партии подряд ботами: без сбоев и без ручной очистки', () => {
  for (let seed = 1; seed <= 6; seed++){
    const rnd = mulberry32(seed), M = createMatch({ level: buildMansion(), sets: SETS, rnd }), bots = createBots(M, rnd);
    M.setDoor = id => { const d = M.level.doors[id]; d.state = 'open'; d.box.active = false; };
    M.catchers = bots.patrols; M.options.patrols = 2; for (let i = 0; i < 4; i++) M.join('bot' + i, true);
    for (let round = 1; round <= 2; round++){
      assert.ok(M.start()); let t = 0; while (M.phase === 'play' && t < 400){ M.tick(0.05); bots.tick(0.05); t += 0.05; }
      assert.equal(M.phase, 'end'); assert.equal(M.result.winner, 'students', `seed ${seed}: ${JSON.stringify(M.result)}`); M.toLobby(true); assert.equal(M.players.size, 4);
    }
  }
});
