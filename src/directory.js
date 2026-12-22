import { icon, iconButton as btn } from './icons.js';
import { panel, action, tabs } from './menu.js';
import { CODE, ROOM_SIZE, roomCode } from './netcode.js';
import { PUBLIC_CODE } from './meetnet.js';
import { nickname } from './profile.js';
import { PLAZA_SIZE, LOT_ID, PLAZA } from './plaza.js';
import { TRACKS } from './tracks.js';
import { LIGHTS, LAPS, lapName, themeFor } from './rules.js';
import { radioEndpoint } from './radio.js';
import './directory.css';

const kinds = ['all', 'race', 'meet'];
const allNames = ['Все', 'Заезды', 'Встречи'];
const $ = (id) => document.getElementById(id);
const limit = (meet) => (meet ? PLAZA_SIZE : ROOM_SIZE);
const options = (values, selected) =>
  values
    .map(
      ([key, name]) =>
        '<option value="' + key + '"' + (key === selected ? ' selected' : '') + '>' + name + '</option>'
    )
    .join('');

// The directory is a separate opt-in. An invite URL or successful relay
// connection must never be taken as consent to advertise a private room.
export function invitation(net) {
  if (
    !net.isHost ||
    !net.ready ||
    !net.discoverable ||
    (!net.meet && net.live) ||
    !net.roster.length ||
    net.roster.length >= limit(net.meet)
  )
    return null;
  return {
    host: nickname(net.roster[0].name),
    seats: net.roster.length,
    track: net.track,
    light: themeFor(net.meet ? PLAZA : TRACKS[net.track], net.rules.daylight),
    laps: net.meet ? 0 : net.rules.lapLimit,
    direct: !net.radioOnly,
  };
}
export function validListing(x) {
  if (
    !x ||
    typeof x.code !== 'string' ||
    !CODE.test(x.code) ||
    typeof x.host !== 'string' ||
    nickname(x.host) !== x.host ||
    !Number.isInteger(x.light) ||
    !LIGHTS[x.light] ||
    typeof x.direct !== 'boolean' ||
    !Number.isInteger(x.track) ||
    !Number.isInteger(x.seats) ||
    x.seats < 1
  )
    return false;
  return x.track === LOT_ID
    ? x.laps === 0 && x.seats < PLAZA_SIZE
    : !!TRACKS[x.track] && x.seats < ROOM_SIZE && LAPS.includes(x.laps) && x.code !== PUBLIC_CODE;
}

function roomRow(r) {
  const meet = r.track === LOT_ID;
  const desc = meet ? (r.code === PUBLIC_CODE ? 'Общий лёд' : 'Встреча') : TRACKS[r.track].name;
  return `<button class="openRow" data-action="join-open" data-value="${r.code}" aria-label="Войти · ${desc} · ${r.host}">
    <i>${icon(meet ? 'chat' : 'flag')}</i>
    <span><b>${desc}</b><small>${r.host} · ${LIGHTS[r.light]}${meet ? '' : ' · ' + lapName(r.laps)}</small></span>
    <em>${icon('users')}${r.seats} / ${limit(meet)}</em>${icon('next')}
  </button>`;
}

export class Directory {
  constructor(net) {
    this.net = net;
    this.filter = 0;
    this.pages = [''];
    this.current = [];
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stop();
      else if ($('openList')) this.load();
    });
    window.addEventListener('online', () => {
      if ($('openList')) this.load();
    });
  }
  stop() {
    clearTimeout(this.timer);
    this.request?.abort();
    this.request = null;
  }
  show(filter = 0, message = '') {
    const n = this.net;
    if (n.active || n.h.isRacing()) return;
    this.stop();
    this.filter = kinds[filter] ? filter : 0;
    this.pages = [''];
    this.current = [];
    n.configuring = false;
    n.h.openDialog(
      'directory',
      panel(
        'Открытые комнаты',
        `
      ${message ? `<p class="warning">${message}</p>` : ''}
      <div class="openFilters">${tabs('room-filter', allNames, this.filter)}${btn('reset', 'rooms-reload', 'Обновить комнаты')}</div>
      <div id="openList"><p class="helpText" role="status">Ищем свободные места…</p></div>
      <div class="openPages" id="openPages" hidden>${btn('prev', 'rooms-prev', 'Предыдущая страница')}<span></span>${btn('next', 'rooms-next', 'Следующая страница')}</div>
      <div class="openActions">${action('rooms-create', 'Создать', 'users')}${action('online-code', 'По коду', 'share', 'secondary')}</div>
      <p class="helpText openFoot">В открытой комнате участники видят твой ник. Для игры с друзьями выбери «По коду».</p>
    `,
        'directory'
      )
    );
    this.load();
  }
  async load(manual = false) {
    const target = $('openList');
    if (!target || this.request || document.hidden) return;
    this.stop();
    const abort = (this.request = new AbortController());
    const cancel = setTimeout(() => abort.abort(), 6200);
    const reload = document.querySelector('[data-action="rooms-reload"]');
    reload?.setAttribute('aria-busy', 'true');
    let failed = false;
    try {
      const server = radioEndpoint();
      if (!server || navigator.onLine === false) throw Error('offline');
      const q = new URLSearchParams({ kind: kinds[this.filter], after: this.pages[this.pages.length - 1] });
      const res = await fetch(server + '?' + q, {
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: abort.signal,
      });
      if (!res.ok) throw Error('offline');
      const data = await res.json();
      if (!Array.isArray(data.rooms)) throw Error('missing rooms');
      if (this.request !== abort || !target.isConnected) return;
      const rooms = data.rooms.slice(0, 24).filter(validListing);
      this.more = data.more === true && rooms.length > 0;
      const pages = $('openPages');
      pages.hidden = this.pages.length === 1 && !this.more;
      pages.firstElementChild.disabled = this.pages.length === 1;
      pages.lastElementChild.disabled = !this.more;
      pages.querySelector('span').textContent = 'Страница ' + this.pages.length;
      // Keep scroll position, keyboard focus and pointer targets intact on
      // no-op polling. Only replace a row when its content has changed.
      const keys = JSON.stringify(rooms);
      if (keys !== target.dataset.keys) {
        const focus = target.contains(document.activeElement) ? document.activeElement.dataset.value : '';
        const scroll = target.scrollTop;
        this.current = rooms;
        target.dataset.keys = keys;
        target.innerHTML = rooms.length
          ? rooms.map(roomRow).join('')
          : `<div class="roomsEmpty">${icon('users')}<b>${this.pages.length > 1 ? 'Здесь больше нет комнат' : 'Пока нет свободных комнат'}</b><span>${this.pages.length > 1 ? 'Вернись к предыдущей странице.' : 'Создай свою. Другие пилоты увидят её в списке.'}</span></div>`;
        if (focus)
          Array.from(target.children)
            .find((x) => x.dataset.value === focus)
            ?.focus({ preventScroll: true });
        target.scrollTop = scroll;
      }
      if (manual) this.net.h.toast('Список обновлён');
    } catch {
      if (this.request !== abort || !target.isConnected) return;
      failed = true;
      this.current = [];
      delete target.dataset.keys;
      target.innerHTML =
        '<div class="roomsEmpty"><b>Не удалось загрузить комнаты</b><span>Проверь подключение или попробуй позже.</span><button class="textButton" data-action="rooms-reload">Повторить</button></div>';
      $('openPages').hidden = true;
    } finally {
      clearTimeout(cancel);
      if (this.request === abort) {
        this.request = null;
        reload?.removeAttribute('aria-busy');
        if (target.isConnected && !document.hidden)
          this.timer = setTimeout(() => this.load(), (failed ? 18000 : 8400) + Math.random() * 1200);
      }
    }
  }
  setup(meet = this.filter === 2) {
    const n = this.net,
      p = n.p;
    this.stop();
    this.meet = meet;
    const t = meet ? PLAZA : TRACKS[p.track];
    const light = meet ? (n.meeting.theme ?? themeFor(t, p.daylight)) : themeFor(t, p.daylight);
    n.h.openDialog(
      'roomSetup',
      panel(
        'Создать комнату',
        `
     ${tabs('open-type', ['Заезд · ' + ROOM_SIZE, 'Встреча · ' + PLAZA_SIZE], Number(meet))}
     <div class="openFields">
      ${
        meet
          ? `<div class="roomLot">${icon('chat')}<span><b>Большой лёд</b><small>Свободная езда и общение</small></span></div>`
          : `
        <label>Трасса<select id="openTrack">${options(
          TRACKS.map((t) => [t.id, t.name]),
          p.track
        )}</select></label>
        <label>Круги<select id="openLaps">${options(
          LAPS.map((l) => [l, lapName(l)]),
          p.lapLimit
        )}</select></label>`
      }
      <label>Время суток<select id="openLight">${options(
        LIGHTS.map((x, i) => [i, x]),
        light
      )}</select></label>
     </div>
     <p class="helpText">Все увидят твою комнату и ник <b>${p.name}</b>. Держи игру открытой. ${meet ? 'Пилоты смогут присоединяться прямо на льду.' : 'Когда присоединится второй пилот, можно будет дать старт.'}</p>
     ${action('host-open', 'Открыть для всех', 'go')}
    `,
        'directory setupOpen',
        'rooms-back'
      )
    );
  }
  handle(id, value) {
    const n = this.net;
    if (n.active || n.h.isRacing()) return false;
    if (id === 'online' || id === 'rooms' || id === 'rooms-back' || id === 'room-filter') {
      n.rememberNick();
      this.show(id === 'rooms-back' ? this.filter : Number(value) || 0);
    } else if (id === 'online-code') {
      this.stop();
      n.open();
    } else if (id === 'rooms-reload') this.load(true);
    else if (id === 'rooms-next' || id === 'rooms-prev') {
      this.stop();
      if (id === 'rooms-next' && this.more && this.current.length)
        this.pages.push(this.current[this.current.length - 1].code);
      else if (id === 'rooms-prev' && this.pages.length > 1) this.pages.pop();
      if ($('openList')) $('openList').scrollTop = 0;
      this.load();
    } else if (id === 'rooms-create') this.setup();
    else if (id === 'open-type') this.setup(+value === 1);
    else if (id === 'join-open') {
      const r = this.current.find((x) => x.code === value);
      if (r) n.connect(false, r.code, r.track === LOT_ID, false, null, !r.direct, 'join');
    } else if (id === 'host-open' && $('openLight')) {
      const light = Number($('openLight').value);
      if (this.meet) n.meeting.theme = light;
      else {
        n.p.track = Number($('openTrack').value);
        n.p.lapLimit = Number($('openLaps').value);
        n.p.daylight = light;
        n.h.save();
        n.h.drawSetup();
      }
      let code = roomCode();
      if (code === PUBLIC_CODE) code = 'Q' + code.slice(1);
      n.connect(true, code, this.meet, false, null, false, 'host');
    } else return false;
    return true;
  }
}
