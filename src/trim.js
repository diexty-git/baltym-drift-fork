import * as T from 'three';
import { lampTint } from './instruments.js';

// The dashboard and wheel share one material and a short depth pass.
// passing floodlights wash across a grainy dashboard, the gauge cluster casts
// a softer coloured light onto the steering rim and hands.
export function interiorFinish(maps) {
  const u = {
    ...maps.cabinLight.uniforms,
    interiorGrain: { value: maps.normal },
    glowColor: { value: new T.Color() },
    cold: { value: new T.Color() },
    carFrame: { value: new T.Vector4() },
    outside: { value: new T.Vector3() },
    poleLight: { value: new T.Vector3() },
    dusk: maps.ice.dusk,
  };
  const material = (wood = 0) => {
    const mat = new T.MeshPhongMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      shininess: 19,
      specular: 0x242631,
    });
    mat.customProgramCacheKey = () => 'baltym-interior';
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u, { timber: { value: wood } });
      shader.vertexShader =
        'varying vec3 part,localPoint,lampCoord;uniform mat4 trimView; uniform vec4 carFrame;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
       #include <project_vertex>
       part=position;
       vec3 point=(modelMatrix*vec4(transformed,1.)).xyz;
       lampCoord=(trimView*vec4(point,1.)).xyz*.5+.5;
       point.xz-=carFrame.xy;
       localPoint=vec3(dot(point.xz,carFrame.zw),point.y,dot(point.xz,vec2(-carFrame.w,carFrame.z)));
     `
        );
      shader.fragmentShader =
        `
       varying vec3 part,localPoint,lampCoord;
       uniform highp sampler2DShadow trimShade;
       uniform vec2 softness;
       float litSurface(){
         if(softness.y==0.)return 1.;
         vec3 t=lampCoord;
         t.z-=softness.x*.48;
         vec2 a=vec2(.92,.46)*softness.x;
         vec2 b=vec2(-a.y,a.x);
         return .25*(texture(trimShade,t+vec3(a,0.))+texture(trimShade,t-vec3(a,0.))+
             texture(trimShade,t+vec3(b,0.))+texture(trimShade,t-vec3(b,0.)));
       }
       uniform vec3 glowColor,cold,outside,poleLight;
       uniform vec4 carFrame;
       uniform float dusk,timber;
       uniform sampler2D interiorGrain;
     ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
       vec3 p=localPoint;
       vec3 wn=inverseTransformDirection(normal,viewMatrix);
       vec3 n=vec3(dot(wn.xz,carFrame.zw),wn.y,dot(wn.xz,vec2(-carFrame.w,carFrame.z)));
       float grain=texture2D(interiorGrain,part.xy*2.56+part.z*vec2(1.68,2.13)).g*2.-1.;
       float tint=pow(max(0.,1.-max(0.,dot(normal,normalize(vViewPosition)))),3.);
       float seal=.65+.35*smoothstep(.53,.91,p.y);
       float sun=max(0.,dot(n,outside));
       vec3 intercept=p+outside*max(0.,(1.206-p.y)/max(.14,outside.y));
       float aperture=1.-smoothstep(.54,.68,abs(intercept.x));
       float gate=smoothstep(.18,.33,-intercept.z)*aperture+smoothstep(.56,.79,abs(intercept.x))*.47;
       float incident=litSurface();
       float daylight=mix(1.,.12+.88*incident,step(.5,softness.y));
       float light=(.08+.84*sun)*mix(gate,.52+.48*gate,step(.5,softness.y))*daylight;
       vec3 from=poleLight-p;
       float passing=max(.0,1.-length(from)/25.);
       float local=mix(1.,.04+.96*incident,step(.5,-softness.y));
       float pool=(.13+.87*max(.0,dot(n,normalize(from))))*passing*passing*4.9*local;
       float panel=1.-smoothstep(.08,.48,length(p-vec3(-.334,.914,-.265)));
       float radio=1.-smoothstep(.064,.38,length(p-vec3(.036,.78,-.235)));
       float rim=(.017+.04*dusk)*tint;
       float sparkle=max(0.,grain)*.93;
       vec3 upholstery=diffuseColor.rgb;
       if(timber>.5){
        float line=sin(p.y*564.+8.*sin(p.x*27.+p.z*6.)+6.*sin(p.y*46.+p.x*7.));
        upholstery*=1.+.15*line+grain*.35;
       }
       float strength=.59+.23*max(0.,n.y);
       outgoingLight=outgoingLight*(1.-dusk*.51)*(.32+.1*daylight)+upholstery*(.19+light*1.58)*(1.-dusk*.82);
       outgoingLight+=vec3(1.,.54,.26)*pool*(upholstery+.015)*(.29+dusk*.95);
       outgoingLight+=cold*(.36+.42*light)*(upholstery+.008)*strength;
       outgoingLight+=cold*rim*(.39+max(n.y,0.));
       vec3 ray=normalize(from);
       vec3 eye=normalize(vec3(-.315,1.162,.267)-p);
       float polished=pow(max(.0,dot(n,normalize(ray+eye))),20.+24.*upholstery.r);
       outgoingLight+=vec3(.99,.74,.51)*pool*(.007+polished*(.015+upholstery.r*.24))*dusk;
       outgoingLight+=glowColor*.012*tint*panel;
       outgoingLight+=glowColor*(panel*panel+radio*radio*.61)*(.005+.047*max(n.y,.0))*(.55+upholstery);
       outgoingLight*=seal*(1.+.39*grain+sparkle*.33);
       #include <opaque_fragment>
     `
        );
    };
    return mat;
  };
  const day = new T.Color(0x617994),
    night = new T.Color(0x48566a);
  return {
    material,
    update(s, world) {
      const sn = Math.sin(s.yaw),
        cs = Math.cos(s.yaw);
      u.carFrame.value.set(s.x, s.z, cs, sn);
      const sun = world.lighting.sun;
      u.outside.value
        .set(sun.x * cs + sun.z * sn, Math.max(0.31, sun.y), -sun.x * sn + sun.z * cs)
        .normalize();
      const pole = world.closeLamps?.[0];
      if (pole) {
        const x = pole.x - s.x,
          z = pole.z - s.z;
        u.poleLight.value.set(x * cs + z * sn, pole.h, -x * sn + z * cs);
      } else u.poleLight.value.set(0, 120, 0);
      u.cold.value.copy(day).lerp(night, maps.ice.dusk.value);
      u.glowColor.value.set(lampTint(world.opts.tint)).multiplyScalar([0.18, 0.04, 0.48, 1.18][world.theme]);
    },
  };
}
