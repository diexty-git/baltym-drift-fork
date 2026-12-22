import { CARS } from './specs.js';
import { LIGHT_ICONS, nextLight } from './rules.js';
import { icon, iconButton } from './icons.js';
import { displayBuild, isClassic, applyBuild } from './profile.js';
import { clamp, mod, wrap, damp, DEG } from './math.js';

export const galleryHash = (hash) => hash === '#cars' || CARS.some((car) => hash === '#' + car.id);

const views = [
  [-0.839, 0.174],
  [-Math.PI * 0.5, 0.066],
  [-2.415, 0.176],
  [Math.PI, 0.103],
  [0, 0.082],
];
const label = ['Три четверти', 'Профиль', 'Вид сзади сбоку', 'Строго сзади', 'Строго спереди'];
const setLook = (classic, text, hot) =>
  `<button data-action="inspect-look" data-value="${+classic}" aria-pressed="${hot}">${text}</button>`;

export class Showroom {
  constructor(world, ui, p, hash) {
    this.world = world;
    this.ui = ui;
    this.p = p;
    this.view = 0;
    [this.yaw, this.pitch] = views[0];
    this.target = this.yaw;
    this.tilt = this.pitch;
    this.zoom = this.mag = 1;
    this.pointers = new Map();
    this.time = world.theme;
    world.inspection = this;
    this.select(hash);
  }
  select(hash) {
    const idx = CARS.findIndex((car) => hash === '#' + car.id);
    this.index = idx < 0 ? this.p.model : idx;
    this.classic = galleryHash(hash) || isClassic(this.p.garage[this.index]);
    this.draw();
  }
  draw() {
    const i = this.index,
      classic = this.classic,
      car = CARS[i],
      current = this.p.garage[i];
    this.world.setCar(displayBuild(this.p, i, classic));
    const same = isClassic(current) === classic;
    const active = same && i === this.p.model;
    this.ui.innerHTML = `<section class="inspection safe">
      <header>
        <button class="backBtn" data-action="inspect-back">${icon('back')}Гараж</button>
        <div class="lookPicker">
          ${setLook(false, 'Дрифт', !classic)}${setLook(true, 'Классика', classic)}
        </div>
        <div class="inspectTools">
         <a class="iconBtn modelGallery" href="./models/#${car.id}" target="_blank" rel="noopener" aria-label="Открыть студию, сравнение кузовов и заезд №66" title="Студия и заезд №66">${icon('film')}</a>
         ${iconButton(LIGHT_ICONS[this.time], 'inspect-time', 'Сменить время суток')}
         ${iconButton('reset', 'inspect-reset', 'Вернуть камеру')}
        </div>
      </header>
      <div class="inspectZoom">
        <button data-action="inspect-zoom" data-value="1" aria-label="Приблизить">+</button>
        <button data-action="inspect-zoom" data-value="-1" aria-label="Отдалить">−</button>
      </div>
      <footer>
       <div class="inspectModel">
        ${iconButton('prev', 'inspect-prev', 'Предыдущая машина')}
        <div><strong>ВАЗ-${car.id}</strong><span>${car.name} · ${i === 2 ? 'универсал' : 'седан'}</span></div>
        ${iconButton('next', 'inspect-next', 'Следующая машина')}
       </div>
       <button class="inspectAngle" data-action="inspect-angle" title="Сменить ракурс">
        ${icon('orbit')}<span>Ракурс</span></button>
       <button class="inspectApply" data-action="${active ? 'inspect-back' : 'inspect-apply'}">
         ${icon(active ? 'tick' : same ? 'go' : 'garage')}${active ? 'В гараже' : same ? 'Выбрать' : 'Установить'}
       </button>
      </footer>
      <p>${classic ? 'Штампы R13 · Чистый кузов · Без спойлера' : 'Твоя сборка для дрифта'}</p>
    </section>`;
  }
  act(id, value) {
    if (['inspect-back', 'escape', 'garage'].includes(id)) return 'leave';
    if (id === 'inspect-apply') {
      applyBuild(this.p, this.index, this.classic);
      return 'save';
    }
    if (id === 'inspect-look') this.classic = !!value;
    else if (id === 'inspect-prev' || id === 'inspect-next') {
      this.index = mod(this.index + (id === 'inspect-prev' ? -1 : 1), CARS.length);
      if (galleryHash(location.hash)) history.replaceState(null, '', '#' + CARS[this.index].id);
    } else if (id === 'inspect-time') {
      this.time = nextLight(this.time);
      this.world.setLocation(this.world.track, true, this.time);
    } else if (id === 'inspect-zoom') {
      this.scale(value * 0.24);
      return;
    } else if (['inspect-reset', 'inspect-angle', 'camera'].includes(id)) {
      this.view = id === 'inspect-reset' ? 0 : (this.view + 1) % views.length;
      const [yaw, tilt] = views[this.view];
      this.target = this.yaw + wrap(yaw - this.yaw);
      this.tilt = tilt;
      this.mag = 1;
      this.ui.querySelector('.inspectAngle').title = label[this.view];
      return;
    } else return;
    this.draw();
  }
  close() {
    this.pointers.clear();
    this.world.inspection = null;
    this.world.first = true;
    this.world.mirrorSkip = 0;
  }
  scale(delta) {
    this.mag = clamp(this.mag * Math.exp(delta), 0.81, 2.4);
  }
  touch(id, x, y) {
    const pts = this.pointers,
      prev = pts.get(id);
    if (!prev) return;
    if (pts.size === 1) {
      const span = Math.min(innerWidth, innerHeight);
      this.target += ((x - prev.x) * 4.9) / span;
      this.tilt = clamp(this.tilt + ((y - prev.y) * 1.75) / span, -0.057, 1.087);
    } else {
      const other = Array.from(pts.values()).find((v) => v !== prev);
      const size = (x, y) => Math.max(23, Math.hypot(other.x - x, other.y - y));
      this.scale(Math.log(size(x, y) / size(prev.x, prev.y)));
    }
    prev.x = x;
    prev.y = y;
  }
  place(dt) {
    const {
      cam,
      viewport: { width: w, height: h },
      driver,
    } = this.world;
    const fast = this.pointers.size ? 27 : 10;
    const step = (v, t) => damp(v, t, fast, dt);
    this.yaw = step(this.yaw, this.target);
    this.pitch = step(this.pitch, this.tilt);
    this.zoom = step(this.zoom, this.mag);
    const tall = w / h < 0.94,
      side = Math.abs(Math.sin(this.yaw)),
      i = Math.cos(this.yaw);
    const distance = 7.4;
    // Keep the car in frame in both a square garage and a wide phone.
    const wide = 3.2 + side * 1.79 + 0.5 * Math.abs(i) * side;
    const high = (tall ? 3.24 : 3.28) + Math.sin(Math.max(0, this.pitch)) * (3 - 2 * side);
    const span = Math.max(wide, (high * w) / h) / this.zoom;
    const center = driver.center + 0.27;
    const z = center - 0.58 * i,
      y = 0.696;
    const q = Math.cos(this.pitch) * distance;
    cam.position.set(Math.sin(this.yaw) * q, y + Math.sin(this.pitch) * distance, center - i * q);
    cam.fov = (2 * Math.atan(span / ((2 * distance * w) / h))) / DEG;
    cam.up.set(0, 1, 0);
    cam.lookAt(0, y, z);
    cam.setViewOffset(w, h, 0, (tall ? 0.004 : 0.028) * h, w, h);
    cam.updateMatrixWorld();
  }
}
