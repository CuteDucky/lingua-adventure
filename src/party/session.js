import { game, player, view as cam, input, actors, keys } from '../state.js';
import { emit, on } from '../events.js';
import { buildMansion, STATIONS } from '../mansion.js';
import { useLevel } from '../simulation.js';
import { teleport } from '../player.js';
import { applyDoor } from '../doors.js';
import { HostLink, ClientLink, PROTO, newId } from '../net/link.js';
import { startTicker } from '../net/ticker.js';
import { createMatch, HEROES } from './rules.js';
import { createBots } from './bots.js';
import { loadSets } from './content.js';

// Партия на этом устройстве. role: 'host' — ведущий, 'client' — телефон ученика, 'solo' — одно устройство.
export const party = { role: null, view: null, me: null, link: null, match: null, code: null, joinUrl: null, full: false, old: false, replaced: false, online: 0, buses: 0 };
export const FLAG = { shield: 1, away: 2, reading: 4 };
const DELAY = 130, SEND = 66;   // мс: сглаживание чужих движений и частота отправки
let stop = [], warp = -1, nonce = 0, waiting = null, hold = {}, lastSend = 0, lastPos = '', dirty = true;

const r2 = v => Math.round(v * 100) / 100;
export const mySlot = () => party.view?.pl.find(p => p.id === party.me)?.s ?? null;
export const heroOf = slot => HEROES[slot] ?? { name: '?', color: '#ffffff' };

// ---------- общее: показать состояние партии на карте
function applyView(v){
  const was = party.view; party.view = v;
  const solved = v.st.length > 0 && v.st.every(s => s.d >= s.n), play = v.ph === 'play';
  for (const q of game.level.points){
    if (q.type === 'exit') Object.assign(q, { open: solved, beacon: solved && play, label: solved ? 'Открыть выход' : 'Выход закрыт' });
    else { const s = v.st.find(x => x.id === q.id); q.solved = !!s && s.d >= s.n; q.beacon = play && !q.solved; q.label = q.solved ? 'Книга готова' : 'Книга'; }
    q.off = !play;
  }
  if (!was || was.rd !== v.rd) for (const d of game.level.doors) applyDoor(d, 'closed', 0);
  emit('party:view', { view: v, was });
}
function setClock(left){ party.left = left; game.level.clock = left / 60; }

function track(id, look, x, y, z, f, flags = 0){
  let a = actors.get(id);
  if (!a || a.kind !== look.kind || a.color !== look.color) actors.set(id, a = { ...look, pos: { x, y, z }, f, trail: [] });
  a.shield = !!(flags & FLAG.shield); a.ghost = !!(flags & FLAG.away);
  const last = a.trail[a.trail.length - 1], now = performance.now();
  if (last && Math.hypot(last.x - x, last.z - z) > 4) a.trail = [];   // перенос в зал — без проезда через стены
  a.trail.push({ t: now, x, y, z, f }); if (a.trail.length > 12) a.trail.shift();
}
// Чужие фигуры рисуем с небольшим отставанием, зато без рывков
export function stepActors(){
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
const look = slot => ({ kind: 'student', ...heroOf(slot) });
const dropActors = keep => { for (const id of actors.keys()) if (!keep.has(id)) actors.delete(id); };

const doorsText = () => game.level.doors.map(d => d.state === 'broken' ? 'x' : d.state === 'closed' ? 'c' : d.target > 0 ? '+' : '-').join('');
function applyDoors(text){
  const now = performance.now();
  game.level.doors.forEach((d, i) => { if ((hold[i] ?? 0) < now && text[i]) applyDoor(d, { c: 'closed', x: 'broken' }[text[i]] ?? 'open', text[i] === '-' ? -1 : 1); });
}
const event = (e, data = {}) => { const m = { t: 'ev', e, ...data }; party.link?.all?.(m); emit('party:event', m); };

function enter(role){
  leave(); party.role = role; game.mode = 'party'; warp = -1; hold = {};
  useLevel(buildMansion()); actors.clear(); cam.mode = 0; player.speedK = 1; player.shield = false;
  document.body.classList.add('party');
}
export function leave(){
  stop.forEach(f => f()); stop = []; party.link?.close(); waiting = null;
  Object.assign(party, { role: null, view: null, me: null, link: null, match: null, joinUrl: null, full: false, old: false, replaced: false, left: 0 });
  actors.clear(); input.frozen = false; Object.assign(player, { speedK: 1, shield: false, look: { kind: 'student', color: '#3f7fe0' } });
  document.body.classList.remove('party');
}

// ---------- ведущий и одиночная игра
export async function host({ solo = false, code, siteUrl }){
  const sets = await loadSets();
  enter(solo ? 'solo' : 'host');
  const M = party.match = createMatch({ level: game.level, sets, onEvent: (e, d) => { dirty = true; tell(e, d); } });
  const bots = createBots(M);
  M.setDoor = (id, pos) => { const d = game.level.doors[id]; applyDoor(d, 'open', (d.orient === 'v' ? pos.x < d.line : pos.z > d.line) ? 1 : -1); };
  if (!solo) teleport(game.level.keeperSpawn);
  if (solo){ party.me = 'me'; M.options.max = 1; M.options.patrols = 1; M.join('me'); }

  const tell = (e, d) => {
    if (['start', 'allsolved', 'lobby'].includes(e)) event(e);
    else if (e === 'end') event(e, { winner: d.winner });
    else if (e === 'caught') event(e, { s: d.player.slot, by: d.by.kind });
    else if (e === 'step' || e === 'solved') event(e, { s: d.player.slot, id: d.station.id });
    else if (e === 'join' || e === 'leave') event(e, { s: d.player.slot });
  };
  if (!solo){
    party.code = code; party.joinUrl = siteUrl && siteUrl + '#join-' + code;
    party.link = new HostLink(code, {
      onmessage: receive,
      onstate: (open, all) => { party.online = open; party.buses = all; emit('party:link', {}); },
      onhello: ({ urls }) => { party.urls = urls; party.joinUrl = urls[0] + '/#join-' + code; emit('party:link', {}); },
      onreplaced: () => { party.replaced = true; emit('party:link', {}); },
    });
  }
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
    else if (m.t === 'door' && M.players.has(id) && game.level.doors[m.d]) applyDoor(game.level.doors[m.d], m.s === 'x' ? 'broken' : m.s === 'c' ? 'closed' : 'open', m.s === '-' ? -1 : 1);
  }

  let sinceView = 0, sinceSnap = 0, placed = -1;
  const tick = dt => {
    const keeper = !solo && M.options.role === 'keeper', me = solo ? M.players.get('me') : null;
    M.catchers = [...(keeper ? [{ kind: 'keeper', pos: player.pos }] : []), ...bots.patrols];
    if (me){ M.join('me'); if (warp === me.warp) M.move('me', me.warp, { x: player.pos.x, y: player.pos.y, z: player.pos.z }, player.facing, input.frozen ? 4 : 0); }
    M.tick(dt); bots.tick(dt); setClock(M.phase === 'play' ? M.left : M.options.minutes * 60);
    if (me && me.warp !== warp){ warp = me.warp; teleport({ ...me.pos, yaw: me.f }); }
    if (!solo){
      player.look = keeper ? KEEPER : { ...KEEPER, hidden: true };
      player.speedK = keeper ? M.options.keeperSpeed : 1.4;
      if (placed !== M.round && M.phase === 'play'){ placed = M.round; teleport(game.level.keeperSpawn); }
    } else { player.look = look(0); player.shield = me && M.isProtected(me); }

    const keep = new Set();
    for (const p of M.players.values()) if (p.id !== party.me){ const id = 'p' + p.slot; keep.add(id); track(id, look(p.slot), p.pos.x, p.pos.y, p.pos.z, p.f, (M.isProtected(p) ? 1 : 0) | (p.away ? 2 : 0)); }
    bots.patrols.forEach((b, i) => { keep.add('b' + i); track('b' + i, GHOST, b.pos.x, 0, b.pos.z, b.f); });
    dropActors(keep);

    sinceView += dt; sinceSnap += dt;
    if (dirty || sinceView > 1){ dirty = false; sinceView = 0; const v = M.view(); party.link?.all({ t: 'v', v }); applyView(v); }
    if (party.link && M.phase !== 'end' && sinceSnap * 1000 >= SEND){
      sinceSnap = 0; const ids = [...M.players.values()].filter(p => !p.bot && !p.away).map(p => p.id);
      if (ids.length) party.link.game({ t: 's', r: M.round, l: +M.left.toFixed(1), d: doorsText(),
        p: [...M.players.values()].map(p => [p.slot, r2(p.pos.x), r2(p.pos.y), r2(p.pos.z), r2(p.f), (M.isProtected(p) ? 1 : 0) | (p.away ? 2 : 0) | (p.busy ? 4 : 0), p.warp]),
        k: keeper ? [r2(player.pos.x), r2(player.pos.y), r2(player.pos.z), r2(player.facing)] : 0,
        b: bots.patrols.map(b => [r2(b.pos.x), r2(b.pos.z), r2(b.f)]) }, ids);
    }
  };
  stop.push(startTicker(tick)); tick(0);
  const forget = setInterval(() => party.link?.forget(300000), 30000); stop.push(() => clearInterval(forget));
}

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
    } else if (m.t === 'ev') emit('party:event', m);
    else if (m.t === 'res'){ if (waiting?.n === m.nonce){ waiting = null; emit('party:result', m); } }
    else if (m.t === 's' && Array.isArray(m.p)) snapshot(m);
  }
  function snapshot(m){
    const age = m.r * 10000 - m.l; if (age < serial - 0.5 && age > serial - 5) return; serial = age;   // опоздавший кадр
    setClock(m.l); applyDoors(m.d);
    const mine = mySlot(), keep = new Set();
    for (const [slot, x, y, z, f, flags, w] of m.p){
      if (slot === mine){ player.look = look(slot); player.shield = !!(flags & 1); if (w !== warp){ warp = w; teleport({ x, y, z, yaw: f }); } continue; }
      keep.add('p' + slot); track('p' + slot, look(slot), x, y, z, f, flags);
    }
    if (m.k){ keep.add('k'); track('k', KEEPER, ...m.k); }
    m.b.forEach((b, i) => { keep.add('b' + i); track('b' + i, GHOST, b[0], 0, b[1], b[2]); });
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
export function tryExit(){ if (party.match) party.match.exit(party.me); else party.link.send({ t: 'exit' }); }

const shareDoor = d => { if (party.role !== 'client') return; hold[d.id] = performance.now() + 900; party.link.send({ t: 'door', d: d.id, s: d.state === 'broken' ? 'x' : d.state === 'closed' ? 'c' : d.target > 0 ? '+' : '-' }); };
on('door:toggled', ({ door }) => shareDoor(door));
on('door:broken', ({ door, remote }) => { if (!remote) shareDoor(door); });
export { STATIONS, keys };
