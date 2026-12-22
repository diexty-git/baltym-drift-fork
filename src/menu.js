import { QUALITIES, SIZES, DETAIL } from './graphics.js';
import { icon, iconButton as btn, credits, stars } from './icons.js';
import { bodyShop, repairSummary } from './body-shop.js';
import { countryOptions } from './countries.js';
import { mapSVG, distance } from './map.js';
import { number, formatTime } from './math.js';
import { current, stylePrice } from './profile.js';
import { PARTS, STYLES, PAINT, vehicleSpec } from './specs.js';
import { ENGINE_SWAPS_21004, ENGINE_SWAP_COST } from './vehicle-configs.js';
import { PLAZA_SIZE } from './plaza.js';
import { TRACKS } from './tracks.js';
import { LIGHTS, LIGHT_ICONS, LAPS, themeFor } from './rules.js';

const action = (id, text, ic = 'go', cls = 'primary') =>
  `<button class="${cls} skew" data-action="${id}"><span>${text}</span>${ic ? icon(ic) : ''}</button>`;
const sound = (p) =>
  btn(p.settings.sound ? 'sound' : 'mute', 'audio', p.settings.sound ? 'Выключить звук' : 'Включить звук');
const full = () => btn(document.fullscreenElement ? 'shrink' : 'fullscreen', 'fullscreen', 'На весь экран');
const vehicleSelector = (p) => {
  const c = vehicleSpec(current(p));
  const badge = c.brand ? `${c.brand} ${c.id}` : `ВАЗ-${c.id}`;
  return `<div class="modelPicker">${btn('prev', 'prev-car', 'Предыдущая машина')}
    <button class="modelName" data-action="garage" aria-label="Открыть гараж">
      <strong>${badge}</strong><span>${c.motor} л <i></i> ${c.hp} л.с. <i></i> RWD</span>
    </button>${btn('next', 'next-car', 'Следующая машина')}
  </div>`;
};
export function home(p) {
  const t = TRACKS[p.track];
  return `<section class="home safe">
    <header class="mainTop">
      <button class="profile" data-action="profile">${icon('player')}<span>${p.name}</span>${icon('edit')}</button>
      <div class="tools">${credits(p.credits)}${btn('trophy', 'stats', 'Статистика')}${btn('music', 'music', 'Яндекс Музыка')}${sound(p)}${btn('settings', 'settings', 'Настройки')}${full()}</div>
    </header>
    <div class="menuLeft">
      <div class="brand">
        <div class="eyebrow">${icon('snow')}<b>ЗИМНЯЯ СЕРИЯ</b><i></i>УРАЛ</div>
        <h1><span>БАЛТЫМ</span><span>ДРИФТ<em><i></i><i></i><i></i></em></span></h1>
      </div>
      <div class="homeButtons">
        <button class="selectRoute skew" data-action="tracks" aria-label="Выбрать трассу и режим">
          ${mapSVG(t, 128, 100)}<span><b>${t.name}</b><small>${p.mode === 'pair' ? (p.lead ? 'Ведущий' : 'В паре') : 'Соло'} · ${icon('flag')}${p.lapLimit || '∞'} · ${LIGHTS[themeFor(t, p.daylight)]}</small></span>${icon('next')}
        </button>
        ${action('start', 'На старт')}
        <div class="actions">
          <button class="secondary skew" data-action="garage">${icon('garage')}<span>Гараж</span></button>
          <button class="secondary skew" data-action="online">${icon('users')}<span>Онлайн</span></button>
        </div>
        <button class="skew meetEntry" data-action="meet">${icon('chat')}<span>Встреча на льду</span><b>до ${PLAZA_SIZE}</b>${icon('next')}</button>
      </div>
    </div>
    <div class="homeCar">${vehicleSelector(p)}</div>
    <div class="how">
      <button data-action="how" aria-label="Как играть">${icon('help')}<span>Как играть</span></button>
      <button data-action="clips" aria-label="Записи заездов">${icon('film')}<span>Записи</span></button>
    </div>
  </section>`;
}
const panel = (title, content, cls = '', close = 'close') => `
  <div class="shade" data-backdrop="${close}"><section class="window ${cls}" role="dialog" aria-label="${title}" aria-modal="true">
    <header><h2>${title}</h2>${close ? btn('close', close, 'Закрыть') : ''}</header>${content}
  </section></div>`;
const tabs = (id, labels, sel) =>
  `<div class="tabs">${labels.map((s, i) => `<button data-action="${id}" data-value="${i}" class="${i === sel ? 'active' : ''}" aria-pressed="${i === sel}">${s}</button>`).join('')}</div>`;

export function routes(p, network = false) {
  const chosen = TRACKS[p.track];
  return panel(
    'Трассы',
    `
    <div class="modeLine">${network ? '' : tabs('mode', [icon('player') + ' Соло', icon('users') + ' В паре'], p.mode === 'pair' ? 1 : 0)}
    ${!network && p.mode === 'pair' ? '<div class="pairRoles">' + tabs('role', ['Я догоняю', 'Я веду'], p.lead ? 1 : 0) + '<span>Рядом до ×8</span></div>' : '<p class="helpText">' + (network ? 'Выбери трассу для комнаты.' : chosen.tip) + '</p>'}</div>
    <div class="routeList">${TRACKS.map((t) => {
      const rec = p.records[t.id];
      return `<button data-action="route" class="routeItem ${p.track === t.id ? 'chosen' : ''}" data-value="${t.id}">${mapSVG(t)}
        <span class="routeInfo"><b>${t.name}</b><small>${distance(t)} · ${t.grade}</small></span>
        <span class="best">${stars(rec?.stars || 0)}<small>${rec ? number(rec.score) + ' очк.' : '—'}</small></span>
        ${icon(p.track === t.id ? 'tick' : 'next')}
      </button>`;
    }).join('')}</div>
    ${network ? '' : `<button data-action="meet" class="meetLink">${icon('chat')}Большой лёд · площадка до ${PLAZA_SIZE} машин ${icon('next')}</button>`}
    <div class="raceRules">
      <div class="lapChoice" role="group" aria-label="Круги"><span>Круги</span>${tabs(
        'laps',
        LAPS.map((n) => n || '<span aria-label="Без лимита">∞</span>'),
        LAPS.indexOf(p.lapLimit)
      )}</div>
      <div class="skyChoice" role="group" aria-label="Время суток">${tabs(
        'daylight',
        LIGHTS.map((name, i) => icon(LIGHT_ICONS[i]) + name),
        themeFor(chosen, p.daylight)
      )}</div>
    </div>
    <div class="goals" aria-label="Цели за круг">${chosen.goals.map((goal, i) => '<span>' + stars(i + 1) + number(goal) + '</span>').join('')}</div>
    <div class="inlineEnd">
      <span class="routeRecord">${icon('timer')} ${p.records[p.track] ? formatTime(p.records[p.track].time) : 'Рекорд —'} </span>
      ${network ? action('online', 'В комнату') : action('start', 'На старт')}
    </div>
  `,
    'tracks'
  );
}
const stage = (n) =>
  '<span class="stage">' +
  [1, 2, 3].map((i) => '<i class="' + (n >= i ? 'full' : '') + '"></i>').join('') +
  '</span>';
const partValue = (p, index, c) => {
  if (p.key !== 'engine') return p.levels[index] + (p.unit || '');
  const spec = vehicleSpec(c);
  return `${p.levels[index]} · ${spec.hp} л.с.${spec.engine ? ` · ${spec.engine.peakTorqueNm} Н·м` : ''}`;
};
function mechanical(p) {
  const cfg = current(p);
  const swap = cfg.model === 3
    ? `<div class="part engineSwap">
        ${icon('engine')}
        <div class="desc"><b>Свап двигателя</b>
          <span>${ENGINE_SWAPS_21004[cfg.engineSwap]?.name || ENGINE_SWAPS_21004[0].name}</span>
          <small>${ENGINE_SWAPS_21004[cfg.engineSwap]?.description || ''}</small>
        </div>
        <div class="swapChoices">
          ${ENGINE_SWAPS_21004.map((engine, index) => `<button data-action="engine-swap" data-value="${index}" class="purchase ${cfg.engineSwap === index ? 'active' : ''}" ${cfg.engineSwap === index ? 'disabled' : ''}>${engine.name}${cfg.engineSwap === index ? ' · УСТАНОВЛЕН' : index === 0 ? ' · БЕСПЛАТНО' : ' · ' + credits(ENGINE_SWAP_COST)}</button>`).join('')}
        </div>
      </div>`
    : '';
  return swap + PARTS.map((part) => {
    const lv = cfg[part.key],
      cost = part.costs[lv];
    return `<div class="part">
      ${icon(part.icon)}
      <div class="desc"><b>${part.title} ${stage(lv)}</b>
        <span>${partValue(part, lv, cfg)}${lv < 3 ? ' → ' + partValue(part, lv + 1, cfg) : ''}</span>
        <small>${part.desc}</small></div>
      <button data-action="upgrade" data-value="${part.key}" class="purchase ${cost > p.credits ? 'need' : ''}" ${lv === 3 ? 'disabled' : ''}>
        ${cost === undefined ? 'МАКС.' : credits(cost)}
      </button></div>`;
  }).join('');
}
function visuals(p, preview) {
  const cfg = current(p);
  return `<div class="paints">
    <div class="paintLabel"><b>Кузов</b><span>${PAINT[cfg.paint][0]}</span>
      <label>№ <input id="number" type="text" inputmode="numeric" maxlength="2" value="${cfg.number}" aria-label="Номер машины"></label>
    </div>
    <div class="swatches">${PAINT.map(([label, color], i) => `<button data-action="paint" data-value="${i}" aria-label="${label}" aria-pressed="${cfg.paint === i}" style="--paint:#${color.toString(16).padStart(6, '0')}">${cfg.paint === i ? icon('tick') : ''}</button>`).join('')}</div>
  </div>
  ${STYLES.map((part) => {
    const key = part.key,
      v = preview?.key === key ? preview.value : cfg[key],
      price = stylePrice(p, key, v);
    return `<div class="styleLine">
       <b>${part.title}</b>
       ${price ? `<button data-action="apply-style" class="purchase">${credits(price)}</button>` : ''}
       <div class="selectPart">
        <button data-action="style-previous" data-value="${key}" aria-label="${part.title} назад">${icon('prev')}</button>
        <span>${part.levels[v]}</span>
        <button data-action="style-next" data-value="${key}" aria-label="${part.title} дальше">${icon('next')}</button>
       </div></div>`;
  }).join('')}`;
}
export function garage(p, style, preview, selected) {
  const c = vehicleSpec(current(p));
  const fix = style === 'repair';
  return `<section class="garage safe">
    <div class="garageTop"><button data-action="home" class="backBtn">${icon('back')} Меню</button><button class="backBtn inspectBtn" data-action="inspect">${icon('orbit')}Осмотр</button>${credits(p.credits)}</div>
    <div class="garageCar">${vehicleSelector(p)}<span class="subtle">${icon('orbit')} Потяни, чтобы осмотреть</span></div>
    <div class="garagePanel">
      <div class="garageHeader"><h2>Гараж</h2><span>${c.mass} кг · ${c.lock}°</span></div>
      ${tabs('category', ['Тюнинг', 'Вид', 'Кузов' + (p.dents[p.model] ? ' <i class="dentDot"></i>' : '')], fix ? 2 : style ? 1 : 0)}
      <div class="garageParts">${fix ? bodyShop(p, selected) : style ? visuals(p, preview) : mechanical(p)}</div>
      <p class="garageFoot" ${fix ? 'hidden' : ''}>${preview ? 'Примерка. Нажми на цену для покупки.' : style ? 'Бесплатные детали ставятся сразу.' : 'Нажми на цену, чтобы установить деталь.'}</p>
      ${action('start', 'На старт')}
    </div>
  </section>`;
}

export function help() {
  return panel(
    'Как играть',
    `
  <div class="manual">
    <div>${icon('steer')}<p><b>Руль и педали</b>На 40–55 км/ч зажми поворот и газ. Потяни палец вниз по педали, чтобы уменьшить тягу. Коротко дёрни ручник для входа в занос или удержания угла.</p></div>
    <div>${icon('hand')}<p><b>Перекладка по инерции</b>Набери угол 25–35°. Отпусти руль, газ держи. Кузов качнётся в другую сторону. Для большего угла коротко нажми встречную стрелку.</p></div>
    <div>${icon('trophy')}<p><b>Очки</b>Нужны скорость от 17 км/ч и угол от 9°. Связывай дуги и проходи у жёлтых вешек. Касание вала или разворот обрывает серию.</p></div>
    <div>${icon('users')}<p><b>Парный дрифт</b>Скользите в одну сторону с зазором до 1,75 м. Через 4 с зазор до 75 см даёт ×8. Лёгкое касание и быстрая перекладка сохраняют серию.</p></div>
    <div>${icon('flag')}<p><b>Свободный заезд</b>Выбери ∞ в разделе «Трассы». Награды сохраняются каждый круг. В паузе можно завершить заезд и забрать очки текущего круга.</p></div>
    <div>${icon('chat')}<p><b>Встреча на льду</b>До 20 машин на одной площадке. Нажми на карту или L, чтобы найти друга. Чат открывается кнопкой T, микрофон включается на V. R вернёт машину на стоянку. O открывает обзор.</p></div>
    <div>${icon('gamepad')}<p><b>Геймпад</b>Подключи его к устройству и нажми любую кнопку. Левый стик — руль, RT и LT — педали, A — ручник. В настройках можно назначить свои кнопки.</p></div>
    <div>${icon('wiper')}<p><b>Вид из салона</b>Выбери его кнопкой камеры или в настройках. Веди пальцем по стеклу, чтобы осмотреться. Q и E — взгляд в сторону. Кнопка щёток, B или RB — взмах дворников.</p></div>
    <div>${icon('film')}<p><b>Запись заезда</b>Нажми красный круг или K для старта и остановки. Видео можно скачать в разделе «Записи».</p></div>
    <div>${icon('mic')}<p><b>Голос в комнате</b>Нажми микрофон или V, разреши доступ. Нажми повторно для отключения. После сворачивания игры включи заново.</p></div>
    <div>${icon('reset')}<p><b>Если застрял</b>Удерживай тормоз до включения заднего хода или нажми возврат. Возврат прибавляет 2 секунды.</p></div>
  </div>
  <p class="keysText">WASD или стрелки · Пробел — ручник · C — камера · R — возврат · Esc — пауза · F — полный экран</p>
  ${action('practice', 'Попробовать перекладку', 'play')}`,
    'help'
  );
}
export function profile(p, policy, first = false, code = '') {
  const field = first && p.name === 'Пилот' ? '' : p.name;
  const join = code ? 'Войти в комнату' : 'Продолжить';
  const options = [
    ['alias', 'С позывным'],
    ['name', 'С моим ником'],
    ['off', 'Только на устройстве'],
  ];
  const form = `<form id="pilotForm" class="pilotForm">
    <div class="pilotFields">
      <label>Твой ник<input id="nickname" type="text" aria-label="Твой ник" placeholder="Север" required maxlength="14" autocapitalize="off" spellcheck="false" autocomplete="off" value="${field}" enterkeyhint="next"></label>
      <label>Страна<select id="pilotCountry" aria-label="Страна" required>${countryOptions(p.country, first)}</select></label>
    </div>
    <label class="pilotShare">Общий зачёт<select id="pilotPublish" aria-label="Общий зачёт">${options.map(([v, label]) => '<option value="' + v + '"' + (policy === v ? ' selected' : '') + '>' + label + '</option>').join('')}</select></label>
    <p id="pilotHint" class="helpText">${profileHint(policy)}</p>
    ${first ? '' : '<div class="line"><span>Кругов пройдено</span><b>' + number(p.laps) + '</b></div>'}
    <button class="primary skew" type="submit"><span>${first ? join : 'Сохранить'}</span>${icon(first ? 'go' : 'tick')}</button>
  </form>`;
  if (!first) return panel('Профиль пилота', form, 'pilotEdit');
  return `<div class="shade firstVisit"><section class="window welcome" role="dialog" aria-modal="true" aria-label="Профиль пилота">
    <div class="pilotBrand">${icon(code ? 'users' : 'snow')} ${code ? 'ПРИГЛАШЕНИЕ' : 'БАЛТЫМ ДРИФТ'}</div>
    <h2>${code ? 'Комната ' + code : 'Профиль пилота'}</h2>${form}
  </section></div>`;
}
export function profileHint(policy) {
  if (policy === 'off')
    return 'Ник виден участникам комнаты. Профиль и новые результаты сохранятся только на этом устройстве.';
  return (
    'В комнате виден твой ник. В рейтинг отправим ' +
    (policy === 'name' ? 'ник' : 'случайный позывной') +
    ' и результаты. Страна видна только в общей сводке.'
  );
}
const qualityNames = ['Авто', 'Низкая', 'Средняя', 'Высокая'];
const qualityTabs = (s) => tabs('quality', qualityNames, QUALITIES.indexOf(s.quality));

export function graphics(p, world, fps = 0) {
  const s = p.settings,
    video = s.video;
  const row = (label, key, items, index) =>
    `<div class="videoRow" role="group" aria-label="${label}"><label>${label}</label>${tabs(key, items, index)}</div>`;
  const detail = (title, key, levels) => row(title, 'video-' + key, ['Авто', ...levels], video[key] + 1);
  const standard = s.quality === 'auto' && !video.resolution && DETAIL.every((k) => video[k] === -1);
  const size = world?.renderer?.domElement;
  const feedback = world?.lite ? 'Вид сверху' : size ? size.width + ' × ' + size.height : '';
  const title = world?.lite ? 'Лёгкий режим' : qualityNames[world?.performance + 1] + ' графика';
  return panel(
    'Графика',
    `
    <div class="videoStatus">${icon('layers')}<strong id="videoPreset">${title}</strong><span id="videoBuffer">${feedback}</span>${fps > 0 ? '<b>' + fps + ' FPS</b>' : ''}</div>
    ${world?.lite ? '<p class="helpText">Сейчас используется вид сверху. Параметры 3D сохранятся для следующего запуска с WebGL.</p>' : ''}
    <div class="videoGrid">
      <div class="videoRow" role="group" aria-label="Профиль"><label>Профиль</label>${qualityTabs(s)}</div>
      ${row(
        'Разрешение',
        'video-resolution',
        SIZES.map((v) => (v ? v + 'p' : 'Авто')),
        SIZES.indexOf(video.resolution)
      )}
      ${detail('Отражения на льду', 'reflection', ['Блики', 'Средние', 'Полные'])}
      ${detail('Тени', 'shadow', ['Мягкие', 'Обычные', 'Чёткие'])}
      ${detail('Снег и шлейфы', 'snow', ['Мало', 'Средне', 'Много'])}
      ${detail('Детали машин вблизи', 'cars', ['Минимум', 'Средне', 'Макс.'])}
    </div>
    <p class="helpText videoHint">${s.quality === 'auto' ? 'Авто снижает разрешение и эффекты под нагрузкой.' : 'Для плавной игры в паре попробуй 540p и блики на льду.'} Смена профиля сбросит ручные настройки.</p>
    <div class="videoFooter">
      <button type="button" class="videoToggle" data-action="video-fps" aria-pressed="${video.fps}"><span>${icon('tick')}</span>Показывать FPS</button>
      <button type="button" class="videoReset" data-action="video-defaults" ${standard ? 'disabled' : ''}>${icon('reset')}Сбросить</button>
      <div class="videoDone">${world?.lite && world.show ? action('video-3d', 'Открыть 3D', 'layers', 'secondary') : ''}${action('close', 'Готово', 'tick')}</div>
    </div>
  `,
    'graphics'
  );
}
export function settings(p) {
  const s = p.settings;
  return panel(
    'Настройки',
    `
    <div class="options">
      <button type="button" class="wideTool" data-action="cabin">${icon('steer')}Салон<small>Вид и свет</small>${icon('next')}</button>
      <button type="button" class="wideTool" data-action="controller">${icon('gamepad')}Геймпад<small id="padSummary">${s.pad.on ? 'Кнопки и стики' : 'Выключен'}</small>${icon('next')}</button>
      <div><label>Управление</label>${tabs('steering', ['Кнопки', 'Ползунок'], s.controls === 'keys' ? 0 : 1)}</div>
      <div><label>Помощники</label>${tabs('assist', ['Сам', 'Спорт', 'Помощь'], s.assist)}</div>
      <p class="helpText">${['Руль полностью в твоих руках. Начни с коротких нажатий.', 'Мягкое контрруление. Темп и дистанцию выбираешь сам.', 'Контрруление и плавное торможение перед крутыми поворотами и при сближении в паре.'][s.assist]}</p>
      <div class="pictureRow"><button type="button" data-action="graphics"><b>Графика</b><small>Настроить ${icon('tune')}</small></button>${qualityTabs(s)}</div>
      <div class="line"><label for="volume">Громкость</label><input id="volume" type="range" min="0" max="100" value="${s.volume}">${sound(p)}</div>
      ${navigator.vibrate ? `<div class="line"><span>Вибрация</span><button data-action="vibration" class="textButton">${s.vibration ? 'Вкл.' : 'Выкл.'}</button></div>` : ''}
      ${action('close', 'Готово', 'tick')}
    </div>`,
    'settings mainSettings'
  );
}
export function cabinSettings(p, view) {
  const s = p.settings;
  const toggle = (id, title) =>
    `<div class="line"><span>${title}</span><button class="textButton" data-action="cab-${id}" aria-pressed="${s[id]}">${s[id] ? 'Вкл.' : 'Выкл.'}</button></div>`;
  return panel(
    'Салон',
    `
   <div class="options">
    <div><label>Камера</label>${tabs('cab-camera', ['Сзади', 'Сверху', 'Капот', 'Салон'], view ?? s.camera)}</div>
    <div><label>Посадка</label>${tabs('cab-seat', ['Ближе', 'Стандарт', 'Дальше'], s.seat)}</div>
    <div class="glowSelect"><label>Подсветка приборов</label>${tabs('cab-tint', ['Янтарь', 'Лёд', 'Мята'], s.tint)}</div>
    ${toggle('hands', 'Руки пилота')}${toggle('wipers', 'Автодворники')}${toggle('motion', 'Покачивание головы')}
   </div>
   <p class="helpText">Проведи пальцем по стеклу или нажми Q и E, чтобы посмотреть в сторону. Для одного взмаха нажми на щётки, B или RB.</p>
   ${action('cab-start', 'Сесть за руль', 'steer')}
 `,
    'settings cabinOptions'
  );
}
export function lessonResult(run) {
  const title = run.success ? 'Перекладка!' : 'Ещё попытка';
  const tip = run.success
    ? run.countered
      ? 'Ты помог рулём. Попробуй ещё раз и после первого заноса оставь только газ.'
      : 'Машину переложило по инерции. Чтобы увеличить угол, коротко нажми влево, когда отпускаешь правую стрелку.'
    : run.onEdge
      ? 'Раньше отпусти руль. Не жди, пока машина окажется у сугроба.'
      : run.lifted
        ? 'Оставь газ нажатым. Сброс газа гасит перекладку.'
        : run.entry < 22
          ? 'Дольше держи газ и вправо. Для перекладки нужен угол хотя бы 25°.'
          : 'На 26° отпусти поворот и держи только газ.';
  return panel(
    title,
    `
   <div class="lessonStats"><div><small>Вход вправо</small><b>${Math.round(run.entry)}°</b></div>${icon('go')}<div><small>Выход влево</small><b>${Math.round(run.exit)}°</b></div></div>
   <p class="helpText">${tip}</p>
   <div class="buttonStack">
    ${action('practice', 'Ещё раз', 'reset')}
    ${run.hasReplay || run.hasClip ? `<div class="actions">${run.hasReplay ? action('replay', 'Повтор', 'play', 'secondary') : ''}${action('clips', 'Записи', 'film', 'secondary')}</div>` : ''}
    ${action('practice-pair', 'В паре', 'users', 'secondary')}
    ${action('home', 'В меню', 'home', 'secondary')}
   </div>`,
    'short lessonResult'
  );
}
export function paused(run, world, fps = 0) {
  const detail = world?.lite ? '2D' : ['Низкая', 'Средняя', 'Высокая'][world?.performance];
  const automatic = world?.quality === 'auto' && !world.lite ? 'Авто · ' : '';
  const pace =
    detail && fps > 0
      ? '<br><span class="frameRate">Графика · ' + automatic + detail + ' · <b>' + fps + ' FPS</b></span>'
      : '';
  return panel(
    'Пауза',
    `<p class="helpText">${run.mode === 'practice' ? 'Тренировка · Помощь' : (run.convoy ? 'Колонна' : run.track.name) + ' · ' + formatTime(run.track.arena ? run.drivingTime : run.time) + ' · ' + number(run.total) + ' очк.'}${pace}</p>
    <div class="buttonStack">
    ${action('resume', 'Продолжить', 'play')}
    ${run.mode !== 'practice' && run.lapLimit !== 1 ? action('finish', 'Завершить заезд', 'flag', 'secondary') : ''}
    ${action('restart', run.practice66 ? 'С того же момента' : 'Заново', 'reset', 'secondary')}
    ${run.practice66 ? action('preview-66', 'Выбрать другой момент', 'film', 'secondary') : ''}
    <div class="actions">${action('settings', 'Настройки', 'settings', 'secondary')}${action('music', 'Музыка', 'music', 'secondary')}</div>
    <div class="actions">${action('clips', 'Записи', 'film', 'secondary')}${action('home', 'В меню', 'home', 'secondary')}</div></div>`,
    'short',
    'resume'
  );
}

export function results(run, p, gain, online = false) {
  if (run.practice66)
    return panel(
      'Тренировка №66',
      `<div class="finishScore"><h3>${number(run.total)} <small>очк.</small></h3>
      <p>${run.track.name} · ${formatTime(run.time)}</p></div>
      <div class="stats">
        <div><small>Макс. угол</small><b>${Math.round(run.maxAngle)}°</b></div>
        <div><small>В заносе</small><b>${run.driftTime.toFixed(1)} с</b></div>
        <div><small>Кругов</small><b>${run.completed}</b></div>
      </div>
      <p class="helpText">Тренировка не меняет рекорды и баланс в гараже.</p>
      <div class="buttonStack">
        ${action('restart', 'С того же момента', 'reset')}
        ${action('preview-66', 'Выбрать другой момент', 'film', 'secondary')}
        ${action('home', 'В меню', 'home', 'secondary')}
      </div>`,
      'result',
      'home'
    );
  return panel(
    run.newBest ? 'Новый рекорд' : run.stopEarly ? 'Итоги заезда' : 'Финиш',
    `
    <div class="finishScore">${run.track.arena ? '' : stars(run.stars)}
    <h3>${number(run.total)} <small>очк.</small></h3>
    <p>${run.convoy ? 'Колонна' : run.track.name} · ${!run.track.arena && run.lapLimit !== 1 ? 'Кругов ' + run.completed + ' · ' : ''}${formatTime(run.track.arena ? run.drivingTime : run.time)}</p></div>
    <div class="stats">
      <div><small>Макс. угол</small><b>${Math.round(run.maxAngle)}°</b></div>
      <div><small>В заносе</small><b>${run.driftTime.toFixed(1)} с</b></div>
      <div><small>${run.track.arena ? 'Пробег' : run.mode === 'solo' ? 'Клиппинг' : 'В паре'}</small><b>${run.track.arena ? (run.metres / 1000).toFixed(2) + ' км' : run.mode === 'solo' ? run.clipCount + ' / ' + run.track.clips.length * (run.completed + (run.stopEarly ? 1 : 0)) : run.pairTime.toFixed(1) + ' с'}</b></div>
    </div>
    ${run.mode !== 'solo' ? '<p class="helpText">Лучшая серия рядом · ' + run.closeBest.toFixed(1) + ' с &nbsp; Пик ×' + run.bestBoost.toFixed(1) + '</p>' : ''}
    ${run.lapLimit !== 1 && run.completed ? '<p class="helpText">Лучший круг · ' + formatTime(run.bestLapTime) + ' &nbsp; Рекорд заезда · ' + number(run.bestLapScore) + '</p>' : run.stars < 3 && !run.stopEarly ? '<p class="helpText">До следующей звезды ещё ' + number(run.track.goals[run.stars] - run.total) + ' очк.</p>' : ''}
    <div class="line"><span>Награда</span><b>+ ${credits(gain)}</b></div>
    ${repairSummary(p, online)}
    <div class="buttonStack">${online ? action('lobby', 'В комнату', 'users') : action('restart', run.lapLimit === 1 ? 'Ещё круг' : 'Ещё заезд', 'reset')}
    ${run.hasReplay || run.hasClip ? `<div class="actions">${run.hasReplay ? action('replay', 'Повтор', 'play', 'secondary') : ''}${action('clips', 'Записи', 'film', 'secondary')}</div>` : ''}
    <div class="actions">${online ? '' : action('garage', 'Гараж', 'garage', 'secondary')}${action('home', 'В меню', 'home', 'secondary')}</div>
    </div>`,
    'result',
    online ? 'lobby' : 'home'
  );
}
export { panel, action, tabs };
