// Простая шина событий. Игровая логика сообщает «что случилось», а интерфейс решает, как это показать.
// Поэтому логика не знает о странице и её можно тестировать в Node.
//
// Факты:    toast {text, time?} · vibrate {pattern} · level:loaded {level} · door:toggled {door}
//           door:broken {door, dir} · body:hit {body, box|null} · shot {body}
//           throw {from, dir} — бросок в партии · magic — кнопка магии
//           use {point} — нажато взаимодействие с предметом · key {code} — клавиша при открытой карточке
//           party:view {view} · party:event {e, ...} · party:result {res, ...} · party:link {state}
// Команды:  cmd:camera {mode?} (без mode — следующая) · cmd:new-level · cmd:help · cmd:lock (захватить мышь) · cmd:panel (панель ведущего) · cmd:dismiss-help
const handlers = new Map();
export function on(type, fn){
  if (!handlers.has(type)) handlers.set(type, new Set());
  handlers.get(type).add(fn);
  return () => handlers.get(type).delete(fn);
}
export function emit(type, data = {}){
  const set = handlers.get(type);
  if (set) for (const fn of set) fn(data);
}
