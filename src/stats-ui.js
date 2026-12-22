import { LOT_ID } from './plaza.js';
import { PLACES } from './tracks.js';
import { number, formatTime } from './math.js';
import { nickname } from './profile.js';
import { icon, iconButton as btn } from './icons.js';
import { panel, tabs } from './menu.js';
import { RESULTS_SITE } from './stats.js';

const scoreNames = {
  best: 'Очки за круг',
  points: 'Сумма очков',
  laps: 'Круги',
  lap: 'Время круга',
  close: 'Серия рядом',
  drift: 'Время в заносе',
  metres: 'Пробег',
  runs: 'Заезды',
};
const modes = { all: 'Все режимы', solo: 'Соло', pair: 'В паре', online: 'Онлайн' };
const choices = ['alias', 'name', 'off'];
const list = (id, label, keys, selected) =>
  `<select data-stats="${id}" aria-label="${label}">${Object.entries(keys)
    .map(
      ([key, value]) =>
        `<option value="${key}" ${String(selected) === key ? 'selected' : ''}>${value}</option>`
    )
    .join('')}</select>`;
const value = (type, n) => {
  n = Math.max(0, Number(n) || 0);
  if (type === 'lap') return n ? formatTime(n / 1000) : '—';
  if (type === 'metres') return n < 1000 ? number(n) + ' м' : (n / 1000).toFixed(1).replace('.', ',') + ' км';
  if (['pair', 'close', 'drift', 'time'].includes(type)) {
    if (type !== 'close' && n >= 60000)
      return Math.floor(n / 60000) + ' мин ' + Math.floor((n / 1000) % 60) + ' с';
    return (n / 1000).toFixed(1).replace('.', ',') + ' с';
  }
  return number(n);
};
function metrics(obj, keys) {
  return (
    '<div class="boardMetrics">' +
    Object.entries(keys)
      .map(([k, label]) => `<div><small>${label}</small><b>${value(k, obj[k])}</b></div>`)
      .join('') +
    '</div>'
  );
}
const atMeet = (s) => Number(s.track) === LOT_ID;
function standings(s, data) {
  const meet = atMeet(s),
    detail = meet ? (s.sort === 'runs' ? 'drift' : 'runs') : 'laps';
  const summary = metrics(data.totals, {
    pilots: 'Пилоты',
    runs: 'Заезды',
    ...(meet ? { points: 'Очки' } : { laps: 'Круги' }),
    metres: 'Пробег',
  });
  const row = (r, extra = '') =>
    `<div class="boardRow ${r.tag === s.state.tag ? 'myScore' : ''} ${extra}"><b>${number(r.place)}</b><strong>${nickname(r.nick)}${r.tag === s.state.tag ? ' · ты' : ''}</strong><span>${value(detail, r[detail])}</span><b>${value(s.sort, r[s.sort])}</b></div>`;
  const mine = data.rows.find(
    (r) => r.tag === s.state.tag && (r.place <= data.skip || r.place > data.skip + data.size)
  );
  const rows = data.rows.filter((r) => r.place > data.skip && r.place <= data.skip + data.size);
  const pages =
    data.totals.pilots > data.size
      ? `<div class="line boardMore"><button class="textButton" data-action="stats-page" data-value="-1" ${!s.offset ? 'disabled' : ''}>Назад</button><span>${s.offset + 1} – ${s.offset + rows.length} из ${number(data.totals.pilots)}</span><button class="textButton" data-action="stats-page" data-value="1" ${s.offset + rows.length >= data.totals.pilots ? 'disabled' : ''}>Дальше</button></div>`
      : '';
  const empty = s.offset
    ? 'На этой странице нет результатов.'
    : 'Здесь пока нет результатов. Выезжай на лёд!';
  return (
    summary +
    (rows.length
      ? `<div class="boardTable"><div class="boardRow labels"><span>№</span><span>Пилот</span><span>${scoreNames[detail]}</span><span>${scoreNames[s.sort]}</span></div>${mine ? row(mine, 'sticky') : ''}${rows.map((r) => row(r)).join('')}</div>`
      : `<p class="boardEmpty">${empty}</p>`) +
    pages +
    `<a class="boardLink" href="${RESULTS_SITE}/${meet ? '#meet' : ''}" rel="noopener noreferrer" target="_blank">Открыть зачёт отдельно</a>
    <a class="boardLink" href="${RESULTS_SITE}/#players" rel="noopener noreferrer" target="_blank">Активность игроков по дням и странам</a>`
  );
}
function career(s) {
  const meet = atMeet(s);
  const own = s.local(s.track, s.mode);
  const items = metrics(own, {
    runs: 'Заезды',
    ...(!meet && { laps: 'Круги' }),
    metres: 'Пробег',
    points: 'Очки',
    time: 'На трассе',
    drift: 'В заносе',
    pair: 'В паре',
    close: 'Серия рядом',
  });
  if (meet)
    return (
      items +
      '<p class="helpText">На большом льду учитываются пробег, очки и время за рулём. Можно спокойно стоять и общаться без таймера.</p>'
    );
  const rows = PLACES.filter((t) => !t.arena && (s.track === 'all' || s.track == t.id))
    .map((t) => {
      const r = s.local(t.id, s.mode),
        record = s.mode === 'all' && s.profile.records[t.id];
      const best = Math.max(r.best, record?.score || 0);
      const lap = Math.min(r.lap || Infinity, record ? Math.round(record.time * 1000) : Infinity);
      return `<div class="recordRow"><span>${t.name}</span><b>${number(best)}</b><span>${Number.isFinite(lap) ? value('lap', lap) : '—'}</span></div>`;
    })
    .join('');
  return (
    items +
    '<div class="boardTable"><div class="recordRow labels"><span>Личные рекорды</span><span>Очки</span><span>Время</span></div>' +
    rows +
    '</div><p class="helpText">Счётчики ведутся с этого обновления. Старые рекорды доступны в личном зачёте по всем режимам.</p>'
  );
}
function privacy(s) {
  const t = s.state;
  const call = t.tag ? 'Пилот ' + t.tag.slice(0, 5).toUpperCase() : 'Случайный позывной';
  return `<div class="boardPrivacy">
 <p class="helpText">Выбери, как показывать результаты в общем зачёте. Для каждой установки игры создаётся свой код пилота. На другом устройстве начнётся отдельный зачёт.</p>
 ${tabs('stats-policy', ['Позывной', 'Мой ник', 'Не отправлять'], choices.indexOf(t.policy))}
 <div class="line"><span>В таблице</span><b>${s.erasing ? 'Удаление…' : t.policy === 'name' ? s.profile.name : t.policy === 'off' ? 'Новые заезды скрыты' : call}</b></div>
 <p class="helpText">В общую таблицу поступают очки, круги, время и пробег, номер трассы, модель машины и режим. Голос, переписка и видео остаются вне таблицы. Ник виден только при выборе «Мой ник». Страна из профиля попадает в сводку без ника.</p>
 ${s.offline ? '<p class="helpText pending">Нет связи. Изменения сохранятся при следующем подключении.</p>' : ''}
 ${t.key ? (s.confirm ? `<p class="helpText">Удалить все отправленные с этого устройства результаты и выключить отправку? Гараж, кредиты и личная статистика сохранятся.</p><div class="actions"><button class="textButton" data-action="stats-cancel">Отмена</button><button class="textButton danger" data-action="stats-erase">Удалить результаты</button></div>` : `<button class="textButton danger" data-action="stats-confirm">Удалить мои результаты из общего зачёта</button>`) : ''}
 </div>`;
}
export class BoardPanel {
  constructor(s, open, toast) {
    this.s = s;
    this.open = open;
    this.toast = toast;
  }
  show() {
    const s = this.s,
      id = ++s.serial;
    const courses = { all: 'Все трассы' };
    for (const t of PLACES) courses['t' + t.id] = t.name;
    const sorts = { ...scoreNames },
      modeOptions = { ...modes };
    if (atMeet(s)) {
      modeOptions.pair = 'Колонна';
      for (const k of ['lap', 'laps', 'best']) delete sorts[k];
      if (!sorts[s.sort]) s.sort = 'points';
    }
    if (s.track === 'all') {
      modeOptions.pair = 'С ботами';
      delete sorts.lap;
      if (s.sort === 'lap') s.sort = 'best';
    }
    const filters =
      s.scope === 2
        ? ''
        : `<div class="boardFilters">${list('track', 'Трасса', courses, s.track === 'all' ? 'all' : 't' + s.track)}${list('mode', 'Режим', modeOptions, s.mode)}${s.scope === 0 ? list('sort', 'Зачёт', sorts, s.sort) + btn('reset', 'stats-refresh', 'Обновить таблицу') : ''}</div>`;
    this.open(
      'stats',
      panel(
        'Статистика',
        tabs('stats-scope', ['Общий зачёт', 'Моя езда', 'Публикация'], s.scope) +
          filters +
          `<div id="boardBody">${s.scope === 2 ? privacy(s) : s.scope === 1 ? career(s) : '<p class="boardEmpty">Загружаем результаты…</p>'}</div>`,
        'rankings'
      )
    );
    if (s.scope !== 0) return;
    const node = document.getElementById('boardBody');
    const write = (html) => {
      if (s.serial === id && node?.isConnected) node.innerHTML = html;
    };
    const load = async () => {
      try {
        if (s.state.pending.length && !s.offline) await s.flush();
        const data = await s.board();
        write(standings(s, data));
      } catch {
        write(
          `<p class="boardEmpty">Общий зачёт недоступен. Личные результаты сохраняются на устройстве.</p><button class="textButton" data-action="stats-refresh">Попробовать снова</button>`
        );
      }
    };
    load();
  }
  select(node) {
    const k = node.dataset.stats;
    if (!['mode', 'track', 'sort'].includes(k)) return false;
    this.s[k] = k === 'track' ? node.value.replace(/^t/, '') : node.value;
    this.s.offset = 0;
    this.show();
    return true;
  }
  handle(id, n) {
    if (id !== 'stats' && !id.startsWith('stats-')) return false;
    const s = this.s;
    if (id === 'stats') {
      s.scope = 0;
      s.offset = 0;
      s.confirm = false;
    }
    if (id === 'stats-scope') {
      s.scope = n;
      s.confirm = false;
      s.offset = 0;
    }
    if (id === 'stats-page') s.offset = Math.max(0, s.offset + 30 * n);
    if (id === 'stats-refresh') s.flush(true);
    if (id === 'stats-confirm') s.confirm = true;
    if (id === 'stats-cancel') s.confirm = false;
    if (id === 'stats-policy' || id === 'stats-erase') {
      const work = id === 'stats-erase' ? s.erase() : s.policy(choices[n]);
      this.show();
      const stamp = s.serial;
      work.then((ok) => {
        if (stamp !== s.serial || !document.getElementById('boardBody')) return;
        this.show();
        if (id === 'stats-erase')
          this.toast(ok ? 'Результаты удалены' : 'Сейчас нет связи. Повтори удаление позже.');
      });
      return true;
    }
    this.show();
    return true;
  }
}
