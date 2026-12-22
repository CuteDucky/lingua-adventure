import { LocalBus, MqttBus } from './bus.js';
import * as rtc from './rtc.js';

// Связь участников партии. Ведущий один, телефонов много.
//   h — всё, что идёт ведущему · c — редкие сообщения для всех · g — частые, только играющим · u/<id> — лично
// Публичные серверы видят содержимое, поэтому имён и личных данных в сообщениях нет.
export const PROTO = 3;
const PUBLIC = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const host = globalThis.location?.hostname ?? '';
export const onLan = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(host) || host.endsWith('.local');
const param = k => new URLSearchParams(globalThis.location?.search ?? '').get(k);

function openBuses(){
  const test = onLan && param('mqtt');   // только для автотестов
  if (test) return test.split(',').map(u => new MqttBus(u));
  if (onLan && !param('online')) return [new LocalBus(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)];
  return PUBLIC.map(u => new MqttBus(u));
}
const base = code => `lingua-adventure/${PROTO}/${code}/`;
const parse = text => { try { const m = JSON.parse(text); return m && typeof m === 'object' ? m : null; } catch (_) { return null; } };
export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export class HostLink {
  constructor(code, { onmessage, onstate = () => {}, onhello = () => {}, onreplaced = () => {} }){
    this.top = base(code); this.hid = newId(); this.clients = new Map(); this.onmessage = onmessage; this.stats = { in: 0, out: 0 };
    this.buses = openBuses();
    for (const bus of this.buses){
      bus.subscribe(this.top + 'h');
      bus.onstate = () => { if (bus.open) bus.publish(this.top + 'h', JSON.stringify({ t: 'host', hid: this.hid })); onstate(this.buses.filter(b => b.open).length, this.buses.length); };
      bus.onhello = onhello;
      bus.onmessage = (topic, text) => {
        const m = parse(text); if (!m) return;
        if (m.t === 'host'){ if (m.hid !== this.hid && !this.closed){ this.close(); onreplaced(); } return; }   // партию открыли в другом окне
        if (typeof m.i === 'string' && m.i.length < 40) this.take(m, bus);
      };
    }
  }
  take(m, bus){
    this.stats.in++;
    let c = this.clients.get(m.i); if (!c) this.clients.set(m.i, c = { id: m.i, bus: null, peer: null, game: false });
    if (bus && c.bus !== bus) c.bus = bus;
    c.seen = Date.now();
    if (m.t === 'rtc') this.connect(c, m.sdp); else this.onmessage(m.i, m);
  }
  async connect(c, sdp){
    if (!rtc.rtcSupported || c.connecting) return;
    c.connecting = true;
    try {
      const old = c.peer; c.peer = null; old?.close();
      const p = await rtc.answer(sdp, text => { const m = parse(text); if (m) this.take({ ...m, i: c.id }, null); }, open => { if (!open && c.peer === p) c.peer = null; });
      c.peer = p; this.viaBus(c, { t: 'rtc', sdp: p.sdp });
    } catch (_) { /* останемся на шине */ }
    c.connecting = false;
  }
  viaBus(c, m){ this.stats.out++; return c.bus?.publish(this.top + 'u/' + c.id, JSON.stringify(m)); }
  to(id, m){ const c = this.clients.get(id); if (c && !(c.peer?.open && c.peer.send(JSON.stringify(m), false))) this.viaBus(c, m); }
  // Состояние партии: всем, включая ожидающих
  all(m){
    const text = JSON.stringify(m);
    for (const b of this.buses) if (b.open){ b.publish(this.top + 'c', text); this.stats.out++; }
    for (const c of this.clients.values()) if (c.peer?.open) c.peer.send(text, false);
  }
  // Положения игроков: только тем, кто играет
  game(m, ids){
    const text = JSON.stringify(m), need = new Set();
    for (const id of ids){ const c = this.clients.get(id); if (!c) continue; if (c.peer?.open) c.peer.send(text, true); else if (c.bus) need.add(c.bus); }
    for (const b of need){ b.publish(this.top + 'g', text, true); this.stats.out++; }
  }
  kind(id){ const c = this.clients.get(id); return !c ? '' : c.peer?.open ? 'direct' : 'server'; }
  forget(ms){ for (const [id, c] of this.clients) if (Date.now() - c.seen > ms){ c.peer?.close(); this.clients.delete(id); } }
  wake(){ this.buses.forEach(b => b.wake()); }
  close(){ this.closed = true; for (const c of this.clients.values()) c.peer?.close(); this.buses.forEach(b => b.close()); }
}

export class ClientLink {
  constructor(code, id, { onmessage, onstate = () => {} }){
    this.top = base(code); this.id = id; this.onmessage = onmessage; this.onstate = onstate; this.bus = null; this.peer = null; this.playing = false; this.tries = 0;
    this.heard = 0; this.buses = openBuses(); this.born = Date.now();
    for (const bus of this.buses){
      bus.subscribe(this.top + 'c'); bus.subscribe(this.top + 'u/' + id);
      bus.onstate = open => { if (open) this.hello(bus); if (!open && this.bus === bus) this.bus = null; };
      bus.onmessage = (topic, text) => { const m = parse(text); if (m) this.take(m, bus); };
    }
    this.timer = setInterval(() => this.watch(), 1000);
  }
  hello(bus){ bus.publish(this.top + 'h', JSON.stringify({ t: 'hi', i: this.id, v: PROTO })); }
  take(m, bus){
    this.heard = Date.now();
    if (bus && (!this.bus || !this.bus.open)){ this.bus = bus; if (this.playing) bus.subscribe(this.top + 'g'); this.tryDirect(); }   // отвечаем туда, откуда ведущий ответил первым
    if (bus && bus !== this.bus && m.t !== 'rtc') return;
    if (m.t === 'rtc'){ if (this.pending){ rtc.accept(this.pending, m.sdp).catch(() => {}); } return; }
    this.onmessage(m);
  }
  async tryDirect(){
    if (!this.playing || !rtc.rtcSupported || param('nortc') || this.pending || this.peer?.open || this.tries >= 4 || !this.bus) return;
    this.tries++;
    const ref = {};
    try {
      const p = this.pending = await rtc.offer(text => { const m = parse(text); if (m) this.take(m, null); }, open => {
        if (open){ this.peer = p; this.pending = null; this.bus?.unsubscribe(this.top + 'g'); }
        else { if (this.peer === p) this.peer = null; if (this.pending === p) this.pending = null; if (this.playing) this.bus?.subscribe(this.top + 'g'); }
        this.onstate();
      });
      this.bus?.publish(this.top + 'h', JSON.stringify({ t: 'rtc', i: this.id, sdp: p.sdp }));
      ref.t = setTimeout(() => { if (this.pending === p) p.close(); }, 9000);
    } catch (_) { this.pending = null; }
  }
  setPlaying(v){
    if (this.playing === v) return; this.playing = v;
    if (!v){ this.bus?.unsubscribe(this.top + 'g'); this.peer?.close(); return; }
    this.tries = 0; if (!this.peer?.open) this.bus?.subscribe(this.top + 'g');
    this.tryDirect();
  }
  send(m, fast = false){
    const text = JSON.stringify({ ...m, i: this.id });
    if (this.peer?.open && this.peer.send(text, fast)) return true;
    return this.bus?.publish(this.top + 'h', text, fast) ?? false;
  }
  watch(){
    const quiet = Date.now() - this.heard;
    if (quiet > 3000){ for (const b of this.buses) if (b.open) this.hello(b); if (quiet > 6000){ this.bus = null; this.peer?.close(); } }
    else { this.hello(this.bus?.open ? this.bus : { publish(){} }); if (!this.peer?.open && Date.now() - (this.lastTry ?? 0) > 15000){ this.lastTry = Date.now(); this.tryDirect(); } }
    this.onstate();
  }
  // 'direct' | 'server' | 'lost' | 'search'
  get state(){ return !this.heard ? 'search' : Date.now() - this.heard > 4000 ? 'lost' : this.peer?.open ? 'direct' : 'server'; }
  wake(){ this.tries = 0; this.buses.forEach(b => b.wake()); for (const b of this.buses) if (b.open) this.hello(b); }
  close(){ clearInterval(this.timer); this.peer?.close(); this.pending?.close(); this.buses.forEach(b => b.close()); }
}
