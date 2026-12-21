import { icon, iconButton as btn } from './icons.js';
import { MiniMap } from './map.js';
import { bodyGap } from './tandem.js';
function spacing(a, b) {
  const metres = bodyGap(a, b);
  return (metres < 5 ? metres.toFixed(1).replace('.', ',') : Math.round(metres)) + ' м';
}
import { formatTime, number, clamp } from './math.js';

const cues = {
  ready: ['Зажми газ и вправо', 'Старт с хода · 45 км/ч'],
  build: ['Держи газ и вправо', 'Набери угол 26°'],
  release: ['Отпусти руль', 'Газ держи'],
  swing: ['Только газ', 'Дай машине переложиться'],
  caught: ['Получилось!', 'Выход влево'],
};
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
      <div id="rank"></div><div id="labels"></div><div id="myCar" hidden aria-hidden="true"></div>
      <div id="countdown" hidden></div>`;
    this.nodes = Object.fromEntries([...this.root.querySelectorAll('[id]')].map((el) => [el.id, el]));
    this.map = new MiniMap(this.nodes.map, t);
    this.root.classList.toggle('practice', run.mode === 'practice');
    this.labelMap = new Map();
    this.labelViewport = null;
    this.scorePanel = this.root.querySelector('.points');
    this.lastDraw = -1;
    this.ranking = '';
    this.steeringWheel = this.root.querySelector('.angle .icon');
    if (run.mode === 'practice') {
      this.root.querySelector('.trackTop b').textContent = 'Тренировка';
      this.root.querySelector('.mapBox').hidden = true;
      this.nodes.raceHint.innerHTML = '<b id="lessonCue"></b><span id="lessonHint"></span>';
      this.cue = this.root.querySelector('#lessonCue');
      this.cueText = this.root.querySelector('#lessonHint');
      return;
    }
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
    this.steeringWheel.style.transform = 'rotate(' + Math.round(c.steer * 110) + 'deg)';
    if (run.mode === 'practice') {
      const cue = run.cue,
        n = cue === 'ready' || cue === 'build' ? 1 : cue === 'release' ? 2 : 3;
      setText(this.cue, cues[cue][0]);
      setText(
        this.cueText,
        cue === 'caught' ? cues[cue][1] + ' · ' + Math.round(run.exit) + '°' : cues[cue][1]
      );
      if (el.raceHint.dataset.cue !== cue) el.raceHint.dataset.cue = cue;
      setText(el.progress, n + ' / 3');
      setText(el.gate, 'Помощь');
      el.lapFill.style.transform = 'scaleX(' + n / 3 + ')';
      this.scorePanel.hidden = true;
      return;
    }
    el.series.hidden = run.pending < 1;
    el.series.classList.toggle('fading', run.idle > 0.9);
    if (!el.series.hidden) {
      setText(el.points, '+' + number(Math.floor(run.pending)));
      setText(el.combo, '×' + (run.combo * (1 + run.pair)).toFixed(1));
    }
    const msg = run.toasts[0];
    const flash = run.wrong
      ? 'Обратное направление'
      : msg?.label || (run.pair > 0.06 ? 'В паре · ' + spacing(c, run.partner) : run.onEdge ? 'Снег' : '');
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
    this.refreshLabels(run.started ? others : [], world, run.car, run.partner);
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
  refreshLabels(others, world, self, partner) {
    for (const [id, el] of this.labelMap)
      if (!others.some((o) => o.id === id)) {
        el.remove();
        this.labelMap.delete(id);
      }
    const mark = this.nodes.myCar;
    const pos = others.length && world.behind > 0.34 && world.lastMode < 2 && world.project(self);
    mark.hidden = !pos;
    if (pos)
      mark.style.transform =
        'translate(' + Math.round(pos.x) + 'px,' + Math.round(pos.y) + 'px) translate(-50%, -65%)';
    if (!others.length) return;
    // Cache the occupied corners on resize. Keep names clear of the map and timing board.
    if (this.labelViewport !== world.viewport) {
      this.labelViewport = world.viewport;
      this.occupied = ['.mapBox', '.raceInfo', '.hudTools', '.meter'].map((selector) =>
        this.root.querySelector(selector).getBoundingClientRect()
      );
      if (document.body.classList.contains('hasTouch')) {
        for (const ctrl of document.querySelectorAll('#controls .pad, #controls .pedals'))
          this.occupied.push(ctrl.getBoundingClientRect());
      }
      // The combo, bonus and ranking change size on every slide. Reserve a
      // stable rectangle so names don't jump as the numbers update.
      const { width, height } = world.viewport;
      const compact = height < 540 || width < 600;
      const half = compact ? 83 : 121;
      const top = this.occupied[1].top;
      this.occupied.push({
        left: width * 0.5 - half,
        right: width * 0.5 + half,
        top: 0,
        bottom: top + (compact ? 100 : 135),
      });
      if (others[0]?.id !== 'coach') {
        const right = this.occupied[2].right;
        this.occupied.push({
          left: right - (compact ? 130 : 173),
          right,
          top: 0,
          bottom: top + (compact ? 145 : 195),
        });
      }
    }
    const placed = pos ? [{ left: pos.x - 20, right: pos.x + 20, top: pos.y - 16, bottom: pos.y + 60 }] : [];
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
      if ((o === partner && o.id === 'coach') || !screen) {
        el.hidden = true;
        continue;
      }
      el.hidden = false;
      const gap = o === partner ? '' : ' · ' + spacing(self, o);
      screen.x = clamp(screen.x, half + 3, world.viewport.width - half - 3);
      // Slide a name sideways if it would cover the score or a pedal.
      const blocked = () =>
        screen.x - half < 0 ||
        screen.x + half > world.viewport.width ||
        screen.y < 27 ||
        this.occupied.some(overlaps) ||
        placed.some(overlaps);
      if (blocked()) {
        const center = screen.x;
        const side = center < world.viewport.width * 0.5 ? -1 : 1;
        for (const shift of [side, -side]) {
          screen.x = center + shift * (half + 64);
          if (!blocked()) break;
        }
      }
      if (blocked()) {
        el.hidden = true;
        continue;
      }
      placed.push({ left: screen.x - half, right: screen.x + half, top: screen.y - 25, bottom: screen.y });
      setText(el, (o.name || 'Пилот') + gap);
      el.style.transform =
        'translate(' + Math.round(screen.x) + 'px,' + Math.round(screen.y) + 'px) translate(-50%, -100%)';
    }
  }
}
