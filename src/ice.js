import * as T from 'three';
import { Batch, canvasMap } from './geometry.js';
import { random, TAU } from './math.js';
import { headlamps, lampUniforms, placeLight } from './lights.js';
import { lakeUniforms, carGlints, glints, reflectionShift } from './ice-lights.js';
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

  ${glints}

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
    // Hoarfrost collects at the snowbank and in shallow hollows. A thin
    // film remains translucent. Packed tyre lanes expose the darker ice.
    float crust=.56*flake+.38*h+.045*grain.r+.03*micro.r+tiny.y*.21;
    float bank=smoothstep(.49,.99,edge);
    float powder=smoothstep(.458,.826,crust+.272*bank);
    if(surface>1.5)powder=smoothstep(.405,.804,crust)*.87;
    float outside=0.;
    if(surface>2.5) {
      vec2 margin=abs(q)-rink.xy+rink.z;
      outside=length(max(margin,vec2(0.)))+min(max(margin.x,margin.y),0.)-rink.z;
      powder=mix(.68*powder+grain.b*.045,1.,smoothstep(-3.6,.5,outside+flake*1.2));
    }
    if(surface<1.5)powder=max(powder,smoothstep(.87,1.,edge));
    float strata=clamp(.31+.77*(flake-.50)+.47*(h-.5)+.24*grain.b,.0,1.);
    vec2 tilt=n*(.034+strata*.061)+tiny*(.019+.048*strata);
    vec3 iceN=normalize(vec3(tilt.x,1.,tilt.y));
    vec3 base=snowColor*mix(vec3(.075,.15,.274),vec3(.504,.65,.811),strata);
    base*=1.+.54*(grain.r-.5)+.33*(micro.r-.5);
    float view=clamp(dot(eye,iceN),0.,1.);
    float fres=(1.-view)*(1.-view)*(1.-view);
    vec2 broken=tilt*14.4+(vec2(grain.r,micro.r)-.5)*1.19;
    vec4 hull=vec4(0.);
    vec3 shift=vec3(0.);
    if(glints>.5 && (mirrorPower<.5 || towers>0 || held>.5))
      hull=chassisReflection(q,broken,shift);
    vec3 reflection=fogColor;
    float polish=.504+.449*fres-.186*strata;
    if(mirrorPower>.5){
      vec2 st=(refl.xy+shift.xy)/max(refl.w+shift.z,.0001);
      // Ripple-free distortion fixed to the ice. Use the mip chain for
      // roughness instead of a separate full-screen blur on each frame.
      st+=(iceN.xz+vec2(micro.r-.5,grain.r-.5)*.034)*vec2(.286,.44);
      vec2 crop=min(st,1.-st);
      polish*=smoothstep(-.005,.033,min(crop.x,crop.y));
      float lod=1.58+powder*1.72+strata*3.07+.36*grain.r;
      reflection=textureLod(mirrorTex,clamp(st,.003,.997),lod).rgb;
    }
    vec3 R=reflect(-eye,iceN);
    float sunD=max(dot(R,sun),0.);
    float spec=pow(sunD,102.)*.47+pow(sunD,420.)*.86+pow(sunD,14.)*.136;
    // A translucent layer of air bubbles just below the polished
    // surface diffuses bright skylight through the streaks of old snow.
    float air=smoothstep(.24,.79,.44*strata+.37*flake+.19*h);
    float blueHour=smoothstep(.19,.69,dusk)*(1.-smoothstep(.71,.98,dusk));
    vec3 bloom=snowColor*(.09+.35*blueHour)*(.33+.94*air);
    vec3 ice=mix(base,reflection,polish*mirrorPower)+bloom*(.86-.54*fres);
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
    vec3 finalColor=mix(ice,diffuse*(1.+.139*blueHour),powder*mix(.87,1.,powder));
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
    if(glints>.5){
      float gloss=hull.w*(1.-.91*powder);
      finalColor=mix(finalColor,hull.rgb,gloss*mix(.481+.24*fres,.09,mirrorPower));
      vec3 gleam=iceGlints(q,broken,hull.w);
      finalColor+=gleam*(.27+.89*grain.r+.53*micro.r)*(1.-.91*powder);
    }
    vec3 litPool=lightSpill(vec3(q.x+.039*tiny.x, p.y,q.y+.039*tiny.y),iceN,1.);
    finalColor+=litPool*(.246+.57*grain.r+.52*powder+.47*highlights+.315*flake);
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
    ...lakeUniforms(),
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
    uniforms.dusk.value = [0.18, 0, 0.38, 1, 0.68][theme];
    uniforms.lightsOn.value = uniforms.towers.value = 0;
    uniforms.poles.value.set(
      track.spacing * (theme >= 3 ? 1 : 2),
      track.half + 1.72,
      [0.024, 0.024, 0.105, 0.276, 0.183][theme]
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
  function light(car, vehicle, camera, slot = 0) {
    placeLight(uniforms, slot, car, vehicle.cfg, vehicle.center);
    carGlints(uniforms, slot, vehicle.cfg.model, camera.position, vehicle.cfg.paint);
    if (vehicle.swing?.stripped || vehicle.swing?.separation) uniforms.lightsOn.value = 0;
    if (mirror.enabled)
      reflectionShift(
        vehicle,
        camera.position,
        uniforms.carLight.value[slot],
        mirror.matrix,
        !uniforms.held.value,
        uniforms.shifts.value[slot]
      );
  }
  return { road, ground, set, light, uniforms };
}
