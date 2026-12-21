import * as T from 'three';
import { Batch, canvasMap } from './geometry.js';
import { random, TAU } from './math.js';
import { WEATHER } from './sky.js';

// R = worn surface, G = scratches, B = compacted tyre marks.
export function iceMap() {
  return canvasMap(
    1024,
    1024,
    (g, w, h) => {
      const rand = random(432);
      g.fillStyle = '#7f0000';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 14000; i++) {
        const x = rand() * w,
          y = rand() * h,
          r = rand() ** 4 * 10 + 0.7;
        const val = rand() < 0.54 ? 255 : 0;
        g.fillStyle = 'rgba(' + val + ',0,0,' + (0.03 + rand() * 0.22) + ')';
        g.fillRect(x, y, r * 0.5, r * 0.6);
      }
      for (let i = 0; i < 1100; i++) {
        let x = rand() * w,
          y = rand() * h,
          len = rand() ** 3 * 154 + 6,
          a = rand() * TAU;
        g.beginPath();
        g.moveTo(x, y);
        for (let j = 0; j < 6; j++) {
          x += (Math.sin(a) * len) / 6;
          y += (Math.cos(a) * len) / 6;
          g.lineTo(x, y);
          a += (rand() - 0.5) * 0.21;
        }
        g.lineWidth = 0.6 + rand() * 1.2;
        g.strokeStyle = 'rgba(169,255,0,' + (0.13 + rand() * 0.59) + ')';
        g.stroke();
      }
      for (let i = 0; i < 28; i++) {
        let x = rand() * w,
          y = rand() * h,
          a = rand() * TAU;
        for (let k = 0; k < 42; k++) {
          a += (rand() - 0.5) * 0.49;
          const len = rand() * 16;
          g.beginPath();
          g.moveTo(x, y);
          x += Math.sin(a) * len;
          y += Math.cos(a) * len;
          g.lineTo(x, y);
          g.lineWidth = 0.9 + rand() * 0.7;
          g.strokeStyle = 'rgba(230,255,0,' + 0.28 * (1 - k / 42) + ')';
          g.stroke();
        }
      }
      for (let j = 0; j < 18; j++) {
        let radius = 380 + rand() * 1700,
          a = rand() * TAU;
        const x = rand() * w + Math.cos(a) * radius,
          y = rand() * h + Math.sin(a) * radius;
        for (let i = 0; i < 6; i++) {
          g.beginPath();
          g.arc(x, y, radius + i * 2.5, 0, TAU);
          g.strokeStyle = 'rgba(90,0,255,' + (0.047 + rand() * 0.15) + ')';
          g.lineWidth = 1 + rand() * 4;
          g.stroke();
        }
      }
    },
    { srgb: false, repeat: true }
  );
}

const vert = `
  uniform mat4 uMatrix;
  varying vec2 vUv;
  varying vec3 p;
  varying vec4 refl;
  void main(){
    p=(modelMatrix*vec4(position,1.)).xyz;
    vUv=uv;
    refl=uMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`;
const frag = `
  varying vec2 vUv;
  varying vec3 p;
  varying vec4 refl;
  uniform sampler2D scratches, snowNormal, heightTex, mirrorTex;
  uniform vec3 sun, snowColor,fogColor,sunTint;
  uniform float surface,mirrorPower,haze,dusk;
  uniform vec4 carLight;
  uniform vec2 beam;
  uniform vec3 poles;
  void main(){
    vec3 cam=cameraPosition-p;
    float dist=length(cam);
    vec3 eye=cam/dist;
    vec2 q=p.xz;
    vec3 grain=texture2D(scratches,q*.105).rgb;
    vec3 micro=texture2D(scratches,q.yx*.372+vec2(.41,.09)).rgb;
    vec3 tiny=texture2D(snowNormal,q*.53).xyz*2.-1.;
    vec3 n=texture2D(snowNormal,q*.0881).xyz*2.-1.;
    float flake=texture2D(heightTex,q.yx*.066).r;
    float h=texture2D(heightTex,q*.0165).r;
    float edge=abs(vUv.x*2.-1.);
    float worn=texture2D(scratches,vUv*vec2(1.3,1.1)).b;
    float powder=smoothstep(.28,.8,.5*flake+.39*h+edge*.58-.19+tiny.y*.35);
    if(surface<.5)powder=1.;
    if(surface>1.5)powder=smoothstep(.48,.76,flake*.32+.59*h+tiny.y*.32)*.72;
    if(surface>.5 && surface<1.5)powder=max(powder,smoothstep(.88,1.,edge));
    vec3 snowN=normalize(vec3(tiny.x*.76+n.x,1.,-(tiny.y*.76+n.y)));
    vec3 iceN=normalize(vec3(tiny.x*.031+n.x*.051,1.,tiny.y*.031+n.y*.051));
    float lit=dot(sun,snowN)*.54+.78;
    vec3 diffuse=snowColor*(.98+.24*(flake-.47)+.17*(h-.55))*lit;
    vec3 base=snowColor*vec3(.428,.556,.67)*(.92+.23*flake+.3*(grain.r-.5));
    float view=clamp(dot(eye,iceN),0.,1.);
    float fres=pow(1.-view,3.);
    vec3 reflection=fogColor;
    if(mirrorPower>.5){
      vec2 st=refl.xy/max(refl.w,.0001);
      st+=(iceN.xz+vec2(micro.r-.5,grain.r-.5)*.015)*vec2(.36,.81);
      float strength=1.34+powder*2.34+flake*.69+.39*grain.r;
      reflection=textureLod(mirrorTex,clamp(st,.002,.998),strength).rgb;
    }
    vec3 R=reflect(-eye,iceN);
    float sunD=max(dot(R,sun),0.);
    float spec=pow(sunD,119.)*.55+pow(sunD,460.)*.85+pow(sunD,16.)*.13;
    vec3 ice=mix(base,reflection,(.21+.43*fres)*mirrorPower);
    ice+=sunTint*spec*(.56+micro.r*.37);
    float highlights=(.63*grain.g+.31*micro.g);
    ice+=vec3(.43,.54,.57)*highlights;
    ice*=1.-.27*grain.b-.083*micro.b;
    if(surface>.5 && surface<1.5) {
      float path=vUv.x+.058*sin(vUv.y*1.74)+.038*sin(vUv.y*.77+1.);
      float furrow=.5+.5*cos(path*86.);
      float rut=1.-smoothstep(.004,.023,abs(abs(path-.51)-.034));
      ice*=.99-.057*pow(furrow,9.)-.20*worn-.08*rut*(.6+grain.r);
    }
    vec3 finalColor=mix(ice,diffuse,powder);
    if(surface>.5 && surface<1.5){
      // Pole positions are periodic along the centreline. Their soft spill and
      // long, broken highlights need no per-pole lighting or extra render pass.
      float s=vUv.y*24.+6.;
      float ds=mod(s+poles.x*.5,poles.x)-poles.x*.5;
      float dx=(1.-edge)*poles.y;
      float pool=1.-smoothstep(1.,13.2,length(vec2(ds,(dx-2.)*1.06)));
      float glint=exp(-abs(ds)*.12)*exp(-abs(dx-2.+n.x*3.1)*.82)*(.32+grain.r+.33*grain.g);
      finalColor+=vec3(1.,.69,.37)*poles.z*(pool*.49+glint);
      float lip=1.-smoothstep(.0,2.13,dx-1.6+tiny.x*.55);
      finalColor*=1.-.29*lip;
    }
    vec2 delta=q-carLight.xy;
    float f=dot(delta,carLight.zw);
    float dx=abs(dot(delta,vec2(-carLight.w,carLight.z)));
    float head=smoothstep(.1,2.8,f)*(1.-smoothstep(2.,10.+dusk*13.,f));
    float cone=1.-smoothstep(.22,.69+.20*max(0.,f),abs(dx-.62));
    float rear=(1.-smoothstep(.0,2.7,abs(f+2.14)))*(1.-smoothstep(.0,.9,abs(dx-.59)));
    finalColor+=mix(vec3(1.,.64,.26),vec3(.49,.82,1.),beam.x)*cone*head*(.19+dusk*.39);
    finalColor+=vec3(.43,.014,.004)*rear*(.16+beam.y*.55+dusk*.13);
    float fog=1.-exp(-haze*haze*dist*dist);
    gl_FragColor=vec4(mix(finalColor,fogColor,fog),1.);
    #include <colorspace_fragment>
  }`;

export function makeIce(maps, lighting, mirror, scene) {
  maps.scratches = iceMap();
  maps.scratches.userData.shared = true;
  const uniforms = {
    scratches: { value: maps.scratches },
    snowNormal: { value: maps.normal },
    heightTex: { value: maps.disp },
    mirrorTex: { value: mirror.rt.texture },
    uMatrix: { value: mirror.matrix },
    sun: { value: lighting.sun },
    surface: { value: 0 },
    snowColor: { value: new T.Color() },
    fogColor: { value: new T.Color() },
    sunTint: { value: new T.Color() },
    haze: { value: 0.003 },
    dusk: { value: 0 },
    poles: { value: new T.Vector3() },
    carLight: { value: new T.Vector4() },
    beam: { value: new T.Vector2() },
    mirrorPower: { value: 1 },
  };
  maps.ice = uniforms;
  const groundMat = new T.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    side: T.DoubleSide,
  });
  const roadMat = new T.ShaderMaterial({
    uniforms: { ...uniforms, surface: { value: 1 } },
    vertexShader: vert,
    fragmentShader: frag,
    side: T.DoubleSide,
  });
  const ground = new T.Mesh(new T.PlaneGeometry(1700, 1700), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const road = new T.Mesh(new T.BufferGeometry(), roadMat);
  scene.add(road);
  function set(track, theme, showroom) {
    const wx = WEATHER[theme];
    uniforms.surface.value = showroom ? 2 : 0;
    ground.position.set(showroom ? 0 : track.cx, showroom ? 0 : -0.064, showroom ? 0 : track.cz);
    uniforms.snowColor.value.set(wx.snow);
    uniforms.fogColor.value.set(wx.fog);
    uniforms.haze.value = scene.fog.density;
    uniforms.sunTint.value.set(wx.sun);
    uniforms.dusk.value = theme === 3 ? 1 : 0;
    uniforms.poles.value.set(
      track.spacing * (theme === 3 ? 1 : 2),
      track.half + 1.72,
      theme === 3 ? 0.43 : theme === 2 ? 0.115 : 0.024
    );
    road.visible = !showroom;
    if (!showroom) {
      const ribbon = new Batch(roadMat);
      const p = (i, side) => {
        const a = track.at(i * track.ds, (track.half + 1.72) * side);
        return [a.x, 0, a.z];
      };
      for (let i = 0; i < track.n; i++) {
        const a = (i * track.ds) / 24,
          b = ((i + 1) * track.ds) / 24;
        ribbon.quad(p(i, -1), p(i, 1), p(i + 1, 1), p(i + 1, -1), 0xffffff, [
          [0, a],
          [1, a],
          [1, b],
          [0, b],
        ]);
      }
      road.geometry.dispose();
      road.geometry = ribbon.make();
    }
  }
  function light(car, cfg) {
    uniforms.carLight.value.set(car.x, car.z, Math.sin(car.yaw), -Math.cos(car.yaw));
    uniforms.beam.value.set(cfg.lights === 1 ? 1 : 0, Math.max(car.brake, car.hand));
    uniforms.mirrorPower.value = mirror.enabled ? 1 : 0;
  }
  return { road, ground, set, light, uniforms };
}
