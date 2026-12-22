import * as T from 'three';
import { glowMap } from './geometry.js';
import { contactTexture } from './car.js';

export const WEATHER = [
  // tint, fog, sunlight, sunlight strength, sky light, snow, sun direction, snow density
  {
    name: 'Рассвет',
    tint: 0xfff8f2,
    fog: 0xced7de,
    sun: 0xffdbac,
    power: 2.03,
    top: 0xe6f1ff,
    fill: 1.94,
    snow: 0xcbdbec,
    dir: [0.71, 0.117, 0.703],
    flakes: 0.34,
  },
  {
    name: 'День',
    tint: 0xc7e7ff,
    fog: 0xb0cfe3,
    sun: 0xfff6e3,
    power: 1.58,
    top: 0xd7eeff,
    fill: 2.32,
    snow: 0xccdfef,
    dir: [0.6, 0.41, -0.82],
    flakes: 0.87,
  },
  {
    name: 'Закат',
    tint: 0xffbca1,
    fog: 0xf2bfa4,
    sun: 0xffad70,
    power: 2.32,
    top: 0xc8daff,
    fill: 1.75,
    snow: 0xcfc9e0,
    dir: [-0.34, 0.11, -0.93],
    flakes: 0.22,
  },
  {
    name: 'Ночь',
    tint: 0x354d78,
    fog: 0x354862,
    sun: 0xa4c5ff,
    power: 0.57,
    top: 0xc1d5ff,
    fill: 0.58,
    snow: 0x30415e,
    dir: [-0.71, 0.263, 0.68],
    flakes: 0.67,
  },
  {
    name: 'Сумерки',
    tint: 0x98bdd9,
    fog: 0x526d89,
    sun: 0xffe6ce,
    power: 1.42,
    top: 0xdceaff,
    fill: 1.51,
    snow: 0x9aafc8,
    dir: [-0.59, 0.23, -0.78],
    flakes: 0.36,
  },
];

function smallMap(name) {
  // A stalled decorative texture must never keep a guest outside a room.
  // Match the shader's RGB normal and height conventions.
  if (name !== 'lake') {
    const rgb = name === 'nor_gl' ? [128, 128, 255] : [132, 132, 132];
    const t = new T.DataTexture(new Uint8Array([...rgb, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const sky = g.createLinearGradient(0, 12, 0, 62);
  sky.addColorStop(0, '#5e82ac');
  sky.addColorStop(0.7, '#c0d1df');
  sky.addColorStop(1, '#f4f3ec');
  g.fillStyle = sky;
  g.fillRect(0, 0, 256, 128);
  return new T.CanvasTexture(canvas);
}
async function loadMap(loader, name) {
  let timer;
  try {
    return await Promise.race([
      loader.loadAsync(import.meta.env.BASE_URL + name + '.webp'),
      new Promise((_, reject) => {
        timer = setTimeout(reject, 4500);
      }),
    ]);
  } catch {
    return smallMap(name);
  } finally {
    clearTimeout(timer);
  }
}
export async function loadMaps() {
  const loader = new T.TextureLoader();
  const [sky, normal, disp] = await Promise.all(
    ['lake', 'nor_gl', 'disp'].map((name) => loadMap(loader, name))
  );
  sky.colorSpace = T.SRGBColorSpace;
  sky.wrapS = T.RepeatWrapping;
  for (const tex of [normal, disp]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    // Isotropic trilinear filtering stops fine normal noise sparkling at
    // grazing angles. Reserve anisotropic filtering for text and markings.
    tex.anisotropy = 1;
  }
  const maps = { sky, normal, disp, glow: glowMap(), contact: contactTexture() };
  for (const tex of Object.values(maps)) tex.userData.shared = true;
  return maps;
}

export function lighting(scene, maps) {
  const sun = new T.Vector3();
  const hemisphere = new T.HemisphereLight(0xd3ecff, 0x929bb5, 1.65);
  const key = new T.DirectionalLight(0xffd6a0, 2);
  const rim = new T.DirectionalLight(0xc1defe, 0.64);
  scene.add(hemisphere, key, rim);
  const skyMat = new T.ShaderMaterial({
    depthTest: true,
    depthWrite: false,
    side: T.BackSide,
    uniforms: {
      panorama: { value: maps.sky },
      uSun: { value: sun },
      tint: { value: new T.Color() },
      fogTint: { value: new T.Color() },
      warm: { value: 1 },
      night: { value: 0 },
      twilight: { value: 0 },
    },
    vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
    fragmentShader: `
      uniform sampler2D panorama;
      varying vec3 ray;
      uniform vec3 uSun,tint,fogTint;
      uniform float warm,night,twilight;
      float cellHash(vec2 p){
        vec3 a=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float stars(vec2 sky){
        vec2 p=sky*vec2(163.,152.);
        vec2 cell=floor(p);
        float random=cellHash(cell);
        vec2 delta=fract(p)-.2-.6*vec2(cellHash(cell-4.1),cellHash(cell*.93+7.1));
        float size=.028+.091*pow(random,4.);
        float footprint=clamp(fwidth(p.y),.067,1.);
        float visibility=size/(size+footprint);
        return smoothstep(.891,1.,random)*(1.-smoothstep(0.,size+footprint*.82,length(delta)))*visibility;
      }
      void main(){
        vec3 d=normalize(ray);
        vec3 center=normalize(vec3(uSun.x,0.,uSun.z));
        float ang=atan(dot(d,vec3(-center.z,0.,center.x)),dot(d,center));
        float el=asin(clamp(d.y,-1.,1.));
        vec3 tex=texture2D(panorama,vec2(.604-ang*.15915494,.552+max(el,0.)*.281)).rgb;
        vec3 base=tex*tint*1.21;
        vec3 sky=mix(base, vec3(.20,.40,.71)*tint, smoothstep(.06,.59,d.y)*.47);
        float dl=distance(d,uSun);
        float strip=exp(-abs(el)*6.);
        sky+=vec3(.98,.32,.09)*strip*warm*(.04+.32*exp(-dl*2.));
        sky=mix(sky,fogTint,.76*(1.-smoothstep(-.05,.082,d.y)));
        float aa=max(.001,fwidth(dl)*.67);
        float size=mix(.017,.024,night);
        float disk=1.-smoothstep(size-aa,size+aa,dl);
        vec3 shine=vec3(1.,.53,.19);
        sky+=mix(shine,vec3(.6,.75,1.),night)*((exp(-dl*8.)*.74+exp(-dl*29.)*.8)*warm + .17*exp(-dl*11.));
        sky+=disk*vec3(2.,1.27,.86);
        sky+=vec3(1.,.61,.26)*exp(-length(vec2(ang*1.7,(d.y-uSun.y)*25.))*1.6)*warm*.13;
        if(twilight>.5) {
          float band=1.-smoothstep(.012,.59,d.y);
          vec3 blue=mix(vec3(.029,.082,.163),vec3(.158,.247,.338),band);
          float cloud=dot(tex,vec3(.26,.61,.13));
          sky=blue*(.65+.69*cloud)+tex*vec3(.054,.058,.062);
          sky+=vec3(.29,.127,.052)*exp(-abs(d.y-.055)*12.)*exp(-dl*1.75);
          sky=mix(sky,fogTint,.68*(1.-smoothstep(.0,.095,d.y)));
        }
        if(night>.5) {
          float lift=1.-smoothstep(.03,.62,d.y);
          vec3 dark=mix(vec3(.002,.005,.019),vec3(.021,.05,.117),lift);
          dark+=tex*vec3(.018,.025,.042)*(.55+.45*lift);
          // A quiet band of winter sky, fixed to the horizon as the camera turns.
          float band=.265+.096*sin(ang*3.+.8)+.042*sin(ang*7.-.61)+.018*sin(ang*14.);
          float curtain=.5+.21*sin(ang*13.)+.09*cos(ang*23.)+.035*sin(ang*71.+d.y*5.);
          float glow=exp(-max(d.y-band,0.)*6.-abs(min(d.y-band,0.))*37.);
          dark+=vec3(.012,.079,.071)*glow*curtain*(.5+.5*cos(ang-1.));
          dark+=vec3(.66,.79,1.)*stars(vec2(ang,el))*.81*smoothstep(.09,.37,d.y);
          sky=mix(dark,fogTint,.72*(1.-smoothstep(.005,.148,d.y)));
          sky+=vec3(.33,.56,1.)*(.084*exp(-dl*4.)+.24*exp(-dl*22.)+.35*exp(-dl*58.));
          float detail=.83+.10*sin(d.z*411.+sin(d.x*233.))*cos(d.y*265.);
          sky=mix(sky,vec3(.86,.93,1.)*detail+.135,disk);
        }
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(1, 32, 16), skyMat);
  // Let early depth testing skip sky pixels hidden behind terrain and cars.
  sky.renderOrder = 20;
  sky.frustumCulled = false;
  scene.add(sky);
  const cube = new T.WebGLCubeRenderTarget(128, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  maps.env = cube.texture;
  maps.env.userData.shared = true;
  const capture = new T.CubeCamera(0.15, 1100, cube);
  function set(theme = 0) {
    const info = WEATHER[theme];
    scene.fog = new T.FogExp2(info.fog, [0.00365, 0.00451, 0.00372, 0.00515, 0.00528][theme]);
    scene.background = new T.Color(info.fog);
    sun.set(...info.dir).normalize();
    key.color.set(info.sun);
    key.intensity = info.power;
    key.position.set(sun.x, Math.max(0.31, sun.y), sun.z).normalize().multiplyScalar(150);
    rim.position.set(-sun.x, 0.4, -sun.z).multiplyScalar(80);
    hemisphere.color.set(info.top);
    hemisphere.intensity = info.fill;
    rim.intensity = theme === 3 ? 0.42 : 0.64;
    const u = skyMat.uniforms;
    u.tint.value.set(info.tint);
    u.fogTint.value.set(info.fog);
    u.warm.value = [0.63, 0.18, 1.08, 0, 0.08][theme];
    u.night.value = theme === 3 ? 1 : 0;
    u.twilight.value = theme === 4 ? 1 : 0;
  }
  set(0);
  return { sun, set, sky, capture, cube };
}
