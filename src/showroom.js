import { CARS } from './specs.js';
import { LIGHT_ICONS, nextLight } from './rules.js';
import { icon, iconButton } from './icons.js';
import { displayBuild, isClassic, applyBuild } from './profile.js';
import { clamp, mix, mod, wrap, damp, smooth, DEG } from './math.js';

const galleryId = (hash) => hash.replace(/^#(?:(?:assembly|parts|engine|doors)-)?/, '');
export const galleryHash = (hash) =>
  hash === '#cars' || (hash.startsWith('#') && CARS.some((car) => galleryId(hash) === car.id));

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
    this.spreadStep = this.hoodStep = this.doorStep = this.focus = 0;
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.time = world.theme;
    world.inspection = this;
    this.select(hash);
  }
  select(hash) {
    const idx = CARS.findIndex((car) => galleryId(hash) === car.id);
    this.assembly = /^#assembly-/.test(hash);
    this.bonnet = /^#(engine|parts)-/.test(hash);
    this.doors = /^#(doors|parts)-/.test(hash);
    this.index = idx < 0 ? this.p.model : idx;
    this.classic = !this.assembly && (galleryHash(hash) || isClassic(this.p.garage[this.index]));
    this.draw();
    if (
      this.bonnet ||
      this.doors ||
      this.assembly ||
      this.spreadStep ||
      this.focus ||
      this.hoodStep ||
      this.doorStep
    )
      this.openings();
  }
  link() {
    if (!galleryHash(location.hash)) return;
    const mode = this.assembly
      ? 'assembly-'
      : this.bonnet
        ? this.doors
          ? 'parts-'
          : 'engine-'
        : this.doors
          ? 'doors-'
          : '';
    history.replaceState(null, '', '#' + mode + CARS[this.index].id);
  }
  async openings() {
    const world = this.world;
    if ((this.bonnet || this.doors || this.assembly) && !world.driver.swing) {
      this.loading = true;
      this.indicate();
      const ready = await world.prepareWorkshop();
      if (world.inspection !== this) return;
      this.loading = false;
      if (!ready) {
        this.assembly = this.bonnet = this.doors = false;
        this.indicate('Не удалось загрузить детали. Проверь сеть и попробуй ещё раз.');
        this.link();
        return;
      }
      world.setCar(displayBuild(this.p, this.index, this.classic));
    }
    this.indicate();
    const [yaw, pitch] = this.assembly
      ? [-0.92, 0.431]
      : this.bonnet
        ? this.doors
          ? [-0.904, 0.326]
          : [-2.146, 0.945]
        : this.doors
          ? [-2.449, 0.238]
          : views[0];
    this.view = 0;
    this.target = this.yaw + wrap(yaw - this.yaw);
    this.tilt = pitch;
    this.mag = 1;
    this.closeup = this.bonnet && !this.doors;
    this.ui.querySelector('.inspectAngle').title = label[0];
    if (this.reduced) {
      this.yaw = this.target;
      this.pitch = this.tilt;
    }
  }
  indicate(message = '') {
    const tools = this.ui.querySelector('.openParts');
    tools.setAttribute('aria-busy', String(!!this.loading));
    tools.querySelector('output').textContent = message || (this.loading ? 'Загружаю детали…' : '');
    const assembly = tools.querySelector('[data-action=inspect-assembly]');
    assembly.setAttribute('aria-pressed', String(this.assembly));
    assembly.title = (this.assembly ? 'Собрать' : 'Разобрать') + ' машину';
    assembly.querySelector('span').textContent = this.assembly ? 'Собрать' : 'Разобрать';
    this.ui.querySelector('.modelGallery').href =
      './models/#' + (this.assembly || this.bonnet || this.doors ? 'parts-' : '') + CARS[this.index].id;
    for (const id of ['bonnet', 'doors']) {
      const btn = tools.querySelector('[data-action=inspect-' + id + ']');
      btn.setAttribute('aria-pressed', String(this[id]));
      btn.title = (this[id] ? 'Закрыть ' : 'Открыть ') + (id === 'bonnet' ? 'капот' : 'двери');
      btn.setAttribute('aria-label', btn.title);
    }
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
      <div class="openParts" role="group" aria-label="Осмотр кузова">
        <button data-action="inspect-bonnet">${icon('bonnet')}<span>Капот</span></button>
        <button data-action="inspect-doors">${icon('doors')}<span>Двери</span></button>
        <button data-action="inspect-assembly">${icon('layers')}<span>Разобрать</span></button>
        <output aria-live="polite"></output>
      </div>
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
    this.indicate();
  }
  act(id, value) {
    if (['inspect-back', 'escape', 'garage'].includes(id)) return 'leave';
    if (id === 'inspect-apply') {
      applyBuild(this.p, this.index, this.classic);
      return 'save';
    }
    if (id === 'inspect-bonnet' || id === 'inspect-doors' || id === 'inspect-assembly') {
      const option = id.slice(8);
      if (option === 'assembly') this.bonnet = this.doors = false;
      else this.assembly = false;
      this[option] = !this[option];
      this.link();
      this.openings();
      return;
    }
    if (id === 'inspect-look') this.classic = !!value;
    else if (id === 'inspect-prev' || id === 'inspect-next') {
      this.index = mod(this.index + (id === 'inspect-prev' ? -1 : 1), CARS.length);
      this.link();
    } else if (id === 'inspect-time') {
      this.time = nextLight(this.time);
      this.world.setLocation(this.world.track, true, this.time);
    } else if (id === 'inspect-zoom') {
      this.scale(value * 0.24);
      return;
    } else if (['inspect-reset', 'inspect-angle', 'camera'].includes(id)) {
      if (id === 'inspect-reset' && (this.bonnet || this.doors || this.assembly)) {
        this.openings();
        return;
      }
      this.closeup = false;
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
    this.mag = clamp(this.mag * Math.exp(delta), 0.81, 3.1);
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
    const advance = (v, on) => (this.reduced ? +on : clamp(v + (on ? 1 : -1) * dt * 1.32));
    // Return to the closed pose before a hinge and a translation trade places.
    // Reversing halfway preserves the current progress, including on touch.
    const ready = !!driver.swing && (this.reduced || this.spreadStep === 0);
    const hood = ready && this.bonnet,
      doors = ready && this.doors;
    this.hoodStep = advance(this.hoodStep, hood);
    this.doorStep = advance(this.doorStep, doors);
    const lift = smooth(0, 1, this.hoodStep),
      swing = smooth(0, 1, this.doorStep);
    const spread = !!(driver.swing && this.assembly && (this.reduced || !(swing || lift)));
    this.spreadStep = this.reduced ? +spread : clamp(this.spreadStep + (spread ? 1 : -1) * dt * 0.685);
    driver.swing?.(lift, swing, this.spreadStep);
    const parts = smooth(0, 0.88, this.spreadStep);
    this.focus = this.reduced ? +!!this.closeup : damp(this.focus, this.closeup && ready ? 1 : 0, 5.8, dt);
    const tall = w / h < 0.94,
      side = Math.abs(Math.sin(this.yaw)),
      i = Math.cos(this.yaw);
    const distance = 7.4 + 3.55 * parts;
    // Keep the car in frame in both a square garage and a wide phone.
    const wide = 3.2 + side * 1.79 + 0.5 * Math.abs(i) * side;
    const high = (tall ? 3.24 : 3.28) + Math.sin(Math.max(0, this.pitch)) * (3 - 2 * side);
    const envelope = Math.max(
      wide + swing * (1.52 - 0.89 * side),
      ((high + 0.34 * lift + 0.43 * swing * Math.sin(this.pitch)) * w) / h
    );
    const assemblyView = Math.max(
      7.62 + 1.35 * side,
      ((4.42 + 2.98 * Math.max(0, Math.sin(this.pitch))) * w) / h
    );
    const span =
      mix(mix(envelope, assemblyView, parts), Math.max(2.28, (2.08 * w) / h), this.focus) / this.zoom;
    const center = driver.center + mix(0.27 - 0.14 * parts, -1.156, this.focus);
    const z = center - 0.58 * i * (1 - this.focus) * (1 - parts),
      y = mix(0.696 + 0.121 * lift + 0.147 * parts, 0.759, this.focus);
    const q = Math.cos(this.pitch) * distance;
    cam.position.set(Math.sin(this.yaw) * q, y + Math.sin(this.pitch) * distance, center - i * q);
    cam.fov = (2 * Math.atan(span / ((2 * distance * w) / h))) / DEG;
    cam.up.set(0, 1, 0);
    cam.lookAt(0, y, z);
    cam.setViewOffset(w, h, 0, (tall ? 0.004 : 0.028) * h, w, h);
    cam.updateMatrixWorld();
  }
}
