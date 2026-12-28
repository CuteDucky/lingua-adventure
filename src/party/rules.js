import { isSafe, STATIONS, buildMansion, layoutsOk } from '../mansion.js';
import { raycastIn, boxHit } from '../collision.js';
import { shuffle } from '../util.js';
import { makeTasks, pairsAvailable, cageTasks, orderTasks, normalize } from './content.js';

// Правила партии (docs/DESIGN.md). Работают только у ведущего: он решает, кто пойман, что отвечено и кто победил.
// Чистая логика: ни страницы, ни сети, ни часов — время приходит в tick(dt).
export const DEFAULTS = { minutes: 6, max: 4, pairs: 3, set: null, keeperSpeed: 0.95, patrols: 0, bots: 0, role: 'keeper', layout: 'AAA', hearts: 3, skills: true };
export const RULES = {
  maxHearts: 3, heartsBack: 1,                   // предел сердец и сколько даёт освобождение из книги
  protect: 5, tagR: 1.3, useSlack: 2, awayAfter: 4, dropAfter: 120,
  cage: 20,                                      // через столько секунд книга сама выбрасывает пленника
  reload: 3, throwV: 17, throwG: 7, hitR: 0.7,   // бросок книги
  slow: 1, freeze: 1.5, immune: 4,               // секунды: замедление, заморозка, неуязвимость после них
  charges: 2, shield: 3, fire: 6, burn: 3,       // магия: щит; сколько горит ученик; сколько горит тот, кого он коснулся
  hush: { reach: 7, cos: 0.77, slow: 1.6, wait: 8 },   // «Тс-с!» Хранителя: дальность, конус ~40°, замедление, перезарядка (с)
  lock: { reach: 5, last: 8, wait: 14 },               // чернильная печать на дверь
};
export const SPELLS = {
  shield: { pic: 'shield', hint: 'Щит: 3 секунды вас нельзя поймать' },
  freeze: { pic: 'snow', hint: 'Мороз: следующая книга остановит Хранителя' },
  fire: { pic: 'fire', hint: 'Огонь: коснитесь Хранителя, и он загорится' },
};
export const HEROES = [
  { name: 'Лиса', color: '#f2803a' }, { name: 'Сова', color: '#5aa9f0' }, { name: 'Ёж', color: '#6cc261' },
  { name: 'Кот', color: '#f26d9c' }, { name: 'Волк', color: '#c9ccd6' }, { name: 'Пчела', color: '#f5d13d' },
];
export const ACCESSORIES = ['без аксессуара', 'кепка', 'наушники'];
const freshStats = () => ({ words: 0, acts: 0, rescues: 0, hits: 0, caught: 0 });

export function createMatch({ level = buildMansion(), sets, rnd = Math.random, onEvent = () => {} }){
  const M = {
    sets, phase: 'lobby', round: 0, left: 0, clock: 0, result: null, shots: [],
    options: { ...DEFAULTS, set: sets[0]?.id ?? null }, stations: [], players: new Map(), catchers: [],
  };
  Object.defineProperty(M, 'level', { get: () => level });
  const ids = STATIONS.map(s => s.id), setOf = () => sets.find(s => s.id === M.options.set) ?? sets[0];
  const all = () => [...M.players.values()];
  const put = (p, s) => { p.warp++; p.pos = { x: s.x, y: s.y ?? 0, z: s.z }; p.f = s.yaw ?? 0; p.busy = false; };
  const toHall = p => put(p, level.spawns[p.slot % level.spawns.length]);
  const fresh = p => Object.assign(p, { stats: freshStats(), safeUntil: 0, last: null, cage: null, out: false, hp: M.options.hearts, boon: 0, riddle: null, slowUntil: 0, fireUntil: 0, charges: RULES.charges, spell: null, armed: false, reloadAt: 0, tries: {} });

  M.pairsMax = () => pairsAvailable(setOf(), ids);
  M.solved = () => M.stations.filter(s => s.done >= s.steps.length).length;
  M.allSolved = () => M.stations.length > 0 && M.solved() === M.stations.length;
  M.captives = () => all().filter(p => p.cage).sort((a, b) => a.cage.until - b.cage.until);

  // Место занимает тот, кто пришёл. Вернувшийся телефон получает своё место, шаги и заряды обратно.
  M.join = (id, bot = false) => {
    let p = M.players.get(id);
    if (p){ p.seen = M.clock; p.away = false; return p; }
    const used = new Set(all().map(q => q.slot)), slot = [...Array(M.options.max).keys()].find(s => !used.has(s));
    if (slot === undefined) return null;
    p = fresh({ id, slot, bot, ...HEROES[slot], warp: 0, pos: null, f: 0, flags: 0, seen: M.clock, away: false, busy: false, acc: 0 });
    toHall(p); M.players.set(id, p);
    if (M.phase === 'play') p.safeUntil = M.clock + RULES.protect;
    onEvent('join', { player: p });
    return p;
  };
  M.leave = id => { const p = M.players.get(id); if (p){ M.players.delete(id); onEvent('leave', { player: p }); } };

  M.setOption = (key, value) => {
    if (M.phase === 'play' && !['keeperSpeed', 'patrols'].includes(key)) return false;   // посреди партии меняем только силу погони
    if (key === 'layout'){ if (!layoutsOk(value)) return false; if (value !== level.layout){ level = buildMansion(value); onEvent('level', { level }); } }
    M.options[key] = value;
    if (key === 'set' || key === 'pairs') M.options.pairs = Math.max(1, Math.min(M.options.pairs, M.pairsMax()));
    if (key === 'max') for (const p of all()) if (p.slot >= value) M.leave(p.id);
    return true;
  };

  // Новый сид: другой хлам на чердаке и другой подвал. Работает, если сид уже есть в расстановке.
  M.reseed = (force = false) => { const [l, s] = M.options.layout.split('-'); if (s || force) M.setOption('layout', l + '-' + (10000 + Math.floor(rnd() * 90000))); };

  M.start = () => {
    if (M.phase === 'play' || !all().some(p => !p.away)) return false;
    const tasks = makeTasks(setOf(), ids, M.options.pairs, rnd);
    M.stations = ids.map((id, i) => ({ id, steps: tasks[i], done: 0, by: [] })); M.cagePool = cageTasks(setOf(), ids); M.riddles = orderTasks(setOf());
    M.round++; M.left = M.options.minutes * 60; M.result = null; M.phase = 'play'; M.shots = []; M.outOrder = [];
    for (const p of all()){ fresh(p); toHall(p); }
    for (const c of M.catchers){ c.fx = null; c.immuneUntil = 0; c.hushAt = c.lockAt = 0; }
    for (const d of level.doors) d.locked = false;
    onEvent('start', {});
    return true;
  };
  // Итог: 'students' — вышли все, 'partial' — часть, 'keeper' — никто. Боты в счёт не идут, если играют люди.
  const counted = () => { const people = all().filter(p => !p.bot); return people.length ? people : all(); };
  const finish = stopped => {
    const team = counted(), out = team.filter(p => p.out).length;
    M.phase = 'end'; M.result = { winner: stopped ? 'stopped' : out === team.length && out ? 'students' : out ? 'partial' : 'keeper', out, of: team.length, left: Math.max(0, M.left), solved: M.solved() }; M.shots = [];
    onEvent('end', M.result);
  };
  M.stop = () => { if (M.phase === 'play') finish(true); };
  // keep: true — те же игроки, false — освободить места для следующей группы
  M.toLobby = keep => {
    M.phase = 'lobby'; M.reseed(); M.stations = []; M.result = null; M.left = 0;
    for (const p of all()) if (!keep || p.away) M.leave(p.id); else { fresh(p); toHall(p); }
    onEvent('lobby', {});
  };

  // Положение присылает сам игрок; устаревшее (до переноса) отбрасываем по номеру переноса.
  M.move = (id, warp, pos, f, flags) => {
    const p = M.players.get(id); if (!p) return;
    p.seen = M.clock; p.away = false;
    if (warp !== p.warp) return;
    p.pos = pos; p.f = f; p.flags = flags; p.busy = !!(flags & 4);
  };
  const near = (p, id) => { const q = level.points.find(o => o.id === id); return !!q && Math.hypot(p.pos.x - q.x, p.pos.z - q.z) <= q.r + RULES.useSlack && (q.y === undefined || p.pos.y > q.y - 1); };

  function release(p, how, by){
    p.cage = null; p.hp = Math.max(p.hp, RULES.heartsBack); toHall(p); p.safeUntil = M.clock + RULES.protect;
    onEvent('free', { player: p, how, by });
  }

  // Ответ. where — книга, 'cage' (пленник) или 'magic'; value — номер варианта или написанное слово.
  // nonce — номер попытки: повтор из-за плохой связи не засчитывается дважды.
  M.answer = (id, nonce, where, step, value) => {
    const p = M.players.get(id); if (!p) return null;
    if (p.last?.nonce === nonce) return p.last;
    const reply = r => (p.last = { nonce, where, step, ...r });
    if (M.phase !== 'play') return reply({ res: 'no' });
    const wrong = (task, key) => {   // первая ошибка — подсказка и длина, со второй — образец
      const n = p.tries[key] = (p.tries[key] ?? 0) + 1; onEvent('wrong', { player: p });
      return reply({ res: 'wrong', hint: task.hint, value, len: task.kind === 'type' ? task.word.length : undefined, sample: task.kind === 'type' && n >= 2 ? task.word : undefined });
    };
    const typed = task => task.answers.includes(normalize(value));

    if (where === 'cage'){
      if (!p.cage) return reply({ res: 'late' });
      if (!typed(p.cage.task)) return wrong(p.cage.task, 'cage' + p.warp);
      p.stats.words++; const r = reply({ res: 'ok', word: p.cage.task.word }); release(p, 'word'); return r;
    }
    if (p.cage || p.out) return reply({ res: 'no' });
    if (where === 'riddle'){
      if (p.boon || !p.riddle || !near(p, 'riddle')) return reply({ res: 'no' });
      if (!typed(p.riddle)){ onEvent('wrong', { player: p }); return reply({ res: 'wrong', hint: p.riddle.hint }); }
      const r = reply({ res: 'ok', word: p.riddle.word }); earn(p, 'riddle'); return r;
    }
    if (where === 'magic'){
      if (p.spell || p.charges <= 0 || !isSafe(level, p.pos.x, p.pos.z)) return reply({ res: 'no' });
      const w = normalize(value);
      if (!SPELLS.hasOwnProperty(w)){ const n = p.tries.magic = (p.tries.magic ?? 0) + 1; return reply({ res: 'wrong', hint: 'Щит — 6 букв, мороз — 6, огонь — 4.', sample: n >= 2 ? 'shield, freeze, fire' : undefined }); }
      p.spell = w; onEvent('ready', { player: p }); return reply({ res: 'ok', word: w });
    }
    const s = M.stations.find(q => q.id === where);
    if (!s || !near(p, where)) return reply({ res: 'no' });
    if (step !== s.done) return reply({ res: 'late' });
    const task = s.steps[step];
    if (task.kind === 'pick' ? value !== task.answer : !typed(task)) return wrong(task, where + step);
    s.done++; s.by.push(p.slot); p.stats[task.kind === 'pick' ? 'acts' : 'words']++;
    const solved = s.done >= s.steps.length;
    onEvent(solved ? 'solved' : 'step', { player: p, station: s });
    if (solved && M.allSolved()) onEvent('allsolved', {});
    return reply({ res: 'ok', word: task.word, solved });
  };

  // Право на зелье: за золотую закладку или за трудную страницу, одно на ученика за раунд
  function earn(p, how){ p.boon = 1; onEvent('boon', { player: p, how }); }
  M.secret = id => { const p = M.players.get(id); if (!p || p.cage || p.out || p.boon || M.phase !== 'play' || !near(p, 'secret')) return false; earn(p, 'secret'); return true; };
  // Зелье: 'heart' или 'mana'. Полная шкала право не тратит, повторное нажатие тоже.
  M.drink = (id, kind) => {
    const p = M.players.get(id); if (!p || p.cage || p.out || p.boon !== 1 || M.phase !== 'play' || !near(p, 'shop')) return false;
    if (kind === 'heart' && p.hp < RULES.maxHearts) p.hp++; else if (kind === 'mana' && p.charges < RULES.charges) p.charges++; else return false;
    p.boon = 2; onEvent('drink', { player: p, kind }); return true;
  };
  // Спасение: удержание «Спасти» отсчитывает сам игрок. Выходит тот, кто ждёт дольше, если не выбран другой.
  M.rescue = (id, slot) => {
    const p = M.players.get(id), wait = M.captives(), who = wait.find(q => q.slot === slot) ?? wait[0];
    if (!p || p.cage || p.out || !who || M.phase !== 'play' || !near(p, 'cage')) return false;
    p.stats.rescues++; release(who, 'friend', p); return true;
  };
  // Выходит каждый сам. Партия кончается, когда вышли все или пробили часы.
  M.exit = id => {
    const p = M.players.get(id);
    if (!p || p.cage || p.out || M.phase !== 'play' || M.left <= 0 || !M.allSolved() || !near(p, 'exit')) return false;
    p.out = true; M.outOrder.push(p.slot); onEvent('out', { player: p });
    if (counted().every(q => q.out)) finish();
    return true;
  };

  // Магия: щит и огонь действуют сразу, мороз заряжает следующий бросок
  M.cast = id => {
    const p = M.players.get(id); if (!p || p.cage || p.out || M.phase !== 'play' || !p.spell || p.armed) return false;
    if (p.spell === 'shield'){ p.safeUntil = Math.max(p.safeUntil, M.clock + RULES.shield); p.charges--; p.spell = null; onEvent('cast', { player: p, spell: 'shield' }); }
    else if (p.spell === 'fire'){ p.fireUntil = M.clock + RULES.fire; p.charges--; p.spell = null; onEvent('cast', { player: p, spell: 'fire' }); }
    else { p.armed = true; onEvent('cast', { player: p, spell: 'freeze' }); }
    return true;
  };
  const atBook = pos => level.safe.circles.some(q => Math.hypot(pos.x - q.x, pos.z - q.z) < q.r);
  M.throwBook = (id, o, dir) => {
    const p = M.players.get(id), len = Math.hypot(...dir);
    if (!p || p.cage || p.out || M.phase !== 'play' || M.clock < p.reloadAt - 0.35 || len < 0.01 || atBook(p.pos)) return false;
    if (Math.hypot(o[0] - p.pos.x, o[2] - p.pos.z) > 3) return false;
    const vel = dir.map(v => v / len * RULES.throwV), ice = p.armed;
    p.reloadAt = M.clock + RULES.reload;
    if (ice){ p.armed = false; p.spell = null; p.charges--; }
    M.shots.push({ by: p, pos: o.slice(), vel, ice, life: 2 }); onEvent('throw', { player: p, o, v: vel, ice });
    return true;
  };
  function stepShots(dt){
    for (let i = M.shots.length - 1; i >= 0; i--){
      const s = M.shots[i], n = Math.ceil(dt / 0.01), h = dt / n; let gone = (s.life -= dt) <= 0;
      for (let k = 0; k < n && !gone; k++){
        s.vel[1] -= RULES.throwG * h; for (let a = 0; a < 3; a++) s.pos[a] += s.vel[a] * h;
        const [x, y, z] = s.pos, r = 0.1;
        if (y < 0.05 || level.boxes.some(b => !b.see && boxHit(b, x - r, y - r, z - r, x + r, y + r, z + r))) gone = true;
        else for (const c of M.catchers) if (Math.hypot(x - c.pos.x, z - c.pos.z) < RULES.hitR && y > c.pos.y && y < c.pos.y + 2.2 && !atBook(c.pos)){ hit(c, s); gone = true; break; }
      }
      if (gone) M.shots.splice(i, 1);
    }
  }
  function hit(c, s){
    const immune = M.clock < (c.immuneUntil ?? 0);
    if (!immune){
      c.fx = { kind: s.ice ? 'freeze' : 'slow', until: M.clock + (s.ice ? RULES.freeze : RULES.slow) }; c.immuneUntil = c.fx.until + RULES.immune;
      s.by.stats.hits++;
    }
    onEvent('hit', { player: s.by, target: c, ice: s.ice, immune, at: s.pos });
  }
  M.fxOf = c => c.fx && M.clock < c.fx.until ? c.fx.kind : null;
  M.speedOf = c => ({ slow: 0.5, burn: 0.5, freeze: 0 }[M.fxOf(c)] ?? 1);
  M.isImmune = c => !M.fxOf(c) && M.clock < (c.immuneUntil ?? 0);

  // ---------- умения Хранителя: k — его запись в catchers, f — куда смотрит
  M.closeDoor = d => { d.state = 'closed'; d.box.active = true; d.target = 0; };
  const able = k => M.phase === 'play' && M.options.skills && !M.fxOf(k);
  // «Тс-с!»: ученики перед ним шикнуты и бегут вдвое медленнее. Стены, укрытия и защита спасают.
  M.hush = (k, f) => {
    if (!able(k) || M.clock < (k.hushAt ?? 0)) return false;
    k.hushAt = M.clock + RULES.hush.wait; const hit = [];
    for (const p of all()){
      const dx = p.pos.x - k.pos.x, dz = p.pos.z - k.pos.z, d = Math.hypot(dx, dz) || 0.01;
      if (!M.catchable(p) || d > RULES.hush.reach || (d > 1 && (dx * Math.sin(f) + dz * Math.cos(f)) / d < RULES.hush.cos)) continue;
      if (raycastIn(level, { x: k.pos.x, y: k.pos.y + 1, z: k.pos.z }, { x: dx / d, y: 0, z: dz / d }, d) < d - 0.01) continue;
      p.slowUntil = M.clock + RULES.hush.slow; hit.push(p.slot);
    }
    onEvent('hush', { at: k.pos, f, hit }); return true;
  };
  // Запирает ближайшую дверь: рукой ученик её не откроет, но рывком выбьет
  M.lockDoor = k => {
    if (!able(k) || M.clock < (k.lockAt ?? 0)) return false;
    const d = level.doors.filter(q => q.state !== 'broken' && !q.locked).map(q => ({ q, r: Math.hypot(q.center.x - k.pos.x, q.center.z - k.pos.z) })).filter(o => o.r < RULES.lock.reach).sort((a, b) => a.r - b.r)[0]?.q;
    if (!d) return null;
    k.lockAt = M.clock + RULES.lock.wait; M.closeDoor(d); d.locked = true; d.lockUntil = M.clock + RULES.lock.last;
    onEvent('lock', { door: d }); return true;
  };
  M.isSlow = p => M.clock < p.slowUntil;

  M.isBurning = p => M.clock < p.fireUntil;
  // Горящий ученик сам коснулся преследователя: тот 3 секунды еле идёт, не ловит и не колдует
  function ignite(){
    for (const p of M.players.values()) if (M.isBurning(p) && !p.cage && !p.out && !p.away) for (const c of M.catchers){
      const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      if (d > RULES.tagR + 0.3 || Math.abs(p.pos.y - c.pos.y) > 1.7 || M.fxOf(c) || M.isImmune(c)) continue;
      if (d > 0.05 && raycastIn(level, { x: c.pos.x, y: c.pos.y + 1, z: c.pos.z }, { x: dx / d, y: 0, z: dz / d }, d) < d - 0.01) continue;
      c.fx = { kind: 'burn', until: M.clock + RULES.burn }; c.immuneUntil = c.fx.until + RULES.immune; p.fireUntil = 0; p.stats.hits++;
      onEvent('burn', { player: p, target: c }); break;
    }
  }

  M.isProtected = p => M.clock < p.safeUntil;
  // Можно ли поймать: на свободе, не в безопасной зоне, без защиты, на связи
  M.catchable = p => M.phase === 'play' && !p.away && !p.cage && !p.out && !M.isProtected(p) && !isSafe(level, p.pos.x, p.pos.z);

  M.tick = dt => {
    M.clock += dt;
    if (M.phase === 'play') for (const p of all()) if (!p.riddle) p.riddle = pickRiddle();
    for (const p of all()) if (!p.bot){
      const idle = M.clock - p.seen;
      if (idle > RULES.dropAfter) M.leave(p.id);
      else if (idle > RULES.awayAfter && !p.away){ p.away = true; onEvent('away', { player: p }); }
    }
    if (M.phase !== 'play') return;
    M.left -= dt;
    if (M.left <= 0){ M.left = 0; finish(); return; }   // при нуле решают часы
    for (const p of M.captives()) if (M.clock >= p.cage.until) release(p, 'time');
    for (const d of level.doors) if (d.locked && (d.state !== 'closed' || M.clock >= d.lockUntil)) d.locked = false;
    stepShots(dt);
    ignite();
    for (const c of M.catchers) if (!['freeze', 'burn'].includes(M.fxOf(c))) for (const p of M.players.values()){
      if (!M.catchable(p)) continue;
      const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      if (d > RULES.tagR || Math.abs(p.pos.y - c.pos.y) > 1.7) continue;
      if (d > 0.05 && raycastIn(level, { x: c.pos.x, y: c.pos.y + 1, z: c.pos.z }, { x: dx / d, y: 0, z: dz / d }, d) < d - 0.01) continue;   // не сквозь стену
      p.safeUntil = M.clock + RULES.protect;
      if (--p.hp > 0){ onEvent('hurt', { player: p, by: c }); continue; }   // касание снимает сердце, а в книгу попадает тот, у кого они кончились
      const pool = M.cagePool.filter(t => t.word !== p.lastCage), task = (pool.length ? pool : M.cagePool)[Math.floor(rnd() * (pool.length || M.cagePool.length))];
      p.stats.caught++; p.lastCage = task.word; p.cage = { until: M.clock + RULES.cage, task };
      const o = level.cageSpots[p.slot % level.cageSpots.length]; put(p, { x: o.x, z: o.z, yaw: 0 });
      onEvent('caught', { player: p, by: c });
    }
  };

  function pickRiddle(){ const t = M.riddles?.[Math.floor(rnd() * M.riddles.length)]; return t ? { ...t, options: shuffle(t.word.toLowerCase().split(' '), rnd) } : null; }

  // Что видят все: без правильных ответов
  const ask = t => ({ k: t.kind, p: t.prompt, pic: t.pic, o: t.options, sp: t.kind === 'type' && /[ '-]/.test(t.word) ? 1 : undefined });
  M.view = () => ({
    ph: M.phase, rd: M.round, max: M.options.max, mins: M.options.minutes, l: +M.left.toFixed(1), res: M.result, lay: level.layout,
    st: M.stations.map(s => ({ id: s.id, n: s.steps.length, d: s.done, got: s.steps.slice(0, s.done).map(t => t.word), q: s.done < s.steps.length ? ask(s.steps[s.done]) : null })),
    pl: all().map(p => ({ id: p.id, s: p.slot, a: p.away ? 1 : 0, b: p.bot ? 1 : 0, ...p.stats, ac: p.acc, h: p.hp, o: p.out ? 1 : 0, bn: p.boon, rq: M.phase === 'play' && !p.boon && p.riddle ? { k: 'order', p: p.riddle.prompt, o: p.riddle.options } : null, c: p.charges, m: p.armed ? 'armed' : p.spell,
      j: p.cage ? { ...ask(p.cage.task), t: +(p.cage.until - M.clock).toFixed(1) } : null })),
  });
  return M;
}
