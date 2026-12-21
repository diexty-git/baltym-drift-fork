import { Tape } from './motion.js';
import { PLACES } from './tracks.js';
import { icon, iconButton as btn } from './icons.js';
import { clamp, mod } from './math.js';
import { EXTRA_VIEWS } from './film.js';
import { CAMERAS } from './world.js';
import { duration } from './recorder.js';

const views = [...CAMERAS, ...EXTRA_VIEWS];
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
    let grab = null;
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || this.view !== 4) return;
      const film = this.world.film;
      grab = { x: e.clientX, y: e.clientY, id: e.pointerId, angle: film.angle, height: film.height };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!this.active || this.view !== 4 || grab?.id !== e.pointerId) return;
      const film = this.world.film;
      film.angle = grab.angle + ((e.clientX - grab.x) * 6) / Math.min(innerWidth, innerHeight);
      film.height = clamp(grab.height + ((e.clientY - grab.y) * 7) / innerHeight, 0.52, 6);
      this.dirty = true;
    });
    canvas.addEventListener('lostpointercapture', () => {
      grab = null;
    });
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
  start(world, origin, voice) {
    const t = this.latest;
    if (!t) return;
    this.origin = origin;
    this.active = true;
    this.world = world;
    this.time = 0;
    this.rateIndex = 0;
    this.view = 4;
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
    <button data-action="replay-close" class="filmBack">${icon('prev')}Повтор</button>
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
      w.route.userData.snow.clear();
    }
  }
  camera(offset) {
    this.view = mod(this.view + offset, views.length);
    $('replayView').textContent = views[this.view];
    $('hud').classList.toggle('inCabin', this.view === 3);
    this.cut();
  }
  play(on) {
    if (on && this.time >= this.latest.duration - 0.001) {
      this.time = 0;
      this.cut(true);
    }
    this.running = on;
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
    this.active = false;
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
    const t = this.latest;
    this.time = Math.min(t.duration, this.time + step);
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
