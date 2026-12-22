import { isSafe } from '../mansion.js';
import { buildNav, fieldTo, follow } from '../nav.js';
import { raycastIn } from '../collision.js';

// Боты живут у ведущего. Патрульные ловят учеников, ученики-боты нужны для репетиции в одиночку.
export const PATROL = { walk: 2.4, chase: 4.4, sight: 9, lose: 2.5 };
export const PUPIL = { speed: 5, read: 4, readMore: 4, type: 5, typeMore: 7, right: 0.75, aim: 0.85 };   // секунды на чтение и на ввод слова

export function createBots(match, rnd = Math.random){
  const patrols = [], minds = new Map(); let level, nav, wild, goals, routes;
  function learn(){   // карта сменилась: пересчитать пути
    level = match.level; nav = buildNav(level); wild = buildNav(level, (x, z) => isSafe(level, x, z));
    goals = Object.fromEntries(level.points.map(p => [p.id, fieldTo(nav, p.x, p.z)])); routes = level.patrolRoute.map(p => fieldTo(wild, p.x, p.z));
    for (const b of patrols) b.field = null;
  }
  learn();

  const sees = (a, b, dist) => {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    return d < dist && (d < 0.1 || raycastIn(level, { x: a.x, y: 1, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d) >= d - 0.01);
  };
  const openNear = pos => { for (const d of level.doors) if (d.state === 'closed' && Math.hypot(pos.x - d.center.x, pos.z - d.center.z) < 1.3) match.setDoor?.(d.id, pos); };
  function walk(body, net, field, speed, dt){
    const to = follow(net, field, body.pos.x, body.pos.z);
    if (!to) return false;
    const dx = to.x - body.pos.x, dz = to.z - body.pos.z, d = Math.hypot(dx, dz) || 1; let s = Math.min(d, speed * dt);
    if (body.slow) s *= 0.5;
    body.pos = { x: body.pos.x + dx / d * s, y: 0, z: body.pos.z + dz / d * s };
    body.f = Math.atan2(dx, dz);
    openNear(body.pos);
    return true;
  }

  function stepPatrol(b, dt){
    b.think -= dt; b.lost += dt;
    if (b.think <= 0){
      b.think = 0.3;
      const prey = [...match.players.values()].filter(p => match.catchable(p) && sees(b.pos, p.pos, b.hunting ? PATROL.sight * 1.4 : PATROL.sight))
        .sort((p, q) => Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) - Math.hypot(q.pos.x - b.pos.x, q.pos.z - b.pos.z))[0];
      if (prey){ b.field = fieldTo(wild, prey.pos.x, prey.pos.z); b.hunting = true; b.lost = 0; }
      else if (b.hunting && b.lost > PATROL.lose){ b.hunting = false; b.field = null; }
    }
    if (!b.field) b.field = routes[Math.floor(rnd() * routes.length)];
    const k = (b.boost ?? 1) * match.speedOf(b);
    if (!walk(b, wild, b.field, (b.hunting ? PATROL.chase : PATROL.walk) * k, dt)) b.field = b.hunting ? b.field : null;
  }

  function stepCaptive(p, dt){   // пишет слово или ждёт, пока книга чихнёт
    p.think = (p.think ?? 5 + rnd() * 8) - dt; match.move(p.id, p.warp, p.pos, p.f, 4);
    if (p.think > 0) return;
    p.think = 4 + rnd() * 4; const w = p.cage.task.word;
    match.answer(p.id, 'c' + rnd(), 'cage', 0, rnd() < PUPIL.right ? w : w + 'x');
  }
  function toss(p, m){   // отбивается книгой, если Хранитель близко
    if (match.clock < p.reloadAt || (m.toss ?? 0) > match.clock) return;
    m.toss = match.clock + 0.6;
    const c = match.catchers.find(c => !match.isImmune(c) && sees(p.pos, c.pos, 7)); if (!c) return;
    const off = (1 - PUPIL.aim) * 2 * (rnd() - 0.5), dx = c.pos.x - p.pos.x, dz = c.pos.z - p.pos.z, a = Math.atan2(dx, dz) + off;
    match.throwBook(p.id, [p.pos.x + Math.sin(a) * 0.5, 1.3, p.pos.z + Math.cos(a) * 0.5], [Math.sin(a), 0.06, Math.cos(a)]);
  }
  function help(p, m, dt){   // проходя мимо клетки, выручает товарища
    const q = level.points.find(o => o.id === 'cage');
    if (!q || !match.captives().length || Math.hypot(p.pos.x - q.x, p.pos.z - q.z) > 9){ m.hold = 0; return false; }
    if (Math.hypot(p.pos.x - q.x, p.pos.z - q.z) > q.r - 0.3){ const body = { pos: p.pos, f: p.f, slow: match.isSlow(p) }; walk(body, nav, goals.cage, PUPIL.speed, dt); match.move(p.id, p.warp, body.pos, body.f, 0); return true; }
    match.move(p.id, p.warp, p.pos, p.f, 0);
    if ((m.hold = (m.hold ?? 0) + dt) >= q.hold){ m.hold = 0; match.rescue(p.id); }
    return true;
  }
  function stepPupil(p, dt){
    if (p.out) return;
    if (p.cage) return stepCaptive(p, dt);
    let m = minds.get(p.id);
    if (!m || m.warp !== p.warp){ m = { warp: p.warp, goal: null, wait: 0.5 + rnd() * 2, n: m?.n ?? 0 }; minds.set(p.id, m); }
    if ((m.wait -= dt) > 0){ match.move(p.id, p.warp, p.pos, p.f, p.flags); return; }
    toss(p, m);
    if (help(p, m, dt)) return;
    const open = match.stations.filter(s => s.done < s.steps.length);
    if (m.goal !== 'exit' && (!m.goal || !open.some(s => s.id === m.goal))){
      m.reading = null;
      if (!open.length) m.goal = 'exit';
      else {   // идём туда, где меньше товарищей
        const busy = id => [...minds].filter(([k, o]) => k !== p.id && o.goal === id).length;
        m.goal = open.map(s => ({ id: s.id, k: busy(s.id) + rnd() * 0.5 })).sort((a, b) => a.k - b.k)[0].id;
      }
    }
    const q = level.points.find(o => o.id === m.goal), body = { pos: p.pos, f: p.f, slow: match.isSlow(p) };
    if (Math.hypot(p.pos.x - q.x, p.pos.z - q.z) > 1.7){ walk(body, nav, goals[m.goal], PUPIL.speed, dt); match.move(p.id, p.warp, body.pos, body.f, 0); return; }
    match.move(p.id, p.warp, p.pos, p.f, 4);
    if (m.goal === 'exit'){ match.exit(p.id); return; }
    const s = open.find(o => o.id === m.goal);
    if (!m.reading || m.reading.step !== s.done) m.reading = { step: s.done, t: PUPIL.read + rnd() * PUPIL.readMore + (s.steps[s.done].kind === 'type' ? PUPIL.type + rnd() * PUPIL.typeMore : 0) };
    if ((m.reading.t -= dt) > 0) return;
    const task = s.steps[s.done], good = rnd() < PUPIL.right;
    match.answer(p.id, 'b' + (++m.n), s.id, s.done, task.kind === 'type' ? (good ? task.word : task.word + 'x') : good ? task.answer : (task.answer + 1) % task.options.length);
    m.reading = m.reading && s.done === m.reading.step ? { step: s.done, t: 2 + rnd() * 3 } : null;
  }

  return {
    patrols, minds,
    tick(dt){
      if (level !== match.level) learn();
      const want = match.phase === 'play' ? match.options.patrols : 0;
      while (patrols.length > want) patrols.pop();
      while (patrols.length < want){
        const at = level.patrolRoute[patrols.length % 2 ? 2 : 9];
        patrols.push({ kind: 'patrol', pos: { x: at.x, y: 0, z: at.z }, f: 0, think: 0, lost: 0, hunting: false, field: null });
      }
      if (match.phase !== 'play') return;
      for (const b of patrols) stepPatrol(b, dt);
      for (const p of match.players.values()) if (p.bot) stepPupil(p, dt);
    },
  };
}
