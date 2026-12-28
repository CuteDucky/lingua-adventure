// Значки в одном стиле для 3D-табличек и для кнопок: контуры на сетке 24×24.
export const ICONS = {
  key: 'M11.5 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM11.5 12H21v4M17 12v3',
  scissors: 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8.3 8.1 21 18M8.3 15.9 21 6',
  flashlight: 'M2.5 9.5h8l4-3v11l-4-3h-8ZM18 8l3-2M18.5 12H22M18 16l3 2',
  door: 'M6 21V4h12v17M3 21h18M14.5 12v1.5',
  heart: 'M12 20 4.5 12.5a4.6 4.6 0 0 1 7.5-5.2 4.6 4.6 0 0 1 7.5 5.2Z',
  gem: 'M7 4h10l4.5 5.5L12 21 2.5 9.5ZM2.5 9.5h19M8.5 9.5 12 21l3.5-11.5L12 4Z',
  bookmark: 'M7 3h10v18l-5-4.5L7 21Z',
  scroll: 'M6 4h12v16H6ZM9 8h6M9 12h6M9 16h3',
  help: 'M4 11.5a8 8 0 1 1 3.5 6.6L4 20l.9-4.2A8 8 0 0 1 4 11.5ZM12 7.5v4.8M12 15.2v.1',
  throw: 'M5 19 14 10M9 10h5v5M15 4.5h5V9.5h-5Z',
  check: 'M4 12.5 9.5 18 20 6.5',
  book: 'M12 6.5C9.5 4.8 6.5 4.5 3 5v13c3.5-.5 6.5-.2 9 1.5 2.5-1.7 5.5-2 9-1.5V5c-3.5-.5-6.5-.2-9 1.5ZM12 6.5v13',
  snow: 'M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8M9.5 4 12 6.5 14.5 4M9.5 20l2.5-2.5 2.5 2.5',
  shield: 'M12 3 4.5 6v5.5c0 4.5 3 7.7 7.5 9.5 4.5-1.8 7.5-5 7.5-9.5V6Z',
  fire: 'M12 21c-4 0-6.5-2.6-6.5-6 0-3.2 2.2-4.8 3-7.5 1.8.8 2.5 2.2 2.5 3.5C13 9 13.5 6 12.5 3c3.5 2 6 6.5 6 11.5 0 4-2.5 6.5-6.5 6.5Z',
};
// Код рисунка для сети: по названию значка легко было бы подсмотреть ответ
export const iconCode = name => ICONS[name] ? '#' + Object.keys(ICONS).indexOf(name) : '';
export const iconByCode = code => Object.keys(ICONS)[+String(code).slice(1)];
export const iconSvg = (name, size = 24) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
export function drawIcon(ctx, name, x, y, size, color, width = 2.2){
  ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 24, size / 24);
  Object.assign(ctx, { strokeStyle: color, lineWidth: width, lineCap: 'round', lineJoin: 'round' });
  ctx.stroke(new Path2D(name.d ?? ICONS[name])); ctx.restore();
}
