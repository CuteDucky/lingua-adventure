import { input, game } from '../state.js';
import { on, emit } from '../events.js';
import { iconSvg } from '../icons.js';
import { STATIONS } from '../mansion.js';
import { play, speak, isMuted, setMuted } from '../sound.js';
import { party, host, join, leave, takeSeat, leaveSeat, answer, tryExit, command, mySlot, heroOf } from './session.js';

// Экраны партии: меню, лобби ведущего, ожидание ученика, карточка книги, счёт и итог.
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const plural = (n, one, few, many) => n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? few : many;
const mmss = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const station = id => STATIONS.find(s => s.id === id);
const store = { get(k, d){ try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (_) { return d; } }, set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };
const toast = (text, time) => emit('toast', { text, time });

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', TWINS = { 'А': 'A', 'В': 'B', 'С': 'C', 'Е': 'E', 'Н': 'H', 'К': 'K', 'М': 'M', 'Р': 'P', 'Т': 'T', 'Х': 'X', 'У': 'Y' };
export const cleanCode = s => [...String(s).toUpperCase()].map(c => TWINS[c] ?? c).filter(c => LETTERS.includes(c)).join('').slice(0, 4);
const newCode = () => Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
const siteUrl = () => /^https?:$/.test(location.protocol) ? location.href.split(/[?#]/)[0].replace(/index\.html$/, '') : null;
export const go = hash => { if (location.hash === hash) route(); else location.hash = hash; };

let card = null, busy = false, wasSolved = {}, lastSecond = null, stopArmed = 0;

// ---------- переходы
export function show(name){ for (const s of document.querySelectorAll('.screen')) s.classList.toggle('on', s.id === name); syncFreeze(); }
const shown = name => $(name).classList.contains('on');
function syncFreeze(){ input.frozen = !!card || [...document.querySelectorAll('.screen.on')].length > 0; if (input.frozen && document.pointerLockElement) document.exitPointerLock(); }

let openSandbox = () => {};
export async function route(){
  const h = location.hash, m = /^#join-(\w{2,8})$/.exec(h);
  closeCard();
  if (/^#seed-\d+$/.test(h)){ if (party.role) leave(); show(null); document.body.classList.remove('menu'); openSandbox(+h.slice(6)); return; }
  document.body.classList.toggle('menu', !m && h !== '#host' && h !== '#solo');
  try {
    if (m){ join(cleanCode(m[1])); renderSeat(); show('seat'); }
    else if (h === '#host'){
      let code = store.get('la-code', null); if (!code) store.set('la-code', code = newCode());
      await host({ code, siteUrl: siteUrl() });
      for (const [k, v] of Object.entries(store.get('la-host', {}))) if (k !== 'bots') command.option(k, v);
      renderHost(); show('lobby');
    } else if (h === '#solo'){ await host({ solo: true }); show('brief'); }
    else { leave(); emit('menu', {}); show('home'); }
  } catch (e) { console.error(e); leave(); emit('menu', {}); show('home'); toast('Не удалось загрузить задания. Проверьте интернет и обновите страницу.', 6); }
}

// ---------- ведущий
const seg = (key, label, items, value, hint = '') => `<div class="row"><span>${label}${hint && `<small>${hint}</small>`}</span><div class="seg" role="group" aria-label="${label}">` +
  items.map(([v, t]) => `<button data-opt="${key}" data-val='${JSON.stringify(v)}' class="${JSON.stringify(v) === JSON.stringify(value) ? 'on' : ''}">${t}</button>`).join('') + '</div></div>';
const chase = o => seg('patrols', 'Призраки', [[0, 'нет'], [1, '1'], [2, '2']], o.patrols) + seg('keeperSpeed', 'Скорость Хранителя', [[0.8, 'тише'], [0.95, 'обычно'], [1.1, 'быстрее']], o.keeperSpeed);

async function renderQr(){
  const url = party.joinUrl, box = $('qr'); if (box.dataset.url === url) return; box.dataset.url = url ?? '';
  if (!url){ box.innerHTML = ''; return; }
  const { default: qrcode } = await import('../../vendor/qrcode.min.js');
  const q = qrcode(0, 'M'); q.addData(url); q.make();
  const n = q.getModuleCount(); let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  box.innerHTML = `<svg viewBox="-3 -3 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="QR-код для входа"><path fill="#fff" d="M-3-3h${n + 6}v${n + 6}h-${n + 6}z"/><path d="${d}"/></svg>`;
}
function renderHost(){
  const M = party.match, v = party.view; if (!M || party.role !== 'host') return;
  renderQr();
  $('hostCode').textContent = party.code; $('hostUrl').textContent = (party.joinUrl ?? '').replace(/^https?:\/\//, '').replace(/#.*/, '');
  const ok = party.online > 0;
  $('hostNet').className = 'net ' + (party.replaced ? 'bad' : ok ? 'good' : 'wait');
  $('hostNet').textContent = party.replaced ? 'Партия открыта в другом окне. Закройте лишнее и обновите страницу.' : !ok ? 'Соединяемся…' : party.urls ? 'Игра идёт через этот ноутбук. Телефоны должны быть в той же сети Wi-Fi.' : 'На связи. Телефонам нужен любой интернет.';
  const o = M.options, pl = v?.pl ?? [];
  $('seats').innerHTML = Array.from({ length: o.max }, (_, s) => {
    const p = pl.find(q => q.s === s), h = heroOf(s);
    return p ? `<li style="--c:${h.color}"><i></i><b>${h.name}</b><small>${p.b ? 'бот' : p.a ? 'отошёл' : party.link.kind(p.id) === 'direct' ? 'на связи, напрямую' : 'на связи'}</small><button data-kick="${esc(p.id)}" aria-label="Освободить место ${h.name}">✕</button></li>`
      : `<li class="free"><i></i><b>свободно</b></li>`;
  }).join('');
  const live = pl.filter(p => !p.a).length;
  $('startBtn').disabled = !live; $('startBtn').textContent = live ? `Начать: ${live} ${plural(live, 'игрок', 'игрока', 'игроков')}` : 'Ждём учеников';
  const max = M.pairsMax();
  $('hostOpts').innerHTML = seg('minutes', 'Минут на побег', [4, 5, 6, 7, 8].map(n => [n, n]), o.minutes) + seg('max', 'Мест в группе', [3, 4, 5, 6].map(n => [n, n]), o.max)
    + (M.sets.length > 1 ? seg('set', 'Задания', M.sets.map(s => [s.id, esc(s.title)]), o.set) : `<div class="row"><span>Задания</span><em>${esc(M.sets[0].title)}</em></div>`)
    + (max > 1 ? seg('pairs', 'Слов на книгу', Array.from({ length: Math.min(4, max) }, (_, i) => [i + 1, i + 1]), o.pairs) : '')
    + seg('role', 'Вы играете за', [['keeper', 'Хранителя'], ['watch', 'наблюдателя']], o.role) + chase(o)
    + seg('bots', 'Ученики-боты', [0, 1, 2, 3, 4].map(n => [n, n || 'нет']), o.bots, 'для репетиции');
}
function renderPanel(){
  const M = party.match; if (!M || !shown('panel')) return;
  $('panelOpts').innerHTML = chase(M.options);
  $('panelList').innerHTML = (party.view?.pl ?? []).map(p => `<li style="--c:${heroOf(p.s).color}"><i></i><b>${heroOf(p.s).name}</b><small>${p.a ? 'отошёл · ' : ''}шагов ${p.steps}, пойман ${p.caught}</small></li>`).join('');
}
function setOption(k, v){ command.option(k, v); if (k !== 'bots') store.set('la-host', { ...store.get('la-host', {}), [k]: v }); emit('party:link', {}); }

// ---------- ученик
function renderSeat(){
  if (party.role !== 'client') return;
  const v = party.view, st = party.link.state, seated = mySlot() !== null, free = v ? v.max - v.pl.length : 0, B = $('seatBtn');
  $('seatCode').textContent = party.code;
  let text, btn = null;
  if (party.old) text = 'На телефоне старая версия игры. Обновите страницу.', btn = ['Обновить', () => location.reload()];
  else if (st === 'search') text = Date.now() - party.link.born > 9000 ? 'Ведущий не отвечает. Проверьте код и интернет: игра подключится сама.' : 'Ищем партию…';
  else if (st === 'lost') text = 'Связь прервалась. Восстанавливаем…';
  else if (!v) text = 'Подключаемся…';
  else if (free > 0) text = v.ph === 'play' ? 'Партия уже идёт, и есть свободное место.' : `В команде ${v.pl.length} из ${v.max}.`, btn = [v.ph === 'play' ? 'Присоединиться' : 'Занять место', takeSeatNow];
  else text = 'Все места заняты. Когда группа сменится, здесь появится кнопка.';
  $('seatText').textContent = text; B.hidden = !btn; if (btn){ B.textContent = btn[0]; B.onclick = btn[1]; }
  if (seated && shown('seat')) show(null); else if (!seated && !shown('seat') && st !== 'lost') { closeCard(); show('seat'); }
}
function takeSeatNow(){
  takeSeat();
  const el = document.documentElement;   // на Android заодно убираем строку браузера
  if (matchMedia('(pointer: coarse)').matches && el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
}

// ---------- карточка книги
function openCard(id){ card = { id, hint: '', wrong: null }; busy = false; $('card').classList.add('on'); syncFreeze(); renderCard(); }
export function closeCard(){ if (!card) return; card = null; $('card').classList.remove('on'); syncFreeze(); if (!input.frozen) emit('cmd:lock'); }
function renderCard(){
  if (!card) return;
  const s = party.view?.st.find(x => x.id === card.id), info = station(card.id); if (!s){ closeCard(); return; }
  if (card.step !== s.d){ if (card.step !== undefined && !card.mine) toast('Товарищ ответил раньше'); card.step = s.d; card.hint = ''; card.wrong = null; card.mine = false; busy = false; }
  $('card').style.setProperty('--c', info.color);
  $('cardTitle').innerHTML = `${iconSvg(info.icon, 26)}<b>${info.title}</b><span>${Array.from({ length: s.n }, (_, i) => `<i class="${i < s.d ? 'on' : ''}"></i>`).join('')}</span>`;
  const got = s.got.map(w => `<em>${esc(w)}</em>`).join('');
  $('cardBody').innerHTML = s.q
    ? `<p class="ask">${esc(s.q.p).replace(/_{2,}/g, '<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u>')}</p>${got && `<p class="got">Уже в книге: ${got}</p>`}
       <div class="opts">${s.q.o.map((o, i) => `<button data-i="${i}" ${busy ? 'disabled' : ''} class="${card.wrong === i ? 'no' : ''}"><kbd>${i + 1}</kbd>${esc(o)}</button>`).join('')}</div>
       <p class="hint" role="status">${busy ? 'Проверяем…' : esc(card.hint)}</p>`
    : `<p class="ask done">${iconSvg('check', 40)} Печать снята!</p><p class="got">${got}</p>`;
  if (!s.q) setTimeout(() => { if (card?.id === s.id) closeCard(); }, 1400);
}
function choose(i){
  const s = party.view?.st.find(x => x.id === card?.id); if (!s?.q || busy || !(i in s.q.o)) return;
  busy = true; card.pick = i; card.word = s.q.o[i]; card.line = s.q.p; renderCard(); answer(card.id, s.d, i);
}
function onResult(r){
  busy = false; if (!card) return;
  if (r.res === 'ok'){
    card.mine = true; card.wrong = null; card.hint = ''; play('ok');
    const said = card.line.split(/[.!?]\s+/).pop(); speak(/_{2,}/.test(said) && !/[а-яё]/i.test(said) ? said.replace(/_{2,}/, card.word) : card.word);
  } else if (r.res === 'wrong'){ card.wrong = r.option; card.hint = r.hint ? 'Подсказка: ' + r.hint : 'Попробуйте ещё раз.'; play('wrong'); }
  else if (r.res === 'lost') card.hint = 'Нет связи с ведущим. Попробуйте ещё раз.';
  else if (r.res === 'no') card.hint = 'Подойдите к книге ближе.';
  renderCard();
}

// ---------- счёт
function renderHud(){
  const v = party.view; if (!v) return;
  const slot = mySlot(), play = v.ph === 'play', left = v.st.filter(s => s.d < s.n).length;
  $('hud2').classList.toggle('on', play); $('panelBtn').style.display = play && party.role === 'host' ? 'inline-block' : 'none';
  $('seals').innerHTML = v.st.map(s => { const i = station(s.id), done = s.d >= s.n; return `<li style="--c:${i.color}" class="${done ? 'done' : ''}" title="${i.title}">${iconSvg(done ? 'check' : i.icon, 22)}<span>${Array.from({ length: s.n }, (_, k) => `<i class="${k < s.d ? 'on' : ''}"></i>`).join('')}</span></li>`; }).join('');
  let b = '';
  if (party.role === 'client' && slot !== null && v.ph === 'lobby') b = `Вы — <b style="color:${heroOf(slot).color}">${heroOf(slot).name}</b>. Пока ждём ведущего, попробуйте управление. <button id="unseat">Уступить место</button>`;
  else if (play && party.role !== 'host' && !left) b = '<b>Все три слова в книге. Бегите к парадной двери в зале!</b>';
  if ($('banner').dataset.t !== b){ $('banner').dataset.t = b; $('banner').innerHTML = b; $('banner').classList.toggle('on', !!b); const u = $('unseat'); if (u) u.onclick = leaveSeat; }
}
export function updatePartyUI(){
  if (!party.role) return;
  const v = party.view, s = Math.ceil(party.left ?? 0);
  if (s !== lastSecond){
    lastSecond = s; $('clock').textContent = mmss(s); $('clock').classList.toggle('soon', s <= 30);
    if (v?.ph === 'play' && s <= 10 && s > 0) play('tick');
    if (party.role === 'client'){ const st = party.link.state; $('link').textContent = st === 'lost' ? 'Нет связи, восстанавливаем…' : ''; }
    if (stopArmed && Date.now() - stopArmed > 3000){ stopArmed = 0; $('stopBtn').textContent = 'Завершить партию'; }
  }
}
function renderResult(){
  const v = party.view, r = v?.res; if (!r) return;
  const won = r.winner === 'students', keeper = party.role === 'host';
  $('resTitle').textContent = r.winner === 'stopped' ? 'Партия остановлена' : won ? (keeper ? 'Ученики сбежали!' : 'Вы сбежали!') : keeper ? 'Полночь. Победа Хранителя!' : 'Часы пробили полночь';
  $('resText').textContent = won ? `До последнего удара часов оставалось ${mmss(r.left)}. Дверь открывает ${heroOf(v.esc).name}.` : `Возвращено слов: ${r.solved} из ${v.st.length}.`;
  $('resWords').innerHTML = v.st.filter(s => s.got.length).map(s => `<li style="--c:${station(s.id).color}">${iconSvg(station(s.id).icon, 22)} ${s.got.map(esc).join(' · ')}</li>`).join('');
  $('resTeam').innerHTML = keeper ? v.pl.map(p => `<li style="--c:${heroOf(p.s).color}"><i></i><b>${heroOf(p.s).name}</b><small>верных ответов ${p.steps} · пойман ${p.caught}</small></li>`).join('') : '';
  $('resHost').hidden = !keeper; $('resSolo').hidden = party.role !== 'solo'; $('resWait').hidden = party.role !== 'client';
  $('result').classList.toggle('won', won);
}

function onView({ view: v, was }){
  if (was?.ph !== v.ph){
    if (v.ph === 'play'){ closeCard(); wasSolved = {}; if (party.role !== 'client' || mySlot() !== null) show(null); }
    if (v.ph === 'end'){ closeCard(); emit('cmd:clear-toast'); if (party.role !== 'client' || mySlot() !== null){ renderResult(); show('result'); play(v.res.winner === 'students' ? 'win' : 'lose'); } }
    if (v.ph === 'lobby' && was){ if (party.role === 'host') show('lobby'); else if (party.role === 'client') show(mySlot() === null ? 'seat' : null); }
  }
  renderHud(); renderCard(); renderSeat();
  if (shown('lobby')) renderHost(); renderPanel();
}
function onEvent(m){
  const me = mySlot(), who = m.s === undefined ? '' : heroOf(m.s).name, mine = me !== null && m.s === me, playing = party.role !== 'client' || me !== null;
  if (!playing) return;
  if (m.e === 'start'){ play('start'); toast(party.role === 'host' ? 'Часы пошли. Удачной охоты!' : 'Часы пошли! Верните три слова в книги.', 3); }
  else if (m.e === 'caught'){ if (mine){ play('caught'); emit('vibrate', { pattern: [60, 40, 60] }); } toast(mine ? 'Вас поймали! Снова в зале, 5 секунд защиты.' : `${who}: снова в зале`, mine ? 3 : 1.8); }
  else if (m.e === 'step' && !mine) toast(`${who}: слово найдено`);
  else if (m.e === 'solved'){ play('solved'); toast(`${station(m.id).title}: печать снята!`, 2.5); }
  else if (m.e === 'allsolved'){ play('allsolved'); toast(party.role === 'host' ? 'Все печати сняты: ученики бегут к выходу!' : 'Дверь открыта! Скорее к выходу!', 4); }
  else if (m.e === 'join' && party.role === 'host') play('join');
}

export function initPartyUI(sandbox){
  openSandbox = sandbox;
  on('party:view', onView); on('party:event', onEvent); on('party:result', onResult);
  on('party:link', () => { renderSeat(); if (shown('lobby')) renderHost(); });
  on('use', ({ point }) => {
    if (game.mode !== 'party' || party.role === 'host') return;
    if (point.type === 'book'){ if (!point.solved) openCard(point.id); }
    else if (point.open) tryExit();
    else toast('Не хватает: ' + party.view.st.filter(s => s.d < s.n).map(s => station(s.id).title).join(', '), 2.5);
  });
  on('key', ({ code }) => {
    if (!card) return;
    if (code === 'Escape' || code === 'KeyE') closeCard(); else if (/^(Digit|Numpad)[1-4]$/.test(code)) choose(+code.slice(-1) - 1);
  });
  $('cardBody').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) choose(+b.dataset.i); });
  $('cardClose').onclick = closeCard;
  $('codeForm').onsubmit = e => { e.preventDefault(); const c = cleanCode($('codeInput').value); if (c.length === 4) go('#join-' + c); else toast('В коде четыре знака, например K7RM'); };
  $('codeInput').oninput = e => { e.target.value = cleanCode(e.target.value); };
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
  $('lobby').addEventListener('click', e => { const o = e.target.closest('[data-opt]'), k = e.target.closest('[data-kick]'); if (o) setOption(o.dataset.opt, JSON.parse(o.dataset.val)); if (k) command.kick(k.dataset.kick); });
  $('panel').addEventListener('click', e => { const o = e.target.closest('[data-opt]'); if (o){ setOption(o.dataset.opt, JSON.parse(o.dataset.val)); renderPanel(); } });
  $('startBtn').onclick = () => { if (command.start()) emit('cmd:lock'); };
  $('newCode').onclick = () => { store.set('la-code', newCode()); route(); };
  $('panelBtn').onclick = () => { if (shown('panel')) show(null); else { show('panel'); renderPanel(); } };
  $('panelClose').onclick = () => { show(null); emit('cmd:lock'); };
  $('stopBtn').onclick = () => { if (stopArmed){ stopArmed = 0; $('stopBtn').textContent = 'Завершить партию'; command.stop(); } else { stopArmed = Date.now(); $('stopBtn').textContent = 'Точно завершить?'; } };
  $('againBtn').onclick = () => command.again(); $('nextBtn').onclick = () => command.next();
  $('soloStart').onclick = $('soloAgain').onclick = () => { if (party.view?.ph === 'end') command.again(); if (command.start()) emit('cmd:lock'); };
  const mute = $('hMute'), paint = () => { mute.textContent = isMuted() ? '🔇' : '🔊'; mute.setAttribute('aria-label', isMuted() ? 'Включить звук' : 'Выключить звук'); };
  mute.onclick = () => { setMuted(!isMuted()); paint(); }; paint();
  document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML = iconSvg(e.dataset.icon, 30); });
  addEventListener('hashchange', route);
  addEventListener('beforeunload', e => { if (party.role === 'host' && party.view?.ph === 'play') e.preventDefault(); });
}
