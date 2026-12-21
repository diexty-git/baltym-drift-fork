import {
  assignBinding,
  buttonValue,
  detectBinding,
  readGamepad,
  padButtons,
  padConfig,
} from './pad-input.js';
import { panel } from './menu.js';
import { icon } from './icons.js';

const labels = {
  steer: 'Руль',
  gas: 'Газ',
  brake: 'Тормоз',
  hand: 'Ручник',
  camera: 'Камера',
  wiper: 'Дворники',
  recover: 'На трассу',
  pause: 'Пауза',
};
function bindText(b, name) {
  if (!b) return padButtons[name];
  return b.type === 'button' ? 'Кнопка ' + b.i : 'Ось ' + b.i + (b.sign > 0 ? ' +' : ' −');
}
const one = (sel) => document.querySelector(sel);
const menuItems = '#overlay button,#overlay input,#overlay select,#ui button,#ui input,#ui select';

export class Controller {
  constructor(hooks) {
    this.h = hooks;
    this.index = -1;
    this.now = {};
    this.previous = {};
    this.cooldown = 0;
    this.nextPulse = 0;
    this.active = false;
    this.focused = true;
    this.lastAt = 0;
    this.supported = !!navigator.getGamepads;
    window.addEventListener('blur', () => {
      this.focused = false;
      this.h.controls.applyPad();
      this.release();
    });
    window.addEventListener('focus', () => {
      this.focused = true;
      this.previous = {};
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index === this.index) this.disconnect();
    });
    const direct = () => this.display(false);
    window.addEventListener('pointerdown', direct, { passive: true });
    window.addEventListener('keydown', direct, { passive: true });
  }
  get config() {
    return this.h.p.settings.pad;
  }
  display(pad) {
    if (pad === this.active) return;
    this.active = pad;
    document.body.classList.toggle('usingPad', pad);
  }
  release() {
    this.wait = null;
    this.cooldown = performance.now() + 165;
  }
  disconnect() {
    const pause = this.active && this.h.controls.active && this.h.canPause();
    this.h.controls.applyPad();
    this.display(false);
    this.release();
    this.index = -1;
    this.previous = {};
    this.device = null;
    if (pause) this.h.action('pause');
    if (this.h.dialog() === 'controller') this.open();
    this.h.toast('Геймпад отключён');
  }
  vibrate(length) {
    if (!this.config.on || !this.active || performance.now() < this.nextPulse) return false;
    const v = this.device?.vibrationActuator;
    if (!v?.playEffect) return false;
    try {
      const strong = Array.isArray(length) || length >= 35;
      this.nextPulse = performance.now() + 175;
      v.playEffect('dual-rumble', {
        startDelay: 0,
        duration: strong ? 125 : 68,
        weakMagnitude: strong ? 0.88 : 0.32,
        strongMagnitude: strong ? 0.53 : 0.16,
      })?.catch(() => {});
      return true;
    } catch {
      return false;
    }
  }
  open() {
    const s = this.config;
    const rows = Object.entries(labels)
      .map(
        ([key, title]) =>
          `<button type="button" data-action="pad-bind" data-value="${key}" ${this.device && s.on ? '' : 'disabled'}><span>${title}</span><b>${this.wait?.key === key ? 'Жду…' : bindText(s.map[key], key)}</b></button>`
      )
      .join('');
    const status = !this.supported
      ? 'Браузер не предоставляет доступ к геймпадам.'
      : !s.on
        ? 'Управление с геймпада выключено.'
        : this.wait
          ? this.wait.key === 'steer'
            ? 'Отклони стик вправо и верни его в центр.'
            : 'Нажми нужную кнопку или выжми курок.'
          : this.device
            ? 'Коснись действия, чтобы переназначить кнопку.'
            : 'Подключи по Bluetooth или USB и нажми кнопку на геймпаде.';
    this.h.open(
      'controller',
      panel(
        'Геймпад',
        `
   <div class="padDevice">${icon('gamepad')}<strong id="padName"></strong><button data-action="pad-on" class="textButton">${s.on ? 'Вкл.' : 'Выкл.'}</button></div>
   <p class="helpText">${status}</p>
   <div class="padMonitor">${['steer', 'gas', 'brake', 'hand'].map((k) => '<div><span>' + labels[k] + '</span><div><i id="axis-' + k + '"></i></div></div>').join('')}</div>
   <div class="padBind">${rows}<button data-action="pad-reset"><span>${this.wait ? 'Отмена' : 'Сбросить'}</span>${icon('reset')}</button></div>
   ${[
     ['dead', 'Мёртвая зона', 35],
     ['curve', 'Плавность у центра', 85],
   ]
     .map(
       ([id, label, max]) =>
         `<label class="padOption"><span>${label}</span><input type="range" min="0" max="${max}" value="${s[id]}" data-stick="${id}"><b>${s[id]}%</b></label>`
     )
     .join('')}
   <p class="helpText">В меню используй крестовину, A / × для выбора и B / ○ для возврата. Start запускает заезд. На трассе крестовина тоже управляет машиной.</p>
  `,
        'padWindow',
        'settings'
      )
    );
    document.getElementById('padName').textContent = this.device?.id || 'Нет подключения';
    this.meters = ['steer', 'gas', 'brake', 'hand'].map((k) => [k, one('#axis-' + k)]);
  }
  handle(action, value) {
    if (action === 'controller') {
      this.release();
      this.open();
      return true;
    }
    if (!action.startsWith('pad-')) return false;
    if (action === 'pad-on') {
      this.config.on = !this.config.on;
      this.release();
      this.display(false);
      this.h.controls.applyPad();
    }
    if (action === 'pad-reset') {
      if (!this.wait) this.h.p.settings.pad = padConfig();
      this.release();
    }
    if (action === 'pad-bind' && this.device && this.config.on) {
      this.wait = { key: value, start: performance.now() + 300, base: null };
    }
    this.h.save();
    this.open();
    return true;
  }
  slider(el) {
    const key = el.dataset.stick;
    if (!['dead', 'curve'].includes(key)) return false;
    this.config[key] = +el.value;
    el.nextElementSibling.textContent = el.value + '%';
    this.h.save();
    return true;
  }
  poll(time) {
    if (!this.supported || !this.focused || document.hidden) return;
    let devices;
    try {
      devices = navigator.getGamepads();
    } catch {
      this.supported = false;
      this.h.controls.applyPad();
      return;
    }
    let pad = devices[this.index];
    if (!pad?.connected) {
      if (this.index !== -1) this.disconnect();
      for (const candidate of devices) {
        if (candidate && candidate.connected) {
          pad = candidate;
          break;
        }
      }
      if (!pad?.connected) return;
      this.index = pad.index;
      this.device = pad;
      if (this.config.on) this.h.toast('Геймпад подключён');
      if (this.h.dialog() === 'controller') this.open();
      // A button used to expose a controller to the browser must not select a menu item.
      this.cooldown = time + 200;
    }
    this.device = pad;
    const inSettings = this.h.dialog() === 'controller';
    if (!inSettings) this.wait = null;
    if (!this.config.on) return;
    const v = readGamepad(pad, this.config, this.now);
    if (inSettings) {
      if (time - this.lastAt > 32) {
        for (const [k, bar] of this.meters || []) {
          bar.style.transform = k === 'steer' ? 'translateX(' + v[k] * 130 + '%)' : 'scaleX(' + v[k] + ')';
        }
        this.lastAt = time;
      }
      const w = this.wait;
      if (w) {
        if (time < w.start) return;
        if (time - w.start > 9000) {
          this.release();
          this.open();
          return;
        }
        if (!w.base) {
          w.base = {
            axes: Array.from(pad.axes),
            buttons: Array.from(pad.buttons, (_, i) => buttonValue(pad, i)),
          };
          return;
        }
        const binding = detectBinding(pad, w.base, w.key);
        if (binding) {
          if (!assignBinding(this.config, w.key, binding))
            this.h.toast('Эта ось уже занята. Сначала переназначь руль или педали.');
          this.h.save();
          this.release();
          this.open();
        }
        return;
      }
    }
    const prev = this.previous;
    const down = (i) => buttonValue(pad, i) > 0.55;
    const confirm = down(0),
      back = down(1),
      start = down(9);
    const dir =
      down(12) || pad.axes[1] < -0.7
        ? 'up'
        : down(13) || pad.axes[1] > 0.7
          ? 'down'
          : down(14) || pad.axes[0] < -0.7
            ? 'left'
            : down(15) || pad.axes[0] > 0.7
              ? 'right'
              : '';
    const accept = confirm && !prev.confirm,
      escape = back && !prev.back,
      launch = start && !prev.start;
    const move = dir && (dir !== prev.dir || time > this.repeat);
    if (move) this.repeat = time + (dir === prev.dir ? 155 : 380);
    const pressed =
      v.pause && !prev.pause
        ? 'pause'
        : v.camera && !prev.camera
          ? 'camera'
          : v.recover && !prev.recover
            ? 'recover'
            : v.wiper && !prev.wiper
              ? 'wiper'
              : '';
    Object.assign(prev, {
      confirm,
      back,
      start,
      dir,
      pause: v.pause,
      camera: v.camera,
      recover: v.recover,
      wiper: v.wiper,
    });
    if (time < this.cooldown) return;
    if (this.h.controls.active) {
      this.h.controls.applyPad(v.steer, v.gas, v.brake, v.hand);
      if (pressed || Math.abs(v.steer) > 0.08 || v.brake + v.gas + v.hand > 0.08) this.display(true);
      if (pressed) this.h.action(pressed);
    } else if (document.body.dataset.screen === 'replay') {
      if (escape) this.h.action('escape');
      else if (accept || launch) this.h.action('replay-toggle');
      else if (pressed === 'wiper') this.h.action('wiper');
      else if (pressed === 'camera' || (move && dir === 'right')) this.h.action('camera');
      else if (move && dir === 'left') this.h.action('replay-prev');
      else if (move && dir === 'up') this.h.action('replay-speed');
    } else if (accept || escape || launch || move) {
      this.display(true);
      if (escape) return this.h.action('escape');
      const layer = one('#overlay .window') || one('#ui');
      if (launch || accept || move) {
        const fallback =
          layer.querySelector('button.primary:not(:disabled)') ||
          layer.querySelector('button:not(:disabled)');
        const active = document.activeElement;
        const current = layer.contains(active) && active.matches('button,input,select') ? active : null;
        if (launch) {
          const go = layer.querySelector(
            '[data-action=resume],[data-action=start],[data-action=launch],[data-action=restart],[data-action=lobby]'
          );
          if (go) go.click();
          else if (this.h.dialog() === 'exit') this.h.action('escape');
        } else if (accept) {
          if (current?.tagName === 'SELECT') this.adjust(current, 1);
          else (current || fallback)?.click();
        } else if (move) {
          if (current && (dir === 'right' || dir === 'left') && current.matches('input[type=range],select'))
            this.adjust(current, dir === 'right' ? 1 : -1);
          else this.moveFocus(current, fallback, dir);
        }
      }
    }
  }
  adjust(el, step) {
    if (el.tagName === 'SELECT')
      el.selectedIndex = (el.selectedIndex + el.options.length + step) % el.options.length;
    else el.value = +el.value + step * 5;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  moveFocus(from, defaultItem, dir) {
    let chosen = defaultItem,
      best = Infinity;
    if (from) {
      const origin = from.getBoundingClientRect(),
        horizontal = dir === 'left' || dir === 'right';
      for (const el of document.querySelectorAll(menuItems)) {
        if (el === from || el.closest('[hidden],[inert]') || el.disabled) continue;
        const rect = el.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const x = rect.left + rect.width / 2 - origin.left - origin.width / 2,
          y = rect.top + rect.height / 2 - origin.top - origin.height / 2;
        const forward = (horizontal ? x : y) * (dir === 'right' || dir === 'down' ? 1 : -1);
        if (forward < 6) continue;
        const cross = Math.abs(horizontal ? y : x),
          score = forward + cross * 2.2;
        if (score < best) {
          best = score;
          chosen = el;
        }
      }
    }
    chosen?.focus({ preventScroll: true });
    chosen?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
}
