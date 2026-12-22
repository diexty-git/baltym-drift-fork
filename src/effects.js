import * as T from 'three';
import { clamp, mix, random } from './math.js';
import { canvasMap } from './geometry.js';
import { AXLES, TRACK, dimensions } from './dimensions.js';
import { headlamps } from './lights.js';

const layer = { depthWrite: false, transparent: true };

export function fallingSnow(scene, lights) {
  // Two repeating volumes in world space. Dust lives closer to the eye than
  // broad flakes, with a soft fade at both seams and at the glass.
  const n = 14000,
    rnd = random(752),
    geo = new T.BufferGeometry();
  const pos = new Float32Array(n * 3),
    seeds = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const width = i % 3 === 0 ? 14 : 36;
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = rnd() * width;
    seeds[i * 2] = width;
    seeds[i * 2 + 1] = rnd();
  }
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('seeds', new T.BufferAttribute(seeds, 2));
  const mat = new T.ShaderMaterial({
    ...layer,
    uniforms: {
      ...lights,
      clock: { value: 0 },
      height: { value: 1 },
      motion: { value: new T.Vector3() },
      street: { value: new T.Vector3() },
    },
    vertexShader: `
      ${headlamps}
      uniform float clock,height;
      uniform vec3 motion,street;
      attribute vec2 seeds;
      varying vec4 snow;
      varying vec4 tint;
      void main(){
        float width=seeds.x, v=seeds.y;
        float phase=clock*.84+position.y*3.;
        float fall=.67+v*.94;
        vec3 p=position+vec3(clock*.56+sin(phase)*.36,-clock*fall,clock*.15+cos(phase*.43)*.49);
        p=mod(p-cameraPosition+width*.5,width)-width*.5;
        vec3 pos=p+cameraPosition;
        vec4 mv=viewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*mv;
        float dist=-mv.z;
        if(dist<.66||pos.y<.027||dot(p,p)>width*width*.25){
           gl_Position=vec4(-2.,0.,0.,1.);gl_PointSize=1.;snow=tint=vec4(0.);return;
        }
        vec3 lamp=lightSpill(pos,vec3(0.,1.,0.),1.);
        vec3 beam=street-pos;
        float pole=dusk*pow(max(0.,1.-length(beam)*.072),2.);
        float bright=min(.93,lamp.r+lamp.b+.92*pole);
        float fade=1.-smoothstep(.36,.5,length(p)/width);
        float alpha=fade*smoothstep(.7,1.75,dist)*(.43+v*.56)*(.82-.23*dusk+bright);
        alpha*=smoothstep(.04,.47,pos.y);
        // Project a short shutter interval in the direction of relative travel.
        // The oncoming streaks fan out from the direction of motion on ice.
        float px=.5*height*projectionMatrix[1][1]/max(1.,dist);
        vec3 wind=vec3(.56+.3024*cos(phase),-fall,.15-.177*sin(phase*.43));
        vec3 velocity=mat3(viewMatrix)*(wind-motion);
        vec2 smear=(velocity.xy+velocity.z*mv.xy/dist)*px*.009;
        smear.y*=-1.;
        float blur=length(smear);
        smear*=min(1.,12./max(.001,blur));
        float rad=clamp(px*(.0037+.0069*v*v+bright*.0021),.83,3.58);
        if(width<16.) rad*=.81;
        gl_PointSize=min(20.,2.*rad+length(smear)+.84);
        snow=vec4(smear,gl_PointSize,rad);
        vec3 hue=mix(vec3(.955,.987,1.),vec3(.76,.855,.98),dusk)+lamp*.77+pole*vec3(.89,.55,.29);
        tint=vec4(hue,alpha/(1.+min(blur,12.)*.068));
      }`,
    fragmentShader: `
      varying vec4 snow;
      varying vec4 tint;
      void main(){
        vec2 d=(gl_PointCoord-.5)*snow.z;
        vec2 len=snow.xy;
        float ratio=clamp(dot(d,len)/max(.0001,dot(len,len)),-.5,.5);
        float metric=length(d-len*ratio)/snow.w;
        float falloff=1.-smoothstep(.03,1.07,metric);
        gl_FragColor=vec4(tint.rgb,tint.a*falloff);
      }`,
  });
  const snow = new T.Points(geo, mat);
  snow.frustumCulled = false;
  snow.renderOrder = 12;
  scene.add(snow);
  let span = 780;
  snow.onBeforeRender = (renderer) => {
    const target = renderer.getRenderTarget();
    mat.uniforms.height.value = target ? target.height : span;
  };
  return {
    snow,
    update(dt, amount, height, car, pole) {
      const u = mat.uniforms;
      u.clock.value += dt;
      span = clamp(height, 440, 1620);
      u.motion.value.set(car?.vx || 0, 0, car?.vz || 0);
      if (pole) u.street.value.set(pole.x, pole.h, pole.z);
      else u.street.value.set(0, 120, 0);
      geo.setDrawRange(0, Math.floor(n * clamp(amount)));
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
  constructor(scene, lights, capacity = 540) {
    const geometry = new T.BufferGeometry(),
      m = new T.ShaderMaterial({
        ...layer,
        uniforms: {
          ...lights,
          uMap: { value: powderMap() },
          res: { value: 700 },
          reflected: { value: 0 },
          hue: { value: new T.Color() },
        },
        vertexShader: `
        ${headlamps}
        attribute vec4 data;
        uniform float res,reflected;
        varying vec4 state;
        varying vec3 ice,light;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*mv;
          state=data;
          light=lightSpill(position,vec3(0.,1.,0.),1.);
          gl_PointSize=clamp(data.x*res/max(1.,-mv.z),1.,310.);
          state.y*=smoothstep(.3,1.4,-mv.z)*mix(1.,.34*smoothstep(2.7,7.,-mv.z),reflected);
          // World elevation across the billboard, including camera roll.
          // Fade the plume before it intersects the flat ice.
          float metric=gl_PointSize*2.*max(1.,-mv.z)/max(1.,res);
          ice=vec3(position.y,metric*viewMatrix[1][0]/projectionMatrix[1][1],-metric*viewMatrix[1][1]/projectionMatrix[1][1]);
        }`,
        fragmentShader: `
        varying vec4 state;
        varying vec3 ice,light;
        uniform sampler2D uMap;
        uniform vec3 hue;
        void main(){
          vec2 v=(gl_PointCoord-.5);
          float s=sin(state.z),c=cos(state.z);
          vec2 t=mat2(c,-s,s,c)*v+.5;
          float edge=length(v);
          float alpha=texture2D(uMap,t).a*(1.-smoothstep(.32,.495,edge));
          float elevation=ice.x+dot(v,ice.yz);
          vec3 tint=hue;
          if(state.w>1.5){
            float veil=texture2D(uMap,vec2(.38,.61)+v*.78).a;
            alpha=mix(alpha,veil*.61,.46)*(1.-smoothstep(.17,.49,edge));
            tint=mix(hue,vec3(.64,.72,.81),.48);
          }else if(state.w>.5) {
            // A tumbling chip with two facets, softened over one pixel.
            vec2 shard=t-.5;
            float rim=max(abs(shard.x)*1.23+.48*abs(shard.y),abs(shard.y+.29*shard.x)*1.52);
            alpha=1.-smoothstep(.28,.51,rim);
            tint*=.61+.47*smoothstep(-.2,.12,shard.y-.7*shard.x);
          }else {
            tint*=.65+.29*alpha+.11*smoothstep(.08,.8,elevation);
            alpha*=smoothstep(.0,.11,elevation)*(1.-smoothstep(.73,1.96,elevation));
          }
          gl_FragColor=vec4(tint+light*.71,state.y*alpha);
          #include <colorspace_fragment>
        }`,
      });
    this.material = m;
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
    this.fumes = new WeakMap();
  }
  reset() {
    for (const item of this.queue) item.alive = false;
    this.fumes = new WeakMap();
    this.group.geometry.setDrawRange(0, 0);
  }
  particle() {
    const it = this.queue[this.index];
    this.index = (this.index + 1) % this.count;
    it.alive = true;
    it.age = 0;
    it.rot = Math.random() * 6.28;
    it.kind = 0;
    it.bounced = false;
    return it;
  }
  // Condensation leaves the actual pipe with some of the car's velocity.
  // Air drag and wind separate it from the car and make a rising idle plume.
  exhaust(car, dt, weight, s, c, offset, model) {
    const rpm = clamp(((car.rpm || 900 + car.speed * 180) - 900) / 5200);
    const amount = (this.fumes.get(car) || 0) + dt * (19 + 12 * rpm) * Math.sqrt(weight);
    this.fumes.set(car, amount % 1);
    const rnd = Math.random;
    for (let i = 0; i < Math.floor(amount); i++) {
      const p = this.particle();
      const size = dimensions(model),
        x = size.pipe,
        z = size.tail + offset,
        age = (dt * (i + rnd())) / Math.floor(amount);
      const flow = 1.44 + rpm * 1.4 + rnd() * 0.56;
      p.kind = 2;
      p.x = car.x + x * c - z * s - car.vx * age;
      p.z = car.z + x * s + z * c - car.vz * age;
      p.y = 0.202 - size.tail * car.pitch + x * car.roll - 0.009 * (car.spec?.trim ?? 0);
      p.vx = 0.53 * car.vx - s * flow + 0.25 * (rnd() - 0.5);
      p.vz = 0.53 * car.vz + c * flow + 0.24 * (rnd() - 0.5);
      p.vy = 0.085 + rnd() * 0.13;
      p.size = 0.104 + rnd() * 0.09;
      p.grow = 0.72 + 0.48 * rnd();
      p.ttl = 1.23 + rnd() * 0.67;
      p.alpha = 0.166 + 0.07 * rnd() + 0.095 * rpm;
    }
  }
  scatter(hit, car, weight) {
    const rnd = Math.random;
    const count = Math.min(27, Math.ceil((5 + hit.strength * 24) * weight));
    for (let i = 0; i < count; i++) {
      const p = this.particle(),
        stone = i % 3 !== 0;
      const dx = hit.x - car.x,
        dz = hit.z - car.z;
      p.kind = stone ? 1 : 0;
      p.x = hit.x + (rnd() - 0.5) * 0.51;
      p.z = hit.z + (rnd() - 0.5) * 0.51;
      p.y = 0.09 + rnd() * 0.23;
      p.vx = 0.21 * car.vx + dx * rnd() * 0.75 + (rnd() - 0.5) * 3;
      p.vz = 0.21 * car.vz + dz * rnd() * 0.75 + (rnd() - 0.5) * 3;
      p.vy = stone ? 1.2 + 3.95 * rnd() : 0.35 + rnd() * 0.84;
      p.size = stone ? 0.047 + rnd() * 0.143 : 0.48 + rnd() * 0.48;
      p.grow = stone ? 0 : 1.35;
      p.ttl = stone ? 1.1 + rnd() * 0.32 : 1 + rnd() * 0.58;
      p.alpha = stone ? 0.97 : 0.47;
    }
  }
  emit(car, dt, weight = 1, hit = null, offset = 0, model = 0) {
    if (!dt) return;
    const sin = Math.sin(car.yaw),
      cos = Math.cos(car.yaw),
      rnd = Math.random;
    this.exhaust(car, dt, weight, sin, cos, offset, model);
    if (hit && car.speed > 0.92) this.scatter(hit, car, weight);
    const drift = clamp(Math.abs(car.beta) * 1.28 + car.spin * 0.56 + car.hand * 0.8 + car.off * 0.94);
    const speed = clamp(car.speed / 10);
    const strength = speed * (0.052 + drift);
    let count = 171 * strength * dt * weight;
    count = Math.floor(count) + (rnd() < count % 1 ? 1 : 0);
    for (let i = 0; i < count; i++) {
      const it = this.particle();
      const side = rnd() < 0.5 ? 1 : -1,
        rear = car.off < 0.09 || rnd() < 0.62;
      const x = side * (TRACK[+rear] + 0.043),
        z = AXLES[+rear] + 0.032 + offset;
      const stone = rnd() < 0.245;
      const kick =
        (rear ? -car.v * 0.25 : side * car.off) * (rnd() * 0.35 + 0.79) + side * (0.6 + rnd() * 0.84);
      const rpm = (car.spin * 4 + 1.23) * rnd();
      // Distribute emission along the tyre's actual arc since the previous
      // frame. This avoids clumps during a fast change of lock on a phone.
      const k = ((i + rnd()) / count) * dt;
      const yaw = car.yaw - (car.r || 0) * k;
      const c = Math.cos(yaw),
        s = Math.sin(yaw);
      it.x = car.x + x * c - z * s - car.vx * k;
      it.y = 0.089;
      it.z = car.z + x * s + z * c - car.vz * k;
      it.vx = 0.19 * car.vx + kick * c - rpm * s;
      it.vz = 0.19 * car.vz + kick * s + rpm * c;
      it.vy = stone ? rnd() * 3.4 : 0.19 + rnd() * (0.28 + drift * 0.72);
      it.size = stone ? 0.021 + rnd() * 0.049 : 0.31 + rnd() * 0.47;
      it.grow = stone ? 0 : 1.24 + rnd() * 1.1;
      it.ttl = stone ? 0.41 + rnd() * 0.44 : 0.66 + rnd() * 0.98;
      it.alpha = stone ? 0.85 : 0.205 + rnd() * 0.34;
      it.kind = stone ? 1 : 0;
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
      if (it.kind === 1) {
        it.vy -= dt * 9.81;
        if (it.y < 0.01 && !it.bounced) {
          it.y = 0.017;
          it.vy *= -0.25;
          it.vx *= 0.55;
          it.vz *= 0.55;
          it.bounced = true;
        }
      } else if (it.kind === 2) {
        const drag = Math.exp(-dt * 2.24);
        it.vx = it.vx * drag + Math.sin(it.rot + it.age * 2.6) * dt * 0.58;
        it.vz = it.vz * drag + Math.cos(it.rot - it.age * 2.4) * dt * 0.54;
        it.vy += dt * 0.54;
      } else {
        // Fine powder entrains air and loses its initial sideways velocity.
        const drag = Math.exp(-dt * 1.51);
        it.vx = (it.vx - 0.78) * drag + 0.78;
        it.vz = (it.vz - 0.19) * drag + 0.19;
        it.vy *= Math.exp(-dt * 0.89);
      }
      this.position.setXYZ(count, it.x, it.y, it.z);
      this.data.setXYZW(
        count,
        it.size + it.age * it.grow,
        it.alpha * (1 - t) ** 1.55,
        it.rot + (it.kind === 1 ? 8.9 : 0.56) * it.age,
        it.kind
      );
      count++;
    }
    this.position.needsUpdate = true;
    this.data.needsUpdate = true;
    this.group.geometry.setDrawRange(0, count);
    this.group.material.uniforms.res.value = height;
    this.group.material.uniforms.hue.value.set([0xfff8ee, 0xf4fbff, 0xffe4cd, 0x94abcc][theme]);
  }
}

export class Tracks {
  constructor(scene, lights) {
    this.capacity = 6144;
    this.count = 0;
    this.top = 0;
    this.previous = new Map();
    const geometry = new T.BufferGeometry();
    const p = (this.position = new T.BufferAttribute(new Float32Array(this.capacity * 12), 3).setUsage(
      T.DynamicDrawUsage
    ));
    const fade = (this.fade = new T.BufferAttribute(new Float32Array(this.capacity * 16), 4).setUsage(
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
      uniforms: { now: { value: 0 }, dusk: lights.dusk },
      vertexShader: `
        uniform float now;
        attribute vec4 fade;
        varying vec4 imprint;
        void main(){
          float corner=mod(float(gl_VertexID),4.);
          imprint=vec4((corner==1.||corner==2.)?1.:-1.,
            fade.x*(1.-smoothstep(7.,17.,now-fade.y)),fade.z,fade.w);
          gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec4 imprint;
        uniform float dusk;
        void main(){
          float x=abs(imprint.x);
          float aa=clamp(fwidth(imprint.x),.028,.28);
          float core=1.-smoothstep(.55-aa,.66+aa,x);
          float ripple=sin(imprint.z*10.6+imprint.x*1.91)*sin(imprint.z*4.17);
          float ridge=1.-smoothstep(.0,.18+aa,abs(x-.736+.057*ripple));
          // Narrow centre grooves and staggered V-shaped winter tread.
          // Fade the tread at distance instead of letting it shimmer.
          float grooves=1.-smoothstep(.015,.068+aa,abs(x-.245));
          float stride=imprint.z*8.6+.63*x;
          float tread=1.-smoothstep(.0,.19,abs(fract(stride)-.5));
          float detail=(1.-smoothstep(.19,.74,fwidth(stride)))*(1.-imprint.w*.86);
          float ink=(.67+.135*imprint.w+.07*ripple)-(grooves*.41+tread*.32)*detail;
          vec3 ice=mix(vec3(.13,.24,.34),vec3(.030,.070,.14),dusk);
          vec3 lip=mix(vec3(.924,.981,1.),vec3(.465,.58,.72),dusk);
          float start=smoothstep(.0,.68,imprint.z);
          gl_FragColor=vec4(mix(ice,lip,ridge),imprint.y*start*(core*ink+(.31+.19*ripple)*ridge));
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
  push(car, key, offset = 0) {
    const before = this.previous.get(key);
    const gap = before ? Math.hypot(car.x - before.x, car.z - before.z) : 0;
    if (before && gap < 0.16) return;
    const c = Math.cos(car.yaw),
      s = Math.sin(car.yaw);
    const curr = { x: car.x, z: car.z, wheels: [] };
    const slip = clamp(Math.abs(car.beta) + car.spin * 0.68 + car.hand * 0.67);
    const emit = gap > 0.1 && gap < 2.85;
    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1,
        rear = i > 1;
      const axle = AXLES[+rear] + offset;
      const x = car.x + side * TRACK[+rear] * c - s * axle,
        z = car.z + side * TRACK[+rear] * s + c * axle;
      const angle = car.yaw + (rear ? 0 : side < 0 ? car.steerL : car.steerR);
      const dx = 0.17 * Math.cos(angle),
        dz = 0.17 * Math.sin(angle);
      const edge = { x, z, dx, dz, length: 0 };
      curr.wheels.push(edge);
      if (!emit) continue;
      const a = before.wheels[i];
      const base = this.top * 4,
        p = this.position;
      edge.length = a.length + Math.hypot(x - a.x, z - a.z);
      const amount = rear ? 0.2 + 0.32 * slip : 0.102 + 0.106 * slip;
      p.setXYZ(base, a.x - a.dx, 0.011, a.z - a.dz);
      p.setXYZ(base + 1, a.x + a.dx, 0.011, a.z + a.dz);
      p.setXYZ(base + 2, x + dx, 0.011, z + dz);
      p.setXYZ(base + 3, x - dx, 0.011, z - dz);
      for (let j = 0; j < 4; j++)
        this.fade.setXYZW(base + j, amount, this.now, j < 2 ? a.length : edge.length, slip);
      this.top = (this.top + 1) % this.capacity;
      this.count = Math.min(this.capacity, this.count + 1);
    }
    if (emit) {
      // Four neighbouring quads are written together. Capacity is a multiple of four.
      const from = (this.top || this.capacity) - 4;
      this.position.addUpdateRange(from * 12, 48);
      this.fade.addUpdateRange(from * 16, 64);
      this.dirty = true;
    }
    this.previous.set(key, curr);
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
