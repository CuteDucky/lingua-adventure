// Значки в одном стиле для 3D-табличек и для кнопок: контуры на сетке 24×24.
export const ICONS = {
  key: 'M11.5 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM11.5 12H21v4M17 12v3',
  scissors: 'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8.3 8.1 21 18M8.3 15.9 21 6',
  flashlight: 'M2.5 9.5h8l4-3v11l-4-3h-8ZM18 8l3-2M18.5 12H22M18 16l3 2',
  door: 'M6 21V4h12v17M3 21h18M14.5 12v1.5',
  check: 'M4 12.5 9.5 18 20 6.5',
  book: 'M12 6.5C9.5 4.8 6.5 4.5 3 5v13c3.5-.5 6.5-.2 9 1.5 2.5-1.7 5.5-2 9-1.5V5c-3.5-.5-6.5-.2-9 1.5ZM12 6.5v13',
  shield: 'M12 3 4.5 6v5.5c0 4.5 3 7.7 7.5 9.5 4.5-1.8 7.5-5 7.5-9.5V6Z',
};
export const iconSvg = (name, size = 24) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
export function drawIcon(ctx, name, x, y, size, color, width = 2.2){
  ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 24, size / 24);
  Object.assign(ctx, { strokeStyle: color, lineWidth: width, lineCap: 'round', lineJoin: 'round' });
  ctx.stroke(new Path2D(ICONS[name])); ctx.restore();
}
