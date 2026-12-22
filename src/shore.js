import * as T from 'three';
import { random, TAU } from './math.js';
import { timberMap, cottage } from './cottages.js';
import { Batch, canvasMap, matte, flat } from './geometry.js';
import { sectorCull } from './visibility.js';

// Small atlas of frost-laden spruces and bare birches. Each tree is a different
// branching pattern. All distant trees share one batch and one texture.
export function forestMap() {
  const rnd = random(7866);
  const map = canvasMap(1536, 768, (g) => {
    g.lineCap = 'round';
    const line = (x, y, u, v, size, c) => {
      g.lineWidth = size;
      g.strokeStyle = c;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(u, v);
      g.stroke();
    };
    for (let type = 0; type < 6; type++) {
      g.save();
      g.translate(type * 256, 0);
      g.beginPath();
      g.rect(3, 0, 250, 768);
      g.clip();
      if (type < 4) {
        const greens = ['#172f39', '#1e4145', '#1b3540', '#243b44'];
        const snow = ['#819aac', '#b5c6d7', '#e0edf2', '#eaf5f7'];
        const frost = [0.93, 0.7, 0.3, 0.96][type];
        const shape = [0.77, 1, 0.81, 0.99][type];
        line(128, 27, 128, 747, 7, '#4f4845');
        line(125, 27, 125, 747, 1.5, '#d4dcdf');
        for (let j = 0; j < 81; j++) {
          const y = (type === 2 ? 583 : 697) - j * (type === 2 ? 6.86 : 8.3);
          const x = 128 + 3 * Math.sin(j / 16);
          const br = (y / 692) ** 0.77;
          for (let side of [-1, 1]) {
            const reach = (0.31 + 0.68 * rnd()) * br * 122 * shape;
            const drop = (0.25 + rnd() * 0.41) * reach + 8;
            line(x, y, x + reach * side, y + drop, 2 + br * 4, greens[type]);
            const lit = rnd() < frost;
            for (let i = 0; i < 27; i++) {
              const t = i / 27,
                u = x + reach * t * side,
                v = y + drop * t + Math.sin(t * 3.14) * 11;
              const size = 5 + rnd() * 19 * (1.25 - t * 0.75) * Math.min(1, br + 0.35);
              const b = side * (1 + rnd() * 13);
              line(u, v - 5, u + b, v + size, 2 + rnd() * 5, greens[Math.floor(rnd() * 4)]);
              if (lit || rnd() < 0.4) {
                const snowLine = 3 + rnd() * 4;
                line(u - 1, v - 3, u + b, v - 3 + size * 0.56, snowLine, snow[0]);
                line(
                  u - 2,
                  v - 6,
                  u + b,
                  v - 7 + size * 0.55,
                  snowLine * 0.83,
                  snow[lit ? 1 + Math.floor(rnd() * 3) : 1]
                );
              }
            }
          }
        }
        line(128, 8, 128, 72, 4, '#839499');
        line(126, 8, 126, 72, 2, '#effaff');
      } else {
        const branch = (x, y, a, len, d) => {
          const u = x + Math.sin(a) * len,
            v = y - Math.cos(a) * len;
          line(x, y, u, v, Math.max(0.93, d * 1.28), d < 3 ? '#475963' : '#494746');
          if (d > 1) line(x - 1, y - 2, u - 1, v - 1, d * 0.84, '#d7e1e8');
          if (d > 0) {
            branch(u, v, a + (rnd() - 0.5) * 0.72, len * 0.82, d - 1);
            branch(u, v, a + (rnd() - 0.5) * 1.33, len * 0.74, d - 1);
          }
        };
        for (let i = 0; i < 3; i++) {
          const x = 48 + i * 77,
            y = 740,
            len = 323 + rnd() * 213;
          const dx = (rnd() - 0.5) * 44;
          line(x, y, x + dx, y - len, 7, '#374650');
          line(x - 2, y, x + dx - 2, y - len, 4, '#c7d4de');
          for (let j = 0; j < 21; j++) {
            const p = 0.39 + (0.59 * j) / 20;
            branch(x + dx * p, y - len * p, (j % 2 ? 1 : -1) * (0.18 + rnd() * 0.89), 27 + rnd() * 25, 4);
          }
        }
      }
      g.restore();
    }
  });
  map.userData.shared = true;
  return map;
}
export function buildShore(maps, theme = 0) {
  const root = new T.Group();
  const rnd = random(320 + theme);
  maps.forest ??= forestMap();
  const forest = new Batch(flat({ map: maps.forest, alphaTest: 0.38, alphaToCoverage: true }));
  const terrain = new Batch(matte());
  const facades = new Batch(flat({ map: timberMap() }));
  const shade = new Batch(flat({ map: maps.contact, transparent: true, depthWrite: false, opacity: 0.52 }));
  shade.mat.forceSinglePass = true;
  // Light skims the upper boughs. Keep the lower forest in cool shadow
  // even when the horizon behind it is the colour of the setting sun.
  forest.mat.onBeforeCompile = (shader) => {
    shader.uniforms.solar = maps.ice.sun;
    shader.uniforms.dusk = maps.ice.dusk;
    shader.vertexShader =
      'uniform vec3 solar;uniform float dusk;\n' +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
      vec3 sight=normalize((modelMatrix*vec4(position,1.)).xyz-cameraPosition);
      float silhouette=max(.0,dot(sight,solar));
      float tips=pow(silhouette,6.)*uv.y*uv.y;
      float lit=clamp(dot(normalize(normal.xz),solar.xz)*.36+.67,.0,1.);
      vColor.rgb*=mix(vec3(.33,.43,.58),vec3(.81,.87,.93),uv.y)*(.74+.44*lit);
      vColor.rgb+=vec3(.64,.294,.084)*tips*(1.-dusk*.84);
      `
      );
  };
  facades.mat.onBeforeCompile = (shader) => {
    shader.uniforms.dusk = maps.ice.dusk;
    shader.fragmentShader =
      'uniform float dusk;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      float pane=smoothstep(.38,.91,sampledDiffuseColor.r)*smoothstep(.11,.36,sampledDiffuseColor.r-sampledDiffuseColor.b);
      diffuseColor.rgb+=vec3(1.,.422,.106)*pane*dusk*1.9;`
      );
  };
  root.userData.adjust = (theme) => {
    forest.mat.color.set([0xecf6ff, 0xe7edf7, 0xffdfcb, 0x455b78, 0x6682a0][theme]);
    facades.mat.color.set([0xf4eff0, 0xe9f4ff, 0xffe3d8, 0x657689, 0x839ab3][theme]);
  };
  const buildings = new Batch(matte()),
    lamps = new Batch(flat());
  const snow = 0xd0ddeb;
  const towerColor = 0x524048;
  const base = (a) => 247 + 18 * Math.sin(a * 6) + 22 * Math.sin(a * 4 - 4);
  function rise(a, layer) {
    return layer === 0
      ? 0
      : layer === 1
        ? 1.23
        : layer === 2
          ? 5 + 3.4 * Math.sin(3 * a) + 2 * Math.sin(7 * a)
          : 17 + 12 * Math.sin(3 * a + 0.92) + 6 * Math.cos(a * 12) + 3 * Math.sin(a * 19.1);
  }
  for (let layer = 0; layer < 4; layer++) {
    const num = [631, 635, 746, 986][layer],
      r = [0, 12, 50, 113][layer];
    for (let i = 0; i < num; i++) {
      const a = (TAU * (i + rnd() * 0.8)) / num;
      const d = base(a) + rnd() * 16 + r;
      let y = rise(a, layer) - 1.2;
      const type = Math.floor(rnd() * 6);
      const h = (0.45 + 0.55 * rnd()) * (type > 3 ? 16 : 21) * (1 + Math.sin(17 * a) * 0.22);
      const w = h * (0.224 + 0.158 * rnd());
      const x = Math.cos(a) * d,
        z = Math.sin(a) * d,
        ax = Math.sin(a) * w,
        az = -Math.cos(a) * w;
      const u0 = (type + 0.003) / 6,
        u1 = (type + 0.997) / 6;
      const c = new T.Color().setScalar(0.55 + rnd() * 0.43).multiplyScalar(theme === 3 ? 0.34 : 1);
      const dark = c.clone().multiplyScalar(0.48);
      forest.quad(
        [x - ax, y, z - az],
        [x + ax, y, z + az],
        [x + ax, y + h, z + az],
        [x - ax, y + h, z - az],
        [dark, dark, c, c],
        [
          [u0, 0],
          [u1, 0],
          [u1, 1],
          [u0, 1],
        ]
      );
    }
    const point = (i, level) => {
      const a = (TAU * i) / 188;
      const d = base(a) + r + (level ? 14 : -19);
      return [Math.cos(a) * d, level ? rise(a, layer) + 1.6 : -0.32, Math.sin(a) * d];
    };
    for (let i = 0; i < 188; i++) {
      terrain.quad(point(i, 0), point(i + 1, 0), point(i + 1, 1), point(i, 1), layer === 0 ? snow : 0x7a909f);
    }
  }
  for (let i = 0; i < 47; i++) {
    const a = (TAU * i) / 47 + (rnd() - 0.5) * 0.093,
      d = base(a) - 6 - rnd() * 16;
    if ([0, 3, 4, 5, 8].includes(i % 9)) continue;
    const x = d * Math.cos(a),
      z = d * Math.sin(a),
      w = 5 + rnd() * 6,
      l = 6 + rnd() * 7,
      h = 2.6 + rnd() * 2.5;
    const timber = [0x704539, 0x895841, 0x526873, 0x553431, 0x39414b][i % 5];
    cottage(facades, buildings, forest, shade, { x, z, w, l, h, i, snow, timber });
  }
  // A red-and-white radio mast makes orientation legible across the lake.
  for (let a of [-1.37, 1.24]) {
    const x = 228 * Math.cos(a),
      z = 228 * Math.sin(a);
    for (let i = 0; i < 9; i++) {
      const col = i % 2 ? 0xf4e5e1 : 0xd23c29;
      buildings.pipe([x, i * 5, z], [x, i * 5 + 5, z], 0.79 - i * 0.065, col, 6, 0.72 - i * 0.065);
    }
    lamps.box(x, 45, z, 0.61, 0.59, 0.65, 0xff3830);
    for (let dir of [-1, 1])
      buildings.pipe([x, 35, z], [x + 34 * dir, 0.1, z + 12 * dir], 0.04, towerColor, 3);
  }
  facades.finish(root);
  shade.finish(root);
  terrain.finish(root);
  sectorCull(forest.finish(root), 63);
  sectorCull(buildings.finish(root), 54);
  lamps.finish(root);
  return root;
}
