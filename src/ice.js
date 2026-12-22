import * as T from 'three';
import { Batch, canvasMap } from './geometry.js';
import { random, TAU } from './math.js';
import { headlamps, lampUniforms, placeLight } from './lights.js';
import { sunOcclusion } from './sun-shadow.js';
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
      g.lineCap = 'round';
      // Fine scoring left by groups of studs. Keep the scratches close to
      // each other, with gaps and slight curvature instead of random dashes.
      for (let i = 0; i < 178; i++) {
        const x = rand() * w,
          y = rand() * h;
        const a = rand() * TAU,
          u = Math.cos(a),
          v = Math.sin(a);
        const len = 20 + rand() ** 2 * 234;
        const bend = (rand() - 0.5) * len * 0.16;
        const rows = 2 + Math.floor(rand() * 6);
        for (let j = 0; j < rows; j++) {
          const offset = j * 1.97 + rand() * 1.84;
          const from = rand() * 0.56,
            to = Math.min(1, from + 0.16 + rand() * 0.71);
          g.beginPath();
          for (let k = 0; k < 7; k++) {
            const t = from + ((to - from) * k) / 6;
            const d = offset + bend * t * t + 0.34 * rand();
            g.lineTo(x + u * t * len - v * d, y + v * t * len + u * d);
          }
          g.lineWidth = 0.54 + rand() * 0.76;
          g.strokeStyle = 'rgba(178,255,0,' + (0.11 + rand() * 0.52) + ')';
          g.stroke();
        }
      }
      // Narrow pale inclusions in the ice fork and taper. The darker wall
      // beside each fissure is encoded separately from the white crystals.
      function fissure(x, y, a, pieces, width) {
        for (let j = 0; j < pieces; j++) {
          const step = 1 - j / pieces;
          const len = (3 + rand() * 24) * Math.min(width, 1.4);
          a += (rand() - 0.5) * 0.87;
          const dx = Math.sin(a) * len,
            dy = Math.cos(a) * len;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + dx, y + dy);
          g.lineWidth = 0.55 + width * step * 2.3;
          g.strokeStyle = 'rgba(28,0,88,' + 0.59 * step + ')';
          g.stroke();
          g.lineWidth = 0.41 + width * step * 0.7;
          g.strokeStyle = 'rgba(198,255,0,' + 0.82 * step + ')';
          g.stroke();
          x += dx;
          y += dy;
          if (width > 1 && rand() < 0.32)
            fissure(x, y, a + (rand() < 0.5 ? -1 : 1) * (0.61 + rand()), 6, width * 0.42);
        }
      }
      for (let i = 0; i < 11; i++) {
        const x = 90 + rand() * (w - 180),
          y = 90 + rand() * (h - 180);
        const a = rand() * TAU;
        fissure(x, y, a, 12, 1.62);
        fissure(x, y, a + Math.PI * 0.92, 9, 1.15);
        fissure(x, y, a + Math.PI * 1.35, 6, 0.83);
      }
      for (let i = 0; i < 108; i++) {
        const x = rand() * w,
          y = rand() * h;
        for (let j = 0; j < 19; j++) {
          const a = rand() * TAU,
            radius = rand() ** 2 * 24;
          const r = 0.36 + 1.98 * rand() ** 4;
          g.beginPath();
          g.arc(x + Math.cos(a) * radius, y + Math.sin(a) * radius, r, 0, TAU);
          g.fillStyle = 'rgba(206,235,0,' + (0.08 + 0.45 * rand()) + ')';
          g.fill();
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
  uniform float surface,mirrorPower,haze;
  ${headlamps}
  ${sunOcclusion}
  uniform vec3 poles, rink, fixtures[2];
  uniform float clock;

  // The virtual lamp is below the lake. Project its reflection onto the
  // viewing ray, then broaden it along the ice according to surface roughness.
  vec3 reflectedLamps(vec3 eye, vec3 N, float grit, float powder){
    vec3 color=vec3(0.);
    vec3 reflected=reflect(-eye,N);
    for(int i=0;i<2;i++){
      vec3 ray=fixtures[i]-p;
      float d2=dot(ray,ray);
      if(d2>1900.) continue;
      float reach=1.-smoothstep(115.,1900.,d2);
      float align=max(.0,dot(ray*inversesqrt(d2),reflected));
      float tall=1./(1.+240.*(1.-align));
      float glint=tall*(.27+1.92*tall)*(1.-powder*.88);
      float wash=.159*(1.-smoothstep(47.,420.,d2))*(.93+.42*powder);
      color+=vec3(1.,.621,.294)*reach*(wash+glint)*(.42+.86*grit);
    }
    return color*dusk;
  }

  // Overlapping headlights can easily exceed the display's white point.
  // A smooth shoulder leaves the dark lake and the falloff of one beam
  // intact while preserving the colour and texture between two cars.
  vec3 exposeSnow(vec3 color){
    if(dusk<.5)return color;
    vec3 over=max(color-.46,vec3(0.));
    return color-over*over/(over+.54);
  }

  void main(){
    vec3 cam=cameraPosition-p;
    float dist=length(cam);
    vec3 eye=cam/max(.001,dist);
    vec2 q=p.xz;
    vec2 tiny=texture2D(snowNormal,q*.53).xy*2.-1.;
    vec2 n=texture2D(snowNormal,q*.0881).xy*2.-1.;
    float flake=texture2D(heightTex,q.yx*.066).r;
    float h=texture2D(heightTex,q*.0165).r;
    vec3 snowN=normalize(vec3(tiny.x*.76+n.x,1.,-(tiny.y*.76+n.y)));
    float lit=dot(sun,snowN)*.59+.748;
    vec3 diffuse=snowColor*(.95+.29*(flake-.47)+.24*(h-.55))*lit;
    float fog=1.-exp(-haze*haze*dist*dist);
    vec3 shade=1.-vec3(1.,.87,.68)*castShade(p);
    // Beyond the banks there is no exposed ice. Skip the mirror, cracks,
    // stud marks and specular work for the entire snow-covered lake.
    if(surface<.5){
      vec3 plain=diffuse*shade+lightSpill(p,snowN,1.)*(.72+.45*flake);
      gl_FragColor=vec4(mix(exposeSnow(plain),fogColor,fog),1.);
      #include <colorspace_fragment>
      return;
    }

    vec3 grain=texture2D(scratches,q*.082).rgb;
    vec3 micro=texture2D(scratches,mat2(.203,.174,-.174,.203)*q+vec2(.41,.09)).rgb;
    float edge=abs(vUv.x*2.-1.);
    float worn=texture2D(scratches,vUv*vec2(.92,1.26)).b;
    float powder=smoothstep(.29,.77,.56*flake+.42*h+edge*.56-.21+tiny.y*.29);
    if(surface>1.5)powder=smoothstep(.46,.76,flake*.34+.59*h+tiny.y*.32)*.72;
    float outside=0.;
    if(surface>2.5) {
      vec2 margin=abs(q)-rink.xy+rink.z;
      outside=length(max(margin,vec2(0.)))+min(max(margin.x,margin.y),0.)-rink.z;
      powder=mix(.68*powder+grain.b*.045,1.,smoothstep(-3.6,.5,outside+flake*1.2));
    }
    if(surface<1.5)powder=max(powder,smoothstep(.87,1.,edge));
    float strata=clamp(.34+.81*(flake-.45)+.61*(h-.46)+.21*grain.b,.0,1.);
    vec2 tilt=n*(.065+strata*.105)+tiny*(.034+.089*strata);
    vec3 iceN=normalize(vec3(tilt.x,1.,tilt.y));
    vec3 base=snowColor*mix(vec3(.271,.397,.514),vec3(.60,.705,.796),strata);
    base*=1.+.35*(grain.r-.5)+.16*(micro.r-.5);
    float view=clamp(dot(eye,iceN),0.,1.);
    float fres=(1.-view)*(1.-view)*(1.-view);
    vec3 reflection=fogColor;
    if(mirrorPower>.5){
      vec2 st=refl.xy/max(refl.w,.0001);
      st+=(iceN.xz+vec2(micro.r-.5,grain.r-.5)*.015)*vec2(.225,.43);
      float strength=.8+powder*1.93+strata*1.62+.31*grain.r;
      reflection=textureLod(mirrorTex,clamp(st,.002,.998),strength).rgb;
    }
    vec3 R=reflect(-eye,iceN);
    float sunD=max(dot(R,sun),0.);
    float spec=pow(sunD,102.)*.47+pow(sunD,420.)*.86+pow(sunD,14.)*.136;
    vec3 ice=mix(base,reflection,(.307+.42*fres-.13*strata)*mirrorPower);
    ice+=sunTint*spec*(.5+micro.r*.44)*(1.05-.53*strata);
    float highlights=(grain.g+.35*micro.g);
    ice+=vec3(.31,.41,.47)*highlights*(1.+spec*.65-.82*dusk);
    ice*=1.-.21*grain.b-.092*micro.b;
    if(surface<1.5) {
      // Bands follow the track. Pairs of ruts polish the ice, with a rim
      // of loose snow that breaks up across each side of the wheel path.
      float path=vUv.x+.097*sin(vUv.y*1.42)+.052*sin(vUv.y*.73+1.);
      float width=clamp(fwidth(path),.001,.058);
      float gap=abs(abs(path-.50)-.029)+.0019*tiny.x;
      float second=abs(abs(path-.624+.027*cos(vUv.y*2.1))-.031);
      float groove=min(gap,second);
      float rut=1.-smoothstep(.003,.013+width,groove);
      float lip=1.-smoothstep(.0,.006+width,abs(groove-.009));
      float sharp=1.-smoothstep(.002,.025,width);
      ice*=1.-.24*worn-(.098*rut-.054*lip)*sharp*(.43+grain.r);
      powder=clamp(powder*(1.-.38*rut*sharp)+lip*sharp*(.006+.041*flake),0.,1.);
    }
    if(surface>2.5){
      // Polished wheel paths, with separate braking patches and arcs.
      float radial=length(vec2(abs(q.x)-116.,q.y+1.));
      float r=radial+.54*sin(q.x*.25)+.29*sin(q.y*.41);
      float lane=1.-smoothstep(3.,12.,abs(r-32.));
      float skid=1.-smoothstep(.09,.38,abs(mod(r+.11*grain.r,1.51)-.75));
      float straight=1.-smoothstep(.1,.24,abs(mod(q.x+q.y*.021+grain.b*.042,1.516)-.75));
      float chute=(1.-smoothstep(7.,12.,abs(q.x)))*smoothstep(45.,94.,q.y);
      ice*=1.-(lane*(.09+.19*skid)+chute*.21*straight)*(.68+.55*flake);
      powder*=1.-lane*.53-.31*chute;
    }
    vec3 finalColor=mix(ice,diffuse,powder);
    if(surface>2.5){
      float foot=mod(q.x+11.,22.)-11.;
      float pool=length(vec2(foot,(q.y-136.)*.68));
      float lamp=1.-smoothstep(2.,18.,pool);
      vec2 tower=vec2(abs(q.x)-13.,q.y-96.);
      lamp+=1.-smoothstep(0.,15.,length(tower));
      lamp+=exp(-.4*abs(tower.x+iceN.x*14.))*exp(-.065*abs(tower.y))*(.6+grain.r);
      finalColor+=vec3(1.,.67,.32)*poles.z*lamp*(.67+.32*flake);
    }
    if(surface>.5 && surface<1.5){
      // Pole positions are periodic along the centreline. Their soft spill and
      // long, broken highlights need no per-pole lighting or extra render pass.
      float s=vUv.y*24.+6.;
      float ds=mod(s+poles.x*.5,poles.x)-poles.x*.5;
      float dx=(1.-edge)*poles.y;
      float pool=1.-smoothstep(1.,13.2,length(vec2(ds,(dx-2.)*1.06)));
      float glint=exp(-abs(ds)*.12)*exp(-abs(dx-2.+n.x*3.1)*.82)*(.32+grain.r+.33*grain.g);
      finalColor+=vec3(1.,.69,.37)*poles.z*(pool*.28+glint);
      float lip=1.-smoothstep(.0,2.13,dx-1.6+tiny.x*.55);
      finalColor*=1.-.29*lip;
    }
    finalColor*=shade;
    if(dusk>.23)finalColor+=reflectedLamps(eye,iceN,grain.r,powder);
    vec3 litPool=lightSpill(vec3(q.x+.039*tiny.x, p.y,q.y+.039*tiny.y),iceN,1.);
    finalColor+=litPool*(.54+.45*grain.r+.37*powder+.41*highlights+.23*flake);
    gl_FragColor=vec4(mix(exposeSnow(finalColor),fogColor,fog),1.);
    #include <colorspace_fragment>
  }`;

export function makeIce(maps, lighting, mirror, scene) {
  maps.scratches = iceMap();
  maps.scratches.anisotropy = 1;
  maps.scratches.userData.shared = true;
  maps.poles = { value: [new T.Vector3(0, 120, 0), new T.Vector3(0, 120, 0)] };
  const uniforms = {
    clock: { value: 0 },
    fixtures: maps.poles,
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
    ...lampUniforms(),
    ...maps.sunShadow.uniforms,
    poles: { value: new T.Vector3() },
    rink: { value: new T.Vector3() },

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
  ground.renderOrder = 8;
  scene.add(ground);
  const road = new T.Mesh(new T.BufferGeometry(), roadMat);
  road.renderOrder = 7;
  scene.add(road);
  function set(track, theme, showroom) {
    const wx = WEATHER[theme];
    const arena = track.arena && !showroom;
    uniforms.surface.value = showroom ? 2 : arena ? 3 : 0;
    if (arena) uniforms.rink.value.set(track.width / 2, track.depth / 2, track.radius);
    ground.position.set(showroom ? 0 : track.cx, showroom || arena ? 0 : -0.064, showroom ? 0 : track.cz);
    uniforms.snowColor.value.set(wx.snow);
    uniforms.fogColor.value.set(wx.fog);
    uniforms.haze.value = scene.fog.density;
    uniforms.sunTint.value.set(wx.sun).multiplyScalar(theme === 3 ? 0.34 : 1);
    uniforms.dusk.value = [0.18, 0, 0.38, 1][theme];
    uniforms.lightsOn.value = 0;
    uniforms.poles.value.set(
      track.spacing * (theme === 3 ? 1 : 2),
      track.half + 1.72,
      theme === 3 ? 0.276 : theme === 2 ? 0.105 : 0.024
    );
    road.visible = !showroom && !arena;
    if (road.visible) {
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
  function light(car, vehicle, slot = 0) {
    placeLight(uniforms, slot, car, vehicle.cfg, vehicle.center);
    uniforms.mirrorPower.value = mirror.enabled ? 1 : 0;
  }
  return { road, ground, set, light, uniforms };
}
