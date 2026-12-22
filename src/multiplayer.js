import { cleanDents, validDents } from './damage.js';
import { CODE, ROOM_SIZE, roomCode, packet, validRoster, validState, RemoteDriver } from './netcode.js';
import { nickname, current } from './profile.js';
import { cleanConfig, CARS, PAINT } from './specs.js';
import { courseRules, LIGHTS, LIGHT_ICONS, nextLight, LAPS, lapName, themeFor } from './rules.js';
import { TRACKS } from './tracks.js';
import { panel, action } from './menu.js';
import { icon } from './icons.js';
import { number } from './math.js';
import './online.css';
import { audioPacket } from './meet-voice.js';
import { RoomVoice } from './voice.js';
import { addressed, bridgeAvailable } from './voice-bridge.js';
import { Directory, invitation } from './directory.js';
import { Meeting } from './meeting.js';
import { LOT_ID, PLAZA_SIZE, VOICES, PARKING } from './plaza.js';
import { PUBLIC_CODE, MeetRelay, lotPacket, lotState, sanitizeTalk } from './meetnet.js';
import { RadioRoom, radioEndpoint, viaRadio } from './radio.js';
import {
  readInvite,
  inviteLink,
  pastedInvite,
  browserChoice,
  externalLink,
  cleanAddress,
  whenVisible,
} from './invites.js';

export function inviteCode() {
  return readInvite(location).code;
}
const prefix = 'baltym-ice-v4-';
const validTrack = (id) => Number.isInteger(id) && !!TRACKS[id] && id >= 0;
const nickField = (p) =>
  `<label>Твой ник<input id="netName" aria-label="Твой ник" autocomplete="off" type="text" maxlength="14" value="${p.name}"></label>`;
const playerColor = (cfg) => '#' + PAINT[cfg.paint][1].toString(16).padStart(6, '0');
const failText = {
  excluded: 'Ведущий исключил тебя из встречи.',
  meetFull: 'Все места на площадке заняты. Можно создать свою встречу.',
  full: 'Все четыре места заняты. Попроси друзей освободить место.',
  running: 'Заезд уже идёт. Войди, когда все финишируют.',
  failed: 'Нет ответа от ведущего. Попроси его вернуться в игру и повтори вход.',
  relay: 'Нет связи с комнатой. Открой приглашение в Safari или Chrome. Ведущий должен оставаться в игре.',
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
    this.meeting = new Meeting(this);
    this.directory = new Directory(this);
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
    document.addEventListener('visibilitychange', () => {
      if (!this.ready) return;
      // Returning from a messenger may resume clocks before network events.
      this.radio?.wake();
      if (!document.hidden && !this.isHost) {
        this.lastHost = performance.now();
        this.ping();
      }
    });
  }
  followInvite(manual = false) {
    const { code, meet } = readInvite(location);
    if (!code || this.active || this.h.isRacing()) return;
    if (manual || window.top !== window) return this.open(code);
    if (!document.hidden && !document.prerendering) return this.connect(false, code, meet);
    // A browser may preload the URL before the recipient actually opens it.
    // Do not take a place for a hidden tab.
    this.active = true;
    this.cancelInvite = whenVisible(document, () => {
      this.active = false;
      this.cancelInvite = null;
      this.followInvite();
    });
  }
  clearHash() {
    if (inviteCode()) {
      try {
        history.replaceState(null, '', cleanAddress(location));
      } catch {}
    }
  }
  handoff(code, meet) {
    const platform = browserChoice(navigator.userAgent, navigator.maxTouchPoints);
    const href = externalLink(inviteLink(location, code, meet), platform);
    const ext =
      href && platform.inside
        ? `<a class="textButton" href="${href}">Открыть в ${platform.name} ${icon('next')}</a>`
        : '';
    return `<div class="joinHandoff">${ext}
      <button class="textButton" data-action="copy-invite">Скопировать ссылку ${icon('copy')}</button>
    </div>`;
  }
  open(raw = '', message = '') {
    this.directory.stop();
    if (CODE.test(raw) && readInvite(location).meet) return this.meeting.invite(raw, message);
    this.configuring = true;
    const code = CODE.test(raw) ? raw : '';
    const t = TRACKS[this.p.track];
    this.h.openDialog(
      'online',
      panel(
        'По коду',
        `
      ${message ? `<p class="warning">${message}</p>` : '<p class="helpText">Два–четыре пилота. Отправь друзьям ссылку или войди по коду.</p>'}
      <div class="codeLinks"><button data-action="rooms" class="meetLink">${icon('users')}Открытые комнаты</button><button data-action="meet" class="meetLink">${icon('chat')}Встреча на льду</button></div>
      <form class="roomFields" id="roomForm">
       ${nickField(this.p)}
       <div class="roomJoin">
        <label>Код комнаты<input type="text" id="roomCode" aria-label="Код комнаты" maxlength="6" autocapitalize="characters" spellcheck="false" autocomplete="off" value="${code}" placeholder="6 знаков"></label>
        <button type="submit" class="skew ${code ? 'primary' : 'secondary'}"><span>Войти</span>${icon('go')}</button>
       </div>
       ${code ? '' : '<div class="divider">или</div>'}
       ${
         code
           ? ''
           : `
       <button type="button" class="line roomRoute" data-action="pick-online">${icon('route')} <span>${t.name}<small>${lapName(this.p.lapLimit)} · ${LIGHTS[themeFor(t, this.p.daylight)]}</small></span> ${icon('next')}</button>
       ${action('host', 'Создать закрытую', 'users', 'primary').replace('<button ', '<button type="button" ')}`
       }
      </form>${code ? this.handoff(code, false) : ''}
      <p class="helpText fine">Ведущий должен держать игру открытой.</p>`,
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
    if (id === 'chatForm') return this.meeting.submit();
    if (id !== 'roomForm') return;
    this.rememberNick();
    const { code, meet } = pastedInvite(document.getElementById('roomCode').value);
    if (!CODE.test(code)) {
      this.h.toast('Введи код из шести латинских букв и цифр');
      return;
    }
    this.connect(false, code, meet || !!document.querySelector('.meetJoin'));
  }
  handle(id, value) {
    if (this.directory.handle(id, value)) return true;
    if (this.meeting.handle(id, value)) return true;
    if (this.voice.action(id)) return true;
    switch (id) {
      case 'race-chat':
        if (this.ready && !this.meet) this.meeting.chat();
        break;
      case 'race-people':
        if (this.ready && !this.meet) this.meeting.people();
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
      case 'copy-invite': {
        const { code } = pastedInvite(document.getElementById('roomCode')?.value);
        if (code) this.copy(inviteLink(location, code, !!document.querySelector('.meetJoin')));
        else this.h.toast('Проверь код комнаты');
        break;
      }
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
    if (location.hash === '#meet') history.replaceState(null, '', location.pathname + location.search);
    this.h.openDialog('', '');
    this.h.drawSetup();
  }
  voiceBusy() {
    return this.meet && this.roster.filter((x) => x.talk).length >= VOICES;
  }
  chatSend(text) {
    if (this.isHost) this.relayChat(this.slot, text);
    else send(this.hostConn, { op: 'talk', text });
  }
  relayChat(slot, value) {
    const text = sanitizeTalk(value);
    if (!text || !this.ready) return;
    this.meeting.deliver(slot, text);
    this.broadcast({ op: 'talk', slot, text });
  }
  exclude(slot) {
    if (!this.isHost || !this.connections.has(slot)) return;
    const c = this.connections.get(slot);
    const player = this.roster.find((p) => p.slot === slot);
    if (!player || !confirm('Исключить ' + player.name + ' из комнаты?')) return;
    send(c, { op: 'refuse', reason: 'excluded' });
    setTimeout(() => c.close(), 420);
  }
  sendWire(member, kind, data) {
    if (!this.ready) return;
    const m = { op: 'wire', to: member.slot, dest: member.voicePeer, kind, data };
    if (this.isHost) this.forwardWire(this.slot, m);
    else send(this.hostConn, m);
  }
  forwardWire(slot, raw) {
    if (!this.ready || !this.isHost) return;
    const m = addressed(this.roster, slot, raw);
    if (!m || (!viaRadio(m.dest) && !viaRadio(m.source))) return;
    if (m.to === this.slot) this.voice.bridge.receive(m);
    else send(this.connections.get(m.to), m);
  }
  sendAudio(to, signal) {
    if (!this.ready) return;
    if (this.radioOnly || viaRadio(signal.dest)) return this.voice.bridge.send(signal.dest, signal);
    if (!this.meet) return;
    if (this.isHost) this.routeAudio(this.slot, to, signal);
    else send(this.hostConn, { op: 'audio', to, signal });
  }
  routeAudio(from, to, raw) {
    if (!this.meet || !this.isHost) return;
    const signal = audioPacket(this.roster, from, to, raw);
    if (!signal || viaRadio(signal.source) || viaRadio(signal.dest)) return;
    if (to === this.slot) this.voice.signal(from, signal);
    else send(this.connections.get(to), { op: 'audio', from, signal });
  }
  announceMic(talk) {
    if (!this.ready) return;
    if (this.isHost) this.setSpeaker(this.slot, talk);
    else send(this.hostConn, { op: 'mic', talk });
  }
  setSpeaker(slot, talk) {
    const player = this.roster.find((q) => q.slot === slot);
    if (!player || typeof talk !== 'boolean' || player.talk === talk) return;
    if (this.isHost && talk && this.voiceBusy()) {
      if (slot === this.slot) this.voice.off(false);
      else send(this.connections.get(slot), { op: 'micBusy' });
      return;
    }
    player.talk = talk;
    if (this.isHost) this.broadcast({ op: 'mic', slot, talk });
    this.voice.sync();
    if (this.meet) this.meeting.refreshPeople();
  }
  assign(slot) {
    return {
      slot,
      name: this.p.name,
      cfg: cleanConfig(current(this.p)),
      dents: this.p.dents[this.p.model],
      bodyEvents: true,
      voicePeer: this.peerID || this.peer?.id || '',
      voiceWire: bridgeAvailable(),
      talk: !!this.voice.stream,
    };
  }
  listingLabel() {
    if (!this.discoverable) return '';
    if (!this.isHost) return 'Открытая комната';
    if (!this.meet && this.live) return 'Заезд идёт';
    if (!invitation(this)) return 'Мест нет';
    if (this.listed) return 'В списке комнат';
    return this.waitingListing ? 'Публикуем…' : 'Только по коду · нет связи со списком';
  }
  setListed(on, waiting = false) {
    this.listed = on;
    this.waitingListing = waiting;
    const label = document.getElementById('roomListing');
    if (label) {
      const text = this.listingLabel();
      if (label.textContent !== text) label.textContent = text;
    }
  }
  get common() {
    return this.meet && this.code === PUBLIC_CODE;
  }
  // The first visible guest tries to claim the common code. Each remaining
  // pilot joins normally. If the candidate is unavailable, allow a single
  // election retry. No microphones, chat history or invitations are replayed.
  regroup() {
    const order = Math.max(0, this.roster.findIndex((p) => p.slot === this.slot) - 1);
    const carry = {
      hops: [...this.hops, performance.now()],
      daylight: this.rules.daylight,
      listen: this.voice.listen,
      quiet: this.roster.filter((p) => this.meeting.muted(p)).map((p) => p.name),
    };
    this.leave();
    this.h.home();
    this.active = true;
    this.meet = true;
    this.code = PUBLIC_CODE;
    const epoch = this.epoch;
    this.h.openDialog(
      'online',
      panel(
        'Ведущий вышел',
        '<div class="netWait"><i></i> Собираемся у нового ведущего…</div><p class="helpText">Очки сохранены. Выезд начнётся на стоянке с выключенным микрофоном.</p>' +
          action('close', 'Выйти в меню', 'close', 'secondary'),
        'short regroup'
      )
    );
    this.retry = setTimeout(
      () => {
        if (this.epoch !== epoch) return;
        if (document.hidden || navigator.onLine === false) return this.fail('closed');
        this.connect(order === 0, PUBLIC_CODE, true, false, carry);
      },
      1100 + (order > 0 ? 750 + order * 175 : 0) + Math.random() * 160
    );
  }
  enterHost() {
    if (this.ready) return;
    this.roster = [this.assign(0)];
    if (this.meet) this.bay = this.relay.reserve(0, this.roster[0].cfg);
    this.enter();
    for (const enter of this.awaitingHost?.values() || []) enter();
    this.awaitingHost = null;
  }
  waitLabel(message) {
    const node = document.getElementById('linkStep');
    if (node) node.textContent = message;
  }
  // A direct host also accepts HTTPS visitors. They go through accept()
  // and fromHost() just like an RTC guest, including capacity and kicks.
  async attachRadio(epoch, only, carry = null) {
    const { code, meet, isHost } = this;
    const url = radioEndpoint();
    if (!url || epoch !== this.epoch) return;
    const radio = new RadioRoom({
      url,
      code,
      arena: meet,
      common: this.common,
      host: isHost,
      listing: () => invitation(this),
      onListed: (value) => {
        if (this.epoch === epoch && this.radio === radio && this.discoverable) this.setListed(value);
      },
      accept: (conn) => {
        if (this.epoch === epoch && this.radio === radio) this.accept(conn, epoch);
      },
      lost: (reason) => {
        if (this.epoch !== epoch || this.radio !== radio) return;
        if (isHost && this.discoverable) this.setListed(false);
        // A dead tab can leave a public code registered for one final
        // heartbeat window. If no one seated us, elect a host once it expires.
        if (reason === 'closed' && !isHost && this.common && !this.ready && !carry?.elected) {
          return this.connect(true, code, true, false, this.election(carry));
        }
        // A phone may suspend all JS in the share sheet. Restore the
        // same private invitation if the host hasn't admitted anyone yet.
        if (reason === 'closed' && only && isHost && this.ready && !this.connections.size && !this.common) {
          this.radio = null;
          radio.close();
          this.attachRadio(epoch, true);
          return;
        }
        if (only) return this.fail(reason);
        this.radio = null;
        radio.close();
        // Do not tear down direct connections because a relay timed out.
        this.renew = setTimeout(() => this.attachRadio(epoch, false), reason === 'closed' ? 120 : 2350);
      },
    });
    this.radio = radio;
    const failure = await radio.begin(isHost ? null : { op: 'hi', ...this.assign(-1) }, !only);
    if (epoch !== this.epoch || radio !== this.radio) return;
    if (failure) {
      if (isHost && this.discoverable) this.setListed(false);
      this.radio = null;
      radio.close();
      if (failure === 'unavailable-id' && isHost && this.common && !this.ready)
        return this.connect(false, code, true, true, carry, true);
      if (only) {
        if (this.common && !isHost && failure === 'peer-unavailable' && !carry?.elected)
          return this.connect(true, code, true, false, this.election(carry));
        this.fail(failure === 'network' ? 'relay' : failure);
      } else {
        if (!this.ready) this.enterHost();
        if (failure === 'network' && (location.protocol === 'https:' || this.discoverable))
          this.renew = setTimeout(() => this.attachRadio(epoch, false), 15000);
      }
      return;
    }
    if (only) this.peerID = radio.id;
    if (isHost) {
      if (!this.ready) this.enterHost();
      else if (only) this.roster[0] = this.assign(0);
    } else {
      this.hostConn = radio.link;
      this.waitLabel('Ждём ответ ведущего…');
      radio.link.on('data', (msg) => {
        if (epoch === this.epoch && this.radio === radio) this.fromHost(msg);
      });
    }
    radio.start();
  }
  election(carry) {
    return {
      hops: this.hops,
      daylight: this.rules.daylight,
      listen: this.voice.listen,
      quiet: [],
      ...carry,
      elected: true,
    };
  }
  async connect(isHost, code, meet = false, retried = false, carry = null, only = false, access = '') {
    if (navigator.onLine === false) {
      if (access) return this.directory.show(meet ? 2 : 1, failText.network);
      if (meet && !isHost && !carry && code !== PUBLIC_CODE)
        return this.meeting.invite(code, 'Нет интернета. Проверь сеть и нажми «Войти на лёд».');
      if (meet) return this.meeting.open('Без сети можно выехать на лёд одному.');
      this.open(
        isHost ? '' : code,
        'Для сетевой комнаты нужен интернет. Без сети доступны «Соло» и «В паре».'
      );
      return;
    }
    this.leave();
    this.active = true;
    this.configuring = false;
    this.regrouping = !!carry;
    this.hops = carry?.hops || [];
    if (carry) {
      this.voice.listen = carry.listen;
      this.meeting.quietNames = new Set(carry.quiet);
    }
    this.isHost = isHost;
    this.code = code;
    this.meet = meet;
    this.access = access;
    this.discoverable = access === 'host' || this.common;
    this.waitingListing = this.discoverable;
    this.relay = isHost && meet ? new MeetRelay() : null;
    this.slot = isHost ? 0 : -1;
    this.track = meet ? LOT_ID : this.p.track;
    this.rules = meet
      ? { daylight: carry?.daylight ?? this.meeting.theme, lapLimit: 0 }
      : courseRules(this.p);
    this.raceNo = 0;
    this.roster = [];
    this.live = false;
    const epoch = this.epoch;
    const backup = !!radioEndpoint();
    const rtc = typeof RTCPeerConnection === 'function' && typeof WebSocket === 'function';
    this.radioOnly = only || (!rtc && backup);
    if (!backup && this.discoverable) this.waitingListing = false;
    this.h.openDialog(
      'online',
      panel(
        isHost ? 'Открываем комнату' : meet ? 'Встреча на льду' : 'Подключаемся',
        (isHost ? '' : `<div class="joiningRoom"><b>${code}</b> <span>${this.p.name}</span></div>`) +
          '<div class="netWait"><i></i><span id="linkStep">' +
          (this.radioOnly ? 'Подключаемся через сервер…' : 'Ищем прямое соединение…') +
          '</span></div>' +
          action('close', 'Отмена', 'close', 'secondary'),
        'short'
      )
    );
    if (this.radioOnly) {
      this.timeout = setTimeout(
        () => {
          if (epoch === this.epoch && !this.ready) this.fail('relay');
        },
        this.common && !isHost ? 20900 : 15400
      );
      return this.attachRadio(epoch, true, carry);
    }
    // The signalling socket can briefly be unavailable while the host and
    // every seated driver still have working peer-to-peer connections.
    const attemptFailed = (reason) => {
      if (epoch !== this.epoch) return;
      if (!this.ready && backup && reason !== 'unavailable-id' && navigator.onLine !== false)
        return this.connect(isHost, code, meet, true, carry, true, access);
      if (
        isHost ||
        this.ready ||
        retried ||
        navigator.onLine === false ||
        !['network', 'peer-unavailable', 'failed', 'socket-error', 'socket-closed'].includes(reason)
      ) {
        this.fail(reason);
        return;
      }
      this.leave();
      this.active = true;
      this.meet = meet;
      const retryEpoch = this.epoch;
      this.h.openDialog(
        'online',
        panel(
          'Подключаемся',
          '<div class="netWait"><i></i> Восстанавливаем связь…</div>' +
            action('close', 'Отмена', 'close', 'secondary'),
          'short'
        )
      );
      this.retry = setTimeout(
        () => {
          if (this.epoch === retryEpoch) {
            const elect = meet && code === PUBLIC_CODE && !!carry;
            this.connect(elect, code, meet, true, carry, false, access);
          }
        },
        1300 + Math.random() * 550
      );
    };
    this.timeout = setTimeout(() => attemptFailed('failed'), backup ? 6400 : isHost ? 15000 : 8500);
    try {
      const { Peer } = await import('peerjs');
      if (epoch !== this.epoch) return;
      // Explicit guest IDs avoid an extra REST lookup which many WebViews block.
      const peer = (this.peer = new Peer(
        isHost ? prefix + code : 'pilot-' + roomCode() + roomCode() + roomCode(),
        { debug: 0 }
      ));
      this.voice.attach(peer);
      peer.on('error', (error) => {
        if (epoch !== this.epoch) return;
        if (!this.ready) {
          if (isHost && meet && code === PUBLIC_CODE && error.type === 'unavailable-id') {
            this.connect(false, code, true, retried, carry);
            return;
          }
          attemptFailed(error.type);
          return;
        }
        if (peer.destroyed) {
          if (isHost && this.radio?.running) return;
          this.fail('network');
          return;
        }
        if (error.type === 'network') this.h.toast('Сервер комнат недоступен. Текущие соединения сохранены');
      });
      peer.on('disconnected', () => {
        if (epoch !== this.epoch || peer.destroyed) return;
        clearTimeout(this.retry);
        this.retry = setTimeout(
          () => {
            if (peer.disconnected && !peer.destroyed) peer.reconnect();
          },
          850 + Math.random() * 680
        );
      });
      peer.on('open', (id) => {
        if (epoch !== this.epoch) return;
        this.peerID = id;
        if (this.ready) {
          this.voice.sync();
          return;
        }
        if (this.hostConn) return;
        if (isHost) {
          clearTimeout(this.timeout);
          // A public plaza already hosted by a relay-only phone wins
          // over a second visitor claiming a fresh PeerJS ID.
          if (!this.common || !backup) this.enterHost();
          if (backup && !this.radio) this.attachRadio(epoch, false, carry);
        } else {
          this.waitLabel('Подключаемся к ведущему…');
          clearTimeout(this.timeout);
          this.timeout = setTimeout(() => attemptFailed('failed'), backup ? 5300 : 8500);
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
            attemptFailed(this.ready ? 'closed' : 'failed');
          });
          conn.on('error', () => {
            attemptFailed('failed');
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
      attemptFailed('network');
    }
  }
  accept(conn, epoch) {
    let slot = -1,
      admitted = false,
      lastUpdate = 0,
      lastChat = -Infinity,
      closed = false;
    const close = () => {
      if (epoch !== this.epoch || closed) return;
      closed = true;
      this.awaitingHost?.delete(conn);
      clearTimeout(hold);
      if (admitted) {
        this.connections.delete(slot);
        this.relay?.drop(slot);
        this.h.remove('player' + slot);
        this.drivers.delete(slot);
        this.finished.delete(slot);
        this.finals.delete(slot);
        this.roster = this.roster.filter((x) => x.slot !== slot);
        this.broadcastRoster();
        this.refreshLobby();
        if (!this.meet && this.h.isRacing()) this.h.toast('Пилот покинул комнату');
      }
    };
    const hold = setTimeout(() => {
      if (!admitted && epoch === this.epoch) conn.close();
    }, 10000);
    const receive = (msg) => {
      if (epoch !== this.epoch || closed || typeof msg !== 'object' || !msg) return;
      conn.lastPacket = performance.now();
      if (!admitted) {
        if (msg.op !== 'hi') return;
        // Concurrent public visitors can complete a direct handshake while
        // the host is checking whether a relay-only phone already owns the ice.
        if (!this.ready) {
          this.awaitingHost ??= new Map();
          this.awaitingHost.set(conn, () => receive(msg));
          return;
        }
        if (this.meet && this.roster.some((p) => p.voicePeer === conn.peer)) {
          conn.close();
          return;
        }
        clearTimeout(hold);
        if (this.meet ? this.roster.length >= PLAZA_SIZE : this.roster.length >= ROOM_SIZE || this.live) {
          send(conn, { op: 'refuse', reason: this.meet ? 'meetFull' : this.live ? 'running' : 'full' });
          closed = true;
          setTimeout(() => conn.close(), 650);
          return;
        }
        slot = this.meet
          ? this.relay.pick(this.connections)
          : [1, 2, 3].find((i) => !this.connections.has(i));
        if (!slot) return;
        admitted = true;
        conn.bodyEvents = msg.bodyEvents === true;
        this.connections.set(slot, conn);
        const user = {
          slot,
          name: nickname(msg.name),
          cfg: cleanConfig(msg.cfg),
          dents: cleanDents(msg.dents),
          voicePeer: conn.peer,
          voiceWire: msg.voiceWire === true,
          talk: false,
        };
        this.roster.push(user);
        if (this.meet) this.addDriver(user);
        this.roster.sort((a, b) => a.slot - b.slot);
        send(conn, {
          op: 'seat',
          public: this.discoverable,
          bodyEvents: true,
          meet: this.meet,
          slot,
          bay: this.relay?.reserve(slot, user.cfg),
          track: this.track,
          rules: this.rules,
          roster: this.roster,
          race: this.raceNo,
        });
        this.broadcastRoster();
        this.refreshLobby();
        return;
      }
      if (msg.op === 'body') {
        // Events are reliable but bounded. A guest can change its own
        // appearance only, including during a late-join open session.
        if (
          conn.bodyEvents &&
          this.live &&
          msg.race === this.raceNo &&
          validDents(msg.dents) &&
          performance.now() >= (conn.nextBody || 0)
        ) {
          conn.nextBody = performance.now() + 240;
          this.acceptDents(slot, msg.dents);
        }
        return;
      }
      if (msg.op === 'leave') {
        close();
        conn.close();
        return;
      }
      if (msg.op === 'wire') {
        // A single speaker may contact nineteen listeners. Bound a burst
        // without ever sharing one participant's setup with the whole room.
        const now = performance.now();
        if (!(conn.wireUntil > now)) {
          conn.wireUntil = now + 6000;
          conn.wireBytes = 0;
        }
        if (typeof msg.data === 'string' && (conn.wireBytes += msg.data.length) <= 148000)
          this.forwardWire(slot, msg);
        return;
      }
      if (msg.op === 'audio') return this.routeAudio(slot, msg.to, msg.signal);
      if (msg.op === 'talk') {
        const now = performance.now();
        if (now - lastChat > 500) {
          lastChat = now;
          this.relayChat(slot, msg.text);
        }
        return;
      }
      if (msg.op === 'mic') {
        if (conn.radio && !this.roster.find((p) => p.slot === slot)?.voiceWire) return;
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
          user.dents = cleanDents(msg.dents);
          this.broadcastRoster();
        }
        return;
      }
      if (!this.live || msg.race !== this.raceNo) return;
      if (msg.op === 'motion') {
        const time = performance.now();
        if (this.meet) {
          if (time - lastUpdate < 28 || !this.relay.put(slot, msg.state, time)) return;
          lastUpdate = time;
          this.receiveState(slot, msg.state, time);
          // Do not depend on requestAnimationFrame to relay other guests.
          // A host can briefly switch apps to share an invitation.
          if (document.hidden || time - this.lastBundle > 90) this.forwardFleet(time);
          return;
        }
        if (time - lastUpdate < 21 && !msg.state?.[18]) return;
        lastUpdate = time;
        if (!validState(msg.state)) return;
        this.receiveState(slot, msg.state, time, msg.tick);
        this.broadcast({ op: 'motion', race: this.raceNo, slot, state: msg.state, tick: msg.tick }, slot);
      } else if (!this.meet && msg.op === 'ready') {
        this.finished.add(slot);
        this.checkLobby();
      }
    };
    conn.on('data', receive);
    conn.on('close', close);
    conn.on('error', close);
  }
  enter() {
    clearTimeout(this.timeout);
    this.ready = true;
    this.live = false;
    this.voice.sync();
    if (this.meet) {
      this.raceNo = 1;
      this.go(performance.now());
      if (this.regrouping) {
        this.regrouping = false;
        this.h.toast(
          this.isHost ? 'Ты новый ведущий · Микрофон выключен' : 'Снова на льду · Микрофон выключен'
        );
      }
    } else this.h.openDialog('lobby', this.lobby());
    if (!this.isHost) {
      this.lastHost = performance.now();
      this.ping();
    }
    this.interval = setInterval(() => this.heartbeat(), 4500);
    if (this.radioOnly)
      this.h.toast(
        this.voice.unavailable ? 'Связь через сервер · Без микрофона' : 'Игра через сервер · Голос напрямую'
      );
  }
  ping() {
    send(this.hostConn, { op: 'ping', stamp: Date.now() });
  }
  heartbeat() {
    if (!this.ready) return;
    const now = performance.now();
    // On a hard tab close some mobile RTC implementations never dispatch
    // datachannel.close. Require sustained silence as well as the ICE state.
    const disconnected = (conn, last) => {
      const pc = conn?.peerConnection;
      const state = pc?.connectionState || pc?.iceConnectionState;
      return now - last > 8300 && ['failed', 'disconnected', 'closed'].includes(state);
    };
    if (this.isHost) {
      if (!document.hidden)
        for (const conn of this.connections.values())
          if (!conn.radio && disconnected(conn, conn.lastPacket)) conn.close();
      return;
    }
    if (
      !this.radioOnly &&
      !document.hidden &&
      (disconnected(this.hostConn, this.lastHost) || now - this.lastHost > 17000)
    )
      return this.fail('closed');
    this.ping();
  }
  fromHost(msg) {
    if (!msg || typeof msg !== 'object') return;
    this.lastHost = performance.now();
    if (msg.op === 'refuse') {
      this.fail(['meetFull', 'excluded', 'full'].includes(msg.reason) ? msg.reason : 'running');
      return;
    }
    if (msg.op === 'stop') {
      this.fail('closed');
      return;
    }
    if (msg.op === 'seat' && !this.ready) {
      const meetup = msg.meet === true && msg.track === LOT_ID;
      const roster = validRoster(msg.roster, meetup ? PLAZA_SIZE : ROOM_SIZE);
      if (
        !roster ||
        (!meetup && !validTrack(msg.track)) ||
        !roster.some((x) => x.slot === 0) ||
        !roster.some((x) => x.slot === msg.slot && x.voicePeer === this.peerID) ||
        msg.slot === 0
      )
        return this.fail('failed');
      this.meet = meetup;
      this.discoverable = msg.public === true;
      this.hostConn.bodyEvents = msg.bodyEvents === true;
      if (meetup) this.bay = Number.isInteger(msg.bay) && PARKING[msg.bay] ? msg.bay : msg.slot;
      this.slot = msg.slot;
      this.raceNo = Number.isSafeInteger(msg.race) && msg.race >= 0 ? msg.race : 0;
      this.roster = roster;
      this.track = msg.track;
      this.rules = courseRules(msg.rules);
      this.enter();
      return;
    }
    if (!this.ready) return;
    if (this.meet && ['motion', 'standings', 'course', 'run'].includes(msg.op)) return;
    switch (msg.op) {
      case 'wire': {
        const m = addressed(this.roster, msg.from, msg);
        if (m && m.source === msg.source && (this.radioOnly || viaRadio(m.source)))
          this.voice.bridge.receive(m);
        break;
      }
      case 'audio':
        this.voice.signal(msg.from, msg.signal);
        break;
      case 'lights':
        if (this.live && this.meet) {
          const now = performance.now();
          const until = this.radio?.clock.remaining(msg.at, now);
          if (until !== undefined) this.meeting.signal.arm(now, until);
          else this.meeting.signal.receive(msg.deadline, this.bestPing ? this.offset : null, now, Date.now());
        }
        break;
      case 'talk':
        this.meeting.deliver(msg.slot, msg.text);
        break;
      case 'micBusy':
        if (!this.meet) return;
        this.voice.off(false);
        this.h.toast('Все микрофоны заняты. Подожди или напиши в чат');
        break;
      case 'fleet': {
        if (!this.meet || !this.live || !Array.isArray(msg.rows) || msg.rows.length >= PLAZA_SIZE) break;
        const now = performance.now();
        for (const item of msg.rows)
          if (Array.isArray(item) && lotState(item[1])) this.receiveState(item[0], item[1], now);
        break;
      }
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
      case 'body':
        if (msg.race === this.raceNo && msg.slot !== this.slot && validDents(msg.dents))
          this.acceptDents(msg.slot, msg.dents);
        break;
      case 'list': {
        const r = validRoster(msg.roster, this.meet ? PLAZA_SIZE : ROOM_SIZE);
        if (!r || !r.some((q) => q.slot === this.slot && q.voicePeer === this.peerID)) return;
        for (const q of this.roster)
          if (!r.some((x) => x.slot === q.slot && x.voicePeer === q.voicePeer)) {
            this.drivers.delete(q.slot);
            this.finals.delete(q.slot);
            this.h.remove('player' + q.slot);
          }
        this.roster = r;
        for (const q of r) {
          const d = this.drivers.get(q.slot);
          if (d) d.pose.dents = q.dents;
        }
        if (!this.meet) this.meeting.refreshPeople();
        if (this.meet) {
          this.prepare();
          this.meeting.refreshPeople();
        }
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
          this.bestPing = Math.max(0.01, rtt);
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
        const start = performance.now();
        const delay =
          this.radio?.clock.remaining(msg.at, start) ??
          (this.bestPing ? msg.time - Date.now() - this.offset : 3200);
        this.go(start + Math.max(0, Math.min(4000, delay)));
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
    const stamp = Number.isSafeInteger(tick)
      ? Math.min(now, Math.max(now - (driver.viaServer ? 165 : 260), this.runStart + tick))
      : now;
    driver.push(state, stamp, now);
    if (driver.done) this.finals.set(slot, driver.score);
  }
  broadcast(msg, except = -1) {
    for (const [slot, c] of this.connections) if (slot !== except) send(c, msg);
  }
  broadcastRoster() {
    this.broadcast({ op: 'list', roster: this.roster });
    if (this.discoverable) this.radio?.wake();
    if (!this.meet) this.meeting.refreshPeople();
    this.voice.sync();
    if (this.meet) this.meeting.refreshPeople();
    else this.checkLobby();
  }
  checkLobby() {
    if (!this.isHost) return;
    this.live = this.live && !this.roster.every((q) => this.finished.has(q.slot));
    this.broadcast({ op: 'standings', race: this.raceNo, done: [...this.finished], live: this.live });
    this.refreshLobby();
    if (this.discoverable) this.radio?.wake();
  }
  nextCourse(id) {
    if (!this.isHost || this.live || !this.ready) return;
    if (id === 'lobby-day') this.p.daylight = nextLight(themeFor(TRACKS[this.track], this.rules.daylight));
    else if (id === 'lobby-laps')
      this.p.lapLimit = LAPS[(LAPS.indexOf(this.rules.lapLimit) + 1) % LAPS.length];
    else this.track = (this.track + 1) % TRACKS.length;
    this.p.track = this.track;
    this.rules = courseRules(this.p);
    this.h.save();
    this.finals.clear();
    this.broadcast({ op: 'course', track: this.track, rules: this.rules });
    if (this.discoverable) this.radio?.wake();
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
      if (
        send(this.hostConn, {
          op: 'car',
          race: this.raceNo,
          cfg: cleanConfig(this.p.garage[model]),
          dents: this.p.dents[model],
        })
      ) {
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
          : this.discoverable
            ? 'Ждём второго пилота для старта.'
            : 'Пригласи друзей. Для старта нужны хотя бы два пилота.';
    return panel(
      'Комната',
      `
      <div class="codeBar">
       <button data-action="copy-code" aria-label="Скопировать код" class="bigCode">${this.code} ${icon('copy')}</button>
       <button class="textButton roomChatBtn" data-action="race-chat" aria-label="Чат комнаты">${icon('chat')}<span id="roomUnread">${this.meeting.unread || ''}</span></button>
       <button class="textButton" data-action="invite">Пригласить ${icon('users')}</button>
      </div>
      <div class="line roomSetup">
        ${this.isHost && !this.live ? '<button data-action="lobby-course" aria-label="Сменить трассу">' + t.name + icon('next') + '</button>' : '<b>' + t.name + '</b>'}
        <button data-action="lobby-car" aria-label="Сменить мою машину" ${this.live ? 'disabled' : ''}>ВАЗ-${CARS[this.p.model].id}${icon('next')}</button>
        <span>${this.roster.length} / 4</span>
      </div>
      <div class="line roomSetup roomRules">
        <button data-action="lobby-laps" aria-label="Сменить число кругов" ${!this.isHost || this.live ? 'disabled' : ''}>${icon('flag')}${lapName(this.rules.lapLimit)}${this.isHost && !this.live ? icon('next') : ''}</button>
        <button data-action="lobby-day" aria-label="Сменить время суток" ${!this.isHost || this.live ? 'disabled' : ''}>${icon(LIGHT_ICONS[themeFor(t, this.rules.daylight)])}${LIGHTS[themeFor(t, this.rules.daylight)]}${this.isHost && !this.live ? icon('next') : ''}</button>
      </div>
      <div class="drivers">${rows.join('')}</div>
      ${this.voice.markup()}
      <p class="helpText lobbyNote">${this.discoverable ? '<b id="roomListing">' + this.listingLabel() + '</b> · ' : ''}${hint}</p>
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
    const start = performance.now() + 3200;
    this.broadcast({
      op: 'run',
      at: this.radio?.clock.stamp(start),
      time: Date.now() + 3200,
      track: this.track,
      rules: this.rules,
      race: this.raceNo,
    });
    this.go(start);
  }
  go(start) {
    this.pendingCar = null;
    this.finished.clear();
    this.finals.clear();
    this.drivers.clear();
    this.live = true;
    if (this.discoverable && this.isHost) this.radio?.wake();
    this.runStart = start;
    this.lastSent = -100;
    this.seq = 0;
    this.sentDents = undefined;
    this.h.startRace(this.track, this.slot, start);
  }
  place(run) {
    if (!this.meet || !PARKING[this.bay]) return;
    run.car.reset(PARKING[this.bay]);
    run.car.parked = true;
    run.near = run.track.nearest(run.car.x, run.car.z);
  }
  prepare() {
    for (const q of this.roster) if (q.slot !== this.slot && !this.drivers.has(q.slot)) this.addDriver(q);
  }
  addDriver(q) {
    const d = new RemoteDriver(q);
    d.meet = this.meet;
    d.viaServer = this.radioOnly || viaRadio(q.voicePeer);
    this.drivers.set(q.slot, d);
    this.h.introduce(d.id, q.cfg);
  }
  opponents(now) {
    const r = [];
    for (const driver of this.drivers.values()) {
      if (driver.done || this.finished.has(driver.slot)) continue;
      const s = driver.sample(now, true);
      if (s && (!s.stale || s.holdVisible)) r.push(s);
    }
    return r;
  }
  forwardFleet(now) {
    if (!this.relay || !this.live || (this.lastBundle && now - this.lastBundle < 49)) return;
    this.lastBundle = now;
    for (const [slot, c] of this.connections) {
      if (!c.open || c.dataChannel?.bufferedAmount > 32000) continue;
      const rows = this.relay.frame(slot, now);
      if (rows.length) send(c, { op: 'fleet', rows });
    }
  }
  // Negotiate this separately from motion. Older clients require exactly
  // 21 values in a pose and cannot acknowledge unknown radio controls.
  acceptDents(slot, dents) {
    const p = this.roster.find((x) => x.slot === slot);
    if (!p || p.dents === dents) return;
    p.dents = dents;
    const remote = this.drivers.get(slot);
    if (remote) remote.pose.dents = dents;
    const event = { op: 'body', race: this.raceNo, slot, dents };
    if (this.isHost) {
      for (const [i, link] of this.connections) if (i !== slot && link.bodyEvents) send(link, event);
    } else if (slot === this.slot && this.hostConn?.bodyEvents) send(this.hostConn, event);
  }
  publish(run, now, force = false) {
    if (this.live && this.sentDents !== run.car.dents) {
      this.sentDents = run.car.dents;
      this.acceptDents(this.slot, run.car.dents);
    }
    if (this.meet) {
      if (!this.live) return;
      const idle = run.car.parked;
      const interval = idle && this.wasParked ? 215 : 48;
      if (now - this.lastSent >= interval || idle !== this.wasParked) {
        this.lastSent = now;
        this.wasParked = idle;
        const state = lotPacket(run, this.seq++);
        if (this.isHost) this.relay.put(0, state, now);
        else if (!(this.hostConn?.dataChannel?.bufferedAmount > 32000))
          send(this.hostConn, { op: 'motion', state, race: 1 });
      }
      if (this.isHost) this.forwardFleet(now);
      return;
    }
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
    if (this.meet) return this.meeting.pause();
    this.h.openDialog(
      'exit',
      panel(
        'Сетевой заезд',
        `<p class="helpText">Заезд продолжается. ${this.isHost ? 'Если закроешь комнату, остальные выйдут из неё.' : ''}</p>
      ${this.voice.markup()}
      <div class="actions">${action('race-chat', 'Чат', 'chat', 'secondary')}${action('music', 'Музыка', 'music', 'secondary')}</div>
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
    if (this.ready && !this.meet && !this.h.isRacing()) return this.h.openDialog('lobby', this.lobby());
    this.h.openDialog('', '');
  }
  async copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      this.h.toast(text === this.code ? 'Код скопирован' : 'Ссылка скопирована');
    } catch {
      const parent = document.querySelector('#overlay .window');
      if (!parent) return;
      const field = parent.querySelector('.copyManually') || document.createElement('input');
      field.className = 'copyManually';
      field.readOnly = true;
      field.setAttribute('aria-label', 'Скопируй выделенный текст');
      field.value = text;
      parent.append(field);
      field.onclick = () => field.select();
      field.focus();
      field.select();
      field.setSelectionRange(0, text.length);
      this.h.toast('Скопируй выделенный текст');
    }
  }
  async invite() {
    const url = inviteLink(location, this.code, this.meet);
    if (navigator.share) {
      try {
        const label = this.meet ? 'Встреча на льду' : 'Заезд на Балтыме';
        await navigator.share({
          url,
          title: 'Балтым Дрифт',
          text: label + ' · ' + this.code + '\nОткрой ссылку, чтобы присоединиться.',
        });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    await this.copy(url);
  }
  fail(reason) {
    this.hops = (this.hops || []).filter((t) => performance.now() - t < 60000);
    if (
      this.ready &&
      this.live &&
      this.common &&
      !this.isHost &&
      ['closed', 'failed', 'network'].includes(reason) &&
      !document.hidden &&
      navigator.onLine !== false &&
      this.hops.length < 3
    )
      return this.regroup();
    const meet = this.meet || reason === 'meetFull' || reason === 'excluded';
    const code = this.isHost ? '' : this.code;
    const browse = this.access && !this.common;
    const filter = this.meet ? 2 : 1;
    this.leave();
    this.h.home();
    if (browse) return this.directory.show(filter, failText[reason] || failText.failed);
    if (meet && code && code !== PUBLIC_CODE && !['excluded', 'closed'].includes(reason))
      this.meeting.invite(code, failText[reason] || failText.failed);
    else if (meet) this.meeting.open(failText[reason] || failText.failed);
    else this.open(code, failText[reason] || failText.failed);
  }
  leave() {
    this.directory.stop();
    this.discoverable = this.listed = this.waitingListing = false;
    this.access = '';
    this.cancelInvite?.();
    this.cancelInvite = null;
    this.voice.close();
    this.meeting.reset();
    this.awaitingHost = null;
    this.meet = false;
    this.regrouping = false;
    this.bay = undefined;
    this.relay = null;
    this.wasParked = undefined;
    this.lastBundle = 0;
    this.epoch++;
    clearTimeout(this.renew);
    clearTimeout(this.timeout);
    clearTimeout(this.retry);
    clearInterval(this.interval);
    if (this.isHost) this.broadcast({ op: 'stop' });
    else send(this.hostConn, { op: 'leave' });
    this.peer?.destroy();
    this.peer = null;
    this.radio?.close();
    this.radio = null;
    this.radioOnly = false;
    this.peerID = '';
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
