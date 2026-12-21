import { icon, iconButton as btn } from './icons.js';
import { MiniMap } from './map.js';
import { formatTime, number, clamp } from './math.js';

const setText = (el, str) => {
  if (el.textContent !== String(str)) el.textContent = str;
};
export class Hud {
  constructor(root) {
    this.root = root;
  }
  start(run) {
    const t = run.track,
      online = run.mode === 'online';
    this.root.hidden = false;
    this.root.innerHTML = `
      <div class="raceInfo">
        <div class="trackTop"><b>${t.name}</b><span id="progress">0%</span></div>
        <div class="lapBar"><i id="lapFill"></i></div>
        <div class="lapInfo">${icon('timer')} <span id="timer">0:00.00</span><span id="gate"></span></div>
      </div>
      <div class="hudTools">${btn('camera', 'camera', 'Сменить камеру')}${btn('reset', 'recover', 'Вернуть машину')}${btn(online ? 'home' : 'pause', online ? 'exit' : 'pause', online ? 'Выйти из заезда' : 'Пауза')}</div>
      <div class="points"><div><span id="total">0</span> <small>очк.</small></div>
        <div id="series" hidden><span id="points"></span> <b id="combo"></b></div>
        <div id="bonus"></div>
      </div>
      <div id="raceHint">
        <span id="prompt"></span>
        <div class="keyGuide"><b>W A S D</b> управление <b>Пробел</b> ручник <b>C</b> камера</div>
        <span class="touchGuide">Удерживай газ, чтобы начать</span>
      </div>
      <div class="meter">
        <div class="digits"><span id="kmh">0</span><div><b id="gear">1</b><small>КМ/Ч</small></div></div>
        <div class="tach"><i id="rpm"></i></div>
        <div class="angle">${icon('steer')}<span>Угол</span><b id="angle">0°</b></div>
      </div>
      <div class="mapBox"><canvas id="map" width="240" height="194"></canvas></div>
      <div id="rank"></div><div id="labels"></div>
      <div id="countdown" hidden></div>`;
    this.nodes = Object.fromEntries([...this.root.querySelectorAll('[id]')].map((el) => [el.id, el]));
    this.map = new MiniMap(this.nodes.map, t);
    this.labelMap = new Map();
    this.labelViewport = null;
    this.scorePanel = this.root.querySelector('.points');
    this.lastDraw = -1;
    this.ranking = '';
    this.nodes.prompt.textContent =
      run.mode === 'pair'
        ? run.lead
          ? 'Задавай темп'
          : 'Держись за напарником'
        : run.mode === 'online'
          ? 'Заезд с друзьями'
          : '';
  }
  hide() {
    this.root.hidden = true;
  }
  update(run, others, world, clock = 0, rank = []) {
    const el = this.nodes,
      c = run.car;
    const pct = Math.floor(100 * run.fraction);
    setText(el.timer, formatTime(run.time));
    setText(el.gate, run.check + ' / ' + run.track.gates);
    setText(el.progress, pct + '%');
    el.lapFill.style.transform = 'scaleX(' + run.fraction + ')';
    setText(el.total, number(run.total));
    setText(el.kmh, Math.round(c.speed * 3.6));
    setText(el.gear, c.gear === -1 ? 'R' : c.gear);
    el.rpm.style.transform = 'scaleX(' + clamp(c.rpm / 7400) + ')';
    setText(el.angle, (c.u < 0 ? 0 : Math.round(run.angle)) + '°');
    el.angle.classList.toggle('drifting', !!run.drifting);
    el.series.hidden = run.pending < 1;
    el.series.classList.toggle('fading', run.idle > 0.9);
    if (!el.series.hidden) {
      setText(el.points, '+' + number(Math.floor(run.pending)));
      setText(el.combo, '×' + (run.combo * (1 + run.pair)).toFixed(1));
    }
    const msg = run.toasts[0];
    const flash = run.wrong
      ? 'Обратное направление'
      : msg?.label || (run.pair > 0.06 ? 'В паре' : run.onEdge ? 'Снег' : '');
    el.bonus.className = run.wrong || run.onEdge ? 'bad' : msg?.kind || (run.pair > 0.06 ? 'pair' : '');
    setText(el.bonus, flash);
    el.bonus.hidden = !flash;
    el.raceHint.hidden = run.started || clock > 0;
    this.scorePanel.hidden = !run.started;
    el.countdown.hidden = clock <= 0;
    if (clock > 0) setText(el.countdown, Math.ceil(clock));
    if (this.lastDraw < 0 || run.time - this.lastDraw > 1 / 28 || !run.started) {
      this.map.draw(run, others);
      this.lastDraw = run.time;
    }
    this.refreshLabels(run.started ? others : [], world);
    if (rank.length > 0) {
      const txt = rank.map((p) => p.name + ' ' + number(p.score)).join('|');
      if (txt !== this.ranking) {
        this.ranking = txt;
        el.rank.replaceChildren(
          ...rank.map((p, i) => {
            const line = document.createElement('div');
            const strong = document.createElement('b');
            strong.textContent = number(p.score);
            const name = document.createElement('span');
            name.textContent = i + 1 + '. ' + p.name;
            line.append(name, strong);
            line.classList.toggle('mine', !!p.me);
            return line;
          })
        );
      }
    }
  }
  refreshLabels(others, world) {
    for (const [id, el] of this.labelMap)
      if (!others.some((o) => o.id === id)) {
        el.remove();
        this.labelMap.delete(id);
      }
    if (!others.length) return;
    // Cache the occupied corners on resize. Keep names clear of the map and timing board.
    if (this.labelViewport !== world.viewport) {
      this.labelViewport = world.viewport;
      this.occupied = [...this.root.querySelectorAll('.mapBox, .raceInfo, .hudTools')].map((el) =>
        el.getBoundingClientRect()
      );
    }
    const placed = [];
    for (const o of others) {
      let el = this.labelMap.get(o.id);
      if (!el) {
        el = document.createElement('span');
        this.nodes.labels.append(el);
        this.labelMap.set(o.id, el);
      }
      const screen = world.project(o);
      const half = Math.min(86, 26 + 3.3 * (o.name?.length || 5));
      const overlaps = (rect) =>
        screen.x + half > rect.left &&
        screen.x - half < rect.right &&
        screen.y > rect.top &&
        screen.y - 25 < rect.bottom;
      if (!screen || this.occupied.some(overlaps)) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      const self = world.driver.group.position;
      const gap = Math.round(Math.hypot(o.x - self.x, o.z - self.z));
      for (let pass = 0; pass < 2; pass++) if (placed.some(overlaps)) screen.y -= 27;
      if (screen.y < 27 || this.occupied.some(overlaps)) {
        el.hidden = true;
        continue;
      }
      placed.push({ left: screen.x - half, right: screen.x + half, top: screen.y - 25, bottom: screen.y });
      setText(el, (o.name || 'Пилот') + ' · ' + gap + ' м');
      el.style.transform =
        'translate(' + Math.round(screen.x) + 'px,' + Math.round(screen.y) + 'px) translate(-50%, -100%)';
    }
  }
}
