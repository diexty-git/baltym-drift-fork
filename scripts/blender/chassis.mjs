// Write a local assembly jig for Blender. The artist-made panels are absent
// here by design. Their fixing points come from the same chassis as the game.
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { Color } from 'three';
import { Batch } from '../../src/geometry.js';
import { CARS, PAINT, cleanConfig } from '../../src/specs.js';
import { AXLES, TRACK, dimensions, mirrorMount, SCREEN } from '../../src/dimensions.js';
import { shell, pressing } from '../../src/body.js';
import { cabin } from '../../src/windows.js';
import { lamps } from '../../src/fascia.js';
import { cutRear, stays } from '../../src/luggage.js';
import { furnish } from '../../src/service.js';
import { axleTravel, hinges, powertrain, travel } from '../../src/hinges.js';
import { wheelGeo } from '../../src/wheels.js';

const dir = resolve('qa/coachwork');
await mkdir(dir, { recursive: true });
const batches = ['paint', 'trim', 'glass', 'driver', 'decals', 'metal', 'emissive', 'brakes', 'reversing'];
const cars = [];
for (const [model, car] of CARS.entries()) {
  const cfg = cleanConfig({
    model,
    paint: car.color,
    number: car.number,
    vinyl: [0, 1, 2][model],
    wing: [0, 1, 1][model],
  });
  const size = dimensions(model);
  const b = {
    cfg,
    size,
    low: false,
    classic: model === 1,
    wagon: model === 2,
    coachbuilt: true,
    workshop: true,
    cutRear,
    printOnSteel: true,
  };
  const { height, sideAt } = pressing(b);
  const groups = [];
  const pieces = new Map();
  const batch = () => Object.fromEntries(batches.map((key) => [key, new Batch()]));
  let zone;
  b.piece = (hinge, name) => {
    const id = zone + ' / ' + name;
    if (!pieces.has(id))
      pieces.set(id, { label: zone, hinge, name, draw: Object.assign(Object.create(b), batch()) });
    return pieces.get(id).draw;
  };
  for (const [label, fn] of [
    ['Chassis', shell],
    ['Cabin', cabin],
    ['Fittings', lamps],
    ['Interior', furnish],
  ]) {
    zone = label;
    fn(b.piece(0, label));
  }
  for (const { label, hinge, name, draw } of pieces.values()) {
    for (const key of batches) {
      const { p, n, col, uv, idx, joints } = draw[key];
      if (!idx.length) continue;
      const add = (key, indices, coords = uv) => {
        if (indices.length)
          groups.push({
            label: label === 'Interior' ? 'Cabin' : label,
            interior: label === 'Interior',
            key,
            name,
            hinge,
            travel: travel(name),
            running: powertrain(name),
            p,
            n,
            col,
            uv: coords,
            idx: indices,
            joints,
          });
      };
      if (key === 'paint' && uv.some((u) => u > 1.99)) {
        const wrapped = [],
          base = [];
        for (let i = 0; i < idx.length; i += 3)
          (uv[2 * idx[i]] > 1.99 ? wrapped : base).push(idx[i], idx[i + 1], idx[i + 2]);
        add(
          'wrap',
          wrapped,
          uv.map((u) => (u > 1.99 ? u - 2 : u))
        );
        add('paint', base);
      } else add(key, idx);
    }
  }
  const wheel = wheelGeo(cfg.wheels, null, false, model, true);
  const attr = (name) => Array.from(wheel.getAttribute(name).array);
  for (const { name, start, end } of wheel.userData.sections) {
    const indices = Array.from(wheel.index.array.slice(start, end));
    const verts = [...new Set(indices)];
    const remap = new Map(verts.map((v, i) => [v, i]));
    const take = (key, n) => {
      const all = attr(key);
      return verts.flatMap((i) => all.slice(i * n, (i + 1) * n));
    };
    groups.push({
      label: 'Wheel',
      key: 'wheel',
      name,
      p: take('position', 3),
      n: take('normal', 3),
      col: take('color', 3),
      uv: take('uv', 2),
      idx: indices.map((v) => remap.get(v)),
    });
  }
  const stations = (outer, inner) =>
    [
      0, 0.012, 0.026, 0.048, 0.082, 0.128, 0.2, 0.31, 0.46, 0.61, 0.73, 0.8, 0.847, 0.88, 0.907, 0.925, 0.94,
      0.964, 0.982, 1,
    ].map((t) => {
      const z = outer + (inner - outer) * t;
      return [t, ...sideAt(1, height(z), z)];
    });
  const sockets = {};
  for (const [z, y] of [
    [0.222, 0.802],
    [1.101, 0.802],
    [0.268, b.classic ? 0.762 : 0.703],
    [2.046, 0.653],
  ]) {
    sockets[z] = [-0.047, -0.032, -0.021, 0, 0.02, 0.027, 0.034, 0.039].map((v) => sideAt(1, y + v, z));
  }
  const data = {
    cfg,
    id: car.id,
    size,
    refColor: new Color(PAINT[cfg.paint][1]).toArray(),
    mirror: mirrorMount(b.classic, 1),
    sockets,
    axles: AXLES,
    track: TRACK,
    hinges: hinges(size),
    stays: b.wagon ? stays : null,
    layout: Array.from({ length: 67 }, (_, i) => travel(i)),
    axleTravel,
    engineParts: Array.from({ length: 67 }, (_, i) => i).filter(powertrain),
    groups,
    bonnet: stations(size.front, SCREEN.z + 0.025),
    boot: stations(size.rear, size.rearFoot - 0.043),
  };
  await writeFile(
    resolve(dir, car.id + '.json'),
    JSON.stringify(data, (_, v) => (typeof v === 'number' ? +v.toFixed(7) : v))
  );
  cars.push({ id: car.id, cfg });
  console.log(
    car.id,
    groups.reduce((n, g) => n + g.idx.length / 3, 0),
    'input triangles'
  );
}
if (!process.argv.includes('--mesh-only')) {
  const server = await createServer({ server: { host: '127.0.0.1', port: 5198, open: false, hmr: false } });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.route('**/print', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="ru"></html>' })
    );
    await page.goto(server.resolvedUrls.local[0] + 'print');
    await page.evaluate(async () => {
      await import('/node_modules/@fontsource/russo-one/cyrillic-400.css');
      await import('/node_modules/@fontsource/russo-one/latin-400.css');
      await document.fonts.load('32px "Russo One"', 'БАЛТЫМ DRIFT 66');
    });
    for (const { id, cfg } of cars) {
      const url = await page.evaluate(async (cfg) => {
        const { decalAtlas } = await import('/src/livery.js');
        return decalAtlas(cfg).image.toDataURL();
      }, cfg);
      await writeFile(resolve(dir, id + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    }
  } finally {
    await browser?.close();
    await server.close();
  }
}
