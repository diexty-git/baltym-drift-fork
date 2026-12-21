import { clamp } from './math.js';
import { icon } from './icons.js';

export const driveControlMarkup = () => `
  <div id="steer-pad" class="pad">
    <button data-pad="left" aria-label="Влево">${icon('prev')}</button>
    <button data-pad="right" aria-label="Вправо">${icon('next')}</button>
    <div id="slider"><i></i>${icon('steer')}</div>
  </div>
  <div class="pedals">
    <button class="handbrake" data-pad="hand" aria-label="Ручник">${icon('hand')}<span>РУЧНИК</span></button>
    <button class="pedal stop" data-pad="brake" aria-label="Тормоз и задний ход"><i></i><span>ТОРМОЗ</span></button>
    <button class="pedal gas" data-pad="gas" aria-label="Газ"><i></i><span>ГАЗ</span></button>
  </div>
`;
const driveKeys = [
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowLeft',
  'ArrowDown',
  'ArrowRight',
  'Space',
  'ShiftLeft',
  'ShiftRight',
];
const choices = {
  KeyR: 'recover',
  Escape: 'escape',
  KeyC: 'camera',
  KeyP: 'pause',
  KeyM: 'audio',
  KeyF: 'fullscreen',
  KeyT: 'meet-chat',
  KeyO: 'meet-look',
  KeyL: 'meet-list',
  KeyV: 'mic',
  KeyK: 'record',
  KeyB: 'wiper',
};
const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
function contains(rect, x, y) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export class Controls {
  constructor(el, settings, action, onTouch) {
    this.el = el;
    this.settings = settings;
    this.active = false;
    this.keys = new Set();
    this.pad = { steer: 0, gas: 0, brake: 0, hand: 0 };
    this.touches = new Map();
    this.nodes = {};
    this.value = { steer: 0, gas: 0, brake: 0, hand: 0 };
    this.touchMode = touch;
    el.innerHTML = driveControlMarkup();
    this.left = el.querySelector('#steer-pad');
    for (const node of el.querySelectorAll('[data-pad]')) this.nodes[node.dataset.pad] = node;
    this.render();
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (!this.active || e.button !== 0) return;
      const start =
        e.target.closest('[data-pad]')?.dataset.pad || (this.left.contains(e.target) ? 'turn' : '');
      if (!start) return;
      e.preventDefault();
      onTouch();
      el.setPointerCapture(e.pointerId);
      this.touches.set(e.pointerId, {
        start,
        x: e.clientX,
        y: e.clientY,
        origin: e.clientY,
        time: e.timeStamp,
        // Resizing or changing orientation releases touches. Until then,
        // avoid recalculating layout inside every throttle / steering event.
        area: (start === 'gas' ? this.nodes.hand : this.left).getBoundingClientRect(),
        travel:
          start === 'gas'
            ? Math.max(22, Math.min(innerHeight - e.clientY - 12, this.nodes.gas.offsetHeight * 0.49))
            : 1,
      });
      this.read();
    });
    const move = (e) => {
      const p = this.touches.get(e.pointerId);
      if (!p || e.timeStamp < p.time) return;
      p.time = e.timeStamp;
      if (p.x === e.clientX && p.y === e.clientY) return;
      p.x = e.clientX;
      p.y = e.clientY;
      this.read();
    };
    // On supporting browsers, apply the raw position as soon as it arrives.
    // The normal, frame-aligned event also handles Safari and older WebViews.
    if ('onpointerrawupdate' in window) el.addEventListener('pointerrawupdate', move, { passive: true });
    el.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(type, (e) => {
        if (this.touches.delete(e.pointerId)) this.read();
      });
    }
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch' && !this.touchMode) {
        this.touchMode = true;
        this.render();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && e.code !== 'Escape') return;
      if (!e.repeat && choices[e.code]) {
        e.preventDefault();
        action(choices[e.code]);
        return;
      }
      if (!this.active || !driveKeys.includes(e.code)) return;
      e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      onTouch();
      this.read();
    });
    window.addEventListener('keyup', (e) => {
      if (this.keys.delete(e.code)) this.read();
    });
    window.addEventListener('blur', () => this.reset());
    window.addEventListener('orientationchange', () => this.reset());
  }
  render() {
    document.body.classList.toggle('hasTouch', this.touchMode);
    this.left.classList.toggle('analog', this.settings.controls === 'slider');
  }
  enable(on) {
    this.active = on;
    this.reset();
    this.render();
  }
  reset() {
    this.keys.clear();
    this.touches.clear();
    Object.assign(this.pad, { steer: 0, gas: 0, brake: 0, hand: 0 });
    this.read();
  }
  applyPad(steer = 0, gas = 0, brake = 0, hand = 0) {
    if (!this.active) return;
    const p = this.pad;
    if (p.steer === steer && p.gas === gas && p.brake === brake && p.hand === hand) return;
    p.steer = steer;
    p.gas = gas;
    p.brake = brake;
    p.hand = hand;
    this.read();
  }
  read() {
    const key = (...codes) => (codes.some((k) => this.keys.has(k)) ? 1 : 0);
    let steer = key('ArrowRight', 'KeyD') - key('ArrowLeft', 'KeyA') || this.pad.steer;
    let gas = key('ArrowUp', 'KeyW') || this.pad.gas,
      brake = key('ArrowDown', 'KeyS') || this.pad.brake,
      hand = key('Space', 'ShiftLeft', 'ShiftRight') || this.pad.hand;
    for (const { start, x, y, origin, travel, area } of this.touches.values()) {
      if (['left', 'right', 'turn'].includes(start)) {
        const t = clamp((x - area.left - area.width * 0.5) / (0.38 * area.width), -1, 1);
        steer =
          this.settings.controls === 'slider'
            ? Math.abs(t) < 0.07
              ? 0
              : t
            : Math.abs(t) < 0.14
              ? 0
              : Math.sign(t);
      } else if (start === 'gas') {
        // Press anywhere for full power, then slide down from that point to
        // feather the pedal. Keep a small dead zone for natural thumb motion.
        const fraction = clamp(1 - (y - origin - 7) / travel);
        gas = Math.max(gas, fraction);
        if (contains(area, x, y)) hand = 1;
      } else if (start === 'brake') brake = 1;
      else hand = 1;
    }
    Object.assign(this.value, { steer, gas, brake, hand });
    this.left.style.setProperty('--turn', steer);
    this.nodes.gas.style.setProperty('--pedal', (100 * gas).toFixed(1) + '%');
    for (const [key, node] of Object.entries(this.nodes)) {
      const pressed = key === 'left' ? steer < 0 : key === 'right' ? steer > 0 : this.value[key];
      node.classList.toggle('pressed', !!pressed);
    }
  }
}
