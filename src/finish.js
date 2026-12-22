import * as T from 'three';
import { clamp, damp } from './math.js';

// Barely visible dirt and snow are anchored in body coordinates. Roughness
// increases near the sills, at the edges of the rear screen and above arches.
export function winterCoat(b, maps) {
  const coverage = { value: 0.12 };
  const garage = { value: 0 };
  maps.poles ??= { value: [new T.Vector3(0, 120, 0), new T.Vector3(0, 120, 0)] };
  for (const kind of ['paint', 'glass', 'metal']) {
    const surface = b[kind].mat;
    const init = surface.onBeforeCompile;
    const key = surface.customProgramCacheKey();
    const printed = kind === 'paint' && !!b.printOnSteel;
    surface.customProgramCacheKey = () => key + '-winter-' + kind + (printed ? '-print' : '');
    surface.onBeforeCompile = function (shader, r) {
      init.call(this, shader, r);
      if (printed) {
        shader.uniforms.livery = b.printOnSteel;
        shader.vertexShader =
          'varying vec2 wrapUV;\n' +
          shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nwrapUV=uv;');
        shader.fragmentShader =
          'varying vec2 wrapUV; uniform sampler2D livery;\n' +
          shader.fragmentShader.replace(
            '#include <color_fragment>',
            `
          #include <color_fragment>
          if(wrapUV.x>1.99){
            vec4 printColor=texture2D(livery,wrapUV-vec2(2.,0.));
            diffuseColor.rgb=mix(diffuseColor.rgb,printColor.rgb*vColor.rgb,printColor.a);
          }`
          );
      }
      Object.assign(shader.uniforms, {
        salt: coverage,
        inGarage: garage,
        iceGrain: { value: maps.disp },
        poles: maps.poles,
        winterSun: maps.ice.sun,
        winterTint: maps.ice.sunTint,
      });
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
       uniform float salt,inGarage;
       uniform vec3 poles[2];
       uniform vec3 winterSun,winterTint;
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
          float rear=step(1.022,p.z)*step(.43,abs(wn.z));
          float strip=.751-.113*y-abs(p.x);
          if(rear>.5&&strip>-.01)edge=min(edge,strip*1.37);
          float thaw=1.-smoothstep(.03,.155,edge+.145*(grit-.48)+.18*(dust-.43));
          // The heated rear screen clears in bands around the copper traces.
          // Filter the wires as soon as a gap approaches one screen pixel.
          float rows=y*11.;
          float pixel=max(.03,fwidth(rows));
          float wire=abs(fract(rows)-.5);
          float mask=rear*smoothstep(.042,.09,edge)*(1.-smoothstep(.44,.95,pixel));
          float heat=(1.-smoothstep(.05,.5,wire))*mask;
          float line=(1.-smoothstep(.012,.022+pixel*.59,wire))*mask;
          snow=thaw*( .217+.32*salt)+.048*smoothstep(.55,.77,grit);
          snow+=rear*(.017+salt*.084)*(.67+dust)*(1.-heat);
          outgoingLight=mix(outgoingLight,vec3(.24,.115,.067),line*.43);
          outgoingLight+=vec3(.035,.059,.08)*smoothstep(.28,.88,dust)*(1.-heat)*rear;
          outgoingLight+=vec3(.005,.009,.016)*max(y,0.);
       `
           : `
          float arch=min(abs(p.z+1.128),abs(p.z-1.296));
          float kick=(1.-smoothstep(.25,.756,arch))*smoothstep(.724,.823,abs(p.x));
          float rim=smoothstep(.49,.69,abs(p.x))*(1.-smoothstep(.68,.74,abs(p.x)));
          float gutter=smoothstep(1.26,1.33,p.y)*rim;
          float top=smoothstep(.762,.868,p.y)*max(.0,wn.y);
          float grime=1.-smoothstep(.145,.54+.24*kick,p.y);
          float patches=smoothstep(.508,.733,grit*.68+dust*.32);
          float frosting=patches*(.094*top+.71*gutter+.77*grime);
          float lip=1.-smoothstep(.01,.088,abs(length(vec2(arch,p.y-.3))-.365));
          float wheelSnow=lip*kick*(.064+.74*patches);
          // Frozen spray streaks rearwards from the front wheel arches.
          float behind=max(.0,p.z+.846);
          float fan=smoothstep(.0,.32,behind)*(1.-smoothstep(.8,1.9,behind));
          float wake=fan*smoothstep(.736,.812,abs(p.x))*(1.-smoothstep(.23,.48+.117*behind,p.y));
          float spray=texture2D(iceGrain,vec2(p.z*1.7,(p.y-.159*p.z)*8.)).r;
          snow=(grime*(.029+.151*grit)+frosting+gutter*.119+wheelSnow)*(.36+.88*salt);
          snow+=wake*salt*smoothstep(.44,.74,spray)*.33;
          outgoingLight=mix(outgoingLight,outgoingLight*(.925+grit*.14),.43);
       `
       }
       vec3 frost=mix(vec3(.72,.79,.89),vec3(.09,.128,.21),dusk);
       vec3 reflected=reflect(-ray,wn);
       float horizon=1.-smoothstep(.0,.122,abs(reflected.y-.066));
       float silhouette=pow(max(.0,dot(reflected,winterSun)),32.);
       float skyline=smoothstep(-.11,.0,reflected.y)*(1.-smoothstep(.076,.19,reflected.y));
       float fresnel=1.-clamp(dot(ray,wn),0.,1.);
       float rimLight=fresnel*fresnel;
       float daylight=1.-dusk*.81;
       ${
         kind === 'metal'
           ? `
          // The horizontal band of dark spruce and bright ice moves through
          // every folded edge. Thin silver strips stay dark on the underside.
          float brightLip=smoothstep(.012,.05,abs(reflected.y-.045));
          float sunEdge=pow(max(.0,dot(reflected,winterSun)),225.);
          float whiteIce=exp(-abs(reflected.y+.094)*12.);
          vec3 silver=outgoingLight*(.63+.33*max(0.,wn.y))*(1.-.75*skyline);
          silver+=daylight*(vec3(.13,.157,.195)*(whiteIce+.44*brightLip*rimLight)
             +winterTint*(.28*silhouette+sunEdge));
          outgoingLight=silver*(.32+.68*vColor.rgb);
          snow*=.36;
        `
           : kind === 'glass'
             ? `
          float rim=1.-smoothstep(.002,.102,min(y,1.-y));
          outgoingLight*=.515+.32*rimLight;
          outgoingLight+=daylight*vec3(.106,.154,.22)*(.54*rimLight+.19*max(0.,reflected.y));
          outgoingLight*=1.-.31*rim;
          outgoingLight+=daylight*winterTint*silhouette*.17;
          // The lock-side reflection brightens towards the edge. Preserve
          // visibility through both panes into the seats at normal angles.
          float sliver=1.-smoothstep(.0,.065,abs(reflected.y-.21));
          outgoingLight+=daylight*sliver*vec3(.047,.059,.072);
          diffuseColor.a=clamp(diffuseColor.a+.24*rimLight+.13*rim-.14*inGarage,0.,1.);
        `
             : `
          // Curved lacquer over a deeper base coat. Reflected sky reads as
          // one long, interrupted highlight along the swage above each door.
          float upward=smoothstep(-.075,.115,reflected.y);
          float flank=smoothstep(.59,.777,abs(p.x));
          float archShade=flank*(1.-smoothstep(.015,.086,abs(length(vec2(arch,p.y-.296))-.334)));
          float shoulder=smoothstep(.62,.77,p.y)*(1.-smoothstep(.81,.882,p.y));
          float bodyAO=.23*archShade+.17*(1.-smoothstep(.21,.44,p.y))+.19*flank*shoulder*max(0.,-wn.y);
          vec3 pearl=vec3(.11,.146,.204)*(.26+rimLight)*(.49+.51*upward);
          // Indirect bounce from the ice keeps coloured lacquer saturated in
          // blue hour shadows, with the sky highlights confined to the clearcoat.
          vec3 pigment=diffuseColor.rgb;
          vec3 bounce=pigment*(.146+.158*dusk)*(.81+.19*flank)*(1.-.86*smoothstep(.71,1.,dusk));
          vec3 untinted=outgoingLight;
          vec3 coat=min(untinted,pigment*(.73+.33*upward)+.104+.25*rimLight);
          outgoingLight=mix(untinted,coat,.717)*vec3(.995,.952,.93)+bounce;
          outgoingLight*=(1.-bodyAO)*(.864+.136*upward);
          outgoingLight+=daylight*(pearl*(.14+rimLight*.43)+winterTint*(.24*silhouette+.026*horizon));
          outgoingLight*=1.-skyline*(.12+.31*rimLight);
          snow*=.24+.45*smoothstep(.127,.56,salt);
        `
       }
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
       ${
         kind === 'glass'
           ? `
          // Keep the sky visible on the pane even as a floodlight crosses it.
          outgoingLight=outgoingLight/(1.+outgoingLight*(5.7-2.91*rimLight));`
           : kind === 'paint'
             ? `
          vec3 excess=max(outgoingLight-pigment-.068-.15*rimLight,vec3(0.));
          outgoingLight-=excess*excess/(excess+.09+.17*rimLight);
          // Long breaks in the tree line leave strips of bright ice and
          // skylight in the clear coat. Use the reflected direction, so
          // they slide around a wheel arch and bend over the rolled seams.
          float strip=reflected.y-.08*reflected.x*reflected.z;
          float iceBand=1.-smoothstep(.01,.116,abs(strip+.127));
          float skyBand=smoothstep(.09,.197,strip)*(1.-smoothstep(.19,.39,strip));
          float breakUp=.56+.44*reflected.x*reflected.x;
          float gleam=daylight*(.41+.59*breakUp)*(.3+1.31*rimLight+.27*inGarage);
          float wet=(1.-.89*snow)*(.44+.56*smoothstep(.2,.59,p.y));
          outgoingLight*=1.-(.105+.12*rimLight)*skyline;
          outgoingLight+=wet*gleam*(vec3(.11,.137,.174)*iceBand+vec3(.143,.172,.22)*skyBand);
          outgoingLight+=winterTint*daylight*wet*silhouette*silhouette*.21;`
             : ''
       }
       #include <opaque_fragment>
     `
        );
    };
  }
  return (s, dt, show) => {
    garage.value = show ? 1 : 0;
    if (show) {
      coverage.value = 0.08;
      return;
    }
    const throwUp = clamp(s.off * 0.76 + s.spin * 0.43 + Math.abs(s.beta) * 0.46);
    const amount = 0.111 + throwUp * clamp(s.speed / 9) * 0.572;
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
export function headlights(material, six, ice, workshop = false) {
  material.customProgramCacheKey = () => (six ? 'baltym-twins' : 'baltym-rect') + (workshop ? '-socket' : '');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.dusk = ice.dusk;
    if (workshop) shader.uniforms.lightsOn = ice.lightsOn;
    shader.vertexShader =
      'varying vec2 lightUV;\n' +
      shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nlightUV=uv;');
    shader.fragmentShader =
      (workshop ? 'uniform int lightsOn;\n' : '') +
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
     float bulb=exp(-52.*dot(q,q));
     vec2 grid=lightUV*mix(vec2(mix(19.,12.,roundLens),5.),vec2(8.,13.),marker);
     vec2 aa=clamp(1.-fwidth(grid),0.,1.);
     vec2 rib=cos(grid*6.283185)*aa;
     float r=length(q+vec2(.008*rib.x,.012*rib.y));
     float reflector=smoothstep(.05,.207,r)*(1.-smoothstep(.29,.367,r));
     float lip=1.-smoothstep(.009,.038+fwidth(r),abs(r-.367));
     float plate=.12+.34*reflector+.071*rib.x+.047*rib.y+.16*step(.02,-p.y);
     plate+=.37*(1.-smoothstep(.009,.043,abs(p.y+.194)))*smoothstep(.02,.4,abs(q.x));
     float beam=.21+.32*dusk+1.86*bulb;
     float seam=1.-smoothstep(.437,.518,rim);
     vec3 neutral=vec3(.72,.805,.87);
     vec3 lamp=mix(neutral,diffuseColor.rgb,.12+.23*dusk)*plate;
     lamp+=diffuseColor.rgb*beam*(.23+.67*reflector)+vec3(.58,.67,.71)*lip*.74;
     lamp=lamp*(.29+.71*seam)+vec3(1.35,1.26,1.13)*bulb;
     vec3 blinker=diffuseColor.rgb*(.71+.27*rib.x+.12*rib.y+.43*bulb)*(.26+.74*seam);
     ${
       workshop
         ? `if(lightsOn==0){
       lamp=neutral*(.063+.46*plate)*(.3+.7*seam)+vec3(.105,.127,.14)*lip;
       blinker*=.55;
     }`
         : ''
     }
     float glint=1.-smoothstep(.01,.036+fwidth(p.y),abs(p.y-.315+.11*p.x));
     outgoingLight=mix(lamp,blinker,marker)+vec3(.145,.19,.24)*(glint+.53*smoothstep(.28,.48,p.y))*seam;
     #include <opaque_fragment>
  `
      );
  };
}
