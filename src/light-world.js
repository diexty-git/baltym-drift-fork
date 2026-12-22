// Canvas recovery for in-app browsers without WebGL 2. It consumes the
// exact same car snapshots, track and remote roster as the full renderer.
import { dent } from './damage.js';
import { PAINT } from './specs.js';
import { ParkingView } from './parking-view.js';
import { FilmCamera } from './film.js';
import { WiperMotor } from './wiper.js';
import { BAYS, RINGS, ISLANDS, SLALOM, GATE_Z, GATE_X } from './plaza.js';
import { clamp, wrap } from './math.js';

function disc(g, x, z, r, color) {
  g.beginPath();
  g.arc(x, z, r, 0, 2 * Math.PI);
  g.fillStyle = color;
  g.fill();
}
function stripe(g, x, z, width, depth, color) {
  g.fillStyle = color;
  g.fillRect(x - width / 2, z - depth / 2, width, depth);
}
function checker(g, width) {
  for (let i = 0; i < width * 2; i++)
    for (let j = 0; j < 2; j++)
      stripe(g, -width / 2 + i * 0.5 + 0.25, j * 0.5, 0.5, 0.5, (i + j) % 2 ? '#273443' : '#f7fcff');
}

function vehicle(g, state, cfg, shadow, dark, mini) {
  const color = '#' + PAINT[cfg.paint ?? 0][1].toString(16).padStart(6, '0');
  g.save();
  g.translate(state.x, state.z);
  g.rotate(state.yaw);
  if (!mini) {
    const light = g.createLinearGradient(0, -1.8, 0, -12);
    light.addColorStop(0, dark ? '#fff2cdaa' : '#fff9df6e');
    light.addColorStop(1, '#fff1b700');
    g.fillStyle = light;
    g.beginPath();
    g.moveTo(-0.75, -1.9);
    g.lineTo(-3.4, -12);
    g.lineTo(3.4, -12);
    g.lineTo(0.75, -1.9);
    g.fill();
  }
  stripe(g, 0.14, 0.16, 1.86, 4.32, shadow);
  stripe(g, 0, 0, 1.59, 4.15, '#101b27');
  for (const side of [-1, 1]) {
    g.save();
    g.translate(side * 0.72, -1.14);
    g.rotate(state.steer || 0);
    stripe(g, 0, 0, 0.23, 0.65, '#172331');
    g.restore();
    stripe(g, side * 0.84, -0.45, 0.15, 0.23, color);
  }
  stripe(g, 0, 0, 1.53, 3.98, color);
  stripe(g, 0, -1.51, 1.26, 0.86, '#ffffff20');
  stripe(g, 0, -1.91, 1.42, 0.04, '#ffffff80');
  stripe(g, 0, -1.1, 0.98, 0.075, '#15273f77');
  const estate = cfg.model === 2;
  stripe(g, 0, estate ? 0.38 : 0.18, 1.43, estate ? 2.71 : 2.22, '#15293e');
  stripe(g, 0, -0.68, 1.31, 0.36, '#315774');
  stripe(g, 0, -0.83, 1.3, 0.07, '#7fa0be');
  stripe(g, 0, 0.17, 1.46, 0.07, color);
  stripe(g, 0, estate ? 0.49 : 0.13, 1.27, estate ? 2.05 : 1.26, color);
  stripe(g, 0, estate ? 0.47 : 0.11, 1.23, estate ? 1.99 : 1.2, '#ffffff22');
  if (cfg.vinyl !== 2) {
    stripe(g, 0, 0.12, 0.98, 0.76, '#f4f2e7');
    g.fillStyle = '#152434';
    g.font = '900 0.61px Arial';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(cfg.number || '66'), 0, 0.16, 0.96);
  }
  stripe(g, 0, 1.87, 1.34, 0.055, '#071d335e');
  for (const side of [-1, 1]) {
    stripe(g, 0.51 * side, -2, 0.45, 0.16, '#fffdd2');
    stripe(g, 0.51 * side, 2, 0.42, 0.16, state.brake > 0.1 || state.hand > 0.2 ? '#ffb35c' : '#f33422');
    if (state.brake > 0.1 || state.hand > 0.2) disc(g, 0.51 * side, 2.15, 0.35, '#fe562f60');
    stripe(g, side * 0.615, 0.18, 0.044, 1.28, '#ffffff66');
  }
  if (state.dents && !mini) {
    for (let i = 0; i < 10; i++) {
      const level = dent(state.dents, i);
      if (!level) continue;
      const end = i === 0 || i === 9;
      g.save();
      if (end) g.translate(0, i ? 1.925 : -1.925);
      else {
        g.translate(i % 2 ? -0.715 : 0.715, [-1.595, -0.408, 0.431, 1.529][(i - 1) >> 1]);
        g.rotate(1.54);
      }
      const w = 0.182 + level * 0.082;
      stripe(g, 0, 0, w, 0.06 + level * 0.019, '#1b232db3');
      stripe(g, 0.051, 0.054, 0.66 * w, 0.024, '#e1e1e4cc');
      g.restore();
    }
  }
  g.restore();
}
function field(g, arena, light, signal) {
  for (const p of BAYS) {
    g.save();
    g.translate(p.x, p.z);
    g.rotate(p.yaw);
    g.strokeStyle = light;
    g.lineWidth = 0.1;
    g.strokeRect(-1.57, -2.89, 3.14, 5.78);
    g.restore();
  }
  g.save();
  g.translate(0, GATE_Z);
  checker(g, 2 * GATE_X);
  g.restore();
  g.setLineDash([2, 1]);
  g.strokeStyle = light;
  g.lineWidth = 0.23;
  for (const p of RINGS) {
    g.beginPath();
    g.arc(p.x, p.z, p.r, 0, Math.PI * 2);
    g.stroke();
  }
  g.setLineDash([]);
  for (const p of ISLANDS) {
    disc(g, p.x, p.z, p.r, '#11253d');
    disc(g, p.x, p.z, p.r * 0.71, signal === 5 ? '#55fbb0' : signal ? '#fb3a21' : '#ebfaff');
    disc(g, p.x, p.z, p.r * 0.46, '#21364a');
  }
  for (const p of SLALOM) {
    disc(g, p.x, p.z, 0.43, '#fcffff');
    disc(g, p.x, p.z, 0.34, '#fe4917');
  }
}

export class LightWorld {
  constructor(canvas) {
    this.lite = true;
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    if (!this.g) throw Error('Нет Canvas');
    this.foes = new Map();
    this.traces = new Map();
    this.parking = new ParkingView();
    this.film = new FilmCamera();
    this.driver = { windscreen: { motor: new WiperMotor() } };
    this.route = { userData: { snow: new Map() } };
    this.orbitTarget = -1.08;
    this.lastMode = 0;
    this.spray = { reset: () => this.traces.clear() };
    this.first = true;
  }
  init() {
    this.resize();
  }
  resize() {
    this.viewport = { width: innerWidth, height: innerHeight };
    this.ratio = Math.min(
      devicePixelRatio || 1,
      1.6,
      Math.sqrt(1550000 / Math.max(1, innerWidth * innerHeight))
    );
    this.canvas.width = Math.max(1, Math.round(innerWidth * this.ratio));
    this.canvas.height = Math.max(1, Math.round(innerHeight * this.ratio));
  }
  setQuality() {
    this.resize();
  }
  adapt() {}
  prepareCabin() {}
  setLocation(track, show, theme) {
    this.show = show;
    this.theme = theme;
    if (this.track === track) return;
    this.track = track;
    const course = (this.course = new Path2D());
    track.path.forEach(({ x, z }, i) => (i ? course.lineTo(x, z) : course.moveTo(x, z)));
    course.closePath();
  }
  setCar(cfg) {
    this.driver.cfg = cfg;
  }
  introduce(id, cfg) {
    this.foes.set(id, { cfg });
  }
  remove(id) {
    this.foes.delete(id);
    this.traces.delete(id);
  }
  clearRivals() {
    this.foes.clear();
    this.traces.clear();
  }
  marks(g, c) {
    const id = c.id || 'me';
    let history = this.traces.get(id);
    if (!history) this.traces.set(id, (history = []));
    const prev = history[history.length - 1];
    const d = prev ? Math.hypot(prev.x - c.x, prev.z - c.z) : 9;
    if (d > 4) history.length = 0;
    if (d > 0.48) {
      history.push({ x: c.x, z: c.z, s: Math.sin(c.yaw), k: Math.cos(c.yaw) });
      if (history.length > 110) history.shift();
    }
    if (history.length < 2) return;
    g.lineWidth = 0.18;
    g.strokeStyle = this.theme >= 3 ? '#a7d7f22b' : '#2b40532b';
    g.beginPath();
    for (const side of [-0.67, 0.67]) {
      let head = true;
      for (const a of history) {
        const x = a.x + side * a.k - 1.15 * a.s,
          z = a.z + side * a.s + 1.15 * a.k;
        if (head) g.moveTo(x, z);
        else g.lineTo(x, z);
        head = false;
      }
    }
    g.stroke();
  }
  render(dt, car, others = [], mode = 0, garage = false) {
    if (innerWidth !== this.viewport.width || innerHeight !== this.viewport.height) this.resize();
    const w = innerWidth,
      h = innerHeight,
      g = this.g;
    if (!w || !h) return;
    const dark = this.theme >= 3,
      ice = ['#97aaba', '#9db8ca', '#b7a6a9', '#253e57', '#6888a8'][this.theme] || '#97aaba';
    const snow = dark ? '#647d99' : '#e8f4fc';
    const ink = dark ? '#94b7da' : '#f5fcff';
    g.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    g.fillStyle = this.show ? ice : snow;
    g.fillRect(0, 0, w, h);
    if (this.show || !car) {
      const s = Math.min(w, h),
        portrait = w < h;
      g.translate(
        w * (portrait ? 0.5 : garage ? 0.29 : 0.675),
        h * (portrait ? (garage ? 0.275 : 0.415) : 0.485)
      );
      g.scale(s * 0.139, s * 0.139);
      for (let i = -5; i <= 5; i++) stripe(g, 0, i * 3.1, 7, 0.06, ink);
      vehicle(
        g,
        { x: 0, z: 0, yaw: this.orbitTarget, dents: this.parkedDents },
        this.driver.cfg,
        '#10223070',
        dark,
        false
      );
      return;
    }
    this.lastMode = mode === 1 ? 1 : mode >= 4 ? mode : 0;
    const arena = this.track.arena,
      park = mode === 7,
      drone = mode === 6;
    const yaw = park
      ? this.parking.angle
      : drone
        ? this.film.azimuth
        : mode === 4
          ? this.film.angle
          : car.yaw - clamp(car.beta || 0, -1.25, 1.25) * 0.82;
    this.angle = this.first ? yaw : this.angle + wrap(yaw - this.angle) * (1 - Math.exp(-dt * 6));
    if (park || drone || mode === 4) this.angle = yaw;
    const span = park
      ? 19 * Math.exp(this.parking.zoom * 1.45)
      : drone
        ? 49 * Math.exp(this.film.zoom)
        : mode === 1
          ? 57
          : mode === 5
            ? 46
            : 27 + Math.min(10, car.speed * 0.36);
    const zoom = Math.max(0.3, Math.min(w * 1.38, h) / span);
    const px = w / 2,
      py = h * (park || drone || car.parked ? 0.5 : 0.6);
    g.save();
    g.translate(px, py);
    g.scale(zoom, zoom);
    g.rotate(-this.angle);
    g.translate(-car.x, -car.z);
    g.lineJoin = 'round';
    if (arena) {
      g.fillStyle = ice;
      g.fill(this.course);
      g.strokeStyle = ink;
      g.lineWidth = 0.4;
      g.stroke(this.course);
      field(g, arena, ink, car.signal);
    } else {
      g.strokeStyle = dark ? '#364f6b' : '#c3d6de';
      g.lineWidth = this.track.width + 1.2;
      g.stroke(this.course);
      g.strokeStyle = ice;
      g.lineWidth = this.track.width;
      g.stroke(this.course);
      g.save();
      const start = this.track.at(0);
      g.translate(start.x, start.z);
      g.rotate(start.yaw);
      checker(g, this.track.width);
      g.restore();
      for (let i = 0; i < this.track.path.length; i += 5) {
        const p = this.track.path[i];
        if (Math.abs(p.x - car.x) > 85 || Math.abs(p.z - car.z) > 85) continue;
        for (const side of [-1, 1]) {
          const x = p.x + Math.cos(p.yaw) * this.track.half * side,
            z = p.z + Math.sin(p.yaw) * this.track.half * side;
          disc(g, x, z, 0.34, '#f15119');
          disc(g, x, z, 0.17, '#f7fdff');
        }
      }
    }
    // World-anchored scratches provide a sense of speed on open ice.
    const distance = Math.min(130, Math.hypot(w, h) / zoom);
    g.strokeStyle = dark ? '#d3f0ff1b' : '#ffffff45';
    g.lineWidth = 0.05;
    g.beginPath();
    for (let i = Math.floor((car.x - distance) / 4); i * 4 < car.x + distance; i++)
      for (let j = Math.floor((car.z - distance) / 4); j * 4 < car.z + distance; j++) {
        const k = i * 721 + j * 83,
          x = i * 4 + Math.sin(k) * 1.95,
          z = j * 4 + Math.cos(k * 17) * 1.95;
        g.moveTo(x, z);
        g.lineTo(x + Math.cos(k) * 1.55, z + Math.sin(k * 23) * 1.45);
      }
    g.stroke();
    this.marks(g, car);
    for (const c of others) this.marks(g, c);
    for (const c of others) {
      const v = this.foes.get(c.id);
      if (v) vehicle(g, c, v.cfg, '#10233354', dark, zoom < 6);
    }
    vehicle(g, car, this.driver.cfg, '#10233372', dark, false);
    g.restore();
    if (others.length) {
      const y = py - 2.3 * zoom - 7;
      g.beginPath();
      g.moveTo(px - 7, y - 9);
      g.lineTo(px + 7, y - 9);
      g.lineTo(px, y);
      g.closePath();
      g.lineWidth = 1.5;
      g.strokeStyle = '#fff';
      g.stroke();
      g.fillStyle = '#ff531a';
      g.fill();
    }
    this.first = false;
  }
}
