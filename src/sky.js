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
    name: 'Иней',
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
    name: 'Сумерки',
    tint: 0x627eb0,
    fog: 0x6b7892,
    sun: 0x8eaaf9,
    power: 1.09,
    top: 0xc5d6ff,
    fill: 1.26,
    snow: 0x7488a8,
    dir: [-0.71, 0.18, 0.68],
    flakes: 0.55,
  },
];

export async function loadMaps() {
  const loader = new T.TextureLoader();
  const [sky, normal, disp] = await Promise.all(
    ['lake', 'nor_gl', 'disp'].map((name) => loader.loadAsync(import.meta.env.BASE_URL + name + '.webp'))
  );
  sky.colorSpace = T.SRGBColorSpace;
  sky.wrapS = T.RepeatWrapping;
  for (const tex of [normal, disp]) {
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 4;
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
    depthTest: false,
    depthWrite: false,
    side: T.BackSide,
    uniforms: {
      panorama: { value: maps.sky },
      uSun: { value: sun },
      tint: { value: new T.Color() },
      fogTint: { value: new T.Color() },
      warm: { value: 1 },
      night: { value: 0 },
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
      uniform float warm,night;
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
        float disk=1.-smoothstep(.016,.019,dl);
        vec3 shine=vec3(1.,.53,.19);
        sky+=mix(shine,vec3(.6,.75,1.),night)*((exp(-dl*8.)*.74+exp(-dl*29.)*.8)*warm + .17*exp(-dl*11.));
        sky+=disk*vec3(2.,1.27,.86);
        sky+=vec3(1.,.61,.26)*exp(-length(vec2(ang*1.7,(d.y-uSun.y)*25.))*1.6)*warm*.13;
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new T.Mesh(new T.SphereGeometry(1, 32, 16), skyMat);
  sky.renderOrder = -100;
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
    scene.fog = new T.FogExp2(info.fog, theme === 1 ? 0.0042 : 0.0031);
    scene.background = new T.Color(info.fog);
    sun.set(...info.dir).normalize();
    key.color.set(info.sun);
    key.intensity = info.power;
    key.position.set(sun.x, 0.54, sun.z).normalize().multiplyScalar(150);
    rim.position.set(-sun.x, 0.4, -sun.z).multiplyScalar(80);
    hemisphere.color.set(info.top);
    hemisphere.intensity = info.fill;
    const u = skyMat.uniforms;
    u.tint.value.set(info.tint);
    u.fogTint.value.set(info.fog);
    u.warm.value = [0.63, 0.18, 1.08, 0][theme];
    u.night.value = theme === 3 ? 1 : 0;
  }
  set(0);
  return { sun, set, sky, capture, cube };
}
