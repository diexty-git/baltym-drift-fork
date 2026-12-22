import './main.css';
import './panels.css';
import './hud.css';
import './extras.css';
import './cabin.css';
import './showroom.css';
import './pilot.css';
import './repairs.css';
import './graphics.css';
import { QUALITIES, SIZES, DETAIL, usePreset } from './graphics.js';
import { recordBody, repair } from './damage.js';
import { Showroom, galleryHash } from './showroom.js';
import { Statistics } from './stats.js';
import { BoardPanel } from './stats-ui.js';
import { CAMERAS } from './film.js';
import { LightWorld } from './light-world.js';
import {
  readProfile,
  saveProfile,
  nickname,
  current,
  reward,
  upgrade,
  swapEngine,
  buyStyle,
  stylePrice,
} from './profile.js';
import { STYLES, CARS } from './specs.js';
import { TRACKS, PLACES } from './tracks.js';
import { LOT_ID } from './plaza.js';
import { Convoy } from './convoy.js';
import { LAPS, themeFor } from './rules.js';
import { STEP } from './physics.js';
import { Run, Coach } from './session.js';
import { Lesson } from './lesson.js';
import { demo66, takeWheel66, route66, setup66, theme66 } from './run66.js';
import { Gallery } from './gallery.js';
import { Replays } from './replay.js';
import { PoseSmoother } from './motion.js';
import { Recorder } from './recorder.js';
import { Music } from './music.js';
import { Controller } from './gamepad.js';
import { Controls } from './controls.js';
import { Hud } from './hud.js';
import { FrameRate } from './frame-rate.js';
import { MotorAudio } from './audio.js';
import * as menu from './menu.js';
import { clamp, mod, wrap } from './math.js';
import { damagedPanel } from './body-shop.js';
import { advancePose } from './netcode.js';
import { Multiplayer, inviteCode } from './multiplayer.js';
import { countryCode } from './countries.js';
import { pastedInvite } from './invites.js';

const $ = (id) => document.getElementById(id);
const ui = $('ui'),
  overlay = $('overlay'),
  canvas = $('lake'),
  pad = $('controls'),
  loading = $('loading');
const p = readProfile();
const cadence = new FrameRate();
const music = new Music();
const stats = new Statistics(p);
const ranking = new BoardPanel(stats, openDialog, toast);
const hud = new Hud($('hud')),
  sound = new MotorAudio(p.settings);
const recorder = new Recorder(canvas, sound, toast),
  replays = new Replays(recorder, sound, toast),
  gallery = new Gallery(recorder, openDialog, toast, replays);
let poses = new PoseSmoother();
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
const controller = new Controller({
  p,
  controls,
  action: dispatch,
  dialog: () => popup,
  open: openDialog,
  canPause: () => run?.mode !== 'online',
  save,
  toast,
});
const network = new Multiplayer({
  p,
  overlay,
  toast,
  save,
  drawSetup,
  openDialog,
  leaveRace: () => {
    stats.end();
    recorder.end();
    if (replays.finish() && run) run.hasReplay = true;
    run = null;
    netStart = 0;
    changeScreen('home');
    world.clearRivals();
    drawSetup();
  },
  startRace: (id, slot, when) => start('online', id, slot, when),
  solo: (daylight, convoy = false) =>
    start(convoy ? 'pair' : 'solo', LOT_ID, 0, 0, { lead: convoy, daylight, lapLimit: 0 }),
  home: () => switchMenu('home'),
  introduce: (id, cfg) => {
    world.introduce(id, cfg);
    if (run?.track.arena) replays.current?.join(id, cfg);
  },
  remove: (id) => world.remove(id),
  isRacing: () => screen === 'drive',
  isLobby: () => popup === 'lobby',
});
function save() {
  if (stats.name !== stats.state.lastName) stats.flush();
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
  if (p.settings.vibration && controller.vibrate(ms)) return;
  if (p.settings.vibration && navigator.vibrate && performance.now() > hapticTimer) {
    try {
      navigator.vibrate(ms);
    } catch {}
    hapticTimer = performance.now() + 300;
  }
}
function changeScreen(next) {
  if (screen === 'replay' && next !== 'replay') replays.stop();
  if (next !== 'garage' && world) world.repairSpot = null;
  if (screen === 'inspect' && next !== 'inspect') world.inspection?.close();
  music.hide();
  $('toast').classList.remove('on');
  screen = next;
  document.body.dataset.screen = screen;
  const driving = next === 'drive';
  if (driving) cadence.reset();
  pad.hidden = !driving;
  controls.enable(driving);
  if (!driving) {
    hud.hide();
    sound.mute();
  }
  worldDirty = true;
}
function openDialog(kind, html) {
  if (kind !== 'clips' && gallery.shown) gallery.close();
  if (popup === 'directory' && kind !== 'directory') network.directory.stop();
  const reflow = kind && popup === kind;
  const scroll = reflow ? overlay.querySelector('.window')?.scrollTop : 0;
  if (kind === 'welcome' || popup === 'welcome') {
    world.welcoming = kind === 'welcome';
    worldDirty = true;
  }
  popup = kind;
  document.body.classList.toggle('newPilot', kind === 'welcome');
  ui.inert = !!kind;
  hud.root.inert = !!kind;
  pad.inert = !!kind;
  if (screen === 'drive' && controls.active === !!kind) controls.enable(!kind);
  overlay.innerHTML = html || '';
  if (network.ready && kind === 'result') {
    overlay.querySelector('header h2')?.insertAdjacentHTML('afterend', network.voice.markup(true));
  }
  if (kind === 'lobby' || kind === 'exit' || kind === 'result' || kind === 'meetChat') network.voice.render();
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
  world.parkedDents = p.dents[p.model];
  ui.innerHTML = screen === 'garage' ? menu.garage(p, style, preview, world.repairSpot?.index) : menu.home(p);
  world.setCar({ ...current(p), ...(preview ? { [preview.key]: preview.value } : {}) });
  worldDirty = true;
}
function saveMeeting(end = true) {
  if (!run?.track.arena || !run.started || run.done) return;
  if (end) run.finishSession();
  else {
    // On mobile, hiding the tab can be the last event before the OS drops it.
    // Bank the current drift once without ending the continuing session.
    run.bank();
    run.plazaBank = run.score;
    run.earned = Math.floor(run.score / 10);
    stats.checkpoint();
  }
  reward(p, run);
  save();
}
function switchMenu(dest = 'home') {
  saveMeeting();
  stats.end();
  recorder.end();
  if (replays.finish() && run) run.hasReplay = true;
  if (network.active) network.leave();
  network.clearHash();
  if (
    [
      '#practice',
      '#night',
      '#ice',
      '#stats',
      '#clips',
      '#salon',
      '#meet',
      '#convoy',
      '#66',
      '#rooms',
      '#repair',
      '#graphics',
    ].includes(location.hash)
  )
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
  else if (kind === 'profile') openDialog(kind, menu.profile(p, stats.state.policy));
  else if (kind === 'settings') openDialog(kind, menu.settings(p));
  else if (kind === 'graphics') openDialog(kind, menu.graphics(p, world, cadence.fps));
  else if (kind === 'cabin') openDialog(kind, menu.cabinSettings(p, run?.view));
  else if (kind === 'how') openDialog(kind, menu.help());
  else if (kind === 'pause') openDialog(kind, menu.paused(run, world, cadence.fps));
}
function closeDialog() {
  if (popup === 'stats' && location.hash === '#stats')
    history.replaceState(null, '', location.pathname + location.search);
  if (popup === 'clips') {
    if (location.hash === '#clips') history.replaceState(null, '', location.pathname + location.search);
    if (screen === 'result') return resultWindow();
  }
  if (popup === 'graphics' && location.hash === '#graphics')
    history.replaceState(null, '', location.pathname + location.search);
  if (popup === 'controller' || popup === 'cabin' || popup === 'graphics') return dialog('settings');
  if (popup === 'pause') return resume();
  if (popup === 'exit' || popup === 'meetChat' || popup === 'meetPeople') return network.resume();
  if (popup === 'meetJoin') network.clearHash();
  if (popup === 'meetJoin' && location.hash === '#meet')
    history.replaceState(null, '', location.pathname + location.search);
  if (popup === 'tracks' && network.configuring) return network.open();
  if (popup === 'roomSetup') return network.directory.show(network.directory.filter);
  if (popup === 'directory' && location.hash === '#rooms')
    history.replaceState(null, '', location.pathname + location.search);
  if (popup === 'online' || popup === 'lobby' || popup === 'directory') return network.cancel();
  if (screen === 'pause') return dialog('pause');
  if (screen === 'result') return switchMenu();
  openDialog('', '');
  drawSetup();
}
function inspect(hash = '') {
  if (!['garage', 'home'].includes(screen) || popup || network.active) return;
  if (world.lite) return toast('Для объёмного осмотра открой игру в Safari или Chrome с WebGL 2');
  preview = null;
  drag = null;
  changeScreen('inspect');
  worldDirty = true;
  new Showroom(world, ui, p, hash);
}
function leaveShowroom(result) {
  const showroom = world.inspection;
  if (!result || !showroom) return;
  if (galleryHash(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  changeScreen('garage');
  if (result === 'save') {
    save();
    style = true;
  }
  drawSetup();
  if (!p.enrolled) return showWelcome();
  if (result === 'save') toast('ВАЗ-' + CARS[p.model].id + ' в гараже');
}
function preview66() {
  if (network.active) return;
  openDialog('', '');
  ui.replaceChildren();
  changeScreen('replay');
  replays.start('home', null, demo66());
  lastTime = performance.now();
}
function drive66(time) {
  return start('solo', route66.id, 0, 0, { from66: time, view: 0, daylight: theme66 });
}
function showWelcome() {
  if (popup !== 'welcome') openDialog('welcome', menu.profile(p, stats.state.policy, true, inviteCode()));
}
function openAddress(manual = false) {
  const code = inviteCode();
  // Shared workshop views can be inspected without registering. While
  // enrolling, don't consume the URL or a seat, even on a slow phone.
  if (!p.enrolled && (code || !galleryHash(location.hash) || world.lite)) {
    if (screen === 'inspect') {
      changeScreen('home');
      drawSetup();
    }
    return showWelcome();
  }
  if (code) network.followInvite(manual);
  else startLinkedSession();
}
function startLinkedSession() {
  if (screen === 'inspect') {
    if (galleryHash(location.hash)) return world.inspection.select(location.hash);
    changeScreen('home');
    drawSetup();
  }
  if (popup || network.active) return;
  if (galleryHash(location.hash)) return inspect(location.hash);
  if (screen !== 'home' && screen !== 'garage') return;
  if (location.hash === '#66') return preview66();
  if (location.hash === '#graphics') return dialog('graphics');
  if (location.hash === '#repair') return openRepairs();
  if (location.hash === '#rooms') network.directory.show();
  else if (location.hash === '#meet') network.meeting.open();
  else if (location.hash === '#convoy') start('pair', LOT_ID, 0, 0, { lead: true, daylight: 2, lapLimit: 0 });
  else if (location.hash === '#clips') gallery.handle('clips');
  else if (location.hash === '#stats') ranking.handle('stats');
  else if (location.hash === '#practice') start('practice', 1);
  else if (location.hash === '#salon')
    start('pair', 0, 0, 0, { lead: false, lapLimit: 0, daylight: 3, view: 3 });
  else if (location.hash === '#ice')
    start('pair', route66.id, 0, 0, { lead: false, lapLimit: 0, daylight: theme66, view: 0 });
  else if (location.hash === '#night') start('pair', 0, 0, 0, { lead: false, lapLimit: 0, daylight: 3 });
}
function start(
  mode = p.mode,
  id = p.track,
  slot = 0,
  startAt = 0,
  course = mode === 'online' ? network.rules : p
) {
  const track = PLACES[id];
  saveMeeting();
  if (mode === 'solo' && track === route66 && course !== p && Number.isFinite(course.from66))
    run = takeWheel66(course.from66);
  else
    run =
      mode === 'practice'
        ? new Lesson(track, current(p))
        : new Run(track, current(p), slot, mode, course.lead, course.lapLimit);
  run.car.noDamage = mode === 'practice' || !!run.practice66;
  run.model = p.model;
  if (!run.car.noDamage) run.car.dents = p.dents[p.model];
  if (track.arena && mode === 'online') network.place(run);
  const handover = run.practice66 && (replays.isDemo ? replays.playing : demo66());
  run.view = course.view;
  stats.begin(run.practice66 ? null : run);
  run.odometer = stats.local().metres;
  world.metres = run.odometer;
  accumulator = 0;
  netStart = startAt;
  ui.replaceChildren();
  openDialog('', '');
  changeScreen('drive');
  world.setLocation(track, false, themeFor(track, course.daylight));
  world.setCar(run.practice66 ? setup66 : current(p));
  world.prepareCabin(run.car, run.view ?? p.settings.camera);
  world.driver.windscreen.motor.reset();
  world.clearRivals();
  world.first = true;
  world.traces.clear();
  world.route.userData.snow.clear();
  world.spray.reset();
  if (handover) world.wake?.(handover, run.startFrameTime);
  if (mode === 'pair' && track.arena) {
    run.convoy = new Convoy(run.car, current(p));
    for (const { car, cfg } of run.convoy.fleet) world.introduce(car.id, cfg);
  }
  coach = mode === 'pair' && !track.arena ? new Coach(track, 1.15, current(p), run.lead) : null;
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
  if (track.arena) world.parking.reset();
  hud.start(run, p.settings.assist);
  poses = new PoseSmoother();
  if (!run.practice66) replays.begin(world, run);
  recorder.begin(run, !run.practice66);
  if (mode === 'online') network.voice.render();
  lastTime = performance.now();
  if (navigator.userActivation?.hasBeenActive !== false) sound.unlock();
}
function recover() {
  if (run?.practice66) return drive66(run.startFrameTime);
  if (run?.mode === 'practice') return start('practice', 1);
  if (!run || run.done || netStart > performance.now()) return;
  if (run.track.arena) run.started = true;
  if (!run.started) return;
  run.recover(run.mode === 'online' ? network.opponents(performance.now()) : []);
  world.first = true;
  run.convoy?.reset(run.car);
  if (coach) coach.reset(run.distance + (run.lead ? -6 : 6), 3);
  controls.reset();
  vibrate(36);
}
function pause() {
  if (screen !== 'drive' || run.mode === 'online') return;
  stats.checkpoint();
  recorder.pause();
  changeScreen('pause');
  dialog('pause');
}
function resume() {
  if (screen !== 'pause') return;
  changeScreen('drive');
  openDialog('', '');
  recorder.resume();
  hud.root.hidden = false;
  lastTime = performance.now();
  sound.unlock();
}
function finish() {
  stats.end();
  recorder.end();
  if (replays.finish() && run) run.hasReplay = true;
  changeScreen('result');
  if (run.mode === 'practice' || run.practice66) return resultWindow();
  reward(p, run);
  save();
  sound.ping(551, 3);
  vibrate([27, 40, 38]);
  resultWindow();
  if (run.mode === 'online') network.finish(run);
}
function resultWindow() {
  openDialog(
    'result',
    run.mode === 'practice' ? menu.lessonResult(run) : menu.results(run, p, run.reward, run.mode === 'online')
  );
}
function focusDent(zone) {
  const spot = style === 'repair' ? damagedPanel(p.dents[p.model], zone) : null;
  world.repairSpot = spot;
  if (spot) {
    world.orbitTarget += wrap(spot.angle - world.orbitTarget);
    world.dragged = true;
  }
}
function openRepairs() {
  switchMenu('garage');
  style = 'repair';
  focusDent();
  refreshGarage(true);
}
function refreshGarage(reset = false) {
  const y = !reset && ui.querySelector('.garageParts')?.scrollTop;
  drawSetup();
  const list = ui.querySelector('.garageParts');
  if (list && y) list.scrollTop = y;
}
function changeCar(n) {
  p.model = mod(p.model + n, CARS.length);
  focusDent();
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
  if (screen === 'boot' || popup === 'welcome') return;
  if (id === 'mic' && (!network.active || !network.ready)) return;
  const n = Number(value);
  if (screen === 'inspect') return leaveShowroom(world.inspection.act(id, n));
  if (id === 'inspect') return inspect();
  if (id === 'meet-look') {
    if (screen !== 'drive' || popup || !run?.track.arena || !run.car.parked) return;
    if (run.view === 7) run.view = undefined;
    else {
      world.parking.reset(true);
      run.view = 7;
    }
    return;
  }
  if (id === 'meet-park' && screen === 'drive' && run?.track.arena) {
    network.resume();
    run.view = undefined;
    recover();
    return;
  }
  if (id === 'meet-chat' && popup === 'meetChat') return network.resume();
  if (music.handle(id) || gallery.handle(id, n)) return;
  if (id === 'replay' && replays.latest && ['home', 'result'].includes(screen)) {
    const origin = screen;
    openDialog('', '');
    ui.replaceChildren();
    changeScreen('replay');
    replays.start(origin, network.ready ? network.voice : null);
    lastTime = performance.now();
    return;
  }
  if (screen === 'replay' && !['fullscreen', 'audio', 'mic', 'wiper'].includes(id)) {
    if (id === 'drive-66' && replays.isDemo) return drive66(replays.time);
    if (id === 'escape' || id === 'replay-close') {
      if (replays.isDemo) return switchMenu();
      const origin = replays.origin;
      changeScreen(origin);
      if (origin === 'result') resultWindow();
      else {
        drawSetup();
        gallery.handle('clips');
      }
    } else replays.handle(id);
    return;
  }
  if (id === 'wiper') {
    if (!popup && ['replay', 'drive'].includes(screen))
      world.driver.windscreen.motor.start(screen === 'replay');
    return;
  }
  if (id === 'record') {
    if (screen === 'drive' && !popup) recorder.toggle(run);
    return;
  }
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
  if (id === 'restart' && run?.practice66) return drive66(run.startFrameTime);
  if (id === 'preview-66' && run?.practice66 && (screen === 'pause' || screen === 'result')) {
    recorder.end();
    run = null;
    return preview66();
  }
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
    else if (world.lite) {
      run.view = run.view === 1 ? 0 : 1;
      toast(run.view === 1 ? 'Общий план' : 'Сверху · вблизи');
    } else {
      p.settings.camera =
        run.view === 7 ? p.settings.camera : ((run.view ?? p.settings.camera) + 1) % CAMERAS.length;
      run.view = undefined;
      save();
      toast(CAMERAS[p.settings.camera]);
    }
    return;
  }
  if (controller.handle(id, value)) return;
  if (ranking.handle(id, n)) return;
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
      view: run.view === 7 ? undefined : run.view,
    });
  if (id === 'start') return start();
  if (id === 'prev-car' || id === 'next-car') return changeCar(id === 'prev-car' ? -1 : 1);
  if (['how', 'profile', 'tracks', 'settings', 'graphics'].includes(id)) return dialog(id);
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
  if (id === 'view-dent' && screen === 'garage' && style === 'repair' && !popup) {
    if (world.repairSpot?.index === n) world.repairSpot = null;
    else focusDent(n);
    return refreshGarage();
  }
  if (id === 'fix-body' && screen === 'garage' && !popup && style === 'repair') {
    if (!repair(p, n)) return toast('Не хватает очков за дрифт');
    save();
    sound.ping(720, 2);
    refreshGarage();
    return;
  }
  if (id === 'body-shop' && screen === 'result' && run.mode !== 'online') return openRepairs();
  if (id === 'category') {
    style = n === 2 ? 'repair' : n === 1;
    focusDent();
    preview = null;
    refreshGarage(true);
    return;
  }
  if (id === 'paint') {
    current(p).paint = n;
    save();
    refreshGarage();
    return;
  }
  if (id === 'engine-swap') {
    if (swapEngine(p, n)) {
      save();
      sound.ping(510, 2);
      toast('Двигатель установлен');
      refreshGarage();
    } else toast('Не хватает кредитов или двигатель уже установлен');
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
  if (id === 'cabin') return dialog('cabin');
  if (id.startsWith('cab-') && popup === 'cabin') {
    const key = id.slice(4);
    if (key === 'start' || key === 'camera') {
      p.settings.camera = key === 'start' ? 3 : n;
      if (run) run.view = undefined;
    } else if (key === 'tint' || key === 'seat') p.settings[key] = n;
    else if (['hands', 'wipers', 'motion'].includes(key)) p.settings[key] = !p.settings[key];
    else return;
    save();
    if (key === 'start') return screen === 'pause' ? resume() : start();
    return dialog('cabin');
  }
  if (id === 'quality' || (popup === 'graphics' && id.startsWith('video-'))) {
    const key = id.slice(6);
    const prefs = p.settings.video;
    if (id === 'quality') usePreset(p.settings, QUALITIES[n]);
    else if (key === 'defaults') usePreset(p.settings, 'auto');
    else if (key === 'resolution' && SIZES[n] !== undefined) prefs.resolution = SIZES[n];
    else if (key === 'fps') prefs.fps = !prefs.fps;
    else if (DETAIL.includes(key) && [0, 1, 2, 3].includes(n)) prefs[key] = n - 1;
    else if (key === '3d' && world.lite && screen === 'home') {
      const url = new URL(location.href);
      url.searchParams.delete('lite');
      url.hash = 'graphics';
      if (url.href === location.href) location.reload();
      else location.replace(url.href);
      return;
    } else return;
    save();
    if (key !== 'fps') {
      world.setQuality(p.settings.quality);
      worldDirty = true;
    }
    return dialog(popup === 'graphics' ? 'graphics' : 'settings');
  }
  if (id === 'assist') p.settings.assist = n;
  else if (id === 'steering') p.settings.controls = n ? 'slider' : 'keys';
  else if (id === 'vibration') {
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
    const input = $('nickname'),
      field = $('pilotCountry');
    const raw = input.value.normalize('NFKC');
    if (!/[a-zA-Zа-яА-ЯёЁ0-9]/u.test(raw)) {
      input.setCustomValidity('Добавь в ник буквы или цифры');
      input.reportValidity();
      return;
    }
    if (!field.value) return field.reportValidity();
    const first = popup === 'welcome';
    p.name = nickname(raw);
    p.country = countryCode(field.value);
    p.enrolled = true;
    // Connection and solo play are independent of the results server.
    stats.policy($('pilotPublish').value);
    input.blur();
    if (first) {
      openDialog('', '');
      drawSetup();
      save();
      openAddress(!!window.baltymArrival?.manual);
    } else {
      save();
      closeDialog();
    }
  } else if (e.target.id === 'roomForm' || e.target.id === 'chatForm') network.submit(e.target.id);
});
// Read the complete invite before a six-character input can truncate it.
document.addEventListener('paste', (e) => {
  if (e.target.id !== 'roomCode') return;
  const text = e.clipboardData?.getData('text');
  if (!text) return;
  const { code, meet } = pastedInvite(text);
  if (!code) return;
  e.preventDefault();
  if (meet && !document.querySelector('.meetJoin')) {
    network.rememberNick();
    network.meeting.invite(code);
  } else e.target.value = code;
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'nickname') e.target.setCustomValidity('');
  if (controller.slider(e.target)) return;
  if (e.target.id === 'volume') {
    p.settings.volume = +e.target.value;
    save();
    sound.ping(510);
  }
  if (e.target.id === 'number') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 2);
});
document.addEventListener('change', (e) => {
  if (e.target.id === 'pilotPublish') $('pilotHint').textContent = menu.profileHint(e.target.value);
  if (ranking.select(e.target)) return;
  if (e.target.id === 'number') {
    const cfg = current(p);
    cfg.number = clamp(parseInt(e.target.value) || cfg.number, 1, 99);
    e.target.value = cfg.number;
    save();
    world.setCar({ ...cfg, ...(preview ? { [preview.key]: preview.value } : {}) });
  }
});
let drag = null;
const canOrbit = () =>
  screen === 'drive' && !popup && run?.track.arena && run.car.parked && (run.view ?? p.settings.camera) !== 3;
canvas.addEventListener(
  'wheel',
  (e) => {
    if (canOrbit()) {
      e.preventDefault();
      if (run.view !== 7) world.parking.reset();
      world.parking.scale(clamp(e.deltaY * 0.0012, -0.16, 0.16));
      run.view = 7;
      return;
    }
    if (!world?.inspection) return;
    e.preventDefault();
    world.inspection.scale(clamp(-e.deltaY * 0.0015, -0.31, 0.31));
  },
  { passive: false }
);
canvas.addEventListener('pointerdown', (e) => {
  if (canOrbit()) {
    if (run.view !== 7 && !world.parking.touches.size) world.parking.reset();
    world.parking.down(e);
    return;
  }
  if (world?.inspection) {
    world.inspection.press(e);
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  if (popup || !['home', 'garage'].includes(screen)) return;
  drag = { x: e.clientX, id: e.pointerId, a: world.orbitTarget };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (world?.inspection) return world.inspection.touch(e.pointerId, e.clientX, e.clientY);
  if (canOrbit() && world.parking.move(e)) {
    run.view = 7;
    return;
  }
  if (e.pointerId !== drag?.id) return;
  world.dragged = true;
  if (world.repairSpot) {
    world.repairSpot = null;
    ui.querySelector('.viewDent[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
    ui.querySelector('.bodyPlan path[stroke="#fff"]')?.removeAttribute('stroke');
  }
  world.orbitTarget = drag.a + ((e.clientX - drag.x) / Math.min(innerHeight, innerWidth)) * 4.6;
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
  canvas.addEventListener(name, (e) => {
    world?.inspection?.release(e);
    world?.parking.touches.delete(e.pointerId);
    drag = null;
  });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    controls.reset();
    sound.mute();
    if (screen === 'replay') replays.play(false);
    if (run?.mode === 'online') recorder.end();
    saveMeeting(false);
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
window.addEventListener('online', () => stats.flush(true));
let departed = '';
window.addEventListener('pagehide', () => {
  departed = network.active ? (network.meet ? 'meet' : 'race') : '';
  if (departed) {
    saveMeeting();
    stats.end();
  } else {
    saveMeeting(false);
    stats.checkpoint();
  }
  network.leave();
  replays.finish();
  recorder.end();
  sound.mute();
});
// A restored document can keep its HUD but the WebRTC session is gone.
window.addEventListener('pageshow', (e) => {
  if (!e.persisted || !departed) return;
  switchMenu();
  if (departed === 'meet') network.meeting.open('Выезд сохранён. Для встречи снова подключись к площадке.');
  else network.open('', 'Вкладка закрыла соединение. Войди в комнату ещё раз.');
  departed = '';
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
  if (run.track.arena) {
    const phase = online ? network.meeting.signal.phase(now) : 0;
    if (
      phase &&
      run.car.signal !== phase &&
      run.car.z > 88 &&
      Math.abs(run.car.x) < 63 &&
      !mutedByBlur &&
      !music.shown
    )
      sound.ping(phase === 5 ? 1020 : 510, phase === 5 ? 2 : 1);
    run.car.signal = phase;
  }
  let others = online ? network.opponents(now - 1000 * accumulator) : run.convoy?.cars || [];
  if (coach) {
    coach.car.id = 'coach';
    others = [coach.car];
  }
  while (accumulator >= STEP && !run.done) {
    if (accumulator < STEP * 2) {
      poses.capture(run.car);
      for (const other of others) poses.capture(other);
    }
    if (coach && (run.started || controls.value.gas > 0)) {
      coach.tandem(run);
    }
    if (online) {
      run.started = true;
      for (const other of others) advancePose(other, STEP);
    }
    const stop = online && run.track.arena && (popup || music.shown || document.hidden);
    const inputs = stop ? { gas: 0, brake: run.car.speed > 1.35 ? 1 : 0, hand: 1, steer: 0 } : controls.value;
    run.convoy?.step(run.car, inputs);
    run.step(inputs, p.settings.assist, others);
    if (run.track.arena && run.view === 7 && (!run.car.parked || inputs.gas || inputs.brake)) {
      run.view = undefined;
      world.parking.touches.clear();
    }
    world.metres = run.odometer + (run.metres || 0);
    if (run.started) replays.current?.record(run.car, others, world.metres, world.driver.windscreen.motor);
    accumulator -= STEP;
  }
  if (!run.done && run.mode !== 'practice' && !run.practice66 && run.completed > (run.paidLaps || 0)) {
    reward(p, run);
    save();
  }
  if (run.track.arena && !run.done) {
    if (run.score >= (run.plazaBank || 0) + 10) {
      run.plazaBank = run.score;
      run.earned = Math.floor(run.score / 10);
      if (reward(p, run)) save();
    }
    if (online) {
      run.visitors = network.roster.length;
      run.unread = network.meeting.unread;
      run.focusId = network.meeting.focus != null ? 'player' + network.meeting.focus : null;
      run.focusName = run.focusId && network.roster.find((q) => q.slot === network.meeting.focus)?.name;
      network.meeting.locate(run.car, others, now);
    }
  }
  // Save only changes (banked chains or a new impact), never per tyre step.
  if (recordBody(p, run)) save();
  stats.step(run);
  if (online) network.publish(run, now);
  if (run.car.impact > 0.48) vibrate(42);
  else if (run.car.nudge > 0.36) vibrate(14);
  const fraction = run.done ? 1 : clamp(accumulator / STEP);
  world.render(
    run.practice66 && !run.started ? 0 : dt,
    poses.sample(run.car, fraction),
    others.map((car) => poses.sample(car, fraction)),
    run.view ?? p.settings.camera
  );
  if (recorder.active) recorder.frame(now, run);
  hud.update(
    run,
    others,
    world,
    wait,
    online && !run.track.arena ? network.ranking(run) : [],
    p.settings.video.fps ? cadence.fps : 0
  );
  sound.update(
    run.car,
    !mutedByBlur && !document.hidden && (!run.practice66 || run.started),
    world.lastMode === 3 ? world.driver.windscreen.motor : null,
    others,
    world.cam,
    online && network.voice.listen && network.roster.some((q) => q.talk && !network.meeting.muted(q))
  );
  if (run.done) finish();
}
function frame(now) {
  if (!music.shown) controller.poll(now);
  const raw = (now - lastTime) / 1000;
  const menuMode = screen === 'home' || screen === 'garage';
  // The room form obscures the showroom. Keep its first frame until a
  // real change (resize, car, light, settings) while still polling gamepads.
  if (menuMode && popup && !worldDirty && !drag) {
    lastTime = now;
    requestAnimationFrame(frame);
    return;
  }
  const still = screen === 'inspect' && world.inspection?.still;
  if ((menuMode || still) && !worldDirty && !drag && raw < 0.031) {
    requestAnimationFrame(frame);
    return;
  }
  lastTime = now;
  const dt = clamp(raw, 0, 0.1);
  if (!document.hidden) {
    if (screen === 'drive') {
      if (run.started) cadence.add(raw);
      tick(dt, now);
      world.adapt(raw);
    } else if (screen === 'replay') {
      replays.tick(dt, now, worldDirty, mutedByBlur);
      if (replays.running) world.adapt(raw);
    } else if (screen === 'inspect') world.render(dt);
    else if (menuMode) world.render(dt, undefined, [], 0, screen === 'garage');
    else if (worldDirty)
      world.render(0, run.car, coach ? [coach.car] : run.convoy?.cars || [], run.view ?? p.settings.camera);
    if (popup === 'graphics' && worldDirty && world.renderer) {
      $('videoBuffer').textContent = canvas.width + ' × ' + canvas.height;
    }
    worldDirty = false;
  }
  requestAnimationFrame(frame);
}
function restartLight() {
  // A failed renderer may already own the WebGL context. The browser
  // won't grant a 2D context on that canvas. Keep the original invitation.
  const url = new URL(location.href);
  if (url.searchParams.get('lite') === '1') return false;
  url.searchParams.set('lite', '1');
  window.baltymArrival?.progress('Запускаем с видом сверху…');
  location.replace(url.href);
  return true;
}
async function loadWorld() {
  try {
    return await import('./world.js');
  } catch {
    // Some embedded browsers remember one failed import until the tab
    // closes. Retry the same release once, keeping its entry singleton,
    // room code and the user's choice of the overhead view intact.
    const name = document.querySelector('meta[name="baltym-scene"]')?.content;
    if (!/^assets\/world-[\w-]+\.js$/.test(name) || navigator.onLine === false) return null;
    await new Promise((resolve) => setTimeout(resolve, 450));
    const url = new URL(name, location.href);
    url.searchParams.set('retry', '1');
    return import(/* @vite-ignore */ url.href).catch(() => null);
  }
}
async function boot() {
  const arrival = window.baltymArrival;
  arrival?.progress('Готовим лёд…');
  const params = new URLSearchParams(location.search);
  const graphics = params.get('lite') !== '1' && window.WebGL2RenderingContext ? loadWorld() : null;
  if (arrival?.ready && !(await arrival.ready))
    return arrival.fail('Не удалось загрузить интерфейс. Попробуй ещё раз или открой ссылку в браузере.');
  if (params.get('venue') === '1' && !inviteCode()) {
    params.delete('venue');
    const tail = params.toString();
    try {
      history.replaceState(null, '', location.pathname + (tail ? '?' + tail : '') + '#meet');
    } catch {}
  }
  if (graphics) {
    try {
      const module = await (arrival?.graphics ? arrival.graphics(graphics) : graphics);
      if (module) world = new module.World(canvas, p.settings.quality, p.settings);
    } catch (error) {
      if (!canvas.getContext('2d')) {
        if (restartLight()) return;
        throw error;
      }
    }
  }
  if (!world) {
    world = new LightWorld(canvas);
    document.body.classList.add('lightMode');
  }
  const fonts = Promise.all([
    ...['66', 'БАЛТЫМ'].map((str) => document.fonts?.load?.('100px "Russo One"', str)),
    document.fonts?.load?.('650 18px "Golos Text Variable"', 'Первый лёд'),
  ]).catch(() => {});
  try {
    await Promise.all([
      world.init(),
      Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, 1700))]),
    ]);
    if (world.renderer?.getContext().isContextLost() && restartLight()) return;
  } catch (error) {
    if (!world.lite && restartLight()) return;
    throw error;
  }
  world.onArtwork = () => {
    worldDirty = true;
  };
  replays.world = world;
  stats.flush();
  arrival?.progress('Ставим машину на старт…');
  changeScreen('home');
  // The first complete car and its shader programs are built after
  // world.init. A failing mobile driver here must still preserve the link.
  try {
    drawSetup();
    world.render(0);
    if (world.renderer?.getContext().isContextLost() && restartLight()) return;
    worldDirty = false;
  } catch (error) {
    if (!world.lite && restartLight()) return;
    throw error;
  }
  const manualInvite = arrival?.manual;
  openAddress(manualInvite);
  arrival?.done();
  loading.hidden = true;
  if (world.lite) toast('Лёгкий режим · Вид сверху');
  window.addEventListener('hashchange', () => openAddress(manualInvite));
  requestAnimationFrame(frame);
  if (import.meta.env.PROD) {
    try {
      navigator.serviceWorker
        ?.register(import.meta.env.BASE_URL + 'sw.js', { scope: './', updateViaCache: 'none' })
        .catch(() => {});
    } catch {}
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
      controller,
      recorder,
      replays,
      stats,
      network,
    };
}
boot().catch((err) => {
  console.error(err);
  if (window.baltymArrival)
    return window.baltymArrival.fail(
      'Не удалось загрузить игру. Попробуй лёгкий режим или открой ссылку в браузере.'
    );
  loading.innerHTML =
    '<p>Не удалось открыть игру. Проверь WebGL 2 и подключение к сети.</p><button class="textButton">Попробовать снова</button>';
  loading.querySelector('button').onclick = () => location.reload();
});
