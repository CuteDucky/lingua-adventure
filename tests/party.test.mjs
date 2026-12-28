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
import { game, player, view, input, keys } from '../src/state.js';
import { V3 } from '../src/three.js';
import { update } from '../src/simulation.js';
import { teleport, probeParkour } from '../src/player.js';

const read = p => JSON.parse(readFileSync(new URL('../content/' + p, import.meta.url)));
const ALL = read('party.json').sets.map(s => ({ ...s, packs: s.packs.map(p => read(p + '.json')) }));
// Для проверки правил хватит одной пары на книгу
const SETS = ALL.map(s => ({ ...s, phrases: [], packs: s.packs.map(p => ({ ...p, questions: ['lock', 'cable', 'panel'].map(t => p.questions.find(q => q.tags.includes(t))) })) }));

function table(options = {}){
  const log = [], M = createMatch({ level: buildMansion(), sets: SETS, rnd: mulberry32(5), onEvent: (t, d) => log.push([t, d]) });
  Object.assign(M.options, options); M.log = log;
  M.p = id => M.players.get(id);
  M.go = (id, x, z, y = 0) => M.move(id, M.p(id).warp, { x, y, z }, 0, 0);
  M.at = (id, place) => { const q = M.level.points.find(o => o.id === place); M.go(id, q.x + (place === 'cage' ? 2.2 : 1), q.z - (place === 'exit' ? 1 : 0)); };
  let n = 0; M.try = (id, where, value, step) => M.answer(id, 'n' + ++n, where, step ?? M.stations.find(q => q.id === where)?.done ?? 0, value);
  M.say = (id, station) => { const s = M.stations.find(q => q.id === station), t = s.steps[s.done]; return M.try(id, station, t.kind === 'type' ? t.word : t.answer); };
  M.solve = (id, station) => { M.at(id, station); const s = M.stations.find(q => q.id === station); while (s.done < s.steps.length) M.say(id, station); };
  M.wait = (t, dt = 0.05) => { for (let i = 0; i < Math.round(t / dt); i++){ for (const p of M.players.values()) if (!p.away) p.seen = M.clock; M.tick(dt); } };
  const k = M.keeper = { kind: 'keeper', pos: { x: 0, y: 0, z: -16 } }; M.catchers = [k];
  M.catch = (id, hearts = 1) => { M.p(id).hp = hearts; M.p(id).safeUntil = 0; M.go(id, 0.6, -7); k.pos = { x: 0, y: 0, z: -7 }; M.wait(0.05); k.pos = { x: 23, y: 0, z: -16 }; };
  return M;
}

const LAYS = ['A', 'B'].flatMap(a => ['A', 'B'].flatMap(b => ['A', 'B'].map(c => a + b + c)));
const SEEDED = Array.from({ length: 80 }, (_, i) => `${['AAA', 'BBB', 'ABA', 'BAB'][i % 4]}-${10000 + i * 997}`);
test('особняк, все расстановки и 80 сидов: блоки не накладываются, всё достижимо, старт свободен', () => {
  for (const lay of [...LAYS, ...SEEDED]){
    const L = buildMansion(lay), B = L.boxes, e = 1e-6;
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++)
      assert.ok([0, 1, 2].some(k => B[i].max[k] <= B[j].min[k] + e || B[j].max[k] <= B[i].min[k] + e), `${lay}: ${B[i].kind} ${B[i].min} и ${B[j].kind} ${B[j].min}`);
    const nav = buildNav(L), dist = fieldTo(nav, L.spawn.x, L.spawn.z);
    for (const p of [...L.points.filter(p => !['cage', 'secret'].includes(p.type)), ...L.spawns, L.keeperSpawn, ...L.patrolRoute]){
      const c = cellAt(nav, p.x, p.z), x = nav.x0 + c % nav.cols * 0.5, z = nav.z0 + Math.floor(c / nav.cols) * 0.5;
      assert.ok(c >= 0 && dist[c] >= 0 && Math.hypot(x - p.x, z - p.z) < 1.6, `${lay}: недостижимо ` + JSON.stringify(p));
    }
    for (const s of [...L.spawns, L.keeperSpawn, ...L.cageSpots]) for (const b of B) assert.ok(!playerHit(b, s.x, 0, s.z), `${lay}: место занято ${b.kind} ${s.x} ${s.z}`);
    const inCage = i => { const x = nav.x0 + i % nav.cols * 0.5, z = nav.z0 + Math.floor(i / nav.cols) * 0.5; return Math.abs(x - L.cage.x) < L.cage.half && Math.abs(z - L.cage.z) < L.cage.half; };
    const inside = i => { const x = nav.x0 + i % nav.cols * 0.5, z = nav.z0 + Math.floor(i / nav.cols) * 0.5; return z > -17.5 ? z < 17.5 : Math.abs(x) < 20; };
    let lost = 0, open = 0; for (let i = 0; i < nav.open.length; i++) if (nav.open[i] && !inCage(i) && inside(i)){ open++; if (dist[i] < 0) lost++; }
    assert.ok(lost / open < 0.015, `${lay}: закрытые карманы, ${lost} клеток`);
    assert.equal(JSON.stringify(buildMansion(lay).boxes.map(b => [b.min, b.max])), JSON.stringify(B.map(b => [b.min, b.max])), 'сид даёт один и тот же особняк');
  }
  const L = buildMansion(); assert.ok(isSafe(L, 0, 12) && isSafe(L, -17.5, 3.5) && !isSafe(L, 0, -7) && !isSafe(L, L.keeperSpawn.x, L.keeperSpawn.z));
});

test('золотая закладка: забраться можно только по ящикам, в обеих расстановках', () => {
  for (const lay of ['AAA', 'ABA']){
    game.level = buildMansion(lay); game.mode = 'party'; keys.clear(); input.frozen = false;
    const stack = game.level.boxes.find(b => b.kind === 'stack'), crate = game.level.boxes.find(b => b.kind === 'crate' && b.min[0] === stack.min[0]), mid = b => [(b.min[0] + b.max[0]) / 2, (b.min[2] + b.max[2]) / 2];
    const look = yaw => { view.yaw = player.facing = yaw; view.mode = 0; }, run = n => { for (let i = 0; i < n; i++) update(1 / 60, player.pos.clone(), new V3(0, 0, 1)); };
    const [cx, cz] = mid(crate), [sx, sz] = mid(stack);
    teleport({ x: sx + (lay === 'AAA' ? -1.4 : 1.4), y: 0, z: sz }); look(lay === 'AAA' ? Math.PI / 2 : -Math.PI / 2); run(5); assert.equal(probeParkour(Math.sin(view.yaw), Math.cos(view.yaw)), null, lay + ': с пола высоко');
    teleport({ x: cx, y: 0, z: cz - 1.3 }); look(0); run(5); input.jump = true; run(60); if (player.pos.y < 0.7){ teleport({ x: cx, y: 0.8, z: cz }); look(0); run(5); }
    teleport({ x: cx, y: 0.8, z: crate.max[2] - 0.45 }); look(0); run(5); input.jump = true; run(90);
    assert.ok(Math.abs(player.pos.y - 2.9) < 0.01, `${lay}: высота ${player.pos.y}`);
    const q = game.level.points.find(p => p.type === 'secret'); assert.ok(Math.hypot(player.pos.x - q.x, player.pos.z - q.z) < q.r, lay + ': закладка рядом');
  }
  game.mode = 'sandbox';
});

test('финиш: выходит каждый, партия ждёт последнего', () => {
  const M = table(); for (const id of ['a', 'b', 'c']) M.join(id); M.start(); assert.equal(M.left, 360);
  M.at('a', 'exit'); assert.equal(M.exit('a'), false, 'рано');
  for (const s of STATIONS) M.solve('a', s.id);
  M.at('a', 'exit'); assert.ok(M.exit('a')); assert.equal(M.exit('a'), false, 'дважды не выйти'); assert.equal(M.phase, 'play');
  M.go('a', 0, -7); M.keeper.pos = { x: 0.5, y: 0, z: -7 }; M.wait(6); assert.equal(M.p('a').stats.caught, 0, 'вышедшего не ловят'); assert.equal(M.throwBook('a', [0, 1.3, -7], [1, 0, 0]), false);
  M.catch('b'); assert.ok(M.p('b').cage); M.at('b', 'exit'); assert.equal(M.exit('b'), false, 'пленник выйти не может');
  M.at('c', 'exit'); assert.ok(M.exit('c')); assert.equal(M.phase, 'play'); M.wait(21); M.at('b', 'exit'); assert.ok(M.exit('b'));
  assert.equal(M.result.winner, 'students'); assert.deepEqual([M.result.out, M.result.of], [3, 3]);
});

test('финиш: часть группы, никто, боты не в счёт', () => {
  const end = (outs, bots) => { const M = table({ minutes: 1 }); M.join('a'); M.join('b'); for (let i = 0; i < bots; i++) M.join('x' + i, true); M.start(); for (const s of STATIONS) M.solve('a', s.id); for (const id of outs){ M.at(id, 'exit'); M.exit(id); } if (M.phase === 'play') M.wait(60.2); return M.result; };
  assert.equal(end([], 0).winner, 'keeper'); const p = end(['a'], 1); assert.equal(p.winner, 'partial'); assert.deepEqual([p.out, p.of], [1, 2]); assert.equal(end(['a', 'b'], 2).winner, 'students');
});

test('сердца: два касания терпим, третье — книга, после неё одно сердце', () => {
  const M = table(); M.join('a'); M.start(); const p = M.p('a'), k = M.keeper; assert.equal(p.hp, 3);
  const touch = () => { p.safeUntil = 0; M.go('a', 0.6, -7); k.pos = { x: 0, y: 0, z: -7 }; M.wait(0.05); };
  const w = p.warp; touch(); assert.equal(p.hp, 2); assert.equal(p.cage, null); assert.equal(p.warp, w, 'остаётся на месте'); assert.ok(M.isProtected(p)); M.wait(4.8); assert.equal(p.hp, 2, '5 секунд защиты');
  touch(); assert.equal(p.hp, 1); touch(); assert.ok(p.cage); k.pos = { x: 23, y: 0, z: -16 }; M.wait(20.2); assert.equal(p.cage, null); assert.equal(p.hp, 1);
});

test('зелья: одно право за секрет или трудную страницу, полная шкала не тратит', () => {
  const M = table(); M.join('a'); M.join('b'); M.start(); const a = M.p('a'), b = M.p('b');
  M.at('a', 'shop'); assert.equal(M.drink('a', 'heart'), false, 'права ещё нет');
  const q = M.level.points.find(o => o.id === 'secret'); M.go('a', q.x, q.z, 0); assert.equal(M.secret('a'), false, 'с пола не достать'); M.go('a', q.x, q.z, 2.9); assert.ok(M.secret('a')); assert.equal(a.boon, 1); assert.equal(b.boon, 0, 'право личное');
  M.at('a', 'riddle'); assert.equal(M.try('a', 'riddle', 'turn the key').res, 'no', 'второй награды нет');
  M.at('a', 'shop'); assert.equal(M.drink('a', 'heart'), false); assert.equal(M.drink('a', 'mana'), false); assert.equal(a.boon, 1, 'полные шкалы право не тратят');
  a.hp = 2; assert.ok(M.drink('a', 'heart')); assert.equal(a.hp, 3); a.hp = 1; assert.equal(M.drink('a', 'heart'), false, 'только одно зелье'); assert.equal(a.boon, 2);
  M.wait(0.1); const r = M.view().pl.find(p => p.id === 'b').rq; assert.equal(r.k, 'order'); assert.ok(r.o.includes('the')); M.at('b', 'riddle'); assert.equal(M.try('b', 'riddle', 'the zzz').res, 'wrong');
  assert.equal(M.try('b', 'riddle', b.riddle.word).res, 'ok'); b.charges = 1; M.at('b', 'shop'); assert.ok(M.drink('b', 'mana')); assert.equal(b.charges, 2);
  M.stop(); M.toLobby(true); M.start(); assert.equal(M.p('a').boon, 0); assert.equal(M.p('a').hp, 3);
});

test('расстановка мебели: меняется только в лобби и у всех одинакова', () => {
  const M = table(); M.join('a'); assert.ok(M.setOption('layout', 'BAB')); assert.equal(M.view().lay, 'BAB'); assert.equal(M.level.layout, 'BAB'); assert.equal(M.setOption('layout', 'XYZ'), false);
  M.start(); assert.equal(M.setOption('layout', 'AAA'), false); assert.equal(M.view().lay, 'BAB'); M.solve('a', 'cable'); assert.equal(M.solved(), 1);
});

test('ввод слова: регистр, пробелы, лишняя буква, подсказка, образец, torch', () => {
  const M = table(); M.join('a'); M.start();
  assert.equal(M.try('a', 'lock', 'key').res, 'no', 'далеко от книги'); M.at('a', 'lock');
  const w1 = M.try('a', 'lock', 'keey'); assert.equal(w1.res, 'wrong'); assert.ok(w1.hint); assert.equal(w1.len, 3); assert.equal(w1.sample, undefined);
  assert.equal(M.try('a', 'lock', 'ke').sample, 'key'); assert.equal(M.try('a', 'lock', '  KEY ').res, 'ok');
  M.at('a', 'panel'); assert.equal(M.try('a', 'panel', 'Torch').res, 'ok');
  assert.equal(M.stations[2].steps[1].kind, 'pick'); const right = M.stations[2].steps[1].answer;
  assert.equal(M.try('a', 'panel', (right + 1) % 3).res, 'wrong'); assert.equal(M.stations[2].done, 1, 'ошибка команды повторяет только второй шаг');
  const v = JSON.stringify(M.view()); assert.ok(!v.includes('"answer') && !v.includes('scissors'), 'ответы не уходят на телефоны');
});

test('одновременный ответ и повтор сообщения не удваивают прогресс', () => {
  const M = table(); M.join('a'); M.join('b'); M.start(); M.at('a', 'lock'); M.at('b', 'lock');
  assert.equal(M.answer('a', 'x', 'lock', 0, 'key').res, 'ok'); assert.equal(M.answer('a', 'x', 'lock', 0, 'key').res, 'ok');
  assert.equal(M.answer('b', 'y', 'lock', 0, 'key').res, 'late'); assert.equal(M.stations[0].done, 1);
});

test('при нуле побеждают часы', () => {
  const M = table({ minutes: 1 }); M.join('a'); M.start(); for (const s of STATIONS) M.solve('a', s.id); M.at('a', 'exit'); M.wait(60.2);
  assert.equal(M.result.winner, 'keeper'); assert.equal(M.exit('a'), false);
});

test('поимка: клетка, старые координаты, безопасные зоны, стены', () => {
  const M = table(); M.join('a'); M.start(); const p = M.p('a'), old = p.warp; M.catch('a');
  assert.ok(p.cage); assert.equal(p.warp, old + 1); assert.ok(Math.abs(p.pos.x - M.level.cage.x) < 1.6 && Math.abs(p.pos.z - M.level.cage.z) < 1.6);
  M.move('a', old, { x: 0.8, y: 0, z: -7 }, 0, 0); assert.ok(p.pos.z > 4, 'положение до переноса отбрасывается');
  assert.ok(M.view().pl[0].j.t > 19); M.wait(20.1); assert.equal(p.cage, null, 'через 20 секунд книга чихает'); assert.ok(M.isProtected(p));
  const caught = p.stats.caught; M.go('a', 0.6, -7); M.keeper.pos = { x: 0, y: 0, z: -7 }; M.wait(1); assert.equal(p.stats.caught, caught, 'защита 5 секунд');
  p.safeUntil = 0; M.keeper.pos = { x: -17.5, y: 0, z: 1.5 }; M.at('a', 'lock'); M.wait(0.1); assert.equal(p.stats.caught, caught, 'у книги безопасно');
  M.keeper.pos = { x: -9.9, y: 0, z: -11.4 }; M.go('a', -11.1, -11.4); M.wait(0.1); assert.equal(p.stats.caught, caught, 'сквозь стену нельзя');
});

test('освобождение: своё слово, товарищ, все в плену, без двойного выхода', () => {
  const M = table(); M.join('a'); M.join('b'); M.start(); M.catch('a');
  assert.equal(M.rescue('b'), false, 'далеко'); assert.equal(M.try('a', 'cage', 'zzz').res, 'wrong'); assert.equal(M.try('a', 'cage', M.p('a').cage.task.word).res, 'ok'); assert.equal(M.p('a').cage, null);
  M.catch('a'); M.at('b', 'cage'); const w = M.p('a').warp; assert.ok(M.rescue('b')); assert.equal(M.rescue('b'), false); assert.equal(M.p('a').warp, w + 1); assert.equal(M.p('b').stats.rescues, 1);
  assert.equal(M.try('a', 'cage', 'key').res, 'late', 'уже свободен');
  M.catch('a'); M.catch('b'); assert.equal(M.captives().length, 2); assert.equal(M.rescue('b'), false, 'пленник не спасает'); assert.equal(M.phase, 'play'); M.wait(21); assert.equal(M.captives().length, 0);
});

test('бросок: замедление, неуязвимость, перезарядка, стены, из зоны книги нельзя', () => {
  const M = table(); M.join('a'); M.join('b'); M.start(); const k = M.keeper, far = () => { M.go('a', 0, -8); k.pos = { x: 6, y: 0, z: -7 }; M.go('b', 0, -5.6); };
  const toss = id => { const p = M.p(id).pos; return M.throwBook(id, [p.x, 1.3, p.z], [k.pos.x - p.x, 0.5, k.pos.z - p.z]); };
  far(); assert.ok(toss('a')); assert.equal(toss('a'), false, 'перезарядка'); M.wait(0.5); assert.equal(M.fxOf(k), 'slow'); assert.equal(M.speedOf(k), 0.5); assert.equal(M.p('a').stats.hits, 1);
  far(); assert.ok(toss('b')); M.wait(1.2); assert.equal(M.fxOf(k), null); assert.ok(M.isImmune(k)); assert.equal(M.p('b').stats.hits, 0);
  far(); M.wait(2); assert.ok(toss('a')); M.wait(0.5); assert.equal(M.fxOf(k), null, 'неуязвим 4 секунды'); far(); M.wait(3.5); assert.ok(toss('b')); M.wait(0.5); assert.equal(M.fxOf(k), 'slow');
  M.go('a', -11.5, -14); k.pos = { x: -8, y: 0, z: -14.01 }; k.immuneUntil = 0; k.fx = null; M.level.doors.forEach(d => { d.box.active = true; }); assert.ok(toss('a')); M.wait(0.5); assert.equal(M.fxOf(k), null, 'дверь закрывает от броска');
  M.wait(3); M.at('a', 'lock'); assert.equal(toss('a'), false);
});

test('огонь: горящий касается Хранителя, и тот 3 секунды не ловит и не колдует', () => {
  const M = table(); M.join('a'); M.join('b'); M.start(); const p = M.p('a'), k = M.keeper; M.go('a', 0, 12);
  assert.equal(M.try('a', 'magic', 'constructor').res, 'wrong'); assert.equal(M.try('a', 'magic', 'Fire').res, 'ok'); assert.equal(p.charges, 2); assert.ok(M.cast('a')); assert.equal(p.charges, 1); assert.ok(M.isBurning(p));
  k.pos = { x: 0, y: 0, z: -7 }; p.safeUntil = 0; M.go('a', 0.8, -7); M.wait(0.05); assert.equal(M.fxOf(k), 'burn'); assert.equal(p.hp, 3, 'поджигатель не ранен'); assert.equal(M.speedOf(k), 0.5); assert.ok(!M.isBurning(p), 'огонь потрачен');
  M.go('b', -0.8, -7); M.p('b').safeUntil = 0; assert.equal(M.hush(k, 0), false); assert.equal(M.lockDoor(k), false); M.wait(2.8); assert.equal(p.hp, 3); assert.equal(M.p('b').hp, 3, 'горящий Хранитель не ловит');
  M.wait(0.4); assert.equal(M.fxOf(k), null); assert.equal(M.p('b').hp, 2, 'потом ловит снова'); assert.ok(M.isImmune(k));
  M.go('a', 0, 12); M.go('b', 3, 12); M.wait(6); M.go('a', 0, 12); const was = p.hp; assert.equal(M.try('a', 'magic', 'fire').res, 'ok'); assert.ok(M.cast('a')); M.wait(6.2); M.go('a', 0.8, -7); p.safeUntil = 0; M.wait(0.05); assert.equal(M.fxOf(k), null, 'через 6 секунд огонь гаснет'); assert.equal(p.hp, was - 1);
});

test('умения Хранителя: «Тс-с!» только вперёд, не сквозь стены и не в укрытии', () => {
  const M = table(); for (const id of ['a', 'b', 'c']) M.join(id); M.start(); const k = M.keeper; k.pos = { x: 0, y: 0, z: -5 };
  M.go('a', 1, -8.5); M.go('b', 0.5, -1); M.go('c', 0, 12);   // спереди, сзади, в зале
  assert.ok(M.hush(k, Math.PI)); assert.ok(M.isSlow(M.p('a'))); assert.ok(!M.isSlow(M.p('b'))); assert.ok(!M.isSlow(M.p('c'))); assert.equal(M.hush(k, 0), false, 'перезарядка');
  M.wait(1.7); assert.ok(!M.isSlow(M.p('a'))); M.go('a', 0, -11.8); k.pos = { x: 0, y: 0, z: -9 }; M.wait(6.5); M.go('a', 0, -11.8); assert.ok(M.hush(k, Math.PI)); assert.ok(!M.isSlow(M.p('a')), 'за закрытой дверью тихо');
  M.options.skills = false; M.wait(9); assert.equal(M.hush(k, 0), false);
});

test('умения Хранителя: запертая дверь держится 8 секунд, замороженный бессилен', () => {
  const M = table(); M.join('a'); M.start(); const k = M.keeper; k.pos = { x: 0, y: 0, z: -9 }; const d = M.level.doors.find(q => q.center.x === 0);
  d.state = 'open'; d.box.active = false; assert.ok(M.lockDoor(k)); assert.ok(d.locked); assert.equal(d.state, 'closed'); assert.equal(M.lockDoor(k), false, 'перезарядка');
  M.wait(7.8); assert.ok(d.locked); M.wait(0.4); assert.ok(!d.locked); M.wait(6.5); k.pos = { x: 0, y: 0, z: 1.5 }; assert.equal(M.lockDoor(k), null, 'рядом дверей нет');
  k.pos = { x: 0, y: 0, z: -9 }; k.fx = { kind: 'freeze', until: M.clock + 1 }; assert.equal(M.lockDoor(k), false); assert.equal(M.hush(k, 0), false);
});

test('магия: только в укрытии, два заряда, щит, мороз, ошибка и поимка не тратят', () => {
  const M = table(); M.join('a'); M.start(); const p = M.p('a'), k = M.keeper;
  M.go('a', 0, -9); assert.equal(M.try('a', 'magic', 'shield').res, 'no'); M.go('a', 0, 12);
  assert.equal(M.try('a', 'magic', 'sheild').res, 'wrong'); assert.equal(p.charges, 2); assert.equal(M.try('a', 'magic', 'Shield').res, 'ok'); assert.equal(M.try('a', 'magic', 'freeze').res, 'no', 'готово одно заклинание');
  M.catch('a'); assert.equal(p.spell, 'shield'); assert.equal(M.cast('a'), false); M.wait(26); assert.equal(p.charges, 2);
  p.hp = 1; M.go('a', 0.6, -7); p.safeUntil = 0; assert.ok(M.cast('a')); assert.equal(p.charges, 1); k.pos = { x: 0, y: 0, z: -7 }; const c = p.stats.caught; M.wait(2.8); assert.equal(p.stats.caught, c); M.wait(0.4); assert.equal(p.stats.caught, c + 1);
  M.wait(26); k.pos = { x: 6, y: 0, z: -7 }; M.go('a', 0, 12); assert.equal(M.try('a', 'magic', 'freeze').res, 'ok'); M.go('a', 0, -7.01); assert.ok(M.cast('a')); assert.equal(p.charges, 1);
  p.safeUntil = M.clock + 9; assert.ok(M.throwBook('a', [0, 1.3, -7], [6, 0.5, 0])); assert.equal(p.charges, 0); M.wait(0.5); assert.equal(M.fxOf(k), 'freeze'); assert.equal(M.speedOf(k), 0);
  p.safeUntil = 0; M.go('a', 5.4, -7); M.wait(0.3); assert.equal(p.cage, null, 'замороженный не ловит');
});

test('места: лимит, возврат после блокировки экрана, смена группы', () => {
  const M = table({ max: 3 }); for (const id of ['a', 'b', 'c']) assert.ok(M.join(id)); assert.equal(M.join('d'), null);
  M.start(); const slot = M.p('b').slot; M.solve('b', 'lock'); M.p('b').charges = 1;
  M.tick(RULES.awayAfter + 1); assert.ok(M.p('b').away); assert.equal(M.catchable(M.p('b')), false);
  const b = M.join('b'); assert.equal(b.slot, slot); assert.equal(b.away, false); assert.equal(b.charges, 1); assert.equal(M.solved(), 1);
  M.stop(); assert.equal(M.result.winner, 'stopped'); M.toLobby(true); assert.equal(M.players.size, 1);
  M.toLobby(false); assert.equal(M.players.size, 0); assert.ok(M.join('d')); assert.ok(M.start()); assert.equal(M.solved(), 0); assert.equal(M.round, 2); assert.equal(M.p('d').charges, 2);
});

test('настоящие наборы: любая книга проходится до конца при любом числе пар', () => {
  for (const set of ALL) for (let pairs = 1; pairs <= 4; pairs++) for (let seed = 1; seed <= 5; seed++){
    const M = createMatch({ sets: ALL, rnd: mulberry32(seed) }); M.setOption('set', set.id); M.setOption('pairs', pairs); M.join('a'); M.start(); let n = 0;
    for (const st of STATIONS){ const s = M.stations.find(q => q.id === st.id), q = M.level.points.find(o => o.id === st.id); M.move('a', M.players.get('a').warp, { x: q.x + 1, y: 0, z: q.z }, 0, 0);
      while (s.done < s.steps.length){ const t = s.steps[s.done]; assert.equal(M.answer('a', 'q' + ++n, st.id, s.done, t.kind === 'pick' ? t.answer : t.word).res, 'ok'); } }
    assert.ok(M.allSolved()); assert.ok(M.riddles.length > 0);
  }
});

test('две партии подряд ботами: без сбоев и без ручной очистки', () => {
  for (let seed = 1; seed <= 6; seed++){
    const rnd = mulberry32(seed), M = createMatch({ level: buildMansion(), sets: SETS, rnd }), bots = createBots(M, rnd);
    M.setDoor = id => { const d = M.level.doors[id]; d.state = 'open'; d.box.active = false; }; M.setOption('layout', LAYS[seed]);
    M.catchers = bots.patrols; M.options.patrols = 2; for (let i = 0; i < 4; i++) M.join('bot' + i, true);
    for (let round = 1; round <= 2; round++){
      assert.ok(M.start()); let t = 0; while (M.phase === 'play' && t < 400){ M.tick(0.05); bots.tick(0.05); t += 0.05; }
      assert.equal(M.phase, 'end'); assert.equal(M.result.winner, 'students', `seed ${seed}: ${JSON.stringify(M.result)}`); M.toLobby(true); assert.equal(M.players.size, 4);
    }
  }
});
