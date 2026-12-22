import { isSafe } from '../mansion.js';
import { buildNav, fieldTo, follow } from '../nav.js';
import { raycastIn } from '../collision.js';

// Боты живут у ведущего. Патрульные ловят учеников, ученики-боты нужны для репетиции в одиночку.
export const PATROL = { walk: 2.4, chase: 4.4, sight: 9, lose: 2.5 };
export const PUPIL = { speed: 5, read: 5, readMore: 5, right: 0.75 };

export function createBots(match, rnd = Math.random){
  const { level } = match, nav = buildNav(level), wild = buildNav(level, (x, z) => isSafe(level, x, z));
  const goals = Object.fromEntries(level.points.map(p => [p.id, fieldTo(nav, p.x, p.z)]));
  const routes = level.patrolRoute.map(p => fieldTo(wild, p.x, p.z));
  const patrols = [], minds = new Map();

  const sees = (a, b, dist) => {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    return d < dist && (d < 0.1 || raycastIn(level, { x: a.x, y: 1, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d) >= d - 0.01);
  };
  const openNear = pos => { for (const d of level.doors) if (d.state === 'closed' && Math.hypot(pos.x - d.center.x, pos.z - d.center.z) < 1.3) match.setDoor?.(d.id, pos); };
  function walk(body, net, field, speed, dt){
    const to = follow(net, field, body.pos.x, body.pos.z);
    if (!to) return false;
    const dx = to.x - body.pos.x, dz = to.z - body.pos.z, d = Math.hypot(dx, dz) || 1, s = Math.min(d, speed * dt);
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
    const k = b.boost ?? 1;
    if (!walk(b, wild, b.field, (b.hunting ? PATROL.chase : PATROL.walk) * k, dt)) b.field = b.hunting ? b.field : null;
  }

  function stepPupil(p, dt){
    let m = minds.get(p.id);
    if (!m || m.warp !== p.warp){ m = { warp: p.warp, goal: null, wait: 0.5 + rnd() * 2, n: m?.n ?? 0 }; minds.set(p.id, m); }
    if ((m.wait -= dt) > 0){ match.move(p.id, p.warp, p.pos, p.f, p.flags); return; }
    const open = match.stations.filter(s => s.done < s.steps.length);
    if (m.goal !== 'exit' && (!m.goal || !open.some(s => s.id === m.goal))){
      m.reading = null;
      if (!open.length) m.goal = 'exit';
      else {   // идём туда, где меньше товарищей
        const busy = id => [...minds].filter(([k, o]) => k !== p.id && o.goal === id).length;
        m.goal = open.map(s => ({ id: s.id, k: busy(s.id) + rnd() * 0.5 })).sort((a, b) => a.k - b.k)[0].id;
      }
    }
    const q = level.points.find(o => o.id === m.goal), body = { pos: p.pos, f: p.f };
    if (Math.hypot(p.pos.x - q.x, p.pos.z - q.z) > 1.7){ walk(body, nav, goals[m.goal], PUPIL.speed, dt); match.move(p.id, p.warp, body.pos, body.f, 0); return; }
    match.move(p.id, p.warp, p.pos, p.f, 4);
    if (m.goal === 'exit'){ match.exit(p.id); return; }
    const s = open.find(o => o.id === m.goal);
    if (!m.reading || m.reading.step !== s.done) m.reading = { step: s.done, t: PUPIL.read + rnd() * PUPIL.readMore };
    if ((m.reading.t -= dt) > 0) return;
    const right = s.steps[s.done].answer;
    match.answer(p.id, 'b' + (++m.n), s.id, s.done, rnd() < PUPIL.right ? right : (right + 1) % s.steps[s.done].options.length);
    m.reading = m.reading && s.done === m.reading.step ? { step: s.done, t: 2 + rnd() * 3 } : null;
  }

  return {
    patrols, minds,
    tick(dt){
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
