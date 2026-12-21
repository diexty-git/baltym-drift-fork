import * as T from 'three';
import { clamp, damp } from './math.js';

// Barely visible dirt and snow are anchored in body coordinates. Roughness
// increases near the sills, at the edges of the rear screen and above arches.
export function winterCoat(b, maps) {
  const coverage = { value: 0.12 };
  maps.poles ??= { value: [new T.Vector3(0, 120, 0), new T.Vector3(0, 120, 0)] };
  for (const kind of ['paint', 'glass', 'metal']) {
    const surface = b[kind].mat;
    const init = surface.onBeforeCompile;
    const key = surface.customProgramCacheKey();
    surface.customProgramCacheKey = () => key + '-winter-' + kind;
    surface.onBeforeCompile = function (shader, r) {
      init.call(this, shader, r);
      Object.assign(shader.uniforms, { salt: coverage, iceGrain: { value: maps.disp }, poles: maps.poles });
      shader.vertexShader =
        'varying vec3 localPanel;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
       #include <project_vertex>
       localPanel=position;
     `
        );
      shader.fragmentShader =
        `
       uniform float salt;
       uniform vec3 poles[2];
       uniform sampler2D iceGrain;
       varying vec3 localPanel;
     ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
       vec3 p=localPanel;
       vec3 wn=inverseTransformDirection(normal,viewMatrix);
       vec3 ray=normalize(cameraPosition-lampPoint);
       vec2 grainUV=p.xz+vec2(.47,-.615)*p.y;
       float grit=texture2D(iceGrain,grainUV*2.8).r;
       float dust=texture2D(iceGrain,grainUV*.67).r;
       float snow=0.;
       ${
         kind === 'glass'
           ? `
          float y=(p.y-.866)*2.09;
          float edge=min(y,1.-y);
          float rear=step(1.022,p.z);
          float strip=.751-.113*y-abs(p.x);
          if(rear>.5&&strip>-.01)edge=min(edge,strip*1.37);
          float thaw=1.-smoothstep(.03,.155,edge+.145*(grit-.48)+.18*(dust-.43));
          snow=thaw*(.21+.31*salt)+.036*smoothstep(.55,.77,grit);
          outgoingLight+=vec3(.005,.009,.016)*max(y,0.);
       `
           : `
          float arch=abs(min(abs(p.z+1.128),abs(p.z-1.296)));
          float kick=(1.-smoothstep(.25,.756,arch))*smoothstep(.724,.823,abs(p.x));
          float rim=smoothstep(.49,.69,abs(p.x))*(1.-smoothstep(.68,.74,abs(p.x)));
          float gutter=smoothstep(1.26,1.33,p.y)*rim;
          float top=smoothstep(.762,.868,p.y)*max(.0,wn.y);
          float grime=1.-smoothstep(.145,.54+.24*kick,p.y);
          float patches=smoothstep(.527,.724,grit*.68+dust*.32);
          float frosting=patches*(.094*top+.41*gutter+.68*grime);
          snow=(grime*(.04+.186*grit)+frosting+gutter*.057)*(.27+.95*salt);
          outgoingLight=mix(outgoingLight,outgoingLight*(.925+grit*.14),.43);
       `
       }
       vec3 frost=mix(vec3(.72,.79,.89),vec3(.09,.128,.21),dusk);
       outgoingLight=mix(outgoingLight,frost*(.7+.43*grit),clamp(snow,0.,.69));
       // Pool of light and two highlights from each passing floodlight.
       if(dusk>.05){
        for(int j=0;j<2;j++){
           vec3 lamp=poles[j]-lampPoint;
           float reach=max(.0,1.-length(lamp)/32.);
           vec3 l=normalize(lamp);
           float gloss=clamp(dot(wn,normalize(ray+l)),0.,1.);
           float point=pow(gloss,265.)+.24*pow(gloss,31.);
           float normalLight=max(.0,dot(wn,l));
           float spot=reach*reach*dusk;
           vec3 warm=vec3(1.,.78,.54);
           outgoingLight+=spot*warm*((.014+diffuseColor.rgb*.31)*normalLight+point*(1.-snow)*.79);
        }
       }
       #include <opaque_fragment>
     `
        );
    };
  }
  return (s, dt, show) => {
    if (show) {
      coverage.value = 0.08;
      return;
    }
    const throwUp = clamp(s.off * 0.76 + s.spin * 0.43 + Math.abs(s.beta) * 0.46);
    const amount = 0.18 + throwUp * clamp(s.speed / 9) * 0.77;
    coverage.value = damp(coverage.value, amount, amount > coverage.value ? 1.12 : 0.067, dt);
  };
}
// Moulded lens facets break up the flat, luminous taillights. Filtering
// fades the ridges in the distance to prevent shimmering with small cars.
export function lens(material) {
  material.customProgramCacheKey = () => 'baltym-lenses';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 lensUV;\n' +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nlensUV=uv;');
    shader.fragmentShader =
      'varying vec2 lensUV;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
    vec2 p=lensUV-.5;
    float hotspot=exp(-17.*dot(p,p));
    vec2 grid=lensUV*vec2(9.,6.);
    vec2 aa=clamp(1.-fwidth(grid),0.,1.);
    vec2 rib=cos(grid*6.283)*aa;
    float edge=smoothstep(.39,.516,max(abs(p.x),abs(p.y)));
    float filaments=.76+.15*rib.x+.09*rib.y-.28*edge+.71*hotspot;
    outgoingLight=outgoingLight*filaments+hotspot*vec3(.17,.048,.009);
    #include <opaque_fragment>
   `
      );
  };
}

// A warm parabolic reflector, fluted face and moulded corner markers. All
// lenses stay in one draw call. Derivatives fade the flutes at race distance.
export function headlights(material, six, ice) {
  material.customProgramCacheKey = () => (six ? 'baltym-twins' : 'baltym-rect');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.dusk = ice.dusk;
    shader.vertexShader =
      'varying vec2 lightUV;\n' +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nlightUV=uv;');
    shader.fragmentShader =
      'varying vec2 lightUV;uniform float dusk;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
     vec2 p=lightUV-.5;
     float marker=1.-smoothstep(.32,.6,diffuseColor.g);
     float twin=${six ? '1.' : '0.'};
     float roundLens=max(twin,step(.96,diffuseColor.r)*step(.35,diffuseColor.g)*(1.-step(.16,diffuseColor.b)));
     vec2 q=p*vec2(mix(1.57,1.,roundLens),1.);
     float rim=mix(max(abs(p.x),abs(p.y)),length(p),roundLens*(1.-marker));
     float bulb=exp(-31.*dot(q,q));
     vec2 grid=lightUV*mix(vec2(mix(19.,12.,roundLens),5.),vec2(8.,13.),marker);
     vec2 aa=clamp(1.-fwidth(grid),0.,1.);
     vec2 rib=cos(grid*6.283185)*aa;
     float reflector=smoothstep(.18,.41,length(q))*(1.-smoothstep(.38,.52,length(q)));
     float plate=.29+.28*reflector+.10*rib.x+.06*rib.y+.16*step(.02,-p.y);
     plate+=.42*(1.-smoothstep(.015,.053,abs(p.y+.204)))*smoothstep(.01,.4,abs(q.x));
     float beam=.33+.2*dusk+1.34*bulb;
     float seam=1.-smoothstep(.437,.518,rim);
     vec3 lamp=diffuseColor.rgb*(plate+.49*beam)*(.39+.61*seam)+vec3(.95,.83,.57)*bulb;
     vec3 blinker=diffuseColor.rgb*(.75+.22*rib.x+.11*rib.y+.39*bulb)*(.33+.67*seam);
     outgoingLight=mix(lamp,blinker,marker)+vec3(.15,.17,.2)*smoothstep(.24,.49,p.y)*seam;
     #include <opaque_fragment>
  `
      );
  };
}
