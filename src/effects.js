import * as T from 'three';
import { clamp, mix, random, smooth } from './math.js';
import { canvasMap } from './geometry.js';

const layer = { depthWrite: false, transparent: true };
export function fallingSnow(scene) {
  const n = 1850,
    rnd = random(752),
    geo = new T.BufferGeometry(),
    pos = new Float32Array(n * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = rnd() * 36;
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  const mat = new T.ShaderMaterial({
    ...layer,
    uniforms: { clock: { value: 0 }, density: { value: 1 }, size: { value: 1 }, speed: { value: 0 } },
    vertexShader: `
      uniform float clock,size,speed;
      varying float a;
      void main(){
        vec3 p=position;
        float v=fract(position.x);
        p.x+=clock*.58+sin(clock+position.y)*.41;
        p.y-=clock*(.71+v*.92);
        p.z+=clock*.16;
        p=mod(p-cameraPosition+18.,36.)-18.;
        vec4 mv=viewMatrix*vec4(p+cameraPosition,1.);
        gl_Position=projectionMatrix*mv;
        float fade=1.-smoothstep(12.,18.,length(p));
        a=fade*smoothstep(0.,1.8,-mv.z)*(.45+v*.46);
        gl_PointSize=clamp(size*(9.+v*14.)/max(1.,-mv.z),1.,11.);
      }`,
    fragmentShader: `
      varying float a;
      void main(){
        vec2 d=gl_PointCoord-.5;
        float t=1.-smoothstep(.11,.49,length(d));
        gl_FragColor=vec4(.96,.982,1.,a*t);
      }`,
  });
  const snow = new T.Points(geo, mat);
  snow.frustumCulled = false;
  snow.renderOrder = 12;
  scene.add(snow);
  return {
    snow,
    update(dt, amount, height) {
      mat.uniforms.clock.value += dt;
      mat.uniforms.size.value = clamp(height / 800, 0.62, 1.55);
      geo.setDrawRange(0, Math.floor(n * amount));
    },
  };
}

function powderMap() {
  const rnd = random(35);
  return canvasMap(128, 128, (g, w, h) => {
    for (let i = 0; i < 170; i++) {
      const theta = rnd() * 6.28,
        r = rnd() ** 1.17 * 47;
      const x = 64 + Math.cos(theta) * r,
        y = 64 + Math.sin(theta) * r;
      const grad = g.createRadialGradient(x, y, 0, x, y, 6 + rnd() * 15);
      grad.addColorStop(0, 'rgba(255,255,255,.39)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(x - 24, y - 24, 48, 48);
    }
  });
}

export class Spray {
  constructor(scene, capacity = 360) {
    const geometry = new T.BufferGeometry(),
      m = new T.ShaderMaterial({
        ...layer,
        uniforms: { uMap: { value: powderMap() }, res: { value: 700 }, hue: { value: new T.Color() } },
        vertexShader: `
        attribute vec4 data;
        uniform float res;
        varying vec4 state;
        varying vec3 ice;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*mv;
          state=data;
          gl_PointSize=clamp(data.x*res/max(1.,-mv.z),1.,310.);
          state.y*=smoothstep(.3,1.4,-mv.z);
          // World elevation across the billboard, including camera roll.
          // Fade the plume before it intersects the flat ice.
          float metric=gl_PointSize*2.*max(1.,-mv.z)/max(1.,res);
          ice=vec3(position.y,metric*viewMatrix[1][0]/projectionMatrix[1][1],-metric*viewMatrix[1][1]/projectionMatrix[1][1]);
        }`,
        fragmentShader: `
        varying vec4 state;
        varying vec3 ice;
        uniform sampler2D uMap;
        uniform vec3 hue;
        void main(){
          vec2 v=(gl_PointCoord-.5);
          float s=sin(state.z),c=cos(state.z);
          vec2 t=mat2(c,-s,s,c)*v+.5;
          float edge=length(v);
          float alpha=texture2D(uMap,t).a*(1.-smoothstep(.32,.495,edge));
          float elevation=ice.x+dot(v,ice.yz);
          if(state.w>.5) alpha=1.-smoothstep(.1,.48,edge);
          else alpha*=smoothstep(0.,.16,elevation);
          gl_FragColor=vec4(hue,state.y*alpha);
          #include <colorspace_fragment>
        }`,
      });
    this.group = new T.Points(geometry, m);
    this.group.frustumCulled = false;
    this.group.renderOrder = 8;
    scene.add(this.group);
    this.count = capacity;
    this.queue = Array.from({ length: capacity }, () => ({ alive: false }));
    this.position = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage);
    this.data = new T.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('position', this.position);
    geometry.setAttribute('data', this.data);
    this.index = 0;
  }
  reset() {
    for (const item of this.queue) item.alive = false;
    this.group.geometry.setDrawRange(0, 0);
  }
  emit(car, dt, weight = 1) {
    const sin = Math.sin(car.yaw),
      cos = Math.cos(car.yaw),
      rnd = Math.random;
    const drift = clamp(Math.abs(car.beta) * 1.28 + car.spin * 0.56 + car.hand * 0.8 + car.off * 0.94);
    const speed = clamp(car.speed / 10);
    const strength = speed * (0.038 + drift);
    let count = (170 * strength + 4) * dt * weight;
    count = Math.floor(count) + (rnd() < count % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const it = this.queue[this.index];
      this.index = (this.index + 1) % this.count;
      const smoke = strength < 0.025 || rnd() < 0.031;
      const side = rnd() < 0.5 ? 1 : -1,
        rear = car.off < 0.09 || rnd() < 0.62;
      const x = smoke ? -0.538 : side * 0.775,
        z = smoke ? 2.29 : rear ? 1.31 : -1.09;
      const stone = !smoke && rnd() < 0.37;
      const kick = smoke
        ? 0
        : (rear ? -car.v * 0.25 : side * car.off) * (rnd() * 0.35 + 0.79) + side * (0.6 + rnd() * 0.84);
      const rpm = smoke ? 1.02 : (car.spin * 4 + 1.23) * rnd();
      const k = rnd() * 0.043;
      it.alive = true;
      it.age = 0;
      it.x = car.x + x * cos - z * sin - car.vx * k;
      it.y = smoke ? 0.204 : 0.089;
      it.z = car.z + x * sin + z * cos - car.vz * k;
      it.vx = 0.15 * car.vx + kick * cos - rpm * sin;
      it.vz = 0.15 * car.vz + kick * sin + rpm * cos;
      it.vy = smoke ? 0.31 + rnd() * 0.23 : stone ? rnd() * 4 : 0.22 + rnd() * (0.34 + drift * 0.69);
      it.rot = rnd() * 6.28;
      it.size = smoke ? 0.216 : stone ? 0.028 + rnd() * 0.076 : 0.28 + rnd() * 0.45;
      it.grow = smoke ? 0.69 : stone ? 0 : 1.15 + rnd() * 0.97;
      it.ttl = smoke ? 1.34 : stone ? 0.41 + rnd() * 0.44 : 0.56 + rnd() * 0.96;
      it.alpha = smoke ? 0.25 : stone ? 0.84 : 0.25 + rnd() * 0.36;
      it.stone = stone;
    }
  }
  tick(dt, height, theme) {
    let count = 0;
    for (const it of this.queue) {
      if (!it.alive) continue;
      it.age += dt;
      if (it.age > it.ttl || it.y < 0) {
        it.alive = false;
        continue;
      }
      const t = it.age / it.ttl;
      it.x += (it.vx + it.age * 0.43) * dt;
      it.y += it.vy * dt;
      it.z += it.vz * dt;
      if (it.stone) it.vy -= dt * 9.4;
      this.position.setXYZ(count, it.x, it.y, it.z);
      this.data.setXYZW(
        count,
        it.size + it.age * it.grow,
        it.alpha * (1 - t) ** 1.55,
        it.rot + 0.56 * it.age,
        it.stone ? 1 : 0
      );
      count++;
    }
    this.position.needsUpdate = true;
    this.data.needsUpdate = true;
    this.group.geometry.setDrawRange(0, count);
    this.group.material.uniforms.res.value = height;
    this.group.material.uniforms.hue.value.set(theme === 3 ? 0xc2d6fe : 0xf4fbff);
  }
}

export class Tracks {
  constructor(scene) {
    this.capacity = 2800;
    this.count = 0;
    this.top = 0;
    this.previous = new Map();
    const geometry = new T.BufferGeometry();
    const p = (this.position = new T.BufferAttribute(new Float32Array(this.capacity * 12), 3).setUsage(
      T.DynamicDrawUsage
    ));
    const fade = (this.fade = new T.BufferAttribute(new Float32Array(this.capacity * 8), 2).setUsage(
      T.DynamicDrawUsage
    ));
    const index = [];
    for (let i = 0; i < this.capacity; i++) {
      const j = i * 4;
      index.push(j, j + 1, j + 3, j + 3, j + 1, j + 2);
    }
    geometry.setAttribute('position', p);
    geometry.setAttribute('fade', fade);
    geometry.setIndex(index);
    const m = new T.ShaderMaterial({
      ...layer,
      side: T.DoubleSide,
      uniforms: { now: { value: 0 } },
      vertexShader: `
        uniform float now;
        attribute vec2 fade;
        varying vec2 f;
        void main(){
          f.x=fade.x*(1.-smoothstep(5.,11.,now-fade.y));
          f.y=mod(float(gl_VertexID),4.);
          f.y=(f.y>0. && f.y<3.) ? 1. : 0.;
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec2 f;
        void main(){
          float k=1.-smoothstep(.34,.5,abs(f.y-.5));
          float s=.65+.35*smoothstep(.24,.47,abs(f.y-.5));
          gl_FragColor=vec4(.12,.21,.32,k*f.x*s);
        }`,
    });
    m.forceSinglePass = true;
    this.mesh = new T.Mesh(geometry, m);
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.clear();
  }
  clear() {
    this.top = 0;
    this.count = 0;
    this.previous.clear();
    this.now = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }
  push(car, key) {
    const before = this.previous.get(key);
    const gap = before ? Math.hypot(car.x - before.x, car.z - before.z) : 0;
    if (before && gap < 0.124) return;
    const c = Math.cos(car.yaw),
      s = Math.sin(car.yaw);
    const amount = 0.125 + clamp(Math.abs(car.beta) + car.spin * 0.67 + car.hand * 0.51) * 0.47;
    const current = { x: car.x, z: car.z };
    for (let side of [-1, 1]) {
      const x = car.x + side * 0.762 * c - s * 1.299,
        z = car.z + side * 0.762 * s + c * 1.299;
      const dx = 0.117 * c,
        dz = 0.117 * s;
      const edge = (current[side] = [x - dx, z - dz, x + dx, z + dz]);
      if (gap > 0.1 && gap < 2.5) {
        const a = before[side];
        let base = this.top * 4;
        const p = this.position;
        p.setXYZ(base, a[0], 0.012, a[1]);
        p.setXYZ(base + 1, a[2], 0.012, a[3]);
        p.setXYZ(base + 2, edge[2], 0.012, edge[3]);
        p.setXYZ(base + 3, edge[0], 0.012, edge[1]);
        for (let j = 0; j < 4; j++) this.fade.setXY(base + j, amount, this.now);
        this.top = (this.top + 1) % this.capacity;
        this.count = Math.min(this.capacity, this.count + 1);
        this.dirty = true;
      }
    }
    this.previous.set(key, current);
  }
  tick(dt) {
    this.now += dt;
    this.mesh.material.uniforms.now.value = this.now;
    if (this.dirty) {
      this.position.needsUpdate = true;
      this.fade.needsUpdate = true;
      this.mesh.geometry.setDrawRange(0, this.count * 6);
      this.dirty = false;
    }
  }
}
