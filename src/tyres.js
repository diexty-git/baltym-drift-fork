import * as T from 'three';
import { canvasMap } from './geometry.js';
import { receiveLamps } from './lights.js';

// Unwrapped shoulder, tread and raised sidewall. The grey channel stores
// detail relative to the moulded surface. Average mip levels become neutral.
function rubber(steel) {
  const map = canvasMap(
    1536,
    256,
    (g, w, h) => {
      const fill = (v) => 'rgb(' + v + ',' + v + ',' + v + ')';
      g.fillStyle = fill(108);
      g.fillRect(0, 0, w, h);
      g.save();
      g.beginPath();
      g.rect(0, 0, w, 128);
      g.clip();
      for (let j = -1; j <= 48; j++)
        for (const s of [-1, 1]) {
          g.save();
          g.translate(32 * j, 64);
          g.scale(1, s);
          if (s < 0) g.translate(11, 0);
          g.beginPath();
          g.moveTo(0, 2);
          g.lineTo(25, 2);
          g.lineTo(43, 32);
          g.lineTo(17, 32);
          g.closePath();
          g.moveTo(19, 36);
          g.lineTo(45, 36);
          g.lineTo(47, 57);
          g.lineTo(27, 63);
          g.closePath();
          g.fillStyle = fill(153);
          g.fill();
          g.strokeStyle = fill(68);
          g.lineWidth = 2;
          g.stroke();
          g.strokeStyle = fill(208);
          g.lineWidth = 1.45;
          g.beginPath();
          g.moveTo(2, 4);
          g.lineTo(18, 30);
          g.moveTo(21, 37);
          g.lineTo(28, 60);
          g.stroke();
          g.strokeStyle = fill(83);
          g.lineWidth = 1.22;
          for (const v of [8, 16, 23, 41, 49]) {
            const x = 4 + v * 0.48;
            g.beginPath();
            g.moveTo(x, v);
            g.lineTo(x + 7, v - 2);
            g.lineTo(x + 14, v + 0.5);
            g.lineTo(x + 20, v - 2);
            g.stroke();
          }
          if (j % 2 === 0) {
            const u = j % 4 === 0 ? 27 : 31,
              v = j % 4 === 0 ? 24 : 44;
            g.beginPath();
            g.arc(u, v, 3.1, 0, Math.PI * 2);
            g.fillStyle = fill(65);
            g.fill();
            g.beginPath();
            g.arc(u, v, 1.92, 0, Math.PI * 2);
            g.fillStyle = fill(255);
            g.fill();
          }
          g.restore();
        }
      g.restore();
      g.fillStyle = fill(135);
      g.fillRect(0, 128, w, 128);
      for (const y of [143, 151, 219, 221, 239]) {
        g.fillStyle = fill(93);
        g.fillRect(0, y, w, 2);
        g.fillStyle = fill(178);
        g.fillRect(0, y - 1, w, 1);
      }
      for (let j = 0; j < 2; j++) {
        const x = w * (0.25 + 0.5 * j);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = 'italic 39px "Russo One",Arial,sans-serif';
        g.fillStyle = fill(49);
        g.fillText('БАЛТЫМ', x + 1, 186);
        g.fillStyle = fill(194);
        g.fillText('БАЛТЫМ', x, 184);
        g.font = 'bold 21px Arial,sans-serif';
        g.fillStyle = fill(184);
        g.fillText(steel ? '185/70 R13' : '195/55 R15', x + 222, 186);
        g.fillText('ICE  •  M + S', x - 224, 186);
        for (let k = -5; k <= 5; k++) g.fillRect(x - 385 + k * 8, 172, 4, 26);
      }
    },
    { srgb: false, repeat: true }
  );
  map.userData.shared = true;
  return map;
}
export function winterWheel(maps, steel) {
  const key = steel ? 'steelTyre' : 'sportTyre';
  const engraving = (maps[key] ??= rubber(steel));
  const mat = new T.MeshPhongMaterial({
    side: T.DoubleSide,
    vertexColors: true,
    shininess: 28,
    specular: 0x292d31,
  });
  mat.customProgramCacheKey = () => 'tyre-surface-v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tireMap = { value: engraving };
    shader.vertexShader =
      'varying vec3 wheelLocal;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nwheelLocal=position;'
      );
    shader.fragmentShader =
      'varying vec3 wheelLocal;uniform sampler2D tireMap;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
     #include <color_fragment>
     float r=length(wheelLocal.yz);
     if(r>.208){
       float angle=atan(wheelLocal.z,wheelLocal.y)*.159154943;
       float band=clamp(.75-wheelLocal.x*2.27,.507,.993);
       float side=clamp((r-.196)*5.,.016,.49);
       float t=smoothstep(.27,.285,r);
       float pattern=texture2D(tireMap,vec2(angle+.5, t>.5?band:side)).r;
       float stud=smoothstep(.782,.989,pattern)*t;
       float cuts=mix(.27,1.4,smoothstep(.23,.66,pattern));
       diffuseColor.rgb=diffuseColor.rgb*cuts+vec3(.41,.425,.445)*stud;
     }
   `
      );
    // Radiused edge of the rim and cold highlights on the sidewall.
    // Shade the hub well independently of the rotating spoke exposure.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 tyreUp=inverseTransformDirection(normal,viewMatrix);
      float daylight=1.-.74*dusk;
      float rimRadius=${steel ? '.17' : '.196'};
      float rimEdge=1.-smoothstep(.0005,.005+fwidth(r),abs(r-rimRadius));
      float face=smoothstep(.078,.106,wheelLocal.x);
      float glimmer=clamp(.53+.44*tyreUp.y,.05,1.);
      float depth=1.-smoothstep(.018,.048,wheelLocal.x);
      outgoingLight*=1.-.57*depth*(1.-smoothstep(.17,.193,r));
      outgoingLight+=daylight*rimEdge*face*vec3(.144,.187,.216)*(.12+glimmer);
      if(r>.211){
        float above=smoothstep(.042,.227,lampPoint.y);
        outgoingLight*=.43+.57*above;
        outgoingLight+=vec3(.008,.01,.015)*daylight*glimmer*above;
      }
      #include <opaque_fragment>
      `
    );
  };
  receiveLamps(mat, maps.ice);
  return mat;
}
