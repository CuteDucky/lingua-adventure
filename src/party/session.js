import { game, player, view as cam, input, actors, keys } from '../state.js';
import { emit, on } from '../events.js';
import { V3 } from '../three.js';
import { buildMansion, STATIONS } from '../mansion.js';
import { useLevel } from '../simulation.js';
import { teleport } from '../player.js';
import { applyDoor } from '../doors.js';
import { HostLink, ClientLink, PROTO, newId } from '../net/link.js';
import { startTicker } from '../net/ticker.js';
import { createMatch, HEROES, RULES } from './rules.js';
import { spawnBody, clearBodies } from '../bodies.js';
import { createBots } from './bots.js';
import { loadSets } from './content.js';

// Партия на этом устройстве. role: 'host' — ведущий, 'client' — телефон ученика, 'solo' — одно устройство.
export const party = { role: null, view: null, me: null, link: null, match: null, code: null, joinUrl: null, full: false, old: false, replaced: false, online: 0, buses: 0, urls: null, seen: 0, win: false };
// Флаги в снимке: игрок — защита, отошёл, читает, в клетке, мороз наготове; преследователь — замедлен, заморожен, неуязвим
const FLAG = { shield: 1, away: 2, reading: 4, caged: 8, armed: 16, out: 32, slow: 64 }, FX = { slow: 1, freeze: 2, immune: 4, burn: 8 };
const DELAY = 130, SEND = 66;   // мс: сглаживание чужих движений и частота отправки
let stop = [], warp = -1, nonce = 0, waiting = null, hold = {}, lastSend = 0, lastPos = '', dirty = true;

const r2 = v => Math.round(v * 100) / 100;
export const myself = () => party.view?.pl.find(p => p.id === party.me) ?? null;
export const mySlot = () => party.view?.pl.find(p => p.id === party.me)?.s ?? null;
export const heroOf = slot => HEROES[slot] ?? { name: '?', color: '#ffffff' };

// ---------- общее: показать состояние партии на карте
function applyView(v){
  const was = party.view; party.view = v;
  if (v.lay && v.lay !== game.level.layout){ useLevel(buildMansion(v.lay)); warp = -1; }   // ведущий переставил мебель
  const solved = v.st.length > 0 && v.st.every(s => s.d >= s.n), play = v.ph === 'play';
  const me = v.pl.find(p => p.id === party.me), active = play && !!me && !me.j && !me.o, held = v.pl.filter(p => p.j);
  for (const q of game.level.points){
    if (party.role === 'host'){ Object.assign(q, { off: true, open: solved, solved: v.st.some(x => x.id === q.id && x.d >= x.n), show: play }); q.beacon = play && (q.type === 'book' ? !q.solved : q.type === 'exit' && solved); continue; }   // Хранитель книг не открывает, но видит, где они
    if (q.type === 'cage'){ const free = !!me && !me.j; Object.assign(q, { off: !play || !me || me.o === 1 || (free && !held.length), hold: free ? 2 : 0, label: free ? 'Спасти' : 'Написать слово', beacon: play && free && held.length > 0 }); continue; }
    if (q.type === 'secret' || q.type === 'riddle'){ q.off = !active || me.bn > 0; q.show = play && !(me?.bn > 0); continue; }
    if (q.type === 'shop'){ q.off = !active || me.bn !== 1; q.beacon = !q.off; continue; }
    if (q.type === 'exit') Object.assign(q, { open: solved, beacon: solved && play && !me?.o, label: solved ? 'Выйти' : 'Выход закрыт' });
    else { const s = v.st.find(x => x.id === q.id); q.solved = !!s && s.d >= s.n; q.beacon = play && !q.solved; q.label = q.solved ? 'Книга готова' : 'Книга'; }
    q.off = !play || !!me?.j || !!me?.o;
  }
  if (!was || was.rd !== v.rd) for (const d of game.level.doors){ applyDoor(d, 'closed', 0); d.locked = false; }
  emit('party:view', { view: v, was });
}
function setClock(left){ party.left = left; game.level.clock = left / 60; }

function track(id, look, x, y, z, f, flags = 0){
  let a = actors.get(id);
  if (!a || a.kind !== look.kind || a.color !== look.color) actors.set(id, a = { ...look, pos: { x, y, z }, f, trail: [] });
  a.acc = look.acc;
  if (look.kind === 'student'){ a.shield = !!(flags & FLAG.shield); a.ghost = !!(flags & FLAG.away); a.reading = !!(flags & FLAG.reading); a.hidden = !!(flags & FLAG.out); a.fire = !!(flags & 128); } else { a.frozen = !!(flags & FX.freeze); a.immune = !!(flags & FX.immune); a.slow = !!(flags & FX.slow); a.fire = !!(flags & FX.burn); }
  const last = a.trail[a.trail.length - 1], now = performance.now();
  if (last && Math.hypot(last.x - x, last.z - z) > 4) a.trail = [];   // перенос в зал — без проезда через стены
  a.trail.push({ t: now, x, y, z, f }); if (a.trail.length > 12) a.trail.shift();
}
// Чужие фигуры рисуем с небольшим отставанием, зато без рывков
let sparkAt = 0;
function sparks(){   // искры над горящими
  const t = performance.now(); if (t < sparkAt) return; sparkAt = t + 70;
  const at = p => spawnBody([p.x + (Math.random() - 0.5) * 0.7, p.y + 0.5 + Math.random(), p.z + (Math.random() - 0.5) * 0.7], [0, 1.5 + Math.random() * 1.5, 0], [0.07, 0.07, 0.07], 'ember', 0.5, -2);
  if (player.fire && !player.look.hidden) at(player.pos);
  for (const a of actors.values()) if (a.fire && !a.hidden) at(a.pos);
}
export function stepActors(){
  sparks();
  const now = performance.now() - DELAY;
  for (const a of actors.values()){
    const T = a.trail; if (!T?.length) continue;
    let i = T.length - 1; while (i > 0 && T[i].t > now) i--;
    const p = T[i], q = T[i + 1] ?? p, k = q === p ? 0 : Math.min(1, Math.max(0, (now - p.t) / (q.t - p.t)));
    const turn = Math.atan2(Math.sin(q.f - p.f), Math.cos(q.f - p.f));
    a.pos = { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, z: p.z + (q.z - p.z) * k }; a.f = p.f + turn * k;
  }
}
const KEEPER = { kind: 'keeper', color: '#3b2456', name: 'Хранитель' }, GHOST = { kind: 'patrol', color: '#cfe6ff', name: '' };
const look = slot => { const p = party.view?.pl.find(q => q.s === slot); return { kind: 'student', slot, acc: p?.ac ?? 0, name: heroOf(slot).name, color: heroOf(slot).color }; };
const myLook = () => ({ ...look(mySlot() ?? 0), hidden: !!myself()?.o });
const dropActors = keep => { for (const id of actors.keys()) if (!keep.has(id)) actors.delete(id); };

const doorsText = () => game.level.doors.map(d => d.state === 'broken' ? 'x' : d.state === 'closed' ? (d.locked ? 'L' : 'c') : d.target > 0 ? '+' : '-').join('');
function applyDoors(text){
  const now = performance.now();
  game.level.doors.forEach((d, i) => {
    if ((hold[i] ?? 0) >= now || !text[i]) return;
    applyDoor(d, { c: 'closed', L: 'closed', x: 'broken' }[text[i]] ?? 'open', text[i] === '-' ? -1 : 1); d.locked = text[i] === 'L';
  });
}
const flagsOf = (M, p) => (M.isProtected(p) ? 1 : 0) | (p.away ? 2 : 0) | (p.busy ? 4 : 0) | (p.cage ? 8 : 0) | (p.armed ? 16 : 0) | (p.out ? 32 : 0) | (M.isSlow(p) ? 64 : 0) | (M.isBurning(p) ? 128 : 0);
const fxOf = (M, c) => (FX[M.fxOf(c)] ?? 0) | (M.isImmune(c) ? FX.immune : 0);
// Летящая книга на экране. Попадания считает ведущий, здесь только картинка.
function showBook(o, v, ice){ spawnBody(o, v, ice ? [0.17, 0.06, 0.2] : [0.15, 0.05, 0.19], ice ? 'ice' : 'tome', 1.8, RULES.throwG); emit('party:event', { e: 'whoosh' }); }
function showHit(at, ice){ for (let i = 0; i < 9; i++) spawnBody(at, [(Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6], [0.11, 0.008, 0.14], ice ? 'ice' : 'page', 0.9 + Math.random() * 0.5, 9); }
function showHush({ at, f }){ for (let i = 0; i < 14; i++){ const a = f + (Math.random() - 0.5) * 1.3, v = 9 + Math.random() * 5; spawnBody([at[0] + Math.sin(a) * 0.6, at[1] + 1.2 + Math.random() * 0.8, at[2] + Math.cos(a) * 0.6], [Math.sin(a) * v, 1 + Math.random(), Math.cos(a) * v], [0.12, 0.01, 0.15], 'page', 0.7, 4); } }
const event = (e, data = {}) => { const m = { t: 'ev', e, ...data }; party.link?.all?.(m); emit('party:event', m); };

function enter(role){
  leave(); party.role = role; game.mode = 'party'; warp = -1; hold = {};
  useLevel(buildMansion()); actors.clear(); cam.mode = 0; player.speedK = 1; player.shield = false;
  document.body.classList.add('party');
}
export function leave(){
  stop.forEach(f => f()); stop = []; party.link?.close(); waiting = null;
  Object.assign(party, { role: null, view: null, me: null, link: null, match: null, joinUrl: null, full: false, old: false, replaced: false, left: 0 });
  actors.clear(); input.frozen = false; Object.assign(player, { fire: false, noDash: false, reloadAt: 0, hold: 0, speedK: 1, shield: false, look: { kind: 'student', color: '#3f7fe0' } });
  document.body.classList.remove('party');
}

// ---------- ведущий и одиночная игра
export async function host({ solo = false, code, siteUrl }){
  const sets = await loadSets();
  enter(solo ? 'solo' : 'host');
  const M = party.match = createMatch({ sets, onEvent: (e, d) => { dirty = true; tell(e, d); } });
  useLevel(M.level);
  const bots = createBots(M);
  M.closeDoor = d => applyDoor(d, 'closed', 0);
  M.setDoor = (id, pos) => { const d = game.level.doors[id]; if (d.locked){ applyDoor(d, 'broken', 1); d.locked = false; return; } applyDoor(d, 'open', (d.orient === 'v' ? pos.x < d.line : pos.z > d.line) ? 1 : -1); };
  if (!solo) teleport(game.level.keeperSpawn);

  const tell = (e, d) => {
    if (e === 'level'){ useLevel(d.level); if (!solo) teleport(d.level.keeperSpawn); warp = -1; }
    else if (['start', 'allsolved', 'lobby'].includes(e)) event(e);
    else if (e === 'out' || e === 'boon') event(e, { s: d.player.slot, how: d.how });
    else if (e === 'drink') event(e, { s: d.player.slot, k: d.kind });
    else if (e === 'hurt') event(e, { s: d.player.slot, h: d.player.hp });
    else if (e === 'end') event(e, { winner: d.winner });
    else if (e === 'caught') event(e, { s: d.player.slot, by: d.by.kind });
    else if (e === 'hush'){ const m = { at: [r2(d.at.x), r2(d.at.y), r2(d.at.z)], f: r2(d.f), hit: d.hit }; event(e, m); showHush(m); }
    else if (e === 'lock') event(e, { d: d.door.id });
    else if (e === 'free') event(e, { s: d.player.slot, how: d.how, by: d.by?.slot });
    else if (e === 'cast') event(e, { s: d.player.slot, spell: d.spell });
    else if (e === 'burn') event(e, { s: d.player.slot, k: d.target.kind });
    else if (e === 'throw'){ const m = { s: d.player.slot, o: d.o.map(r2), v: d.v.map(r2), ice: d.ice ? 1 : 0 }; event(e, m); if (d.player.id !== party.me) showBook(m.o, m.v, m.ice); }
    else if (e === 'hit'){ const m = { s: d.player.slot, k: d.target.kind, ice: d.ice ? 1 : 0, im: d.immune ? 1 : 0, at: d.at.map(r2) }; event(e, m); showHit(m.at, m.ice); }
    else if (e === 'step' || e === 'solved') event(e, { s: d.player.slot, id: d.station.id });
    else if (e === 'join' || e === 'leave') event(e, { s: d.player.slot });
  };
  if (solo){ party.me = 'me'; M.options.max = 1; M.options.patrols = 1; M.join('me'); }
  if (!solo){
    party.code = code; party.joinUrl = siteUrl && siteUrl + '#join-' + code;
    party.link = new HostLink(code, {
      onmessage: receive,
      onstate: (open, all) => { party.online = open; party.buses = all; emit('party:link', {}); },
      onhello: ({ urls, seen, win }) => { party.urls = urls; party.seen = seen; party.win = win; party.joinUrl = urls[0] + '/#join-' + code; emit('party:link', {}); },
      onreplaced: () => { party.replaced = true; emit('party:link', {}); },
    });
  }
  const setAcc = party.setAcc = (id, n) => { const p = M.players.get(id); if (p && Number.isInteger(n)){ p.acc = Math.abs(n) % 3; dirty = true; } };
  const num = v => typeof v === 'number' && Number.isFinite(v);
  function receive(id, m){
    if (m.t === 'hi'){
      if (m.v !== PROTO){ party.link.to(id, { t: 'old' }); return; }
      if (M.players.has(id)) M.join(id);
      party.link.to(id, { t: 'v', v: M.view() });
    } else if (m.t === 'join'){ if (!M.join(id)) party.link.to(id, { t: 'full' }); dirty = true; }
    else if (m.t === 'leave'){ M.leave(id); dirty = true; }
    else if (m.t === 'p'){
      const q = m.q; if (!Array.isArray(q) || q.length < 5 || !q.every(num)) return;
      const away = M.players.get(id)?.away;
      M.move(id, m.w, { x: q[0], y: q[1], z: q[2] }, q[3], q[4]); if (away) dirty = true;
    } else if (m.t === 'ans'){ const r = M.answer(id, m.n, m.s, m.k, m.o); if (r) party.link.to(id, { t: 'res', ...r }); }
    else if (m.t === 'exit') M.exit(id);
    else if (m.t === 'free') M.rescue(id, m.s);
    else if (m.t === 'secret') M.secret(id);
    else if (m.t === 'drink') M.drink(id, m.k);
    else if (m.t === 'acc') setAcc(id, m.n);
    else if (m.t === 'cast'){ if (M.cast(id)) dirty = true; }
    else if (m.t === 'throw' && [m.o, m.d].every(a => Array.isArray(a) && a.length === 3 && a.every(num))){ if (M.throwBook(id, m.o, m.d)) dirty = true; }
    else if (m.t === 'door' && M.players.has(id) && game.level.doors[m.d] && !(game.level.doors[m.d].locked && m.s !== 'x')) applyDoor(game.level.doors[m.d], m.s === 'x' ? 'broken' : m.s === 'c' ? 'closed' : 'open', m.s === '-' ? -1 : 1);
  }

  let sinceView = 0, sinceSnap = 0, placed = -1; const self = { kind: 'keeper', pos: player.pos };
  const tick = dt => {
    const keeper = !solo && M.options.role === 'keeper', me = solo ? M.players.get('me') : null;
    M.catchers = [...(keeper ? [self] : []), ...bots.patrols];
    if (me){ M.join('me'); if (warp === me.warp) M.move('me', me.warp, { x: player.pos.x, y: player.pos.y, z: player.pos.z }, player.facing, input.frozen ? 4 : 0); }
    M.tick(dt); bots.tick(dt); setClock(M.phase === 'play' ? M.left : M.options.minutes * 60);
    if (me && me.warp !== warp){ warp = me.warp; teleport({ ...me.pos, yaw: me.f }); }
    if (!solo){
      player.look = keeper ? KEEPER : { ...KEEPER, hidden: true };
      const fx = keeper && M.phase === 'play' ? fxOf(M, self) : 0;
      party.keeper = keeper ? self : null; party.skill = keeper && M.options.skills && M.phase === 'play' ? { hush: Math.max(0, (self.hushAt ?? 0) - M.clock) / RULES.hush.wait, lock: Math.max(0, (self.lockAt ?? 0) - M.clock) / RULES.lock.wait } : null;
      player.speedK = keeper ? M.options.keeperSpeed * M.speedOf(self) : 1.4; player.noDash = !!(fx & 11); if (fx & 11) player.dashT = 0; party.fx = fx; player.fire = !!(fx & 8);
      if (placed !== M.round && M.phase === 'play'){ placed = M.round; clearBodies(); teleport(game.level.keeperSpawn); }
    } else { player.look = myLook(); player.shield = me && M.isProtected(me); player.fire = !!me && M.isBurning(me); }

    const keep = new Set();
    for (const p of M.players.values()) if (p.id !== party.me){ const id = 'p' + p.slot; keep.add(id); track(id, look(p.slot), p.pos.x, p.pos.y, p.pos.z, p.f, flagsOf(M, p)); }
    bots.patrols.forEach((b, i) => { keep.add('b' + i); track('b' + i, GHOST, b.pos.x, 0, b.pos.z, b.f, fxOf(M, b)); });
    dropActors(keep);

    sinceView += dt; sinceSnap += dt;
    if (dirty || sinceView > 1){ dirty = false; sinceView = 0; const v = M.view(); party.link?.all({ t: 'v', v }); applyView(v); }
    if (party.link && M.phase !== 'end' && sinceSnap * 1000 >= SEND){
      sinceSnap = 0; const ids = [...M.players.values()].filter(p => !p.bot && !p.away).map(p => p.id);
      if (ids.length) party.link.game({ t: 's', r: M.round, l: +M.left.toFixed(1), d: doorsText(),
        p: [...M.players.values()].map(p => [p.slot, r2(p.pos.x), r2(p.pos.y), r2(p.pos.z), r2(p.f), flagsOf(M, p), p.warp]),
        k: keeper ? [r2(player.pos.x), r2(player.pos.y), r2(player.pos.z), r2(player.facing), fxOf(M, self)] : 0,
        b: bots.patrols.map(b => [r2(b.pos.x), r2(b.pos.z), r2(b.f), fxOf(M, b)]) }, ids);
    }
  };
  stop.push(startTicker(tick)); tick(0);
  const forget = setInterval(() => party.link?.forget(300000), 30000); stop.push(() => clearInterval(forget));
}

export const skill = {   // умения Хранителя
  hush: () => !!party.keeper && party.match.hush(party.keeper, player.facing),
  lock: () => !!party.keeper && party.match.lockDoor(party.keeper),
};

export const command = {   // кнопки ведущего
  start(){ return party.match.start(); },
  stop(){ party.match.stop(); },
  again(){ party.match.toLobby(true); },
  next(){ party.match.toLobby(false); for (const [id] of [...party.match.players]) party.match.leave(id); command.bots(party.match.options.bots); },
  option(k, v){ if (k === 'bots'){ command.bots(v); return; } party.match.setOption(k, v); dirty = true; if (k === 'max' || k === 'bots') command.bots(party.match.options.bots); },
  bots(n){
    const M = party.match; if (M.phase === 'play') return; M.options.bots = n; dirty = true;
    const now = [...M.players.values()].filter(p => p.bot);
    now.slice(n).forEach(p => M.leave(p.id)); for (let i = now.length; i < n; i++) if (!M.join('bot' + i + '-' + newId(), true)) break;
  },
  kick(id){ party.match.leave(id); dirty = true; },
};

// ---------- телефон ученика
export function join(code){
  enter('client');
  let id = null; try { id = sessionStorage.getItem('la-id'); } catch (_) {}
  if (!id){ id = newId(); try { sessionStorage.setItem('la-id', id); } catch (_) {} }
  party.me = id; party.code = code;
  const link = party.link = new ClientLink(code, id, { onmessage: receive, onstate: () => emit('party:link', {}) });
  let serial = -1;
  function receive(m){
    if (m.t === 'old'){ party.old = true; emit('party:link', {}); }
    else if (m.t === 'full'){ party.full = true; emit('party:link', {}); }
    else if (m.t === 'v' && m.v?.pl){
      applyView(m.v); link.setPlaying(mySlot() !== null); if (mySlot() !== null) party.full = false;
      if (m.v.ph !== 'play') setClock(m.v.mins * 60);
    } else if (m.t === 'ev'){
      if (m.e === 'throw' && m.s !== mySlot()) showBook(m.o, m.v, m.ice); else if (m.e === 'hit') showHit(m.at, m.ice); else if (m.e === 'hush') showHush(m);
      emit('party:event', m);
    }
    else if (m.t === 'res'){ if (waiting?.n === m.nonce){ waiting = null; emit('party:result', m); } }
    else if (m.t === 's' && Array.isArray(m.p)) snapshot(m);
  }
  function snapshot(m){
    const age = m.r * 10000 - m.l; if (age < serial - 0.5 && age > serial - 5) return; serial = age;   // опоздавший кадр
    setClock(m.l); applyDoors(m.d);
    const mine = mySlot(), keep = new Set();
    for (const [slot, x, y, z, f, flags, w] of m.p){
      if (slot === mine){ player.look = myLook(); player.shield = !!(flags & 1); player.fire = !!(flags & 128); player.speedK = flags & FLAG.slow ? 0.5 : 1; party.slow = !!(flags & FLAG.slow); if (w !== warp){ warp = w; teleport({ x, y, z, yaw: f }); } continue; }
      keep.add('p' + slot); track('p' + slot, look(slot), x, y, z, f, flags);
    }
    if (m.k){ keep.add('k'); track('k', KEEPER, ...m.k); }
    m.b.forEach((b, i) => { keep.add('b' + i); track('b' + i, GHOST, b[0], 0, b[1], b[2], b[3]); });
    dropActors(keep);
  }
  stop.push(startTicker(() => {
    const now = performance.now();
    if (waiting && now - waiting.at > 1200){ waiting.at = now; waiting.tries++; link.send(waiting.m); if (waiting.tries > 6){ waiting = null; emit('party:result', { res: 'lost' }); } }
    if (document.hidden || mySlot() === null || warp < 0) return;
    const q = [r2(player.pos.x), r2(player.pos.y), r2(player.pos.z), r2(player.facing), input.frozen ? 4 : 0], text = q.join() + warp;
    if (now - lastSend < (text === lastPos ? 500 : SEND - 8)) return;
    lastSend = now; lastPos = text; link.send({ t: 'p', w: warp, q }, true);
  }, 33));
  const wake = () => { if (!document.hidden) link.wake(); };
  document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pageshow', wake);
  stop.push(() => { document.removeEventListener('visibilitychange', wake); removeEventListener('online', wake); removeEventListener('pageshow', wake); });
}
export const takeSeat = () => party.link.send({ t: 'join' });
export const leaveSeat = () => party.link.send({ t: 'leave' });

// ---------- действия игрока
export function answer(station, step, option){
  const n = party.me + ':' + (++nonce);
  if (party.match){ emit('party:result', party.match.answer(party.me, n, station, step, option) ?? { res: 'no' }); return; }
  waiting = { n, at: performance.now(), tries: 0, m: { t: 'ans', n, s: station, k: step, o: option } }; party.link.send(waiting.m);
}
export const takeSecret = () => { if (party.match) party.match.secret(party.me); else party.link.send({ t: 'secret' }); };
export const drink = kind => { if (party.match) party.match.drink(party.me, kind); else party.link.send({ t: 'drink', k: kind }); };
export const wear = n => { if (party.match) party.setAcc(party.me, n); else party.link.send({ t: 'acc', n }); };
export const rescue = () => party.match ? party.match.rescue(party.me) : party.link.send({ t: 'free' });
export function cast(){ if (party.match) party.match.cast(party.me); else party.link.send({ t: 'cast' }); dirty = true; }
// Пальцем целиться труднее, чем мышью: если цель почти под прицелом, книга летит точно в неё
function assist(from, dir){
  let best = dir, most = 0.985;   // косинус ~10°
  for (const a of actors.values()) if (a.kind !== 'student'){
    const d = new V3(a.pos.x - from.x, a.pos.y + 1.2 - from.y, a.pos.z - from.z), far = d.length(); if (far > 14 || far < 0.5) continue;
    d.y += RULES.throwG * (far / RULES.throwV) ** 2 / 2; d.normalize();
    const c = d.dot(dir); if (c > most){ most = c; best = d; }
  }
  return best;
}
// Бросок: книга появляется сразу, ведущий получает то же самое и решает, попала ли она
export function throwBook({ from, dir }){
  const me = myself(), now = performance.now();
  if (!me || me.j || me.o || party.view.ph !== 'play' || now < player.reloadAt) return false;
  if (game.level.safe.circles.some(q => Math.hypot(player.pos.x - q.x, player.pos.z - q.z) < q.r)) return 'book';
  if (document.body.classList.contains('touch')) dir = assist(from, dir);
  const o = [r2(from.x), r2(from.y), r2(from.z)], d = [dir.x, dir.y, dir.z].map(v => Math.round(v * 1000) / 1000), ice = me.m === 'armed';
  player.reloadAt = now + RULES.reload * 1000; showBook(o, d.map(v => v * RULES.throwV), ice);
  if (party.match) party.match.throwBook(party.me, o, d); else party.link.send({ t: 'throw', o, d });
  dirty = true; return true;
}
export function tryExit(){ if (party.match) party.match.exit(party.me); else party.link.send({ t: 'exit' }); }

const shareDoor = d => { if (party.role !== 'client') return; hold[d.id] = performance.now() + 900; party.link.send({ t: 'door', d: d.id, s: d.state === 'broken' ? 'x' : d.state === 'closed' ? 'c' : d.target > 0 ? '+' : '-' }); };
on('door:toggled', ({ door }) => shareDoor(door));
on('door:broken', ({ door, remote }) => { if (!remote) shareDoor(door); });
export { STATIONS, keys };
