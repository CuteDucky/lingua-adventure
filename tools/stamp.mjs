// Метка версии. Браузер хранит скрипты в памяти, и новая страница могла бы получить старые модули.
// Здесь каждому файлу в адрес добавляется отпечаток содержимого: изменился файл — изменился адрес.
// node tools/stamp.mjs — обновить метки (запускайте после правок в src/, vendor/ и styles.css).
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(f => f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)]);
const hash = data => createHash('sha1').update(data).digest('hex').slice(0, 8);
const text = p => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

export function stamp(){
  const files = [...walk(join(ROOT, 'src')), join(ROOT, 'vendor/qrcode.min.js')].filter(f => f.endsWith('.js')).map(f => [relative(ROOT, f).replaceAll('\\', '/'), hash(text(f))]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const css = hash(text(join(ROOT, 'styles.css'))), three = hash(text(join(ROOT, 'vendor/three.min.js')));
  const version = hash(JSON.stringify([files, css, three, text(join(ROOT, 'index.html')).replace(/\?v=[0-9a-f]{8}/g, '').replace(/<!--stamp-->[\s\S]*?<!--\/stamp-->/, '')]));
  const map = JSON.stringify({ imports: Object.fromEntries(files.map(([f, h]) => ['./' + f, `./${f}?v=${h}`])) });
  const html = text(join(ROOT, 'index.html'))
    .replace(/<!--stamp-->[\s\S]*?<!--\/stamp-->/, `<!--stamp--><meta name="version" content="${version}"><script type="importmap">${map}</script><!--/stamp-->`)
    .replace(/styles\.css(\?v=\w+)?/, `styles.css?v=${css}`).replace(/three\.min\.js(\?v=\w+)?/, `three.min.js?v=${three}`)
    .replace(/src\/main\.js(\?v=\w+)?"><\/script>/, `src/main.js?v=${files.find(f => f[0] === 'src/main.js')[1]}"></script>`);
  return { html, json: JSON.stringify({ v: version }) + '\n' };
}
if (process.argv[1] === fileURLToPath(import.meta.url)){
  const s = stamp(); writeFileSync(join(ROOT, 'index.html'), s.html); writeFileSync(join(ROOT, 'version.json'), s.json); console.log('Версия', JSON.parse(s.json).v);
}
