// Шина сообщений поверх WebSocket: publish(topic, text) и subscribe(topic). Сама восстанавливает связь.
// Два вида серверов: своя программа на ноутбуке (простой текстовый протокол) и публичные MQTT-серверы.
const enc = new TextEncoder(), dec = new TextDecoder();

class Socket {
  constructor(url, protocol){
    Object.assign(this, { url, protocol, topics: new Set(), open: false, closed: false, fails: 0, onmessage: () => {}, onstate: () => {}, onhello: () => {} });
    this.connect();
  }
  connect(){
    if (this.closed) return;
    let ws; try { ws = this.ws = new WebSocket(this.url, this.protocol); } catch (_) { this.retry(); return; }
    ws.binaryType = 'arraybuffer';
    const guard = setTimeout(() => ws.close(), 8000);   // сервер молчит
    ws.onopen = () => this.greet();
    ws.onmessage = e => { this.heard = Date.now(); this.receive(e.data); };
    ws.onclose = () => { clearTimeout(guard); if (this.ws !== ws) return; this.setOpen(false); this.retry(); };
    ws.onerror = () => {};
    this.ready = () => { clearTimeout(guard); this.fails = 0; for (const t of this.topics) this.sendSub(t); this.setOpen(true); };
  }
  setOpen(v){ if (this.open !== v){ this.open = v; this.onstate(v); } }
  retry(){ if (this.closed) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.connect(), Math.min(6000, 400 * 2 ** this.fails++) * (0.7 + Math.random() * 0.6)); }
  // Телефон проснулся: старое соединение могло умереть незаметно
  wake(){ if (!this.open && !this.closed){ this.fails = 0; clearTimeout(this.timer); const w = this.ws; this.ws = null; try { w?.close(); } catch (_) {} this.connect(); } }
  subscribe(t){ if (this.topics.has(t)) return; this.topics.add(t); if (this.open) this.sendSub(t); }
  unsubscribe(t){ if (this.topics.delete(t) && this.open) this.sendUnsub(t); }
  // Если канал забит, пропускаем частые сообщения: следующее всё равно свежее
  publish(t, text, droppable = false){
    if (!this.open || this.ws.readyState !== 1 || (droppable && this.ws.bufferedAmount > 16000)) return false;
    this.sendPub(t, text); return true;
  }
  close(){ this.closed = true; clearTimeout(this.timer); clearInterval(this.ping); this.setOpen(false); try { this.ws?.close(); } catch (_) {} }
}

// Программа на ноутбуке. Кадры: "S<тема>", "U<тема>", "P<тема>\n<текст>"; приходит "<тема>\n<текст>".
export class LocalBus extends Socket {
  greet(){ this.ready(); }
  receive(data){
    const i = data.indexOf('\n'), topic = data.slice(0, i), text = data.slice(i + 1);
    if (topic === '$hello') this.onhello(JSON.parse(text)); else this.onmessage(topic, text);
  }
  sendSub(t){ this.ws.send('S' + t); }
  sendUnsub(t){ this.ws.send('U' + t); }
  sendPub(t, text){ this.ws.send('P' + t + '\n' + text); }
}

// Минимальный клиент MQTT 3.1.1 (QoS 0)
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(head, body){
  const len = []; let n = body.length;
  do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n);
  const out = new Uint8Array(1 + len.length + body.length); out[0] = head; out.set(len, 1); out.set(body, 1 + len.length);
  return out;
}
export class MqttBus extends Socket {
  constructor(url){ super(url, 'mqtt'); this.ping = setInterval(() => this.keepAlive(), 10000); }
  greet(){
    this.buf = new Uint8Array(0); this.pid = 1;
    const id = 'la' + Math.random().toString(36).slice(2, 14);
    this.ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 30, ...str(id)]));
  }
  keepAlive(){
    if (!this.open) return;
    if (Date.now() - this.heard > 25000){ this.ws.close(); return; }
    this.ws.send(packet(0xC0, []));
  }
  receive(data){
    const add = new Uint8Array(data), all = new Uint8Array(this.buf.length + add.length); all.set(this.buf); all.set(add, this.buf.length);
    let at = 0;
    while (at + 2 <= all.length){
      let len = 0, mul = 1, i = at + 1, b;
      do { if (i >= all.length){ this.buf = all.slice(at); return; } b = all[i++]; len += (b & 127) * mul; mul *= 128; } while (b & 128);
      if (i + len > all.length) break;
      this.handle(all[at], all.subarray(i, i + len)); at = i + len;
    }
    this.buf = all.slice(at);
  }
  handle(head, body){
    const type = head >> 4;
    if (type === 2){ if (body[1] === 0) this.ready(); else this.ws.close(); }
    else if (type === 3){
      const n = body[0] << 8 | body[1], topic = dec.decode(body.subarray(2, 2 + n));
      this.onmessage(topic, dec.decode(body.subarray(2 + n + ((head & 6) ? 2 : 0))));
    }
  }
  nextId(){ this.pid = this.pid % 65535 + 1; return [this.pid >> 8, this.pid & 255]; }
  sendSub(t){ this.ws.send(packet(0x82, [...this.nextId(), ...str(t), 0])); }
  sendUnsub(t){ this.ws.send(packet(0xA2, [...this.nextId(), ...str(t)])); }
  sendPub(t, text){ this.ws.send(packet(0x30, [...str(t), ...enc.encode(text)])); }
}
