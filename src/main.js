import './main.css';
import './panels.css';
import './hud.css';
import { World, CAMERAS } from './world.js';
import {
  readProfile,
  saveProfile,
  nickname,
  current,
  reward,
  upgrade,
  buyStyle,
  stylePrice,
} from './profile.js';
import { STYLES, CARS } from './specs.js';
import { TRACKS } from './tracks.js';
import { LAPS, themeFor } from './rules.js';
import { STEP } from './physics.js';
import { Run, Coach } from './session.js';
import { Lesson } from './lesson.js';
import { Controls } from './controls.js';
import { Hud } from './hud.js';
import { MotorAudio } from './audio.js';
import * as menu from './menu.js';
import { clamp, mod } from './math.js';
import { advancePose } from './netcode.js';
import { Multiplayer, inviteCode } from './multiplayer.js';

const $ = (id) => document.getElementById(id);
const ui = $('ui'),
  overlay = $('overlay'),
  canvas = $('lake'),
  pad = $('controls'),
  loading = $('loading');
const p = readProfile();
const hud = new Hud($('hud')),
  sound = new MotorAudio(p.settings);
const controls = new Controls(pad, p.settings, dispatch, () => sound.unlock());
let screen = 'boot',
  popup = '',
  world,
  run = null,
  coach,
  style = false,
  preview = null;
let lastTime = 0,
  accumulator = 0,
  netStart = 0,
  noticeTimer = 0,
  hapticTimer = 0,
  worldDirty = false;
let mutedByBlur = false;
const network = new Multiplayer({
  p,
  overlay,
  toast,
  save,
  drawSetup,
  openDialog,
  leaveRace: () => {
    run = null;
    netStart = 0;
    changeScreen('home');
    world.clearRivals();
    drawSetup();
  },
  startRace: (id, slot, when) => start('online', id, slot, when),
  home: () => switchMenu('home'),
  introduce: (id, cfg) => world.introduce(id, cfg),
  remove: (id) => world.remove(id),
  isRacing: () => screen === 'drive',
  isLobby: () => popup === 'lobby',
});
function save() {
  if (!saveProfile(p)) toast('Браузер не разрешил сохранить прогресс');
}
function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => t.classList.remove('on'), 2450);
}
function vibrate(ms) {
  if (p.settings.vibration && navigator.vibrate && performance.now() > hapticTimer) {
    try {
      navigator.vibrate(ms);
    } catch {}
    hapticTimer = performance.now() + 300;
  }
}
function changeScreen(next) {
  $('toast').classList.remove('on');
  screen = next;
  document.body.dataset.screen = screen;
  const driving = next === 'drive';
  pad.hidden = !driving;
  controls.enable(driving);
  if (!driving) {
    hud.hide();
    sound.mute();
  }
  worldDirty = true;
}
function openDialog(kind, html) {
  const reflow = kind && popup === kind;
  const scroll = reflow ? overlay.querySelector('.window')?.scrollTop : 0;
  popup = kind;
  ui.inert = !!kind;
  hud.root.inert = !!kind;
  pad.inert = !!kind;
  if (screen === 'drive' && controls.active === !!kind) controls.enable(!kind);
  overlay.innerHTML = html || '';
  const panel = overlay.querySelector('.window');
  if (reflow && panel) {
    panel.style.animation = 'none';
    panel.scrollTop = scroll || 0;
  }
}
function showLocation() {
  const t = TRACKS[p.track];
  world.setLocation(t, true, themeFor(t, p.daylight));
}
function drawSetup() {
  showLocation();
  ui.innerHTML = screen === 'garage' ? menu.garage(p, style, preview) : menu.home(p);
  world.setCar({ ...current(p), ...(preview ? { [preview.key]: preview.value } : {}) });
  worldDirty = true;
}
function switchMenu(dest = 'home') {
  if (network.active) network.leave();
  network.clearHash();
  if (location.hash === '#practice' || location.hash === '#night')
    history.replaceState(null, '', location.pathname + location.search);
  preview = null;
  style = false;
  run = null;
  coach = null;
  netStart = 0;
  changeScreen(dest);
  openDialog('', '');
  world.clearRivals();
  drawSetup();
}
function dialog(kind) {
  if (kind === 'tracks') openDialog(kind, menu.routes(p, network.configuring));
  else if (kind === 'profile') openDialog(kind, menu.profile(p));
  else if (kind === 'settings') openDialog(kind, menu.settings(p));
  else if (kind === 'how') openDialog(kind, menu.help());
  else if (kind === 'pause') openDialog(kind, menu.paused(run));
}
function closeDialog() {
  if (popup === 'pause') return resume();
  if (popup === 'exit') return network.resume();
  if (popup === 'tracks' && network.configuring) return network.open();
  if (popup === 'online' || popup === 'lobby') return network.cancel();
  if (screen === 'pause') return dialog('pause');
  if (screen === 'result') return switchMenu();
  openDialog('', '');
  drawSetup();
}
function startLinkedSession() {
  if (screen !== 'home' || popup || network.active) return;
  if (location.hash === '#practice') start('practice', 1);
  else if (location.hash === '#night') start('pair', 0, 0, 0, { lead: false, lapLimit: 0, daylight: 3 });
}
function start(
  mode = p.mode,
  id = p.track,
  slot = 0,
  startAt = 0,
  course = mode === 'online' ? network.rules : p
) {
  const track = TRACKS[id];
  run =
    mode === 'practice'
      ? new Lesson(track, current(p))
      : new Run(track, current(p), slot, mode, course.lead, course.lapLimit);
  accumulator = 0;
  netStart = startAt;
  ui.replaceChildren();
  openDialog('', '');
  changeScreen('drive');
  world.setLocation(track, false, themeFor(track, course.daylight));
  world.setCar(current(p));
  world.clearRivals();
  world.first = true;
  world.traces.clear();
  world.route.userData.snow.clear();
  world.spray.reset();
  coach = mode === 'pair' ? new Coach(track, 1.15, current(p), run.lead) : null;
  if (coach) {
    if (run.lead) coach.reset(-17);
    world.introduce('coach', {
      model: 1,
      number: 96,
      paint: p.garage[p.model].paint === 2 ? 4 : 2,
      lights: 2,
      wheels: 0,
      vinyl: 1,
    });
  }
  if (mode === 'online') network.prepare();
  hud.start(run);
  lastTime = performance.now();
  if (navigator.userActivation?.hasBeenActive !== false) sound.unlock();
}
function recover() {
  if (run?.mode === 'practice') return start('practice', 1);
  if (!run?.started || run.done || netStart > performance.now()) return;
  run.recover(run.mode === 'online' ? network.opponents(performance.now()) : []);
  world.first = true;
  if (coach) coach.reset(run.distance + (run.lead ? -6 : 6), 3);
  controls.reset();
  vibrate(36);
}
function pause() {
  if (screen !== 'drive' || run.mode === 'online') return;
  changeScreen('pause');
  dialog('pause');
}
function resume() {
  if (screen !== 'pause') return;
  changeScreen('drive');
  openDialog('', '');
  hud.root.hidden = false;
  lastTime = performance.now();
  sound.unlock();
}
function finish() {
  changeScreen('result');
  if (run.mode === 'practice') return openDialog('result', menu.lessonResult(run));
  reward(p, run);
  save();
  sound.ping(551, 3);
  vibrate([27, 40, 38]);
  openDialog('result', menu.results(run, p, run.reward, run.mode === 'online'));
  if (run.mode === 'online') network.finish(run);
}
function refreshGarage() {
  const y = ui.querySelector('.garagePanel')?.scrollTop;
  drawSetup();
  const panel = ui.querySelector('.garagePanel');
  if (panel && y) panel.scrollTop = y;
}
function changeCar(n) {
  p.model = mod(p.model + n, CARS.length);
  preview = null;
  save();
  refreshGarage();
}
function chooseStyle(key, step) {
  const prev = preview?.key === key ? preview.value : current(p)[key];
  const i = mod(prev + step, STYLES.find((part) => part.key === key).levels.length);
  if (stylePrice(p, key, i) === 0) {
    buyStyle(p, key, i);
    save();
    preview = null;
  } else preview = { key, value: i };
  refreshGarage();
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else if (document.documentElement.webkitRequestFullscreen)
      document.documentElement.webkitRequestFullscreen();
    else toast('Открой игру с домашнего экрана, чтобы скрыть панель браузера');
  } catch {
    toast('Полный экран недоступен в этом браузере');
  }
}
function dispatch(id, value) {
  if (screen === 'boot') return;
  const n = Number(value);
  if (id === 'escape') {
    if (popup === 'lobby') return switchMenu();
    if (popup) return closeDialog();
    if (screen === 'drive') return run.mode === 'online' ? network.exitPrompt() : pause();
    if (screen === 'garage') return switchMenu();
    return;
  }
  if (id === 'audio') {
    p.settings.sound = !p.settings.sound;
    save();
    if (p.settings.sound) {
      sound.unlock();
      sound.ping();
    } else sound.mute();
    if (popup === 'settings') dialog('settings');
    else if (screen === 'home') drawSetup();
    return;
  }
  if (id === 'fullscreen') return fullscreen();
  if (id === 'close') return closeDialog();
  if (id === 'resume') return resume();
  if (id === 'home' || id === 'garage') return switchMenu(id);
  if (
    id === 'finish' &&
    run &&
    !run.done &&
    run.mode !== 'practice' &&
    (popup === 'pause' || popup === 'exit')
  ) {
    run.finishSession();
    return finish();
  }
  if (id === 'pause') {
    if (popup === 'exit') return network.resume();
    if (screen === 'pause') resume();
    else if (run?.mode === 'online') network.exitPrompt();
    else pause();
    return;
  }
  if (id === 'camera' || id === 'recover') {
    if (screen !== 'drive' || popup) return;
    if (id === 'recover') recover();
    else {
      p.settings.camera = (p.settings.camera + 1) % CAMERAS.length;
      save();
      toast(CAMERAS[p.settings.camera]);
    }
    return;
  }
  if (network.handle(id, value)) return;
  if (id === 'pick-online') return dialog('tracks');
  if (id === 'practice' || (id === 'restart' && run?.mode === 'practice')) return start('practice', 1);
  if (id === 'practice-pair') {
    p.mode = 'pair';
    switchMenu();
    return dialog('tracks');
  }
  if (id === 'restart' && run && run.mode !== 'online')
    return start(run.mode, run.track.id, 0, 0, {
      lead: run.lead,
      lapLimit: run.lapLimit,
      daylight: world.theme,
    });
  if (id === 'start') return start();
  if (id === 'prev-car' || id === 'next-car') return changeCar(id === 'prev-car' ? -1 : 1);
  if (['how', 'profile', 'tracks', 'settings'].includes(id)) return dialog(id);
  if (id === 'mode') {
    p.mode = n ? 'pair' : 'solo';
    save();
    return dialog('tracks');
  }
  if (id === 'role') {
    p.lead = n === 1;
    save();
    return dialog('tracks');
  }
  if (id === 'laps' || id === 'daylight') {
    if (id === 'laps') p.lapLimit = LAPS[n];
    else p.daylight = n;
    save();
    return dialog('tracks');
  }
  if (id === 'route') {
    p.track = n;
    save();
    return dialog('tracks');
  }
  if (id === 'category') {
    style = n === 1;
    preview = null;
    refreshGarage();
    return;
  }
  if (id === 'paint') {
    current(p).paint = n;
    save();
    refreshGarage();
    return;
  }
  if (id === 'upgrade') {
    if (upgrade(p, value)) {
      save();
      sound.ping(510, 2);
      toast('Улучшение установлено');
      refreshGarage();
    } else toast('Не хватает кредитов. Заверши ещё круг');
    return;
  }
  if (id === 'style-next' || id === 'style-previous') return chooseStyle(value, id === 'style-next' ? 1 : -1);
  if (id === 'apply-style' && preview) {
    if (buyStyle(p, preview.key, preview.value)) {
      save();
      sound.ping(510, 2);
      preview = null;
      refreshGarage();
    } else toast('Не хватает кредитов');
    return;
  }
  if (id === 'assist') p.settings.assist = n;
  else if (id === 'steering') p.settings.controls = n ? 'slider' : 'keys';
  else if (id === 'quality') {
    p.settings.quality = ['auto', 'low', 'medium', 'high'][n];
    world.setQuality(p.settings.quality);
  } else if (id === 'vibration') {
    p.settings.vibration = !p.settings.vibration;
    vibrate(32);
  } else return;
  save();
  controls.render();
  dialog('settings');
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (btn && !btn.disabled) {
    if (btn.dataset.action !== 'audio') {
      sound.unlock();
      sound.ping(660);
    }
    dispatch(btn.dataset.action, btn.dataset.value);
  } else if (e.target.dataset.backdrop) dispatch(e.target.dataset.backdrop);
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'pilotForm') {
    p.name = nickname($('nickname').value);
    save();
    closeDialog();
  } else network.submit(e.target.id);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'volume') {
    p.settings.volume = +e.target.value;
    save();
    sound.ping(510);
  }
  if (e.target.id === 'number') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2);
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'number') {
    const cfg = current(p);
    cfg.number = clamp(parseInt(e.target.value) || cfg.number, 1, 99);
    e.target.value = cfg.number;
    save();
    world.setCar({ ...cfg, ...(preview ? { [preview.key]: preview.value } : {}) });
  }
});
let drag = null;
canvas.addEventListener('pointerdown', (e) => {
  if (popup || !['home', 'garage'].includes(screen)) return;
  drag = { x: e.clientX, id: e.pointerId, a: world.orbitTarget };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== drag?.id) return;
  world.dragged = true;
  world.orbitTarget = drag.a + ((e.clientX - drag.x) / Math.min(innerHeight, innerWidth)) * 4.6;
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
  canvas.addEventListener(name, () => {
    drag = null;
  });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    controls.reset();
    sound.mute();
    pause();
  }
  lastTime = performance.now();
});
window.addEventListener('blur', () => {
  mutedByBlur = true;
  sound.mute();
});
window.addEventListener('focus', () => {
  mutedByBlur = false;
  lastTime = performance.now();
});
window.addEventListener('resize', () => {
  worldDirty = true;
  controls.reset();
});
document.addEventListener('fullscreenchange', () => {
  if (screen === 'home' && !popup) drawSetup();
});
window.addEventListener('pagehide', () => {
  network.leave();
  sound.mute();
});
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  pause();
  toast('Восстанавливаем графику…');
});
canvas.addEventListener('webglcontextrestored', () => {
  worldDirty = true;
  world.first = true;
  toast('Графика восстановлена');
});

function tick(dt, now) {
  const online = run.mode === 'online';
  const wait = Math.max(0, (netStart - now) / 1000);
  if (!wait) accumulator += dt;
  let others = online ? network.opponents(now - 1000 * accumulator) : [];
  if (coach) {
    coach.car.id = 'coach';
    others = [coach.car];
  }
  while (accumulator >= STEP && !run.done) {
    if (coach && (run.started || controls.value.gas > 0)) {
      coach.tandem(run);
    }
    if (online) {
      run.started = true;
      for (const other of others) advancePose(other, STEP);
    }
    run.step(controls.value, p.settings.assist, others);
    accumulator -= STEP;
  }
  if (!run.done && run.mode !== 'practice' && run.completed > (run.paidLaps || 0)) {
    reward(p, run);
    save();
  }
  if (online) network.publish(run, now);
  if (run.car.impact > 0.48) vibrate(42);
  else if (run.car.nudge > 0.36) vibrate(14);
  world.render(dt, run.car, others, p.settings.camera);
  hud.update(run, others, world, wait, online ? network.ranking(run) : []);
  sound.update(run.car, !mutedByBlur && !document.hidden);
  if (run.done) finish();
}
function frame(now) {
  const raw = (now - lastTime) / 1000;
  const menuMode = screen === 'home' || screen === 'garage';
  if (menuMode && !worldDirty && !drag && raw < 0.031) {
    requestAnimationFrame(frame);
    return;
  }
  lastTime = now;
  const dt = clamp(raw, 0, 0.1);
  if (!document.hidden) {
    if (screen === 'drive') {
      tick(dt, now);
      world.adapt(raw);
    } else if (menuMode) world.render(dt, undefined, [], 0, screen === 'garage');
    else if (worldDirty) world.render(0, run.car, coach ? [coach.car] : [], p.settings.camera);
    worldDirty = false;
  }
  requestAnimationFrame(frame);
}
async function boot() {
  world = new World(canvas, p.settings.quality);
  const fonts = Promise.allSettled([
    ...['66', 'БАЛТЫМ'].map((str) => document.fonts.load('100px "Russo One"', str)),
    document.fonts.load('650 18px "Golos Text Variable"', 'Первый лёд'),
  ]);
  await Promise.all([
    world.init(),
    Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1700))]),
  ]);
  const code = inviteCode();
  changeScreen('home');
  drawSetup();
  world.render(0);
  loading.hidden = true;
  if (code) network.open(code);
  else startLinkedSession();
  window.addEventListener('hashchange', startLinkedSession);
  requestAnimationFrame(frame);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker
      .register(import.meta.env.BASE_URL + 'sw.js', { scope: './', updateViaCache: 'none' })
      .catch(() => {
        toast('Игру не удалось сохранить для запуска без сети');
      });
  }
  if (import.meta.env.DEV)
    window.baltym = {
      p,
      world,
      get run() {
        return run;
      },
      get coach() {
        return coach;
      },
      controls,
      network,
    };
}
boot().catch((err) => {
  console.error(err);
  loading.innerHTML =
    '<p>Не удалось открыть игру. Проверь WebGL 2 и подключение к сети.</p><button class="textButton">Попробовать снова</button>';
  loading.querySelector('button').onclick = () => location.reload();
});
