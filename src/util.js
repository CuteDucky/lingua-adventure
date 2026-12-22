// Генератор случайных чисел с seed: одинаковая последовательность на всех устройствах.
export function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
// Тасование Фишера — Йетса. НЕ использовать sort(() => rnd() - 0.5):
// браузеры сортируют по-разному, и один seed дал бы разные уровни.
export function shuffle(arr, rnd){
  for (let i = arr.length - 1; i > 0; i--){
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function angLerp(a, b, k){
  const d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  return a + d * k;
}
