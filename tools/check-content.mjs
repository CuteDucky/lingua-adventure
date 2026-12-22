// Проверка учебных пакетов: node tools/check-content.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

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

export function checkAll(root){
  const out = [];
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
