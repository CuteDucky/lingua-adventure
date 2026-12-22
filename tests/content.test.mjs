import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { checkPack, checkAll } from '../tools/check-content.mjs';

test('все учебные пакеты корректны', () => {
  const res = checkAll(fileURLToPath(new URL('../content/', import.meta.url)));
  assert.ok(res.length > 0);
  for (const { file, errors } of res) assert.deepEqual(errors, [], file);
});

test('проверка ловит ошибки', () => {
  const base = { format: 1, id: 'x', language: 'zh', native: 'ru', level: 'HSK1', topic: 'т' };
  assert.deepEqual(checkPack({ ...base, items: [{ id: 'pingguo', text: '苹果', translation: 'яблоко', pron: 'píngguǒ' }] }, 'x'), []);
  assert.match(checkPack({ ...base, items: [{ id: 'pingguo', text: '苹果', translation: 'яблоко' }] }, 'x').join(), /pron/);
  assert.match(checkPack({ ...base, questions: [{ id: 'q', prompt: 'п', options: ['a', 'b'], answer: 2 }] }, 'x').join(), /answer/);
});
