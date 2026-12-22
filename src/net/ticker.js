// Часы ведущего. Обычные кадры браузер останавливает, когда вкладку свернули, а партия должна идти.
export function startTicker(fn, ms = 50){
  let last = performance.now(), stop;
  const beat = () => { const now = performance.now(), dt = Math.min(1, (now - last) / 1000); last = now; fn(dt); };
  try {
    const w = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`], { type: 'text/javascript' })));
    w.onmessage = beat; stop = () => w.terminate();
  } catch (_) { const t = setInterval(beat, ms); stop = () => clearInterval(t); }
  return stop;
}
