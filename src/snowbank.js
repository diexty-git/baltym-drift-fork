import * as T from 'three';
import { sunOcclusion } from './sun-shadow.js';
import { headlamps } from './lights.js';
import { random, smooth } from './math.js';

// Use the same world-space snow grain, sun and light cones as the ice.
// The coordinates are metres. The crest is smooth and the cut face rougher.
export function bankMaterial(maps) {
  const {
    snowNormal,
    heightTex,
    snowColor,
    sun,
    sunTint,
    fogColor,
    haze,
    carLight,
    beam,
    blocker,
    lightsOn,
    dusk,
  } = maps.ice;
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    uniforms: {
      ...maps.sunShadow.uniforms,
      snowNormal,
      heightTex,
      snowColor,
      sun,
      sunTint,
      fogColor,
      haze,
      carLight,
      beam,
      blocker,
      lightsOn,
      dusk,
      fixtures: maps.ice.fixtures,
    },
    vertexShader: `
      varying vec3 p,n,col;
      varying vec2 compaction;
      void main(){
        p=position;
        compaction=uv;
        // Snow bulges along the lip, then settles when the car runs over it.
        float ridge=uv.y*(1.-uv.x);
        p.y-=max(0.,p.y-.013)*.86*uv.x;
        p.y+=ridge*.081;
        n=normal;
        col=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec3 p,n,col;
      varying vec2 compaction;
      uniform sampler2D snowNormal,heightTex;
      uniform vec3 snowColor,sun,sunTint,fogColor;
      uniform vec3 fixtures[2];
      uniform float haze;
      ${headlamps}
      ${sunOcclusion}
      void main(){
        vec2 q=p.xz+p.y*vec2(.21,.39);
        vec2 micro=texture2D(snowNormal,q*.51).xy*2.-1.;
        vec2 grain=texture2D(snowNormal,q*.165).xy*2.-1.;
        float h=texture2D(heightTex,q*.282).r;
        vec3 face=normalize(cross(dFdx(p),dFdy(p)));
        vec3 normal=normalize(mix(n,face,.72*max(compaction.x,compaction.y)));
        vec3 slope=normalize(normal+vec3(micro.x+grain.x,0.,micro.y+grain.y)*(.72-.3*compaction.x));
        float light=dot(slope,sun);
        float ao=.69+.32*smoothstep(.0,.36,p.y+.26*(h-.49));
        vec3 snow=snowColor*col*ao*(.88+.33*h);
        snow*=vec3(.68,.74,.85)+sunTint*(.065+.47*max(0.,light))+.13*light;
        snow*=1.-.20*compaction.x+.16*compaction.y*(1.-compaction.x);
        snow*=1.-vec3(1.,.87,.68)*castShade(p);
        if(dusk>.23){
          for(int i=0;i<2;i++){
            vec3 light=fixtures[i]-p;
            float d2=dot(light,light);
            float pool=1.-smoothstep(42.,258.,d2);
            float incidence=max(.0,dot(slope,normalize(light)));
            snow+=vec3(.23,.14,.069)*pool*dusk*(.27+.73*incidence)*ao;
          }
        }
        snow+=lightSpill(p,normal,.44)*(.5+h);
        float d=length(cameraPosition-p);
        gl_FragColor=vec4(mix(snow,fogColor,1.-exp(-haze*haze*d*d)),1.);
        #include <colorspace_fragment>
      }`,
  });
}

export function drift(bank, points, rnd, height = 1, scale = 1) {
  const cols = [
    [-0.48, -0.085],
    [-0.16, 0.017],
    [0.08, 0.124],
    [0.31, 0.38],
    [0.58, 0.595],
    [1.02, 0.69],
    [1.58, 0.55],
    [2.13, 0.31],
    [3.32, 0.123],
    [4.95, -0.118],
  ];
  // A shared vertex at each grid point lets the normals vary across the banks.
  const rows = points.length - 1,
    width = cols.length,
    base = bank.p.length / 3;
  const noise = random(198 + Math.round(points[0].rx * 30));
  const chunk = new T.IcosahedronGeometry(1, 0);
  const loose = [];
  for (let i = 0; i < rows; i++) {
    const p = points[i];
    const h = (0.78 + rnd() * 0.23 + 0.145 * Math.sin(p.s * 0.56) + 0.09 * Math.sin(p.s * 0.204)) * height;
    for (let j = 0; j < width; j++) {
      const [w, y] = cols[j],
        l = (w + (rnd() - 0.5) * 0.228) * scale;
      bank.p.push(p.x + l * p.rx, y * h * (0.88 + 0.21 * rnd()), p.z + l * p.rz);
      const shade = 0.885 + 0.13 * rnd();
      bank.col.push(shade, shade, shade);
      bank.uv.push(0, 0);
      if (j < width - 1) {
        const a = base + i * width + j,
          b = base + ((i + 1) % rows) * width + j;
        bank.idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    if (noise() < (rows > 300 ? 0.29 : 0.56)) {
      const amount = 1 + Math.floor(noise() * 5);
      for (let j = 0; j < amount; j++) {
        const w = noise() * 0.78 - 0.63,
          d = noise() * 1.27 - 0.63,
          r = 0.046 + noise() ** 2 * 0.151;
        loose.push([p.x + w * p.rx - d * p.rz, Math.max(0, w * 0.49) + 0.02, p.z + w * p.rz + d * p.rx, r]);
      }
    }
  }
  const pos = (i, j) => new T.Vector3().fromArray(bank.p, (base + ((i + rows) % rows) * width + j) * 3);
  // The narrow rear mirror and the ice share a continuous lower-resolution
  // crest. Reuse vertices so the optical views inherit the same snow dents.
  const coarse = (bank.opticalIndices ??= []);
  const step = rows > 500 ? 3 : 2;
  const profile = [0, 3, 5, 7, 9];
  for (let i = 0; i < rows; i += step) {
    const a = base + i * width;
    const b = base + (i + step >= rows ? 0 : i + step) * width;
    for (let j = 1; j < profile.length; j++) {
      const left = profile[j - 1],
        right = profile[j];
      coarse.push(a + left, b + left, a + right, b + left, b + right, a + right);
    }
  }
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < width; j++) {
      const v = pos(i + 1, j).sub(pos(i - 1, j)),
        u = pos(i, Math.min(width - 1, j + 1)).sub(pos(i, Math.max(0, j - 1)));
      const n = v.cross(u).normalize();
      if (n.y < 0) n.negate();
      bank.n.push(n.x, n.y, n.z);
    }
  for (const [x, y, z, r] of loose)
    bank.add(chunk, 0xfafcff, x, y, z, [0.37, noise() * 6.28, 0], new T.Vector3(1.2 * r, 0.66 * r, r));
  chunk.dispose();
}

// Contact is stored on the actual bank vertices. A small spatial index keeps
// edits local even on long circuits. No per-lap textures or geometry are added.
const cell = 5;
export class SnowPack {
  constructor(geometry) {
    this.position = geometry.attributes.position;
    this.pressure = geometry.attributes.uv.setUsage(T.DynamicDrawUsage);
    this.pressure.array.fill(0);
    this.cells = new Map();
    this.changed = false;
    const p = this.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < -0.045) continue;
      const key = Math.floor(p.getX(i) / cell) * 2048 + Math.floor(p.getZ(i) / cell);
      let group = this.cells.get(key);
      if (!group) this.cells.set(key, (group = []));
      group.push(i);
    }
  }
  clear() {
    if (!this.changed) return;
    this.pressure.array.fill(0);
    this.pressure.clearUpdateRanges();
    this.pressure.needsUpdate = true;
    this.changed = false;
  }
  press(car) {
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw),
      mid = car.spec?.bodyOffset || 0;
    const cx = car.x - s * mid,
      cz = car.z + c * mid;
    const p = this.position,
      a = this.pressure;
    let peak = 0,
      px = 0,
      pz = 0;
    for (let x = Math.floor((cx - 3.12) / cell); x <= Math.floor((cx + 3.12) / cell); x++) {
      for (let z = Math.floor((cz - 3.12) / cell); z <= Math.floor((cz + 3.12) / cell); z++) {
        const list = this.cells.get(x * 2048 + z);
        if (!list) continue;
        let min = Infinity,
          max = -1;
        for (const i of list) {
          const dx = p.getX(i) - cx,
            dz = p.getZ(i) - cz;
          const u = Math.abs(dx * s - dz * c) - 0.5 * (car.spec?.bodyLength ?? 4.13),
            v = Math.abs(dx * c + dz * s) - 0.832;
          const d = Math.max(u, v);
          if (d > 0.57) continue;
          const packed = 1 - smooth(-0.13, 0.34, d);
          const ridge = 1 - smooth(0.0, 0.29, Math.abs(d - 0.28));
          if (packed <= a.getX(i) + 0.004 && ridge <= a.getY(i) + 0.008) continue;
          const change = (packed - a.getX(i)) * Math.min(1, p.getY(i) * 6);
          if (change > peak) {
            peak = change;
            px = p.getX(i);
            pz = p.getZ(i);
          }
          a.setXY(i, Math.max(packed, a.getX(i)), Math.max(ridge, a.getY(i)));
          min = Math.min(min, i);
          max = i;
        }
        if (max >= min) {
          a.addUpdateRange(min * 2, (max - min + 1) * 2);
          a.needsUpdate = true;
          this.changed = true;
        }
      }
    }
    return peak > 0.042 ? { x: px, z: pz, strength: peak } : null;
  }
}
