// Exercise the same live room, packet, voice and vehicle code as a full client.
// The load clients share one browser page and omit the renderer, DOM and storage.
import { Multiplayer } from '../src/multiplayer.js';
import { newProfile, current } from '../src/profile.js';
import { PLAZA } from '../src/plaza.js';
import { Run } from '../src/session.js';
import { STEP } from '../src/physics.js';

const clients = [];
function connect(code, i) {
  const p = newProfile();
  p.name = 'Лёд ' + (i + 1);
  p.model = i % 3;
  Object.assign(current(p), { paint: i % 8, number: 11 + i, vinyl: i % 4 });
  const client = { p, notices: [], error: '', step: 0 };
  const net = (client.net = new Multiplayer({
    p,
    save() {},
    drawSetup() {},
    home() {},
    isRacing: () => net.live,
    isLobby: () => false,
    introduce() {},
    remove() {},
    toast: (text) => client.notices.push(text),
    openDialog: (type, html) => {
      if (html?.includes('class="warning"'))
        client.error = html.match(/class="warning">([^<]*)/)?.[1] || 'connection error';
    },
    startRace(id, slot) {
      if (id !== PLAZA.id) throw Error('Wrong venue');
      const run = (client.run = new Run(PLAZA, current(p), slot, 'online'));
      net.place(run);
      run.started = true;
      net.prepare();
    },
  }));
  net.connect(false, code);
  return client;
}

export function join(code, first, count) {
  for (let i = first; i < first + count; i++) clients.push(connect(code, i));
}
export function report() {
  return clients.map((c) => ({
    error: c.error,
    slot: c.net.slot,
    live: c.net.live,
    roster: c.net.roster.length,
    received: [...c.net.drivers.values()].filter((d) => d.list.length).length,
    fresh: [...c.net.drivers.values()].filter((d) => performance.now() - d.list.at(-1)?.time < 1900).length,
    sources: c.net.roster.filter((p) => p.talk).length,
    route: c.net.radioOnly ? 'relay' : 'direct',
    audioCalls: c.net.voice.incoming.size,
    listening: [...c.net.voice.incoming.values()].filter(
      (e) => e.audio?.readyState >= 2 && e.audio.currentTime > 0.08
    ).length,
    last: c.net.meeting.log.at(-1)?.msg,
    notice: c.notices.at(-1),
    signal: c.net.meeting.signal.phase(performance.now()),
    green: Math.round(c.net.meeting.signal.green),
    clockOffset: Math.round(c.net.offset),
    roundTrip: c.net.bestPing,
    metres: c.run?.metres || 0,
    points: c.run?.total || 0,
    x: c.run?.car.x,
    z: c.run?.car.z,
  }));
}
export function chat(i, msg) {
  clients[i].net.meeting.post(msg);
}
export function mic(i) {
  return clients[i].net.voice.toggle();
}
export function exit(i) {
  clients[i].net.leave();
}
export function start(formation = false) {
  for (const c of clients)
    if (c.net.live) {
      c.drive = true;
      c.formation = formation;
    }
}
export function stop() {
  for (const c of clients) c.net.leave();
}

const neutral = { gas: 0, brake: 0, hand: 0, steer: 0 };
let previous = performance.now(),
  acc = 0;
setInterval(() => {
  const now = performance.now();
  acc += Math.min(0.12, (now - previous) * 0.001);
  previous = now;
  const steps = Math.floor(acc / STEP);
  acc -= steps * STEP;
  for (const c of clients) {
    const { net, run } = c;
    if (!net.live || !run) continue;
    if (c.drive) {
      const rivals = net.opponents(now);
      for (let i = 0; i < steps; i++) {
        c.step++;
        const t = c.step * STEP;
        // Exit the parking area before steering. Form a convoy for the
        // simultaneous transition or split across the two practice rings.
        const steer =
          t < 5.15 ? 0 : c.formation ? (t < 7.75 ? 1 : t < 8.09 ? 0 : -1) : net.slot % 2 === 1 ? 1 : -1;
        run.step({ ...neutral, gas: 1, steer }, 2, rivals);
      }
    }
    net.publish(run, now);
  }
}, 25);
