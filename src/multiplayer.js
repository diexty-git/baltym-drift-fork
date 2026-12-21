import { CODE, ROOM_SIZE, roomCode, packet, validRoster, validState, RemoteDriver } from './netcode.js';
import { nickname, current } from './profile.js';
import { cleanConfig, CARS, PAINT } from './specs.js';
import { courseRules, LIGHTS, LAPS, lapName, themeFor } from './rules.js';
import { TRACKS } from './tracks.js';
import { panel, action } from './menu.js';
import { icon } from './icons.js';
import { number } from './math.js';
import './online.css';
import { RoomVoice } from './voice.js';

export function inviteCode() {
  const code = new URLSearchParams(location.hash.slice(1)).get('room')?.toUpperCase();
  return CODE.test(code) ? code : '';
}
const prefix = 'baltym-ice-v3-';
const validTrack = (id) => Number.isInteger(id) && !!TRACKS[id] && id >= 0;
const nickField = (p) =>
  `<label>Твой ник<input id="netName" aria-label="Твой ник" autocomplete="off" type="text" maxlength="14" value="${p.name}"></label>`;
const playerColor = (cfg) => '#' + PAINT[cfg.paint][1].toString(16).padStart(6, '0');
const failText = {
  full: 'Все четыре места заняты. Попроси друзей освободить место.',
  running: 'Заезд уже идёт. Войди, когда все финишируют.',
  failed: 'Не удалось установить соединение. Попробуй другую сеть или отключи VPN.',
  'peer-unavailable': 'Комната не найдена. Проверь код и попроси ведущего оставить игру открытой.',
  'unavailable-id': 'Не получилось занять код. Создай комнату ещё раз.',
  'browser-incompatible': 'В этом браузере нет WebRTC. Открой игру в Chrome или Safari.',
  closed: 'Ведущий закрыл комнату.',
  network: 'Нет связи с сервером комнат. Проверь сеть и повтори попытку.',
};
function send(conn, msg) {
  if (!conn?.open) return false;
  try {
    conn.send(msg);
    return true;
  } catch {
    return false;
  }
}

export class Multiplayer {
  constructor(hooks) {
    this.h = hooks;
    this.voice = new RoomVoice(this);
    this.p = hooks.p;
    this.active = false;
    this.configuring = false;
    this.connections = new Map();
    this.drivers = new Map();
    this.roster = [];
    this.finished = new Set();
    this.finals = new Map();
    this.epoch = 0;
    this.raceNo = 0;
    this.code = '';
    this.live = false;
    window.addEventListener('hashchange', () => {
      const c = inviteCode();
      if (c && !this.active && !this.h.isRacing()) this.open(c);
    });
  }
  clearHash() {
    if (inviteCode()) history.replaceState(null, '', location.pathname + location.search);
  }
  open(raw = '', message = '') {
    this.configuring = true;
    const code = CODE.test(raw) ? raw : '';
    const t = TRACKS[this.p.track];
    this.h.openDialog(
      'online',
      panel(
        'Онлайн',
        `
      ${message ? `<p class="warning">${message}</p>` : '<p class="helpText">Два–четыре пилота. Отправь друзьям ссылку или войди по коду.</p>'}
      <form class="roomFields" id="roomForm">
       ${nickField(this.p)}
       <div class="roomJoin">
        <label>Код комнаты<input type="text" id="roomCode" aria-label="Код комнаты" maxlength="6" autocapitalize="characters" spellcheck="false" autocomplete="off" value="${code}" placeholder="6 знаков"></label>
        <button type="submit" class="skew ${code ? 'primary' : 'secondary'}"><span>Войти</span>${icon('go')}</button>
       </div>
       <div class="divider">или</div>
       <button type="button" class="line roomRoute" data-action="pick-online">${icon('route')} <span>${t.name}<small>${lapName(this.p.lapLimit)} · ${LIGHTS[themeFor(t, this.p.daylight)]}</small></span> ${icon('next')}</button>
       ${action('host', 'Создать комнату', 'users', code ? 'secondary' : 'primary').replace('<button ', '<button type="button" ')}
      </form><p class="helpText fine">Заезд идёт напрямую между устройствами. Ведущий должен оставаться в игре.</p>`,
        'online'
      )
    );
  }
  rememberNick() {
    const input = document.getElementById('netName');
    if (input) {
      this.p.name = nickname(input.value);
      this.h.save();
    }
  }
  submit(id) {
    if (id !== 'roomForm') return;
    this.rememberNick();
    const code = document.getElementById('roomCode').value.trim().toUpperCase();
    if (!CODE.test(code)) {
      this.h.toast('Введи код из шести латинских букв и цифр');
      return;
    }
    this.connect(false, code);
  }
  handle(id) {
    if (this.voice.action(id)) return true;
    switch (id) {
      case 'online':
        this.open();
        break;
      case 'pick-online':
        this.rememberNick();
        return false;
      case 'host':
        this.rememberNick();
        this.connect(true, roomCode());
        break;
      case 'launch':
        this.launch();
        break;
      case 'copy-code':
        this.copy(this.code);
        break;
      case 'invite':
        this.invite();
        break;
      case 'exit':
        this.exitPrompt();
        break;
      case 'lobby-course':
      case 'lobby-laps':
      case 'lobby-day':
        this.nextCourse(id);
        break;
      case 'lobby-car':
        this.nextVehicle();
        break;
      case 'continue-online':
        this.resume();
        break;
      case 'leave':
        this.h.home();
        break;
      case 'lobby':
        this.returnToLobby();
        break;
      default:
        return false;
    }
    return true;
  }
  cancel() {
    this.leave();
    this.clearHash();
    this.h.openDialog('', '');
    this.h.drawSetup();
  }
  announceMic(talk) {
    if (!this.ready) return;
    if (this.isHost) this.setSpeaker(this.slot, talk);
    else send(this.hostConn, { op: 'mic', talk });
  }
  setSpeaker(slot, talk) {
    const player = this.roster.find((q) => q.slot === slot);
    if (!player || typeof talk !== 'boolean' || player.talk === talk) return;
    player.talk = talk;
    if (this.isHost) this.broadcast({ op: 'mic', slot, talk });
    this.voice.sync();
  }
  assign(slot) {
    return {
      slot,
      name: this.p.name,
      cfg: cleanConfig(current(this.p)),
      voicePeer: this.peer?.id || '',
      talk: !!this.voice.stream,
    };
  }
  async connect(isHost, code) {
    if (navigator.onLine === false) {
      this.open(
        isHost ? '' : code,
        'Для сетевой комнаты нужен интернет. Без сети доступны «Соло» и «В паре».'
      );
      return;
    }
    this.leave();
    this.active = true;
    this.configuring = false;
    this.isHost = isHost;
    this.code = code;
    this.slot = isHost ? 0 : -1;
    this.track = this.p.track;
    this.rules = courseRules(this.p);
    this.raceNo = 0;
    this.roster = [];
    this.live = false;
    const epoch = this.epoch;
    this.h.openDialog(
      'online',
      panel(
        isHost ? 'Открываем комнату' : 'Подключаемся',
        '<div class="netWait"><i></i> Устанавливаем связь…</div>' +
          action('close', 'Отмена', 'close', 'secondary'),
        'short'
      )
    );
    this.timeout = setTimeout(() => {
      if (this.epoch === epoch) this.fail('failed');
    }, 18000);
    try {
      const { Peer } = await import('peerjs');
      if (epoch !== this.epoch) return;
      const peer = (this.peer = new Peer(isHost ? prefix + code : undefined, { debug: 0 }));
      this.voice.attach(peer);
      peer.on('error', (error) => {
        if (epoch !== this.epoch) return;
        if (!this.ready) {
          this.fail(error.type);
          return;
        }
        if (peer.destroyed) {
          this.fail('network');
          return;
        }
        if (error.type === 'network') this.h.toast('Сервер комнат недоступен. Текущие соединения сохранены');
      });
      peer.on('disconnected', () => {
        if (epoch !== this.epoch || peer.destroyed) return;
        clearTimeout(this.retry);
        this.retry = setTimeout(() => {
          if (peer.disconnected && !peer.destroyed) peer.reconnect();
        }, 2200);
      });
      peer.on('open', () => {
        if (epoch !== this.epoch || this.ready || this.hostConn) return;
        if (isHost) {
          this.roster = [this.assign(0)];
          this.enter();
        } else {
          const conn = (this.hostConn = peer.connect(prefix + code, {
            reliable: true,
            serialization: 'json',
            label: 'baltym-v1',
          }));
          conn.on('open', () => send(conn, { op: 'hi', ...this.assign(-1) }));
          conn.on('data', (msg) => {
            if (this.epoch === epoch) this.fromHost(msg);
          });
          conn.on('close', () => {
            if (this.epoch === epoch) this.fail(this.ready ? 'closed' : 'failed');
          });
          conn.on('error', () => {
            if (this.epoch === epoch) this.fail('failed');
          });
        }
      });
      peer.on('connection', (conn) => {
        if (!isHost || conn.label !== 'baltym-v1' || this.epoch !== epoch) {
          conn.close();
          return;
        }
        this.accept(conn, epoch);
      });
    } catch {
      if (epoch === this.epoch) this.fail('network');
    }
  }
  accept(conn, epoch) {
    let slot = -1,
      admitted = false,
      lastUpdate = 0,
      closed = false;
    const close = () => {
      if (epoch !== this.epoch || closed) return;
      closed = true;
      if (admitted) {
        this.connections.delete(slot);
        this.h.remove('player' + slot);
        this.drivers.delete(slot);
        this.finished.delete(slot);
        this.finals.delete(slot);
        this.roster = this.roster.filter((x) => x.slot !== slot);
        this.broadcastRoster();
        this.refreshLobby();
        if (this.h.isRacing()) this.h.toast('Пилот покинул комнату');
      }
    };
    const hold = setTimeout(() => {
      if (!admitted && epoch === this.epoch) conn.close();
    }, 10000);
    conn.on('data', (msg) => {
      if (epoch !== this.epoch || closed || typeof msg !== 'object' || !msg) return;
      if (!admitted) {
        if (msg.op !== 'hi') return;
        clearTimeout(hold);
        if (this.roster.length >= ROOM_SIZE || this.live) {
          send(conn, { op: 'refuse', reason: this.live ? 'running' : 'full' });
          closed = true;
          setTimeout(() => conn.close(), 650);
          return;
        }
        slot = [1, 2, 3].find((i) => !this.connections.has(i));
        if (!slot) return;
        admitted = true;
        this.connections.set(slot, conn);
        const user = {
          slot,
          name: nickname(msg.name),
          cfg: cleanConfig(msg.cfg),
          voicePeer: conn.peer,
          talk: false,
        };
        this.roster.push(user);
        this.roster.sort((a, b) => a.slot - b.slot);
        send(conn, {
          op: 'seat',
          slot,
          track: this.track,
          rules: this.rules,
          roster: this.roster,
          race: this.raceNo,
        });
        this.broadcastRoster();
        this.refreshLobby();
        return;
      }
      if (msg.op === 'leave') {
        close();
        conn.close();
        return;
      }
      if (msg.op === 'mic') {
        this.setSpeaker(slot, msg.talk);
        return;
      }
      if (msg.op === 'ping') {
        send(conn, { op: 'pong', stamp: msg.stamp, hostTime: Date.now() });
        return;
      }
      if (
        msg.op === 'car' &&
        !this.live &&
        msg.race === this.raceNo &&
        msg.cfg &&
        Number.isInteger(msg.cfg.model)
      ) {
        const user = this.roster.find((q) => q.slot === slot);
        if (user) {
          user.cfg = cleanConfig(msg.cfg);
          this.broadcastRoster();
        }
        return;
      }
      if (!this.live || msg.race !== this.raceNo) return;
      if (msg.op === 'motion') {
        const time = performance.now();
        if (time - lastUpdate < 21 && !msg.state?.[18]) return;
        lastUpdate = time;
        if (!validState(msg.state)) return;
        this.receiveState(slot, msg.state, time, msg.tick);
        this.broadcast({ op: 'motion', race: this.raceNo, slot, state: msg.state, tick: msg.tick }, slot);
      } else if (msg.op === 'ready') {
        this.finished.add(slot);
        this.checkLobby();
      }
    });
    conn.on('close', close);
    conn.on('error', close);
  }
  enter() {
    clearTimeout(this.timeout);
    this.ready = true;
    this.live = false;
    this.voice.sync();
    this.h.openDialog('lobby', this.lobby());
    if (!this.isHost) {
      this.ping();
      this.interval = setInterval(() => this.ping(), 4500);
    }
  }
  ping() {
    send(this.hostConn, { op: 'ping', stamp: Date.now() });
  }
  fromHost(msg) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.op === 'refuse') {
      this.fail(msg.reason === 'full' ? 'full' : 'running');
      return;
    }
    if (msg.op === 'stop') {
      this.fail('closed');
      return;
    }
    if (msg.op === 'seat' && !this.ready) {
      const roster = validRoster(msg.roster);
      if (!roster || !validTrack(msg.track) || !roster.find((x) => x.slot === msg.slot) || msg.slot === 0)
        return this.fail('failed');
      this.slot = msg.slot;
      this.raceNo = Number.isSafeInteger(msg.race) && msg.race >= 0 ? msg.race : 0;
      this.roster = roster;
      this.track = msg.track;
      this.rules = courseRules(msg.rules);
      this.enter();
      return;
    }
    if (!this.ready) return;
    switch (msg.op) {
      case 'mic':
        this.setSpeaker(msg.slot, msg.talk);
        break;
      case 'course': {
        if (this.live || !validTrack(msg.track)) return;
        this.track = msg.track;
        this.rules = courseRules(msg.rules);
        this.finals.clear();
        this.refreshLobby();
        break;
      }
      case 'list': {
        const r = validRoster(msg.roster);
        if (!r) return;
        for (const q of this.roster)
          if (!r.some((x) => x.slot === q.slot)) {
            this.drivers.delete(q.slot);
            this.finals.delete(q.slot);
            this.h.remove('player' + q.slot);
          }
        this.roster = r;
        this.voice.sync();
        const me = r.find((q) => q.slot === this.slot);
        if (me && this.pendingCar === me.cfg.model) {
          this.p.model = this.pendingCar;
          this.pendingCar = null;
          this.h.save();
        }
        this.refreshLobby();
        break;
      }
      case 'pong': {
        const rtt = Date.now() - msg.stamp;
        if (
          Number.isFinite(msg.hostTime) &&
          rtt >= 0 &&
          rtt < 3000 &&
          (!this.bestPing || rtt < this.bestPing)
        ) {
          this.bestPing = rtt;
          this.offset = msg.hostTime + rtt * 0.5 - Date.now();
        }
        break;
      }
      case 'run': {
        if (
          !Number.isInteger(msg.race) ||
          msg.race <= this.raceNo ||
          !validTrack(msg.track) ||
          !Number.isFinite(msg.time)
        )
          return;
        this.raceNo = msg.race;
        this.track = msg.track;
        this.rules = courseRules(msg.rules);
        const delay = this.bestPing ? Math.max(0, Math.min(4000, msg.time - Date.now() - this.offset)) : 3200;
        this.go(performance.now() + delay);
        break;
      }
      case 'motion':
        if (msg.race === this.raceNo && this.live)
          this.receiveState(msg.slot, msg.state, performance.now(), msg.tick);
        break;
      case 'standings':
        if (msg.race !== this.raceNo || !Array.isArray(msg.done)) return;
        this.finished = new Set(msg.done.filter((i) => Number.isInteger(i) && i >= 0 && i < 4));
        this.live = !!msg.live;
        this.refreshLobby();
        break;
    }
  }
  receiveState(slot, state, now, tick) {
    const driver = this.drivers.get(slot);
    if (!driver || !validState(state)) return;
    const stamp = Number.isSafeInteger(tick) ? Math.min(now, Math.max(now - 260, this.runStart + tick)) : now;
    driver.push(state, stamp);
    if (driver.done) this.finals.set(slot, driver.score);
  }
  broadcast(msg, except = -1) {
    for (const [slot, c] of this.connections) if (slot !== except) send(c, msg);
  }
  broadcastRoster() {
    this.broadcast({ op: 'list', roster: this.roster });
    this.voice.sync();
    this.checkLobby();
  }
  checkLobby() {
    if (!this.isHost) return;
    this.live = this.live && !this.roster.every((q) => this.finished.has(q.slot));
    this.broadcast({ op: 'standings', race: this.raceNo, done: [...this.finished], live: this.live });
    this.refreshLobby();
  }
  nextCourse(id) {
    if (!this.isHost || this.live || !this.ready) return;
    if (id === 'lobby-day')
      this.p.daylight = (themeFor(TRACKS[this.track], this.rules.daylight) + 1) % LIGHTS.length;
    else if (id === 'lobby-laps')
      this.p.lapLimit = LAPS[(LAPS.indexOf(this.rules.lapLimit) + 1) % LAPS.length];
    else this.track = (this.track + 1) % TRACKS.length;
    this.p.track = this.track;
    this.rules = courseRules(this.p);
    this.h.save();
    this.finals.clear();
    this.broadcast({ op: 'course', track: this.track, rules: this.rules });
    this.refreshLobby();
  }
  nextVehicle() {
    if (this.live || !this.ready || this.pendingCar != null) return;
    const model = (this.p.model + 1) % CARS.length;
    if (this.isHost) {
      this.p.model = model;
      this.h.save();
      this.roster[0] = this.assign(0);
      this.broadcastRoster();
    } else {
      if (send(this.hostConn, { op: 'car', race: this.raceNo, cfg: cleanConfig(this.p.garage[model]) })) {
        this.pendingCar = model;
      }
    }
  }
  lobby() {
    const t = TRACKS[this.track],
      rows = [];
    for (let i = 0; i < ROOM_SIZE; i++) {
      const user = this.roster.find((q) => q.slot === i);
      const row = user
        ? `<i style="background:${playerColor(user.cfg)}"></i>
         <b>${user.name}${this.slot === i ? ' · ты' : ''}</b><em data-voice-slot="${i}" ${user.talk ? '' : 'hidden'}>${icon('mic')}</em>
         <span>${this.finals.has(i) ? number(this.finals.get(i)) + ' очк.' : 'ВАЗ-' + CARS[user.cfg.model].id}</span>`
        : '<i></i><span>Свободно</span>';
      rows.push('<div class="roomRow">' + row + '</div>');
    }
    const enable = this.isHost && this.roster.length >= 2 && !this.live;
    const best = Math.max(...this.finals.values());
    const leaders = this.roster.filter((p) => this.finals.get(p.slot) === best);
    const next = this.isHost
      ? 'Выбери трассу, круги и время суток для всей комнаты.'
      : 'Выбери машину. Заезд запустит ведущий.';
    const hint = this.live
      ? 'Ждём остальных на финише.'
      : this.finals.size > 0
        ? (leaders.length > 1 ? 'Ничья' : 'Победитель — ' + leaders[0]?.name) + ' · ' + number(best) + ' очк.'
        : this.roster.length > 1
          ? next
          : 'Пригласи друзей. Для старта нужны хотя бы два пилота.';
    return panel(
      'Комната',
      `
      <div class="codeBar">
       <button data-action="copy-code" aria-label="Скопировать код" class="bigCode">${this.code} ${icon('copy')}</button>
       <button class="textButton" data-action="invite">Пригласить ${icon('users')}</button>
      </div>
      <div class="line roomSetup">
        ${this.isHost && !this.live ? '<button data-action="lobby-course" aria-label="Сменить трассу">' + t.name + icon('next') + '</button>' : '<b>' + t.name + '</b>'}
        <button data-action="lobby-car" aria-label="Сменить мою машину" ${this.live ? 'disabled' : ''}>ВАЗ-${CARS[this.p.model].id}${icon('next')}</button>
        <span>${this.roster.length} / 4</span>
      </div>
      <div class="line roomSetup roomRules">
        <button data-action="lobby-laps" aria-label="Сменить число кругов" ${!this.isHost || this.live ? 'disabled' : ''}>${icon('flag')}${lapName(this.rules.lapLimit)}${this.isHost && !this.live ? icon('next') : ''}</button>
        <button data-action="lobby-day" aria-label="Сменить время суток" ${!this.isHost || this.live ? 'disabled' : ''}>${icon(['dawn', 'sun', 'dusk', 'moon'][themeFor(t, this.rules.daylight)])}${LIGHTS[themeFor(t, this.rules.daylight)]}${this.isHost && !this.live ? icon('next') : ''}</button>
      </div>
      <div class="drivers">${rows.join('')}</div>
      ${this.voice.markup()}
      <p class="helpText">${hint}</p>
      ${this.isHost ? action('launch', 'Старт', 'go').replace('<button ', '<button ' + (enable ? '' : 'disabled ')) : ''}
      <button class="leaveBtn" data-action="leave">${this.isHost ? 'Закрыть комнату' : 'Выйти из комнаты'}</button>`,
      'online lobby',
      'leave'
    );
  }
  refreshLobby() {
    if (this.h.isLobby()) this.h.openDialog('lobby', this.lobby());
  }
  launch() {
    if (!this.isHost || !this.ready || this.live || this.roster.length < 2) return;
    this.raceNo++;
    this.broadcast({
      op: 'run',
      time: Date.now() + 3200,
      track: this.track,
      rules: this.rules,
      race: this.raceNo,
    });
    this.go(performance.now() + 3200);
  }
  go(start) {
    this.pendingCar = null;
    this.finished.clear();
    this.finals.clear();
    this.drivers.clear();
    this.live = true;
    this.runStart = start;
    this.lastSent = -100;
    this.seq = 0;
    this.h.startRace(this.track, this.slot, start);
  }
  prepare() {
    for (const q of this.roster)
      if (q.slot !== this.slot) {
        this.drivers.set(q.slot, new RemoteDriver(q));
        this.h.introduce('player' + q.slot, q.cfg);
      }
  }
  opponents(now) {
    const r = [];
    for (const driver of this.drivers.values()) {
      if (driver.done || this.finished.has(driver.slot)) continue;
      const s = driver.sample(now, true);
      if (s && !s.stale) r.push(s);
    }
    return r;
  }
  publish(run, now, force = false) {
    if (!this.live || (!force && now - this.lastSent < 48)) return;
    this.lastSent = now;
    const msg = {
      op: 'motion',
      race: this.raceNo,
      slot: this.slot,
      tick: Math.round(now - this.runStart),
      state: packet(run, this.seq++),
    };
    if (this.isHost) this.broadcast(msg);
    else send(this.hostConn, msg);
  }
  ranking(run) {
    const rows = [{ slot: this.slot, name: this.p.name, score: run.total, me: true }];
    for (const d of this.drivers.values()) rows.push({ slot: d.slot, name: d.name, score: d.score });
    // Keep names in grid order. Only the rank number changes during a pass.
    for (const row of rows) row.place = 1 + rows.filter((other) => other.score > row.score).length;
    return rows.sort((a, b) => a.slot - b.slot);
  }
  finish(run) {
    this.publish(run, performance.now(), true);
    this.finals.set(this.slot, run.total);
  }
  returnToLobby() {
    if (!this.active) return this.h.home();
    this.h.leaveRace();
    if (this.isHost) {
      this.finished.add(0);
      this.checkLobby();
    } else send(this.hostConn, { op: 'ready', race: this.raceNo });
    this.h.openDialog('lobby', this.lobby());
  }
  exitPrompt() {
    this.h.openDialog(
      'exit',
      panel(
        'Сетевой заезд',
        `<p class="helpText">Заезд продолжается. ${this.isHost ? 'Если закроешь комнату, остальные выйдут из неё.' : ''}</p>
      ${this.voice.markup()}
      ${action('music', 'Музыка', 'music', 'secondary')}
      ${action('continue-online', 'Продолжить', 'play')}
      ${this.rules.lapLimit !== 1 ? action('finish', 'Завершить заезд', 'flag', 'secondary') : ''}
      ${action('lobby', 'В комнату', 'users', 'secondary')}
      <button class="leaveBtn" data-action="leave">Выйти в меню</button>`,
        'short',
        'continue-online'
      )
    );
  }
  resume() {
    this.h.openDialog('', '');
  }
  async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.h.toast(text === this.code ? 'Код скопирован' : 'Ссылка скопирована');
    } catch {
      this.h.toast('Код для друзей — ' + this.code);
    }
  }
  async invite() {
    const url = location.origin + location.pathname + '#room=' + this.code;
    if (navigator.share) {
      try {
        await navigator.share({ url, title: 'Балтым Дрифт', text: 'Заходи в комнату ' + this.code });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    await this.copy(url);
  }
  fail(reason) {
    const code = this.isHost ? '' : this.code;
    this.leave();
    this.h.home();
    this.open(code, failText[reason] || failText.failed);
  }
  leave() {
    this.voice.close();
    this.epoch++;
    clearTimeout(this.timeout);
    clearTimeout(this.retry);
    clearInterval(this.interval);
    if (this.isHost) this.broadcast({ op: 'stop' });
    else send(this.hostConn, { op: 'leave' });
    this.peer?.destroy();
    this.peer = null;
    this.hostConn = null;
    this.pendingCar = null;
    this.finished.clear();
    this.finals.clear();
    this.connections.clear();
    this.drivers.clear();
    this.active = false;
    this.ready = false;
    this.live = false;
    this.configuring = false;
    this.bestPing = 0;
    this.offset = 0;
  }
}
