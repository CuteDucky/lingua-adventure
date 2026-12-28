import { input, game, player, prefs } from '../state.js';
import { on, emit } from '../events.js';
import { iconSvg, iconByCode } from '../icons.js';
import { STATIONS, LAYOUTS, isSafe } from '../mansion.js';
import { SPELLS, RULES, ACCESSORIES } from './rules.js';
import { play, speak, isMuted, setMuted } from '../sound.js';
import { party, host, join, leave, takeSeat, leaveSeat, answer, tryExit, command, mySlot, heroOf, myself, rescue, cast, throwBook, takeSecret, drink, wear, skill } from './session.js';

// Экраны партии: меню, лобби ведущего, ожидание ученика, карточка книги, счёт и итог.
const $ = id => document.getElementById(id);
// Меняем разметку, только если она другая: иначе нажатие, попавшее на перерисовку, пропало бы
const html = (id, text) => { const e = $(id); if (e._html !== text){ e._html = text; e.innerHTML = text; } };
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
function syncFreeze(){ document.body.classList.toggle('reading', !!card); player.reading = !!card; input.frozen = !!card || [...document.querySelectorAll('.screen.on')].length > 0; if (input.frozen && document.pointerLockElement) document.exitPointerLock(); }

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
      party.match.reseed(true); renderHost(); show('lobby');
    } else if (h === '#solo'){ await host({ solo: true }); party.match.reseed(true); drawBrief(); show('brief'); }
    else { leave(); emit('menu', {}); show('home'); }
  } catch (e) { console.error(e); leave(); emit('menu', {}); show('home'); toast('Не удалось загрузить задания. Проверьте интернет и обновите страницу.', 6); }
}

// ---------- одиночная игра
function drawBrief(){ const o = party.match.options; html('soloOpts', seg('patrols', 'Призраки', [[0, 'нет'], [1, '1'], [2, '2']], o.patrols) + seg('hearts', 'Сердец', [1, 2, 3].map(n => [n, n]), o.hearts) + seg('minutes', 'Минут', [6, 10, 20].map(n => [n, n]), o.minutes)); }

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
  $('hostNet').textContent = party.replaced ? 'Партия открыта в другом окне. Закройте лишнее и обновите страницу.' : !ok ? 'Соединяемся…' : party.urls ? `Игра идёт через этот ноутбук. Телефонов открыло страницу: ${party.seen ?? 0}.` : 'На связи. Телефонам нужен любой интернет.';
  $('help2').hidden = !party.urls; $('allowBtn').hidden = !party.win;
  const o = M.options, pl = v?.pl ?? [];
  html('seats', Array.from({ length: o.max }, (_, s) => {
    const p = pl.find(q => q.s === s), h = heroOf(s);
    return p ? `<li style="--c:${h.color}"><i></i><b>${h.name}</b><small>${p.b ? 'бот' : p.a ? 'отошёл' : party.link.kind(p.id) === 'direct' ? 'на связи, напрямую' : 'на связи'}</small><button data-kick="${esc(p.id)}" aria-label="Освободить место ${h.name}">✕</button></li>`
      : `<li class="free"><i></i><b>свободно</b></li>`;
  }).join(''));
  const live = pl.filter(p => !p.a).length;
  $('startBtn').disabled = !live; $('startBtn').textContent = live ? `Начать: ${live} ${plural(live, 'игрок', 'игрока', 'игроков')}` : 'Ждём учеников';
  const max = M.pairsMax();
  html('hostOpts', seg('minutes', 'Минут на побег', [4, 5, 6, 7, 8].map(n => [n, n]), o.minutes) + seg('max', 'Мест в группе', [3, 4, 5, 6].map(n => [n, n]), o.max)
    + (M.sets.length > 1 ? seg('set', 'Задания', M.sets.map(s => [s.id, esc(s.title)]), o.set) : `<div class="row"><span>Задания</span><em>${esc(M.sets[0].title)}</em></div>`)
    + (max > 1 ? seg('pairs', 'Слов на книгу', Array.from({ length: Math.min(4, max) }, (_, i) => [i + 1, i + 1]), o.pairs) : '')
    + seg('hearts', 'Сердец у ученика', [1, 2, 3].map(n => [n, n]), o.hearts)
    + `<div class="row"><span>Мебель</span><div class="lays">${LAYOUTS.map((r, i) => `<button data-lay="${i}">${r.room}: <b>${o.layout[i]}</b></button>`).join('')}<button data-lay="mix">Перемешать · ${o.layout.split('-')[1] ?? ''}</button></div></div>`
    + seg('role', 'Вы играете за', [['keeper', 'Хранителя'], ['watch', 'наблюдателя']], o.role) + seg('skills', 'Умения Хранителя', [[true, 'есть'], [false, 'нет']], o.skills) + chase(o)
    + seg('bots', 'Ученики-боты', [0, 1, 2, 3, 4].map(n => [n, n || 'нет']), o.bots, 'для репетиции'));
}
function renderPanel(){
  const M = party.match; if (!M || !shown('panel')) return;
  html('panelOpts', chase(M.options));
  html('panelList', (party.view?.pl ?? []).map(p => `<li style="--c:${heroOf(p.s).color}"><i></i><b>${heroOf(p.s).name}</b><small>${p.a ? 'отошёл · ' : ''}${p.j ? 'в клетке · ' : ''}сердец ${p.h}, слов ${p.words}${p.o ? ', вышел' : ''}</small></li>`).join(''));
}
function setOption(k, v){ command.option(k, v); if (k !== 'bots') store.set('la-host', { ...store.get('la-host', {}), [k]: v }); emit('party:link', {}); }

// ---------- ученик
function renderSeat(){
  if (party.role !== 'client') return;
  const v = party.view, st = party.link.state, seated = mySlot() !== null, free = v ? v.max - v.pl.length : 0, B = $('seatBtn');
  $('seatCode').textContent = party.code;
  let text, btn = null;
  if (party.old) text = 'На телефоне старая версия игры. Обновите страницу.', btn = ['Обновить', () => { location.href = location.pathname + '?v=' + Date.now() + location.hash; }];
  else if (st === 'search') text = Date.now() - party.link.born > 9000 ? 'Ведущий не отвечает. Проверьте код и интернет: игра подключится сама.' : 'Ищем партию…';
  else if (st === 'lost') text = 'Связь прервалась. Восстанавливаем…';
  else if (!v) text = 'Подключаемся…';
  else if (free > 0) text = v.ph === 'play' ? 'Партия уже идёт, и есть свободное место.' : `В команде ${v.pl.length} из ${v.max}.`, btn = [v.ph === 'play' ? 'Присоединиться' : 'Занять место', takeSeatNow];
  else text = 'Все места заняты. Когда группа сменится, здесь появится кнопка.';
  $('seatText').textContent = text; B.hidden = !btn; if (btn){ B.textContent = btn[0]; B.onclick = btn[1]; }
  if (seated && shown('seat')){ show(null); const n = store.get('la-wear', 0); if (n) wear(n); } else if (!seated && !shown('seat') && !shown('settings') && st !== 'lost') { closeCard(); show('seat'); }
}
function takeSeatNow(){
  takeSeat();
  const el = document.documentElement;   // на Android заодно убираем строку браузера
  if (matchMedia('(pointer: coarse)').matches && el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
}

// ---------- карточка: книга, слово пленника или заклинание
const picture = pic => !pic ? '' : pic[0] === '#' ? iconSvg(iconByCode(pic), 64) : `<span>${esc(pic)}</span>`;
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const keyboard = sp => ROWS.map((r, i) => `<div>${[...r].map(k => `<button data-k="${k}">${k}</button>`).join('')}${i === 2 ? `${sp ? '<button data-k=" " class="wide" aria-label="Пробел">␣</button><button data-k="-">-</button>' : ''}<button data-k="back" class="wide" aria-label="Стереть">⌫</button>` : ''}</div>`).join('');

function openCard(where){ card = { where, text: '', hint: '', wrong: null, sample: null }; busy = false; $('card').classList.add('on'); syncFreeze(); renderCard(); }
export function closeCard(){ if (!card) return; card = null; $('card').classList.remove('on'); syncFreeze(); if (!input.frozen) emit('cmd:lock'); }
function taskOf(){
  if (card.where === 'magic') return { k: 'type' };
  if (card.where === 'cage') return myself()?.j ?? null;
  if (card.where === 'riddle') return myself()?.rq ?? null;
  if (card.where === 'shop') return myself()?.bn === 1 ? { k: 'shop' } : null;
  return party.view?.st.find(x => x.id === card.where)?.q ?? null;
}
function renderCard(){
  if (!card) return;
  const { where } = card, info = station(where), s = info && party.view?.st.find(x => x.id === where), t = taskOf();
  if (info && !s || !info && !t){ closeCard(); return; }
  if (s && card.step !== s.d){
    if (card.step !== undefined && !card.mine) toast('Товарищ ответил раньше');
    Object.assign(card, { step: s.d, hint: '', wrong: null, mine: false, text: '', sample: null, show: false, pickd: null }); busy = false;
  }
  $('card').style.setProperty('--c', info?.color ?? { magic: '#b07cf0', riddle: '#ff6ad5', shop: '#ff5d73' }[where] ?? '#4fe0d0');
  html('cardTitle', info ? `${iconSvg(info.icon, 26)}<b>${info.title}</b><span>${Array.from({ length: s.n }, (_, i) => `<i class="${i < s.d ? 'on' : ''}"></i>`).join('')}</span>`
    : where === 'riddle' ? `${iconSvg('scroll', 26)}<b>Трудная страница</b>` : where === 'shop' ? `${iconSvg('heart', 26)}<b>Лавка зелий</b>`
    : where === 'magic' ? `${iconSvg('shield', 26)}<b>Магия: зарядов ${myself()?.c ?? 0}</b>` : `${iconSvg('book', 26)}<b>Вы в книге</b><em id="cageT"></em>`);
  const got = s?.got.length ? `<p class="got">Уже в книге: ${s.got.slice(-2).map(w => `<em>${esc(w)}</em>`).join('')}</p>` : '';
  if (!t){ html('cardBody', `<p class="ask done">${iconSvg('check', 40)} Печать снята!</p>${got}`); setTimeout(() => { if (card?.where === where) closeCard(); }, 1400); return; }
  if (t.k === 'shop'){
    const me = myself(), full = [me.h >= RULES.maxHearts, me.c >= RULES.charges];
    html('cardBody', `<p class="ask small">Попросите по-английски, потом нажмите сами</p><div class="potions">
      <button data-drink="heart" ${full[0] ? 'disabled' : ''}>${iconSvg('heart', 44)}<b>+1 сердце</b><q>May I have a healing potion, please?</q><small>${full[0] ? 'Сердца уже полны' : `Сейчас ${me.h} из ${RULES.maxHearts}`}</small></button>
      <button data-drink="mana" ${full[1] ? 'disabled' : ''}>${iconSvg('gem', 44)}<b>+1 заряд магии</b><q>A mana potion, please.</q><small>${full[1] ? 'Заряды уже полны' : `Сейчас ${me.c} из ${RULES.charges}`}</small></button></div>
      <p class="hint">${full[0] && full[1] ? 'Всё полно. Право на зелье останется за вами: вернитесь позже.' : 'Одно зелье за партию.'}</p>`); return;
  }
  if (t.k === 'order'){
    card.pickd ??= [];
    html('cardBody', `<p class="ask small">${esc(t.p)}</p><p class="line">${card.pickd.map((i, n) => `<button data-off="${n}">${esc(t.o[i])}</button>`).join('') || '&nbsp;'}</p>
      <div class="opts words">${t.o.map((o, i) => `<button data-word="${i}" ${busy || card.pickd.includes(i) ? 'disabled' : ''}><kbd>${i + 1}</kbd>${esc(o)}</button>`).join('')}</div>
      <div class="send"><button class="main" id="sendOrder" ${busy || card.pickd.length < t.o.length ? 'disabled' : ''}>${busy ? 'Проверяем…' : 'Готово'}</button></div><p class="hint" role="status">${esc(card.hint)}</p>`); return;
  }
  if (t.k === 'pick') html('cardBody', `<p class="ask">${esc(t.p).replace(/_{2,}/g, '<u>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;</u>')}</p>${got}
      <div class="opts">${t.o.map((o, i) => `<button data-i="${i}" ${busy ? 'disabled' : ''} class="${card.wrong === i ? 'no' : ''}"><kbd>${i + 1}</kbd>${esc(o)}</button>`).join('')}</div>
      <p class="hint" role="status">${busy ? 'Проверяем…' : esc(card.hint)}</p>`);
  else {
    const top = where === 'magic'
      ? `<div class="spells">${Object.values(SPELLS).map(q => `<div>${iconSvg(q.pic, 44)}<small>${q.hint}</small></div>`).join('')}</div><p class="ask small">Напишите заклинание по-английски</p>`
      : `<div class="pic">${picture(t.pic)}</div><p class="ask small">${esc(t.p)}</p>`;
    html('cardBody', `<div class="type"><div class="task">${top}<div class="word" id="word"></div>
        <div class="send"><button class="main" id="sendWord" ${busy ? 'disabled' : ''}>${busy ? 'Проверяем…' : 'Готово'}</button><button id="askWord" ${card.sample ? '' : 'hidden'}>? Образец</button></div></div>
      <div class="keys">${keyboard(t.sp)}</div></div><p class="hint" role="status">${esc(card.show ? 'Образец: ' + card.sample : card.hint || (document.body.classList.contains('touch') ? '' : 'Печатайте латиницей, Enter — готово. Раскладка не важна.'))}</p>`);
    renderWord();
  }
}
function renderWord(){ const w = $('word'); if (w) w.innerHTML = [...card.text].map(c => `<b>${c === ' ' ? '&nbsp;' : esc(c)}</b>`).join('') + '<i></i>'; }
function typeKey(k){
  if (!card || busy || taskOf()?.k !== 'type') return;
  if (k === 'back') card.text = card.text.slice(0, -1); else if (card.text.length < 20) card.text += k;
  if (card.show){ card.show = false; card.hint = ''; renderCard(); } else renderWord();   // образец прячется, как только продолжили писать
}
function pickWord(i){ const t = taskOf(); if (t?.k !== 'order' || busy || !(i in t.o) || card.pickd.includes(i)) return; card.pickd.push(i); card.hint = ''; renderCard(); }
function dropWord(n = card.pickd.length - 1){ if (busy || !card.pickd?.length) return; card.pickd.splice(n, 1); renderCard(); }
function sendOrder(){ const t = taskOf(); if (t?.k !== 'order' || busy || card.pickd.length < t.o.length) return; busy = true; const text = card.pickd.map(i => t.o[i]).join(' '); card.line = null; renderCard(); answer(card.where, card.step ?? 0, text); }
function sendWord(){ if (!card || busy || !card.text.trim()) return; busy = true; card.line = null; const text = card.text; renderCard(); answer(card.where, card.step ?? 0, text); }   // line — фраза для озвучки, у слова её нет
function choose(i){
  const t = taskOf(); if (t?.k !== 'pick' || busy || !(i in t.o)) return;
  busy = true; card.line = t.p; renderCard(); answer(card.where, card.step, i);
}
function onResult(r){
  busy = false; if (!card) return;
  if (r.res === 'ok'){
    card.mine = true; card.wrong = null; card.hint = ''; play('ok');
    const line = (card.line ?? '').split(/[.!?]\s+/).pop(); speak(/_{2,}/.test(line) && !/[а-яё]/i.test(line) ? line.replace(/_{2,}/, r.word) : r.word);
    if (card.where === 'riddle'){ closeCard(); return; }
    if (card.where === 'magic'){ closeCard(); toast({ shield: 'Щит готов: применяйте на бегу', freeze: 'Мороз готов: примените и бросайте книгу', fire: 'Огонь готов: подожгитесь рядом с Хранителем и коснитесь его' }[r.word], 3); return; }
  } else if (r.res === 'wrong'){
    card.wrong = r.value; card.sample = r.sample ?? null; card.pickd = card.pickd && []; play('wrong');
    card.hint = (r.hint ? 'Подсказка: ' + r.hint : 'Попробуйте ещё раз.') + (r.len ? ` Букв: ${r.len}.` : '');
  } else if (r.res === 'lost') card.hint = 'Нет связи с ведущим. Попробуйте ещё раз.';
  else if (r.res === 'no') card.hint = card.where === 'magic' ? 'Магию готовят в зале или у книги.' : 'Подойдите к книге ближе.';
  renderCard();
}

// ---------- счёт
function renderHud(){
  const v = party.view; if (!v) return;
  const slot = mySlot(), me = myself(), play = v.ph === 'play', left = v.st.filter(s => s.d < s.n).length;
  $('hud2').classList.toggle('on', play); $('panelBtn').style.display = play && party.role === 'host' ? 'inline-block' : 'none';
  html('seals', v.st.map(s => { const i = station(s.id), done = s.d >= s.n; return `<li style="--c:${i.color}" class="${done ? 'done' : ''}" title="${i.title}">${iconSvg(done ? 'check' : i.icon, 22)}<span>${s.d}/${s.n}</span></li>`; }).join(''));
  html('hearts', play && me ? Array.from({ length: RULES.maxHearts }, (_, i) => `<i class="${i < me.h ? 'on' : ''}">${iconSvg('heart', 18)}</i>`).join('') : '');
  const team = v.pl.filter(p => !p.b).length ? v.pl.filter(p => !p.b) : v.pl, out = team.filter(p => p.o).length;
  $('outs').textContent = play && !left ? `Вышли ${out}/${team.length}` : '';
  let b = '';
  if (party.role === 'client' && slot !== null && v.ph === 'lobby') b = `Вы — <b style="color:${heroOf(slot).color}">${heroOf(slot).name}</b>. Пока ждём ведущего, попробуйте управление.<br><button id="wear">Сменить образ: ${ACCESSORIES[me?.ac ?? 0]}</button> <button id="unseat">Уступить место</button>`;
  else if (play && party.role !== 'host' && me?.j) b = 'Книга выбросит вас сама, но слово или товарищ помогут быстрее.';
  else if (play && party.role !== 'host' && me?.o) b = `<b>Вы на свободе!</b> Вас не видно, но карту видно вам: подсказывайте голосом. Вышли ${out} из ${team.length}.`;
  else if (play && party.role !== 'host' && !left) b = '<b>Печати сняты! Выйти должны все: бегите к парадной двери в зале.</b>';
  else if (play && party.role !== 'host' && me?.bn === 1) b = 'Вы заслужили зелье! Попросите его в лавке, в зале.';
  else if (party.role === 'host' && v.ph === 'lobby' && !shown('lobby') && !shown('settings')) b = 'Прогулка по особняку. <b>Tab</b> — вернуться в лобби.';
  if (card) b = '';
  if ($('banner').dataset.t !== b){ $('banner').dataset.t = b; $('banner').innerHTML = b; $('banner').classList.toggle('on', !!b); const u = $('unseat'); if (u) u.onclick = leaveSeat; const w = $('wear'); if (w) w.onclick = () => { const n = ((myself()?.ac ?? 0) + 1) % ACCESSORIES.length; store.set('la-wear', n); wear(n); }; }
}
// Бросок и магия: перезарядка, заряды, готовое заклинание
const kitShown = {};
function kit(key, value, apply){ if (kitShown[key] !== value){ kitShown[key] = value; apply(value); } }
function updateKit(){
  const K = party.skill;
  kit('keeper', !!K, v => { document.body.classList.toggle('keeper', v); if (v){ html('kitThrow', '<kbd>ЛКМ</kbd> Тс-с!'); html('bAttackL', 'Тс-с!'); } else { html('kitThrow', '<kbd>ЛКМ</kbd> Бросить книгу'); html('bAttackL', 'Бросить'); } kitShown.magic = null; });
  if (K){
    kit('on', true, v => document.body.classList.toggle('kit', v));
    kit('reload', K.hush.toFixed(2), v => { $('bAttack').style.setProperty('--cd', v); $('kitThrow').style.setProperty('--cd', v); });
    kit('magic', K.lock.toFixed(2), v => { html('bMagicL', 'Запереть'); html('kitMagic', '<kbd>Q</kbd> Запереть дверь'); for (const id of ['bMagic', 'kitMagic']){ $(id).style.setProperty('--cd', v); $(id).classList.remove('ready', 'dim'); } });
    kit('fx', party.fx ?? 0, v => { $('pages').className = v & 8 ? 'fire' : v & 2 ? 'ice' : v & 1 ? 'on' : ''; });
    return;
  }
  const me = myself(), on = party.view?.ph === 'play' && !!me && !me.j && !me.o, wait = Math.max(0, (player.reloadAt - performance.now()) / 1000 / RULES.reload);
  kit('on', on, v => document.body.classList.toggle('kit', v));
  kit('reload', wait.toFixed(2), v => { $('bAttack').style.setProperty('--cd', v); $('kitThrow').style.setProperty('--cd', v); });
  const ready = me?.m, text = ready === 'armed' ? 'Мороз в книге' : ready === 'shield' ? 'Включить щит' : ready === 'freeze' ? 'Зарядить мороз' : ready === 'fire' ? 'Поджечься' : 'Магия', state = `${text}|${me?.c}|${ready || isSafe(game.level, player.pos.x, player.pos.z)}`;
  kit('magic', state, () => {
    const dots = '●'.repeat(me?.c ?? 0) + '○'.repeat(Math.max(0, RULES.charges - (me?.c ?? 0)));
    html('bMagicL', `${text}<br>${dots}`); html('kitMagic', `<kbd>Q</kbd> ${text} ${dots}`);
    for (const id of ['bMagic', 'kitMagic']){ $(id).classList.toggle('ready', !!ready); $(id).classList.toggle('dim', !ready && !(me?.c && isSafe(game.level, player.pos.x, player.pos.z))); }
  });
  kit('fx', party.role === 'host' ? party.fx ?? 0 : 0, v => { $('pages').className = v & 8 ? 'fire' : v & 2 ? 'ice' : v & 1 ? 'on' : ''; });
  const c = $('cageT'); if (c && me?.j) kit('cage', Math.ceil(Math.max(0, cageEnd - performance.now()) / 1000), v => { c.textContent = `книга чихнёт через ${v} с`; });
}
let cageEnd = 0;

export function updatePartyUI(){
  if (!party.role) return;
  updateKit();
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
  const won = r.winner === 'students', part = r.winner === 'partial', keeper = party.role === 'host', mine = v.pl.find(p => p.id === party.me);
  $('resTitle').textContent = r.winner === 'stopped' ? 'Партия остановлена' : won ? (keeper ? 'Ученики сбежали!' : r.of > 1 ? 'Вся команда на свободе!' : 'Вы сбежали!') : part ? `Вышли ${r.out} из ${r.of}` : keeper ? 'Полночь. Победа Хранителя!' : 'Часы пробили полночь';
  $('resText').textContent = won ? `До последнего удара часов оставалось ${mmss(r.left)}. ` : part ? `${!keeper && mine ? (mine.o ? 'Вы успели! ' : 'Вас ждёт последний шанс у доски. ') : ''}Печатей снято: ${r.solved} из ${v.st.length}.` : `Возвращено слов: ${r.solved} из ${v.st.length}.`;
  html('resWords', v.st.filter(s => s.got.length).map(s => `<li style="--c:${station(s.id).color}">${iconSvg(station(s.id).icon, 22)} ${s.got.map(esc).join(' · ')}</li>`).join(''));
  const deeds = p => [p.words && `слов ${p.words}`, p.acts && `действий ${p.acts}`, p.rescues && `спасений ${p.rescues}`, p.hits && `попаданий ${p.hits}`].filter(Boolean).join(' · ') || 'держал оборону';
  html('resTeam', v.pl.map(p => `<li style="--c:${heroOf(p.s).color}"><i></i><b>${heroOf(p.s).name}</b><small>${deeds(p)}</small></li>`).join(''));
  const word = v.st.find(q => q.got.length)?.got[0] ?? 'key', stuck = v.pl.filter(p => !p.o && !p.b).map(p => p.s);   // реванш — каждому, кто не вышел
  $('resBoss').hidden = !keeper || r.winner === 'stopped' || !stuck.length;
  html('resBoss', `<b>BOSS LEVEL</b><p>Последний шанс: ${stuck.map(q => heroOf(q).name).join(', ')}. Спросите устно, кто хочет сыграть за приз.</p><ul><li>Easy: What is this? — A ${esc(word)}.</li><li>Medium: Spell the word for this. — ${esc([...word.toUpperCase()].join('-'))}.</li><li>Hard: How did you help your team?</li></ul>`);
  $('resHost').hidden = !keeper; $('resSolo').hidden = party.role !== 'solo'; $('resWait').hidden = party.role !== 'client';
  $('result').classList.toggle('won', won || part);
}

function onView({ view: v, was }){
  if (was?.ph !== v.ph){
    if (v.ph === 'play'){ closeCard(); wasSolved = {}; if (party.role !== 'client' || mySlot() !== null) show(null); }
    if (v.ph === 'end'){ closeCard(); emit('cmd:clear-toast'); if (party.role !== 'client' || mySlot() !== null){ renderResult(); show('result'); play(['students', 'partial'].includes(v.res.winner) ? 'win' : 'lose'); } }
    if (v.ph === 'lobby' && was){ if (party.role === 'host') show('lobby'); else if (party.role === 'client') show(mySlot() === null ? 'seat' : null); }
  }
  const now = v.pl.find(p => p.id === party.me)?.j, before = was?.pl.find(p => p.id === party.me)?.j;
  if (now){ cageEnd = performance.now() + now.t * 1000; kitShown.cage = null; if (!before && v.ph === 'play' && !shown('panel')) openCard('cage'); }
  renderHud(); renderCard(); renderSeat();
  if (shown('lobby')) renderHost(); renderPanel();
}
function onEvent(m){
  const me = mySlot(), who = m.s === undefined ? '' : heroOf(m.s).name, mine = me !== null && m.s === me, playing = party.role !== 'client' || me !== null;
  if (!playing) return;
  if (m.e === 'start'){ play('start'); toast(party.role === 'host' ? (party.match.options.role === 'keeper' ? (party.match.options.skills ? 'Ловите касанием! ЛКМ — «Тс-с!», Q — запереть дверь.' : 'Часы пошли. Ловите касанием!') : 'Часы пошли!') : 'Часы пошли! Выполните задания трёх книг.', 3); }
  else if (m.e === 'caught'){ if (mine){ play('caught'); emit('vibrate', { pattern: [60, 40, 60] }); } toast(mine ? 'Вас поймали! Напишите слово, чтобы выбраться.' : party.role === 'host' ? `${who} в книге!` : `${who} в клетке. TEAM UP!`, 2.5); }
  else if (m.e === 'hush'){ play('shush'); if (m.hit.includes(me)){ emit('vibrate', { pattern: 60 }); toast('«Тс-с!» Вы бежите медленнее'); } else if (party.role === 'host' && m.hit.length) toast(`Шикнули: ${m.hit.map(q => heroOf(q).name).join(', ')}`); }
  else if (m.e === 'lock'){ play('door'); if (party.role !== 'host') toast('Хранитель запер дверь. Её можно выбить рывком!', 2.5); else toast('Дверь заперта на 8 секунд'); }
  else if (m.e === 'hurt'){ if (mine){ play('caught'); emit('vibrate', { pattern: 80 }); toast(`Минус сердце! Осталось ${m.h}. 5 секунд защиты.`, 2.5); } else if (party.role === 'host') toast(`${who} теряет сердце`); }
  else if (m.e === 'out'){ play('solved'); toast(mine ? 'Вы вышли! Помогайте голосом.' : `${who} на свободе!`, 2.5); }
  else if (m.e === 'boon'){ if (mine){ play('allsolved'); toast('Право на зелье! Лавка — в зале.', 3); } else toast(`${who}: ${m.how === 'secret' ? 'золотая закладка' : 'трудная страница'}!`); }
  else if (m.e === 'drink'){ if (mine) play('shield'); toast(mine ? (m.k === 'heart' ? 'Сердце вернулось' : 'Заряд магии вернулся') : `${who} пьёт зелье`); }
  else if (m.e === 'free'){ play('join'); if (mine) emit('cmd:clear-toast'); toast(mine ? { word: 'Верное слово! 5 секунд защиты.', friend: `${heroOf(m.by).name} вас спасает! 5 секунд защиты.`, time: 'Апчхи! Книга вас выбросила. 5 секунд защиты.' }[m.how] : m.how === 'friend' ? `${heroOf(m.by).name} спасает: ${who} на свободе` : `${who} на свободе`, 2.5); }
  else if (m.e === 'whoosh') play('throw');
  else if (m.e === 'hit'){ play(m.im ? 'door' : m.ice ? 'freeze' : 'shush'); if (m.im) toast(mine ? 'Хранитель пока неуязвим' : ''); else toast(m.ice ? `${who}: заморозка!` : `${who} попадает книгой. «Тс-с!»`); }
  else if (m.e === 'cast') { if (m.spell === 'shield') play('shield'); if (!mine) toast(`${who}: MAGIC ACTIVE`); else if (m.spell === 'freeze') toast('Мороз в книге. Бросайте!'); else if (m.spell === 'fire') toast('Вы горите 6 секунд! Коснитесь Хранителя!', 3); if (m.spell === 'fire') play('fire'); }
  else if (m.e === 'burn'){ play('burn'); toast(party.role === 'host' && m.k === 'keeper' ? `${who} поджигает вас! 3 секунды вы бессильны` : mine ? 'Хранитель горит! Бегите!' : `${who} поджигает ${m.k === 'keeper' ? 'Хранителя' : 'призрака'}!`, 2.5); }
  else if (m.e === 'step' && !mine) toast(`${who}: слово написано`);
  else if (m.e === 'solved'){ play('solved'); toast(`${station(m.id).title}: печать снята!`, 2.5); }
  else if (m.e === 'allsolved'){ play('allsolved'); toast(party.role === 'host' ? 'Все печати сняты: ученики бегут к выходу!' : 'Дверь открыта! Выйти должны все!', 4); }
  else if (m.e === 'join' && party.role === 'host'){ play('join'); if (!shown('lobby')) toast(`${who} занимает место`); }
}

export function initPartyUI(sandbox){
  openSandbox = sandbox;
  on('party:view', onView); on('party:event', onEvent); on('party:result', onResult);
  on('party:link', () => { renderSeat(); if (shown('lobby')) renderHost(); });
  on('use', ({ point }) => {
    if (game.mode !== 'party' || party.role === 'host') return;
    if (point.type === 'book'){ if (!point.solved) openCard(point.id); }
    else if (point.type === 'cage'){ if (myself()?.j) openCard('cage'); else rescue(); }
    else if (point.type === 'secret') takeSecret();
    else if (point.type === 'riddle' || point.type === 'shop') openCard(point.type);
    else if (point.open) tryExit();
    else toast('Не хватает: ' + party.view.st.filter(s => s.d < s.n).map(s => station(s.id).title).join(', '), 2.5);
  });
  on('key', ({ code }) => {
    if (!card) return;
    if (code === 'Escape') closeCard();
    else if (taskOf()?.k === 'order'){ if (/^(Digit|Numpad)[1-9]$/.test(code)) pickWord(+code.slice(-1) - 1); else if (code === 'Backspace') dropWord(); else if (/Enter$/.test(code)) sendOrder(); }
    else if (/^(Digit|Numpad)[1-4]$/.test(code)) choose(+code.slice(-1) - 1);
    else if (/^Key[A-Z]$/.test(code)) typeKey(code[3].toLowerCase());   // по месту клавиши: русская раскладка не мешает
    else if (code === 'Backspace') typeKey('back'); else if (code === 'Space') typeKey(' '); else if (code === 'Minus') typeKey('-'); else if (code === 'Quote') typeKey("'");
    else if (code === 'Enter' || code === 'NumpadEnter') sendWord();
  });
  $('cardBody').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.word) pickWord(+b.dataset.word); else if (b.dataset.off) dropWord(+b.dataset.off); else if (b.id === 'sendOrder') sendOrder();
    else if (b.dataset.drink){ drink(b.dataset.drink); closeCard(); }
    else if (b.dataset.i) choose(+b.dataset.i); else if (b.id === 'sendWord') sendWord(); else if (b.id === 'askWord'){ card.show = true; renderCard(); }
  });
  $('cardBody').addEventListener('pointerdown', e => { const k = e.target.closest('[data-k]'); if (k){ e.preventDefault(); typeKey(k.dataset.k); } });
  on('throw', shot => {
    if (game.mode !== 'party') return;
    if (party.role === 'host'){ skill.hush(); return; }
    if (throwBook(shot) === 'book') toast('Рядом с книгой бросать нельзя');
  });
  on('magic', () => {
    if (party.role === 'host'){ if (party.skill && !party.skill.lock && skill.lock() === null) toast('Рядом нет двери, которую можно запереть'); return; }
    const me = myself(); if (game.mode !== 'party' || !me || me.j || me.o || party.view.ph !== 'play') return;
    if (me.m === 'armed') toast('Мороз уже в книге. Бросайте!');
    else if (me.m) cast();
    else if (me.c <= 0) toast('Заряды магии закончились');
    else if (!isSafe(game.level, player.pos.x, player.pos.z)) toast('Магию готовят в зале или у книги');
    else openCard('magic');
  });
  $('cardClose').onclick = closeCard;
  $('codeForm').onsubmit = e => { e.preventDefault(); const c = cleanCode($('codeInput').value); if (c.length === 4) go('#join-' + c); else toast('В коде четыре знака, например K7RM'); };
  $('codeInput').oninput = e => { e.target.value = cleanCode(e.target.value); };
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));
  $('lobby').addEventListener('click', e => { const o = e.target.closest('[data-opt]'), k = e.target.closest('[data-kick]'); if (o) setOption(o.dataset.opt, JSON.parse(o.dataset.val)); if (k) command.kick(k.dataset.kick);
    const l = e.target.closest('[data-lay]'); if (l){ const now = [...party.match.options.layout]; if (l.dataset.lay === 'mix'){ for (let i = 0; i < 3; i++) now[i] = Math.random() < 0.5 ? 'A' : 'B'; now.splice(3, now.length, '-' + (10000 + Math.floor(Math.random() * 90000))); } else now[l.dataset.lay] = now[l.dataset.lay] === 'A' ? 'B' : 'A'; setOption('layout', now.join('')); }
  });
  $('panel').addEventListener('click', e => { const o = e.target.closest('[data-opt]'); if (o){ setOption(o.dataset.opt, JSON.parse(o.dataset.val)); renderPanel(); } });
  $('soloOpts').addEventListener('click', e => { const o = e.target.closest('[data-opt]'); if (o){ command.option(o.dataset.opt, JSON.parse(o.dataset.val)); drawBrief(); } });
  $('startBtn').onclick = () => { if (command.start()) emit('cmd:lock'); };
  $('quizLink').onclick = () => { location.href = 'quiz.html'; };
  $('strollBtn').onclick = () => { show(null); emit('cmd:lock'); renderHud(); };
  $('allowBtn').onclick = async () => {
    const say = t => { $('allowSay').textContent = t; }; say('Ответьте на вопрос Windows…');
    try { const r = await fetch('/allow', { method: 'POST' }); say(r.ok ? 'Доступ открыт. Попробуйте на телефоне ещё раз.' : await r.text()); } catch (_) { say('Программа не отвечает. Проверьте, открыто ли её окно.'); }
  };
  $('newCode').onclick = () => { store.set('la-code', newCode()); route(); };
  const panel = () => {
    if (party.role === 'host' && party.view?.ph === 'lobby'){ show('lobby'); renderHud(); renderHost(); return; }   // конец прогулки
    if (party.role !== 'host' || party.view?.ph !== 'play') return; if (shown('panel')){ show(null); emit('cmd:lock'); } else { show('panel'); renderPanel(); } };
  $('panelBtn').onclick = panel; on('cmd:panel', panel);
  $('panelClose').onclick = () => { show(null); emit('cmd:lock'); };
  $('stopBtn').onclick = () => { if (stopArmed){ stopArmed = 0; $('stopBtn').textContent = 'Завершить партию'; command.stop(); } else { stopArmed = Date.now(); $('stopBtn').textContent = 'Точно завершить?'; } };
  $('againBtn').onclick = () => command.again(); $('nextBtn').onclick = () => command.next();
  $('soloStart').onclick = $('soloAgain').onclick = () => { if (party.view?.ph === 'end') command.again(); if (command.start()) emit('cmd:lock'); };
  const mute = $('hMute'), paint = () => { mute.textContent = isMuted() ? '🔇' : '🔊'; mute.setAttribute('aria-label', isMuted() ? 'Включить звук' : 'Выключить звук'); };
  mute.onclick = () => { setMuted(!isMuted()); paint(); }; paint();
  // личные настройки
  Object.assign(prefs, store.get('la-prefs', {}));
  const drawSet = () => { document.body.classList.toggle('lefty', prefs.lefty); html('setOpts', seg('look', 'Камера', [[0.6, 'медленно'], [1, 'обычно'], [1.6, 'быстро']], prefs.look) + seg('lefty', 'Кнопки', [[false, 'справа'], [true, 'слева']], prefs.lefty)); };
  let back = null; drawSet();
  $('hSet').onclick = () => { if (shown('settings')) return; back = document.querySelector('.screen.on')?.id ?? null; closeCard(); show('settings'); };
  $('setClose').onclick = () => { show(back); renderSeat(); };
  $('setOpts').addEventListener('click', e => { const o = e.target.closest('[data-opt]'); if (o){ prefs[o.dataset.opt] = JSON.parse(o.dataset.val); store.set('la-prefs', prefs); drawSet(); } });
  document.querySelectorAll('[data-icon]').forEach(e => { e.innerHTML = iconSvg(e.dataset.icon, 30); });
  addEventListener('hashchange', route);
  addEventListener('beforeunload', e => { if (party.role === 'host' && party.view?.ph === 'play') e.preventDefault(); });
}
