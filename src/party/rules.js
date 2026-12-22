import { isSafe, STATIONS } from '../mansion.js';
import { raycastIn } from '../collision.js';
import { makeTasks, pairsAvailable } from './content.js';

// Правила партии. Работают только у ведущего: он решает, кто пойман, что отвечено и кто победил.
// Чистая логика: ни страницы, ни сети, ни часов — время приходит в tick(dt).
export const DEFAULTS = { minutes: 6, max: 4, pairs: 1, set: null, keeperSpeed: 0.95, patrols: 0, bots: 0, role: 'keeper' };
export const RULES = { protect: 5, tagR: 1.3, useSlack: 2, awayAfter: 4, dropAfter: 120 };
export const HEROES = [
  { name: 'Лиса', color: '#f2803a' }, { name: 'Сова', color: '#5aa9f0' }, { name: 'Ёж', color: '#6cc261' },
  { name: 'Кот', color: '#f26d9c' }, { name: 'Волк', color: '#c9ccd6' }, { name: 'Пчела', color: '#f5d13d' },
];

export function createMatch({ level, sets, rnd = Math.random, onEvent = () => {} }){
  const M = {
    level, sets, phase: 'lobby', round: 0, left: 0, clock: 0, result: null,
    options: { ...DEFAULTS, set: sets[0]?.id ?? null }, stations: [], players: new Map(), catchers: [],
  };
  const setOf = () => sets.find(s => s.id === M.options.set) ?? sets[0];
  const spawnOf = p => level.spawns[p.slot % level.spawns.length];
  const send = p => { const s = spawnOf(p); p.warp++; p.pos = { x: s.x, y: s.y, z: s.z }; p.f = s.yaw; p.busy = false; };

  M.pairsMax = () => pairsAvailable(setOf(), STATIONS.map(s => s.id));
  M.solved = () => M.stations.filter(s => s.done >= s.steps.length).length;
  M.allSolved = () => M.stations.length > 0 && M.solved() === M.stations.length;

  // Место занимает тот, кто пришёл. Вернувшийся телефон получает своё место обратно.
  M.join = (id, bot = false) => {
    let p = M.players.get(id);
    if (p){ p.seen = M.clock; p.away = false; return p; }
    const used = new Set([...M.players.values()].map(q => q.slot));
    const slot = [...Array(M.options.max).keys()].find(s => !used.has(s));
    if (slot === undefined) return null;
    p = { id, slot, bot, ...HEROES[slot], warp: 0, pos: null, f: 0, flags: 0, seen: M.clock, away: false, busy: false, safeUntil: 0, last: null,
      stats: { steps: 0, caught: 0, wrong: 0 } };
    send(p); M.players.set(id, p);
    if (M.phase === 'play') p.safeUntil = M.clock + RULES.protect;
    onEvent('join', { player: p });
    return p;
  };
  M.leave = id => { const p = M.players.get(id); if (p){ M.players.delete(id); onEvent('leave', { player: p }); } };

  M.setOption = (key, value) => {
    if (M.phase === 'play' && !['keeperSpeed', 'patrols'].includes(key)) return false;   // посреди партии меняем только силу погони
    M.options[key] = value;
    if (key === 'set' || key === 'pairs') M.options.pairs = Math.max(1, Math.min(M.options.pairs, M.pairsMax()));
    if (key === 'max') for (const p of [...M.players.values()]) if (p.slot >= value) M.leave(p.id);
    return true;
  };

  M.start = () => {
    if (M.phase === 'play' || ![...M.players.values()].some(p => !p.away)) return false;
    const tasks = makeTasks(setOf(), STATIONS.map(s => s.id), M.options.pairs, rnd);
    M.stations = STATIONS.map((s, i) => ({ id: s.id, steps: tasks[i], done: 0, by: [] }));
    M.round++; M.left = M.options.minutes * 60; M.result = null; M.phase = 'play';
    for (const p of M.players.values()){ p.stats = { steps: 0, caught: 0, wrong: 0 }; p.safeUntil = 0; p.last = null; send(p); }
    onEvent('start', {});
    return true;
  };
  const finish = winner => {
    M.phase = 'end'; M.result = { winner, left: Math.max(0, M.left), solved: M.solved() };
    onEvent('end', M.result);
  };
  M.stop = () => { if (M.phase === 'play') finish('stopped'); };
  // keep: true — те же игроки, false — освободить места для следующей группы
  M.toLobby = keep => {
    M.phase = 'lobby'; M.stations = []; M.result = null; M.left = 0;
    for (const p of [...M.players.values()]) if (!keep || p.away) M.leave(p.id); else send(p);
    onEvent('lobby', {});
  };

  // Положение присылает сам игрок; устаревшее (до переноса в зал) отбрасываем по номеру переноса.
  M.move = (id, warp, pos, f, flags) => {
    const p = M.players.get(id); if (!p) return;
    p.seen = M.clock; p.away = false;
    if (warp !== p.warp) return;
    p.pos = pos; p.f = f; p.flags = flags; p.busy = !!(flags & 4);
  };

  const near = (p, id) => { const q = level.points.find(o => o.id === id); return q && Math.hypot(p.pos.x - q.x, p.pos.z - q.z) <= q.r + RULES.useSlack; };

  // Ответ на шаг. nonce — номер попытки: повтор из-за плохой связи не засчитывается дважды.
  M.answer = (id, nonce, stationId, step, option) => {
    const p = M.players.get(id), s = M.stations.find(q => q.id === stationId);
    if (!p) return null;
    if (p.last?.nonce === nonce) return p.last;
    const reply = r => (p.last = { nonce, station: stationId, step, option, ...r });
    if (M.phase !== 'play' || !s || !near(p, stationId)) return reply({ res: 'no' });
    if (step !== s.done) return reply({ res: 'late' });
    const task = s.steps[step];
    if (option !== task.answer){ p.stats.wrong++; onEvent('wrong', { player: p, station: s }); return reply({ res: 'wrong', hint: task.hint }); }
    s.done++; s.by.push(p.slot); p.stats.steps++;
    const solved = s.done >= s.steps.length;
    onEvent(solved ? 'solved' : 'step', { player: p, station: s });
    if (solved && M.allSolved()) onEvent('allsolved', {});
    return reply({ res: 'ok', solved });
  };

  M.exit = id => {
    const p = M.players.get(id);
    if (!p || M.phase !== 'play' || M.left <= 0 || !M.allSolved() || !near(p, 'exit')) return false;
    M.escapedBy = p.slot; finish('students'); return true;
  };

  M.isProtected = p => M.clock < p.safeUntil;
  // Можно ли поймать: не в безопасной зоне, без защиты, на связи
  M.catchable = p => M.phase === 'play' && !p.away && !M.isProtected(p) && !isSafe(level, p.pos.x, p.pos.z);

  M.tick = dt => {
    M.clock += dt;
    for (const p of [...M.players.values()]) if (!p.bot){
      const idle = M.clock - p.seen;
      if (idle > RULES.dropAfter) M.leave(p.id);
      else if (idle > RULES.awayAfter && !p.away){ p.away = true; onEvent('away', { player: p }); }
    }
    if (M.phase !== 'play') return;
    M.left -= dt;
    if (M.left <= 0){ M.left = 0; finish('keeper'); return; }   // при нуле решают часы
    for (const c of M.catchers) for (const p of M.players.values()){
      if (!M.catchable(p)) continue;
      const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      if (d > RULES.tagR || Math.abs(p.pos.y - c.pos.y) > 1.7) continue;
      if (d > 0.05 && raycastIn(level, { x: c.pos.x, y: c.pos.y + 1, z: c.pos.z }, { x: dx / d, y: 0, z: dz / d }, d) < d - 0.01) continue;   // не сквозь стену
      p.stats.caught++; send(p); p.safeUntil = M.clock + RULES.protect;
      onEvent('caught', { player: p, by: c });
    }
  };

  // Что видят все: без ответов на вопросы
  M.view = () => ({
    ph: M.phase, rd: M.round, max: M.options.max, mins: M.options.minutes, l: +M.left.toFixed(1), res: M.result, esc: M.escapedBy ?? null,
    st: M.stations.map(s => ({ id: s.id, n: s.steps.length, d: s.done, got: s.steps.slice(0, s.done).map(t => t.options[t.answer]),
      q: s.done < s.steps.length ? { p: s.steps[s.done].prompt, o: s.steps[s.done].options } : null })),
    pl: [...M.players.values()].map(p => ({ id: p.id, s: p.slot, a: p.away ? 1 : 0, b: p.bot ? 1 : 0, ...p.stats })),
  });
  return M;
}
