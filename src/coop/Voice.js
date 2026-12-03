// Голосовой чат лобби.
// Основной путь — WebRTC (напрямую или через TURN). Слышно всех, даже если свой микрофон выключен.
// Запасной путь — аудио через Supabase Realtime (μ-law 16 кГц): включается сам для тех, с кем прямое соединение не установилось.
const ICE = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  { urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'], username: 'openrelayproject', credential: 'openrelayproject' }
];
const RELAY_RATE = 16000;
const DIRECT_GRACE_MS = 7000; // сколько ждать прямого соединения, прежде чем включать запасной канал

// μ-law (G.711)
function muEncode(s) {
  const BIAS = 0x84, CLIP = 32635;
  let x = Math.max(-1, Math.min(1, s)) * 32767;
  const sign = x < 0 ? 0x80 : 0;
  if (sign) x = -x;
  x = Math.min(CLIP, x) + BIAS;
  let exp = 7;
  for (let mask = 0x4000; (x & mask) === 0 && exp > 0; exp--, mask >>= 1);
  const man = (x >> (exp + 3)) & 0x0f;
  return ~(sign | (exp << 4) | man) & 0xff;
}
const MU_TABLE = (() => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const u = ~i & 0xff, sign = u & 0x80, exp = (u >> 4) & 7, man = u & 0x0f;
    let x = ((man << 3) + 0x84) << exp;
    x -= 0x84;
    t[i] = (sign ? -x : x) / 32768;
  }
  return t;
})();

export class Voice {
  constructor(coop) {
    this.coop = coop;
    this.stream = null;
    this.muted = false;
    this.peers = new Map(); // id -> { pc, audio, since, iceQueue }
    this.forceRelay = /coopRelay=1/.test(location.search);
    this.stats = { relaySent: 0, relayRecv: 0, relayEnergy: 0 };
    this.playAt = new Map();
  }

  get micOn() {
    return !!this.stream && !this.muted;
  }

  ctx() {
    if (!this.ac) {
      const C = window.AudioContext || window.webkitAudioContext;
      this.ac = new C();
    }
    this.ac.resume?.().catch?.(() => {});
    return this.ac;
  }

  label() {
    const t = (r, e) => this.coop.t(r, e);
    if (this.failed) return t('Нет доступа к микрофону', 'Microphone is not available');
    const direct = [...this.peers.values()].filter((p) => p.pc?.connectionState === 'connected').length;
    const relay = this.relayPeers().length;
    const mic = !this.stream ? t('микрофон выключен', 'mic off') : this.muted ? t('микрофон без звука', 'muted') : t('микрофон включён', 'mic on');
    if (!direct && !relay) return t(`Голос: ожидание напарников · ${mic}`, `Voice: waiting for teammates · ${mic}`);
    return t(`Голос: напрямую ${direct}, через сервер ${relay} · ${mic}`, `Voice: direct ${direct}, relay ${relay} · ${mic}`);
  }

  /** Подключение ко всем участникам лобби (слушать можно и без микрофона). */
  sync() {
    if (!this.coop.connected) return;
    const ids = new Set(this.coop.peers.map((p) => p.id).filter((id) => id && id !== this.coop.clientId));
    for (const id of [...this.peers.keys()]) if (!ids.has(id)) this.close(id);
    for (const id of ids) if (!this.peers.has(id) && this.initiator(id)) this.offer(id);
  }

  initiator(id) {
    return String(this.coop.clientId).localeCompare(String(id)) < 0;
  }

  async enableMic() {
    if (this.stream) {
      this.setMuted(!this.muted);
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
      this.failed = false;
      this.muted = false;
      this.startCapture();
      // пересогласовать все соединения уже с микрофоном
      for (const id of [...this.peers.keys()]) {
        if (this.initiator(id)) this.offer(id);
        else this.coop.send({ kind: 'rtc-renew', to: id });
      }
      this.sync();
    } catch (e) {
      console.warn('[Voice] микрофон недоступен', e);
      this.failed = true;
    }
    this.coop.updateVoiceUi();
  }

  setMuted(m) {
    this.muted = m;
    for (const tr of this.stream?.getAudioTracks() || []) tr.enabled = !m;
    this.coop.updateVoiceUi();
  }

  makePc(id) {
    this.close(id, true);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const rec = { pc, audio: null, since: performance.now(), iceQueue: [] };
    this.peers.set(id, rec);
    if (this.stream) for (const tr of this.stream.getAudioTracks()) pc.addTrack(tr, this.stream);
    pc.onicecandidate = (e) => e.candidate && this.coop.send({ kind: 'rtc-ice', to: id, candidate: e.candidate.toJSON() });
    pc.ontrack = (e) => {
      if (!rec.audio) {
        rec.audio = document.createElement('audio');
        rec.audio.autoplay = true;
        rec.audio.playsInline = true;
        rec.audio.style.display = 'none';
        document.body.appendChild(rec.audio);
      }
      rec.audio.srcObject = e.streams[0] || new MediaStream([e.track]);
      rec.audio.play().catch(() => {});
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && this.initiator(id)) setTimeout(() => this.peers.get(id)?.pc === pc && this.offer(id, true), 1500);
      this.coop.updateVoiceUi();
    };
    return rec;
  }

  async offer(id, restart = false) {
    const rec = this.makePc(id);
    if (!this.stream) rec.pc.addTransceiver('audio', { direction: 'recvonly' });
    const o = await rec.pc.createOffer({ iceRestart: restart });
    await rec.pc.setLocalDescription(o);
    this.coop.send({ kind: 'rtc-offer', to: id, description: rec.pc.localDescription.toJSON() });
  }

  async onOffer(msg) {
    const id = msg.sender;
    const rec = this.makePc(id);
    await rec.pc.setRemoteDescription(msg.description);
    for (const c of rec.iceQueue.splice(0)) await rec.pc.addIceCandidate(c).catch(() => {});
    const a = await rec.pc.createAnswer();
    await rec.pc.setLocalDescription(a);
    this.coop.send({ kind: 'rtc-answer', to: id, description: rec.pc.localDescription.toJSON() });
  }

  async onAnswer(msg) {
    const rec = this.peers.get(msg.sender);
    if (!rec || rec.pc.signalingState !== 'have-local-offer') return;
    await rec.pc.setRemoteDescription(msg.description);
    for (const c of rec.iceQueue.splice(0)) await rec.pc.addIceCandidate(c).catch(() => {});
  }

  async onIce(msg) {
    const rec = this.peers.get(msg.sender);
    if (!rec || !msg.candidate) return;
    if (!rec.pc.remoteDescription) rec.iceQueue.push(msg.candidate);
    else await rec.pc.addIceCandidate(msg.candidate).catch(() => {});
  }

  onRenew(msg) {
    if (this.initiator(msg.sender)) this.offer(msg.sender);
  }

  close(id, keepEntry = false) {
    const rec = this.peers.get(id);
    if (!rec) return;
    try { rec.pc.close(); } catch {}
    if (rec.audio) { rec.audio.srcObject = null; rec.audio.remove(); }
    if (!keepEntry) this.peers.delete(id);
  }

  // ---------- запасной канал через Supabase ----------
  directOk(id) {
    if (this.forceRelay) return false;
    const rec = this.peers.get(id);
    return rec?.pc?.connectionState === 'connected';
  }

  /** Участники, до которых голос сейчас идёт через сервер. */
  relayPeers() {
    const now = performance.now();
    return this.coop.peers.filter((p) => p.id && p.id !== this.coop.clientId).filter((p) => {
      if (this.directOk(p.id)) return false;
      const rec = this.peers.get(p.id);
      return this.forceRelay || !rec || now - rec.since > DIRECT_GRACE_MS;
    });
  }

  startCapture() {
    if (this.proc || !this.stream) return;
    const ac = this.ctx();
    this.src = ac.createMediaStreamSource(this.stream);
    this.proc = ac.createScriptProcessor(8192, 1, 1);
    this.sink = ac.createGain();
    this.sink.gain.value = 0;
    this.proc.onaudioprocess = (e) => {
      if (!this.micOn || !this.coop.connected || !this.relayPeers().length) return;
      const inp = e.inputBuffer.getChannelData(0);
      const step = ac.sampleRate / RELAY_RATE;
      const n = Math.floor(inp.length / step);
      const out = new Uint8Array(n);
      let peak = 0;
      for (let i = 0; i < n; i++) {
        const a = Math.floor(i * step), b = Math.floor((i + 1) * step);
        let s = 0;
        for (let k = a; k < b; k++) s += inp[k];
        const v = s / Math.max(1, b - a);
        peak = Math.max(peak, Math.abs(v));
        out[i] = muEncode(v);
      }
      if (peak < 0.004) return; // тишина — не тратим сообщения
      let bin = '';
      for (let i = 0; i < out.length; i += 4096) bin += String.fromCharCode(...out.subarray(i, i + 4096));
      this.stats.relaySent++;
      this.coop.send({ kind: 'voice-pcm', rate: RELAY_RATE, data: btoa(bin) });
    };
    this.src.connect(this.proc);
    this.proc.connect(this.sink);
    this.sink.connect(ac.destination);
  }

  playRelay(msg) {
    if (!msg.data || this.directOk(msg.sender)) return;
    try {
      const ac = this.ctx();
      const bin = atob(msg.data);
      const buf = ac.createBuffer(1, bin.length, msg.rate || RELAY_RATE);
      const ch = buf.getChannelData(0);
      let e = 0;
      for (let i = 0; i < bin.length; i++) { ch[i] = MU_TABLE[bin.charCodeAt(i)]; e += ch[i] * ch[i]; }
      this.stats.relayRecv++;
      this.stats.relayEnergy += e;
      const src = ac.createBufferSource();
      const gain = ac.createGain();
      gain.gain.value = this.coop.voiceVolume(msg.sender);
      src.buffer = buf;
      src.connect(gain).connect(ac.destination);
      const now = ac.currentTime;
      let at = Math.max(now + 0.06, this.playAt.get(msg.sender) || 0);
      if (at - now > 0.8) at = now + 0.06; // догоняем, если накопилась задержка
      src.start(at);
      this.playAt.set(msg.sender, at + buf.duration);
    } catch (err) {
      console.warn('[Voice] пакет отклонён', err);
    }
  }

  /** Громкость по расстоянию для прямых соединений. */
  updateVolumes() {
    for (const [id, rec] of this.peers) if (rec.audio) rec.audio.volume = this.coop.voiceVolume(id);
  }

  async debug() {
    const out = { relay: { ...this.stats }, peers: {} };
    for (const [id, rec] of this.peers) {
      let inbound = null;
      try {
        const st = await rec.pc.getStats();
        st.forEach((r) => { if (r.type === 'inbound-rtp' && r.kind === 'audio') inbound = { bytes: r.bytesReceived, energy: r.totalAudioEnergy, packets: r.packetsReceived }; });
      } catch {}
      out.peers[id] = { state: rec.pc.connectionState, inbound };
    }
    return out;
  }

  stop() {
    for (const id of [...this.peers.keys()]) this.close(id);
    for (const tr of this.stream?.getTracks() || []) tr.stop();
    this.stream = null;
    this.proc?.disconnect();
    this.src?.disconnect();
    this.sink?.disconnect();
    this.proc = this.src = this.sink = null;
    this.muted = false;
    this.playAt.clear();
  }
}
