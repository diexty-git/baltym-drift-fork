import { CARS } from './specs.js';
import { LIGHT_ICONS, nextLight } from './rules.js';
import { icon, iconButton } from './icons.js';
import { displayBuild, isClassic, applyBuild } from './profile.js';
import { clamp, mix, mod, wrap, damp, smooth, DEG } from './math.js';

const galleryId = (hash) =>
  hash.replace(/^#(?:chassis-(?:assembly-)?|assembly-|(?:boot-)?(?:(?:parts|engine|doors)-)?)/, '');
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
    this.detailStep = this.chassisStep = 0;
    this.detailed = false;
    this.spreadStep = this.hoodStep = this.doorStep = this.bootStep = this.focus = 0;
    this.reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.time = world.theme;
    world.inspection = this;
    this.select(hash);
  }
  select(hash) {
    this.unfocus();
    this.pointers.clear();
    const idx = CARS.findIndex((car) => galleryId(hash) === car.id);
    this.chassis = /^#chassis-/.test(hash);
    this.assembly = /^#(?:chassis-)?assembly-/.test(hash);
    this.boot = /^#boot-/.test(hash);
    this.bonnet = /^#(?:boot-)?(engine|parts)-/.test(hash);
    this.doors = /^#(?:boot-)?(doors|parts)-/.test(hash);
    this.index = idx < 0 ? this.p.model : idx;
    this.classic =
      !this.assembly && !this.chassis && (galleryHash(hash) || isClassic(this.p.garage[this.index]));
    this.draw();
    if (
      this.bonnet ||
      this.doors ||
      this.boot ||
      this.bootStep ||
      this.assembly ||
      this.chassis ||
      this.chassisStep ||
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
    const prefix = this.chassis ? 'chassis-' : this.boot ? 'boot-' : '';
    history.replaceState(null, '', '#' + prefix + mode + CARS[this.index].id);
  }
  async openings() {
    this.unfocus();
    const world = this.world;
    if ((this.bonnet || this.doors || this.boot || this.assembly || this.chassis) && !world.driver.swing) {
      this.loading = true;
      this.indicate();
      const ready = await world.prepareWorkshop();
      if (world.inspection !== this) return;
      this.loading = false;
      if (!ready) {
        this.chassis = this.assembly = this.bonnet = this.doors = this.boot = false;
        this.indicate('Не удалось загрузить детали. Проверь сеть и попробуй ещё раз.');
        this.link();
        return;
      }
      world.setCar(displayBuild(this.p, this.index, this.classic));
    }
    this.indicate();
    const [yaw, pitch] = this.chassis
      ? this.assembly
        ? [-1.006, 0.595]
        : [-1.072, 0.452]
      : this.assembly
        ? [-0.92, 0.431]
        : this.boot
          ? this.bonnet || this.doors
            ? [-2.399, 0.354]
            : (this.index === 2 || this.index === 3)
              ? [-2.919, 0.174]
              : [-2.924, 0.657]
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
    this.closeup = this.doors ? 0 : this.boot ? (this.bonnet ? 0 : -1) : +this.bonnet;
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
    const rolling = tools.querySelector('[data-action=inspect-chassis]');
    rolling.setAttribute('aria-pressed', String(this.chassis));
    rolling.title = this.chassis ? 'Вернуть кузов' : 'Посмотреть шасси без кузова';
    rolling.setAttribute('aria-label', rolling.title);
    const shot = this.chassis
      ? 'chassis-'
      : this.assembly
        ? 'parts-'
        : this.bonnet && this.doors
          ? 'open-'
          : this.boot
            ? 'boot-'
            : this.bonnet
              ? 'engine-'
              : this.doors
                ? 'inside-'
                : '';
    this.ui.querySelector('.modelGallery').href = './models/#' + shot + CARS[this.index].id;
    for (const id of ['bonnet', 'doors', 'boot']) {
      const btn = tools.querySelector('[data-action=inspect-' + id + ']');
      btn.setAttribute('aria-pressed', String(this[id]));
      btn.title =
        (this[id] ? 'Закрыть ' : 'Открыть ') +
        (id === 'bonnet' ? 'капот' : id === 'boot' ? 'багажник' : 'двери');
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
         <a class="iconBtn modelGallery" href="./models/#${car.id}" target="_blank" rel="noopener" aria-label="Открыть студию и видео" title="Студия и видео">${icon('film')}</a>
         ${iconButton(LIGHT_ICONS[this.time], 'inspect-time', 'Сменить время суток')}
         ${iconButton('reset', 'inspect-reset', 'Вернуть камеру')}
        </div>
      </header>
      <div class="openParts" role="group" aria-label="Осмотр кузова">
        <button data-action="inspect-bonnet">${icon('bonnet')}<span>Капот</span></button>
        <button data-action="inspect-doors">${icon('doors')}<span>Двери</span></button>
        <button data-action="inspect-boot">${icon('boot')}<span>Багажник</span></button>
        <button data-action="inspect-chassis">${icon('chassis')}<span>Шасси</span></button>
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
        <div><strong>${car.brand ? car.brand + ' ' + car.id : 'ВАЗ-' + car.id}</strong><span>${car.name} · ${car.bodyStyle || (i >= 2 ? 'универсал' : 'седан')}</span></div>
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
    if (
      id === 'inspect-bonnet' ||
      id === 'inspect-doors' ||
      id === 'inspect-boot' ||
      id === 'inspect-chassis' ||
      id === 'inspect-assembly'
    ) {
      const option = id.slice(8);
      if (option === 'assembly' || option === 'chassis') this.bonnet = this.doors = this.boot = false;
      else this.chassis = this.assembly = false;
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
      if (
        id === 'inspect-reset' &&
        (this.bonnet || this.doors || this.boot || this.assembly || this.chassis)
      ) {
        this.openings();
        return;
      }
      this.unfocus();
      this.closeup = false;
      this.view = id === 'inspect-reset' ? 0 : (this.view + 1) % views.length;
      const [yaw, tilt] = views[this.view];
      this.target = this.yaw + wrap(yaw - this.yaw);
      this.tilt = tilt;
      this.mag = 1;
      this.ui.querySelector('.inspectAngle').title = label[this.view];
      return;
    } else return;
    if (id !== 'inspect-time') this.unfocus();
    this.draw();
    if (this.boot && this.closeup === -1 && (id === 'inspect-next' || id === 'inspect-prev')) this.openings();
  }
  close() {
    this.pointers.clear();
    this.unfocus();
    this.world.inspection = null;
    this.world.first = true;
    this.world.mirrorSkip = 0;
  }
  scale(delta) {
    this.mag = clamp(this.mag * Math.exp(delta), 0.81, 3.1);
  }
  get still() {
    return (
      !this.loading &&
      !this.pointers.size &&
      this.chassisStep === +this.chassis &&
      this.spreadStep === +this.assembly &&
      this.hoodStep === +this.bonnet &&
      this.doorStep === +this.doors &&
      this.bootStep === +this.boot &&
      this.detailStep === +this.detailed &&
      Math.abs(this.yaw - this.target) < 0.00018 &&
      Math.abs(this.pitch - this.tilt) < 0.00018 &&
      Math.abs(this.mag - this.zoom) < 0.0002 &&
      Math.abs(this.focus - (this.closeup || 0)) < 0.0002
    );
  }
  press({ pointerId, clientX: x, clientY: y, button, timeStamp }) {
    const tap = button === 0 && !this.pointers.size;
    for (const p of this.pointers.values()) p.tap = false;
    this.pointers.set(pointerId, { x, y, x0: x, y0: y, tap, timeStamp });
  }
  release({ pointerId, clientX: x, clientY: y, type, timeStamp }) {
    const p = this.pointers.get(pointerId);
    this.pointers.delete(pointerId);
    if (
      type !== 'pointerup' ||
      !p?.tap ||
      timeStamp - p.timeStamp > 500 ||
      Math.hypot(x - p.x0, y - p.y0) > 7
    )
      return;
    if (this.detailed) return this.unfocus();
    // Don't lock onto a location a panel is about to vacate.
    if (
      this.loading ||
      this.chassisStep !== +this.chassis ||
      this.spreadStep !== +this.assembly ||
      this.hoodStep !== +this.bonnet ||
      this.doorStep !== +this.doors ||
      this.bootStep !== +this.boot
    )
      return;
    const at = this.world.inspectAt(x, y);
    if (!at) return;
    this.anchor = at;
    this.previousMag = this.mag;
    this.mag = 1;
    this.detailed = true;
    this.ui.classList.add('inspectDetail');
  }
  unfocus() {
    if (!this.detailed) return;
    this.detailed = false;
    this.mag = this.previousMag;
    this.ui.classList.remove('inspectDetail');
  }
  touch(id, x, y) {
    const pts = this.pointers,
      prev = pts.get(id);
    if (!prev) return;
    if (prev.tap && Math.hypot(x - prev.x0, y - prev.y0) > 7) prev.tap = false;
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
    this.bootStep = advance(this.bootStep, ready && this.boot);
    const rear = smooth(0, 1, this.bootStep);
    this.doorStep = advance(this.doorStep, doors);
    const lift = smooth(0, 1, this.hoodStep),
      swing = smooth(0, 1, this.doorStep);
    const spread = !!(driver.swing && this.assembly && (this.reduced || !(swing || lift || rear)));
    this.spreadStep = this.reduced ? +spread : clamp(this.spreadStep + (spread ? 1 : -1) * dt * 0.685);
    const stripped = !!driver.swing && this.chassis && !(swing || lift || rear);
    this.chassisStep = advance(this.chassisStep, stripped);
    const rolling = smooth(0, 1, this.chassisStep);
    driver.swing?.(lift, swing, this.spreadStep, rear, stripped);
    const parts = smooth(0, 0.88, this.spreadStep);
    const destination = ready ? this.closeup || 0 : 0;
    this.focus = this.reduced ? destination : damp(this.focus, destination, 5.8, dt);
    const near = Math.abs(this.focus),
      boot = this.focus < 0;
    const tall = w / h < 0.94,
      side = Math.abs(Math.sin(this.yaw)),
      i = Math.cos(this.yaw);
    const distance = 7.4 + 3.55 * parts;
    // Keep the car in frame in both a square garage and a wide phone.
    const wide = 3.2 + side * 1.79 + 0.5 * Math.abs(i) * side - 0.28 * rolling;
    const high = (tall ? 3.24 : 3.28) - 0.86 * rolling + Math.sin(Math.max(0, this.pitch)) * (3 - 2 * side);
    const envelope = Math.max(
      wide + swing * (1.52 - 0.89 * side) + rear * ((this.index === 2 || this.index === 3) ? 0.54 : 0.12) * side,
      ((high + 0.34 * lift + 0.42 * rear + 0.43 * swing * Math.sin(this.pitch)) * w) / h
    );
    const assemblyView = Math.max(
      7.62 + 1.35 * side - 0.75 * rolling,
      ((4.42 - 0.54 * rolling + (2.98 - 0.28 * rolling) * Math.max(0, Math.sin(this.pitch))) * w) / h
    );
    // A detail is a fixed point in the model, even when the user orbits.
    // Match the angle and lens at each end, and return to the original zoom.
    this.detailStep = this.reduced
      ? +this.detailed
      : clamp(this.detailStep + (this.detailed ? 1 : -1) * dt * 2.42);
    const macro = smooth(0, 1, this.detailStep);
    const width = mix(
      mix(envelope, assemblyView, parts),
      Math.max(boot ? 2.14 : 2.28, ((boot ? ((this.index === 2 || this.index === 3) ? 2.175 : 2.007) : 2.08) * w) / h),
      near
    );
    const span = mix(width, Math.max(1.12, (0.95 * w) / h), macro) / this.zoom;
    const center =
      driver.center + mix(0.27 - 0.14 * parts + rear * 0.12 - 0.074 * rolling, boot ? 1.943 : -1.156, near);
    const z = center - 0.58 * i * (1 - near) * (1 - parts),
      y = mix(
        0.696 + 0.121 * lift + 0.147 * parts + 0.1 * rear - (0.29 + 0.205 * parts) * rolling,
        boot ? ((this.index === 2 || this.index === 3) ? 0.951 : 0.834) : 0.759,
        near
      );
    const q = Math.cos(this.pitch) * distance;
    const x = macro ? this.anchor.x * macro : 0;
    const height = macro ? mix(y, this.anchor.y, macro) : y;
    const depth = macro ? mix(center, this.anchor.z, macro) : center;
    cam.position.set(
      x + Math.sin(this.yaw) * q,
      Math.max(0.093, height + Math.sin(this.pitch) * distance),
      depth - i * q
    );
    cam.fov = (2 * Math.atan(span / ((2 * distance * w) / h))) / DEG;
    cam.up.set(0, 1, 0);
    cam.lookAt(x, height, macro ? mix(z, this.anchor.z, macro) : z);
    cam.setViewOffset(w, h, 0, (tall ? 0.004 : 0.028) * h, w, h);
    cam.updateMatrixWorld();
  }
}
