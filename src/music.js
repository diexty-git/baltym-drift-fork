import { icon } from './icons.js';
import { panel } from './menu.js';

const service = 'https://music.yandex.ru';
const KEY = 'baltym-player-v1';
const driftPlaylist = service + '/playlists/de915f07-14cc-79e5-8f6c-8ae0f2851a06';

// Accept a share link or the src in a copied embed. Never render pasted HTML,
// query parameters, a password or a token. Playback stays in Yandex's own frame.
export function parseMusic(input) {
  const raw = String(input || '')
    .trim()
    .slice(0, 5000);
  const href =
    raw.match(/\bsrc\s*=\s*["'](https:\/\/music\.yandex\.[^"'\s<>]+)["']/i)?.[1] ||
    raw.match(/https:\/\/music\.yandex\.[^"'\s<>]+/i)?.[0] ||
    raw;
  let url;
  try {
    url = new URL(href.startsWith('music.yandex.') ? 'https://' + href : href);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    !/^music\.yandex\.(ru|com|by|kz|uz|az|kg|tj|md|ge|am)$/i.test(url.host) ||
    url.username ||
    url.password
  )
    return null;
  const path = (
    (url.pathname === '/iframe/' || url.pathname === '/iframe') && url.hash ? url.hash.slice(1) : url.pathname
  )
    .split('?')[0]
    .replace(/^\/?(iframe\/)?/, '')
    .replace(/\/$/, '');
  const oldTrack = path.match(/^track\/(\d{1,14})\/(\d{1,14})$/);
  const playlist = path.match(
    /^(?:users\/([\w.@-]{1,90})\/playlists|playlist\/([\w.@-]{1,90}))\/(\d{1,14})$/
  );
  let player, link;
  if (playlist) {
    const owner = playlist[1] || playlist[2];
    if (/^\.+$/.test(owner)) return null;
    player = 'playlist/' + owner + '/' + playlist[3];
    link = 'users/' + owner + '/playlists/' + playlist[3];
  } else if (oldTrack) {
    player = link = 'album/' + oldTrack[2] + '/track/' + oldTrack[1];
  } else if (
    /^playlists\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(path) ||
    /^(?:track|album)\/\d{1,14}$/.test(path) ||
    /^album\/\d{1,14}\/track\/\d{1,14}$/.test(path)
  ) {
    player = link = path;
  } else return null;
  return { widget: service + '/iframe/' + player, href: service + '/' + link };
}
export class Music {
  constructor() {
    this.root = document.createElement('aside');
    this.root.id = 'musicPanel';
    this.root.hidden = true;
    this.root.innerHTML = panel(
      'Яндекс Музыка',
      `
  <form id="musicForm">
   <label for="musicLink">Ссылка на плейлист, альбом или трек</label>
   <div class="musicInput"><input type="text" id="musicLink" placeholder="https://music.yandex.ru/…" maxlength="5000" inputmode="url" spellcheck="false" autocomplete="off">
    <button class="textButton" type="submit">Открыть</button></div>
  </form>
  <p class="helpText" id="musicStatus" role="status"></p>
  <div class="musicOptions">
    <button class="textButton" data-action="ym-demo">${icon('music')} Фонк для заезда</button>
    <a href="${service}/" rel="noopener noreferrer" target="_blank">Моя волна</a>
    <a id="musicExternal" rel="noopener noreferrer" target="_blank" hidden>В приложении</a>
  </div>
  <div id="musicFrame" hidden></div>
  <p class="helpText" id="musicTip">В Яндекс Музыке выбери «Поделиться» и скопируй ссылку. Вставь её здесь или открой подборку фонка. Доступность треков и длительность воспроизведения определяет Яндекс.</p>
  <div class="musicOptions bottom">
   <button data-action="ym-stop" class="textButton" id="musicStop" hidden>${icon('stop')} Отключить</button>
   <button class="primary skew" data-action="ym-hide"><span>К игре</span>${icon('tick')}</button>
  </div>`,
      'musicBox',
      'ym-hide'
    );
    document.body.append(this.root);
    this.el = (id) => this.root.querySelector('#' + id);
    this.input = this.el('musicLink');
    this.frame = this.el('musicFrame');
    this.status = this.el('musicStatus');
    try {
      this.input.value = parseMusic(localStorage.getItem(KEY))?.href || '';
    } catch {}
    this.el('musicForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.load(this.input.value);
    });
  }
  get shown() {
    return !this.root.hidden;
  }
  show() {
    if (this.shown) return;
    this.blocked = ['ui', 'overlay', 'hud', 'controls']
      .map((id) => document.getElementById(id))
      .filter((n) => !n.inert);
    for (const node of this.blocked) node.inert = true;
    this.root.hidden = false;
    this.root.querySelector('.window').scrollTop = 0;
    this.root.querySelector('[data-action=ym-hide]').focus({ preventScroll: true });
  }
  hide() {
    if (!this.shown) return;
    this.root.hidden = true;
    for (const node of this.blocked) node.inert = false;
    this.blocked = [];
    window.focus();
  }
  load(link) {
    const source = parseMusic(link);
    if (!source) {
      this.status.textContent =
        'Нужна прямая ссылка на music.yandex.ru. Для плейлиста подойдёт и HTML-код плеера.';
      this.status.classList.add('invalid');
      return;
    }
    this.status.classList.remove('invalid');
    this.input.value = source.href;
    this.el('musicExternal').href = source.href;
    try {
      localStorage.setItem(KEY, source.href);
    } catch {}
    if (this.frame.firstChild?.src === source.widget) {
      this.status.textContent = 'Плеер уже открыт.';
      return;
    }
    const iframe = document.createElement('iframe');
    iframe.title = 'Плеер Яндекс Музыки';
    iframe.allow = 'autoplay; encrypted-media; fullscreen';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.src = source.widget;
    this.status.textContent = 'Нажми ▶ в плеере, затем «К игре». Музыка не попадёт в видео.';
    this.el('musicTip').textContent =
      'Если трек недоступен или звучит только фрагмент, открой его в приложении Яндекс Музыки.';
    this.frame.replaceChildren(iframe);
    this.frame.hidden = this.el('musicExternal').hidden = this.el('musicStop').hidden = false;
    document.body.classList.add('hasMusic');
  }
  stop() {
    this.frame.replaceChildren();
    this.status.textContent = 'Плеер отключён.';
    this.frame.hidden = this.el('musicExternal').hidden = this.el('musicStop').hidden = true;
    this.input.value = '';
    this.status.classList.remove('invalid');
    this.el('musicTip').textContent = 'Вставь ссылку из меню «Поделиться» или выбери подборку фонка.';
    document.body.classList.remove('hasMusic');
    try {
      localStorage.removeItem(KEY);
    } catch {}
  }
  handle(id) {
    if (id === 'music') {
      this.show();
      return true;
    }
    if (!this.shown) return false;
    if (id === 'ym-demo') this.load(driftPlaylist);
    if (id === 'ym-stop') this.stop();
    if (['escape', 'ym-hide', 'pause'].includes(id)) this.hide();
    return true;
  }
}
