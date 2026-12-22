// Built into the opening HTML. No chunk, font, web storage or canvas is
// required to see an invitation, copy it or switch to the system browser.
import {
  backupLink,
  readInvite,
  inviteLink,
  externalLink,
  browserChoice,
  inviteMode,
  whenVisible,
} from './invites.js';

const by = (id) => document.getElementById(id);
const shell = by('loading');
const status = by('arrival-status');
const invite = readInvite(location);
const platform = browserChoice(navigator.userAgent, navigator.maxTouchPoints);
const mode = inviteMode(location, platform, {
  framed: window.top !== window,
  preview:
    /TelegramBot|Twitterbot|facebookexternalhit|WhatsApp.*crawler|Googlebot|bingbot|Slackbot|Discordbot/i.test(
      navigator.userAgent
    ),
  standalone: navigator.standalone || window.matchMedia?.('(display-mode: standalone)').matches,
});
const handoff = mode === 'handoff' || mode === 'choice';
const url = invite.code
  ? inviteLink(location, invite.code, invite.meet)
  : location.origin +
    location.pathname +
    (/^#(meet|rooms|graphics|repair|convoy|night|ice|66|practice|salon|stats|cars|clips)$/.test(location.hash)
      ? location.hash
      : new URLSearchParams(location.search).get('venue') === '1'
        ? '#meet'
        : '');
const other = externalLink(url, platform);
const backup = backupLink(location);
const show = (id) => (by(id).hidden = false);
const slow = (msg) => {
  if (shell.hidden) return;
  show('arrival-tools');
  show('arrival-retry');
  show('arrival-lite');
  if (backup) {
    const link = by('arrival-backup');
    link.href = backup;
    link.textContent = invite.code ? 'Запасной вход · ' + invite.code : 'Открыть запасной адрес';
    link.hidden = false;
    by('arrival-help').textContent = 'На запасном адресе те же комнаты. Ник и гараж сохраняются отдельно.';
  }
  if (msg) {
    status.textContent = msg;
    shell.classList.add('blocked');
  }
};
let late;
function fail(message) {
  clearTimeout(late);
  slow(message || 'Не все файлы игры загрузились. Попробуй открыть ссылку ещё раз.');
}
function progress(message) {
  if (!shell.classList.contains('blocked')) status.textContent = message;
}
if (invite.code) {
  by('arrival-title').textContent = invite.meet ? 'Встреча на льду' : 'Приглашение в заезд';
  by('arrival-code').textContent = invite.code;
  show('arrival-ticket');
}
// Once the external browser has the invitation, avoid offering a second
// launch. Copy, retry and the light renderer still appear on a slow load.
if (platform.inside || mode === 'manual') show('arrival-tools');
if (other && (platform.inside || !invite.code)) {
  const open = by('arrival-open');
  open.href = other;
  open.textContent = 'Открыть в ' + platform.name;
  show('arrival-open');
}
by('arrival-help').textContent =
  platform.inside && (platform.ios || platform.android)
    ? 'Если открыл в Telegram, нажми ⋯ и выбери «Открыть в браузере» или скопируй ссылку в ' +
      platform.name +
      '.'
    : invite.code
      ? 'При повторной загрузке код комнаты сохранится.'
      : 'Скопируй ссылку и открой её в обычном браузере.';
const copy = by('arrival-copy');
const field = by('arrival-link');
field.value = url;
field.onclick = () => field.select();
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText(url);
    copy.textContent = 'Скопировано ✓';
  } catch {
    field.hidden = false;
    field.focus();
    field.select();
    field.setSelectionRange(0, url.length);
    copy.textContent = 'Выделено для копирования';
  }
};
function restart(lite) {
  const u = new URL(url);
  u.searchParams.set('refresh', Date.now().toString(36));
  if (invite.code && platform.inside) u.searchParams.set('play', '1');
  if (lite) u.searchParams.set('lite', '1');
  location.replace(u.href);
}
by('arrival-retry').onclick = () => restart(false);
const lite = by('arrival-lite');
let chooseLite;
lite.onclick = () => (chooseLite ? chooseLite() : restart(true));
// Retry only on a failed entry download. The 3D module imports this same
// entry by its original URL. A fresh document clears the failed module map
// for both, including when storage is disabled by the messenger.
let entry;
const address = new URL(location.href);
const retried = address.searchParams.get('retry') === '1';
if (retried) {
  address.searchParams.delete('retry');
  try {
    history.replaceState(history.state, '', address.href);
  } catch {}
}
const error = (e) => {
  const el = e.target;
  if (entry && el === entry && !retried) {
    progress('Загрузка прервалась. Пробуем ещё раз…');
    setTimeout(() => {
      if (shell.hidden) return;
      if (!field.hidden) return fail();
      address.searchParams.set('retry', '1');
      location.replace(address.href);
    }, 500);
    return;
  }
  if (el === window || el?.tagName === 'SCRIPT') fail();
};
// An app browser can delay all painting until a blocking stylesheet
// arrives. Keep the isolated ticket usable while the main UI downloads.
const sheet = (path, retry = false) =>
  new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.media = 'print';
    link.href = retry ? path + '?refresh=1' : path;
    const timer = setTimeout(() => link.onerror?.(), retry ? 8000 : 5200);
    link.onload = () => {
      clearTimeout(timer);
      link.onerror = link.onload = null;
      link.media = 'all';
      resolve(true);
    };
    link.onerror = () => {
      clearTimeout(timer);
      link.onerror = link.onload = null;
      link.remove();
      resolve(retry ? false : sheet(path, true));
    };
    document.head.appendChild(link);
  });
// Hand off before requesting the game bundle, and do it at most once.
// Never interpret a tab coming back into view as a failed handoff.
function offerBrowser(play) {
  shell.classList.add('handoff');
  const here = by('arrival-here');
  const prefs = by('arrival-prefs');
  const help = by('arrival-help');
  const helpBefore = help.textContent;
  const browser = platform.name;
  const path = platform.ios
    ? 'Настройки → Конфиденциальность → Браузер → Открывать ссылки в…'
    : 'Настройки → Настройки чатов → Встроенный браузер';
  by('arrival-path').textContent =
    'В Telegram открой «' +
    path +
    '». Добавь ' +
    location.hostname +
    ' в список сайтов для внешнего браузера. Это касается всех ссылок с этого домена.';
  show('arrival-prefs');
  show('arrival-here');
  status.textContent = 'Игра сама подключит тебя к комнате.';
  help.textContent = 'Если ' + browser + ' не открылся, нажми ⋯ и выбери «Открыть в браузере».';
  let cancel;
  here.onclick = () => {
    cancel?.();
    here.disabled = true;
    here.hidden = prefs.hidden = true;
    shell.classList.remove('handoff');
    help.textContent = helpBefore;
    address.searchParams.delete('via');
    address.searchParams.set('play', '1');
    try {
      history.replaceState(history.state, '', address.href);
    } catch {}
    play();
  };
  if (mode !== 'handoff') return;
  cancel = whenVisible(document, () => {
    address.searchParams.set('via', 'browser');
    try {
      history.replaceState(history.state, '', address.href);
    } catch {}
    try {
      location.assign(other);
    } catch {}
  });
}
window.baltymArrival = {
  manual: mode === 'manual',
  start(src, paths) {
    const play = () => {
      if (entry) return;
      progress(invite.code ? 'Готовим игру для входа в комнату…' : 'Загружаем игру…');
      late = setTimeout(
        () => slow('Загрузка идёт дольше обычного. Можно открыть игру в другом браузере.'),
        9500
      );
      window.addEventListener('error', error, true);
      this.ready = Promise.all(paths.map((path) => sheet(path))).then((results) => results.every(Boolean));
      entry = document.createElement('script');
      entry.type = 'module';
      entry.crossOrigin = 'anonymous';
      entry.src = src;
      document.head.appendChild(entry);
    };
    if (handoff && other) offerBrowser(play);
    else play();
  },
  fail,
  progress,
  // Once the core game and styles are ready, choosing the overhead view
  // needs no reload or second network request, even on the original invite.
  async graphics(module) {
    clearTimeout(late);
    shell.classList.remove('blocked');
    by('arrival-retry').hidden = true;
    progress('Загружаем 3D…');
    let limit;
    const skip = new Promise((resolve) => {
      chooseLite = () => resolve(null);
      limit = setTimeout(chooseLite, 20000);
    });
    late = setTimeout(() => {
      progress('Можно подождать 3D или сразу поехать с видом сверху.');
      show('arrival-tools');
      lite.textContent = 'Поехать с видом сверху';
      show('arrival-lite');
    }, 3200);
    try {
      return await Promise.race([module, skip]);
    } finally {
      clearTimeout(late);
      clearTimeout(limit);
      chooseLite = null;
      lite.hidden = true;
      lite.textContent = 'Лёгкий режим';
      progress('Готовим лёд…');
      late = setTimeout(() => slow('Запуск затянулся. Можно выбрать лёгкий режим.'), 9500);
    }
  },
  done() {
    clearTimeout(late);
    window.removeEventListener('error', error, true);
    shell.hidden = true;
    delete window.baltymArrival;
  },
};
