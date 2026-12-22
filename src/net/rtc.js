// Прямое соединение устройств (WebRTC): быстрее, чем через сервер. Необязательное ускорение:
// если не получилось, игра продолжает работать через шину.
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
export const rtcSupported = typeof RTCPeerConnection !== 'undefined';

const gathered = pc => new Promise(done => {
  if (pc.iceGatheringState === 'complete') return done();
  const t = setTimeout(done, 1500);
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete'){ clearTimeout(t); done(); } });
});

class Peer {
  constructor(onmessage, onstate){
    this.pc = new RTCPeerConnection({ iceServers: ICE }); this.ch = {}; this.open = false; this.onmessage = onmessage; this.onstate = onstate;
    this.pc.onconnectionstatechange = () => { if (['failed', 'closed', 'disconnected'].includes(this.pc.connectionState)) this.close(); };
  }
  use(ch){
    this.ch[ch.label] = ch;
    ch.onmessage = e => this.onmessage(e.data);
    ch.onclose = () => this.close();
    ch.onopen = () => { if (!this.open && this.ch.safe?.readyState === 'open' && this.ch.fast?.readyState === 'open'){ this.open = true; this.onstate(true); } };
  }
  send(text, fast){
    const ch = this.ch[fast ? 'fast' : 'safe']; if (!this.open || ch.readyState !== 'open') return false;
    if (fast && ch.bufferedAmount > 8000) return true;
    try { ch.send(text); return true; } catch (_) { return false; }
  }
  close(){ if (this.dead) return; this.dead = true; this.open = false; try { this.pc.close(); } catch (_) {} this.onstate(false); }
}
// Телефон предлагает соединение…
export async function offer(onmessage, onstate){
  const p = new Peer(onmessage, onstate);
  p.use(p.pc.createDataChannel('safe')); p.use(p.pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }));
  await p.pc.setLocalDescription(await p.pc.createOffer()); await gathered(p.pc);
  p.sdp = p.pc.localDescription.sdp;
  return p;
}
export const accept = (p, sdp) => p.pc.setRemoteDescription({ type: 'answer', sdp });
// …ведущий отвечает
export async function answer(sdp, onmessage, onstate){
  const p = new Peer(onmessage, onstate); p.pc.ondatachannel = e => p.use(e.channel);
  await p.pc.setRemoteDescription({ type: 'offer', sdp });
  await p.pc.setLocalDescription(await p.pc.createAnswer()); await gathered(p.pc);
  p.sdp = p.pc.localDescription.sdp;
  return p;
}
