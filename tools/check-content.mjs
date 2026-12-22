// Проверка учебных пакетов: node tools/check-content.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ICONS } from '../src/icons.js';

const LEVELS = { en: ['A1', 'A2', 'B1', 'B2'], zh: ['HSK1', 'HSK2', 'HSK3', 'HSK4', 'HSK5', 'HSK6'] };
const isText = v => typeof v === 'string' && v.trim() !== '';

export function checkPack(p, fileId){
  const err = [], need = (ok, msg) => { if (!ok) err.push(msg); };
  if (!p || typeof p !== 'object' || Array.isArray(p)) return ['файл должен содержать объект'];
  need(p.format === 1, 'format должен быть 1');
  need(p.id === fileId, `id должен совпадать с именем файла: "${fileId}"`);
  need(LEVELS[p.language], 'language: en или zh');
  need(p.native === 'ru', 'native: ru');
  if (LEVELS[p.language]) need(LEVELS[p.language].includes(p.level), `level: ${LEVELS[p.language].join(', ')}`);
  need(isText(p.topic), 'нет topic');
  const ids = new Set(), list = (key) => {
    if (p[key] === undefined) return [];
    if (!Array.isArray(p[key])){ err.push(`${key} должен быть списком`); return []; }
    return p[key];
  };
  const id = (x, where) => { need(isText(x?.id) && /^[a-z0-9-]+$/.test(x.id), `${where}: id из a-z, 0-9 и дефиса`); need(!ids.has(x?.id), `${where}: повтор id "${x?.id}"`); ids.add(x?.id); };
  const items = list('items'), questions = list('questions');
  need(items.length + questions.length > 0, 'пакет пуст');
  items.forEach((x, i) => {
    const w = `items[${i}]`; id(x, w);
    need(isText(x?.text), `${w}: нет text`); need(isText(x?.translation), `${w}: нет translation`);
    if (p.language === 'zh') need(isText(x?.pron), `${w}: для китайского обязателен pron (пиньинь с тонами)`);
    need(x?.tags === undefined || (Array.isArray(x.tags) && x.tags.every(isText)), `${w}: tags — список строк`);
  });
  questions.forEach((x, i) => {
    const w = `questions[${i}]`; id(x, w);
    need(isText(x?.prompt), `${w}: нет prompt`);
    const o = Array.isArray(x?.options) ? x.options : [];
    need(o.length >= 2 && o.length <= 4 && o.every(isText), `${w}: options — от 2 до 4 строк`);
    need(new Set(o).size === o.length, `${w}: варианты повторяются`);
    need(Number.isInteger(x?.answer) && x.answer >= 0 && x.answer < o.length, `${w}: answer — номер варианта, считая с 0`);
  });
  return err;
}

// Наборы партии: у каждой книги должно быть поровну предметов и действий, а у предмета — слово в items
const BOOKS = ['lock', 'cable', 'panel'];
export function checkParty(list, load){
  const err = [], ids = new Set();
  if (list?.format !== 1 || !Array.isArray(list.sets) || !list.sets.length) return ['нужны format: 1 и непустой sets'];
  for (const s of list.sets){
    const w = `набор "${s.id}"`;
    if (!isText(s.id) || ids.has(s.id)) err.push(`${w}: id пустой или повторяется`); ids.add(s.id);
    if (!isText(s.title)) err.push(`${w}: нет title`);
    if (!Array.isArray(s.packs) || s.packs.length !== 2){ err.push(`${w}: packs — два пакета, предметы и действия`); continue; }
    let packs; try { packs = s.packs.map(load); } catch (e) { err.push(`${w}: ${e.message}`); continue; }
    for (const b of BOOKS){
      const [a, c] = packs.map(p => (p.questions ?? []).filter(q => q.tags?.includes(b)));
      if (!a.length || a.length !== c.length) err.push(`${w}: у книги ${b} предметов ${a.length}, действий ${c.length} — нужно поровну и не ноль`);
      for (const q of a){
        const word = q.options?.[q.answer], item = packs[0].items?.find(i => i.text === word);
        if (!item) err.push(`${w}: слова "${word}" (${q.id}) нет в items`);
        else if (!/^[a-z][a-z' -]*$/i.test(word) || word.length > 14) err.push(`${w}: "${word}" — только латиница, до 14 знаков, чтобы набрать с телефона`);
        else if (!item.emoji && !ICONS[item.id]) err.push(`${w}: у "${word}" нет рисунка, добавьте предмету поле emoji`);
      }
    }
  }
  return err;
}

export function checkAll(root){
  const out = [], json = p => JSON.parse(readFileSync(join(root, p), 'utf8'));
  let party; try { party = checkParty(json('party.json'), p => json(p + '.json')); } catch (e) { party = [e.message]; }
  out.push({ file: 'party.json', errors: party });
  for (const dir of readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()))
    for (const f of readdirSync(join(root, dir.name)).filter(f => f.endsWith('.json'))){
      let errors;
      try { errors = checkPack(JSON.parse(readFileSync(join(root, dir.name, f), 'utf8')), basename(f, '.json')); }
      catch (e) { errors = ['не читается как JSON: ' + e.message]; }
      out.push({ file: `${dir.name}/${f}`, errors });
    }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)){
  const res = checkAll(fileURLToPath(new URL('../content/', import.meta.url)));
  for (const { file, errors } of res) console.log(errors.length ? `✗ ${file}\n   ${errors.join('\n   ')}` : `✓ ${file}`);
  process.exit(res.some(r => r.errors.length) ? 1 : 0);
}
