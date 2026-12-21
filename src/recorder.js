import { icon } from './icons.js';
import { ClipStore, CLIP_LIMIT, preferences } from './clip-store.js';

const MAX_SECONDS = 180,
  MAX_BYTES = 96 * 1024 * 1024;
export const duration = (seconds) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
export function frameSize(width, height, level) {
  const [long, short] = [
    [854, 480],
    [1280, 720],
    [1920, 1080],
  ][level];
  const landscape = width >= height;
  const scale = Math.min((landscape ? long : short) / width, (landscape ? short : long) / height);
  // Even dimensions for 4:2:0 encoders. Lock the file's orientation on the first frame.
  return [width, height].map((n) => Math.max(2, 2 * Math.round((n * scale) / 2)));
}
function encode(stream, level) {
  const audio = stream.getAudioTracks().length > 0;
  const formats = [
    'video/mp4;codecs=avc1.42E028' + (audio ? ',mp4a.40.2' : ''),
    'video/mp4',
    'video/webm;codecs=vp9' + (audio ? ',opus' : ''),
    'video/webm;codecs=vp8' + (audio ? ',opus' : ''),
    'video/webm',
    '',
  ];
  const options = { videoBitsPerSecond: [2300000, 4800000, 7900000][level], audioBitsPerSecond: 128000 };
  for (const type of formats) {
    try {
      if (type && MediaRecorder.isTypeSupported && !MediaRecorder.isTypeSupported(type)) continue;
      return new MediaRecorder(stream, type ? { ...options, mimeType: type } : options);
    } catch {}
  }
  throw Error('Нет кодека');
}
function instruments(ctx, w, h, run) {
  const s = Math.min(w, h) / 570;
  const speed = Math.round(run.car.speed * 3.6),
    angle = Math.round((Math.abs(run.car.beta) * 180) / Math.PI);
  ctx.save();
  ctx.translate(22 * s, h - 64 * s);
  ctx.scale(s, s);
  ctx.fillStyle = 'rgba(4,15,29,0.76)';
  ctx.fillRect(0, 0, 222, 43);
  ctx.fillStyle = '#ffc64d';
  ctx.fillRect(0, 0, 4, 43);
  ctx.font = '22px "Russo One", sans-serif';
  ctx.fillStyle = 'white';
  ctx.textAlign = 'right';
  ctx.fillText(speed, 67, 29);
  ctx.fillText(angle + '°', 202, 29);
  ctx.font = 'bold 13px "Golos Text Variable",sans-serif';
  ctx.fillStyle = '#c3d5e6';
  ctx.fillText('КМ/Ч', 114, 28);
  ctx.fillStyle = '#7f94a9';
  ctx.fillRect(131, 10, 1, 23);
  ctx.restore();
}

export class Recorder {
  constructor(source, sound, toast) {
    this.source = source;
    this.sound = sound;
    this.toast = toast;
    this.available = typeof source.captureStream === 'function' && typeof MediaRecorder === 'function';
    this.prefs = preferences();
    this.store = new ClipStore();
    this.active = null;
    this.pending = 0;
    this.ticket = 0;
  }
  begin(run, auto = true) {
    this.end();
    this.button = document.querySelector('#hud [data-action=record]');
    this.paint();
    if (auto && this.prefs.auto && this.available) this.start(run);
  }
  toggle(run) {
    if (this.active) this.end();
    else this.start(run);
  }
  async start(run) {
    if (!this.available) {
      this.toast('Этот браузер не поддерживает съёмку заезда');
      return;
    }
    const ticket = ++this.ticket;
    this.sound.unlock();
    await this.store.ready;
    if (ticket !== this.ticket || this.active || document.hidden) return;
    if (this.store.items.length + this.pending >= CLIP_LIMIT) {
      this.toast('Галерея заполнена. Освободи место в «Записях».');
      return;
    }
    const { level, telemetry } = this.prefs;
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = frameSize(this.source.width, this.source.height, level);
    const ctx = canvas.getContext('2d', { alpha: false });
    let stream, tap;
    const release = () => {
      if (tap) this.sound.closeTap(tap);
      stream?.getTracks().forEach((track) => track.stop());
      canvas.width = canvas.height = 1;
    };
    try {
      if (!ctx) throw Error('Нет Canvas');
      stream = canvas.captureStream(30);
      tap = this.sound.tap();
      if (tap) stream.addTrack(tap.stream.getAudioTracks()[0]);
      const media = encode(stream, level);
      const date = Date.now();
      const clip = {
        canvas,
        ctx,
        media,
        telemetry,
        last: -1,
        next: 0,
        parts: [],
        size: 0,
        elapsed: 0,
        start: performance.now(),
        release,
        info: {
          id: date * 1000 + Math.floor(Math.random() * 1000),
          date,
          track: run.track.id,
          car: run.car.spec.id,
          mode: run.mode,
          width: canvas.width,
          height: canvas.height,
          audio: !!tap,
        },
      };
      media.ondataavailable = (e) => {
        if (!e.data.size) return;
        clip.parts.push(e.data);
        clip.size += e.data.size;
        if (clip.size >= MAX_BYTES && this.active === clip) this.end('Достигнут лимит размера');
      };
      media.onerror = () => {
        clip.error = true;
        if (this.active === clip) this.end();
      };
      media.onstop = () => this.save(clip);
      this.active = clip;
      run.hasClip = true;
      this.paint();
    } catch {
      release();
      this.toast('Не удалось начать запись. Попробуй другое качество или браузер.');
    }
  }
  paint() {
    const b = this.button;
    if (!b) return;
    const on = !!this.active;
    b.title = b.ariaLabel = on ? 'Сохранить запись' : 'Записать заезд';
    b.setAttribute('aria-pressed', String(on));
    b.innerHTML = icon(on ? 'stop' : 'record') + (on ? '<small>0:00</small>' : '');
    this.clock = b.querySelector('small');
  }
  time(now) {
    const c = this.active;
    return c ? c.elapsed + (c.start === null ? 0 : Math.max(0, now - c.start) / 1000) : 0;
  }
  pause() {
    const c = this.active;
    if (!c || c.start === null) return;
    c.elapsed = this.time(performance.now());
    c.start = null;
    if (!c.started) return;
    try {
      c.media.pause();
    } catch {
      this.end();
    }
  }
  resume() {
    const c = this.active;
    if (!c || c.start !== null) return;
    c.start = performance.now();
    c.next = 0;
    if (!c.started) return;
    try {
      c.media.resume();
    } catch {
      this.end();
    }
  }
  // Copy the resolved WebGL frame before its drawing buffer is discarded. The DOM,
  // voice elements and the music iframe are intentionally outside this canvas.
  frame(now, run) {
    const c = this.active;
    if (!c || c.start === null || now < c.next) return;
    const {
      ctx,
      canvas: { width: w, height: h },
    } = c;
    c.next = (now - c.next > 50 ? now : c.next) + 1000 / 30;
    const a = this.source.width / this.source.height;
    const dw = Math.min(w, h * a),
      dh = dw / a;
    try {
      if (w - dw > 1 || h - dh > 1) {
        ctx.fillStyle = '#08101d';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(this.source, (w - dw) / 2, (h - dh) / 2, dw, dh);
      if (c.telemetry) instruments(ctx, w, h, run);
      if (!c.started) {
        c.start = performance.now();
        c.elapsed = 0;
        c.media.start(1000);
        c.started = true;
      }
    } catch {
      c.error = true;
      this.end();
      return;
    }
    const seconds = Math.floor(this.time(now));
    if (c.last !== seconds) {
      c.last = seconds;
      if (this.clock) this.clock.textContent = duration(seconds);
      if (seconds >= MAX_SECONDS) this.end('Снято 3 минуты');
    }
  }
  end(reason) {
    ++this.ticket;
    const c = this.active;
    if (!c) return;
    c.info.seconds = this.time(performance.now());
    c.reason = reason;
    this.active = null;
    this.pending++;
    this.paint();
    if (!c.started) {
      this.save(c);
      return;
    }
    try {
      if (c.media.state !== 'inactive') c.media.stop();
    } catch {
      c.error = true;
      this.save(c);
    }
  }
  async save(c) {
    if (c.saved) return;
    c.saved = true;
    if (c === this.active) this.end();
    const { info, parts, media } = c;
    c.release();
    try {
      if (!c.size) {
        this.toast('Видео не сохранилось. Попробуй записать несколько секунд.');
        return;
      }
      const type = (parts[0]?.type || media.mimeType || 'video/webm').split(';')[0];
      const blob = new Blob(parts, { type });
      info.size = blob.size;
      info.type = type;
      parts.length = 0;
      await this.store.save(info, blob);
      const note = c.error
        ? 'Запись прервалась. Проверь ролик в галерее.'
        : c.reason
          ? c.reason + ' · Видео сохранено'
          : 'Заезд сохранён в «Записях»';
      this.toast(info.temporary ? 'Не хватает места. Скачай видео из «Записей» до выхода.' : note);
    } finally {
      this.pending--;
      this.onchange?.();
    }
  }
}
