import test from 'node:test';
import assert from 'node:assert/strict';
import { PoseSmoother, Tape } from '../src/motion.js';
import { TRACKS } from '../src/tracks.js';
import { Car } from '../src/physics.js';
import { frameSize, duration } from '../src/recorder.js';
import { parseMusic } from '../src/music.js';
import { PerspectiveCamera, Vector3 } from 'three';
import { FilmCamera } from '../src/film.js';
import { BAYS, PLAZA } from '../src/plaza.js';

test('Live wheel speed and recorded phase distinguish a lock-up from a moving slide', () => {
  const car = { x: 0, z: 0, wheel: 14, u: 15, rearSpin: -2.92 };
  const poses = new PoseSmoother();
  poses.capture(car);
  car.wheel = 0;
  assert.equal(poses.sample(car, 0.5).wheel, 7);
  const t = new Tape(1, 2, 'solo', {});
  for (const angle of [-2.92, 2.46, 2.46]) {
    car.rearSpin = angle;
    for (let step = 0; step < 3; step++) t.capture(car, []);
  }
  assert.ok(Math.abs(t.sample(0.0125).car.wheel - (2 * Math.PI - 5.38) * 0.298 * 40) < 1e-4);
  assert.ok(Math.abs(t.sample(0.0375).car.wheel) < 1e-7);
});

test('Both orientations use even dimensions and respect the selected video preset', () => {
  assert.deepEqual(frameSize(2560, 1440, 2), [1920, 1080]);
  assert.deepEqual(frameSize(1440, 2560, 1), [720, 1280]);
  assert.deepEqual(frameSize(1179, 2556, 0), [394, 854]);
  assert.deepEqual(frameSize(1081, 1081, 1), [720, 720]);
  assert.equal(duration(179.8), '2:59');
});
test('A render sample takes the short path across pi and does not change the physics', () => {
  const car = new Car(),
    s = new PoseSmoother();
  car.yaw = 3.12;
  car.frontSpin = -3.09;
  s.capture(car);
  car.x = 1;
  car.yaw = -3.12;
  car.frontSpin = 3.13;
  const view = s.sample(car, 0.4);
  assert.equal(view.x, 0.4);
  assert.ok(Math.abs(view.yaw) > 3.11 && Math.abs(view.frontSpin) > 3.1);
  assert.equal(car.x, 1);
  assert.equal(car.yaw, -3.12);
  car.x = 20;
  assert.equal(s.sample(car, 0.5).x, 20);
});
test('Motion persists car setup, angles and gaps without drivers’ names or voice data', () => {
  const t = new Tape(1, 3, 'online', { model: 2 }, [['player1', { model: 1, paint: 3 }]]);
  const player = new Car(),
    other = new Car();
  other.name = 'Pilot private';
  other.id = 'player1';
  other.voicePeer = 'secret';
  other.yaw = 3.11;
  t.capture(player, [other]);
  for (let i = 1; i <= 6; i++) {
    player.x += 0.2;
    other.z -= 0.1;
    other.yaw = -3.1;
    t.capture(player, i < 6 ? [other] : []);
  }
  const data = structuredClone(t.pack());
  assert.ok(!JSON.stringify(data).includes('Pilot private') && !JSON.stringify(data).includes('secret'));
  const loaded = Tape.restore(data, TRACKS);
  assert.equal(loaded.theme, 3);
  assert.equal(loaded.drivers[0].cfg.model, 2);
  const { car, others } = loaded.sample(0.0125);
  assert.ok(Math.abs(car.x - 0.3) < 1e-5);
  assert.ok(Math.abs(others[0].z + 0.15) < 1e-5 && Math.abs(others[0].yaw) > 3.11);
  assert.equal(loaded.sample(0.05).others.length, 0);
  assert.equal(Tape.restore({ ...data, theme: 4 }, TRACKS).theme, 4);
  assert.equal(Tape.restore({ ...data, theme: 5 }, TRACKS), null);
});
test('A long free session keeps a 180 s window in chronological order', () => {
  const t = new Tape(0, 1, 'solo', {}),
    car = new Car();
  for (let i = 0; i <= 241 * 120; i++) {
    car.x = i / 120;
    t.capture(car, []);
  }
  assert.equal(t.duration, 180);
  assert.equal(t.sample(0).car.x, 61);
  assert.equal(t.sample(180).car.x, 241);
  const load = Tape.restore(t.pack(), TRACKS);
  for (const s of [0, 10.5, 70.375, 129.5, 180]) assert.ok(Math.abs(load.sample(s).car.x - s - 61) < 1e-4);
});
test('Music only embeds public music links with no tracking or credentials', () => {
  const root = 'https://music.yandex.ru/';
  assert.equal(
    parseMusic(root + 'album/123/track/45?utm_source=app&token=1').widget,
    root + 'iframe/album/123/track/45'
  );
  assert.equal(
    parseMusic('<iframe src="' + root + 'iframe/#track/45/123"></iframe>').href,
    root + 'album/123/track/45'
  );
  assert.equal(parseMusic(root + 'users/artist/playlists/4').widget, root + 'iframe/playlist/artist/4');
  assert.equal(parseMusic('music.yandex.kz/track/755').href, root + 'track/755');
  for (const link of [
    root + 'user/login',
    root + 'album/56@1',
    'https://music.yandex.ru.invalid/track/22',
    'https://admin:123@music.yandex.ru/track/22',
    'javascript:alert(1)',
  ])
    assert.equal(parseMusic(link), null);
});

test('the drone fits six drifting cars and twenty bays including the drivers at the ends on portrait and landscape screens', () => {
  const convoy = Array.from({ length: 6 }, (_, i) => ({ x: i * 3, z: -i * 3.66, yaw: 1.2 }));
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [568, 320],
    [844, 390],
    [1366, 768],
  ]) {
    const cam = new PerspectiveCamera(52, width / height, 0.085, 1100);
    const film = new FilmCamera(),
      world = { cam, first: true, track: PLAZA, viewport: { width, height } };
    for (const pack of [BAYS, [...BAYS].reverse(), convoy]) {
      for (let i = 0; i < 48; i++) {
        film.clock = i * 0.58;
        film.update(world, pack[0], pack.slice(1), 6, 1 / 60);
        for (const p of pack)
          for (const side of [-0.89, 0.89])
            for (const front of [-2.25, 2.25])
              for (const h of [0, 1.53]) {
                const point = new Vector3(
                  p.x + front * Math.sin(p.yaw) + side * Math.cos(p.yaw),
                  h,
                  p.z - front * Math.cos(p.yaw) + side * Math.sin(p.yaw)
                ).project(cam);
                assert.ok(
                  Math.abs(point.x) < 0.91 && Math.abs(point.y) < 0.86 && point.z < 1 && point.z > -1
                );
              }
      }
    }
  }
});
test('drone zoom responds at a paused frame and distant cars never pull the subject out of a close shot', () => {
  const cam = new PerspectiveCamera(52, 2, 0.085, 1100),
    film = new FilmCamera(),
    world = { cam, first: true, track: PLAZA, viewport: { width: 800, height: 400 } };
  const pilot = { x: 0, z: 0, yaw: 0 };
  const update = (peers) => {
    film.update(world, pilot, peers, 6, 0);
    world.first = false;
    world.lastMode = 6;
    return cam.position.length();
  };
  const friends = [
    { x: 3, z: 4, yaw: 0 },
    { x: 8, z: 8, yaw: 0 },
  ];
  const original = update(friends);
  const far = update([...friends, { x: 137, z: -15, yaw: 0 }]);
  assert.equal(far, original);
  film.scaleDrone(0.5);
  assert.ok(update(friends) > original * 1.45);
  film.scaleDrone(-1);
  assert.ok(update(friends) < original * 0.75);
  film.reset();
  assert.equal(film.zoom, 0);
});
