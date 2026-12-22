import { Tape } from './motion.js';
import { PLACES } from './tracks.js';
import { icon, iconButton as btn } from './icons.js';
import { clamp, mod } from './math.js';
import { EXTRA_VIEWS, CAMERAS } from './film.js';
import { PASS_VIEW } from './pass-camera.js';
import { duration } from './recorder.js';

const views = [...CAMERAS, ...EXTRA_VIEWS];
const viewOrder = [...views.keys(), PASS_VIEW];
const liteOrder = [0, 1, 4, 6];
const rates = [1, 0.5, 0.25, 1.5];
const $ = (id) => document.getElementById(id);
export class Replays {
  constructor(recorder, sound, toast) {
    this.rec = recorder;
    this.sound = sound;
    this.toast = toast;
    this.latest = null;
    this.current = null;
    this.dirty = false;
    this.ready = recorder.store
      .loadReplay()
      .then((data) => {
        if (!this.changed) this.latest = Tape.restore(data, PLACES);
      })
      .catch(() => {});
    this.bindCanvas(recorder.source);
  }
  bindCanvas(canvas) {
    const touches = (this.touches = new Map());
    const interactive = () => this.active && (this.view === 4 || this.view === 6);
    canvas.addEventListener('pointerdown', (e) => {
      if (this.active && this.isDemo && this.view === PASS_VIEW) return this.play(!this.running);
      if (!interactive()) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = touches.get(e.pointerId);
      if (!interactive() || !p) return;
      const film = this.world.film;
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      const yaw = (dx * 6) / Math.min(innerWidth, innerHeight);
      if (touches.size === 1) {
        if (this.view === 4) {
          film.angle += yaw;
          film.height = clamp(film.height + (dy * 7) / innerHeight, 0.52, 6);
        } else {
          film.azimuth += yaw;
          film.tilt = clamp(film.tilt + (dy * 1.63) / innerHeight, -0.4, 0.88);
        }
      } else if (this.view === 6 && touches.size === 2) {
        const other = [...touches.values()].find((t) => t !== p);
        const distance = (x, y) => Math.max(12, Math.hypot(x - other.x, y - other.y));
        film.scaleDrone(Math.log(distance(p.x, p.y) / distance(e.clientX, e.clientY)));
      }
      p.x = e.clientX;
      p.y = e.clientY;
      // Keep playing (and recording) during a drag. Only a paused replay
      // needs to request a new still frame here.
      if (!this.running) this.dirty = true;
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(ev, (e) => touches.delete(e.pointerId));
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.active || this.view !== 6) return;
        e.preventDefault();
        this.world.film.scaleDrone(clamp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015), -0.32, 0.32));
        if (!this.running) this.dirty = true;
      },
      { passive: false }
    );
  }
  begin(world, run) {
    this.finish();
    this.current = new Tape(
      run.track.id,
      world.theme,
      run.mode,
      world.driver.cfg,
      Array.from(world.foes, ([id, actor]) => [id, actor.cfg])
    );
  }
  finish() {
    const tape = this.current;
    this.current = null;
    if (!tape || tape.duration < 0.65) return false;
    this.latest = tape;
    this.changed = true;
    this.rec.store.saveReplay(tape.pack()).catch(() => {
      if (this.latest === tape) this.temporary = true;
    });
    return true;
  }
  async remove() {
    this.changed = true;
    this.latest = null;
    this.temporary = false;
    try {
      await this.rec.store.saveReplay(null);
    } catch {
      this.toast('Не удалось удалить сохранённый повтор.');
    }
  }
  get cameraOrder() {
    return this.world.lite ? liteOrder : viewOrder;
  }
  start(origin, voice, demo = null) {
    const world = this.world;
    const t = demo ?? this.latest;
    if (!t) return;
    // Keep the optional demonstration separate from the player's saved tape,
    // including if IndexedDB finishes opening while they scrub the demo.
    this.playing = t;
    this.isDemo = !!demo;
    this.origin = origin;
    this.active = true;
    this.time = 0;
    this.rateIndex = 0;
    this.view = demo && !world.lite ? PASS_VIEW : 4;
    this.running = true;
    this.track = PLACES[t.track];
    this.mode = t.mode;
    this.car = t.drivers[0].car;
    this.hasClip = false;
    world.setLocation(this.track, false, t.theme);
    world.setCar(t.drivers[0].cfg);
    world.clearRivals();
    for (const d of t.drivers.slice(1)) world.introduce(d.id, d.cfg);
    world.prepareCabin(t.sample(0).car, this.view);
    world.driver.windscreen.motor.reset();
    world.metres = 0;
    world.film.reset();
    this.cut(true);
    const root = $('hud');
    root.classList.remove('practice', 'inCabin', 'isMeet', 'venueLive');
    root.hidden = false;
    root.innerHTML = `
    ${
      demo
        ? '<button data-action="drive-66" class="filmBack drive66">' + icon('steer') + 'За руль</button>'
        : '<button data-action="replay-close" class="filmBack">' + icon('prev') + 'Повтор</button>'
    }
    <div class="hudTools">
      ${voice ? voice.markup(true) : ''}
      ${btn('wiper', 'wiper', 'Взмах дворников · B')}
      ${btn('record', 'record', 'Записать повтор')}
      ${btn('close', 'replay-close', 'Выйти из повтора')}
    </div>
    <div class="director">
      <div class="directorViews">${btn('prev', 'replay-prev', 'Предыдущая камера')}
      <button data-action="camera" id="replayView"></button>
      ${btn('next', 'camera', 'Следующая камера')}</div>
      <div class="directorTime">
       ${btn('pause', 'replay-toggle', 'Пауза')}
       <span id="replayAt"></span>
       <input id="replaySeek" aria-label="Перемотка" type="range" min="0" max="${t.duration}" value="0" step="0.01">
       <span>${duration(t.duration)}</span>
       <button data-action="replay-speed">×1</button>
      </div>
    </div>`;
    voice?.render();
    this.seek = $('replaySeek');
    this.timer = $('replayAt');
    this.seek.addEventListener('input', () => {
      this.time = +this.seek.value;
      if (this.rec.active) this.rec.end();
      this.play(false);
      this.cut(true);
    });
    this.playBtn = root.querySelector('button[data-action=replay-toggle]');
    this.camera(0);
    this.rec.begin(this, false);
    this.sound.unlock();
  }
  cut(clear = false) {
    const w = this.world;
    w.first = true;
    this.dirty = true;
    if (clear) {
      w.driver.windscreen.motor.reset();
      w.traces.clear();
      w.spray.reset();
      this.needsWake = true;
      w.route.userData.snow.clear();
    }
  }
  camera(offset) {
    this.touches.clear();
    const options = this.cameraOrder;
    this.view = options[mod(options.indexOf(this.view) + offset, options.length)];
    if (this.view === 6) {
      const film = this.world.film;
      film.zoom = film.tilt = film.azimuth = 0;
    }
    $('replayView').textContent =
      this.world.lite && this.view < 2
        ? this.view
          ? 'Общий план'
          : 'Сверху'
        : this.view === PASS_VIEW
          ? 'Пролёт'
          : views[this.view];
    this.playBtn
      .closest('.director')
      .classList.toggle('duringPass', this.isDemo && this.running && this.view === PASS_VIEW);
    $('replayView').title =
      this.view === 6 ? 'Проведи для поворота · два пальца или колесо для масштаба' : 'Сменить камеру';
    $('hud').classList.toggle('inCabin', this.view === 3);
    this.cut();
  }
  play(on) {
    if (on && this.time >= this.playing.duration - 0.001) {
      this.time = 0;
      this.cut(true);
    }
    this.running = on;
    this.playBtn
      .closest('.director')
      .classList.toggle('duringPass', this.isDemo && on && this.view === PASS_VIEW);
    this.playBtn.innerHTML = icon(on ? 'pause' : 'play');
    this.playBtn.title = this.playBtn.ariaLabel = on ? 'Пауза' : 'Продолжить';
    if (on) {
      this.rec.resume();
      this.sound.unlock();
    } else {
      this.rec.pause();
      this.sound.mute();
    }
  }
  stop() {
    this.touches.clear();
    this.active = false;
    this.playing = null;
    this.isDemo = false;
    this.rec.end();
    this.sound.mute();
    this.world.clearRivals();
    this.world.first = true;
  }
  handle(id) {
    if (id === 'record') {
      if (!this.rec.active && !this.running) this.play(true);
      this.rec.toggle(this);
    } else if (id === 'replay-speed') {
      this.rateIndex = mod(this.rateIndex + 1, rates.length);
      document.querySelector('[data-action=replay-speed]').textContent =
        '×' + String(rates[this.rateIndex]).replace('.', ',');
    } else if (id === 'replay-toggle' || id === 'pause') this.play(!this.running);
    else if (id === 'camera' || id === 'replay-prev') this.camera(id === 'camera' ? 1 : -1);
  }
  tick(dt, now, resize, muted) {
    const look = this.view === 3 ? this.world.eyes : null;
    if (!this.running && !this.dirty && !resize && !look?.moving()) return;
    const step = this.running && !this.dirty ? dt * rates[this.rateIndex] : 0;
    this.dirty = false;
    const t = this.playing;
    this.time = Math.min(t.duration, this.time + step);
    if (this.needsWake) {
      this.needsWake = false;
      this.world.wake?.(t, this.time);
    }
    const { car, others } = t.sample(this.time);
    this.car = car;
    this.world.film.clock = this.time;
    this.world.render(step, car, others, this.view, false, this.running ? step : dt);
    if (look)
      $('hud')
        .querySelector('[data-action=wiper]')
        .classList.toggle('sweeping', this.world.driver.windscreen.motor.phase >= 0);
    if (this.rec.active) this.rec.frame(now, this);
    this.sound.update(
      car,
      this.running && !muted,
      this.view === 3 ? this.world.driver.windscreen.motor : null,
      others,
      this.world.cam
    );
    this.timer.textContent = duration(this.time);
    this.seek.value = this.time;
    if (this.running && this.time >= t.duration) {
      this.play(false);
      this.rec.end();
    }
  }
}
