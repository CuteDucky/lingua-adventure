import { shuffle } from '../util.js';

// Наборы заданий партии: content/party.json -> [{ id, title, packs: [пакет, пакет] }]
export async function loadSets(base = 'content/'){
  const get = async path => { const r = await fetch(base + path); if (!r.ok) throw new Error(path + ': ' + r.status); return r.json(); };
  const list = await get('party.json');
  return Promise.all(list.sets.map(async s => ({ ...s, packs: await Promise.all(s.packs.map(p => get(p + '.json'))) })));
}

// Сколько связок «предмет — действие» есть для каждой книги (минимум по всем)
export function pairsAvailable(set, stationIds){
  return Math.min(...stationIds.map(id => Math.min(...set.packs.map(p => p.questions.filter(q => q.tags?.includes(id)).length))));
}

// Задания книг на один раунд. Связка: k-й вопрос с тегом книги из первого пакета и k-й из второго.
export function makeTasks(set, stationIds, pairs, rnd){
  return stationIds.map(id => {
    const pools = set.packs.map(p => p.questions.filter(q => q.tags?.includes(id)));
    const order = shuffle([...Array(Math.min(...pools.map(p => p.length))).keys()], rnd).slice(0, pairs);
    return order.flatMap(k => pools.map(pool => {
      const q = pool[k], right = q.options[q.answer], options = shuffle(q.options.slice(), rnd);
      return { prompt: q.prompt, options, answer: options.indexOf(right), hint: q.hint ?? '' };
    }));
  });
}
