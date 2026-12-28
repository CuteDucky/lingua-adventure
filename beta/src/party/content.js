import { shuffle } from '../util.js';
import { iconCode } from '../icons.js';

// Наборы заданий партии: content/party.json -> [{ id, title, packs: [предметы, действия] }]
export async function loadSets(base = 'content/'){
  const get = async path => { const r = await fetch(base + path, { cache: 'no-cache' }); if (!r.ok) throw new Error(path + ': ' + r.status); return r.json(); };
  const list = await get('party.json');
  return Promise.all(list.sets.map(async s => ({ ...s, packs: await Promise.all(s.packs.map(p => get(p + '.json'))) })));
}
const tagged = (pack, tag) => pack.questions.filter(q => q.tags?.includes(tag));

// Сколько пар «предмет — действие» есть для каждой книги (минимум по всем)
export function pairsAvailable(set, stationIds){
  return Math.min(...stationIds.map(id => Math.min(...set.packs.map(p => tagged(p, id).length))));
}

// Как сравниваем написанное: без учёта регистра и лишних пробелов, но каждая буква обязательна
export const normalize = s => String(s).trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 40);

// Шаг «назови предмет»: слово вводится по буквам. Принимаются и варианты (flashlight = torch):
// предметы, помеченные тегом с id основного слова, а если вопрос на тег один — все предметы с этим тегом.
function typeStep(pack, q, tag){
  const word = q.options[q.answer], item = pack.items.find(i => i.text === word) ?? {}, only = tagged(pack, tag).length === 1;
  const same = pack.items.filter(i => i.tags?.includes(item.id) || (only && i.tags?.includes(tag))).map(i => i.text);
  return { kind: 'type', prompt: q.prompt, hint: q.hint ?? '', pic: item.emoji ?? iconCode(item.id), word, answers: [...new Set([word, ...same])].map(normalize) };
}
function pickStep(q, rnd){
  const right = q.options[q.answer], options = shuffle(q.options.slice(), rnd);
  return { kind: 'pick', prompt: q.prompt, hint: q.hint ?? '', word: right, options, answer: options.indexOf(right) };
}

// Собрать английскую фразу из слов вразбивку по русскому переводу
function phraseStep(p, rnd){
  const words = p.en.split(' '); let options = shuffle(words.slice(), rnd);
  if (options.join(' ') === p.en) options = [...words.slice(1), words[0]];
  return { kind: 'order', prompt: `Соберите фразу: «${p.ru}»`, hint: `Первое слово — ${words[0]}.`, pic: '', word: p.en, options, answers: [p.en, ...(p.also ?? [])].map(normalize) };
}
// Задания книг на один раунд. В конце каждой книги — фраза. Пара: k-й вопрос с тегом книги из первого пакета и k-й из второго.
export function makeTasks(set, stationIds, pairs, rnd){
  const [things, actions] = set.packs;
  const phrases = shuffle((set.phrases ?? []).slice(), rnd);
  return stationIds.map((id, n) => {
    const a = tagged(things, id), b = tagged(actions, id);
    return shuffle([...Array(Math.min(a.length, b.length)).keys()], rnd).slice(0, pairs).flatMap(k => [typeStep(things, a[k], id), pickStep(b[k], rnd)])
      .concat(phrases[n] ? [phraseStep(phrases[n], rnd)] : []);
  });
}
// Трудная страница: собрать английскую фразу из перемешанных слов. Берём её из заданий на действие.
export function orderTasks(set){
  return set.packs[1].questions.map(q => {
    const line = q.prompt.split(/[.!?]\s+/).pop(), text = line.replace(/_{2,}/, q.options[q.answer]).replace(/[.!?]+$/, '');
    return /_{2,}/.test(line) && /^[a-z' ]+$/i.test(text) && text.split(' ').length > 2 ? { kind: 'order', prompt: 'Put these words in order', word: text, answers: [normalize(text)], hint: q.hint ?? '', pic: '' } : null;
  }).filter(Boolean);
}
// Слова для пленников: любые предметы набора
export const cageTasks = (set, stationIds) => stationIds.flatMap(id => tagged(set.packs[0], id).map(q => typeStep(set.packs[0], q, id)));
