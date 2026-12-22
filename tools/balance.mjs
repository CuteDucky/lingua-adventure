// Оценка баланса: сотни партий ботами. node tools/balance.mjs [партий] [во сколько раз медленнее думают] [сердец]
// Ученики-боты: чтение 4–8 с, ввод слова ещё 5–12 с, 25% ошибок. Множитель «медленнее» — для новичков на телефоне. «Ведущий» — упорный преследователь.
import '../tests/setup.mjs';
import { readFileSync } from 'node:fs';
import { buildMansion } from '../src/mansion.js';
import { createMatch } from '../src/party/rules.js';
import { createBots, PATROL, PUPIL } from '../src/party/bots.js';
import { mulberry32 } from '../src/util.js';

const read = p => JSON.parse(readFileSync(new URL('../content/' + p, import.meta.url)));
const base = read('party.json').sets.map(s => ({ ...s, packs: s.packs.map(p => read(p + '.json')) }));
// Для расчёта с большим числом связок размножаем вопросы
const sets = base.map(s => ({ ...s, packs: s.packs.map(p => ({ ...p, questions: Array.from({ length: 6 }, () => p.questions).flat() })) }));
const RUNS = +(process.argv[2] ?? 60), SLOW = +(process.argv[3] ?? 1), HEARTS = +(process.argv[4] ?? 3);
for (const k of ['read', 'readMore', 'type', 'typeMore']) PUPIL[k] *= SLOW; PUPIL.speed /= Math.sqrt(SLOW);

function play(seed, { pupils, pairs, patrols, chase }){
  const rnd = mulberry32(seed), M = createMatch({ level: buildMansion(), sets, rnd }), bots = createBots(M, rnd);
  M.setDoor = id => { const d = M.level.doors[id]; d.state = 'open'; d.box.active = false; };
  Object.assign(M.options, { pairs, patrols, minutes: 15, hearts: HEARTS }); M.catchers = bots.patrols;
  for (let i = 0; i < pupils; i++) M.join('b' + i, true);
  M.start(); let t = 0, caught = 0;
  while (M.phase === 'play' && t < 900){ for (const b of bots.patrols) b.boost = chase; M.tick(0.1); bots.tick(0.1); t += 0.1; }
  for (const p of M.players.values()) caught += p.stats.caught;
  return { t, caught };
}
const fmt = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
console.log(`Время побега (медиана / медленные 10%), поимок за партию; ${RUNS} партий. Патруль ${PATROL.walk}/${PATROL.chase} м/с`);
for (const pupils of [3, 4]) for (const pairs of [1, 2, 3, 4]) for (const [name, o] of [['без погони', { patrols: 0, chase: 1 }], ['1 патруль', { patrols: 1, chase: 1 }], ['ведущий + патруль', { patrols: 2, chase: 1.2 }]]){
  const r = Array.from({ length: RUNS }, (_, i) => play(i + 1, { pupils, pairs, ...o })).sort((a, b) => a.t - b.t);
  console.log(`${pupils} уч. · связок на книгу ${pairs} · ${name.padEnd(18)} ${fmt(r[RUNS >> 1].t)} / ${fmt(r[Math.floor(RUNS * 0.9)].t)} · ${(r.reduce((s, x) => s + x.caught, 0) / RUNS).toFixed(1)}`);
}
