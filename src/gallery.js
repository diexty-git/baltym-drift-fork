import { icon } from './icons.js';
import { panel, tabs } from './menu.js';
import { PLACES } from './tracks.js';
import { duration } from './recorder.js';
import { CLIP_LIMIT, savePreferences } from './clip-store.js';

const dateFmt = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const fileSize = (n) => (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' МБ';
const course = (c) => (PLACES[c.track].arena && c.mode === 'pair' ? 'Колонна' : PLACES[c.track].name);
const title = (c) => course(c) + ' · ВАЗ-' + String(c.car).replace(/\D/g, '').slice(0, 5);
const button = (action, text, symbol = '') =>
  `<button class="textButton" data-action="${action}">${symbol ? icon(symbol) : ''}${text}</button>`;

export class Gallery {
  constructor(recorder, open, toast, replays) {
    this.replays = replays;
    this.rec = recorder;
    this.open = open;
    this.toast = toast;
    this.seq = 0;
    recorder.onchange = () => {
      if (this.shown) this.display();
    };
  }
  handle(id, n) {
    if (id === 'clips') {
      this.shown = true;
      this.display();
      return true;
    }
    if (!this.shown) return false;
    const r = this.rec;
    if (id === 'clip-select') this.display(n);
    else if (id === 'clip-forget') {
      if (this.forget) {
        this.replays.remove();
        this.forget = false;
        this.display();
      } else {
        this.forget = true;
        document.querySelector('[data-action=clip-forget]').textContent = 'Удалить?';
      }
    } else if (id === 'clip-remove') this.confirm(true);
    else if (id === 'clip-cancel') this.confirm(false);
    else if (id === 'clip-erase') this.erase();
    else if (id === 'clip-share') this.share();
    else if (id === 'clip-end') {
      r.end();
      this.display();
    } else if (['clip-level', 'clip-telemetry', 'clip-auto'].includes(id)) {
      if (id === 'clip-level') r.prefs.level = n;
      if (id === 'clip-telemetry') r.prefs.telemetry = !!n;
      if (id === 'clip-auto') r.prefs.auto = !r.prefs.auto;
      savePreferences(r.prefs);
      this.display(this.id);
    } else return false;
    return true;
  }
  confirm(value) {
    document.getElementById('clipConfirm').hidden = !value;
    document.getElementById('clipActions').hidden = value;
  }
  async erase() {
    try {
      await this.rec.store.remove(this.id);
      if (this.shown) this.display();
    } catch {
      this.toast('Не удалось удалить запись');
    }
  }
  async share() {
    if (!this.file) return;
    try {
      await navigator.share({ files: [this.file], title: 'Балтым Дрифт' });
    } catch (e) {
      if (e.name !== 'AbortError') this.toast('Не удалось поделиться. Скачай файл на устройство.');
    }
  }
  release() {
    ++this.seq;
    const player = document.getElementById('clipVideo');
    if (player) {
      player.pause();
      player.removeAttribute('src');
      player.load();
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = this.file = null;
  }
  close() {
    this.release();
    this.shown = false;
    this.forget = false;
  }
  async display(id) {
    this.release();
    const seq = this.seq;
    const r = this.rec;
    await Promise.all([r.store.ready, this.replays.ready]);
    const t = this.replays.latest;
    const canReplay = t && document.body.dataset.screen !== 'pause';
    if (seq !== this.seq || !this.shown) return;
    const cameras = this.replays.cameraOrder.length;
    const { auto, level, telemetry } = r.prefs;
    const list = r.store.items;
    const clip = list.find((c) => c.id === id) || list[0];
    this.id = clip?.id;
    this.open(
      'clips',
      panel(
        'Записи',
        `
  <div class="clipLayout ${clip ? '' : 'empty'}">
  ${
    clip
      ? `<section class="clipPlayer">
   <video id="clipVideo" controls playsinline preload="metadata" aria-label="Просмотр заезда"></video>
   <p>${title(clip)} · ${clip.width}×${clip.height} · ${fileSize(clip.size)}</p>
   ${clip.temporary ? '<p class="temporary">Скачай файл до закрытия игры. Видео хранится только в этой вкладке.</p>' : ''}
   <div class="clipControls" id="clipActions"><a id="clipDownload" class="textButton">${icon('download')}Скачать</a>
    <button class="textButton" hidden data-action="clip-share">${icon('share')}Поделиться</button>
    ${button('clip-remove', 'Удалить')}</div>
   <div class="clipControls" hidden id="clipConfirm"><span>Удалить ролик?</span>${button('clip-cancel', 'Отмена')}${button('clip-erase', 'Удалить')}</div>
  </section>`
      : ''
  }
  <div class="clipSide">
   ${canReplay ? `<div class="savedReplay"><button data-action="replay">${icon('play')}<span><b>Последний повтор</b><small>${course(t)} · ${duration(t.duration)} · ${cameras} ${cameras === 4 ? 'камеры' : 'камер'}</small></span></button><button data-action="clip-forget" title="Удалить повтор" aria-label="Удалить повтор">${icon('close')}</button></div>` : ''}
   <div class="line"><b>На устройстве · ${list.length} из ${CLIP_LIMIT}</b>
    ${r.active ? button('clip-end', 'Сохранить', 'stop') : r.pending ? '<small>Сохраняем…</small>' : ''}
   </div>
   ${list.length ? `<div class="clipList">${list.map((c) => `<button class="${clip === c ? 'current' : ''}" data-action="clip-select" data-value="${c.id}">${icon('film')}<span><b>${title(c)}</b><small>${dateFmt.format(c.date)} · ${c.audio ? 'со звуком' : 'без звука'}</small></span><b>${duration(c.seconds)}</b></button>`).join('')}</div>` : ''}
   ${
     r.available
       ? `<p class="helpText">Нажми ${icon('record')} на трассе или клавишу K. Ещё одно нажатие сохранит ролик. До 3 минут или 96 МБ.</p>
   <div class="line"><label>Снимать со старта</label><button class="textButton" aria-pressed="${auto}" data-action="clip-auto">${auto ? 'Вкл.' : 'Выкл.'}</button></div>
   ${tabs('clip-telemetry', ['Чистый кадр', 'Скорость и угол'], +telemetry)}
   ${tabs('clip-level', ['До 480p', 'До 720p', 'До 1080p'], level)}
   <p class="helpText">Записываются только игра и её звук. Голоса и музыка остаются за кадром. Скачай любимые заезды перед очисткой данных браузера.</p>`
       : '<p class="helpText">Браузер не поддерживает запись видео. После заезда можно смотреть повтор и менять камеры.</p>'
   }
  </div>
  </div>`,
        'clips'
      )
    );
    if (!clip) return;
    try {
      const blob = await r.store.get(this.id);
      if (seq !== this.seq) return;
      const player = document.getElementById('clipVideo');
      const dl = document.getElementById('clipDownload');
      const name =
        'Baltym-' +
        new Date(clip.date).toISOString().slice(0, 19).replace(/[:T]/g, '-') +
        (blob.type.includes('mp4') ? '.mp4' : '.webm');
      player.src = dl.href = this.url = URL.createObjectURL(blob);
      dl.download = name;
      if (typeof File !== 'undefined' && navigator.canShare && navigator.share) {
        this.file = new File([blob], name, { type: blob.type });
        if (navigator.canShare({ files: [this.file] }))
          document.querySelector('[data-action=clip-share]').hidden = false;
      }
    } catch {
      if (seq === this.seq) this.toast('Не удалось открыть запись на устройстве');
    }
  }
}
