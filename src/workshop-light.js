// Workshop only. Reuse the local ice depth map and the world position
// already carried for the headlamps, including the four instanced wheels.
import { castSun } from './sun-shadow.js';

export function workshopLight(chassis, finishes, depth) {
  chassis.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material.transparent || mesh.material.alphaTest) return;
    if (mesh.material.isMeshPhongMaterial || mesh.material.isMeshLambertMaterial) castSun(mesh);
  });
  for (const surface of finishes) {
    const compile = surface.onBeforeCompile;
    const key = surface.customProgramCacheKey();
    surface.customProgramCacheKey = () => key + '-workshop';
    surface.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      Object.assign(shader.uniforms, depth);
      shader.fragmentShader =
        `
        uniform highp sampler2DShadow localDepth;
        uniform mat4 sunProjection;
        uniform vec2 penumbra;
        uniform float panelBias;
        uniform vec3 panelSun;
        ` +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          if (penumbra.y > .0) {
            // Offset by the footprint of the bilinear taps, in metres.
            // A constant offset fails on grazing roofs at medium quality.
            vec3 biased=lampPoint+wlNormal*panelBias;
            vec3 co=(sunProjection*vec4(biased,1.)).xyz*.5+.5;
            co.z-=.000105;
            vec2 d=vec2(.32,.16)*penumbra.x;
            float covered=1.-.5*(texture(localDepth,co+vec3(d,0.))+texture(localDepth,co-vec3(d,0.)));
            // Where the sun skims a rounded edge its direct contribution
            // tends to zero. Fade into skylight across that terminator.
            float facing=smoothstep(.015,.26,dot(wlNormal,panelSun));
            covered=mix(.41,covered,facing);
            outgoingLight*=1.-vec3(.86,.78,.64)*penumbra.y*covered;
          }
          #include <opaque_fragment>`
        );
    };
  }
}
