import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamp } from '../tools/stamp.mjs';

test('метки версий свежие (если нет — запустите npm run stamp)', () => {
  const s = stamp(), read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(read('index.html') === s.html, 'index.html устарел: npm run stamp'); assert.equal(read('version.json'), s.json);
});
