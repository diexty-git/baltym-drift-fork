import { panel, action, tabs } from './menu.js';
import { icon, iconButton as btn } from './icons.js';
import { PLAZA, PLAZA_SIZE, VOICES } from './plaza.js';
import { LIGHTS, LIGHT_ICONS, themeFor } from './rules.js';
import { sanitizeTalk, PUBLIC_CODE, CHAT_LIMIT } from './meetnet.js';
import { VenueMap, radarHTML } from './meeting-map.js';
import { roomCode, CODE } from './netcode.js';
import { CARS, PAINT } from './specs.js';
import { Departure, LIGHT_DELAY } from './departure.js';
import './meeting.css';

const $ = (id) => document.getElementById(id);
const phrases = [
  'Всем привет!',
  'В пару?',
  'Жду на стоянке',
  'На западный круг',
  'На восточный круг',
  'Идём на змейку',
  'Еду следом',
  'Красиво!',
];
const racePhrases = [
  ...phrases.slice(0, 2),
  'Готов',
  'Ещё круг?',
  'Меняем трассу?',
  'Погнали!',
  'Еду следом',
  'Красиво!',
];
const text = (node, v) => {
  if (node && node.textContent !== String(v)) node.textContent = v;
};
export class Meeting {
  constructor(net) {
    this.net = net;
    this.reset();
    const vv = window.visualViewport;
    if (vv) {
      const fit = () => {
        const form = $('chatForm'),
          shade = form?.closest('.shade');
        if (!shade) return;
        const keyboard = vv.height < innerHeight - 78;
        shade.classList.toggle('chatKeyboard', keyboard);
        shade.style.top = keyboard ? vv.offsetTop + 'px' : '';
        shade.style.height = keyboard ? vv.height + 'px' : '';
      };
      vv.addEventListener('resize', fit);
      vv.addEventListener('scroll', fit);
    }
  }
  reset() {
    this.signal = new Departure();
    this.log = [];
    this.silent = new Set();
    this.quietNames = new Set();
    this.unread = 0;
    this.lastSent = -Infinity;
    this.focus = null;
    this.map = null;
    this.nextPaint = 0;
  }
  muted(p) {
    return !p || this.silent.has(p.voicePeer) || this.quietNames.has(p.name);
  }
  invite(code, message = '') {
    if (!CODE.test(code)) return this.open();
    const n = this.net;
    n.configuring = false;
    n.h.openDialog(
      'meetJoin',
      panel(
        'Встреча на льду',
        `
      ${message ? `<p class="warning">${message}</p>` : '<p class="helpText">Тебя зовут на «Большой лёд». Другие пилоты увидят твой ник и машину.</p>'}
      <form class="meetSelect" id="roomForm">
        <label class="meetName">Твой ник<input id="netName" autocomplete="off" maxlength="14" value="${n.p.name}"></label>
        <label class="meetName">Код встречи<input id="roomCode" maxlength="6" autocapitalize="characters" autocomplete="off" value="${code}"></label>
        <button type="submit" class="primary skew"><span>Войти на лёд</span>${icon('go')}</button>
      </form>
      ${n.handoff(code, true)}
    `,
        'meetJoin short inviteMeet'
      )
    );
  }
  open(message = '') {
    const n = this.net,
      p = n.p;
    this.theme ??= themeFor(PLAZA, p.daylight);
    n.configuring = false;
    n.h.openDialog(
      'meetJoin',
      panel(
        'Большой лёд',
        `
    ${message ? `<p class="warning">${message}</p>` : ''}
    <div class="meetGrid">
     <div class="meetIntro">
       <div class="lotCard">
         <div><b>400 × 280 м</b><span>${icon('users')} До ${PLAZA_SIZE} машин</span></div>
         <svg viewBox="0 0 400 280" role="img" aria-label="Схема площадки">
          <rect x="3" y="3" width="394" height="274" rx="44" stroke-width="5" />
          <g stroke-width="3" stroke-dasharray="7 5"><circle cx="84" cy="139" r="33"/><circle cx="316" cy="139" r="33"/>
            <path d="M82 50 q14 -26 29 0t29 0t29 0t29 0t29 0t29 0t29 0t29 0"/></g>
          <path stroke="#ff6527" stroke-width="10" stroke-dasharray="4 3" d="M137 253q63 17 126 0"/>
          <g class="lotText"><text x="200" y="30">ЗМЕЙКА</text><text x="200" y="118">СВОБОДНЫЙ</text><text x="200" y="147">ЛЁД</text><text x="200" y="236">СТОЯНКА</text></g>
          <g class="lotPins"><circle cx="84" cy="139" r="7"/><circle cx="316" cy="139" r="7"/><path d="M200 174l13 23 -13 -6 -13 6z"/></g>
         </svg>
       </div>
       <p>Паркуйся, общайся в чате или дрифтуй вместе со всеми. Здесь нет обязательного маршрута.</p>
       ${action('meet-convoy', 'Колонна · 5 ботов', 'users', 'secondary')}
     </div>
     <div class="meetSelect">
       <label class="meetName">Твой ник<input id="netName" autocomplete="off" maxlength="14" value="${p.name}"></label>
       <div class="chooseSun" role="group" aria-label="Освещение при создании">${tabs(
         'meet-sun',
         LIGHTS.map((s, i) => icon(LIGHT_ICONS[i]) + s),
         this.theme
       )}</div>
       ${action('meet-public', 'На общий лёд', 'users')}
       <p class="helpText">Общий лёд виден всем. Первый пилот задаёт свет и открывает встречу под своим ником.</p>
       <button class="meetLink" data-action="rooms" data-value="2">${icon('users')}Открытые встречи ${icon('next')}</button>
       <div class="meetChoice">${action('meet-private', 'С друзьями', 'share', 'secondary')}${action('meet-solo', 'Один', 'player', 'secondary')}</div>
       <form id="roomForm" class="meetByCode">
         <label><input id="roomCode" aria-label="Код комнаты" placeholder="Код друга" maxlength="6" autocomplete="off" autocapitalize="characters"></label>
         <button type="submit" class="secondary skew"><span>Войти</span>${icon('go')}</button>
       </form>
     </div>
    </div>`,
        'meetJoin'
      )
    );
  }
  handle(id, value) {
    const n = this.net;
    if (id === 'meet') {
      if (!n.active && !n.h.isRacing()) this.open();
      return true;
    }
    if (id === 'meet-sun') {
      if (!$('netName')) return true;
      this.theme = Number(value);
      for (const el of document.querySelectorAll('[data-action=meet-sun]')) {
        const on = +el.dataset.value === this.theme;
        el.classList.toggle('active', on);
        el.setAttribute('aria-pressed', String(on));
      }
      return true;
    }
    if (['meet-public', 'meet-private', 'meet-solo', 'meet-convoy'].includes(id)) {
      if (n.active || n.h.isRacing()) return true;
      n.rememberNick();
      if (id === 'meet-solo' || id === 'meet-convoy') n.h.solo(this.theme, id === 'meet-convoy');
      else n.connect(true, id === 'meet-public' ? PUBLIC_CODE : roomCode(), true);
      return true;
    }
    if (!id.startsWith('meet-')) return false;
    if (
      !n.ready ||
      (!n.meet && !['meet-mute', 'meet-kick', 'meet-fast', 'meet-chat', 'meet-list'].includes(id))
    )
      return true;
    if (id === 'meet-signal') {
      if (!n.isHost) return true;
      if (n.roster.length < 2) return n.h.toast('Для старта нужны ещё участники');
      const now = performance.now();
      if (!this.signal.arm(now))
        return n.h.toast('До следующего сигнала ' + Math.ceil((this.signal.next - now) / 1000) + ' с');
      n.broadcast({
        op: 'lights',
        deadline: Date.now() + LIGHT_DELAY,
        at: n.radio?.clock.stamp(now + LIGHT_DELAY),
      });
      n.resume();
    } else if (id === 'meet-chat') this.chat();
    else if (id === 'meet-scale') this.map?.setScale(+value);
    else if (id === 'meet-list') this.people();
    else if (id === 'meet-fast' && phrases[+value]) this.post((n.meet ? phrases : racePhrases)[+value]);
    else if (id === 'meet-mute') {
      const q = n.roster.find((x) => x.slot === +value);
      if (!q || q.slot === n.slot) return true;
      if (this.muted(q)) {
        this.silent.delete(q.voicePeer);
        this.quietNames.delete(q.name);
      } else this.silent.add(q.voicePeer);
      n.voice.play();
      this.refreshPeople();
    } else if (id === 'meet-find') {
      if (!n.roster.some((q) => q.slot === +value && q.slot !== n.slot)) return true;
      this.focus = this.focus === +value ? null : +value;
      n.resume();
      n.h.toast(this.focus == null ? 'Метка снята' : 'Ищи жёлтую метку на карте');
    } else if (id === 'meet-kick' && n.isHost) {
      n.exclude(Number(value));
    }
    return true;
  }
  pause() {
    const n = this.net;
    n.h.openDialog(
      'exit',
      panel(
        'Встреча на льду',
        `
     ${n.discoverable ? '<b id="roomListing">' + n.listingLabel() + '</b>' : ''}
     <div class="meetRoomBar">
       <button class="meetRoomCode" data-action="copy-code" aria-label="Скопировать код">${n.code}${icon('copy')}</button>
       ${action('invite', 'Пригласить', 'share', 'secondary')}
     </div>
     <div class="meetChoice">${action('meet-chat', 'Чат', 'chat', 'secondary')}
     <button class="secondary skew" data-action="meet-list">${icon('users')}<span id="meetSize">${n.roster.length} / ${PLAZA_SIZE}</span></button></div>
     ${n.voice.markup()}
     <p class="helpText">${n.voice.unavailable ? 'Общайся в чате. Для голоса нужна прямая связь.' : `Голос слышен при прямой связи. Микрофоны <b id="micCount">${n.roster.filter((q) => q.talk).length}</b> из ${VOICES}.`}</p>
     <div class="meetChoice">${action('music', 'Музыка', 'music', 'secondary')}${action('meet-park', 'На стоянку', 'reset', 'secondary')}</div>
     <div class="meetChoice">${n.isHost ? action('meet-signal', 'Сигнал старта', 'flag', 'secondary') : ''}${action('continue-online', n.h.isRacing() ? 'За руль' : 'В комнату', 'play')}</div>
     <button class="leaveBtn" data-action="leave">${n.isHost && !n.common ? 'Закрыть встречу' : 'Покинуть встречу'}</button>
     <p class="helpText">${n.isHost ? (n.common ? 'Ты ведущий. При выходе остальные пилоты попробуют собраться у нового ведущего.' : 'Ты ведущий. Держи игру открытой, пока друзья на льду.') : 'Выход сохранит очки и повтор. Другие пилоты останутся на льду.'}</p>
   `,
        'meetPause short',
        'continue-online'
      )
    );
  }
  chat() {
    const n = this.net;
    this.unread = 0;
    n.h.openDialog(
      'meetChat',
      panel(
        'Общий чат',
        `
    <div id="chatLog" aria-live="polite" role="log"></div>
    <div class="quickTalk">${(n.meet ? phrases : racePhrases).map((s, i) => `<button data-action="meet-fast" data-value="${i}">${s}</button>`).join('')}</div>
    <form id="chatForm"><input id="chatText" maxlength="${CHAT_LIMIT}" autocomplete="off" placeholder="Напиши в комнату" aria-label="Сообщение" enterkeyhint="send"><button type="submit" aria-label="Отправить">${icon('go')}</button></form>
    <div class="chatTools">${btn('users', 'meet-list', 'Участники комнаты')}${btn('share', 'invite', 'Пригласить')}${n.voice.markup(true)}${btn('sound', 'listen', 'Звук чата')}${action('continue-online', n.h.isRacing() ? 'За руль' : 'В комнату', 'play', 'secondary')}</div>
   `,
        'chatWindow',
        'continue-online'
      )
    );
    n.voice.render();
    this.paintLog(true);
    if (!matchMedia('(pointer:coarse)').matches) $('chatText')?.focus({ preventScroll: true });
  }
  submit() {
    const input = $('chatText');
    if (input && this.post(input.value)) input.value = '';
  }
  post(value) {
    const n = this.net,
      msg = sanitizeTalk(value),
      now = performance.now();
    if (!n.ready || !msg) return false;
    if (now - this.lastSent < 650) {
      n.h.toast('Подожди секунду');
      return false;
    }
    this.lastSent = now;
    n.chatSend(msg);
    return true;
  }
  deliver(slot, value) {
    const n = this.net,
      p = n.roster.find((q) => q.slot === slot);
    const msg = sanitizeTalk(value);
    if (!n.ready || !p || !msg || this.muted(p)) return;
    this.log.push({ mine: p.slot === n.slot, name: p.name, tag: p.slot + 1, msg });
    if (this.log.length > 60) this.log.shift();
    if (!$('chatLog')) {
      this.unread = Math.min(99, this.unread + 1);
      text($('roomUnread'), this.unread);
    } else this.paintLog(p.slot === n.slot);
  }
  paintLog(force = false) {
    const el = $('chatLog');
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 45;
    if (!this.log.length)
      el.innerHTML =
        '<p class="helpText">Поприветствуй пилотов. Чат виден участникам комнаты и исчезнет после выхода.</p>';
    else
      el.replaceChildren(
        ...this.log.map((item) => {
          const p = document.createElement('p'),
            name = document.createElement('b'),
            body = document.createElement('span');
          name.textContent = String(item.tag).padStart(2, '0') + ' · ' + item.name;
          body.textContent = item.msg;
          p.append(name, body);
          p.classList.toggle('mine', item.mine);
          return p;
        })
      );
    if (force || bottom) el.scrollTop = el.scrollHeight;
  }
  people() {
    const n = this.net;
    n.h.openDialog(
      'meetPeople',
      panel(
        n.meet ? 'На льду' : 'Участники',
        `
    <p class="helpText">${n.meet ? 'Выбери пилота в списке или на карте. ' : ''}Значок динамика отключит его голос и сообщения.</p>
    <div class="${n.meet ? 'venueDisplay' : 'racePeople'}">${n.meet ? radarHTML : ''}<div id="meetPeople"></div></div>
    <div class="meetChoice">${action('meet-chat', 'Чат', 'chat', 'secondary')}${action('continue-online', 'За руль', 'play')}</div>
   `,
        'meetRoster',
        'continue-online'
      )
    );
    if (n.meet) this.map = new VenueMap($('lotRadar'), (slot) => this.handle('meet-find', slot));
    this.nextPaint = 0;
    this.refreshPeople();
  }
  locate(car, others, now) {
    if (!this.map || now < this.nextPaint) return;
    if (!this.map.canvas.isConnected) {
      this.map = null;
      return;
    }
    this.nextPaint = now + 98;
    this.map.draw(this.net, car, others);
  }
  refreshPeople() {
    const n = this.net,
      el = $('meetPeople');
    text($('meetSize'), n.roster.length + ' / ' + PLAZA_SIZE);
    this.nextPaint = 0;
    text($('micCount'), n.roster.filter((q) => q.talk).length);
    if (!n.roster.some((q) => q.slot === this.focus)) this.focus = null;
    if (!el) return;
    const pos = el.scrollTop;
    el.innerHTML = n.roster
      .map((p) => {
        const mine = p.slot === n.slot,
          muted = this.muted(p);
        const color = '#' + PAINT[p.cfg.paint][1].toString(16).padStart(6, '0');
        const tag = String(p.slot + 1).padStart(2, '0');
        return `<div class="meetPerson ${p.slot === this.focus ? 'marked' : ''}"><button class="personTag" data-action="meet-find" data-value="${p.slot}" ${mine || !n.meet ? 'disabled' : ''}><i style="background:${color}">${tag}</i><span><b>${p.name}${mine ? ' · ты' : ''}</b><small>ВАЗ-${CARS[p.cfg.model].id}${p.slot === 0 ? ' · ведущий' : ''}</small></span>${!mine ? `<em id="range${p.slot}"></em>` : ''}${p.talk ? icon('mic') : ''}</button>${mine ? '' : `<button class="iconBtn" data-action="meet-mute" data-value="${p.slot}" aria-label="${muted ? 'Включить' : 'Выключить'} голос и чат" aria-pressed="${muted}">${icon(muted ? 'mute' : 'sound')}</button>${n.isHost ? `<button class="iconBtn" data-action="meet-kick" data-value="${p.slot}" aria-label="Исключить пилота">${icon('close')}</button>` : ''}`}</div>`;
      })
      .join('');
    el.scrollTop = pos;
  }
}
