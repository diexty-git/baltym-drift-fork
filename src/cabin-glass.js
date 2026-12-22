import * as T from 'three';
import { Batch } from './geometry.js';

// The three mirrors use one rear image. Only the two mirrors outside the
// cabin have water on them. A small amount of curvature softens the edges.
export function mirrorSurface(maps) {
  return new T.ShaderMaterial({
    uniforms: {
      behind: { value: maps.rear },
      drops: { value: maps.beads },
      dusk: maps.ice.dusk,
    },
    side: T.DoubleSide,
    vertexShader: `
      varying vec2 st;
      varying float wing;
      void main(){
        st=uv;
        wing=abs(position.x)>.5?sign(position.x):0.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D behind,drops;
      uniform float dusk;
      varying vec2 st;
      varying float wing;
      void main(){
        float outer=abs(wing);
        float mid=.5-.249*wing;
        vec2 q=vec2((st.x-mid)*mix(2.05,4.17,outer),(st.y-.5)*mix(2.13,2.27,outer));
        float edge=max(abs(q.x),abs(q.y));
        vec2 uv=st-q*(1.-dot(q,q))*.014*outer;
        float sparkle=0.;
        if(outer>.5){
          vec4 bead=texture2D(drops,st*vec2(.31,.22)+vec2(.25+.3*wing,.39));
          uv-=(bead.rg-.5)*vec2(.022,.039)*bead.a;
          sparkle=bead.a*(bead.g-.4);
        }
        vec3 color=texture2D(behind,clamp(uv,.003,.997)).rgb;
        float silver=1.-.27*smoothstep(.71,1.04,edge);
        color*=silver*mix(vec3(.86,.929,.96),vec3(.74,.885,.97),outer);
        color+=vec3(.023,.029,.035)*max(0.,q.y)*(1.-.83*dusk)+sparkle*.37;
        gl_FragColor=vec4(max(color,vec3(0.)),1.);
        #include <colorspace_fragment>
      }`,
  });
}

// One sheet for the curved instrument lenses and the separate dashboard
// clock. All angles come from game time, so pausing also stops the hands.
export function dashboardGlass(cab, cluster, tint, maps) {
  const time = { value: 0 };
  const sheet = new Batch(
    new T.ShaderMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      uniforms: {
        tint: { value: tint },
        dusk: maps.ice.dusk,
        sun: maps.ice.sun,
        elapsed: time,
        lamps: maps.poles,
      },
      vertexShader: `
      varying vec2 q;
      varying vec3 eye,origin;
      varying float clockFace;
      void main(){
        q=uv*2.-1.;
        clockFace=color.r;
        vec4 world=modelMatrix*vec4(position,1.);
        eye=cameraPosition-world.xyz;
        origin=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
      fragmentShader: `
      uniform vec3 tint,sun,lamps[2];
      uniform float elapsed,dusk;
      varying vec2 q;
      varying vec3 eye,origin;
      varying float clockFace;
      float hand(float angle,float reach,float width,float aa){
        vec2 dir=vec2(sin(angle),cos(angle));
        float d=length(q-dir*clamp(dot(q,dir),-.08,reach));
        return 1.-smoothstep(width,width+aa,d);
      }
      void main(){
        float r=length(q), aa=max(fwidth(r),.006);
        float rim=1.-smoothstep(.948,1.,r);
        vec3 ray=normalize(eye);
        vec3 n=normalize(vec3(q*.175,1.));
        // Map view and light to eye space. The soft reflection slides across
        // the domed glass as the driver's head leans into a transition.
        vec3 bounce=reflect(-mat3(viewMatrix)*ray,n);
        float windowLight=1.-smoothstep(.02,.22,abs(bounce.y-.094+.064*q.x));
        float sky=max(0.,dot(bounce,mat3(viewMatrix)*sun));
        float warm=0.;
        for(int k=0;k<2;k++){
          vec3 d=lamps[k]-origin;
          warm+=pow(max(0.,dot(bounce,mat3(viewMatrix)*normalize(d))),34.)*
            (1.-smoothstep(9.,27.,length(d)));
        }
        vec3 color=vec3(.59,.73,.93);
        float alpha=windowLight*(.055-.035*dusk)+pow(sky,54.)*.18*(1.-dusk);
        alpha+=.068*pow(min(1.,r),8.)+.29*dusk*warm;
        color=mix(color,vec3(1.,.78,.52),clamp(warm,0.,1.));
        if(clockFace>.5) {
          float hour=hand(elapsed*.0001454441,.46,.046,aa);
          float minute=hand(elapsed*.0017453293,.73,.026,aa);
          float second=hand(floor(elapsed)*.104719755,.79,.011,aa);
          float centre=1.-smoothstep(.059,.086+aa,r);
          color=mix(color,tint,max(hour,minute));
          color=mix(color,vec3(1.,.244,.057),max(centre,second));
          alpha=max(alpha,max(max(hour,minute),max(centre,second)));
        }
        gl_FragColor=vec4(color,rim*alpha);
        #include <colorspace_fragment>
      }`,
    })
  );
  cluster.updateMatrix();
  const pane = (x, radius, clock = false) => {
    const p = (u, v) => {
      if (clock) return [x + u * radius, 0.886 + v * radius, -0.23];
      return new T.Vector3(x + u * radius, v * radius, 0.0105).applyMatrix4(cluster.matrix).toArray();
    };
    sheet.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), clock ? 0xffffff : 0x000000);
  };
  for (const x of [-0.08, 0.08]) pane(x, 0.068);
  for (const x of [-0.198, 0.198]) pane(x, 0.037);
  pane(0.24, 0.032, true);
  sheet.finish(cab, { renderOrder: 10 });
  const minutes = [9 * 60 + 24, 13 * 60 + 18, 16 * 60 + 35, 22 * 60 + 48, 17 * 60 + 14];
  return (world) => {
    time.value = minutes[world.theme] * 60 + world.age;
  };
}
