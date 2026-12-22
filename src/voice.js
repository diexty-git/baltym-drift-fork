import { MeetingCall, audioPacket } from './meet-voice.js';
import { viaRadio } from './radio.js';
import { VoiceBridge, bridgeAvailable } from './voice-bridge.js';
import { icon, iconButton as btn } from './icons.js';

// Each open mic has one outgoing audio-only connection per seated listener.
// Receiving a call never asks for permission and never sends a return stream.
export class RoomVoice {
  constructor(net) {
    this.net = net;
    this.bridge = new VoiceBridge(this);
    this.outgoing = new Map();
    this.incoming = new Map();
    this.backoff = new Map();
    this.sequence = 0;
    this.listen = true;
    this.pending = false;
    this.stream = null;
    this.blocked = false;
    document.addEventListener(
      'pointerdown',
      () => {
        if (this.blocked) this.play();
      },
      { passive: true }
    );
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && (this.stream || this.pending)) this.off();
      this.play();
    });
  }
  attach(peer) {
    this.peer = peer;
    peer.on('call', (call) => {
      if (
        peer !== this.peer ||
        !this.net.ready ||
        call.metadata?.kind !== 'baltym-audio' ||
        call.metadata?.room !== this.net.code ||
        !this.member(call.peer) ||
        this.net.meet
      ) {
        call.close();
        return;
      }
      this.accept(call);
    });
  }
  signal(from, data, sealed = false) {
    const n = this.net;
    if ((!n.meet && !sealed) || !n.ready || (!sealed && (n.radioOnly || viaRadio(data?.source)))) return;
    const msg = audioPacket(n.roster, from, n.slot, data);
    if (!msg || (!n.isHost && msg.source !== data.source)) return;
    if (msg.type === 'offer') {
      try {
        this.accept(new MeetingCall(this, msg.source, msg));
      } catch {}
    } else {
      const map = msg.origin ? this.incoming : this.outgoing;
      map.get(msg.source)?.call.accept(msg);
    }
  }
  accept(call) {
    const id = call.peer,
      previous = this.incoming.get(id);
    if (previous) this.drop(this.incoming, id);
    const entry = { call };
    this.incoming.set(id, entry);
    const remove = () => {
      if (this.incoming.get(id) === entry) this.drop(this.incoming, id);
    };
    call.on('close', remove);
    call.on('error', remove);
    call.on('stream', (stream) => {
      if (
        this.incoming.get(id) !== entry ||
        !this.member(id) ||
        stream.getVideoTracks().length ||
        !stream.getAudioTracks().length
      ) {
        remove();
        return;
      }
      if (entry.audio) return;
      const audio = document.createElement('audio');
      audio.setAttribute('playsinline', '');
      audio.autoplay = true;
      audio.hidden = true;
      audio.dataset.radio = '';
      entry.audio = audio;
      audio.srcObject = stream;
      document.body.append(audio);
      stream.getAudioTracks()[0].addEventListener('ended', remove, { once: true });
      this.play();
      this.render();
    });
    try {
      call.answer();
    } catch {
      remove();
    }
  }
  member(peerId) {
    return peerId && this.net.roster.find((p) => p.slot !== this.net.slot && p.voicePeer === peerId);
  }
  drop(map, id) {
    const entry = map.get(id);
    if (!entry) return;
    map.delete(id);
    clearTimeout(entry.timer);
    if (entry.audio) {
      entry.audio.pause();
      entry.audio.srcObject = null;
      entry.audio.remove();
    }
    try {
      entry.call.close();
    } catch {}
  }
  play() {
    this.blocked = false;
    for (const [peer, { audio }] of this.incoming) {
      if (!audio) continue;
      if (!this.listen || document.hidden || this.net.meeting.muted(this.member(peer))) {
        audio.pause();
        continue;
      }
      if (audio.paused)
        audio.play().catch(() => {
          if (
            !this.listen ||
            !audio.isConnected ||
            document.hidden ||
            this.net.meeting.muted(this.member(peer))
          )
            return;
          this.blocked = true;
          this.render();
        });
    }
  }
  sync() {
    this.bridge.sync();
    for (const id of this.outgoing.keys()) if (!this.member(id) || !this.stream) this.drop(this.outgoing, id);
    for (const id of this.incoming.keys()) if (!this.member(id)?.talk) this.drop(this.incoming, id);
    if (
      this.stream &&
      (this.net.radioOnly || (this.peer && !this.peer.destroyed)) &&
      this.net.ready &&
      this.net.roster.find((q) => q.slot === this.net.slot)?.talk
    ) {
      for (const p of this.net.roster) if (p.voicePeer && p.slot !== this.net.slot) this.dial(p.voicePeer);
    }
    this.render();
  }
  dial(id, attempt = 0) {
    if (this.outgoing.has(id) || !this.stream || !this.member(id) || this.backoff.has(id)) return;
    const overWire = this.net.radioOnly || viaRadio(id);
    if (overWire) {
      if (!this.member(id).voiceWire || !bridgeAvailable()) return;
      if (!this.bridge.ready(id)) return this.bridge.request(id);
    }
    let call;
    const retry = () => {
      if (!this.stream || !this.net.ready || !this.member(id) || this.backoff.has(id)) return;
      if (attempt >= 3) {
        this.net.h.toast('Голосовая связь нестабильна. Переподключи микрофон.');
        return;
      }
      const timer = setTimeout(
        () => {
          this.backoff.delete(id);
          this.dial(id, attempt + 1);
        },
        650 * (attempt + 1)
      );
      this.backoff.set(id, timer);
    };
    try {
      call =
        this.net.meet || overWire
          ? new MeetingCall(this, id)
          : this.peer.call(id, this.stream, { metadata: { kind: 'baltym-audio', room: this.net.code } });
    } catch {}
    if (!call) {
      retry();
      return;
    }
    const entry = { call };
    this.outgoing.set(id, entry);
    const failed = () => {
      if (this.outgoing.get(id) !== entry) return;
      this.drop(this.outgoing, id);
      retry();
    };
    call.on('error', failed);
    call.on('close', failed);
    const pc = call.peerConnection;
    pc?.addEventListener('connectionstatechange', () => {
      if (pc.connectionState === 'failed') failed();
      if (pc.connectionState === 'connected') clearTimeout(entry.timer);
    });
    entry.timer = setTimeout(() => {
      if (!call.open || (pc && pc.connectionState === 'failed')) failed();
    }, 10000);
  }
  async toggle() {
    if (!this.net.ready) return;
    if (this.unavailable) {
      this.net.h.toast('Для микрофона открой игру в браузере с прямой связью');
      return;
    }
    if (this.stream || this.pending) {
      this.off();
      return;
    }
    if (this.noListeners) {
      this.net.h.toast('Остальные подключены через сервер и не услышат голос');
      return;
    }
    if (this.net.meet && this.net.voiceBusy()) {
      this.net.h.toast('Все микрофоны заняты. Подожди или напиши в чат');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.net.h.toast('Микрофон недоступен. Открой игру по HTTPS.');
      return;
    }
    this.pending = true;
    this.render();
    const seq = ++this.sequence;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        video: false,
      });
      if (seq !== this.sequence || !this.net.ready || document.hidden) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      if (!stream.getAudioTracks().length) {
        stream.getTracks().forEach((t) => t.stop());
        throw Error('no track');
      }
      this.pending = false;
      this.stream = stream;
      const track = stream.getAudioTracks()[0];
      track.addEventListener(
        'ended',
        () => {
          if (this.stream === stream) this.off();
        },
        { once: true }
      );
      this.net.announceMic(true);
      this.sync();
      this.play();
    } catch (error) {
      if (seq !== this.sequence) return;
      this.off();
      const text =
        error.name === 'NotAllowedError'
          ? 'Разреши микрофон в настройках сайта и попробуй ещё раз.'
          : error.name === 'NotFoundError'
            ? 'Микрофон не найден.'
            : 'Не удалось включить микрофон.';
      this.net.h.toast(text);
    }
  }
  off(notify = true) {
    ++this.sequence;
    this.pending = false;
    const stream = this.stream;
    this.stream = null;
    for (const timer of this.backoff.values()) clearTimeout(timer);
    this.backoff.clear();
    for (const t of stream?.getTracks() || []) t.stop();
    for (const id of this.outgoing.keys()) this.drop(this.outgoing, id);
    if (stream && notify && this.net.ready) this.net.announceMic(false);
    this.render();
  }
  close() {
    this.off(false);
    this.bridge.clear();
    for (const id of this.incoming.keys()) this.drop(this.incoming, id);
    this.listen = true;
    this.blocked = false;
    this.peer = null;
  }
  action(id) {
    if (id === 'mic') {
      this.toggle();
      return true;
    }
    if (id !== 'listen') return false;
    if (this.unavailable) {
      this.net.h.toast('Голос доступен при прямом соединении');
      return true;
    }
    this.listen = this.blocked || !this.listen;
    this.play();
    this.render();
    return true;
  }
  get unavailable() {
    if (!this.net.radioOnly) return false;
    return !bridgeAvailable() || !this.net.roster.some((p) => p.slot === this.net.slot && p.voiceWire);
  }
  get noListeners() {
    const n = this.net;
    return (
      n.roster.length > 1 &&
      n.roster.every((p) => p.slot === n.slot || ((n.radioOnly || viaRadio(p.voicePeer)) && !p.voiceWire))
    );
  }
  get label() {
    if (this.unavailable) return 'Микрофон недоступен через сервер';
    return this.pending
      ? 'Отменить запрос микрофона'
      : this.stream
        ? 'Выключить микрофон'
        : 'Включить микрофон';
  }
  markup(compact = false) {
    const mic = btn(this.stream ? 'mic' : 'micOff', 'mic', this.label);
    if (compact) return mic;
    if (this.unavailable)
      return `<div class="radioBar">${mic}<button data-action="mic" class="radioLabel">${this.caption()}</button></div>`;
    return `<div class="radioBar">${mic}<button data-action="mic" class="radioLabel">${this.caption()}</button>${btn(this.listen ? 'sound' : 'mute', 'listen', 'Голоса игроков')}</div>`;
  }
  caption() {
    if (this.unavailable) return 'Через сервер · без голоса';
    if (this.net.radioOnly && !this.stream && !this.pending && !this.noListeners)
      return 'Сервер · включить голос';
    if (this.noListeners && !this.pending && !this.stream) return 'У гостей нет голосовой связи';
    return this.pending ? 'Жду разрешения…' : this.stream ? 'Микрофон включён' : 'Микрофон выключен';
  }
  render() {
    for (const node of document.querySelectorAll('button[data-action="mic"]')) {
      node.setAttribute('aria-pressed', String(!!this.stream));
      node.title = node.ariaLabel = this.label;
      if (node.classList.contains('radioLabel')) node.textContent = this.caption();
      else node.innerHTML = icon(this.stream ? 'mic' : 'micOff');
      node.classList.toggle('pending', this.pending);
    }
    for (const node of document.querySelectorAll('button[data-action="listen"]')) {
      node.innerHTML = icon(this.listen && !this.blocked ? 'sound' : 'mute');
      node.title = node.ariaLabel = this.listen && !this.blocked ? 'Выключить голоса' : 'Включить голоса';
      node.classList.toggle('silent', !this.listen || this.blocked);
    }
    for (const el of document.querySelectorAll('[data-voice-slot]')) {
      el.hidden = !this.net.roster.some((p) => p.slot === +el.dataset.voiceSlot && p.talk);
    }
  }
}
